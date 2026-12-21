// Server-only template private:admin-dashboard-v2 (services/react-pages.js), filled in by the server.
import { Slot } from '../lib/slot.js';
import { asset, CoreScripts, CoreStyles } from '../components/page-head.jsx';
export const htmlProps = { "lang": "en", "className": "admin-v2-shell" };
export const bodyProps = { "className": "admin-v2", "data-tool": "" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="robots" content="noindex, nofollow, noarchive" />
      <title>{"Admin Dashboard · MIU Activities"}</title>
      <link rel="icon" href="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png" />
      <script src={asset('/assets/js/student-fields.js')}></script>
      <CoreScripts />
      <CoreStyles />
      <Slot name="TOOL_STYLES" />
      <link rel="stylesheet" href={asset('/assets/css/pages/admin-dashboard-v2.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/admin-dashboard-ref.css')} />
      <script src={asset('/assets/js/feed-media.js')}></script>
      <Slot name="BUNDLE:admin-dashboard-tools" />
      <Slot name="BUNDLE:admin-dashboard-data" />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/pwa-register.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/admin-dashboard-editors.js')} defer></script>
      <Slot name="BUNDLE:admin-head-editor" />
      <script src={asset('/assets/js/admin-dashboard-features.js')} defer></script>
      <Slot name="BUNDLE:admin-committee-registration" />
      <Slot name="BUNDLE:admin-event-analytics" />
      <Slot name="BUNDLE:admin-club-analytics" />
      <Slot name="BUNDLE:admin-card-layout" />
      <Slot name="TOOL_SCRIPTS" />
      <script src={asset('/assets/js/pages/admin-dashboard-v2.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <header id="adminWorkspaceHeader" className="v2-admin-header">
        <div className="topbar-container v2-admin-topbar">
          <a href="/admin" className="v2-admin-logo" aria-label="MIU Admin Dashboard">
            <img data-light-logo-src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" data-dark-logo-src="/assets/img/brand/miu-logo-dark.webp?v=20261202small1" src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" alt="Misr International University" />
            <span>
              Admin Workspace
              <small>Website administration</small>
            </span>
          </a>
          {' '}
          <nav className="v2-quick-nav" aria-label="Admin shortcuts">
            <a href="/admin">Overview</a>
            <a href="/admin/applications">Applications</a>
            <a href="/admin/clubs">Clubs</a>
            <a href="/admin/reports">Reports</a>
            <a href="/pages/post-event-reports.html">Post-event reports</a>
          </nav>
          {' '}
          <form action="/admin" className="v2-header-search" role="search">
            <label className="v2-sr" htmlFor="adminNavSearch">Find an admin tool</label>
            <input id="adminNavSearch" type="search" name="q" placeholder="Find tools" autoComplete="off" />
            <button type="submit" aria-label="Search tools"><span data-icon="search"></span></button>
          </form>
          {' '}
          <div className="nav-right v2-header-actions">
            <a href="/" className="v2-header-icon" aria-label="View public website" title="View website">
              <span data-icon="external"></span>
            </a>
            <button id="adminNavSignout" className="v2-header-icon" type="button" aria-label="Sign out" title="Sign out">
              <span data-icon="logout"></span>
            </button>
          </div>
        </div>
      </header>
      {' '}
      <div className="v2-workspace">
        <a className="v2-skip" href="#dashboardMain">Skip to dashboard</a>
        {' '}
        <aside className="v2-sidebar" aria-label="Dashboard navigation">
          <a className="v2-sidebar-brand" href="/admin" aria-label="MIU Activities administration">
            <img data-light-logo-src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" data-dark-logo-src="/assets/img/brand/miu-logo-dark.webp?v=20261202small1" src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" alt="" />
            <span>
              <strong>MIU Activities</strong>
              <small>Administration</small>
            </span>
          </a>
          {' '}
          <a className="v2-account v2-sidebar-account" href="/admin/profile">
            <span id="accountInitial" className="v2-avatar">A</span>
            <span>
              <strong>Administrator</strong>
              <small>Website management</small>
            </span>
          </a>
          {' '}
          <p className="v2-nav-label">WORKSPACE</p>
          {' '}
          <nav className="v2-nav" id="dashboardNavigation" aria-label="Tool categories">
            <button className="is-active" type="button" data-category="all" aria-pressed="true">
              <span data-icon="grid"></span>
              Overview
            </button>
            {' '}
            <a className="v2-blocked-link" href="/admin/blocked-requests">
              <span data-icon="clipboard"></span>
              <span>Blocked approvals</span>
              <span className="v2-request-badge" data-blocked-badge="" hidden></span>
            </a>
            {' '}
            <button type="button" data-category="staff" aria-pressed="false">
              <span data-icon="shield"></span>
              {"Staff & access"}
            </button>
            {' '}
            <button type="button" data-category="website" aria-pressed="false">
              <span data-icon="globe"></span>
              {"Website & clubs"}
            </button>
            {' '}
            <button type="button" data-category="people" aria-pressed="false">
              <span data-icon="users"></span>
              {"People & access"}
            </button>
            {' '}
            <button type="button" data-category="attendance" aria-pressed="false">
              <span data-icon="calendar"></span>
              {"Events & attendance"}
            </button>
            {' '}
            <button type="button" data-category="insights" aria-pressed="false">
              <span data-icon="chart"></span>
              {"Insights & system"}
            </button>
          </nav>
          {' '}
          <div className="v2-sidebar-bottom">
            <a href="/">
              <span data-icon="external"></span>
              View website
            </a>
          </div>
        </aside>
        {' '}
        <main id="dashboardMain" className="v2-main">
          <div id="overviewPage">
            <header className="v2-topbar" data-overview-only="">
              <span>
                Workspace
                {' '}
                <span aria-hidden="true">/</span>
                {' '}
                <strong>Overview</strong>
              </span>
              <span id="dashboardDate"></span>
            </header>
            {' '}
            <section className="v2-heading" data-overview-only="">
              <div>
                <h1>Administration Dashboard</h1>
                <p>Manage clubs, approvals, events, and university activities.</p>
              </div>
            </section>
            {' '}
            <section className="v2-summary v2-stat-cards" data-overview-only="" aria-label="Website overview" aria-busy="true" id="dashboardSummary">
              <a href="/admin/clubs">
                <span className="v2-summary-icon" data-icon="users"></span>
                <div>
                  <strong id="totalClubs">—</strong>
                  <span>Active Clubs</span>
                </div>
              </a>
              {' '}
              <a href="/admin/applications?status=pending">
                <span className="v2-summary-icon" data-icon="clipboard"></span>
                <div>
                  <strong id="pendingApplications">—</strong>
                  <span>Pending Approvals</span>
                </div>
              </a>
              {' '}
              <a href="/admin/event-analytics">
                <span className="v2-summary-icon" data-icon="calendar"></span>
                <div>
                  <strong id="upcomingEvents">—</strong>
                  <span>Upcoming Events</span>
                </div>
              </a>
              {' '}
              <a href="/admin/student-attendance">
                <span className="v2-summary-icon" data-icon="userCheck"></span>
                <div>
                  <strong id="attendedStudents">—</strong>
                  <span>Total Participants</span>
                </div>
              </a>
            </section>
            {' '}
            <nav className="v2-summary-more" data-overview-only="" aria-label="More numbers">
              <a href="/admin/committees">
                Clubs accepting members
                {' '}
                <strong id="openClubs">—</strong>
              </a>
              {' '}
              <a href="/admin/applications">
                All applications
                {' '}
                <strong id="totalApplications">—</strong>
              </a>
              {' '}
              <a href="/admin/heads">
                Committee Heads
                {' '}
                <strong id="totalHeads">—</strong>
              </a>
              {' '}
              <a href="/admin/blocked-requests">
                Blocked approvals
                {' '}
                <strong id="blockedCount">—</strong>
              </a>
              {' '}
              <a href="/admin/student-attendance">
                Event check-ins
                {' '}
                <strong id="attendedEvents">—</strong>
              </a>
            </nav>
            {' '}
            <section className="v2-attention" data-overview-only="" aria-labelledby="attentionTitle">
              <header className="miu-section-heading"><h2 id="attentionTitle">Needs your attention</h2></header>
              <div id="overviewAttention" className="v2-attention-list" aria-live="polite">
                <p>Checking what needs you…</p>
              </div>
            </section>
            {' '}
            <p id="overviewFeedback" data-overview-only="" className="v2-feedback" role="status" aria-live="polite"></p>
            {' '}
            <div className="v2-overview-panels v2-dash-grid" data-overview-only="">
              <div className="v2-dash-col">
                <section className="v2-overview-panel" aria-labelledby="pendingReviewsTitle">
                  <header className="miu-section-heading"><h2 id="pendingReviewsTitle">Proposed Approvals</h2></header>
                  {' '}
                  <div className="v2-approval-tabs" role="tablist" aria-label="Approval type">
                    <button type="button" role="tab" id="approvalTabApplications" aria-selected="true" aria-controls="overviewPendingReviews">
                      Club Applications
                      {' '}
                      <span id="overviewPendingCount">(—)</span>
                    </button>
                    {' '}
                    <button type="button" role="tab" id="approvalTabBlocked" aria-selected="false" aria-controls="overviewBlockedPanel">
                      Blocked Approvals
                      {' '}
                      <span className="v2-request-badge" data-blocked-badge="" hidden></span>
                    </button>
                  </div>
                  {' '}
                  <div id="overviewPendingReviews" className="v2-overview-list" role="tabpanel" aria-labelledby="approvalTabApplications">
                    <p>Loading applications…</p>
                  </div>
                  {' '}
                  <div id="overviewBlockedPanel" className="v2-overview-list" role="tabpanel" aria-labelledby="approvalTabBlocked" hidden>
                    <p>
                      Event, content and speaker requests that are stuck at a review stage are listed in Blocked approvals.
                    </p>
                  </div>
                  {' '}
                  <a className="v2-overview-approval-link" id="overviewApprovalsLink" href="/admin/applications?status=pending">
                    View All Approvals
                    {' '}
                    <span aria-hidden="true">→</span>
                  </a>
                </section>
                {' '}
                <div className="v2-dash-pair">
                  <section className="v2-overview-panel" aria-labelledby="eventsChartTitle">
                    <header className="miu-section-heading">
                      <h2 id="eventsChartTitle">{"Events & Participation"}</h2>
                    </header>
                    {' '}
                    <div id="overviewEventsChart" className="v2-bar-chart" role="img" aria-label="Events per month">
                      <p>Loading events…</p>
                    </div>
                  </section>
                  {' '}
                  <section className="v2-overview-panel" aria-labelledby="clubStatusTitle">
                    <header className="miu-section-heading"><h2 id="clubStatusTitle">Club Status</h2></header>
                    {' '}
                    <div className="v2-club-status-chart" id="overviewClubStatus" hidden>
                      <span className="v2-club-ring" aria-hidden="true">
                        <strong id="overviewClubStatusTotal"></strong>
                        <small>Clubs</small>
                      </span>
                      {' '}
                      <ul id="overviewClubStatusLegend"></ul>
                    </div>
                  </section>
                </div>
              </div>
              {' '}
              <div className="v2-dash-col">
                <section className="v2-overview-panel" aria-labelledby="clubManagementTitle">
                  <header className="miu-section-heading">
                    <h2 id="clubManagementTitle">Clubs to check</h2>
                    <a href="/admin/clubs">
                      View All
                      {' '}
                      <span aria-hidden="true">→</span>
                    </a>
                  </header>
                  {' '}
                  <div id="overviewClubManagement" className="v2-overview-list"><p>Loading clubs…</p></div>
                </section>
                {' '}
                <section className="v2-overview-panel" aria-labelledby="recentActivityTitle">
                  <header className="miu-section-heading">
                    <h2 id="recentActivityTitle">Recent Activity</h2>
                    <a href="/admin/all-activity-log">
                      View Log
                      {' '}
                      <span aria-hidden="true">→</span>
                    </a>
                  </header>
                  {' '}
                  <div id="overviewRecentActivity" className="v2-overview-list"><p>Loading activity…</p></div>
                </section>
              </div>
            </div>
            {' '}
            <section id="adminShortcuts" className="v2-shortcuts" data-overview-only="" aria-label="Quick actions"></section>
            {' '}
            <section id="managementTools" aria-labelledby="toolsHeading">
              <nav id="toolGroupNavigation" aria-label="Tool group navigation" hidden>
                <a id="toolGroupBack" className="v2-action secondary" href="/admin#managementTools">
                  ← All tool groups
                </a>
              </nav>
              {' '}
              <div className="v2-tools-heading">
                <div>
                  <h2 id="toolsHeading">Management tools</h2>
                  <p id="toolsCount">Choose a tool to get started.</p>
                </div>
                <label className="v2-search">
                  <span data-icon="search"></span>
                  <span className="v2-sr">Search management tools</span>
                  <input id="toolSearch" type="search" placeholder="Search all tools…" autoComplete="off" />
                </label>
              </div>
              {' '}
              <div className="v2-tools-toolbar">
                <div className="v2-tools-tabs" role="tablist" aria-label="Management tool sections">
                  <button type="button" role="tab" data-tools-tab="all" className="is-active" aria-selected="true">All</button>
                  <button type="button" role="tab" data-tools-tab="staff" aria-selected="false">{"Staff & access"}</button>
                  <button type="button" role="tab" data-tools-tab="website" aria-selected="false">{"Website & clubs"}</button>
                  <button type="button" role="tab" data-tools-tab="people" aria-selected="false">{"People & access"}</button>
                  <button type="button" role="tab" data-tools-tab="attendance" aria-selected="false">{"Events & attendance"}</button>
                  <button type="button" role="tab" data-tools-tab="insights" aria-selected="false">{"Insights & system"}</button>
                </div>
                <div className="v2-layout-controls">
                  <button type="button" id="arrangeCards" className="v2-action secondary" aria-pressed="false" aria-controls="widgetGrid" disabled>
                    Arrange cards
                  </button>
                  <button type="button" id="resetCardOrder" className="v2-action secondary" hidden>Reset order</button>
                </div>
              </div>
              {' '}
              <p id="cardOrderStatus" className="v2-panel-note" role="status" aria-live="polite" hidden></p>
              {' '}
              <div className="v2-widget-grid" id="widgetGrid"></div>
              {' '}
              <p id="emptyTools" className="v2-empty" hidden>
                No tools match your search. Try another name or category.
              </p>
            </section>
          </div>
          {' '}
          <section id="toolPage" hidden aria-labelledby="toolTitle" className="v2-tool-page">
            <a href="/admin" id="toolBack" className="v2-action secondary" data-history-back="">← Back</a>
            {' '}
            <header className="v2-tool-heading">
              <div>
                <span id="toolEyebrow" className="v2-eyebrow"></span>
                <h1 id="toolTitle"></h1>
              </div>
            </header>
            {' '}
            <p id="toolFeedback" className="v2-feedback" role="status" aria-live="polite"></p>
            {' '}
            <div id="pendingUpdates" className="v2-update-notice" role="status" hidden>
              New data is available. Your unsaved edits have been kept.
              {' '}
              <button type="button" id="applyUpdates" className="v2-action secondary">Load updates</button>
            </div>
            {' '}
            <div id="inlineConfirmation" className="v2-confirmation" hidden></div>
            {' '}
            <div id="toolContent"><Slot name="TOOL_CONTENT" /></div>
          </section>
        </main>
      </div>
      {' '}
      <div id="site-footer"></div>
    </>
  );
}
