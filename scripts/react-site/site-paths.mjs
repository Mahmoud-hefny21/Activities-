// Where the site's React files live:
//   client/views/<path>.jsx      the page served at /<path>.html
//   client/templates/<name>.jsx  a server-only template (private:<name>: error page, admin dashboard)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const CLIENT_DIR = path.join(ROOT, 'client');
export const VIEWS_DIR = path.join(CLIENT_DIR, 'views');
export const TEMPLATES_DIR = path.join(CLIENT_DIR, 'templates');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : file.endsWith('.jsx') ? [file] : [];
  });
}
export const allSources = () => [...walk(VIEWS_DIR), ...walk(TEMPLATES_DIR)];

const slash = file => file.split(path.sep).join('/');
export const isTemplate = sourceFile => !path.relative(TEMPLATES_DIR, sourceFile).startsWith('..');
// "pages/saved" for client/views/pages/saved.jsx (its URL without .html, and its bundle name);
// "templates/error-page" for client/templates/error-page.jsx.
export const entryName = sourceFile =>
  isTemplate(sourceFile)
    ? 'templates/' + slash(path.relative(TEMPLATES_DIR, sourceFile)).replace(/\.jsx$/, '')
    : slash(path.relative(VIEWS_DIR, sourceFile)).replace(/\.jsx$/, '');
