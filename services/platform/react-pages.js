// Every page of the site is a React file in client/views; there are no .html files.
// build/react-pages.mjs (npm run build:react) is their finished HTML,
// so requests are answered from memory.
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const bundlePath = path.resolve(__dirname, '../../build/react-pages.mjs');

// <Slot name="BUNDLE:event-modal" /> in a page stands for that React bundle's module script, with its ?v= hash.
const defaultIcon =
  '<link rel="icon" type="image/png" sizes="192x192" href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png">';
let pages = {};
let bundles = {};
let routes = new Map();
let loadedMtimeMs = 0;
let reloadInFlight = null;

const withAssets = (html, currentBundles = bundles) => {
  const page = html.replace(/<!-- BUNDLE:([\w/-]+) -->/g, (_, name) => {
    if (!currentBundles[name]) throw new Error(`No React bundle for ${name}`);
    return `<script type="module" src="${currentBundles[name]}"></script>`;
  });
  return /<link\b[^>]*\brel="icon"/i.test(page) ? page : page.replace('</head>', defaultIcon + '</head>');
};

function applyModule(mod, mtimeMs) {
  const nextPages = mod.pages || {};
  const nextBundles = mod.bundles || {};
  const nextRoutes = new Map(
    Object.entries(nextPages)
      .filter(([key]) => key.startsWith('/'))
      .map(([key, html]) => [key, withAssets(html, nextBundles)])
  );
  nextRoutes.set('/', nextRoutes.get('/index.html'));
  pages = nextPages;
  bundles = nextBundles;
  routes = nextRoutes;
  loadedMtimeMs = mtimeMs;
}

applyModule(
  require(bundlePath),
  (() => {
    try {
      return fs.statSync(bundlePath).mtimeMs;
    } catch {
      return 0;
    }
  })()
);

const isLocalRuntime = !process.env.VERCEL && !process.env.NODE_TEST_CONTEXT;
const isLocalRequest = req => ['localhost', '127.0.0.1', '::1'].includes(String(req?.hostname || '').toLowerCase());
function maybeReloadBundle(req = null) {
  if (!isLocalRuntime) return null;
  if (req && !isLocalRequest(req) && process.env.NODE_ENV === 'production') return null;
  let mtimeMs = 0;
  try {
    mtimeMs = fs.statSync(bundlePath).mtimeMs;
  } catch {
    return null;
  }
  if (!mtimeMs || mtimeMs === loadedMtimeMs) return null;
  if (!reloadInFlight) {
    reloadInFlight = import(`${pathToFileURL(bundlePath).href}?t=${mtimeMs}`)
      .then(mod => {
        applyModule(mod, mtimeMs);
      })
      .catch(() => {})
      .finally(() => {
        reloadInFlight = null;
      });
  }
  return reloadInFlight;
}
if (isLocalRuntime) {
  try {
    const watcher = fs.watch(path.dirname(bundlePath), (_, filename) => {
      if (!filename || filename === path.basename(bundlePath)) void maybeReloadBundle();
    });
    if (typeof watcher.unref === 'function') watcher.unref();
  } catch {
    /* ignore watcher limits */
  }
}

// A public page by URL path (/pages/saved.html), or undefined.
const publicPage = urlPath => routes.get(urlPath);

// A template only the server uses (private:error-page, private:admin-dashboard).
function privatePage(name) {
  const html = pages['private:' + name] && withAssets(pages['private:' + name]);
  if (!html) throw new Error(`Unknown private page ${name}`);
  return html;
}

// Answer with a page; res.send adds the ETag and answers 304 when the browser's copy is current.
function sendPage(res, urlPath) {
  const pending = maybeReloadBundle(res.req);
  if (pending) return pending.then(() => sendPageNow(res, urlPath));
  return sendPageNow(res, urlPath);
}

function sendPageNow(res, urlPath) {
  const html = publicPage(urlPath);
  if (!html) throw new Error(`Unknown page ${urlPath}`);
  res.type('html');
  if (isLocalRequest(res.req)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  }
  return res.send(html);
}

// Serves the public pages at their URLs (GET/HEAD), where express.static used to serve files.
function servePages(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const pending = maybeReloadBundle(req);
  if (pending) {
    return pending.then(() => (routes.has(req.path) ? sendPageNow(res, req.path) : next())).catch(next);
  }
  if (!routes.has(req.path)) return next();
  return sendPageNow(res, req.path);
}

// The browser bundle of a page with React logic (pages/miu-attendance), with its ?v= hash.
function bundleUrl(name) {
  if (!bundles[name]) throw new Error(`No React bundle for ${name}`);
  return bundles[name];
}

module.exports = { publicPage, privatePage, sendPage, servePages, bundleUrl };
