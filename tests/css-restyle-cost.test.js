const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const cssIn = folder =>
  fs
    .readdirSync(path.join(root, folder), { recursive: true })
    .filter(name => name.endsWith('.css'))
    .map(name => path.join(folder, name));

// One such rule makes the browser restyle the whole page each time anything is added to it.
test('a rule with :has() ends in a class or id, not in "any element"', () => {
  const found = [];
  for (const file of [...cssIn('client/styles'), ...cssIn('public/assets/css')]) {
    const css = fs
      .readFileSync(path.join(root, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@media print \{(?:[^{}]|\{[^{}]*\})*\}/g, '');
    for (const [, selectors] of css.matchAll(/([^{};]+)\{/g)) {
      if (!selectors.includes(':has(')) continue;
      // Brackets are emptied from the inside out; "H" marks a :has() that stood there.
      let flat = selectors;
      for (let before; before !== flat;) {
        before = flat;
        flat = flat
          .replace(/:has\([^()]*\)/g, 'H')
          .replace(/:not\([^()]*\)/g, all => (all.includes('H') ? 'H' : ''))
          .replace(/:[\w-]+\(([^()]*)\)/g, (_, inside) => (inside.includes('H') ? 'H' : '') + (/[.#[]/.test(inside) ? '.x' : ''));
      }
      for (const selector of flat.split(',')) {
        const parts = selector.trim().split(/\s*[>+~]\s*|\s+/);
        const last = parts.pop().replace(/::?[\w-]+/g, '');
        if (parts.join().includes('H') && /^(?:\*|div|button|a|span)?$/.test(last)) found.push(`${file}: ${selector.trim()}`);
      }
    }
  }
  assert.deepEqual(found, []);
});
