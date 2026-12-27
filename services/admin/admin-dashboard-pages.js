const { bundleUrl, privatePage, sendPage } = require('../platform/react-pages');
const tools = require('../../client/lib/admin-dashboard-tools.mjs').default;
const toolIds = tools.map(tool => tool.id);
const text = value => value.replaceAll('&', '&amp;');
function renderDashboardPage(root, tool = '') {
  let html = privatePage('admin-dashboard');
  const assets = [],
    scripts = [],
    modules = [];
  let content = '';
  const open = tools.find(item => item.id === tool),
    tabs = tools.filter(item => item.page === open?.page);
  // A tool that is a React page: an empty root it renders into (embedded: no Back link) and its bundle.
  const reactTool = (page, attributes = '') => {
    modules.push(bundleUrl(page));
    return `<div${attributes} data-react-root data-embedded></div>`;
  };
  if (tool === 'clubs') scripts.push('cloudinary-upload');
  if (tool === 'excel-review')
    scripts.push('cloudinary-upload', 'spreadsheet-export', 'import-templates', 'club-names', 'pages/admin-excel-import');
  if (tool === 'admin-settings') scripts.push('cloudinary-upload');
  if (tool === 'member-import') scripts.push('spreadsheet-export', 'import-templates', 'club-names', 'pages/admin-member-import');
  if (tool === 'blocked-requests') assets.push('workflow');
  if (tool === 'publishing') {
    // The MIU Events dashboard's React App draws into #miuEventsPanel (client/views/dashboards/miu-events-dashboard.jsx).
    content =
      '<div class="miu-events-dashboard-page"><span id="miuEventsCount" hidden></span><section id="miuEventsPanel" class="committee-overview-panel"></section>' +
      reactTool('dashboards/miu-events-dashboard', ' hidden') +
      '</div>';
    assets.push('event-reports', 'miu-events-dashboard');
    scripts.push('cloudinary-upload');
  } else if (tool === 'secure-attendance') {
    content = reactTool('pages/attendance-scanner', ' class="reverse-attendance-page" data-reverse-attendance="scanner"');
    assets.push('attendance-scanner');
    scripts.push('attendance-qr-style');
  }
  html = html
    .replace('data-tool=""', `data-tool="${tool}"`)
    .replace(`data-nav-page="${open?.page || ''}"`, `data-nav-page="${open?.page || ''}" aria-current="page"`)
    .replace(
      '<!-- TOOL_TABS -->',
      tabs.length < 2
        ? ''
        : `<nav class="ad-tabs" aria-label="${text(open.pageTitle)}">${tabs.map(({ id, title }) => `<a href="/admin/${id}"${id === tool ? ' aria-current="true"' : ''}>${text(title)}</a>`).join('')}</nav>`
    )
    .replace('<!-- TOOL_CONTENT -->', content)
    .replace(
      '<!-- TOOL_STYLES -->',
      assets.map(name => `<link rel="stylesheet" href="/assets/css/pages/${name}.css?v=20261227clean1">`).join('\n')
    )
    .replace(
      '<!-- TOOL_SCRIPTS -->',
      modules
        .map(
          src => `<script type="module" src="${src}"></script>
`
        )
        .join('') +
        scripts
          .map(
            name =>
              `<script src="/assets/js/${name}.js?v=${['spreadsheet-export', 'import-templates', 'pages/admin-excel-import', 'pages/admin-member-import'].includes(name) ? '20261226words1' : name === 'miu-events-dashboard' ? '20261123attn1' : '20261017clubimport2'}" defer></script>`
          )
          .join('\n')
    );
  if (tool) {
    html = html
      .replace('id="overviewPage"', 'id="overviewPage" hidden')
      .replace(/id="toolPage" hidden(?:="")?/, 'id="toolPage"')
      .replace('<title>', `<title>${text(open.title)} · `)
      .replace('id="toolTitle">', `id="toolTitle">${text(open.pageTitle)}`);
  }
  return html;
}
function registerAdminDashboardPages(app, { root, requireAdmin, Club }) {
  app.get('/admin/login', (req, res) => {
    res.set('Cache-Control', 'no-store');
    sendPage(res, '/pages/admin-login.html');
  });
  // Bookmarks lead to the one dashboard; retired templates are never served.
  app.get(['/admin/club-accounts', '/admin/club-credentials', '/admin/dashboard-v2/club-accounts'], (req, res) => {
    res.set('Cache-Control', 'no-store').redirect(303, '/admin');
  });
  app.get('/admin/dashboard-v2/:tool?', (req, res) => {
    const tool = req.params.tool || '';
    if (tool && !toolIds.includes(tool) && !Object.hasOwn(tools.moved, tool)) return res.sendStatus(404);
    const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    res.set('Cache-Control', 'no-store').redirect(308, '/admin' + (tool ? '/' + tool : '') + search);
  });
  app.get('/admin/global', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin'));
  // These two pages became tools of the dashboard.
  app.get('/dashboards/staff-management.html', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin/staff'));
  app.get('/dashboards/supervisor-management.html', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin/supervisors'));
  if (Club)
    app.get('/api/admin/dashboard-content-clubs', requireAdmin, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        res.json(await Club.find({ archivedAt: null }).select('id name image events posts sponsors booths -_id').lean());
      } catch {
        res.status(503).json({ message: 'Published club content is temporarily unavailable.' });
      }
    });
  if (Club)
    app.get('/api/admin/dashboard-clubs/:id', requireAdmin, async (req, res) => {
      res.set('Cache-Control', 'no-store');
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Choose a valid club.' });
      try {
        const club = await Club.findOne({ id })
          .select(
            'id name committee category tagline status imageFit pinned seats members applicants description requirements applicationIntro applicationFields'
          )
          .lean();
        if (!club) return res.status(404).json({ message: 'Club not found.' });
        res.json(club);
      } catch {
        res.status(503).json({ message: 'Club details are temporarily unavailable.' });
      }
    });
  // Tools that became part of another one; ?email= and the like come along.
  for (const [id, target] of Object.entries(tools.moved))
    app.get('/admin/' + id, requireAdmin, (req, res) => {
      const url = new URL('/admin/' + target, 'http://local');
      for (const [key, value] of new URL(req.originalUrl, 'http://local').searchParams) url.searchParams.set(key, value);
      res.set('Cache-Control', 'no-store').redirect(303, url.pathname + url.search);
    });
  for (const tool of ['', ...toolIds])
    app.get(`/admin${tool ? '/' + tool : ''}`, requireAdmin, (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('html').send(renderDashboardPage(root, tool));
    });
}
module.exports = { toolIds, renderDashboardPage, registerAdminDashboardPages };
