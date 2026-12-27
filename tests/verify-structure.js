// Static frontend regression checks. No running backend or database is required.
// Pages are React (client/views), checked here as Express serves them; public/ holds assets.
// Run: node tests/verify-structure.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { resolveLegacyImage } = require('../services/platform/legacy-images');
const { pages, pageExists } = require('./page-html');
const root = path.resolve(__dirname, '..');
const publicRoot = path.join(root, 'public');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
const files = walk(publicRoot);
assert.ok(!files.some(file => file.endsWith('.html')), 'Pages are React (client/views); public/ holds no .html files');
let scripts = 0,
  inlineScripts = 0,
  references = 0;
const read = file => fs.readFileSync(file, 'utf8');
const relative = file => (file.startsWith('/') || file.startsWith('private:') ? file : path.relative(root, file));
// Existing standalone templates intentionally omit the injected site shell.
const standaloneTemplates = new Set([
  '/404.html',
  '/500.html',
  '/offline.html',
  'private:error-page',
  '/dashboards/miu-events-dashboard.html',
  '/pages/event-reports.html',
  '/pages/miu-attendance.html',
  '/pages/my-attendance-task.html',
  '/pages/report-downloads.html',
  '/speaker-intake.html'
]);
function checkAsset(url, source) {
  if (!url.startsWith('/assets/') && !url.startsWith('/components/')) return;
  const pathname = url.split(/[?#]/)[0];
  if (pathname.startsWith('/components/')) {
    assert.ok(pageExists(pathname), `${relative(source)} references missing component ${url}`);
    references++;
    return;
  }
  const file = path.join(publicRoot, pathname);
  assert.ok(
    (fs.existsSync(file) && fs.statSync(file).isFile()) || resolveLegacyImage(pathname) !== pathname,
    `${relative(source)} references missing asset ${url}`
  );
  references++;
}
const stale = /assets\/css\/style\.css|assets\/js\/script\.js/;
const documents = Object.entries(pages);
for (const [page, source] of documents) {
  assert.ok(!stale.test(source), `Stale monolith reference in ${page}`);
  for (const match of source.matchAll(/<(?:script|link|img)\b[^>]*\b(?:src|href)=["']([^"']+)["'][^>]*>/gi)) checkAsset(match[1], page);
  for (const match of source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/.test(match[1]) || !match[2].trim() || /application\/(?:ld\+)?json/.test(match[1])) continue;
    new vm.Script(match[2], { filename: `${page} inline script` });
    inlineScripts++;
  }
  if (!page.startsWith('/components/') && !standaloneTemplates.has(page)) {
    for (const css of ['base.css', 'responsive.css', 'dark-theme.css'])
      assert.ok(source.includes(`/assets/css/${css}`), `${page} missing ${css}`);
    assert.ok(source.includes('/assets/js/layout.js'), `${page} missing shared layout`);
    if (page !== '/attendance.html') assert.ok(source.includes('id="site-footer"'), `${page} missing shared footer`);
  }
  const dependencies = [...source.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map(match => match[1].split(/[?#]/)[0]);
  const usesShared = dependencies.some(url => url.startsWith('/assets/js/') && read(path.join(publicRoot, url)).includes('window.MiuUI.'));
  if (usesShared) {
    const features = source.replace(/<script src="\/assets\/js\/offline-theme\.js[^"]*"><\/script>/, '');
    const sharedIndex = features.indexOf('/assets/js/shared.js');
    assert.ok(
      sharedIndex >= 0 && sharedIndex < features.indexOf('<script') + 100,
      `${page} must load shared primitives before feature scripts`
    );
    assert.match(source, /<script src="\/assets\/js\/shared\.js[^"\s]*"><\/script>/, `${page} shared script must be synchronous`);
  }
}
for (const file of files) {
  if (!/\.(css|js)$/.test(file)) continue;
  const source = read(file);
  assert.ok(!stale.test(source), `Stale monolith reference in ${relative(file)}`);
  // public/assets/react/ is Vite's ES module output (already parsed by the build); vm.Script reads classic scripts only.
  const isReactBuild = file.includes(`${path.sep}assets${path.sep}react${path.sep}`);
  if (file.endsWith('.js')) {
    if (!isReactBuild) new vm.Script(source, { filename: relative(file) });
    scripts++;
  }
  for (const match of source.matchAll(/["'](\/(?:assets|components)\/[^"'\s`$]+)["']/g)) checkAsset(match[1], file);
}
const homepage = require('../services/platform/react-pages').publicPage('/index.html');
const positions = [
  '/assets/js/auth-route-pending.js',
  '/assets/js/clubs-page.js',
  '/assets/react/dashboard-sidebar.js',
  '/assets/react/home-page.js',
  '/assets/js/layout.js'
].map(url => homepage.indexOf(url));
assert.doesNotMatch(homepage, /\/assets\/js\/app-(?:home|forms|dashboard)\.js/, 'The homepage uses the React entry');
assert.ok(
  positions.every((pos, index) => pos >= 0 && (!index || pos > positions[index - 1])),
  'Homepage guards and React entry load in order'
);
assert.ok(
  homepage.indexOf("document.documentElement.classList.add('auth-route-pending')") < homepage.indexOf('<body'),
  'Keep the authentication guard before page rendering'
);
for (const component of ['site-header.html', 'site-footer.html']) assert.ok(pageExists('/components/' + component));
console.log(
  `Structure passed: ${documents.length} React pages, ${scripts} external scripts, ${inlineScripts} inline scripts, ${references} local asset references; homepage execution order valid.`
);
