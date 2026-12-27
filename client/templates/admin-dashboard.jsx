// Server-only template private:admin-dashboard (services/platform/react-pages.js), filled in by the server.
import { Slot } from '../lib/slot.js';
import { asset, CoreScripts, CoreStyles, SiteFont } from '../components/shared/page-head.jsx';
import { Directory, Sidebar } from '../components/admin/admin-sidebar.jsx';
import { Icon, Loading } from '../components/admin/admin-ui.jsx';
import { MIU_LOGO } from '../lib/brand.js';
export const htmlProps = { lang: 'en', className: 'admin-v2-shell' };
export const bodyProps = { className: 'admin-v2', 'data-tool': '' };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="robots" content="noindex, nofollow, noarchive" />
      <title>Admin Dashboard · MIU Activities</title>
      <link rel="icon" href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png" />
      <script src={asset('/assets/js/student-fields.js')}></script>
      <CoreScripts />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <SiteFont />
      <CoreStyles />
      <Slot name="TOOL_STYLES" />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
      <script src={asset('/assets/js/feed-media.js')}></script>
      <Slot name="BUNDLE:admin-dashboard-data" />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/pwa-register.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <Slot name="BUNDLE:admin-dashboard" />
      <Slot name="TOOL_SCRIPTS" />
      <link rel="stylesheet" href={asset('/assets/css/pages/admin.css')} />
    </>
  );
}

// The server fills in the open tool: its content, page title, tabs and the marked sidebar link
// (services/admin/admin-dashboard-pages.js). client/components/admin/admin-shell.jsx brings the controls to life.
export function Body() {
  return (
    <>
      <header id="adminWorkspaceHeader" className="ad-header">
        <div className="topbar-container ad-topbar">
          <a href="/admin" className="ad-logo" aria-label="Admin overview">
            <img
              data-light-logo-src={MIU_LOGO}
              data-dark-logo-src="/assets/img/brand/miu-logo-dark.webp?v=20261202small1"
              src={MIU_LOGO}
              alt="Misr International University"
            />
            <span>Admin</span>
          </a>
          <button
            type="button"
            id="adminFind"
            className="ad-find"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K"
            aria-label="Find a tool, club or person"
          >
            <Icon name="search" />
            <span>Find a tool, club or person</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="nav-right ad-header-actions">
            <button
              type="button"
              id="adminNavRefresh"
              className="ad-btn is-quiet is-icon"
              aria-label="Load the latest data"
              title="Load the latest data"
            >
              <Icon name="refresh" />
            </button>
            <a href="/" className="ad-btn is-quiet is-icon" aria-label="View the website" title="View the website">
              <Icon name="external" />
            </a>
            <button type="button" id="adminOpenAs" className="ad-btn ad-open-as" aria-haspopup="dialog" aria-label="Open as">
              <Icon name="switch" />
              <span>Open as</span>
            </button>
            <button type="button" className="ad-account" popoverTarget="adminAccountMenu" aria-label="Your account" title="Your account">
              <span id="accountInitial" className="ad-avatar">
                A
              </span>
            </button>
            <div id="adminAccountMenu" popover="auto" className="ad-menu-list">
              <p>
                <strong id="accountName">Administrator</strong>
                <small id="accountEmail"></small>
              </p>
              <a href="/admin/admin-settings">
                <Icon name="camera" />
                <span>My account</span>
              </a>
              <button type="button" id="adminNavSignout">
                <Icon name="logout" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      </header>
      <div className="ad-workspace">
        <a className="ad-skip" href="#dashboardMain">
          Skip to content
        </a>
        <Sidebar />
        <main id="dashboardMain" className="ad-main">
          <div id="adminActing"></div>
          <div id="overviewPage">
            <div id="overviewContent">
              <Loading>Loading the overview…</Loading>
            </div>
            <section className="ad-tools" aria-labelledby="toolsHeading">
              <header className="ad-section-head">
                <h2 id="toolsHeading">All tools</h2>
              </header>
              <Directory />
            </section>
          </div>
          <section id="toolPage" hidden aria-labelledby="toolTitle">
            <header className="ad-page-head">
              <h1 id="toolTitle"></h1>
              <div id="toolActions" className="ad-page-actions"></div>
            </header>
            <Slot name="TOOL_TABS" />
            <div id="pendingUpdates" className="ad-notice is-info" role="status" hidden>
              <Icon name="refresh" />
              <div>New data is available. Your unsaved edits have been kept.</div>
              <button type="button" id="applyUpdates" className="ad-btn is-small">
                <span>Load updates</span>
              </button>
            </div>
            <div id="toolContent">
              <Slot name="TOOL_CONTENT" />
            </div>
          </section>
        </main>
      </div>
      <div id="site-footer"></div>
      <div id="adminShell"></div>
    </>
  );
}
