// Dependency-free, deterministic assembly. Checked-in assets keep deployment unchanged.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const joined = require('../client/styles/manifest.json');
const check = process.argv.includes('--check');
// Git may give the parts and the built file different line endings on Windows, so only the text is compared.
const text = bytes => bytes.toString('utf8').replace(/\r\n/g, '\n');
const same = (file, a, b) => (/\.css$|assets\/js\//.test(file) ? text(a) === text(b) : a.equals(b));
const assets = [
  ...joined.map(({ output, sources }) => [output, Buffer.concat(sources.map(file => fs.readFileSync(path.join(root, file))))]),
  ['public/assets/vendor/exceljs.min.js', fs.readFileSync(require.resolve('exceljs/dist/exceljs.min.js'))],
  ['public/assets/vendor/exceljs.LICENSE', fs.readFileSync(path.join(path.dirname(require.resolve('exceljs/package.json')), 'LICENSE'))]
];
for (const [file, bytes] of assets) {
  const destination = path.join(root, file);
  if (check) {
    if (!fs.existsSync(destination) || !same(file, fs.readFileSync(destination), bytes)) {
      throw new Error(`${file} is out of date. Run npm run build:frontend.`);
    }
  } else {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    if (!fs.existsSync(destination) || !same(file, fs.readFileSync(destination), bytes)) fs.writeFileSync(destination, bytes);
  }
}
console.log(
  `Frontend assets ${check ? 'verified' : 'assembled'}: stylesheets, classic scripts and the installed ExcelJS browser distribution.`
);
