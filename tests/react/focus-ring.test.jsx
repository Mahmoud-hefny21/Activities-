import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the ring around what is selected shows only for whoever moves with Tab', () => {
  new Function(readFileSync('public/assets/js/theme.js', 'utf8'))();
  const root = document.documentElement;
  expect(root.hasAttribute('data-no-ring')).toBe(true);
  dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
  expect(root.hasAttribute('data-no-ring')).toBe(true);
  dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  expect(root.hasAttribute('data-no-ring')).toBe(false);
  dispatchEvent(new Event('pointerdown'));
  expect(root.hasAttribute('data-no-ring')).toBe(true);
  expect(readFileSync('client/styles/foundation.css', 'utf8')).toContain('html:root[data-no-ring] body :focus-visible');
});
