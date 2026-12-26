// Shared <head> pieces for every page (client/views, client/templates), and the body frame of the React pages.
// To ship a changed stylesheet or classic script, bump its version here once: every page follows.

const VERSIONS = {
  '/assets/css/fonts.css': '20261226inter1',
  '/assets/css/base.css': '20261226popups4',
  '/assets/css/content-pagination.css': '20261202undo1',
  '/assets/css/dark-theme.css': '20261226popups4',
  '/assets/css/event-modal.css': '20261225clean1',
  '/assets/css/site-components.css': '20261226popups4',
  '/assets/css/mobile-sidebars.css': '20261226still1',
  '/assets/css/modal-controls.css': '20261225clean1',
  '/assets/css/offline.css': '20261216webp1',
  '/assets/css/pages/admin.css': '20261226popups4',
  '/assets/css/pages/admin-login.css': '20261202undo1',
  '/assets/css/pages/applicant-login.css': '20261226campus1',
  '/assets/css/number-cards.css': '20261226popups4',
  '/assets/css/staff-dashboard.css': '20261226popups4',
  '/assets/css/pages/approval-dashboard.css': '20261226names1',
  '/assets/css/pages/ask-ai.css': '20261225clean1',
  '/assets/css/pages/attendance.css': '20261225clean1',
  '/assets/css/pages/club-content.css': '20261225clean1',
  '/assets/css/pages/club-dashboard.css': '20261226popups4',
  '/assets/css/pages/content-form.css': '20261225clean1',
  '/assets/css/pages/dashboard-hero.css': '20261226fade1',
  '/assets/css/pages/error-page.css': '20261226still1',
  '/assets/css/pages/event-reports.css': '20261225filters1',
  '/assets/css/pages/events.css': '20261225clean1',
  '/assets/css/pages/feed.css': '20261226popups4',
  '/assets/css/pages/help.css': '20261224help1',
  '/assets/css/pages/home-sections.css': '20261226support2',
  '/assets/css/pages/home.css': '20261225clean1',
  '/assets/css/pages/miu-events-dashboard.css': '20261225clean1',
  '/assets/css/pages/miu-hub.css': '20261225clean1',
  '/assets/css/pages/password-recovery.css': '20261202undo1',
  '/assets/css/pages/portal-details.css': '20261226popups4',
  '/assets/css/pages/post-event-reports.css': '20261221dean1',
  '/assets/css/pages/privacy-policy.css': '20261226still1',
  '/assets/css/pages/public-listings.css': '20261225clean1',
  '/assets/css/pages/reverse-attendance.css': '20261226support2',
  '/assets/css/pages/saved.css': '20261223saved1',
  '/assets/css/pages/speaker-requests.css': '20261225clean1',
  '/assets/css/pages/supervisor-dashboard.css': '20261226popups4',
  '/assets/css/pages/workflow.css': '20261225filters1',
  '/assets/css/site-theme.css': '20261226popups4',
  '/assets/css/responsive.css': '20261226popups4',
  '/assets/css/dashboard-sidebar.css': '20261226popups4',
  '/assets/css/shared-controls.css': '20261226popups4',
  '/assets/css/story-share-card.css': '20261225clean1',
  '/assets/js/attendance-qr-style.js': '20261120qr2',
  '/assets/js/auth-route-pending.js': '20261122csp1',
  '/assets/js/cloudinary-upload.js': '20261123formats1',
  '/assets/js/clubs-page.js': '20261130clubs1',
  '/assets/js/event-popup-loader.js': '20261206react1',
  '/assets/js/feed-media.js': '20261120done1',
  '/assets/js/google-signin-button.js': '20261201pill2',
  '/assets/js/inline-actions.js': '20261226clean1',
  '/assets/js/layout.js': '20261226popups4',
  '/assets/js/offline-theme.js': '20261226still1',
  '/assets/js/public-live-data.js': '20261226popups4',
  '/assets/js/pwa-register.js': '20261223tidy1',
  '/assets/js/saved-content.js': '20261207confirm1',
  '/assets/js/search-text.js': '20261202search1',
  '/assets/js/shared.js': '20261226words2',
  '/assets/js/site-loading.js': '20261226popups4',
  '/assets/js/story-layout-editor.js': '20261202sharemenu',
  '/assets/js/story-share-card.js': '20261202sharemenu',
  '/assets/js/student-fields.js': '20261226senior1',
  '/assets/js/theme.js': '20261225clean1',
};

// '/assets/css/base.css' -> '/assets/css/base.css?v=…' (unversioned assets stay as they are).
export function asset(path) {
  const version = VERSIONS[path];
  return version ? `${path}?v=${version}` : path;
}

const VIEWPORT = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
const ZOOM_VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover';
const APP_ICON = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png';

export function PageMeta() {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <meta charSet="UTF-8" />
      <meta name="viewport" content={VIEWPORT} />
    </>
  );
}

// Inter, from the site itself (public/assets/css/fonts.css), asked for before anything is drawn.
export function SiteFont() {
  return (
    <>
      <link rel="preload" as="font" type="font/woff2" href="/assets/fonts/inter-latin.woff2" crossOrigin="" />
      <link rel="stylesheet" href={asset('/assets/css/fonts.css')} />
    </>
  );
}

export function AppIcons() {
  return (
    <>
      <link rel="icon" type="image/png" sizes="192x192" href={APP_ICON} />
      <link rel="apple-touch-icon" href={APP_ICON} />
      <meta name="apple-mobile-web-app-title" content="MIU Activities" />
      <meta name="application-name" content="MIU Activities" />
    </>
  );
}

// The four stylesheets almost every page loads first, in this order (simple text pages do without site-components.css).
export function CoreStyles({ features = true }) {
  return (
    <>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      {features && <link rel="stylesheet" href={asset('/assets/css/site-components.css')} />}
    </>
  );
}

// The classic scripts most pages load before anything else.
export function CoreScripts() {
  return (
    <>
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <script src={asset('/assets/js/site-loading.js')}></script>
    </>
  );
}

// Stylesheets and scripts by short name: 'pages/feed' is /assets/css/pages/feed.css.
const styles = names => names.map(name => <link key={name} rel="stylesheet" href={asset(`/assets/css/${name}.css`)} />);
const scripts = (names, props = { defer: true }) => names.map(name => <script key={name} src={asset(`/assets/js/${name}.js`)} {...props}></script>);

// The whole <head> of an ordinary page. A page's own stylesheets load before the site theme (site-theme.css), the
// `late` ones after it; its own scripts run after the shared ones. live: the page shows published content.
export function SiteHead({ title, meta, live, features, styles: own = [], late = [], scripts: extra = [], children }) {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      {live && scripts(['public-live-data'], {})}
      <title>{title}</title>
      {meta}
      <SiteFont />
      <CoreStyles features={features} />
      {styles(own)}
      <AppIcons />
      {scripts(['inline-actions', 'pwa-register', ...extra])}
      {styles(['shared-controls', 'site-theme', ...late])}
      {children}
    </>
  );
}

// The <head> of the small tool pages staff and ushers open from a dashboard (reports, attendance): no app icons,
// no loading screen. first: scripts that must run before the shared ones; zoom: the page may be pinched bigger (QR codes).
export function ToolHead({ title, zoom = false, features, styles: own, late = [], first = [], scripts: extra, children }) {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content={zoom ? ZOOM_VIEWPORT : VIEWPORT} />
      <title>{title}</title>
      <SiteFont />
      <CoreStyles features={features} />
      {styles([...own, 'shared-controls', 'site-theme', ...late])}
      {scripts([...first, 'shared', 'search-text'], {})}
      {scripts(['theme', 'inline-actions', ...extra])}
      {children}
    </>
  );
}

// The body of the pages that React draws completely: site header, an empty <main> for the page's App, footer
// and the layout scripts. Call it, never use it as a component: the in-app router looks for <main> in what
// Body() returns (client/app/head.js). content: what the server already shows in <main>, without hooks.
export function pageFrame(mainClass, shell = true, content = null) {
  const top = (
    <>
      <div id="site-header"></div>
      {' '}
      <main className={mainClass} data-react-root>{content}</main>
    </>
  );
  return (
    <>
      {shell ? <div className="page-shell">{top}</div> : top}
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
