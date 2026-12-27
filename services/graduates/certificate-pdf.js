// The certificate as a PDF: the design, untouched, with the layers of the template on it.
const fs = require('node:fs');
const path = require('node:path');
const {
  HIGHLIGHT_LABELS,
  SLANT,
  fontFile,
  fontFor,
  layersOf,
  placeHighlights,
  placeImage,
  placeShape,
  placeWords,
  readingRuns,
  textOf
} = require('../../client/lib/certificate-layout.mjs');

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_SIDE = 10000,
  MAX_IMAGE_PIXELS = 40e6;
const POINTS_PER_PIXEL = 72 / 96;
const FONTS = path.join(__dirname, '../../public/assets/fonts');
const refuse = message => Object.assign(new Error(message), { status: 422 });

// Loaded with the first certificate, so the site starts as fast as before.
let tools;
function pdfTools() {
  if (!tools) {
    const fontkit = require('@pdf-lib/fontkit'),
      faces = new Map();
    // A weight of the certificate font: its file, and its letters.
    const face = weight => {
      if (!faces.has(weight)) {
        const bytes = fs.readFileSync(path.join(FONTS, fontFile(weight)));
        faces.set(weight, { bytes, letters: fontkit.create(bytes) });
      }
      return faces.get(weight);
    };
    tools = { ...require('pdf-lib'), fontkit, face };
  }
  return tools;
}

const isPng = bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const isJpeg = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
const isPicture = bytes => isPng(bytes) || isJpeg(bytes);
const isPdf = bytes => bytes.subarray(0, 1024).includes('%PDF-');

async function openPdf(bytes) {
  const { PDFDocument, EncryptedPDFError } = pdfTools();
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    throw refuse(
      error instanceof EncryptedPDFError
        ? 'This PDF is protected with a password. Save it without protection and upload it again.'
        : 'This PDF could not be read. Export it again and upload the new file.'
    );
  }
}

// What people see of a page: its crop box, turned by the page's own rotation.
function visiblePage(page) {
  const box = page.getCropBox(),
    angle = ((page.getRotation().angle % 360) + 360) % 360,
    turned = angle % 180 !== 0;
  return { box, angle, width: turned ? box.height : box.width, height: turned ? box.width : box.height };
}

async function addPicture(pdf, bytes) {
  if (isPng(bytes) && bytes.length > 24 && bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > MAX_IMAGE_PIXELS)
    throw refuse('This picture is too large. Use one of at most 40 megapixels.');
  let image;
  try {
    image = isPng(bytes) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
  } catch {
    throw refuse('This picture could not be read. Export it again and upload the new file.');
  }
  if (Math.max(image.width, image.height) > MAX_IMAGE_SIDE)
    throw refuse(`This picture is too large. Use one of at most ${MAX_IMAGE_SIDE} pixels a side.`);
  return image;
}
// An uploaded picture for a template (a signature, a logo) → its height / width.
async function pictureRatio(bytes) {
  if (!Buffer.isBuffer(bytes) || !isPicture(bytes)) throw refuse('Choose a PNG or JPG picture.');
  const { width, height } = await addPicture(await pdfTools().PDFDocument.create({ updateMetadata: false }), bytes);
  return height / width;
}

// An uploaded PDF, PNG or JPG → { bytes: one-page PDF, page: { width, height } }. A PDF is kept byte for byte; a
// picture becomes a page of exactly its own size, or as wide as `wide` points.
async function designFromUpload(bytes, wide) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw refuse('Choose a PDF, PNG or JPG file.');
  if (bytes.length > MAX_FILE_BYTES) throw refuse('The file is larger than 10 MB.');
  if (isPdf(bytes)) {
    const pdf = await openPdf(bytes);
    if (pdf.getPageCount() !== 1) throw refuse('The certificate must be one page. Upload a PDF with one page only.');
    const { width, height } = visiblePage(pdf.getPage(0));
    return { bytes, page: { width, height } };
  }
  if (!isPicture(bytes)) throw refuse('Choose a PDF, PNG or JPG file.');
  const pdf = await pdfTools().PDFDocument.create({ updateMetadata: false }),
    image = await addPicture(pdf, bytes);
  const width = wide || image.width * POINTS_PER_PIXEL,
    page = { width, height: (width * image.height) / image.width };
  pdf.addPage([page.width, page.height]).drawImage(image, { x: 0, y: 0, ...page });
  return { bytes: Buffer.from(await pdf.save()), page };
}

// A point of the visible page (from its bottom left) in the page's own coordinates.
function onPage({ box, angle }, x, y) {
  if (angle === 90) return { x: box.x + box.width - y, y: box.y + x };
  if (angle === 180) return { x: box.x + box.width - x, y: box.y + box.height - y };
  if (angle === 270) return { x: box.x + y, y: box.y + box.height - x };
  return { x: box.x + x, y: box.y + y };
}

const colorOf = color => pdfTools().rgb(...[1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255));
const MIRRORED = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' };
// The text of one run the way the font lays it out: it decides the direction by itself, so a run it would turn around is given turned.
function runText({ text, rtl }, letters) {
  const shown = rtl ? text.replace(/[()[\]{}«»<>]/g, sign => MIRRORED[sign]) : text;
  return (letters.layout(shown).direction === 'rtl') === rtl ? shown : [...shown].reverse().join('');
}

// Same design, layout and facts → the same bytes, so an issued certificate can be opened again at any time.
// facts: { name, faculty, count, organized, rank, date }. pictures: fileId → the bytes of each picture on it.
async function certificatePdf(design, fields, facts, pictures = new Map()) {
  const { concatTransformationMatrix, degrees, face, fontkit, popGraphicsState, pushGraphicsState, setCharacterSpacing } = pdfTools();
  const layers = layersOf(fields).filter(layer => !layer.hidden);
  for (const layer of layers) {
    if (['image', 'shape'].includes(layer.type)) continue;
    for (const [text, weight] of layer.type === 'highlights'
      ? Object.keys(HIGHLIGHT_LABELS).map(key => [layer.labels?.[key] || '', 'semibold'])
      : [[textOf(layer, facts), layer.weight]]) {
      const { letters } = face(fontFor(text, weight)),
        letter = [...text].find(item => item !== '\n' && !letters.hasGlyphForCodePoint(item.codePointAt(0)));
      if (letter)
        throw refuse(
          `The certificate font has no “${letter}”. ${layer.type === 'name' ? "Correct the student's name first." : `Take it out of the text “${text.slice(0, 40)}”.`}`
        );
    }
  }
  const pdf = await openPdf(design);
  pdf.registerFontkit(fontkit);
  const fonts = new Map(),
    images = new Map(),
    page = pdf.getPage(0),
    view = visiblePage(page);
  for (const weight of ['regular', 'semibold', 'bold', 'display'])
    if (
      layers.some(layer =>
        layer.type === 'highlights'
          ? ['semibold', 'bold'].includes(weight)
          : layer.weight && fontFor(textOf(layer, facts), layer.weight) === weight
      )
    )
      fonts.set(weight, await pdf.embedFont(face(weight).bytes));
  // Draws from the point (x, y) of the visible page, from its top left, turned with the page.
  const drawAt = (x, y, draw) => {
    const turn = (view.angle * Math.PI) / 180,
      start = onPage(view, x, view.height - y);
    page.pushOperators(
      pushGraphicsState(),
      concatTransformationMatrix(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), start.x, start.y)
    );
    draw();
    page.pushOperators(popGraphicsState());
  };
  const runsOf = (line, weight) => readingRuns(line).map(run => runText(run, face(weight).letters));
  const measure = (line, size, weight) =>
    runsOf(line, weight).reduce((sum, run) => sum + fonts.get(weight).widthOfTextAtSize(run, size), 0);
  const write = ({ text, left, baseline, size, weight, color, spacing = 0, italic }) =>
    drawAt(left, baseline, () => {
      let x = 0;
      if (spacing) page.pushOperators(setCharacterSpacing(spacing));
      for (const run of runsOf(text, weight)) {
        page.drawText(run, { x, y: 0, size, font: fonts.get(weight), color: colorOf(color), ySkew: degrees(italic ? SLANT : 0) });
        x += fonts.get(weight).widthOfTextAtSize(run, size) + spacing * [...run].length;
      }
    });
  for (const layer of layers) {
    if (layer.type === 'image') {
      if (!images.has(layer.fileId)) images.set(layer.fileId, await addPicture(pdf, pictures.get(layer.fileId)));
      const { left, top, width, height } = placeImage(layer, view);
      drawAt(left, top + height, () => page.drawImage(images.get(layer.fileId), { x: 0, y: 0, width, height }));
    } else if (layer.type === 'shape') {
      const { left, top, path: shape } = placeShape(layer, view),
        color = colorOf(layer.color);
      drawAt(left, top, () =>
        page.drawSvgPath(shape, { x: 0, y: 0, ...(layer.thickness ? { borderColor: color, borderWidth: layer.thickness } : { color }) })
      );
    } else if (layer.type === 'highlights') {
      const { dividers, items } = placeHighlights(layer, view, facts, measure);
      for (const { left, top, width, height, color } of dividers)
        drawAt(left, top, () => page.drawSvgPath(`M0 0V${height}`, { x: 0, y: 0, borderColor: colorOf(color), borderWidth: width }));
      for (const { icon, texts } of items) {
        drawAt(icon.left, icon.top, () =>
          page.drawSvgPath(icon.path, { x: 0, y: 0, scale: icon.scale, borderColor: colorOf(layer.color), borderWidth: icon.lineWidth })
        );
        texts.forEach(write);
      }
    } else {
      const text = textOf(layer, facts),
        { lines, ...words } = text ? placeWords(layer, text, view, measure) : { lines: [] };
      for (const line of lines) write({ ...words, ...line, color: layer.color, italic: layer.italic });
    }
  }
  return Buffer.from(await pdf.save());
}

module.exports = { pdfTools, MAX_FILE_BYTES, isPng, isPicture, designFromUpload, pictureRatio, certificatePdf };
