// A graduation certificate is a design (a one-page PDF) with layers on it, drawn in the order of the list. The template
// editor (browser) and the PDF (server, services/graduates/certificate-pdf.js) both place them with this file, so what is
// on the preview is what gets printed.
// Every layer: { type, hidden, locked, title }. x and y are parts of the page (0 to 1, from the top left).
// Texts (the automatic ones and "text"): y marks the middle, align says which side of the text x is, size is in points,
//   weight, italic, spacing (between letters, a part of the size), room (the widest it may be, a part of the page).
// highlights: like a text, with labels { attended, organized, rank }. image: { fileId, x, y, width, ratio }, around x and y,
//   width is a part of the page and ratio is height / width. shape: { kind, x, y, width, height, color, thickness },
//   thickness 0 is filled.
export const AUTOMATIC = {
  name: 'Student full name',
  faculty: 'Faculty',
  count: 'Number of activities',
  highlights: 'Events and rank',
  date: 'Issue date'
};
export const SHAPES = { box: 'Box or line', ellipse: 'Circle', diamond: 'Diamond' };
// What the editor shows, and what proves that a layout can be printed.
export const SAMPLE = {
  name: 'Student Full Name',
  faculty: 'Faculty of Computer Science',
  count: 25,
  organized: 4,
  rank: 1,
  date: '1 January 2026'
};
export const ALIGNMENTS = ['left', 'center', 'right'];
export const SIZE = { min: 6, max: 400 };
export const WEIGHTS = { regular: 'Regular', semibold: 'Semi-bold', bold: 'Bold', display: 'Classic serif' };
export const fontFile = weight => (weight === 'display' ? 'playfair-display-bold.ttf' : `ibm-plex-sans-arabic-${weight}.ttf`); // in public/assets/fonts
// The serif font has Latin letters only; an Arabic text is printed in the other one.
export const fontFor = (text, weight) =>
  weight === 'display' && /[^\n\x20-\x7e\xa0-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026]/.test(text) ? 'semibold' : weight;
export const SLANT = 12; // degrees an italic text leans
export const LIMITS = { layers: 80, letters: 500, label: 60 };
export const IMAGE_WIDTH = { min: 0.01, max: 2 };
export const SHAPE_SIDE = { min: 0.0005, max: 2 };
export const THICKNESS = { min: 0, max: 50 };
export const SPACING = { min: 0, max: 1 };
const LINE_HEIGHT = 1.4;
// Height of a capital letter in the fonts, as a part of the text size.
const CAP_HEIGHT = 0.698;
const EDGE = 0.05; // a long name stays this far from the edge of the page

export const defaultFields = page => {
  const size = Math.round(Math.min(SIZE.max, Math.max(SIZE.min, page.height * 0.06))),
    text = { x: 0.5, size, color: '#1f2937', align: 'center', weight: 'semibold' };
  return {
    layers: [
      { type: 'name', ...text, y: 0.45 },
      { type: 'count', ...text, y: 0.6 }
    ]
  };
};
// Layouts from before layers kept pictures, texts and the two automatic fields apart; they were drawn in this order.
export const layersOf = fields =>
  fields?.layers || [
    ...(fields?.images || []).map(image => ({ ...image, type: 'image' })),
    ...(fields?.texts || []).map(text => ({ ...text, type: 'text' })),
    ...['name', 'count'].filter(type => fields?.[type]).map(type => ({ weight: 'semibold', ...fields[type], type }))
  ];
export const textOf = (layer, facts) => (layer.type === 'text' ? layer.text : String(facts[layer.type] ?? '').normalize('NFC'));

// A text of one or more lines around its middle, every line in the size the longest one needs: a text too long for the
// page gets smaller instead of being cut off. measure(line, size, weight) → width.
export function placeWords(layer, text, page, measure) {
  const { x, y, align } = layer,
    weight = fontFor(text, layer.weight),
    lines = text.split('\n');
  const spacing = /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? 0 : layer.spacing || 0; // these letters are joined
  const wide = line => measure(line, 1, weight) + spacing * Math.max(0, [...line].length - 1);
  const left = x * page.width,
    right = page.width - left,
    edge = page.width * EDGE;
  const space =
    Math.max(1, (align === 'left' ? right : align === 'right' ? left : Math.min(left, right)) - edge) * (align === 'center' ? 2 : 1);
  const size = Math.min(layer.size, Math.min(space, (layer.room || 1) * page.width) / Math.max(0.001, ...lines.map(wide)));
  const placed = lines.map((line, index) => {
    const width = wide(line) * size;
    return {
      text: line,
      width,
      left: left - (align === 'left' ? 0 : align === 'right' ? width : width / 2),
      baseline: y * page.height + (size * CAP_HEIGHT) / 2 + (index - (lines.length - 1) / 2) * size * LINE_HEIGHT
    };
  });
  const start = Math.min(...placed.map(line => line.left)),
    height = size * LINE_HEIGHT * lines.length;
  return {
    weight,
    size,
    spacing: spacing * size,
    lines: placed,
    box: { left: start, top: y * page.height - height / 2, width: Math.max(...placed.map(line => line.width)), height }
  };
}

// The events a student attended and organized and their place in the top 3, side by side with a thin line between them.
// Only what they have is shown, and the row stays around its middle. Icons are drawn on 24 by 24.
// stacked: the icon, the number and the label are under each other. Without it the icon is left of the number, as in older designs.
const ICONS = {
  attended: 'M4 6H20V20H4ZM4 10.5H20M8 3.5V7.5M16 3.5V7.5M8.5 15L11 17.3L15.5 13',
  organized:
    'M12 4.5A3 3 0 1 1 12 10.5A3 3 0 1 1 12 4.5M6 19.5C6 11.5 18 11.5 18 19.5ZM4.8 8A2.2 2.2 0 1 0 6.5 11.8M2 17.5C2 15.5 2.8 14.4 4.2 13.9M19.2 8A2.2 2.2 0 1 1 17.5 11.8M22 17.5C22 15.5 21.2 14.4 19.8 13.9',
  rank: 'M12 3L14.7 8.8L21 9.6L16.4 13.9L17.6 20.2L12 17.1L6.4 20.2L7.6 13.9L3 9.6L9.3 8.8Z'
};
const PLACES = ['', '1st', '2nd', '3rd'];
export const HIGHLIGHT_LABELS = { attended: 'Events Attended', organized: 'Events Organized', rank: 'Rank' };
const DIVIDER = '#c8a04a',
  LABEL = '#4a4350';
// Lengths are in points; a path starts at its own left and top.
export function placeHighlights(layer, page, { count, organized, rank }, measure) {
  const labelOf = (key, value) => {
    const label = layer.labels?.[key] || HIGHLIGHT_LABELS[key];
    return value === 1 ? label.replace(/^Events\b/, 'Event') : label;
  };
  const parts = [
    count > 0 && { key: 'attended', value: String(count), label: labelOf('attended', count) },
    organized > 0 && { key: 'organized', value: String(organized), label: labelOf('organized', organized) },
    PLACES[rank] && { key: 'rank', value: PLACES[rank], label: labelOf('rank') }
  ]
    .filter(Boolean)
    .map(part => ({ ...part, number: measure(part.value, 1, 'bold'), words: measure(part.label, 0.5, 'semibold') })); // for a text size of 1
  const icon = 1.15,
    gap = 0.35,
    { stacked } = layer,
    one = Math.max(0, ...parts.flatMap(part => [stacked ? Math.max(icon, part.number) : icon + gap + part.number, part.words])) + 2;
  const size = Math.min(layer.size, (page.width * (1 - 2 * EDGE)) / Math.max(1, parts.length * one)),
    width = parts.length * one * size,
    height = (stacked ? 3.1 : 2.1) * size;
  const left = layer.x * page.width - width * (layer.align === 'left' ? 0 : layer.align === 'right' ? 1 : 0.5),
    top = layer.y * page.height - height / 2;
  return {
    box: { left, top, width, height },
    dividers: parts
      .slice(1)
      .map((_, index) => ({ left: left + (index + 1) * one * size, top, height, width: size * 0.04, color: DIVIDER })),
    items: parts.map((part, index) => {
      const middle = left + (index + 0.5) * one * size,
        start = middle - ((stacked ? icon : icon + gap + part.number) * size) / 2,
        baseline = top + (stacked ? 2.05 : 1) * size;
      return {
        icon: {
          path: ICONS[part.key],
          left: start,
          top: stacked ? top : baseline - ((CAP_HEIGHT + icon) * size) / 2,
          scale: (icon * size) / 24,
          lineWidth: 1.6
        },
        texts: [
          {
            text: part.value,
            weight: 'bold',
            size,
            color: layer.color,
            left: stacked ? middle - (part.number * size) / 2 : start + (icon + gap) * size,
            baseline
          },
          {
            text: part.label,
            weight: 'semibold',
            size: size * 0.5,
            color: LABEL,
            left: middle - (part.words * size) / 2,
            baseline: top + (stacked ? 2.95 : 1.95) * size
          }
        ]
      };
    })
  };
}
export function placeImage({ x, y, width, ratio }, page) {
  const wide = width * page.width,
    high = wide * ratio;
  return { width: wide, height: high, left: x * page.width - wide / 2, top: y * page.height - high / 2 };
}
// path: the shape from its own left and top.
export function placeShape({ kind, x, y, width, height }, page) {
  const w = width * page.width,
    h = height * page.height,
    rx = w / 2,
    ry = h / 2;
  const path =
    kind === 'ellipse'
      ? `M0 ${ry}A${rx} ${ry} 0 1 1 ${w} ${ry}A${rx} ${ry} 0 1 1 0 ${ry}Z`
      : kind === 'diamond'
        ? `M${rx} 0L${w} ${ry}L${rx} ${h}L0 ${ry}Z`
        : `M0 0H${w}V${h}H0Z`;
  return { width: w, height: h, left: x * page.width - rx, top: y * page.height - ry, path };
}

// One line cut into parts that each read in one direction, from the left of the page to the right, so Arabic with
// English words or numbers in it is printed as it is read. The line starts from the side of its first letter.
const RIGHT = /[\p{Script=Arabic}\p{Script=Hebrew}،؛؟]/u,
  LETTER = /\p{L}/u;
export function readingRuns(line) {
  const parts = (line.match(/\p{Nd}+(?:[.,:/-]\p{Nd}+)*|[^]/gu) || []).map(text => ({
    text,
    side: /^\p{Nd}/u.test(text) ? 'number' : RIGHT.test(text) ? 'right' : LETTER.test(text) ? 'left' : ''
  }));
  const start = parts.find(item => ['left', 'right'].includes(item.side))?.side || 'left';
  let letters = start;
  for (const item of parts)
    if (item.side === 'number') {
      if (letters === 'left') item.side = 'left';
    } else if (item.side) letters = item.side;
  const reads = side => (side === 'number' ? 'right' : side || start); // spaces around a number in an Arabic sentence belong to the sentence
  parts.forEach((item, index) => {
    if (item.side) return;
    const before = parts.slice(0, index).findLast(other => other.side && !other.neutral),
      after = parts.slice(index).find(other => other.side);
    Object.assign(item, { neutral: true, side: reads(before?.side) === reads(after?.side) ? reads(before?.side) : start });
  });
  const runs = [];
  for (const { text, side } of parts)
    if (runs.at(-1)?.side === side) runs.at(-1).text += text;
    else runs.push({ text, side });
  // Parts of an Arabic sentence follow each other to the left; in a line that starts in Arabic the whole line does.
  const ordered = [];
  if (start === 'right') ordered.push(...runs.reverse());
  else
    for (let at = 0; at < runs.length;) {
      let end = at;
      while (end < runs.length && runs[end].side !== 'left') end++;
      ordered.push(...(end > at ? runs.slice(at, end).reverse() : [runs[end++]]));
      at = end;
    }
  return ordered.map(({ text, side }) => ({ text, rtl: side === 'right' }));
}

const part = value => typeof value === 'number' && value >= 0 && value <= 1;
const between = (value, { min, max }) => typeof value === 'number' && value >= min && value <= max;
const isColor = value => /^#[0-9a-f]{6}$/i.test(String(value));
const cleanText = value =>
  typeof value === 'string'
    ? value
        .normalize('NFC')
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]/g, ' ')
        .trim()
    : '';
const READ = {
  words({ size, color, align, weight, italic, spacing = 0, room }) {
    return (
      between(size, SIZE) &&
      isColor(color) &&
      ALIGNMENTS.includes(align) &&
      Object.hasOwn(WEIGHTS, weight) &&
      between(spacing, SPACING) && {
        size,
        color: color.toLowerCase(),
        align,
        weight,
        ...(italic === true && { italic }),
        ...(spacing && { spacing }),
        ...(part(room) && room > 0 && { room })
      }
    );
  },
  text(input) {
    const words = READ.words(input),
      text = cleanText(input.text);
    return words && text && text.length <= LIMITS.letters && { ...words, text };
  },
  highlights({ size, color, align, labels, stacked }) {
    // Saved with the usual words too, so an issued certificate keeps them.
    const own = Object.fromEntries(
      Object.entries(HIGHLIGHT_LABELS).map(([key, usual]) => [key, cleanText(labels?.[key]).replace(/\n/g, ' ') || usual])
    );
    return (
      between(size, SIZE) &&
      isColor(color) &&
      ALIGNMENTS.includes(align) &&
      Object.values(own).every(label => label.length <= LIMITS.label) && {
        size,
        color: color.toLowerCase(),
        align,
        labels: own,
        ...(stacked === true && { stacked })
      }
    );
  },
  image: ({ fileId, width, ratio }) =>
    /^[a-f0-9]{24}$/.test(String(fileId)) &&
    between(width, IMAGE_WIDTH) &&
    between(ratio, { min: 0.001, max: 1000 }) && { fileId: String(fileId), width, ratio },
  shape: ({ kind, width, height, color, thickness = 0 }) =>
    Object.hasOwn(SHAPES, kind) &&
    between(width, SHAPE_SIDE) &&
    between(height, SHAPE_SIDE) &&
    isColor(color) &&
    between(thickness, THICKNESS) && { kind, width, height, color: color.toLowerCase(), thickness }
};
function readLayer(input) {
  const { type, x, y, hidden, locked } = input || {},
    automatic = Object.hasOwn(AUTOMATIC, type);
  if (!part(x) || !part(y) || (!automatic && !['text', 'image', 'shape'].includes(type))) return null;
  const own = READ[automatic && type !== 'highlights' ? 'words' : type](input),
    title = cleanText(input.title).slice(0, LIMITS.label);
  return own
    ? { type, x, y, ...own, ...(hidden === true && { hidden }), ...(locked === true && { locked }), ...(title && { title }) }
    : null;
}
// The saved form of the whole layout, or null when something is missing or out of range. The student's name is always
// printed, and an automatic layer is there once.
export function readFields(input) {
  const found = layersOf(input);
  if (!Array.isArray(found) || found.length > LIMITS.layers) return null;
  const layers = found.map(readLayer),
    automatic = layers.map(layer => layer?.type).filter(type => Object.hasOwn(AUTOMATIC, type));
  return layers.includes(null) ||
    new Set(automatic).size < automatic.length ||
    !layers.some(layer => layer.type === 'name' && !layer.hidden)
    ? null
    : { layers };
}
