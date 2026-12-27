import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

test('letting go of a text selection outside a popup keeps it open; a click outside closes it', () => {
  const source = readFileSync('public/assets/js/shared.js', 'utf8').replace(/\r/g, '');
  const start = source.indexOf('// Selecting text in a popup');
  new Function(source.slice(start, source.indexOf('// Every club logo on the site', start)))();
  document.body.innerHTML = '<dialog open><p>text</p><button><b>Save</b></button></dialog>';
  const dialog = document.querySelector('dialog'),
    close = vi.fn(),
    save = vi.fn();
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });
  document.querySelector('button').addEventListener('click', save);
  const press = (down, up) => {
    down.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    up.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  };
  press(document.querySelector('p'), dialog);
  expect(close).not.toHaveBeenCalled();
  press(document.querySelector('b'), document.querySelector('button'));
  expect(save).toHaveBeenCalledOnce();
  press(dialog, dialog);
  expect(close).toHaveBeenCalledOnce();
});
