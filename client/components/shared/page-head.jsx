// Shared <head> pieces for every page (client/views, client/templates), and the body frame of the React pages.
// To ship a changed stylesheet or classic script, bump its version here once: every page follows.

const VERSIONS = {
  '/assets/css/base.css': '20261225members1',
  '/assets/css/content-pagination.css': '20261202undo1',
  '/assets/css/dark.css': '20261225clean1',
  '/assets/css/event-modal.css': '20261225clean1',
  '/assets/css/features.css': '20261225clean1',
  '/assets/css/mobile-sidebars.css': '20261225members1',
  '/assets/css/modal-controls.css': '20261225clean1',
  '/assets/css/offline.css': '20261216webp1',
  '/assets/css/pages/admin.css': '20261225filters1',
  '/assets/css/pages/admin-login.css': '20261202undo1',
  '/assets/css/pages/applicant-login.css': '20261207ui1',
  '/assets/css/staff-dashboard.css': '20261225clean1',
  '/assets/css/pages/approval-dashboard.css': '20261225clean1',
  '/assets/css/pages/ask-ai.css': '20261225clean1',
  '/assets/css/pages/attendance.css': '20261225clean1',
  '/assets/css/pages/club-content.css': '20261225clean1',
  '/assets/css/pages/club-dashboard-ref.css': '20261225clean1',
  '/assets/css/pages/content-form.css': '20261225clean1',
  '/assets/css/pages/dashboard-hero.css': '20261225clean1',
  '/assets/css/pages/error-page.css': '20261225clean1',
  '/assets/css/pages/event-reports.css': '20261225filters1',
  '/assets/css/pages/events.css': '20261225clean1',
  '/assets/css/pages/feed.css': '20261225clean1',
  '/assets/css/pages/help.css': '20261224help1',
  '/assets/css/pages/home-sections.css': '20261225clean1',
  '/assets/css/pages/home.css': '20261225clean1',
  '/assets/css/pages/miu-events-dashboard.css': '20261225clean1',
  '/assets/css/pages/miu-hub.css': '20261225clean1',
  '/assets/css/pages/password-recovery.css': '20261202undo1',
  '/assets/css/pages/portal-details.css': '20261225clean1',
  '/assets/css/pages/post-event-reports.css': '20261221dean1',
  '/assets/css/pages/privacy-policy.css': '20261225clean1',
  '/assets/css/pages/public-listings.css': '20261225clean1',
  '/assets/css/pages/reverse-attendance.css': '20261225clean1',
  '/assets/css/pages/saved.css': '20261223saved1',
  '/assets/css/pages/speaker-requests.css': '20261225clean1',
  '/assets/css/pages/supervisor-dashboard.css': '20261225clean1',
  '/assets/css/pages/workflow.css': '20261225filters1',
  '/assets/css/redesign.css': '20261225filters1',
  '/assets/css/responsive.css': '20261225filters1',
  '/assets/css/sidebar-clean.css': '20261223tidy1',
  '/assets/css/site-polish.css': '20261225clean1',
  '/assets/css/story-share-card.css': '20261225clean1',
  '/assets/js/attendance-qr-style.js': '20261120qr2',
  '/assets/js/auth-route-pending.js': '20261122csp1',
  '/assets/js/cloudinary-upload.js': '20261123formats1',
  '/assets/js/clubs-page.js': '20261130clubs1',
  '/assets/js/event-popup-loader.js': '20261206react1',
  '/assets/js/feed-media.js': '20261120done1',
  '/assets/js/google-signin-button.js': '20261201pill2',
  '/assets/js/inline-actions.js': '20261122csp1',
  '/assets/js/layout.js': '20261225menu1',
  '/assets/js/offline-theme.js': '20261217paint1',
  '/assets/js/public-live-data.js': '20261207local1',
  '/assets/js/pwa-register.js': '20261223tidy1',
  '/assets/js/saved-content.js': '20261207confirm1',
  '/assets/js/search-text.js': '20261202search1',
  '/assets/js/shared.js': '20261225top1',
  '/assets/js/site-loading.js': '20261225back1',
  '/assets/js/story-layout-editor.js': '20261202sharemenu',
  '/assets/js/story-share-card.js': '20261202sharemenu',
  '/assets/js/student-fields.js': '20261224majors1',
  '/assets/js/theme.js': '20261225clean1',
};

// '/assets/css/base.css' -> '/assets/css/base.css?v=…' (unversioned assets stay as they are).
export function asset(path) {
  const version = VERSIONS[path];
  return version ? `${path}?v=${version}` : path;
}

const FONT_WEIGHTS = '400;500;600;700;800;900';
const FONT_CSS = `https://fonts.googleapis.com/css2?family=Inter:wght@${FONT_WEIGHTS}&display=swap`;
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

export function FontPreconnect() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
    </>
  );
}

export function FontPreload() {
  return <link rel="preload" as="style" href={FONT_CSS} data-async-style="" />;
}

export function FontNoscript() {
  return (
    <noscript>
      <link rel="stylesheet" href={FONT_CSS} />
    </noscript>
  );
}

// The whole font set, for pages that need nothing special.
export function SiteFont() {
  return <><FontPreconnect /><FontPreload /><FontNoscript /></>;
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

// The four stylesheets almost every page loads first, in this order (simple text pages do without features.css).
export function CoreStyles({ features = true }) {
  return (
    <>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      {features && <link rel="stylesheet" href={asset('/assets/css/features.css')} />}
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

// The whole <head> of an ordinary page. A page's own stylesheets load before the site theme (redesign.css), the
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
      {styles(['site-polish', 'redesign', ...late])}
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
      {styles([...own, 'site-polish', 'redesign', ...late])}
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
