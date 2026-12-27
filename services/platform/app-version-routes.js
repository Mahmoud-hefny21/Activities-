// The version of the site, asked by installed apps to know when to reload.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');

function registerAppVersion(app) {
  // Public, non-sensitive deployment marker used by installed PWAs to detect a
  // newly deployed site while they remain open.
  app.get('/api/pwa/version', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    let localVersion = '';
    // APP_VERSION is the build's commit id on self-hosted deployments (set in the Docker image).
    if (!process.env.APP_VERSION && !process.env.VERCEL_DEPLOYMENT_ID && !process.env.VERCEL_GIT_COMMIT_SHA && !process.env.VERCEL_URL) {
      const hash = crypto.createHash('sha256');
      const roots = ['public', 'build', 'services', 'api', 'server.js', 'database'];
      const extensions = new Set(['.css', '.js', '.mjs', '.json', '.webmanifest']);
      const visit = relativePath => {
        const absolutePath = path.join(root, relativePath);
        let info;
        try {
          info = fs.statSync(absolutePath);
        } catch {
          return;
        }
        if (info.isDirectory()) {
          for (const entry of fs.readdirSync(absolutePath).sort()) visit(path.join(relativePath, entry));
        } else if (extensions.has(path.extname(relativePath).toLowerCase())) {
          hash.update(`${relativePath}:${info.size}:${info.mtimeMs};`);
        }
      };
      roots.forEach(visit);
      localVersion = `local-${hash.digest('hex').slice(0, 20)}`;
    }
    res.json({
      version:
        process.env.APP_VERSION ||
        process.env.VERCEL_DEPLOYMENT_ID ||
        process.env.VERCEL_GIT_COMMIT_SHA ||
        process.env.VERCEL_URL ||
        localVersion
    });
  });
}

module.exports = { registerAppVersion };
