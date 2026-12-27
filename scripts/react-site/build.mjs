// npm run build:react — builds the site from client/ (views/ = pages, templates/ = server-only).
// There are no .html files: Express renders every page from these React files (services/platform/react-pages.js).
//  1. Browser bundles: the React app (client/app, the pages in its routes.js) as
//     public/assets/react/app.js, each other page with React logic (App) or a panel that
//     dashboards embed as public/assets/react/<path>.js, and each client/entries/<name>.jsx
//     (shared React code for pages not converted yet) as public/assets/react/<name>.js.
//  2. Server module: build/react-pages.mjs, the finished HTML of every page (Head + Body, its
//     bundle with a content-hash ?v=, preloads for app pages). It has no code: a page is markup only.
// --check: build nothing, fail if build/react-pages.mjs is out of date (used by check:frontend).
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { CLIENT_DIR, ROOT, allSources, entryName, isTemplate } from './site-paths.mjs';

const check = process.argv.includes('--check');
const OUT_DIR = path.join(ROOT, 'public/assets/react');
const SERVER_FILE = path.join(ROOT, 'build/react-pages.mjs');
const ENTRY_DIR = path.join(ROOT, '.tmp-react-entries');
const slash = file => file.split(path.sep).join('/');
const MOUNT = slash(path.join(CLIENT_DIR, 'lib/mount.jsx'));
const APP_ENTRY = path.join(CLIENT_DIR, 'app/main.jsx');
const MANIFEST = path.join(OUT_DIR, '.vite/manifest.json');
const ENTRIES_DIR = path.join(CLIENT_DIR, 'entries');
const ENTRIES = fs.existsSync(ENTRIES_DIR)
  ? fs
      .readdirSync(ENTRIES_DIR)
      .filter(name => name.endsWith('.jsx'))
      .sort()
      .map(name => path.join(ENTRIES_DIR, name))
  : [];
const sources = allSources();

const server = await createServer({
  configFile: false,
  root: ROOT,
  logLevel: 'error',
  plugins: [react()],
  server: { middlewareMode: true, hmr: false },
  appType: 'custom'
});
const pages = [];
let spaNames;
try {
  for (const file of sources) pages.push({ file, name: entryName(file), module: await server.ssrLoadModule(file) });
  spaNames = Object.keys((await server.ssrLoadModule(path.join(CLIENT_DIR, 'app/routes.js'))).spaPages);
} finally {
  await server.close();
}
for (const name of spaNames) {
  const page = pages.find(item => item.name === name);
  if (!page?.module.App) throw new Error(`client/app/routes.js lists ${name}, which has no App.`);
  page.spa = true;
}
for (const page of pages) if (!page.module.Body) throw new Error(`${slash(path.relative(ROOT, page.file))} must export Body.`);

// createServer above set NODE_ENV=development; bundles must use React's production build.
process.env.NODE_ENV = 'production';
const viteBase = { configFile: false, mode: 'production', root: ROOT, logLevel: 'warn', plugins: [react()], publicDir: false };

// 1. Browser bundles
const clientPages = pages.filter(page => page.module.App && (!page.spa || page.module.panel));
fs.rmSync(ENTRY_DIR, { recursive: true, force: true });
if (!check) {
  const input = { app: APP_ENTRY };
  // Shared React code that pages not yet converted load as a module (client/entries/<name>.jsx).
  for (const file of ENTRIES) input[path.basename(file, '.jsx')] = file;
  for (const page of clientPages) {
    const entry = path.join(ENTRY_DIR, page.name + '.jsx');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    // Only what the browser uses: importing the whole module would ship the page's server-rendered Body too.
    const names = ['App', 'panel', 'panelProps', 'pageProps'].filter(name => page.module[name] !== undefined).join(', ');
    const autoMount = page.module.panel ? ", !new URL(import.meta.url).searchParams.has('inline')" : '';
    fs.writeFileSync(
      entry,
      `import { ${names} } from ${JSON.stringify(slash(page.file))};\nimport { startPage } from ${JSON.stringify(MOUNT)};\nstartPage({ ${names} }${autoMount});\n`
    );
    input[page.name] = entry;
  }
  await build({
    ...viteBase,
    // Chunks are served from /assets/react/, so Vite's preload helper must ask for them there.
    base: '/assets/react/',
    build: {
      outDir: OUT_DIR,
      emptyOutDir: true,
      target: 'es2020',
      manifest: true,
      // strict: shared code never lands in a page's own file. A chunk would import that file without the page's ?v=, so the browser would run it twice.
      rolldownOptions: {
        input,
        preserveEntrySignatures: 'strict',
        output: { entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: 'chunks/[name]-[hash][extname]' }
      }
    }
  });
}
const versions = new Map();
for (const name of [...clientPages.map(page => page.name), 'app', ...ENTRIES.map(file => path.basename(file, '.jsx'))]) {
  const bundle = path.join(OUT_DIR, name + '.js');
  if (!fs.existsSync(bundle)) throw new Error(`Missing bundle ${slash(path.relative(ROOT, bundle))}. Run npm run build:react.`);
  versions.set(name, crypto.createHash('sha256').update(fs.readFileSync(bundle)).digest('hex').slice(0, 10));
}
const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const entryImport = Object.values(manifest).flatMap(chunk =>
  (chunk.imports || []).filter(key => manifest[key]?.isEntry).map(key => `${chunk.file} imports ${manifest[key].file}`)
)[0];
if (entryImport) throw new Error(`${entryImport}: the browser would run that page script twice.`);
// The chunks an app page needs, so its document can start loading them alongside app.js.
const preloadsFor = file => {
  const files = new Set();
  const visit = key => {
    const chunk = manifest[key];
    if (!chunk || files.has(chunk.file)) return;
    if (!chunk.isEntry) files.add(chunk.file);
    (chunk.imports || []).forEach(visit);
  };
  visit(slash(path.relative(ROOT, file)));
  return [...files].sort().map(chunk => `/assets/react/${chunk}`);
};

// 2. Server module. Page keys: the URL path of a public page (/pages/saved.html), or
// "private:<name>" for templates the server fills in itself (error page, admin dashboard).
const pageInfo = pages.map(page => {
  const isPrivate = isTemplate(page.file);
  const bundle = page.spa ? 'app' : page.module.App ? page.name : null;
  return {
    key: isPrivate ? 'private:' + page.name.slice('templates/'.length) : `/${page.name}.html`,
    script: bundle ? `/assets/react/${bundle}.js?v=${versions.get(bundle)}` : null,
    preloads: page.spa ? preloadsFor(page.file) : [],
    spa: Boolean(page.spa)
  };
});
const entry = path.join(ENTRY_DIR, 'server-pages.jsx');
fs.mkdirSync(ENTRY_DIR, { recursive: true });
fs.writeFileSync(
  entry,
  `import { renderPage } from ${JSON.stringify(slash(path.join(ROOT, 'scripts/react-site/render-page.mjs')))};
${pages.map((page, i) => `import * as p${i} from ${JSON.stringify(slash(page.file))};`).join('\n')}
const info = ${JSON.stringify(pageInfo, null, 1)};
// Each page bundle by page name (pages/miu-attendance), for the admin dashboard's embedded tools.
export const bundles = ${JSON.stringify(Object.fromEntries([...clientPages.map(page => page.name), ...ENTRIES.map(file => path.basename(file, '.jsx'))].map(name => [name, `/assets/react/${name}.js?v=${versions.get(name)}`])), null, 1)};
const modules = [${pages.map((_, i) => 'p' + i).join(', ')}];
export const pages = Object.fromEntries(info.map((page, i) => [page.key, renderPage(modules[i], page)]));
`
);
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'react-pages-'));
// One tag on each line, so a change shows as a small diff. The backslash keeps the line break out of the HTML.
const htmlText = html => '`' + html.replace(/[\\`]|\$\{/g, '\\$&').replace(/(?<=[^\n])(?=<\w)/g, '\\\n') + '`';
try {
  await build({
    ...viteBase,
    ssr: { noExternal: true },
    // The server only writes HTML: the browser half of React (1.4 MB) stays out of its bundle.
    resolve: {
      ...viteBase.resolve,
      alias: { ...viteBase.resolve?.alias, 'react-dom/client': slash(path.join(ROOT, 'scripts/react-site/no-client.mjs')) }
    },
    build: {
      ssr: entry,
      outDir,
      emptyOutDir: false,
      target: 'node22',
      minify: false,
      rolldownOptions: { output: { entryFileNames: 'pages.mjs', format: 'es' } }
    }
  });
  const rendered = await import(pathToFileURL(path.join(outDir, 'pages.mjs')).href);
  const fresh = `// Generated by npm run build:react from client/views and client/templates. Do not edit.
export const bundles = ${JSON.stringify(rendered.bundles, null, 2)};

export const pages = {
${Object.entries(rendered.pages)
  .map(([key, html]) => `${JSON.stringify(key)}: ${htmlText(html)}`)
  .join(',\n\n')}
};
`;
  if (!check) {
    fs.mkdirSync(path.dirname(SERVER_FILE), { recursive: true });
    fs.writeFileSync(SERVER_FILE, fresh);
  } else if (!fs.existsSync(SERVER_FILE) || fs.readFileSync(SERVER_FILE, 'utf8').replace(/\r\n/g, '\n') !== fresh) {
    console.error(`${slash(path.relative(ROOT, SERVER_FILE))} is out of date. Run npm run build:react.`);
    process.exitCode = 1;
  }
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(ENTRY_DIR, { recursive: true, force: true });
}
if (!process.exitCode)
  console.log(
    `React site ${check ? 'verified' : 'built'}: ${pages.length} pages from client/, ${pages.filter(page => page.spa).length} in the React app.`
  );
