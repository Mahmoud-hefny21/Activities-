// Pages that live inside the React app (one page load, client-side navigation between them).
// Key = the page's source under client/views (its URL is /<key>.html).
// `npm run build:react` gives each of these the app script and <html data-spa>; every other
// page keeps loading normally. Move a page in by adding it here once its logic is React (App).
export const spaPages = {
  'pages/saved': () => import('../views/pages/saved.jsx'),
  'pages/event-reports': () => import('../views/pages/event-reports.jsx'),
  'pages/miu-attendance': () => import('../views/pages/miu-attendance.jsx'),
  'pages/my-attendance-task': () => import('../views/pages/my-attendance-task.jsx'),
  'pages/events': () => import('../views/pages/events.jsx'),
  'pages/event': () => import('../views/pages/event.jsx'),
  'pages/sponsors': () => import('../views/pages/sponsors.jsx'),
  'pages/booths': () => import('../views/pages/booths.jsx'),
  'pages/miu-hub': () => import('../views/pages/miu-hub.jsx'),
  'pages/feed': () => import('../views/pages/feed.jsx'),
  'pages/help': () => import('../views/pages/help.jsx'),
  'pages/privacy-policy': () => import('../views/pages/privacy-policy.jsx'),
  'pages/club-content': () => import('../views/pages/club-content.jsx'),
  'pages/event-form': () => import('../views/pages/event-form.jsx'),
  'pages/feed-form': () => import('../views/pages/feed-form.jsx'),
  'pages/sponsor-form': () => import('../views/pages/sponsor-form.jsx'),
  'pages/booth-form': () => import('../views/pages/booth-form.jsx'),
  'pages/entry-permit-form': () => import('../views/pages/entry-permit-form.jsx'),
  'dashboards/custom-role': () => import('../views/dashboards/custom-role.jsx')
};

export const pathFor = name => `/${name}.html`;
