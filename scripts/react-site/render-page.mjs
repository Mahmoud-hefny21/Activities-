// One page's document from its React module: <html><head>Head + its bundle</head><body>Body</body></html>.
// Components (fragment = true: the header and footer) render as their markup alone.
// Used while building build/react-pages.mjs, which Express loads (services/platform/react-pages.js).
import { createElement as h } from 'react';
import { asset } from '../../client/components/shared/page-head.jsx';
import { renderStatic } from './render-static.mjs';

export function renderPage(module, { key, script, preloads, spa }) {
  const { Head, Body, fragment, htmlProps = {}, bodyProps = {} } = module;
  if (fragment) return renderStatic(h(Body)) + '\n';
  const head = h(
    'head',
    null,
    // Apply the saved theme before any stylesheet can paint. Offline loads it after its theme-color meta.
    key !== '/offline.html' && h('script', { src: asset('/assets/js/offline-theme.js') }),
    Head && h(Head),
    script && h('script', { type: 'module', src: script }),
    preloads.map(href => h('link', { key: href, rel: 'modulepreload', href }))
  );
  const rootProps = spa ? { ...htmlProps, 'data-spa': true } : htmlProps;
  return '<!DOCTYPE html>\n' + renderStatic(h('html', rootProps, head, h('body', bodyProps, h(Body)))) + '\n';
}
