// The certificate as a PDF: the uploaded design, untouched, with the student's name and number of activities on it.
const fs = require('node:fs');
const path = require('node:path');
const { placeText } = require('../../client/lib/certificate-layout.mjs');

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_IMAGE_SIDE = 10000, MAX_IMAGE_PIXELS = 40e6;
const POINTS_PER_PIXEL = 72 / 96;
const FONT_FILE = path.join(__dirname, '../../public/assets/fonts/ibm-plex-sans-arabic-semibold.ttf');
const refuse = message => Object.assign(new Error(message), { status: 422 });

// Loaded with the first certificate, so the site starts as fast as before.
let tools;
function pdfTools() {
  if (!tools) {
    const fontkit = require('@pdf-lib/fontkit'), fontBytes = fs.readFileSync(FONT_FILE);
    tools = { ...require('pdf-lib'), fontkit, fontBytes, font: fontkit.create(fontBytes) };
  }
  return tools;
}

const isPng = bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const isJpeg = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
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
  if (!isPng(bytes) && !isJpeg(bytes)) throw refuse('Choose a PDF, PNG or JPG file.');
  if (isPng(bytes) && bytes.length > 24 && bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > MAX_IMAGE_PIXELS) throw refuse('This picture is too large. Use one of at most 40 megapixels.');
  const { PDFDocument } = pdfTools(), pdf = await PDFDocument.create({ updateMetadata: false });
  let image;
  try { image = isPng(bytes) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes); }
  catch { throw refuse('This picture could not be read. Export it again and upload the new file.'); }
  if (Math.max(image.width, image.height) > MAX_IMAGE_SIDE) throw refuse(`This picture is too large. Use one of at most ${MAX_IMAGE_SIDE} pixels a side.`);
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

// Same design, texts and fields → the same bytes, so an issued certificate can be opened again at any time.
async function certificatePdf(design, fields, { name, count }) {
  const { degrees, fontkit, fontBytes, font: glyphs, rgb } = pdfTools();
  const texts = { name: String(name).normalize('NFC'), count: String(count) };
  const missing = [...texts.name].find(letter => !glyphs.hasGlyphForCodePoint(letter.codePointAt(0)));
  if (missing) throw refuse(`The certificate font has no “${missing}”. Correct the student's name first.`);
  const pdf = await openPdf(design);
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(fontBytes), page = pdf.getPage(0), view = visiblePage(page);
  for (const [key, field] of Object.entries(fields)) {
    const { size, left, baseline } = placeText(field, view, size => font.widthOfTextAtSize(texts[key], size));
    const [red, green, blue] = [1, 3, 5].map(at => parseInt(field.color.slice(at, at + 2), 16) / 255);
    page.drawText(texts[key], { ...onPage(view, left, view.height - baseline), size, font, color: rgb(red, green, blue), rotate: degrees(view.angle) });
  }
  return Buffer.from(await pdf.save());
}

module.exports = { MAX_FILE_BYTES, designFromUpload, certificatePdf };
