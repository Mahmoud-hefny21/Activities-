import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, expect, test, vi } from 'vitest';

const { pages } = createRequire(import.meta.url)('../page-html.js');
const source = readFileSync('public/assets/js/offline-theme.js', 'utf8');

afterEach(() => vi.unstubAllGlobals());

test('every document restores the theme synchronously before styles and body content', () => {
  for (const [url, html] of Object.entries(pages)) {
    if (!html.includes('<head>')) continue;
    const head = html.split('</head>')[0];
    const scripts = head.match(/<script[^>]*offline-theme\.js[^>]*>/g);
    expect(scripts, url).toHaveLength(1);
    expect(scripts[0], url).toMatch(/^<script src="\/assets\/js\/offline-theme\.js\?v=[^"]+">$/);
    expect(head.indexOf(scripts[0]), url).toBeLessThan(head.indexOf('rel="stylesheet"'));
  }
});

test.each(['dark', 'light', null])('refresh restores %s before deferred scripts run', saved => {
  vi.stubGlobal('fetch', vi.fn());
  const page = new DOMParser().parseFromString(pages['/index.html'], 'text/html');
  const storage = { getItem: vi.fn(() => saved) };
  const apply = new Function('document', 'localStorage', source);
  apply(page, storage);
  expect(storage.getItem).toHaveBeenCalledWith('miu-site-theme');
  expect(page.documentElement.dataset.theme).toBe(saved || 'light');
  expect(fetch).not.toHaveBeenCalled();
});

test('offline browser color follows the saved theme and blocked storage is tolerated', () => {
  const page = new DOMParser().parseFromString(pages['/offline.html'], 'text/html');
  const apply = new Function('document', 'localStorage', source);
  apply(page, {
    getItem() {
      throw new Error('blocked');
    }
  });
  expect(page.documentElement.dataset.theme).toBe('light');
  apply(page, { getItem: () => 'dark' });
  expect(page.querySelector('meta[name="theme-color"]').content).toBe('#0b1220');
});
