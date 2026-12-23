// Where the texts and pictures of a graduation certificate go. The template editor (browser) and the PDF (server,
// services/graduates/certificate-pdf.js) both use this, so what is placed on the preview is what gets printed.
// A field: x and y are parts of the page (0 to 1, from the top left) and mark the middle of the text's height;
// size is in points, align says which side of the text x is.
export const FIELD_LABELS = { name: 'Student full name', count: 'Number of activities' };
export const ALIGNMENTS = ['left', 'center', 'right'];
export const SIZE = { min: 6, max: 400 };
// The person's own layers, saved with the two fields. texts: a field's place, size, colour and alignment, with text, weight and italic.
// images: { fileId, x, y, width, ratio }: x and y mark the middle, width is a part of the page's width, ratio is height / width.
export const WEIGHTS = { regular: 'Regular', semibold: 'Semi-bold', bold: 'Bold' };
export const fontFile = weight => `ibm-plex-sans-arabic-${weight}.ttf`; // in public/assets/fonts
export const SLANT = 12; // degrees an italic text leans
export const LIMITS = { texts: 20, images: 20, letters: 500 };
export const IMAGE_WIDTH = { min: 0.01, max: 2 };
const LINE_HEIGHT = 1.4;
// Height of a capital letter in IBM Plex Sans Arabic (public/assets/fonts), as a part of the text size.
export const CAP_HEIGHT = 0.698;
const EDGE = 0.05; // a long name stays this far from the edge of the page

export const defaultFields = page => {
  const size = Math.round(Math.min(SIZE.max, Math.max(SIZE.min, page.height * 0.06)));
  return { name: { x: 0.5, y: 0.45, size, color: '#1f2937', align: 'center' }, count: { x: 0.5, y: 0.6, size, color: '#1f2937', align: 'center' } };
};

// The text as it is printed: a name too long for the page gets smaller instead of being cut off. measure(size) → width.
export function placeText(field, page, measure) {
  const left = field.x * page.width, right = page.width - left, edge = page.width * EDGE;
  const room = Math.max(1, (field.align === 'left' ? right : field.align === 'right' ? left : Math.min(left, right)) - edge) * (field.align === 'center' ? 2 : 1);
  const full = measure(field.size), size = full > room ? field.size * room / full : field.size;
  const width = Math.min(full, room);
  return { size, width, left: left - (field.align === 'left' ? 0 : field.align === 'right' ? width : width / 2), baseline: field.y * page.height + size * CAP_HEIGHT / 2 };
}

// A text of one or more lines around its middle: every line as placeText gives it, all in the size the longest one needs.
export function placeLines(field, page, measure) {
  const lines = field.text.split('\n');
  const size = Math.min(...lines.map(line => placeText(field, page, value => measure(line, value)).size));
  return lines.map((line, index) => {
    const placed = placeText({ ...field, size }, page, value => measure(line, value));
    return { ...placed, text: line, baseline: placed.baseline + (index - (lines.length - 1) / 2) * size * LINE_HEIGHT };
  });
}
export function placeImage({ x, y, width, ratio }, page) {
  const wide = width * page.width, high = wide * ratio;
  return { width: wide, height: high, left: x * page.width - wide / 2, top: y * page.height - high / 2 };
}

// One line cut into parts that each read in one direction, from the left of the page to the right, so Arabic with
// English words or numbers in it is printed as it is read. The line starts from the side of its first letter.
const RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}،؛؟]/u, LETTER = /\p{L}/u;
export function readingRuns(line) {
  const parts = (line.match(/\p{Nd}+(?:[.,:/-]\p{Nd}+)*|[^]/gu) || []).map(text => ({ text, side: /^\p{Nd}/u.test(text) ? 'number' : RIGHT.test(text) ? 'right' : LETTER.test(text) ? 'left' : '' }));
  const start = parts.find(item => ['left', 'right'].includes(item.side))?.side || 'left';
  let letters = start;
  for (const item of parts) if (item.side === 'number') { if (letters === 'left') item.side = 'left'; } else if (item.side) letters = item.side;
  const reads = side => (side === 'number' ? 'right' : side || start); // spaces around a number in an Arabic sentence belong to the sentence
  parts.forEach((item, index) => {
    if (item.side) return;
    const before = parts.slice(0, index).findLast(other => other.side && !other.neutral), after = parts.slice(index).find(other => other.side);
    Object.assign(item, { neutral: true, side: reads(before?.side) === reads(after?.side) ? reads(before?.side) : start });
  });
  const runs = [];
  for (const { text, side } of parts) if (runs.at(-1)?.side === side) runs.at(-1).text += text; else runs.push({ text, side });
  // Parts of an Arabic sentence follow each other to the left; in a line that starts in Arabic the whole line does.
  const ordered = [];
  if (start === 'right') ordered.push(...runs.reverse());
  else for (let at = 0; at < runs.length;) {
    let end = at;
    while (end < runs.length && runs[end].side !== 'left') end++;
    ordered.push(...(end > at ? runs.slice(at, end).reverse() : [runs[end++]]));
    at = end;
  }
  return ordered.map(({ text, side }) => ({ text, rtl: side === 'right' }));
}

const part = value => typeof value === 'number' && value >= 0 && value <= 1;
const between = (value, { min, max }) => typeof value === 'number' && value >= min && value <= max;
function readField(input) {
  const { x, y, size, color, align } = input || {};
  return part(x) && part(y) && between(size, SIZE) && /^#[0-9a-f]{6}$/i.test(String(color)) && ALIGNMENTS.includes(align) ? { x, y, size, color: color.toLowerCase(), align } : null;
}
function readText(input) {
  const field = readField(input), text = typeof input?.text === 'string' ? input.text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/[^\S\n]/g, ' ').trim() : '';
  return field && text && text.length <= LIMITS.letters && Object.hasOwn(WEIGHTS, input.weight) ? { ...field, text, weight: input.weight, italic: input.italic === true } : null;
}
function readImage(input) {
  const { fileId, x, y, width, ratio } = input || {};
  return /^[a-f0-9]{24}$/.test(String(fileId)) && part(x) && part(y) && between(width, IMAGE_WIDTH) && between(ratio, { min: 0.001, max: 1000 }) ? { fileId: String(fileId), x, y, width, ratio } : null;
}
// The saved form of the whole layout, or null when something is missing or out of range.
export function readFields(input) {
  const { texts = [], images = [] } = input || {};
  if (![texts, images].every(Array.isArray) || texts.length > LIMITS.texts || images.length > LIMITS.images) return null;
  const fields = { ...Object.fromEntries(Object.keys(FIELD_LABELS).map(key => [key, readField(input?.[key])])), texts: texts.map(readText), images: images.map(readImage) };
  return Object.values(fields).flat().includes(null) ? null : fields;
}
