// The student's profile: clubs, applications, events and help.
import { MIU_LOGO } from '../../lib/brand.js';

export const MyFormsView = () => (
  <section id="myFormsView" className="view">
    <button id="myFormsBackHomeBtn" className="secondary-btn dashboard-page-back" type="button">Back</button>
    {' '}
    <div className="admin-panel my-forms-panel">
      <div className="admin-header miu-ref-hero student-dashboard-hero miu-campus-dashboard-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">STUDENT PORTAL</span>
          <h2 id="studentDashboardWelcome" className="miu-ref-hero-title">Welcome back</h2>
        </div>
      </div>
      {' '}
      <div className="student-dashboard-layout">
        <aside className="student-dashboard-sidebar" aria-label="Student dashboard navigation">
          <div className="student-sidebar-brand" aria-hidden="true">
            <img src={MIU_LOGO} alt="" />
            <span>
              <strong>MIU Activities</strong>
              <small>Student account</small>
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
              <span>My profile</span>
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
              <span>My events &amp; QR</span>
              <span className="student-nav-count" id="studentSidebarEventCount">—</span>
            </button>
            {' '}
            <button className="student-dashboard-nav-item" type="button" data-open-support="" aria-haspopup="dialog">
              <svg className="student-nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h5"></path>
              </svg>
              <span>Help &amp; support</span>
              <span className="sidebar-unread-badge" data-chat-badge="student" hidden></span>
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
                <h2 id="studentClubsPreviewTitle">My clubs</h2>
                {' '}
                <button type="button" data-student-section="clubs">
                  View all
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
                <h2 id="studentNextEventTitle">Next club event</h2>
                {' '}
                <a href="/pages/events.html">
                  View all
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
                <h2 id="studentProfileTitle">My profile</h2>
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
                  My clubs
                </button>
                {' '}
                <button type="button" data-student-section="my-attendance">
                  <strong id="studentProfileEventCount">—</strong>
                  Upcoming events
                </button>
                {' '}
                <button type="button" disabled>
                  <strong id="studentProfileCheckInCount">—</strong>
                  Verified check-ins
                </button>
              </div>
              {' '}
              <div className="portal-profile-actions">
                <button id="studentProfileEditButton" type="button">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m14 5 5 5M4 20l5-1L21 7l-4-4L5 15z"></path>
                  </svg>
                  Edit profile
                  <span aria-hidden="true">›</span>
                </button>
                {' '}
                <button type="button" data-student-section="applications">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="5" y="3" width="14" height="18" rx="2"></rect>
                    <path d="M8 8h8m-8 4h8m-8 4h5"></path>
                  </svg>
                  My applications
                  <span aria-hidden="true">›</span>
                </button>
                {' '}
                <button type="button" data-student-section="my-attendance">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="4" y="5" width="16" height="16" rx="2"></rect>
                    <path d="M8 3v5m8-5v5m-8 7 3 3 5-5"></path>
                  </svg>
                  My events &amp; QR
                  <span aria-hidden="true">›</span>
                </button>
                {' '}
                <button type="button" data-student-section="clubs">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <circle cx="9" cy="7" r="3"></circle>
                    <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"></path>
                  </svg>
                  My clubs
                  <span aria-hidden="true">›</span>
                </button>
                {' '}
                <button type="button" data-open-support="" aria-haspopup="dialog">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 5h16v11H9l-5 4zM8 9h8m-8 3h5"></path>
                  </svg>
                  Help &amp; support
                  <span className="sidebar-unread-badge" data-chat-badge="student" hidden></span>
                  <span aria-hidden="true">›</span>
                </button>
              </div>
            </div>
            {' '}
            <dialog id="studentProfileEditor" className="portal-profile-editor" aria-labelledby="studentProfileEditorTitle">
              <h3 id="studentProfileEditorTitle">Edit profile</h3>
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
                  <select id="studentProfileMajorInput" name="major" required>
                    <option value="">Choose your faculty</option>
                  </select>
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
                <h3 id="studentMyAttendanceTitle">My events &amp; QR</h3>
              </div>
            </div>
            {' '}
            <div id="studentMyAttendanceList" className="student-attendance-list" aria-live="polite">
              <p className="member-assignment-empty">Loading your events…</p>
            </div>
          </section>
          {' '}
          <section className="student-dashboard-section" data-student-panel="attendance" aria-labelledby="memberAssignmentsTitle" hidden>
            <section className="member-assignment-panel">
              <div className="member-assignment-heading">
                <div>
                  <span className="admin-eyebrow">CLUB MEMBERS</span>
                  <h3 id="memberAssignmentsTitle">Event attendance assignments</h3>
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
);
