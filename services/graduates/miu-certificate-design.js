// The site's own certificate of appreciation: a white A4 page and everything on it as layers, so the template editor can
// change each part. Adding it copies it into the database, so changing this file never changes a design that was already added.
const fs = require('node:fs/promises');
const path = require('node:path');
const { pdfTools, pictureRatio } = require('./certificate-pdf');

const NAME = 'MIU certificate of appreciation';
const BRAND = path.join(__dirname, '../../public/assets/img/brand');
const PICTURES = {
  logo: 'miu-logo-print.png',
  seal: 'certificate-seal.png',
  cornerTop: 'certificate-corner-top.png',
  cornerBottom: 'certificate-corner-bottom.png'
};
const WIDTH = 842,
  HEIGHT = 595,
  MIDDLE = WIDTH / 2,
  LEFT = 205,
  RIGHT = WIDTH - LEFT,
  LINE = 510; // LINE: where the Dean signs
const BURGUNDY = '#8e1b2c',
  GOLD = '#c8a04a',
  BRONZE = '#8f6a1e',
  INK = '#2f2a33',
  PAPER = '#fffdf9';

// Lengths here are points from the top left of the page.
const words = (type, x, y, size, color, weight, more) => ({
  type,
  x: x / WIDTH,
  y: y / HEIGHT,
  size,
  color,
  align: 'center',
  weight,
  ...more
});
const text = (value, x, y, size, color, weight, more) => words('text', x, y, size, color, weight, { text: value, ...more });
const shape = (title, x, y, width, height, color, more) => ({
  type: 'shape',
  kind: 'box',
  title,
  x: x / WIDTH,
  y: y / HEIGHT,
  width: width / WIDTH,
  height: height / HEIGHT,
  color,
  thickness: 0,
  ...more
});

async function miuDesign() {
  const pdf = await pdfTools().PDFDocument.create({ updateMetadata: false }),
    pictures = {},
    ratios = {};
  pdf.addPage([WIDTH, HEIGHT]);
  for (const [name, file] of Object.entries(PICTURES)) {
    pictures[name] = await fs.readFile(path.join(BRAND, file));
    ratios[name] = await pictureRatio(pictures[name]);
  }
  const picture = (name, title, x, y, width, more) => ({
    type: 'image',
    picture: name,
    title,
    x: x / WIDTH,
    y: y / HEIGHT,
    width: width / WIDTH,
    ratio: ratios[name],
    ...more
  });
  const locked = { locked: true },
    corner = 214;
  const layers = [
    shape('Background', MIDDLE, HEIGHT / 2, WIDTH, HEIGHT, PAPER, locked),
    shape('Outer frame', MIDDLE, HEIGHT / 2, WIDTH - 40, HEIGHT - 40, GOLD, { thickness: 1.2, ...locked }),
    shape('Inner frame', MIDDLE, HEIGHT / 2, WIDTH - 50, HEIGHT - 50, GOLD, { thickness: 0.4, ...locked }),
    picture('cornerTop', 'Top corner', corner / 2, corner / 2, corner, locked),
    picture('cornerBottom', 'Bottom corner', WIDTH - corner / 2, HEIGHT - corner / 2, corner, locked),
    picture('logo', 'MIU logo', MIDDLE, 67, 62 / ratios.logo),
    text('CERTIFICATE', MIDDLE, 134, 46, BURGUNDY, 'display', { spacing: 0.11 }),
    text('OF APPRECIATION', MIDDLE, 171, 13, BRONZE, 'semibold', { spacing: 0.38 }),
    shape('Line left of the title', MIDDLE - 144, 171, 70, 1, GOLD),
    shape('Line right of the title', MIDDLE + 144, 171, 70, 1, GOLD),
    text('Misr International University proudly presents this certificate to', MIDDLE, 205, 12.5, INK, 'regular'),
    words('name', MIDDLE, 244, 36, BURGUNDY, 'display', { room: 0.74 }),
    shape('Line under the name', MIDDLE, 279, 340, 0.9, GOLD),
    shape('Diamond under the name', MIDDLE, 279, 8, 8, GOLD, { kind: 'diamond' }),
    words('faculty', MIDDLE, 297, 14, INK, 'semibold'),
    text(
      'in recognition of outstanding participation and valuable contribution\nto university events and student activities.',
      MIDDLE,
      334,
      12,
      INK,
      'regular'
    ),
    { type: 'highlights', x: 0.5, y: 402 / HEIGHT, size: 25, color: BURGUNDY, align: 'center', stacked: true },
    picture('seal', 'Seal', MIDDLE, 507, 77),
    shape('Signature line', LEFT, LINE, 200, 0.9, BRONZE),
    text('Dr. Mohamed EL Sawy', LEFT, LINE + 14, 13, BURGUNDY, 'semibold'),
    text('Dean of Student Life and University Activities', LEFT, LINE + 30, 10, INK, 'regular'),
    words('date', RIGHT, LINE - 13, 14, INK, 'semibold'),
    shape('Date line', RIGHT, LINE, 200, 0.9, BRONZE),
    text('Issued on', RIGHT, LINE + 14, 13, BURGUNDY, 'semibold')
  ];
  return { bytes: Buffer.from(await pdf.save()), page: { width: WIDTH, height: HEIGHT }, pictures, layers };
}

module.exports = { NAME, miuDesign };
