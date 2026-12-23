import fs from 'node:fs';
import { afterEach, expect, test } from 'vitest';

const load = path => (0, eval)(fs.readFileSync(path, 'utf8'));
const shown = () => [...document.querySelectorAll('.miu-select-option')].filter(item => !item.hidden).map(item => item.firstChild.textContent);
const type = value => { const box = document.querySelector('.miu-select-search'); box.value = value; box.dispatchEvent(new Event('input')); };
afterEach(() => { document.body.innerHTML = ''; });

test('a dropdown with data-search finds people by name or email; the others stay as they were', async () => {
  document.body.innerHTML = `<select id="people" data-search="Search by name"><option value="">Choose a member</option><option value="ada@x.test">Ada Omar</option><option value="mona@x.test">Mona Ali</option></select>
    <select id="plain"><option value="a">A</option></select>`;
  load('public/assets/js/search-text.js'); load('public/assets/js/shared.js');
  await new Promise(resolve => setTimeout(resolve, 60));
  const [people, plain] = document.querySelectorAll('.miu-select-trigger');
  people.click();
  expect(shown()).toEqual(['Choose a member', 'Ada Omar', 'Mona Ali']);
  type('ali mona'); expect(shown()).toEqual(['Mona Ali']);
  type('ada@x'); expect(shown()).toEqual(['Ada Omar']);
  type('zz'); expect(shown()).toEqual([]);
  expect(document.querySelector('.miu-select-none').textContent).toBe('No one matches that search.');
  type('mona'); document.querySelector('.miu-select-option:not([hidden])').click();
  expect(document.getElementById('people').value).toBe('mona@x.test');
  expect(document.querySelector('.miu-select-menu')).toBeNull();
  plain.click();
  expect(document.querySelector('.miu-select-search')).toBeNull();
});
