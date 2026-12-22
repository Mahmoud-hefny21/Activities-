const { bundleUrl, privatePage, sendPage } = require('./react-pages');
const tools = require('../client/lib/admin-dashboard-tools.mjs').default;
const toolIds = tools.map(tool => tool.id);
const text = value => value.replaceAll('&', '&amp;');
// Tools rebuilt in React (client/entries/admin-dashboard.jsx) do not load the old admin styles.
const rebuilt = ['', 'clubs', 'archives', 'club-order', 'committees', 'application-forms', 'applications', 'heads', 'members', 'staff', 'supervisors',
  'homepage', 'website-content', 'club-feedback', 'university-feedback', 'club-analytics', 'event-analytics', 'quiz-points', 'analytics', 'data', 'all-activity-log', 'developer-activity-log',
  'account-passwords', 'recovery', 'admin-settings', 'profile'];
const oldStyles = /<link rel="stylesheet" href="\/assets\/css\/pages\/admin-dashboard-(?:v2|ref)\.css[^>]*>\s*/g;
function renderDashboardPage(root, tool = '') {
  let html = privatePage('admin-dashboard-v2');
  const assets = [], scripts = [], modules = [];
  let content = '';
  // A tool that is a React page: an empty root it renders into (embedded: no Back link) and its bundle.
  const reactTool = (page, attributes = '') => {
    modules.push(bundleUrl(page));
    return `<div${attributes} data-react-root data-embedded></div>`;
  };
  if (tool === 'clubs') scripts.push('cloudinary-upload');
  if (tool === 'excel-review') scripts.push('cloudinary-upload', 'import-templates', 'club-names', 'pages/admin-excel-import');
  if (tool === 'profile') scripts.push('cloudinary-upload');
  if (tool === 'member-import') scripts.push('import-templates', 'club-names', 'pages/admin-member-import');
  if (tool === 'student-attendance') modules.push(bundleUrl('student-attendance')); // window.MiuStudentAttendance (client/entries/student-attendance.jsx)
  if (['workflows', 'blocked-requests'].includes(tool)) { modules.push(bundleUrl('workflow')); assets.push('workflow'); } // window.MiuWorkflow (client/entries/workflow.jsx)
  if (tool === 'custom-roles') { modules.push(bundleUrl('custom-role-admin')); assets.push('workflow'); }
  if (tool === 'publishing') {
    // The MIU Events dashboard's React App draws into #miuEventsPanel (client/views/dashboards/miu-events-dashboard.jsx).
    content = '<div class="miu-events-dashboard-page v2-publishing-content"><span id="miuEventsCount" hidden></span><section id="miuEventsPanel" class="committee-overview-panel"></section>' + reactTool('dashboards/miu-events-dashboard', ' hidden') + '</div>';
    assets.push('event-reports', 'miu-events-dashboard'); scripts.push('cloudinary-upload');
  } else if (tool === 'secure-attendance') {
    content = reactTool('pages/attendance-scanner', ' class="reverse-attendance-page" data-reverse-attendance="scanner"');
    assets.push('reverse-attendance'); scripts.push('attendance-qr-style');
  } else if (tool === 'miu-attendance') {
    content = reactTool('pages/miu-attendance');
    assets.push('event-reports');
  } else if (['reports', 'attendance', 'open-attendance'].includes(tool)) {
    content = reactTool('pages/report-downloads', ' class="event-reports v2-report-content"'); assets.push('event-reports');
  }
  if (rebuilt.includes(tool)) html = html.replace(oldStyles, '');
  html = html.replace('data-tool=""', `data-tool="${tool}"`)
    .replace(`data-nav-tool="${tool}"`, `data-nav-tool="${tool}" aria-current="page"`)
    .replace('<!-- TOOL_CONTENT -->', content)
    .replace('<!-- TOOL_STYLES -->', assets.map(name => `<link rel="stylesheet" href="/assets/css/pages/${name}.css?v=${name === 'miu-events-dashboard' ? '20261119hub4' : name === 'workflow' ? '20261207clubs1' : name === 'reverse-attendance' ? '20261207circle1' : '20261207ref2'}">`).join('\n'))
    .replace('<!-- TOOL_SCRIPTS -->', modules.map(src => `<script type="module" src="${src}"></script>
`).join('') + scripts.map(name => `<script src="/assets/js/${name}.js?v=${['pages/admin-excel-import', 'import-templates'].includes(name) ? '20261203advisor1' : name === 'pages/admin-member-import' ? '20261201owner2' : name === 'miu-events-dashboard' ? '20261123attn1' : '20261017clubimport2'}" defer></script>`).join('\n'));
  if (tool) {
    const { title, description } = tools.find(item => item.id === tool), group = tools.groups.find(item => item.toolIds.includes(tool));
    html = html.replace('id="overviewPage"', 'id="overviewPage" hidden').replace(/id="toolPage" hidden(?:="")?/, 'id="toolPage"')
      .replace('<title>', `<title>${text(title)} · `).replace(/id="toolGroup"[^>]*>/, match => match + text(group.title)).replace('id="toolTitle">', `id="toolTitle">${text(title)}`).replace('id="toolDescription">', `id="toolDescription">${text(description)}`);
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
    if (tool && !toolIds.includes(tool)) return res.sendStatus(404);
    const search = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    res.set('Cache-Control', 'no-store').redirect(308, '/admin' + (tool ? '/' + tool : '') + search);
  });
  app.get('/admin/global', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin'));
  // These two pages became tools of the dashboard.
  app.get('/dashboards/staff-management.html', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin/staff'));
  app.get('/dashboards/supervisor-management.html', (req, res) => res.set('Cache-Control', 'no-store').redirect(308, '/admin/supervisors'));
  if (Club) app.get('/api/admin/dashboard-content-clubs', requireAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { res.json(await Club.find({ archivedAt: null }).select('id name image events posts sponsors booths -_id').lean()); }
    catch { res.status(503).json({ message: 'Published club content is temporarily unavailable.' }); }
  });
  if (Club) app.get('/api/admin/dashboard-clubs/:id', requireAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Choose a valid club.' });
    try {
      const club = await Club.findOne({ id }).select('id name committee category tagline status imageFit pinned seats members applicants description requirements applicationIntro applicationFields').lean();
      if (!club) return res.status(404).json({ message: 'Club not found.' });
      res.json(club);
    } catch { res.status(503).json({ message: 'Club details are temporarily unavailable.' }); }
  });
  for (const tool of ['', ...toolIds]) app.get(`/admin${tool ? '/' + tool : ''}`, requireAdmin, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(renderDashboardPage(root, tool));
  });
}
module.exports = { toolIds, renderDashboardPage, registerAdminDashboardPages };
