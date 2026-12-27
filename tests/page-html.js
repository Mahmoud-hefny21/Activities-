// A page's document as Express serves it (rendered from client/views; there are no .html files).
// Accepts the old file-style names too: 'public/index.html', '../public/pages/x.html', 'private/error-page.html'.
const { pages } = require('../build/react-pages.mjs');

function pageHtml(name) {
  const rel = String(name)
    .replace(/\\/g, '/')
    .replace(/^.*?\b(public|private)\//, '$1/');
  const key = rel.startsWith('private/')
    ? 'private:' + rel.slice('private/'.length).replace(/\.html$/, '')
    : rel.startsWith('public/')
      ? rel.slice('public'.length)
      : rel;
  const html = pages[key];
  if (!html) throw new Error(`No page ${name}`);
  return html;
}

const pageExists = name => {
  try {
    pageHtml(name);
    return true;
  } catch {
    return false;
  }
};

module.exports = { pageHtml, pageExists, pages };
