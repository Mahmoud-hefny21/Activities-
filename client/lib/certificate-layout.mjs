// Where the two texts of a graduation certificate go. The template editor (browser) and the PDF (server,
// services/graduates/certificate-pdf.js) both use this, so what is placed on the preview is what gets printed.
// A field: x and y are parts of the page (0 to 1, from the top left) and mark the middle of the text's height;
// size is in points, align says which side of the text x is.
export const FIELD_LABELS = { name: 'Student full name', count: 'Number of activities' };
export const ALIGNMENTS = ['left', 'center', 'right'];
export const SIZE = { min: 6, max: 400 };
// Height of a capital letter in IBM Plex Sans Arabic SemiBold (public/assets/fonts), as a part of the text size.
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

const part = value => typeof value === 'number' && value >= 0 && value <= 1;
// The saved form of both fields, or null when something is missing or out of range.
export function readFields(input) {
  const fields = {};
  for (const key of Object.keys(FIELD_LABELS)) {
    const { x, y, size, color, align } = input?.[key] || {};
    if (!part(x) || !part(y) || typeof size !== 'number' || !(size >= SIZE.min && size <= SIZE.max) || !/^#[0-9a-f]{6}$/i.test(String(color)) || !ALIGNMENTS.includes(align)) return null;
    fields[key] = { x, y, size, color: color.toLowerCase(), align };
  }
  return fields;
}
