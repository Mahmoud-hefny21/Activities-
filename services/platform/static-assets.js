const path = require('path');

const IMMUTABLE = 'public, max-age=31536000, immutable';
const IMAGES = 'public, max-age=86400, stale-while-revalidate=604800';
// Vite writes shared chunks and their CSS as chunks/<name>-<8 char content hash>.<ext>
// (scripts/react-site/build.mjs). A changed file always gets a new name, so they never go stale.
// Only this folder is trusted: other names such as calendar.js or modal-controls.css merely look hashed.
const HASHED_CHUNK = /^\/assets\/react\/chunks\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|mjs|css)$/;
const IMAGE_FILE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico)$/i;

// Hashed chunks are cached for a year (CDN included). Other code assets (entry files, classic
// scripts, css, manifests, the service worker) are revalidated on each request: browsers and
// service workers may keep a local fallback, but must ask the server before using it online.
// Images under /assets/img are cached for a day and revalidated in the background for a week.
function staticAssetHeaders(res, filePath) {
  // A font file never changes under its name; kept, so text is drawn in it at once on the next page.
  if (/\.woff2$/i.test(filePath)) return void res.setHeader('Cache-Control', IMMUTABLE);
  const hostname = String(res.req.hostname || '').toLowerCase();
  if (['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    return;
  }
  const requestPath = String(res.req.path || '');
  if (!requestPath.startsWith('/assets/')) return;
  if (HASHED_CHUNK.test(requestPath)) {
    res.setHeader('Cache-Control', IMMUTABLE);
    return;
  }
  if (requestPath.startsWith('/assets/img/') && IMAGE_FILE.test(requestPath)) {
    res.setHeader('Cache-Control', IMAGES);
    return;
  }
  const codeAsset = /\.(?:css|js|mjs|json|webmanifest)$/i.test(path.extname(filePath));
  if (codeAsset) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.setHeader('CDN-Cache-Control', 'no-store');
  }
}
module.exports = { staticAssetHeaders };
