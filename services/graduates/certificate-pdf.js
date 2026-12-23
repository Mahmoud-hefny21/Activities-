// The certificate as a PDF: the uploaded design, untouched, with the template's pictures and texts and then the
// student's name and number of activities on it.
const fs = require('node:fs');
const path = require('node:path');
const { FIELD_LABELS, SLANT, fontFile, placeImage, placeLines, placeText, readingRuns } = require('../../client/lib/certificate-layout.mjs');

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_SIDE = 10000, MAX_IMAGE_PIXELS = 40e6;
const POINTS_PER_PIXEL = 72 / 96;
const FONTS = path.join(__dirname, '../../public/assets/fonts');
const refuse = message => Object.assign(new Error(message), { status: 422 });

// Loaded with the first certificate, so the site starts as fast as before.
let tools;
function pdfTools() {
  if (!tools) {
    const fontkit = require('@pdf-lib/fontkit'), faces = new Map();
    // A weight of the certificate font: its file, and its letters.
    const face = weight => {
      if (!faces.has(weight)) { const bytes = fs.readFileSync(path.join(FONTS, fontFile(weight))); faces.set(weight, { bytes, letters: fontkit.create(bytes) }); }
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
  try { return await PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (error) { throw refuse(error instanceof EncryptedPDFError ? 'This PDF is protected with a password. Save it without protection and upload it again.' : 'This PDF could not be read. Export it again and upload the new file.'); }
}

// What people see of a page: its crop box, turned by the page's own rotation.
function visiblePage(page) {
  const box = page.getCropBox(), angle = ((page.getRotation().angle % 360) + 360) % 360, turned = angle % 180 !== 0;
  return { box, angle, width: turned ? box.height : box.width, height: turned ? box.width : box.height };
}

async function addPicture(pdf, bytes) {
  if (isPng(bytes) && bytes.length > 24 && bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > MAX_IMAGE_PIXELS) throw refuse('This picture is too large. Use one of at most 40 megapixels.');
  let image;
  try { image = isPng(bytes) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); }
  catch { throw refuse('This picture could not be read. Export it again and upload the new file.'); }
  if (Math.max(image.width, image.height) > MAX_IMAGE_SIDE) throw refuse(`This picture is too large. Use one of at most ${MAX_IMAGE_SIDE} pixels a side.`);
  return image;
}
// An uploaded picture for a template (a signature, a logo) → its height / width.
async function pictureRatio(bytes) {
  if (!Buffer.isBuffer(bytes) || !isPicture(bytes)) throw refuse('Choose a PNG or JPG picture.');
  const { width, height } = await addPicture(await pdfTools().PDFDocument.create({ updateMetadata: false }), bytes);
  return height / width;
}

// An uploaded PDF, PNG or JPG → { bytes: one-page PDF, page: { width, height } }. A PDF is kept byte for byte; a
// picture becomes a page of exactly its own size.
async function designFromUpload(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) throw refuse('Choose a PDF, PNG or JPG file.');
  if (bytes.length > MAX_FILE_BYTES) throw refuse('The file is larger than 10 MB.');
  if (isPdf(bytes)) {
    const pdf = await openPdf(bytes);
    if (pdf.getPageCount() !== 1) throw refuse('The certificate must be one page. Upload a PDF with one page only.');
    const { width, height } = visiblePage(pdf.getPage(0));
    return { bytes, page: { width, height } };
  }
  if (!isPicture(bytes)) throw refuse('Choose a PDF, PNG or JPG file.');
  const pdf = await pdfTools().PDFDocument.create({ updateMetadata: false }), image = await addPicture(pdf, bytes);
  const page = { width: image.width * POINTS_PER_PIXEL, height: image.height * POINTS_PER_PIXEL };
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

const colorOf = ({ color }) => pdfTools().rgb(...[1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255));
const MIRRORED = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '«': '»', '»': '«', '<': '>', '>': '<' };
// The text of one run the way the font lays it out: it decides the direction by itself, so a run it would turn around is given turned.
function runText({ text, rtl }, letters) {
  const shown = rtl ? text.replace(/[()[\]{}«»<>]/g, sign => MIRRORED[sign]) : text;
  return (letters.layout(shown).direction === 'rtl') === rtl ? shown : [...shown].reverse().join('');
}

// Same design, layout and facts → the same bytes, so an issued certificate can be opened again at any time.
// pictures: fileId → the bytes of each picture in fields.images.
async function certificatePdf(design, fields, { name, count }, pictures = new Map()) {
  const { concatTransformationMatrix, degrees, face, fontkit, popGraphicsState, pushGraphicsState } = pdfTools();
  const texts = { name: String(name).normalize('NFC'), count: String(count) }, custom = fields.texts || [];
  const unknown = (text, weight) => [...text].find(letter => letter !== '\n' && !face(weight).letters.hasGlyphForCodePoint(letter.codePointAt(0)));
  const missing = unknown(texts.name, 'semibold');
  if (missing) throw refuse(`The certificate font has no “${missing}”. Correct the student's name first.`);
  for (const { text, weight } of custom) { const letter = unknown(text, weight); if (letter) throw refuse(`The certificate font has no “${letter}”. Take it out of the text “${text.slice(0, 40)}”.`); }
  const pdf = await openPdf(design);
  pdf.registerFontkit(fontkit);
  const fonts = new Map(), page = pdf.getPage(0), view = visiblePage(page);
  const fontOf = async weight => { if (!fonts.has(weight)) fonts.set(weight, await pdf.embedFont(face(weight).bytes)); return fonts.get(weight); };
  const font = await fontOf('semibold');

  const images = new Map();
  for (const image of fields.images || []) {
    if (!images.has(image.fileId)) images.set(image.fileId, await addPicture(pdf, pictures.get(image.fileId)));
    const { left, top, width, height } = placeImage(image, view);
    page.drawImage(images.get(image.fileId), { ...onPage(view, left, view.height - top - height), width, height, rotate: degrees(view.angle) });
  }
  for (const field of custom) {
    const { letters } = face(field.weight), own = await fontOf(field.weight), color = colorOf(field);
    const runsOf = line => readingRuns(line).map(run => runText(run, letters));
    const widthOf = (text, size) => own.widthOfTextAtSize(text, size);
    for (const { text, size, left, baseline } of placeLines(field, view, (line, value) => runsOf(line).reduce((sum, run) => sum + widthOf(run, value), 0))) {
      // Turned with the page first and leaned after it, so italic leans the same way on a rotated page.
      const turn = view.angle * Math.PI / 180, start = onPage(view, left, view.height - baseline);
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), start.x, start.y));
      let x = 0;
      for (const run of runsOf(text)) { page.drawText(run, { x, y: 0, size, font: own, color, ySkew: degrees(field.italic ? SLANT : 0) }); x += widthOf(run, size); }
      page.pushOperators(popGraphicsState());
    }
  }
  for (const key of Object.keys(FIELD_LABELS)) {
    const { size, left, baseline } = placeText(fields[key], view, value => font.widthOfTextAtSize(texts[key], value));
    page.drawText(texts[key], { ...onPage(view, left, view.height - baseline), size, font, color: colorOf(fields[key]), rotate: degrees(view.angle) });
  }
  return Buffer.from(await pdf.save());
}

module.exports = { MAX_FILE_BYTES, isPng, isPicture, designFromUpload, pictureRatio, certificatePdf };
