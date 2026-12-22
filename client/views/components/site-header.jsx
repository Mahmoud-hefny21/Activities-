// The page at /components/site-header.html, served by Express (services/platform/react-pages.js) from this file.
export const fragment = true;

export function Body() {
  return (
    <>
      <header className="topbar-nav" id="topbarNav">
        <div className="topbar-container">
          <a className="brand-link" href="/" aria-label="MIU Activities Portal Home">
            {' '}
            <img className="brand-logo" data-light-logo-src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" data-dark-logo-src="/assets/img/brand/miu-logo-dark.webp?v=20261202small1" src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp" width="1940" height="800" alt="Misr International University" />
            {' '}
          </a>
          {' '}
          <button className="mobile-menu-toggle" id="mobileMenuToggle" type="button" aria-label="Toggle navigation menu" aria-expanded="false" aria-controls="navLinks">
            {' '}
            <svg className="icon-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="4" x2="20" y1="12" y2="12"></line>
              {' '}
              <line x1="4" x2="20" y1="6" y2="6"></line>
              {' '}
              <line x1="4" x2="20" y1="18" y2="18"></line>
            </svg>
            {' '}
            <svg className="icon-close hidden" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 6 6 18"></path>
              {' '}
              <path d="m6 6 12 12"></path>
            </svg>
            {' '}
          </button>
          {' '}
          <nav className="nav-links" id="navLinks" aria-label="Website navigation">
            <div className="mobile-nav-heading" hidden>
              <strong>Menu</strong>
              <button type="button" className="bottom-bar-menu-close" data-close-mobile-nav="" aria-label="Close menu">
                ×
              </button>
            </div>
            {' '}
            <a className="nav-link" href="/" data-nav="home">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 10 9-7 9 7"></path>
                <path d="M5 9v11h14V9"></path>
                <path d="M10 20v-6h4v6"></path>
              </svg>
              {' '}
              <span>Home</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/miu-hub.html" data-nav="hub">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 10 12 4l9 6"></path>
                <path d="M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 21h18"></path>
              </svg>
              {' '}
              <span>MIU Hub</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/feed.html" data-nav="feed">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect width="18" height="18" x="3" y="3" rx="2"></rect>
                <rect width="5" height="5" x="7" y="7" rx="1"></rect>
                <path d="M15 8h2M15 11h2M7 16h10"></path>
              </svg>
              {' '}
              <span>Feed</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/#calendar" data-nav="calendar" id="calendarNavLink">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect width="18" height="18" x="3" y="4" rx="2" ry="2"></rect>
                <line x1="16" x2="16" y1="2" y2="6"></line>
                <line x1="8" x2="8" y1="2" y2="6"></line>
                <line x1="3" x2="21" y1="10" y2="10"></line>
              </svg>
              {' '}
              <span>Calendar</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/events.html" data-nav="events">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 5h16v14H4z"></path>
                <path d="M8 3v4M16 3v4M4 9h16"></path>
                <path d="m9 14 2 2 4-4"></path>
              </svg>
              {' '}
              <span>Events</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/sponsors.html" data-nav="sponsors">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
              {' '}
              <span>Sponsors</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/booths.html" data-nav="booths">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 10h18l-2-6H5l-2 6Z"></path>
                <path d="M4 10v10h16V10M9 20v-6h6v6"></path>
                <path d="M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"></path>
              </svg>
              {' '}
              <span>Booths</span>
              {' '}
            </a>
            {' '}
            <a className="nav-link" href="/pages/ask-ai.html" data-nav="askai" hidden>
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3 13.8 9.2 20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z"></path>
                <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"></path>
              </svg>
              {' '}
              <span>Ask AI</span>
              {' '}
            </a>
          </nav>
          {' '}
          <div className="nav-right">
            <a className="site-theme-toggle" href="/pages/saved.html" data-nav="saved" aria-label="Saved" title="Saved">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="site-saved-icon">
                <path d="M6 3h12v18l-6-4-6 4z"></path>
              </svg>
              {' '}
            </a>
            {' '}
            <a className="nav-signin-btn" href="/pages/applicant-login.html" id="headerAuthBtn">
              {' '}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path>
                <polyline points="10 17 15 12 10 7"></polyline>
                <line x1="15" x2="3" y1="12" y2="12"></line>
              </svg>
              {' '}
              <span>Sign In</span>
              {' '}
            </a>
            {' '}
            <div className="nav-profile-menu" id="headerStudentProfileMenu" hidden>
              <button className="nav-profile-trigger" id="headerStudentProfileTrigger" type="button" aria-label="Open account menu" aria-expanded="false" aria-controls="headerStudentProfileDropdown">
                {' '}
                <span className="nav-profile-initial" aria-hidden="true"></span>
                {' '}
                <svg className="nav-profile-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="m6 9 6 6 6-6"></path>
                </svg>
                {' '}
              </button>
              {' '}
              <div className="nav-profile-dropdown" id="headerStudentProfileDropdown" role="menu" hidden>
                <a className="nav-profile-account" id="headerStudentProfileLink" href="/?myForms=1&section=profile" role="menuitem" aria-label="Open your account profile">
                  {' '}
                  <span className="nav-profile-avatar" id="headerStudentAvatar" aria-hidden="true">S</span>
                  {' '}
                  <span className="nav-profile-account-copy">
                    <strong>My Account</strong>
                    <span id="headerStudentName">Student account</span>
                    <span id="headerStudentEmail"></span>
                  </span>
                  {' '}
                </a>
                {' '}
                <button className="nav-profile-item" id="headerAccountPhotoButton" type="button" role="menuitem">
                  Add / change photo
                </button>
                {' '}
                <button className="nav-profile-item" id="headerAccountPhotoDeleteButton" type="button" role="menuitem" hidden>
                  Delete photo
                </button>
                {' '}
                <input id="headerAccountPhotoInput" type="file" accept="image/png,image/jpeg,image/webp" hidden />
                {' '}
                <span className="nav-profile-notice" id="headerAccountPhotoStatus" role="status" aria-live="polite" hidden></span>
                {' '}
                <a className="nav-profile-item" id="headerAccountDashboardLink" href="/?myForms=1" role="menuitem" hidden>
                  Dashboard
                </a>
                {' '}
                <div className="nav-profile-dashboard-choices" id="headerDashboardChoices" hidden>
                  <span className="nav-profile-dashboard-label">My dashboards</span>
                  {' '}
                  <div id="headerDashboardChoiceList"></div>
                  {' '}
                  <span id="headerDashboardSwitchStatus" className="visually-hidden" role="status" aria-live="polite"></span>
                </div>
                {' '}
                <a className="nav-profile-item" id="headerStudentFormsLink" href="/?myForms=1&section=forms" role="menuitem">
                  Forms
                </a>
                {' '}
                <a className="nav-profile-item" id="headerPersonalAttendanceLink" href="/pages/attendance-qr.html" role="menuitem" hidden>
                  My attendance QR
                </a>
                {' '}
                <a className="nav-profile-item" id="headerAttendanceScannerLink" href="/pages/attendance-scanner.html" role="menuitem" hidden>
                  {"Attendance scanner & capacity"}
                </a>
                {' '}
                <a className="nav-profile-item" id="headerAttendanceUsherTaskLink" href="/pages/my-attendance-task.html" role="menuitem" hidden>
                  Attendance usher task
                </a>
                {' '}
                <button className="nav-profile-item" id="headerNotificationToggle" type="button" role="menuitem" hidden>
                  Turn on notifications
                </button>
                {' '}
                <span className="nav-profile-notice" id="headerNotificationStatus" role="status" aria-live="polite" hidden></span>
                {' '}
                <button className="nav-profile-item" id="headerEmailNotificationToggle" type="button" role="menuitem" hidden>
                  Turn on email updates
                </button>
                {' '}
                <span className="visually-hidden" id="headerEmailNotificationStatus" role="status" aria-live="polite" hidden></span>
                {' '}
                <button className="nav-profile-item" id="headerStudentSignoutBtn" type="button" role="menuitem">
                  Logout
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}
