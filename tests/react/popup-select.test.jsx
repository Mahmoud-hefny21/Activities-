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

test('a list opens down while it fits there, and up only when it does not', () => {
  const source = readFileSync('client/scripts/shared/09-dropdowns.js', 'utf8');
  const body = source.slice(source.indexOf('const positionMenu'), source.indexOf('const openMenu'));
  const positionMenu = new Function(body + 'return positionMenu;')();
  window.innerHeight = 800;
  const place = (top, listHeight) => {
    const menu = document.createElement('div');
    Object.defineProperty(menu, 'scrollHeight', { value: listHeight });
    positionMenu({ getBoundingClientRect: () => ({ top, bottom: top + 40, left: 20, width: 300 }) }, menu);
    return menu.style.top === 'auto' ? 'up' : 'down';
  };
  expect(place(620, 100)).toBe('down');
  expect(place(620, 400)).toBe('up');
  expect(place(720, 100)).toBe('up');
  expect(place(100, 400)).toBe('down');
});
