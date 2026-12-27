// Shared <head> pieces (client/components/shared/page-head.jsx): the server output and the SPA's head swap
// must see the same tags as when every page wrote them out by hand.
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { headSpec } from '../../client/app/head.js';
import { asset } from '../../client/components/shared/page-head.jsx';
import * as events from '../../client/views/pages/events.jsx';
import * as home from '../../client/views/index.jsx';

test('asset() adds the one central version, and leaves unknown assets alone', () => {
  expect(asset('/assets/css/base.css')).toMatch(/^\/assets\/css\/base\.css\?v=\w+$/);
  expect(asset('/assets/css/not-a-file.css')).toBe('/assets/css/not-a-file.css');
});

test('the SPA head swap still reads viewport, title, stylesheets and scripts through the shared components', () => {
  for (const page of [events, home]) {
    const spec = headSpec(page.Head);
    expect(spec.viewport).toBe('width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover');
    expect(spec.title).toMatch(/MIU Activities/);
    expect(spec.styles).toContain(asset('/assets/css/site-theme.css'));
    expect(spec.scripts).toContain(asset('/assets/js/pwa-register.js'));
  }
});

test('the shared components render the same tags the pages used to write', () => {
  const html = renderToStaticMarkup(events.Head());
  for (const tag of ['<link rel="manifest" href="/manifest.webmanifest"/>', '<meta charSet="UTF-8"/>', '<meta name="viewport"'])
    expect(html).toContain(tag);
  expect(html).toContain(
    '<link rel="apple-touch-icon" href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png"/>'
  );
  expect(html).toContain('<link rel="preload" as="font" type="font/woff2" href="/assets/fonts/inter-latin.woff2" crossorigin=""/>');
  expect(html).toContain('<link rel="stylesheet" href="' + asset('/assets/css/fonts.css') + '"/>');
  expect(html).not.toContain('fonts.googleapis.com');
});
