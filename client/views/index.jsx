import { SpeakerLinkPanel } from '../components/staff/speaker-invitations.jsx';
// The page at /index.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceManager } from '../components/attendance/attendance-manager.jsx';
import { DefaultHomepageTitle, defaultSubtitle, HomepageCopy } from '../components/home/homepage-copy.jsx';
import { HomepageClubStats } from '../components/home/homepage-club-stats.jsx';
import { FeaturedClubs } from '../components/home/featured-clubs.jsx';
import { ClubFilters } from '../components/clubs/club-filters.jsx';
import { ClubGrid } from '../components/clubs/club-grid.jsx';
import { TodayEvents } from '../components/home/today-events.jsx';
import { MyForms } from '../components/student/my-forms.jsx';
import { EventsSlideshow } from '../components/home/events-slideshow.jsx';
import { HomeCalendar } from '../components/home/home-calendar.jsx';
import { ApplicantPhoto, ApplicantPhotoPreview } from '../components/applications/applicant-photo.jsx';
import { ApplicationSubmission } from '../components/applications/application-submission.jsx';
import { ApplicationEditor } from '../components/applications/application-editor.jsx';
import { StudentClubs } from '../components/student/student-clubs.jsx';
import { MyAttendance } from '../components/attendance/my-attendance.jsx';
import { ClubQr } from '../components/club-dashboard/club-qr.jsx';
import { CollaborationsDialog } from '../components/content/collaboration.jsx';
import { EventInfoPopup } from '../components/content/event-info-popup.jsx';
import { EventModal } from '../components/content/event-modal.jsx';
import { EntryPermitDialog } from '../components/club-dashboard/entry-permit-dialog.jsx';
import { InterviewSlots } from '../components/club-dashboard/interview-slots.jsx';
import { Slot } from '../lib/slot.js';
import { MemberAssignments } from '../components/attendance/member-assignments.jsx';
import { PresidentOverview } from '../components/club-dashboard/president-overview.jsx';
import { StudentNextEvent } from '../components/student/student-next-event.jsx';
import { StudentProfile } from '../components/student/student-profile.jsx';
import { StudentCheckinAuto } from '../components/attendance/student-checkin-auto.jsx';
import { asset, AppIcons, CoreStyles, FontNoscript, FontPreconnect, FontPreload } from '../components/shared/page-head.jsx';

export const htmlProps = { "lang": "en" };
export const bodyProps = { "className": "home-page" };

export function Head() {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <script src={asset('/assets/js/student-fields.js')}></script>
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <Slot name="BUNDLE:install-welcome" />
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <script src={asset('/assets/js/site-loading.js')}></script>
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <script src={asset('/assets/js/auth-route-pending.js')}></script>
      <script src={asset('/assets/js/clubs-page.js')}></script>
      <title>{"MIU Activities"}</title>
      <FontPreconnect />
      <link rel="preconnect" href="https://res.cloudinary.com" />
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/event-modal.css')} />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/home.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/speaker-requests.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      <script src={asset('/assets/js/feed-media.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/portal-details.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/home-sections.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/club-dashboard-ref.css')} />
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/dashboard-hero.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container">
          <section id="authLoadingView" className="view auth-loading-view" role="status" aria-live="polite">
            <span className="auth-loading-spinner" aria-hidden="true"></span>
            <p>Checking your session…</p>
          </section>
          {' '}
          <section id="homeView" className="view active">
            <div className="welcome-box hero-panel miu-home-hero">
              <div className="miu-hero-copy">
                <h1 id="homePageTitle">
                  <DefaultHomepageTitle />
                </h1>
                {' '}
                <p id="homePageSubtitle">
                  {defaultSubtitle}
                </p>
                {' '}
                <div className="miu-hero-actions">
                  <a className="primary-btn miu-explore" href="/clubs">
                    Explore Clubs
                    {' '}
                    <span aria-hidden="true">→</span>
                  </a>
                </div>
              </div>
            </div>
            {' '}
            <div id="todayEvents" className="today-events hidden"></div>
            {' '}
            <div className="miu-home-stats" aria-label="MIU activities at a glance">
              <div className="miu-home-stat">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="12" cy="6" r="3"></circle>
                  <circle cx="4.5" cy="8" r="2.5"></circle>
                  <circle cx="19.5" cy="8" r="2.5"></circle>
                  <path d="M6 19v-2a6 6 0 0 1 12 0v2zM1 18v-2a4 4 0 0 1 5-4 8 8 0 0 0-2 6zm19 0a8 8 0 0 0-2-6 4 4 0 0 1 5 4v2z"></path>
                </svg>
                {' '}
                <strong id="totalClubsStat">—</strong>
                <span>Total Clubs</span>
              </div>
              {' '}
              <div className="miu-home-stat">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="4" y="5" width="16" height="16" rx="2"></rect>
                  <path d="M8 3v5m8-5v5M4 10h16m-11 5h1m4 0h1m-6 3h1m4 0h1"></path>
                </svg>
                {' '}
                <strong id="openClubsStat">—</strong>
                <span>Open for Recruitment</span>
              </div>
              {' '}
              <div className="miu-home-stat">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="m12 2 3 6.3 7 .9-5.1 5 1.2 7-6.1-3.3L5.9 21l1.2-6.8L2 9.2l7-.9z"></path>
                </svg>
                {' '}
                <strong id="upcomingEventsStat">—</strong>
                <span>Upcoming Events</span>
              </div>
            </div>
            {' '}
            <div className="miu-home-spotlights">
              <section id="featuredClubs" className="miu-featured-section" aria-labelledby="featuredClubsTitle" hidden>
                <header className="miu-section-heading">
                  <h2 id="featuredClubsTitle">Featured Clubs</h2>
                  {' '}
                  <div className="miu-upcoming-actions">
                    <button className="slide-arrow slide-prev" id="featuredPrev" type="button" aria-label="Previous club" hidden>
                      ‹
                    </button>
                    {' '}
                    <button className="slide-arrow slide-next" id="featuredNext" type="button" aria-label="Next club" hidden>
                      ›
                    </button>
                    {' '}
                    <a href="/clubs">
                      View All Clubs
                      {' '}
                      <span aria-hidden="true">→</span>
                    </a>
                  </div>
                </header>
                {' '}
                <div className="miu-featured-track" id="featuredClubsTrack"></div>
                {' '}
                <div className="miu-featured-dots" id="featuredClubsDots" aria-label="Featured club slides"></div>
              </section>
              {' '}
              <section className="events-slideshow miu-upcoming-section" id="eventsSlideshow" aria-labelledby="miuUpcomingTitle">
                <header className="miu-section-heading">
                  <h2 id="miuUpcomingTitle">What’s Happening at MIU?</h2>
                  {' '}
                  <div className="miu-upcoming-actions">
                    <button className="slide-arrow slide-prev" id="slidePrev" type="button" aria-label="Previous event" hidden>
                      ‹
                    </button>
                    {' '}
                    <button className="slide-arrow slide-next" id="slideNext" type="button" aria-label="Next event" hidden>
                      ›
                    </button>
                    {' '}
                    <a href="/pages/events.html">
                      View All Events
                      {' '}
                      <span aria-hidden="true">→</span>
                    </a>
                  </div>
                </header>
                {' '}
                <div className="events-slideshow-track" id="eventsSlideshowTrack"></div>
                {' '}
                <div className="events-slideshow-dots" id="eventsSlideshowDots"></div>
              </section>
            </div>
            {' '}
            <a className="miu-campus-banner" href="/clubs" aria-label="Be a part of something bigger, explore clubs">
              {' '}
              <div className="miu-banner-heading">
                <span>
                  Be a
                  {' '}
                  <em>part</em>
                  <br />
                  of something
                  {' '}
                  <em>bigger!</em>
                </span>
              </div>
              {' '}
            </a>
            {' '}
            <section id="browseClubs" aria-labelledby="clubsPageTitle">
              <div className="miu-ref-hero clubs-page-hero">
                <div className="miu-ref-hero-copy">
                  <span className="admin-eyebrow">MIU Hub · Club Directory</span>
                  {' '}
                  <h1 id="clubsPageTitle" className="miu-ref-hero-title">
                    Explore
                    {' '}
                    <em>Clubs</em>
                  </h1>
                  {' '}
                  <p className="miu-ref-hero-sub">
                    {"Discover student clubs, check recruitment status, and apply."}
                  </p>
                </div>
              </div>
              {' '}
              <header className="miu-section-heading clubs-ref-heading">
                <h2 id="browseClubsTitle">All Clubs</h2>
                {' '}
                <p className="miu-club-availability">
                  <strong id="fullClubsStat">—</strong>
                  {' '}
                  Full
                  {' '}
                  <span aria-hidden="true">·</span>
                  {' '}
                  <strong id="openingSoonClubsStat">—</strong>
                  {' '}
                  Opening soon
                </p>
              </header>
              {' '}
              <div className="search-filter-section clubs-ref-controls" id="searchFilterSection">
                <div className="clubs-ref-search-row">
                  <label className="miu-search">
                    {' '}
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <circle cx="10.5" cy="10.5" r="6.5"></circle>
                      <path d="m16 16 4.5 4.5"></path>
                    </svg>
                    {' '}
                    <input id="clubSearchInput" type="search" aria-label="Search clubs" placeholder="Search clubs, events, or activities…" />
                    {' '}
                  </label>
                  {' '}
                  <button id="clubFilterToggleBtn" className="clubs-ref-filter-btn" type="button" aria-label="Filter recruiting clubs" aria-pressed="false" title="Toggle recruiting clubs only">
                    {' '}
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 6h16M7 12h10m-7 6h4"></path>
                    </svg>
                    {' '}
                    <span className="clubs-ref-filter-dot" aria-hidden="true"></span>
                    {' '}
                  </button>
                </div>
                {' '}
                <div className="clubs-chips-scroller">
                  <button className="clubs-chips-arrow is-prev" type="button" data-chips-step="-1" aria-label="Scroll categories left" hidden>
                    ‹
                  </button>
                  {' '}
                  <div id="categoryChips" className="category-chips clubs-ref-chips" role="group" aria-label="Filter clubs by category"></div>
                  {' '}
                  <button className="clubs-chips-arrow is-next" type="button" data-chips-step="1" aria-label="Scroll categories right">
                    ›
                  </button>
                </div>
              </div>
              {' '}
              <div id="clubGrid" className="club-grid clubs-ref-grid"></div>
              {' '}
              <div id="emptyClubsState" className="empty-state hidden">
                <svg className="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8"></circle>
                  <path d="m21 21-4.3-4.3"></path>
                  <path d="M8 11h6"></path>
                </svg>
                {' '}
                <h3>No matching clubs found</h3>
                {' '}
                <p>Try adjusting your search terms or category filters.</p>
                {' '}
                <button id="clearFiltersBtn" className="secondary-btn" type="button">Clear filters</button>
              </div>
            </section>
          </section>
          {' '}
          <section id="signInView" className="view">
            <div className="admin-login-panel">
              <img className="club-login-miu-logo" src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" width="1940" height="800" alt="MIU logo" />
              {' '}
              <span className="admin-eyebrow">SIGN IN</span>
              {' '}
              <h2>Welcome back</h2>
              {' '}
              <p>
                Sign in with your MIU or club account.
              </p>
              {' '}
              <form id="unifiedLoginForm">
                <div className="field-group">
                  <label htmlFor="unifiedEmail">Email</label>
                  {' '}
                  <input id="unifiedEmail" name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck="false" required />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="unifiedPassword">Password</label>
                  {' '}
                  <input id="unifiedPassword" name="password" type="password" autoComplete="current-password" required />
                </div>
                {' '}
                <button className="primary-btn" type="submit">Sign In</button>
              </form>
              {' '}
              <a className="text-button" href="/pages/forgot-password.html">Forgot Password?</a>
              {' '}
              <p id="unifiedLoginFeedback" className="admin-feedback"></p>
              {' '}
              <button id="unifiedLoginBackBtn" className="text-button" type="button">Back to homepage</button>
            </div>
          </section>
          {' '}
          <section id="clubView" className="view"><div id="clubDetail" className="club-detail-card"></div></section>
          {' '}
          <section id="myFormsView" className="view">
            <button id="myFormsBackHomeBtn" className="secondary-btn dashboard-page-back" type="button">Back</button>
            {' '}
            <div className="admin-panel my-forms-panel">
              <div className="admin-header miu-ref-hero student-dashboard-hero miu-campus-dashboard-hero">
                <div className="miu-ref-hero-copy">
                  <span className="admin-eyebrow">STUDENT PORTAL</span>
                  <h2 id="studentDashboardWelcome" className="miu-ref-hero-title">Welcome back</h2>
                  <p className="miu-ref-hero-sub">Your clubs, applications, and attendance in one place.</p>
                </div>
              </div>
              {' '}
              <div className="student-dashboard-layout">
                <aside className="student-dashboard-sidebar" aria-label="Student dashboard navigation">
                  <div className="student-sidebar-brand" aria-hidden="true">
                    <img src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" alt="" />
                    <span>
                      <strong>My Dashboard</strong>
                      <small>MIU Activities</small>
                    </span>
                  </div>
                  {' '}
                  <span className="student-sidebar-label">YOUR ACCOUNT</span>
                  {' '}
                  <nav className="student-dashboard-nav" aria-label="Dashboard sections">
                    <button className="student-dashboard-nav-item is-active" type="button" data-student-section="profile" aria-current="page">
                      <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <circle cx="12" cy="8" r="3"></circle>
                        <path d="M5 21v-2a7 7 0 0 1 14 0v2"></path>
                      </svg>
                      <span>My Profile</span>
                    </button>
                    {' '}
                    <button className="student-dashboard-nav-item" type="button" data-student-section="clubs">
                      <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <circle cx="9" cy="8" r="3"></circle>
                        <path d="M3 20v-1a6 6 0 0 1 12 0v1"></path>
                        <path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
                      </svg>
                      <span>My clubs</span>
                      <span className="student-nav-count" id="studentSidebarClubCount">—</span>
                    </button>
                    {' '}
                    <button className="student-dashboard-nav-item" type="button" data-student-section="applications">
                      <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <rect x="5" y="3" width="14" height="18" rx="2"></rect>
                        <path d="M9 8h6M9 12h6M9 16h4"></path>
                      </svg>
                      <span>Applications</span>
                      <span className="student-nav-count" id="studentSidebarApplicationCount">—</span>
                    </button>
                    {' '}
                    <button className="student-dashboard-nav-item" type="button" data-student-section="attendance" data-task-entry="" hidden>
                      <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <circle cx="12" cy="12" r="9"></circle>
                        <path d="M12 7v5l3 2"></path>
                      </svg>
                      <span>Attendance</span>
                      <span className="student-nav-count" id="studentSidebarAttendanceCount">—</span>
                    </button>
                    {' '}
                    <button className="student-dashboard-nav-item" type="button" data-student-section="my-attendance">
                      <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <rect x="3" y="3" width="7" height="7" rx="1"></rect>
                        <rect x="14" y="3" width="7" height="7" rx="1"></rect>
                        <rect x="3" y="14" width="7" height="7" rx="1"></rect>
                        <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4"></path>
                      </svg>
                      <span>My Attendance QR</span>
                      <span className="student-nav-count" id="studentSidebarVerifiedCount">—</span>
                    </button>
                  </nav>
                  {' '}
                  <a className="student-dashboard-explore" href="/clubs">
                    Explore clubs
                    {' '}
                    <span aria-hidden="true">→</span>
                  </a>
                </aside>
                {' '}
                <div className="student-dashboard-main">
                  <section className="student-dashboard-section student-dashboard-overview" data-student-panel="overview" aria-labelledby="studentOverviewTitle" hidden>
                    <div className="student-section-heading"><h3 id="studentOverviewTitle">Your activity</h3></div>
                    {' '}
                    <div className="student-dashboard-shortcuts">
                      <article className="student-dashboard-shortcut">
                        <svg className="student-shortcut-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <circle cx="9" cy="8" r="3"></circle>
                          <path d="M3 20v-1a6 6 0 0 1 12 0v1"></path>
                          <path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
                        </svg>
                        <span className="student-shortcut-label">MY CLUBS</span>
                        {' '}
                        <strong id="studentDashboardClubCount">—</strong>
                        <p>Clubs you are a member of.</p>
                        {' '}
                        <button type="button" data-student-section="clubs">
                          View my clubs
                          {' '}
                          <span aria-hidden="true">→</span>
                        </button>
                      </article>
                      {' '}
                      <article className="student-dashboard-shortcut">
                        <svg className="student-shortcut-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <rect x="5" y="3" width="14" height="18" rx="2"></rect>
                          <path d="M9 8h6M9 12h6M9 16h4"></path>
                        </svg>
                        <span className="student-shortcut-label">CLUB APPLICATIONS</span>
                        {' '}
                        <strong id="studentDashboardApplicationCount">—</strong>
                        <p>Applications you have submitted.</p>
                        {' '}
                        <button type="button" data-student-section="applications">
                          View applications
                          {' '}
                          <span aria-hidden="true">→</span>
                        </button>
                      </article>
                      {' '}
                      <article className="student-dashboard-shortcut" data-task-entry="" hidden>
                        <svg className="student-shortcut-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                          <circle cx="12" cy="12" r="9"></circle>
                          <path d="M12 7v5l3 2"></path>
                        </svg>
                        <span className="student-shortcut-label">ATTENDANCE REQUESTS</span>
                        {' '}
                        <strong id="studentDashboardAttendanceCount">—</strong>
                        <p>Tasks assigned by your club.</p>
                        {' '}
                        <button type="button" data-student-section="attendance">
                          View requests
                          {' '}
                          <span aria-hidden="true">→</span>
                        </button>
                      </article>
                    </div>
                    {' '}
                    <section className="student-clubs-preview" id="studentClubsPreview" aria-labelledby="studentClubsPreviewTitle" hidden>
                      <header className="miu-section-heading">
                        <h2 id="studentClubsPreviewTitle">My Clubs</h2>
                        {' '}
                        <button type="button" data-student-section="clubs">
                          View All
                          {' '}
                          <span aria-hidden="true">→</span>
                        </button>
                      </header>
                      {' '}
                      <div id="studentClubsPreviewList"></div>
                    </section>
                    {' '}
                    <section className="student-clubs-preview" id="studentNextEvent" aria-labelledby="studentNextEventTitle" hidden>
                      <header className="miu-section-heading">
                        <h2 id="studentNextEventTitle">Next Club Event</h2>
                        {' '}
                        <a href="/pages/events.html">
                          View All
                          {' '}
                          <span aria-hidden="true">→</span>
                        </a>
                      </header>
                      {' '}
                      <button id="studentNextEventButton" className="miu-featured-card" type="button" aria-haspopup="dialog"></button>
                    </section>
                  </section>
                  {' '}
                  <section className="student-dashboard-section portal-profile" data-student-panel="profile" aria-labelledby="studentProfileTitle">
                    <header className="portal-heading">
                      <div>
                        <h2 id="studentProfileTitle">My Profile</h2>
                        <p>Manage your information and activity.</p>
                      </div>
                    </header>
                    {' '}
                    <p id="studentProfileStatus" className="admin-feedback" role="status"></p>
                    {' '}
                    <a id="studentProfileSignIn" className="primary-btn" href="/pages/applicant-login.html?redirect=%2F%3FmyForms%3D1%26section%3Dprofile" hidden>
                      Sign in
                    </a>
                    {' '}
                    <div id="studentProfileDetails" hidden>
                      <div className="portal-profile-identity">
                        <div className="portal-avatar">
                          <span id="studentProfileInitial" aria-hidden="true"></span>
                          <img id="studentProfilePhoto" alt="" hidden />
                          {' '}
                          <button id="studentProfilePhotoButton" type="button" aria-label="Change profile photo">
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M3 7h4l2-3h6l2 3h4v13H3z"></path>
                              <circle cx="12" cy="13" r="3"></circle>
                            </svg>
                          </button>
                        </div>
                        {' '}
                        <h3 id="studentProfileName"></h3>
                        <p id="studentProfileMajor"></p>
                        {' '}
                        <p id="studentProfilePhotoStatus" className="admin-feedback" role="status"></p>
                      </div>
                      {' '}
                      <div className="portal-profile-stats">
                        <button type="button" data-student-section="clubs">
                          <strong id="studentProfileClubCount">—</strong>
                          My Clubs
                        </button>
                        {' '}
                        <button type="button" data-student-section="my-attendance">
                          <strong id="studentProfileEventCount">—</strong>
                          Registered Events
                        </button>
                        {' '}
                        <button type="button" data-student-section="my-attendance">
                          <strong id="studentProfileCheckInCount">—</strong>
                          Verified Check-ins
                        </button>
                      </div>
                      {' '}
                      <div className="portal-profile-actions">
                        <button id="studentProfileEditButton" type="button">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <path d="m14 5 5 5M4 20l5-1L21 7l-4-4L5 15z"></path>
                          </svg>
                          Edit Profile
                          <span aria-hidden="true">›</span>
                        </button>
                        {' '}
                        <button type="button" data-student-section="applications">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="5" y="3" width="14" height="18" rx="2"></rect>
                            <path d="M8 8h8m-8 4h8m-8 4h5"></path>
                          </svg>
                          My Applications
                          <span aria-hidden="true">›</span>
                        </button>
                        {' '}
                        <button type="button" data-student-section="my-attendance">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="4" y="5" width="16" height="16" rx="2"></rect>
                            <path d="M8 3v5m8-5v5m-8 7 3 3 5-5"></path>
                          </svg>
                          My Attendance
                          <span aria-hidden="true">›</span>
                        </button>
                        {' '}
                        <button type="button" data-student-section="clubs">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="9" cy="7" r="3"></circle>
                            <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"></path>
                          </svg>
                          My Clubs
                          <span aria-hidden="true">›</span>
                        </button>
                      </div>
                    </div>
                    {' '}
                    <dialog id="studentProfileEditor" className="portal-profile-editor" aria-labelledby="studentProfileEditorTitle">
                      <h3 id="studentProfileEditorTitle">Edit Profile</h3>
                      {' '}
                      <form id="studentProfileForm">
                        <div className="field-group">
                          <label htmlFor="studentProfileNameInput">Full name</label>
                          <input id="studentProfileNameInput" name="name" autoComplete="name" maxLength="160" required />
                        </div>
                        {' '}
                        <div className="field-group">
                          <label htmlFor="studentProfileUniversityIdInput">MIU ID</label>
                          <input id="studentProfileUniversityIdInput" name="universityId" maxLength="12" placeholder="e.g. 2024/06700" title="MIU ID like 2024/06700 (entry year / 5-digit number)" />
                        </div>
                        {' '}
                        <div className="field-group">
                          <label htmlFor="studentProfileMajorInput">Faculty / Major</label>
                          <input id="studentProfileMajorInput" name="major" maxLength="120" />
                        </div>
                        {' '}
                        <div className="field-group">
                          <label htmlFor="studentProfilePhoneInput">Phone number</label>
                          <input id="studentProfilePhoneInput" name="phone" type="tel" autoComplete="tel" maxLength="40" />
                        </div>
                        {' '}
                        <p id="studentProfileEditStatus" className="admin-feedback" role="status"></p>
                        {' '}
                        <div className="portal-editor-actions">
                          <button id="studentProfileCancelButton" className="secondary-btn" type="button">
                            Cancel
                          </button>
                          <button className="primary-btn" type="submit">Save changes</button>
                        </div>
                      </form>
                    </dialog>
                  </section>
                  {' '}
                  <section className="student-dashboard-section" data-student-panel="clubs" aria-labelledby="studentClubsTitle" hidden>
                    <div className="student-section-heading">
                      <div>
                        <span className="admin-eyebrow">YOUR MEMBERSHIPS</span>
                        <h3 id="studentClubsTitle">My clubs</h3>
                        <p>Clubs where you are a listed member.</p>
                      </div>
                    </div>
                    {' '}
                    <div id="studentClubsList" className="student-clubs-list" aria-live="polite">
                      <p className="member-assignment-empty">Loading your clubs…</p>
                    </div>
                  </section>
                  {' '}
                  <section className="student-dashboard-section" data-student-panel="applications" aria-labelledby="studentApplicationsTitle" hidden>
                    <div className="student-section-heading">
                      <div>
                        <span className="admin-eyebrow">YOUR CLUB FORMS</span>
                        <h3 id="studentApplicationsTitle">Applications</h3>
                        <p>Track status or edit open applications.</p>
                      </div>
                    </div>
                    {' '}
                    <p id="myFormsFeedback" className="admin-feedback" role="status"></p>
                    {' '}
                    <div id="myFormsList" className="my-forms-list"></div>
                  </section>
                  {' '}
                  <section className="student-dashboard-section" data-student-panel="my-attendance" aria-labelledby="studentMyAttendanceTitle" hidden>
                    <div className="student-section-heading">
                      <div>
                        <span className="admin-eyebrow">YOUR EVENTS</span>
                        <h3 id="studentMyAttendanceTitle">My Attendance QR</h3>
                        <p>Registered events, QR check-in, and attendance history.</p>
                      </div>
                    </div>
                    {' '}
                    <nav className="miu-listing-nav student-attendance-tabs" aria-label="Attendance pages">
                      <a className="miu-intro-link" href="/pages/attendance-qr.html">QR Check-in</a>
                      {' '}
                      <a className="miu-intro-link" href="/?myForms=1&section=my-attendance" aria-current="page">Attendance History</a>
                    </nav>
                    {' '}
                    <div id="studentMyAttendanceList" className="student-attendance-list" aria-live="polite">
                      <p className="member-assignment-empty">Loading your attendance…</p>
                    </div>
                    {' '}
                    <h4 className="student-attendance-subtitle">Attendance history</h4>
                    {' '}
                    <div id="studentAttendanceHistory" className="student-attendance-list" aria-live="polite"></div>
                  </section>
                  {' '}
                  <section className="student-dashboard-section" data-student-panel="attendance" aria-labelledby="memberAssignmentsTitle" hidden>
                    <section className="member-assignment-panel">
                      <div className="member-assignment-heading">
                        <div>
                          <span className="admin-eyebrow">CLUB MEMBERS</span>
                          <h3 id="memberAssignmentsTitle">Event attendance assignments</h3>
                          <p>Attendance tasks assigned to your MIU email.</p>
                        </div>
                        <button id="refreshMemberAssignmentsBtn" className="secondary-btn" type="button">
                          Refresh
                        </button>
                      </div>
                      {' '}
                      <div id="memberAssignmentsList" className="member-assignment-list" aria-live="polite">
                        <p className="member-assignment-empty">Sign in to load your member assignments.</p>
                      </div>
                    </section>
                  </section>
                </div>
              </div>
            </div>
          </section>
          {' '}
          <section id="applicationView" className="view">
            <div className="app-form-card">
              <button id="applicationBackHomeBtn" className="club-detail-close application-exit" type="button" aria-label="Close application and return to the previous page" title="Close">
                ×
              </button>
              {' '}
              <div className="application-club-heading">
                <div className="application-club-logo-frame">
                  <img id="applicationClubLogo" className="application-club-logo" alt="Club logo" />
                </div>
                {' '}
                <div className="application-club-heading-copy">
                  <div className="form-topline">CLUB APPLICATION</div>
                  {' '}
                  <h2 id="applicationTitle">Join a club</h2>
                  {' '}
                  <p id="applicationFormIntro" className="application-form-intro"></p>
                </div>
              </div>
              {' '}
              <form id="applicationForm">
                <h3 className="application-section-title">Your details</h3>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationFirstName">First Name</label>
                  {' '}
                  <input id="applicationFirstName" type="text" name="firstName" placeholder="Enter first name" autoComplete="given-name" required />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationLastName">Last Name</label>
                  {' '}
                  <input id="applicationLastName" type="text" name="lastName" placeholder="Enter last name" autoComplete="family-name" required />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationUniversityId">University ID</label>
                  {' '}
                  <input id="applicationUniversityId" type="text" name="universityId" placeholder="e.g. 2024/06700" maxLength="12" title="MIU ID like 2024/06700 (entry year / 5-digit number)" required />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationMajor">Faculty</label>
                  {' '}
                  <select id="applicationMajor" name="major" autoComplete="organization-title" required>
                    <option value="">Choose your faculty</option>
                  </select>
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationEmail">University Email</label>
                  {' '}
                  <input id="applicationEmail" type="email" name="email" placeholder="example@miuegypt.edu.eg" autoComplete="email" required />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationPhone">Phone Number</label>
                  {' '}
                  <input id="applicationPhone" type="tel" name="phone" placeholder="012XXXXXXXXX" autoComplete="tel" required />
                </div>
                {' '}
                <h3 className="application-section-title">{"Photo & committee"}</h3>
                {' '}
                <div className="field-group applicant-photo-field">
                  <label htmlFor="applicantPhotoInput">
                    Your photo
                    {' '}
                    <span className="required-mark">Required</span>
                  </label>
                  {' '}
                  <div className="applicant-photo-control">
                    <input id="applicantPhotoInput" name="applicantPhoto" type="file" accept="image/png,image/jpeg,image/webp" required />
                    {' '}
                    <div className="applicant-photo-preview-frame">
                      <ApplicantPhotoPreview />
                    </div>
                  </div>
                  {' '}
                  <small>PNG, JPG, or WebP. Maximum size: 10 MB.</small>
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationCommitteeInput">Committee</label>
                  {' '}
                  <select id="applicationCommitteeInput" name="committee" required>
                    <option value="">Choose a committee</option>
                  </select>
                </div>
                {' '}
                <div className="field-group" id="applicationSlotGroup" hidden>
                  <label htmlFor="applicationSlot">Interview time</label>
                  {' '}
                  <select id="applicationSlot" name="interviewSlotId">
                    <option value="">Choose an interview time</option>
                  </select>
                  {' '}
                  <div id="applicationSlotPicker" className="slot-picker"></div>
                  {' '}
                  <small id="applicationSlotHint" className="application-slot-hint">
                    Available interview times.
                  </small>
                </div>
                {' '}
                <h3 className="application-section-title">About you</h3>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationMotivation">Why do you want to join this?</label>
                  {' '}
                  <textarea id="applicationMotivation" name="motivation" rows="4" placeholder="Write your motivation here..." />
                </div>
                {' '}
                <div className="field-group">
                  <label htmlFor="applicationNotes">Notes</label>
                  {' '}
                  <textarea id="applicationNotes" name="notes" rows="3" placeholder="Optional notes" />
                </div>
                {' '}
                <div id="applicationCustomFields" className="application-custom-fields"></div>
                {' '}
                <button className="submit-btn" type="submit">Submit Application</button>
                {' '}
                <p id="applicationFeedback" className="application-feedback" aria-live="polite"></p>
              </form>
            </div>
          </section>
          {' '}
          <section id="headDashboardView" className="view">
            <button id="backHomeBtn" className="secondary-btn club-dashboard-back" type="button">Back</button>
            {' '}
            <div className="committee-card">
              <div className="committee-top">
                <div className="club-dashboard-identity">
                  <img id="clubDashboardLogo" className="club-dashboard-logo" alt="Club logo" />
                  {' '}
                  <div>
                    <div id="clubDashboardRoleLabel" className="committee-label">CLUB APPLICATIONS</div>
                    {' '}
                    <h2 id="clubDashboardName">Club dashboard</h2>
                    {' '}
                    <p className="club-dashboard-subtitle">Manage your club, members, events, and requests.</p>
                    {' '}
                    <p className="head-hero-title" hidden>
                      Interview
                      {' '}
                      <span>Dashboard</span>
                    </p>
                    {' '}
                    <p className="head-hero-subtitle" hidden>
                      Track progress, manage interviews, and build our team.
                    </p>
                  </div>
                </div>
                {' '}
                <div className="top-actions">
                  <a id="openContentStudioBtn" className="secondary-btn" href="/pages/club-content.html">
                    Open Content Studio
                  </a>
                </div>
              </div>
              {' '}
              <dialog id="clubReviewNotifications" className="club-review-notice-dialog" aria-labelledby="clubReviewNoticeTitle">
                <div className="club-review-notice-content">
                  <button id="dismissNotificationBtn" type="button" className="club-review-notice-close" aria-label="Close notifications">
                    ×
                  </button>
                  {' '}
                  <span className="admin-eyebrow">PRESIDENT DASHBOARD</span>
                  {' '}
                  <h2 id="clubReviewNoticeTitle">Review updates from the approval team</h2>
                  {' '}
                  <div id="clubReviewNotificationList"></div>
                </div>
              </dialog>
              {' '}
              <section id="approvalCheckpointPanel" className="approval-checkpoints hidden" aria-label="Application workflow checkpoints">
                <div id="approvalCheckpointTrack" className="approval-checkpoint-track" aria-live="polite"></div>
                {' '}
                <div className="approval-checkpoint-more-row">
                  <button id="approvalCheckpointMoreBtn" className="secondary-btn approval-checkpoint-more hidden" type="button">
                    More
                  </button>
                  {' '}
                  <span id="approvalCheckpointStatus" className="approval-checkpoint-status is-live">
                    Loading timeline...
                  </span>
                </div>
              </section>
              {' '}
              <dialog id="approvalCheckpointMoreDialog" className="approval-checkpoint-more-dialog" aria-labelledby="approvalCheckpointMoreTitle">
                <div className="approval-checkpoint-more-inner">
                  <header className="approval-checkpoint-more-header">
                    <div>
                      <span className="admin-eyebrow">WORKFLOW TRACKING</span>
                      <h2 id="approvalCheckpointMoreTitle">All requests</h2>
                      <p className="approval-checkpoint-more-intro">
                        Requests in progress stay active. Approved requests move to history after their scheduled day.
                      </p>
                    </div>
                    {' '}
                    <button id="closeApprovalCheckpointMoreBtn" className="calendar-close-btn" type="button" aria-label="Close requests">
                      ×
                    </button>
                  </header>
                  {' '}
                  <div id="approvalCheckpointMoreList" className="approval-checkpoint-more-list"></div>
                </div>
              </dialog>
              {' '}
              <div id="presidentDashboardLayout" className="president-dashboard-layout">
                <nav id="presidentSidebar" className="president-sidebar hidden" data-unread-scope="club-president" aria-label="Club dashboard sections">
                  <div className="president-sidebar-brand" aria-hidden="true">
                    <img id="presidentSidebarLogo" alt="" />
                    <span>
                      <strong id="presidentSidebarName">Club</strong>
                      <small id="presidentSidebarRole">Club Dashboard</small>
                    </span>
                  </div>
                  {' '}
                  <span className="president-sidebar-title">Club dashboard</span>
                  {' '}
                  <a href="#presidentOverviewPanel" data-dashboard-section="presidentOverviewPanel">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m3 10 9-7 9 7"></path>
                      <path d="M5 9v11h14V9"></path>
                    </svg>
                    <span className="sidebar-label">Overview</span>
                  </a>
                  {' '}
                  <span className="president-sidebar-group-title">Club</span>
                  {' '}
                  <a href="#presidentClubStatusPanel" data-dashboard-section="presidentClubStatusPanel" data-president-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"></circle>
                      <path d="m8 12 3 3 5-6"></path>
                    </svg>
                    <span className="sidebar-label">Club status</span>
                  </a>
                  {' '}
                  <a href="#presidentHeadManager" data-dashboard-section="presidentHeadManager" data-unread-section="committeeHeads" data-president-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="9" cy="8" r="3"></circle>
                      <path d="M3 20v-1a6 6 0 0 1 12 0v1"></path>
                      <path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
                    </svg>
                    <span className="sidebar-label">Committee Heads</span>
                    <span className="sidebar-unread-badge" data-unread-badge="committeeHeads" hidden></span>
                  </a>
                  {' '}
                  <button id="openMemberManagerBtn" className="president-sidebar-action hidden" data-unread-section="clubMembers" type="button">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="7" r="3.5"></circle>
                      <path d="M5 21v-1a7 7 0 0 1 14 0v1"></path>
                    </svg>
                    <span className="sidebar-label">Club members</span>
                    <span className="sidebar-unread-badge" data-unread-badge="clubMembers" hidden></span>
                  </button>
                  {' '}
                  <span className="president-sidebar-group-title">Recruitment</span>
                  {' '}
                  <a href="#presidentFormManager" data-dashboard-section="presidentFormManager">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="5" y="3" width="14" height="18" rx="2"></rect>
                      <path d="M9 8h6M9 12h6M9 16h4"></path>
                    </svg>
                    <span className="sidebar-label">Application form</span>
                  </a>
                  {' '}
                  <a href="#interviewFormManager" data-dashboard-section="interviewFormManager">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"></path>
                    </svg>
                    <span className="sidebar-label">Interview questions</span>
                  </a>
                  {' '}
                  <a href="#presidentApplicantsPanel" data-dashboard-section="presidentApplicantsPanel" data-unread-section="applicants">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"></path>
                      <circle cx="9" cy="8" r="4"></circle>
                      <path d="m17 11 2 2 4-4"></path>
                    </svg>
                    <span className="sidebar-label">Applicants</span>
                    <span className="sidebar-unread-badge" data-unread-badge="applicants" hidden></span>
                  </a>
                  {' '}
                  <span className="president-sidebar-group-title">Events</span>
                  {' '}
                  <button id="openAttendanceManagerBtn" className="president-sidebar-action hidden" data-unread-section="eventAttendance" type="button">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="7" height="7" rx="1"></rect>
                      <rect x="14" y="3" width="7" height="7" rx="1"></rect>
                      <rect x="3" y="14" width="7" height="7" rx="1"></rect>
                      <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"></path>
                    </svg>
                    <span className="sidebar-label">Event attendance</span>
                    <span className="sidebar-unread-badge" data-unread-badge="eventAttendance" hidden></span>
                  </button>
                  {' '}
                  <a href="#clubRegistrationsPanel" data-dashboard-section="clubRegistrationsPanel" data-club-owner-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M9 5h6M9 3h6v4H9z"></path>
                      <rect x="5" y="5" width="14" height="16" rx="2"></rect>
                      <path d="m9 14 2 2 4-4"></path>
                    </svg>
                    <span className="sidebar-label">Event registrations</span>
                  </a>
                  {' '}
                  <a href="/pages/report-downloads.html?type=attendance" className="president-sidebar-action" data-president-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
                      <path d="M14 3v6h6M8 13h8M8 17h8"></path>
                    </svg>
                    <span className="sidebar-label">Attendance sheets</span>
                  </a>
                  {' '}
                  <a href="/pages/report-downloads.html?type=attendance&audience=all_students" className="president-sidebar-action" data-president-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"></circle>
                      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path>
                    </svg>
                    <span className="sidebar-label">Open event attendance</span>
                  </a>
                  {' '}
                  <a href="/pages/post-event-reports.html" data-president-only="" data-content-manager="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="5" width="18" height="14" rx="2"></rect>
                      <circle cx="9" cy="11" r="2"></circle>
                      <path d="m21 17-5-5-8 7"></path>
                    </svg>
                    <span className="sidebar-label">Post-event reports</span>
                  </a>
                  {' '}
                  <a href="/pages/report-downloads.html?type=reports" data-president-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2"></path>
                    </svg>
                    <span className="sidebar-label">Event reports</span>
                  </a>
                  {' '}
                  <span className="president-sidebar-group-title">Requests</span>
                  {' '}
                  <button id="openClubRequestHistoryBtn" className="president-sidebar-action hidden" data-president-only="" type="button">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"></path>
                    </svg>
                    <span className="sidebar-label">All requests</span>
                  </button>
                  {' '}
                  <button id="openEntryPermitDialogBtn" className="president-sidebar-action hidden" type="button">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"></path>
                    </svg>
                    <span className="sidebar-label">Entry permits</span>
                  </button>
                  {' '}
                  <a href="#speakerRequestDashboardPanel" data-dashboard-section="speakerRequestDashboardPanel" data-speaker-manager-only="">
                    <svg className="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="9" y="2" width="6" height="12" rx="3"></rect>
                      <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"></path>
                    </svg>
                    <span className="sidebar-label">External speaker requests</span>
                  </a>
                  {' '}
                </nav>
                {' '}
                <div className="president-dashboard-main">
                  <section id="presidentClubStatusPanel" className="president-club-status-panel hidden" aria-labelledby="presidentClubStatusTitle">
                    <div className="president-club-status-copy">
                      <span className="admin-eyebrow">CLUB AVAILABILITY</span>
                      <h3 id="presidentClubStatusTitle">Manage club status</h3>
                      <p>Controls student applications.</p>
                    </div>
                    {' '}
                    <form id="presidentClubStatusForm" className="president-club-status-form">
                      <label htmlFor="presidentClubStatusSelect">
                        Club status
                        <select id="presidentClubStatusSelect" required>
                          <option value="open">Open</option>
                          <option value="opening-soon">Opening soon</option>
                          <option value="full">Full</option>
                          <option value="closed">Closed</option>
                        </select>
                      </label>
                      {' '}
                      <button className="primary-btn" type="submit">Save status</button>
                      {' '}
                      <p id="presidentClubStatusFeedback" role="status" aria-live="polite"></p>
                    </form>
                    {' '}
                    <div id="presidentInterviewSlots" className="president-interview-slots">
                      <div className="president-club-status-copy">
                        <span className="admin-eyebrow">INTERVIEWS</span>
                        <h3>Interview times</h3>
                        <p>Applicants pick a slot when applying.</p>
                      </div>
                      {' '}
                      <form id="interviewSlotForm" className="interview-slot-form">
                        <label>
                          Day
                          <input type="date" name="date" required />
                        </label>
                        {' '}
                        <label>
                          From
                          <input type="time" name="start" required />
                        </label>
                        {' '}
                        <label>
                          To
                          <input type="time" name="end" required />
                        </label>
                        {' '}
                        <label>
                          Seats
                          <input type="number" name="capacity" min="1" max="500" defaultValue="5" required />
                        </label>
                        {' '}
                        <label className="interview-slot-interval">
                          Slot length
                          <select name="interval" defaultValue="0">
                            <option value="0">One slot (whole range)</option>
                            <option value="5">Every 5 min</option>
                            <option value="10">Every 10 min</option>
                            <option value="15">Every 15 min</option>
                            <option value="20">Every 20 min</option>
                            <option value="30">Every 30 min</option>
                            <option value="45">Every 45 min</option>
                            <option value="60">Every 60 min</option>
                          </select>
                        </label>
                        {' '}
                        <label className="interview-slot-place">
                          Place (optional)
                          <input name="location" maxLength="120" placeholder="e.g. Building B, Room 204" />
                        </label>
                        {' '}
                        <button className="primary-btn" type="submit">Add time</button>
                      </form>
                      {' '}
                      <p id="interviewSlotFeedback" role="status" aria-live="polite"></p>
                      {' '}
                      <ul id="interviewSlotList" className="interview-slot-list" aria-label="Interview times"></ul>
                    </div>
                  </section>
                  {' '}
                  <section id="presidentHeadManager" className="committee-head-manager hidden">
                    <div className="admin-section-heading">
                      <div>
                        <span className="admin-eyebrow">TEAM</span>
                        {' '}
                        <h3>Committee Heads</h3>
                      </div>
                      {' '}
                      <span id="committeeHeadCount" className="admin-club-count">0 heads</span>
                    </div>
                    {' '}
                    <p>One head per committee, plus co-heads · they share the same committee dashboard.</p>
                    {' '}
                    <section className="committee-availability-settings" aria-labelledby="committeeAvailabilityHeading">
                      <div className="admin-section-heading">
                        <div>
                          <h4 id="committeeAvailabilityHeading">Application availability</h4>
                          {' '}
                          <p>
                            Set each committee as open, full, or closed.
                          </p>
                        </div>
                      </div>
                      {' '}
                      <div id="presidentCommitteeAvailability" className="committee-availability-list"></div>
                      {' '}
                      <div className="president-form-actions">
                        <button id="saveCommitteeAvailabilityBtn" className="primary-btn" type="button">
                          Save availability
                        </button>
                        {' '}
                        <p id="committeeAvailabilityFeedback" className="admin-feedback" aria-live="polite"></p>
                      </div>
                    </section>
                    {' '}
                    <form id="createCommitteeHeadForm" className="committee-head-form">
                      <div className="field-group">
                        <label htmlFor="committeeHeadName">Committee name</label>
                        {' '}
                        <input id="committeeHeadName" name="committee" maxLength="100" required />
                      </div>
                      {' '}
                      <div className="field-group">
                        <label htmlFor="committeeHeadTitle">Role</label>
                        {' '}
                        <select id="committeeHeadTitle" name="title">
                          <option value="head">Head</option>
                          <option value="co_head">Co-Head</option>
                        </select>
                      </div>
                      {' '}
                      <div className="field-group">
                        <label htmlFor="committeeHeadEmail">Head MIU Google email</label>
                        {' '}
                        <input id="committeeHeadEmail" name="email" type="email" maxLength="254" pattern="[a-zA-Z0-9._%+-]+@miuegypt[.]edu[.]eg" autoComplete="off" autoCapitalize="none" spellCheck="false" required />
                        {' '}
                        <small>Signs in with MIU Google.</small>
                      </div>
                      {' '}
                      <button className="primary-btn" type="submit">Add committee head</button>
                    </form>
                    {' '}
                    <p id="committeeHeadFeedback" className="admin-feedback" aria-live="polite"></p>
                    {' '}
                    <div id="committeeHeadList" className="committee-head-list"></div>
                    {' '}
                    <section id="vicePresidentManager" className="hidden" aria-labelledby="vicePresidentHeading">
                      <div className="admin-section-heading">
                        <div>
                          <h4 id="vicePresidentHeading">Vice Presidents</h4>
                          {' '}
                          <p>Vice and co-vice presidents get the full club dashboard, like you.</p>
                        </div>
                      </div>
                      {' '}
                      <form id="createVicePresidentForm" className="committee-head-form">
                        <div className="field-group">
                          <label htmlFor="vicePresidentEmail">Vice president MIU Google email</label>
                          {' '}
                          <input id="vicePresidentEmail" name="email" type="email" maxLength="254" pattern="[a-zA-Z0-9._%+-]+@miuegypt[.]edu[.]eg" autoComplete="off" autoCapitalize="none" spellCheck="false" required />
                          {' '}
                          <small>Signs in with MIU Google.</small>
                        </div>
                        {' '}
                        <button className="primary-btn" type="submit">Add vice president</button>
                      </form>
                      {' '}
                      <p id="vicePresidentFeedback" className="admin-feedback" aria-live="polite"></p>
                      {' '}
                      <div id="vicePresidentList" className="committee-head-list"></div>
                    </section>
                  </section>
                  {' '}
                  <section id="presidentFormManager" className="committee-head-manager president-form-manager hidden">
                    <div className="admin-section-heading">
                      <div>
                        <span className="admin-eyebrow">PUBLIC APPLICATION FORM</span>
                        {' '}
                        <h3>Application form</h3>
                      </div>
                    </div>
                    {' '}
                    <div className="field-group">
                      <label htmlFor="applicationQuestionScope">Questions for</label>
                      <select id="applicationQuestionScope"><option value="">Whole club</option></select>
                    </div>
                    {' '}
                    <form id="presidentFormEditor" className="president-form-editor">
                      <div className="field-group">
                        <label htmlFor="presidentApplicationIntro">Form introduction</label>
                        {' '}
                        <textarea id="presidentApplicationIntro" rows="3" maxLength="500" placeholder="Short intro shown to applicants (optional)" />
                      </div>
                      {' '}
                      <div className="qb-heading">
                        <div>
                          <h3>Extra questions</h3>
                          <p className="admin-form-hint">
                            <span id="presidentQuestionCount">0 of 12 questions</span>
                          </p>
                        </div>
                      </div>
                      {' '}
                      <div id="presidentApplicationFieldList" className="qb-list"></div>
                      {' '}
                      <div className="qb-add-row">
                        <button id="addPresidentApplicationFieldBtn" className="secondary-btn qb-add-btn" type="button">
                          + Add question
                        </button>
                        {' '}
                        <label className="qb-template-picker">
                          <span className="visually-hidden">Add a ready question</span>
                          {' '}
                          <select id="presidentQuestionTemplate">
                            <option value="">Add a ready question…</option>
                            {' '}
                            <option value="0">Which year are you in?</option>
                            {' '}
                            <option value="1">How many hours per week can you give?</option>
                            {' '}
                            <option value="2">Member of a student club before?</option>
                            {' '}
                            <option value="3">Experience related to this committee</option>
                            {' '}
                            <option value="4">Skills you would bring</option>
                            {' '}
                            <option value="5">LinkedIn or portfolio link</option>
                            {' '}
                            <option value="6">How did you hear about us?</option>
                          </select>
                          {' '}
                        </label>
                      </div>
                      {' '}
                      <div className="president-form-actions">
                        <button id="reloadApplicationQuestionsBtn" className="secondary-btn" type="button">
                          Reload
                        </button>
                        {' '}
                        <button id="savePresidentApplicationFormBtn" className="primary-btn" type="submit">
                          Save form
                        </button>
                        {' '}
                        <span id="presidentFormUnsaved" className="qb-unsaved" hidden>Unsaved changes</span>
                        {' '}
                        <p id="presidentFormFeedback" className="admin-feedback" aria-live="polite"></p>
                      </div>
                    </form>
                  </section>
                  {' '}
                  <section id="interviewFormManager" className="committee-head-manager interview-form-panel hidden">
                    <div className="admin-section-heading">
                      <div>
                        <span className="admin-eyebrow">INTERVIEW EVALUATION</span>
                        {' '}
                        <h3 id="interviewFormHeading">Manage interview questions</h3>
                      </div>
                    </div>
                    {' '}
                    <p id="interviewFormDescription">
                      Organize interview sections and questions.
                    </p>
                    {' '}
                    <div className="field-group">
                      <label htmlFor="interviewQuestionScope">Questions for</label>
                      <select id="interviewQuestionScope"><option value="">Club interviews</option></select>
                    </div>
                    {' '}
                    <div id="interviewSectionList" className="qb-list"></div>
                    {' '}
                    <div className="qb-add-row">
                      <button id="addInterviewSectionBtn" className="secondary-btn qb-add-btn" type="button">
                        + Add section
                      </button>
                      {' '}
                      <button id="useInterviewTemplateBtn" className="secondary-btn" type="button">
                        Use the standard template
                      </button>
                    </div>
                    {' '}
                    <div className="president-form-actions">
                      <button id="reloadInterviewQuestionsBtn" className="secondary-btn" type="button">
                        Reload
                      </button>
                      {' '}
                      <button id="saveInterviewFormBtn" className="primary-btn" type="button">
                        Save form
                      </button>
                      {' '}
                      <span id="interviewFormUnsaved" className="qb-unsaved" hidden>Unsaved changes</span>
                      {' '}
                      <p id="interviewFormFeedback" className="admin-feedback" aria-live="polite"></p>
                    </div>
                  </section>
                  {' '}
                  <section id="speakerRequestDashboardPanel" className="committee-head-manager speaker-dashboard-panel hidden" aria-labelledby="clubSpeakerRequestTitle">
                    <div className="admin-section-heading">
                      <div>
                        <span className="admin-eyebrow">SPEAKERS</span>
                        <h3 id="clubSpeakerRequestTitle">External speaker request</h3>
                      </div>
                    </div>
                    {' '}
                    <p>
                      Submit a speaker proposal for your club. The club reviews it first, then accepted requests go to the Dean.
                    </p>
                    {' '}
                    <p id="speakerPageMessage" className="speaker-message" role="status" aria-live="polite">
                      Loading your account…
                    </p>
                    {' '}
                    <div id="speakerContent" className="speaker-dashboard-content" hidden>
                      <SpeakerLinkPanel id="speakerInviteDashboardPanel" titleId="clubSpeakerInviteTitle" data-president-only="">
                        <div className="speaker-panel">
                          <div id="speakerInvitePanel" hidden>
                            <p className="speaker-help">
                              Share the link or QR code with the speaker. They can submit their details and supporting material securely.
                            </p>
                            {' '}
                            <button id="generateSpeakerInvite" className="primary-btn" type="button">
                              Generate speaker form link
                            </button>
                            {' '}
                            <div id="speakerInviteResult" className="speaker-invite-result" hidden>
                              <label>
                                Speaker form link
                                <input id="speakerInviteUrl" type="url" readOnly />
                              </label>
                              {' '}
                              <div className="speaker-form-actions">
                                <button id="copySpeakerInvite" className="secondary-btn" type="button">Copy link</button>
                                <button id="downloadSpeakerInviteQr" className="secondary-btn" type="button">
                                  Download QR
                                </button>
                                <button id="revokeSpeakerInvite" className="secondary-btn" type="button">
                                  Revoke and generate another
                                </button>
                              </div>
                              {' '}
                              <div id="speakerInviteQr" className="speaker-invite-qr" aria-label="QR code for speaker form link"></div>
                              {' '}
                              <p id="speakerInviteExpiry" className="speaker-help"></p>
                            </div>
                            {' '}
                            <p id="speakerInviteMessage" className="speaker-message" role="status" aria-live="polite"></p>
                          </div>
                        </div>
                      </SpeakerLinkPanel>
                      <section className="speaker-panel">
                        <h2 id="speakerFormTitle">Propose a speaker</h2>
                        {' '}
                        <p className="speaker-signed-in">
                          Submitting as
                          {' '}
                          <strong id="speakerIdentity"></strong>
                        </p>
                        {' '}
                        <form id="speakerRequestForm" data-account-mode="club">
                          <label id="speakerClubField">
                            Hosting club
                            <select name="clubId" id="speakerClub" required>
                              <option value="">Choose a club</option>
                            </select>
                          </label>
                          {' '}
                          <label>
                            Speaker name
                            <input name="speakerName" minLength="2" maxLength="160" autoComplete="name" required />
                          </label>
                          {' '}
                          <label>
                            {"Current position & company"}
                            <input name="jobTitleCompany" minLength="2" maxLength="300" autoComplete="organization-title" required />
                          </label>
                          {' '}
                          <label>
                            LinkedIn profile
                            {' '}
                            <span className="speaker-optional">(optional)</span>
                            <input name="linkedinProfile" type="url" maxLength="500" autoComplete="url" placeholder="https://www.linkedin.com/in/..." />
                          </label>
                          {' '}
                          <label>
                            Proposed talk topic
                            <input name="proposedTopic" minLength="3" maxLength="300" required />
                          </label>
                          {' '}
                          <label>
                            Why did we choose this speaker?
                            <textarea name="speakerSelectionReason" minLength="3" maxLength="2000" rows="3" required placeholder="Explain how the speaker's experience fits this event" />
                          </label>
                          {' '}
                          <label>
                            Expected benefit to students
                            <textarea name="expectedStudentBenefit" minLength="3" maxLength="2000" rows="3" required placeholder="Describe what students will learn or gain" />
                          </label>
                          {' '}
                          <label className="speaker-field-wide">
                            CV or supporting documents
                            {' '}
                            <span className="speaker-optional">
                              (optional; PDF, DOC, DOCX, PPT, or PPTX; up to 5 files, 5 MB each)
                            </span>
                            <input id="speakerFiles" name="speakerFiles" type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" multiple />
                          </label>
                          {' '}
                          <p id="speakerFormMessage" className="speaker-message" role="status" aria-live="polite"></p>
                          {' '}
                          <div className="speaker-form-actions">
                            <button id="speakerSubmit" className="primary-btn" type="submit">Submit request</button>
                            <button id="speakerCancelEdit" className="secondary-btn" type="button" hidden>
                              Cancel changes
                            </button>
                          </div>
                        </form>
                      </section>
                      {' '}
                      <section className="speaker-panel">
                        <h2 id="speakerRequestsHeading">Your requests</h2>
                        <p id="speakerRequestsHelp" className="speaker-help">
                          Track each speaker request and its review status.
                        </p>
                        <div id="speakerRequestsList" className="speaker-request-list" aria-live="polite"></div>
                      </section>
                    </div>
                  </section>
                  {' '}
                  <div id="presidentOverviewPanel" className="president-dashboard-section">
                    <div className="admin-section-heading president-overview-heading">
                      <div>
                        <span className="admin-eyebrow">CLUB DASHBOARD</span>
                        {' '}
                        <h3>Overview</h3>
                      </div>
                      {' '}
                      <button id="toggleInterviewFormBtn" className="secondary-btn interview-form-toggle" type="button" aria-expanded="false" aria-controls="interviewFormManager">
                        {' '}
                        Manage interview questions
                        {' '}
                      </button>
                    </div>
                    {' '}
                    {/* Quick actions first: the club's main jobs, one tap away. */}
                    {' '}
                    <section className="president-quick-actions" aria-label="Quick actions">
                      <div className="president-quick-grid">
                        <a className="president-quick-card" href="/pages/event-form.html" data-president-only="" data-content-manager="">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="17" rx="2"></rect>
                            <path d="M8 2v4M16 2v4M3 10h18M12 14v4M10 16h4"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Create an event</strong>
                            <span>Send a new event for approval</span>
                          </span>
                        </a>
                        {' '}
                        <a className="president-quick-card" href="/pages/club-content.html" data-assigned-content-only="">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 20h9"></path>
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Content Studio</strong>
                            <span>Posts, sponsors, booths and the year plan</span>
                          </span>
                        </a>
                        {' '}
                        <button className="president-quick-card" type="button" data-quick-section="presidentApplicantsPanel">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"></path>
                            <circle cx="9" cy="8" r="4"></circle>
                            <path d="m17 11 2 2 4-4"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Review applicants</strong>
                            <span>Accept or reject new applications</span>
                          </span>
                        </button>
                        {' '}
                        <a className="president-quick-card" href="/pages/post-event-reports.html" data-president-only="" data-content-manager="">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="5" width="18" height="14" rx="2"></rect>
                            <circle cx="9" cy="11" r="2"></circle>
                            <path d="m21 17-5-5-8 7"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Post-event reports</strong>
                            <span>Report on events that have ended</span>
                          </span>
                        </a>
                        {' '}
                        <button className="president-quick-card" type="button" data-president-only="" data-club-qr-open="">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <rect x="3" y="3" width="7" height="7" rx="1"></rect>
                            <rect x="14" y="3" width="7" height="7" rx="1"></rect>
                            <rect x="3" y="14" width="7" height="7" rx="1"></rect>
                            <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Club QR code</strong>
                            <span>Download a QR with your logo; students scan it to apply</span>
                          </span>
                        </button>
                        {' '}
                        <button className="president-quick-card" type="button" data-president-only="" data-collab-dialog-open="">
                          <svg className="president-quick-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                            <circle cx="9" cy="7" r="4"></circle>
                            <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                            <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                          </svg>
                          <span className="president-quick-text">
                            <strong>Collaborations</strong>
                            <span>Accept or decline club invitations</span>
                          </span>
                        </button>
                      </div>
                    </section>
                    {' '}
                    <div className="stats-row">
                      <div className="stat-box">
                        <span>Total applicants</span>
                        {' '}
                        <strong id="statTotal">0</strong>
                      </div>
                      {' '}
                      <div className="stat-box">
                        <span>Accepted</span>
                        {' '}
                        <strong id="statAccepted">0</strong>
                      </div>
                      {' '}
                      <div className="stat-box">
                        <span>Rejected</span>
                        {' '}
                        <strong id="statRejected">0</strong>
                      </div>
                      {' '}
                      <div className="stat-box stat-box-actionable">
                        <span>Needs review</span>
                        {' '}
                        <strong id="statNeedsReview">0</strong>
                      </div>
                    </div>
                    {' '}
                    <section id="presidentTodo" className="president-todo" aria-labelledby="presidentTodoTitle">
                      <h4 id="presidentTodoTitle" className="president-quick-title">Needs your attention</h4>
                      {' '}
                      <ul id="presidentTodoList" className="president-todo-list" aria-live="polite">
                        <li className="president-todo-loading">Checking your club…</li>
                      </ul>
                    </section>
                    {' '}
                    <section id="presidentRecentApplicants" className="president-recent-applicants" aria-labelledby="presidentRecentApplicantsTitle">
                      <div className="president-recent-heading">
                        <div>
                          <span className="admin-eyebrow">LATEST ACTIVITY</span>
                          <h4 id="presidentRecentApplicantsTitle">Recent applicants</h4>
                        </div>
                        <button id="presidentOverviewApplicantsBtn" className="secondary-btn" type="button">
                          View applicants
                        </button>
                      </div>
                      {' '}
                      <div id="presidentRecentApplicantsList" className="president-recent-list" aria-live="polite"></div>
                    </section>
                  </div>
                  {' '}
                  {/* Committee head: interview dashboard (same template for every committee; content from its applications). */}
                  {' '}
                  <section id="headInterviewOverview" className="head-interview-overview" aria-label="Interview overview" hidden>
                    <section className="head-card head-recruitment" aria-labelledby="headRecruitmentTitle">
                      <header className="head-card-heading">
                        <h3 id="headRecruitmentTitle">Recruitment Overview</h3>
                        <span className="head-cycle-pill">This cycle</span>
                      </header>
                      {' '}
                      <div className="head-recruitment-stats">
                        <div className="is-total">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="9" cy="8" r="3"></circle>
                            <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
                          </svg>
                          <strong id="headStatTotal">0</strong>
                          <span>Total Applicants</span>
                        </div>
                        {' '}
                        <div className="is-accepted">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"></circle>
                            <path d="m8 12 3 3 5-6"></path>
                          </svg>
                          <strong id="headStatAccepted">0</strong>
                          <span>Accepted</span>
                        </div>
                        {' '}
                        <div className="is-interviewed">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="17" rx="2"></rect>
                            <path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
                          </svg>
                          <strong id="headStatInterviewed">0</strong>
                          <span>Interviewed</span>
                        </div>
                        {' '}
                        <div className="is-pending">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"></circle>
                            <path d="M12 7v5l3 2"></path>
                          </svg>
                          <strong id="headStatPending">0</strong>
                          <span>Pending Review</span>
                        </div>
                      </div>
                      {' '}
                      <div className="head-completion">
                        <div className="head-completion-label">
                          <span id="headCompletionLabel">Recruitment Completion</span>
                          <strong id="headCompletionValue">0%</strong>
                        </div>
                        {' '}
                        <div className="head-completion-track" role="progressbar" aria-labelledby="headCompletionLabel" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" id="headCompletionBar">
                          <span></span>
                        </div>
                      </div>
                    </section>
                    {' '}
                    <section className="head-card head-next-interviews" aria-labelledby="headNextInterviewsTitle">
                      <header className="head-card-heading">
                        <h3 id="headNextInterviewsTitle">
                          <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="17" rx="2"></rect>
                            <path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>
                          </svg>
                          Next Interviews
                        </h3>
                        {' '}
                        <button id="headViewScheduleBtn" className="head-card-link" type="button" aria-haspopup="dialog">
                          View Schedule
                          {' '}
                          <span aria-hidden="true">→</span>
                        </button>
                      </header>
                      {' '}
                      <div id="headNextInterviewsList" className="head-next-list" aria-live="polite"></div>
                    </section>
                  </section>
                  {' '}
                  <div id="presidentApplicantsPanel" className="president-applicants-panel">
                    <div className="applicant-list-heading">
                      <div>
                        <span className="admin-eyebrow">APPLICATIONS</span>
                        <h3>Applicants</h3>
                      </div>
                      {' '}
                      <span id="applicantResultsCount" className="admin-club-count" aria-live="polite">
                        Loading applicants…
                      </span>
                      {' '}
                      <button id="headApplicantsViewAll" className="head-card-link" type="button" hidden>
                        View All
                        {' '}
                        <span aria-hidden="true">→</span>
                      </button>
                    </div>
                    {' '}
                    <div className="applicant-filter-bar" role="search" aria-label="Filter applicants">
                      <label>
                        Search applicants
                        {' '}
                        <input id="applicantSearchFilter" type="search" placeholder="Name, email, or student ID" autoComplete="off" />
                        {' '}
                      </label>
                      {' '}
                      <label>
                        Status
                        {' '}
                        <select id="applicantStatusFilter">
                          <option value="all">All statuses</option>
                          {' '}
                          <option value="pending">Pending</option>
                          {' '}
                          <option value="processing">Interviewed · pending</option>
                          {' '}
                          <option value="accepted">Accepted</option>
                          {' '}
                          <option value="rejected">Rejected</option>
                          {' '}
                          <option value="removed">Removed</option>
                        </select>
                        {' '}
                      </label>
                      {' '}
                      <label>
                        Committee
                        {' '}
                        <select id="applicantCommitteeFilter"><option value="all">All committees</option></select>
                        {' '}
                      </label>
                    </div>
                    {' '}
                    <div id="applicationsList" className="applications-list" aria-live="polite"></div>
                  </div>
                  {' '}
                  <section id="clubRegistrationsPanel" className="committee-head-manager hidden" aria-labelledby="clubRegistrationsTitle">
                    <div className="admin-section-heading">
                      <div>
                        <span className="admin-eyebrow">EVENT REGISTRATIONS</span>
                        <h3 id="clubRegistrationsTitle">Registrations</h3>
                      </div>
                      <button id="refreshClubRegistrationsBtn" className="secondary-btn" type="button">Refresh</button>
                    </div>
                    {' '}
                    <p>See everyone registered for your club events.</p>
                    {' '}
                    <p id="clubRegistrationsMessage" className="admin-feedback" role="status" aria-live="polite">
                      Loading registrations…
                    </p>
                    {' '}
                    <div id="clubRegistrationsList" className="club-registrations-list"></div>
                  </section>
                </div>
              </div>
            </div>
          </section>
        </main>
        {' '}
        <dialog id="memberManagerDialog" className="member-manager-dialog" aria-labelledby="memberManagerTitle">
          <div className="member-dialog-inner">
            <div className="modal-close-rail">
              <button id="closeMemberManagerBtn" className="calendar-close-btn booth-sheet-close" type="button" aria-label="Close club members">
                ×
              </button>
            </div>
            <header className="member-dialog-header">
              <div>
                <span className="admin-eyebrow">PRESIDENT DASHBOARD</span>
                {' '}
                <h2 id="memberManagerTitle">Club members</h2>
                {' '}
                <p>Manage club members, committees, and badges.</p>
              </div>
            </header>
            {' '}
            <div className="member-dialog-toolbar">
              <span id="memberRosterCount">Loading members…</span>
              {' '}
              <button id="downloadMembersExcelBtn" className="secondary-btn" type="button" hidden title="Excel file with every member of your club">
                Download Excel
              </button>
              {' '}
              <button id="importMembersExcelBtn" className="secondary-btn" type="button" hidden title="Add or update many members from the members template">
                Import from Excel
              </button>
              {' '}
              <button id="showMemberFormBtn" className="primary-btn" type="button">Add member</button>
            </div>
            {' '}
            <section id="clubMemberImport" className="club-member-import" aria-label="Import members from Excel" hidden></section>
            {' '}
            <form id="clubMemberForm" className="member-add-form hidden">
              <div className="member-form-grid">
                <label>
                  Full name
                  <input name="name" maxLength="120" autoComplete="off" required />
                </label>
                {' '}
                <label>
                  MIU email for Google sign-in
                  <input name="email" type="email" maxLength="254" autoComplete="off" placeholder="name@miuegypt.edu.eg" required />
                </label>
                {' '}
                <label>
                  MIU ID
                  <input name="universityId" maxLength="12" placeholder="e.g. 2024/06700" title="MIU ID like 2024/06700 (entry year / 5-digit number)" autoComplete="off" required />
                </label>
                {' '}
                <label>
                  Faculty / Major
                  <select id="clubMemberMajor" name="major" required>
                    <option value="">Choose a faculty</option>
                  </select>
                </label>
                {' '}
                <label>
                  Phone number
                  <input name="phone" type="tel" maxLength="40" autoComplete="tel" required />
                </label>
                {' '}
                <label>
                  Committee
                  <select name="committee" id="clubMemberCommittee" required>
                    <option value="">Choose a committee</option>
                  </select>
                </label>
                {' '}
                <label>
                  Position in committee
                  <div className="badge-combobox" id="clubMemberPositionBox">
                    <input name="position" id="clubMemberPosition" maxLength="100" autoComplete="off" placeholder="Choose or enter committee position" required />
                    <button type="button" id="clubMemberPositionToggle" className="badge-combobox-toggle" aria-label="Show club positions" aria-expanded="false" tabIndex="-1">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="m6 9 6 6 6-6" />
                      </svg>
                    </button>
                    <ul id="clubMemberPositionMenu" className="badge-combobox-menu" role="listbox" aria-label="Club positions" hidden></ul>
                  </div>
                  <datalist id="clubBadgeOptions"></datalist>
                </label>
                {' '}
                <label className="member-form-wide">
                  Why do they want to join?
                  <textarea name="motivation" maxLength="2000" rows="3" />
                </label>
              </div>
              {' '}
              <section id="directMemberInterview" className="direct-member-interview" aria-labelledby="directMemberInterviewTitle">
                <h3 id="directMemberInterviewTitle">Interview questions</h3>
                {' '}
                <p>Record the same answers and review notes used in the interview.</p>
                {' '}
                <div id="directMemberInterviewQuestions" className="modal-interview-questions"></div>
                {' '}
                <div className="member-form-grid">
                  <label className="member-form-wide">
                    Interview notes
                    <textarea name="interviewNotes" maxLength="2000" rows="3" />
                  </label>
                  {' '}
                  <label>
                    Interview rating
                    <select name="interviewRating">
                      <option value="0">Not rated</option>
                      <option value="1">1/5</option>
                      <option value="2">2/5</option>
                      <option value="3">3/5</option>
                      <option value="4">4/5</option>
                      <option value="5">5/5</option>
                    </select>
                  </label>
                </div>
              </section>
              {' '}
              <div className="member-form-actions">
                <div>
                  <button id="cancelMemberFormBtn" className="secondary-btn" type="button">Cancel</button>
                  <button className="primary-btn" type="submit">Add as member</button>
                </div>
              </div>
            </form>
            {' '}
            <p id="clubMemberFeedback" className="admin-feedback" aria-live="polite"></p>
            {' '}
            <div className="member-roster-controls">
              <div id="memberSearch" className="member-search" role="search" hidden>
                <svg className="member-search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7"></circle>
                  <path d="m20 20-3.6-3.6"></path>
                </svg>
                {' '}
                <input id="memberSearchInput" type="search" placeholder="Search name, email, ID, committee or role" aria-label="Search club members" aria-controls="clubMemberList" autoComplete="off" spellCheck="false" enterKeyHint="search" />
                {' '}
                <button id="memberSearchClear" className="member-search-clear" type="button" aria-label="Clear search" hidden>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12"></path>
                  </svg>
                </button>
              </div>
              {' '}
              <label id="memberSort" className="member-sort" hidden>
                <span>Sort</span>
                {' '}
                <select id="memberSortSelect" aria-label="Sort club members" aria-controls="clubMemberList" defaultValue="role">
                  <option value="role">Role (leaders first)</option>
                  <option value="name">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                  <option value="committee">Committee</option>
                </select>
              </label>
            </div>
            {' '}
            <div id="memberCommitteeFilter" className="member-committee-filter" role="tablist" aria-label="Filter members by committee" hidden></div>
            {' '}
            <p id="memberSearchStatus" className="member-search-status" role="status" aria-live="polite" hidden></p>
            {' '}
            <div id="clubMemberList" className="member-roster-list" aria-live="polite"></div>
          </div>
        </dialog>
        {' '}
        <dialog id="attendanceQrDialog" className="member-manager-dialog attendance-qr-dialog" aria-labelledby="attendanceDialogTitle">
          <div className="member-dialog-inner attendance-qr-dialog-inner">
            <div className="modal-close-rail">
              <button id="closeAttendanceQrBtn" className="calendar-close-btn booth-sheet-close" type="button" aria-label="Close QR code">
                ×
              </button>
            </div>
            <header className="member-dialog-header">
              <div>
                <span className="admin-eyebrow">CLUB OPERATIONS</span>
                <h2 id="attendanceDialogTitle">Event attendance</h2>
                <p id="attendanceDialogDescription">
                  Today’s events and booths. QR codes refresh every 15 seconds.
                </p>
              </div>
            </header>
            {' '}
            <form id="attendanceQrForm" className="attendance-qr-form">
              <label className="attendance-all-students-option">
                <input id="attendanceAllStudents" type="checkbox" />
                {' '}
                Allow all authenticated MIU students, including non-members, to check in
              </label>
              {' '}
              <label>
                Event or booth happening today
                {' '}
                <select id="attendanceEventSelect" required><option value="">Loading activities…</option></select>
                {' '}
              </label>
              {' '}
              <button id="createAttendanceQrBtn" className="primary-btn" type="submit">Show attendance QR</button>
            </form>
            {' '}
            <section className="attendance-activity-manager" aria-labelledby="attendanceActivityManagerTitle">
              <div className="attendance-activity-manager-heading">
                <h3 id="attendanceActivityManagerTitle">Today’s events and booths</h3>
                <p>End attendance to send the list to PR.</p>
              </div>
              {' '}
              <div id="attendanceActivityList" className="attendance-activity-list"></div>
            </section>
            {' '}
            <form id="attendanceSelfCheckinForm" className="attendance-self-checkin-form hidden">
              <div className="attendance-self-checkin-heading">
                <strong>Check in for yourself</strong>
                <span>One check-in per account and device.</span>
              </div>
              {' '}
              <p id="attendanceSelfCheckinWho" className="attendance-self-checkin-who" hidden></p>
              {' '}
              <label>
                Your name
                <input id="attendanceSelfCheckinName" name="name" type="text" maxLength="160" autoComplete="name" required placeholder="Enter your name" />
              </label>
              {' '}
              <label>
                MIU ID
                <input id="attendanceSelfCheckinId" name="universityId" type="text" maxLength="12" required placeholder="e.g. 2024/06700" title="MIU ID like 2024/06700 (entry year / 5-digit number)" />
              </label>
              {' '}
              <label>
                Major
                <input id="attendanceSelfCheckinMajor" name="major" type="text" maxLength="120" required placeholder="Enter your major" />
              </label>
              {' '}
              <p>Recorded with your signed-in MIU email.</p>
              {' '}
              <label>
                Today’s event or booth
                <select id="attendanceSelfCheckinEvent" required><option value="">Loading activities…</option></select>
              </label>
              {' '}
              <button id="attendanceSelfCheckinBtn" className="primary-btn" type="submit">Record my attendance</button>
              {' '}
              <button id="attendanceSelfCheckoutBtn" className="secondary-btn" type="submit" value="checkout" formNoValidate>Check out</button>
              {' '}
              <p id="attendanceSelfCheckinFeedback" className="admin-feedback" aria-live="polite"></p>
            </form>
            {' '}
            <details id="attendanceDelegationPanel" className="attendance-delegation-panel attendance-delegation-details hidden">
              <summary aria-labelledby="attendanceDelegationTitle">
                <span className="attendance-delegation-summary-copy">
                  <strong id="attendanceDelegationTitle">Assign attendance</strong>
                  <small>Delegate today’s check-in to a club member.</small>
                </span>
                {' '}
                <span className="attendance-delegation-tag">Club members</span>
              </summary>
              {' '}
              <div className="attendance-delegation-content">
                <form id="attendanceDelegationForm" className="attendance-delegation-form">
                  <label>
                    Member
                    <select id="attendanceDelegationMember" required><option value="">Load members…</option></select>
                  </label>
                  {' '}
                  <label>
                    Event or booth
                    <select id="attendanceDelegationEvent" required>
                      <option value="">Load today’s activities…</option>
                    </select>
                  </label>
                  {' '}
                  <button id="sendAttendanceDelegationBtn" className="primary-btn" type="submit">Send request</button>
                </form>
                {' '}
                <p id="attendanceDelegationFeedback" className="admin-feedback" aria-live="polite"></p>
                <div id="attendanceDelegationList" className="attendance-delegation-list" aria-label="Members assigned today"></div>
              </div>
            </details>
            {' '}
            <p id="attendanceManagerFeedback" className="admin-feedback" aria-live="polite"></p>
            {' '}
            <section id="attendanceQrResult" className="attendance-qr-result hidden" aria-live="polite">
              <h3 id="attendanceQrEventTitle"></h3>
              {' '}
              <div id="attendanceQrCanvas" className="attendance-qr-canvas"></div>
              {' '}
              <p id="attendanceQrRefreshStatus" role="status">
                This code changes every 15 seconds. Attendees must sign in with a verified MIU account.
              </p>
            </section>
            {' '}
            <details id="attendanceRecordsDetails" className="attendance-records-details">
              <summary>Attendance records</summary>
              {' '}
              <div className="attendance-records-toolbar">
                <label className="attendance-record-filter">
                  Activity
                  {' '}
                  <select id="attendanceRecordsActivityFilter">
                    <option value="all">All events and booths</option>
                  </select>
                  {' '}
                </label>
                {' '}
                <button id="refreshAttendanceBtn" className="secondary-btn" type="button">Refresh records</button>
              </div>
              {' '}
              <div id="attendanceRecordsList" className="attendance-records-list" aria-live="polite"></div>
            </details>
          </div>
        </dialog>
        {' '}
        <dialog id="entryPermitDialog" className="committee-attendance-dialog entry-permit-dialog" aria-labelledby="entryPermitDialogTitle">
          <div className="committee-attendance-inner">
            <div className="modal-close-rail">
              <button id="closeEntryPermitDialogBtn" className="calendar-close-btn booth-sheet-close" type="button" aria-label="Close entry permit form">
                ×
              </button>
            </div>
            <header className="committee-attendance-header">
              <div>
                <span className="admin-eyebrow">CLUB OPERATIONS</span>
                <h2 id="entryPermitDialogTitle">New campus entry permit</h2>
                <p>Reviewed by PR and Security.</p>
              </div>
            </header>
            {' '}
            <form id="dashboardEntryPermitForm" className="entry-permit-form">
              <div className="entry-permit-fields">
                <label>
                  Request title
                  <input name="title" required maxLength="140" placeholder="e.g. Equipment entry for event" />
                </label>
                {' '}
                <div className="entry-permit-field">
                  <label htmlFor="dashboardPermitDate">Requested date</label>
                  <div className="entry-permit-picker">
                    <input id="dashboardPermitDate" name="date" type="date" required />
                    <button type="button" data-open-picker="dashboardPermitDate" aria-label="Choose requested date" title="Choose date">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <rect x="3.5" y="5" width="17" height="15.5" rx="2"></rect>
                        <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01"></path>
                      </svg>
                    </button>
                  </div>
                </div>
                {' '}
                <div className="entry-permit-field">
                  <label htmlFor="dashboardPermitTime">Entry time</label>
                  <div className="entry-permit-picker">
                    <input id="dashboardPermitTime" name="time" type="time" />
                    <button type="button" data-open-picker="dashboardPermitTime" aria-label="Choose entry time" title="Choose time">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="12" r="8.5"></circle>
                        <path d="M12 7v5l3.5 2"></path>
                      </svg>
                    </button>
                  </div>
                </div>
                {' '}
                <label>
                  Campus location / destination
                  <input name="location" required maxLength="120" placeholder="Building, gate, or venue" />
                </label>
              </div>
              {' '}
              <section className="entry-permit-items-section" aria-labelledby="entryPermitItemsTitle">
                <div className="entry-permit-items-heading">
                  <div>
                    <h3 id="entryPermitItemsTitle">People and items to bring in</h3>
                    <p>Add a row for each person, item, or equipment type.</p>
                  </div>
                  <button id="addPermitItemRowBtn" className="secondary-btn" type="button">Add row</button>
                </div>
                {' '}
                <div className="entry-permit-table-wrap">
                  <table className="entry-permit-table">
                    <thead>
                      <tr>
                        <th scope="col">Quantity</th>
                        <th scope="col">Number / ID</th>
                        <th scope="col">Details</th>
                        <th scope="col"><span className="sr-only">Remove row</span></th>
                      </tr>
                    </thead>
                    <tbody id="dashboardPermitItemsBody"></tbody>
                  </table>
                </div>
              </section>
              {' '}
              <div className="entry-permit-form-footer">
                <p id="dashboardEntryPermitFeedback" role="status" aria-live="polite"></p>
                <button id="submitEntryPermitBtn" className="primary-btn" type="submit">Submit to PR</button>
              </div>
            </form>
          </div>
        </dialog>
        {' '}
        <div className="calendar-modal hidden" id="calendarModal">
          <div className="calendar-panel">
            <div className="modal-close-rail">
              <button id="calendarClose" className="calendar-close-btn" type="button" aria-label="Close calendar">
                ×
              </button>
            </div>
            <div className="calendar-head">
              <div className="calendar-head-title"><h2 id="calendarTitle">Events calendar</h2></div>
            </div>
            {' '}
            <div id="calendarGrid" className="calendar-grid"></div>
          </div>
        </div>
        {' '}
        <div className="event-modal hidden" id="calendarDayEventsModal" role="dialog" aria-modal="true" aria-labelledby="calendarDayEventsTitle">
          <section className="event-modal-panel calendar-day-events-panel">
            <div className="modal-close-rail">
              <button id="calendarDayEventsClose" className="calendar-close-btn event-modal-close" type="button" aria-label="Close day events">
                ×
              </button>
            </div>
            {' '}
            <h2 id="calendarDayEventsTitle" className="calendar-day-events-title">Events</h2>
            {' '}
            <div id="calendarDayEventsList" className="calendar-day-events-list"></div>
          </section>
        </div>
        {' '}
        <div className="event-modal hidden" id="eventModal" role="dialog" aria-modal="true" aria-labelledby="eventModalTitle">
          <article className="event-modal-panel"></article>
        </div>
      </div>
      {' '}
      <div id="reviewModal" className="modal hidden">
        <div className="modal-card">
          <div className="modal-header">
            <h3>Interview Evaluation</h3>
            {' '}
            <button id="closeModalBtn" className="close-btn" type="button" aria-label="Close interview">×</button>
          </div>
          {' '}
          <div className="review-applicant-summary">
            <img id="modalApplicantPhoto" className="review-applicant-photo hidden" alt="Applicant photo" />
            {' '}
            <div id="modalApplicantAvatar" className="avatar-box">A</div>
            {' '}
            <div className="form-row">
              <div className="modal-field">
                <label>Applicant</label>
                {' '}
                <div id="modalName" className="field-value"></div>
              </div>
              {' '}
              <div className="modal-field">
                <label>Email</label>
                {' '}
                <div id="modalEmail" className="field-value"></div>
              </div>
            </div>
          </div>
          {' '}
          <div id="modalApplicantDetails" className="head-applicant-details"></div>
          {' '}
          <div id="modalInterviewQuestions" className="modal-interview-questions hidden"></div>
          {' '}
          <div className="form-row">
            <div className="modal-field">
              <label>Why do you want to join this?</label>
              {' '}
              <textarea id="modalMotivation" rows="2" />
            </div>
          </div>
          {' '}
          <div className="form-row">
            <div className="modal-field">
              <label>Notes</label>
              {' '}
              <textarea id="modalNotes" />
            </div>
            {' '}
            <div className="modal-field">
              <label>Rating</label>
              {' '}
              <select id="modalRating" defaultValue="4">
                <option value="1">1/5</option>
                {' '}
                <option value="2">2/5</option>
                {' '}
                <option value="3">3/5</option>
                {' '}
                <option value="4">4/5</option>
                {' '}
                <option value="5">5/5</option>
              </select>
            </div>
          </div>
          {' '}
          <div className="form-row">
            <div className="modal-field full-width">
              <label>Photo</label>
              {' '}
              <div className="photo-box">
                <input type="file" id="modalPhoto" accept="image/png,image/jpeg,image/webp" />
                {' '}
                <span id="photoName">No file chosen</span>
              </div>
            </div>
          </div>
          {' '}
          <p id="modalInterviewFeedback" className="application-feedback" aria-live="polite"></p>
          {' '}
          <div id="modalCustomAnswers" className="modal-custom-answers hidden"></div>
          {' '}
          <div className="modal-actions">
            <button type="button" className="action-btn primary-btn" id="saveReviewBtn">Save</button>
            {' '}
            <button type="button" className="action-btn success" id="acceptReviewBtn">Accept</button>
            {' '}
            <button type="button" className="action-btn danger" id="rejectReviewBtn">Reject</button>
          </div>
        </div>
      </div>
      {' '}
      <div data-react-root hidden></div>
      {' '}
      <div id="site-footer"></div>
      <Slot name="BUNDLE:dashboard-sidebar" />
      <script src={asset('/assets/js/cloudinary-upload.js')} defer></script>
      <Slot name="BUNDLE:student-feedback" />
      <Slot name="BUNDLE:homepage-copy" />
      <script src={asset('/assets/js/attendance-qr-style.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <Slot name="BUNDLE:report-dashboard-panels" />
      <dialog id="clubQrDialog" className="club-qr-dialog" aria-labelledby="clubQrTitle">
        <div className="club-qr-head">
          <h2 id="clubQrTitle">Club application QR</h2>
          <button className="modal-close-btn" type="button" data-club-qr-close="" aria-label="Close">×</button>
        </div>
        {' '}
        <p className="club-qr-help">Print or share it. It opens your club page.</p>
        {' '}
        <div className="club-qr-preview" data-club-qr-preview=""></div>
        {' '}
        <p className="club-qr-note" data-club-qr-note="" role="status" aria-live="polite"></p>
        {' '}
        <div className="club-qr-actions">
          <button className="primary-btn" type="button" data-club-qr-download="" disabled>Download PNG</button>
          <button className="secondary-btn" type="button" data-club-qr-close="">Close</button>
        </div>
      </dialog>
      {' '}
      <dialog id="collabInvitationsDialog" className="collab-invitations-dialog" aria-labelledby="collabInvitationsTitle">
        <div className="collab-dialog-shell">
          <div className="collab-dialog-header">
            <div>
              <span className="collab-dialog-eyebrow">MULTI-CLUB</span>
              <h2 id="collabInvitationsTitle">Collaboration invitations</h2>
              <p>Accepting shows the item on your club page once approved.</p>
            </div>
            <div className="modal-close-rail">
              <button type="button" className="modal-close-button" data-collab-dialog-close="" aria-label="Close collaboration invitations">×</button>
            </div>
          </div>
          <div id="collabInvitationsDialogBody" className="collab-dialog-body"></div>
        </div>
      </dialog>
    </>
  );
}

export function App() {
  return <><HomepageCopy /><HomepageClubStats /><FeaturedClubs /><ClubFilters /><ClubGrid /><TodayEvents /><EventsSlideshow /><HomeCalendar /><MyForms /><ApplicantPhoto /><ApplicationEditor /><ApplicationSubmission /><StudentCheckinAuto /><StudentNextEvent /><StudentClubs /><MyAttendance /><PresidentOverview /><EntryPermitDialog /><InterviewSlots /><ClubQr /><CollaborationsDialog /><EventModal /><EventInfoPopup /><MemberAssignments /><AttendanceManager /><StudentProfile /></>;
}
