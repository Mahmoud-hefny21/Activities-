// The page at /index.html, served by Express (services/platform/react-pages.js) from this file.
import { AttendanceManager } from '../components/attendance/attendance-manager.jsx';
import { HomepageCopy } from '../components/home/welcome-text.jsx';
import { HomepageClubStats } from '../components/home/homepage-club-stats.jsx';
import { FeaturedClubs } from '../components/home/featured-clubs.jsx';
import { ClubFilters } from '../components/clubs/club-filters.jsx';
import { ClubGrid } from '../components/clubs/club-grid.jsx';
import { TodayEvents } from '../components/home/today-events.jsx';
import { MyForms } from '../components/student/my-forms.jsx';
import { EventsSlideshow } from '../components/home/events-slideshow.jsx';
import { HomeCalendar } from '../components/home/home-calendar.jsx';
import { ApplicantPhoto } from '../components/applications/applicant-photo.jsx';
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
import { SupportChat } from '../components/student/support-chat.jsx';
import { StudentProfile } from '../components/student/student-profile.jsx';
import { DetailsPrompt } from '../components/student/details-prompt.jsx';
import { StudentCheckinAuto } from '../components/attendance/student-checkin-auto.jsx';
import { asset, AppIcons, CoreStyles, SiteFont } from '../components/shared/page-head.jsx';
import { HomeView } from '../components/home-page/home-view.jsx';
import { MyFormsView } from '../components/home-page/my-forms-view.jsx';
import { ApplicationView } from '../components/home-page/application-view.jsx';
import { ClubDashboardView } from '../components/home-page/club-dashboard-view.jsx';
import { MemberManagerDialog } from '../components/home-page/member-manager-dialog.jsx';
import { AttendanceQrDialog } from '../components/home-page/attendance-qr-dialog.jsx';
import { EntryPermitFormDialog } from '../components/home-page/entry-permit-form-dialog.jsx';
import { ApplicantReviewDialog } from '../components/home-page/applicant-review-dialog.jsx';

export const htmlProps = { lang: 'en' };
export const bodyProps = { className: 'home-page' };

export function Head() {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <script src={asset('/assets/js/student-fields.js')}></script>
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <script src={asset('/assets/js/site-loading.js')}></script>
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <script src={asset('/assets/js/auth-route-pending.js')}></script>
      <script src={asset('/assets/js/clubs-page.js')}></script>
      <title>{'MIU Activities'}</title>
      <link rel="preconnect" href="https://res.cloudinary.com" />
      <SiteFont />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/event-modal.css')} />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/home.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/speaker-requests.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      <script src={asset('/assets/js/feed-media.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/portal-details.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/home-sections.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/club-dashboard.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dashboard-sidebar.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/dashboard-hero.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        <main className="app-container">
          <section id="authLoadingView" className="view auth-loading-view" role="status" aria-live="polite">
            <span className="auth-loading-spinner" aria-hidden="true"></span>
            <p>Checking your session…</p>
          </section>
          <HomeView />
          <section id="clubView" className="view">
            <div id="clubDetail" className="club-detail-card"></div>
          </section>
          <MyFormsView />
          <ApplicationView />
          <ClubDashboardView />
        </main>
        <MemberManagerDialog />
        <AttendanceQrDialog />
        <EntryPermitFormDialog />
        <div className="calendar-modal hidden" id="calendarModal">
          <div className="calendar-panel">
            <div className="modal-close-rail">
              <button id="calendarClose" className="calendar-close-btn" type="button" aria-label="Close calendar">
                ×
              </button>
            </div>
            <div className="calendar-head">
              <div className="calendar-head-title">
                <h2 id="calendarTitle">Events calendar</h2>
              </div>
            </div>
            <div id="calendarGrid" className="calendar-grid"></div>
          </div>
        </div>
        <div
          className="event-modal hidden"
          id="calendarDayEventsModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="calendarDayEventsTitle"
        >
          <section className="event-modal-panel calendar-day-events-panel">
            <div className="modal-close-rail">
              <button
                id="calendarDayEventsClose"
                className="calendar-close-btn event-modal-close"
                type="button"
                aria-label="Close day events"
              >
                ×
              </button>
            </div>
            <h2 id="calendarDayEventsTitle" className="calendar-day-events-title">
              Events
            </h2>
            <div id="calendarDayEventsList" className="calendar-day-events-list"></div>
          </section>
        </div>
        <div className="event-modal hidden" id="eventModal" role="dialog" aria-modal="true" aria-labelledby="eventModalTitle">
          <article className="event-modal-panel"></article>
        </div>
      </div>
      <ApplicantReviewDialog />
      <div data-react-root hidden></div>
      <div id="site-footer"></div>
      <Slot name="BUNDLE:dashboard-sidebar" />
      <script src={asset('/assets/js/cloudinary-upload.js')} defer></script>
      <Slot name="BUNDLE:student-feedback" />
      <Slot name="BUNDLE:home-page" />
      <script src={asset('/assets/js/attendance-qr-style.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <Slot name="BUNDLE:report-dashboard-panels" />
      <dialog id="clubQrDialog" className="club-qr-dialog" aria-labelledby="clubQrTitle">
        <div className="club-qr-head">
          <h2 id="clubQrTitle">Club application QR</h2>
          <button className="modal-close-btn" type="button" data-club-qr-close="" aria-label="Close">
            ×
          </button>
        </div>
        <p className="club-qr-help">Opens your club page.</p>
        <div className="club-qr-preview" data-club-qr-preview=""></div>
        <p className="club-qr-note" data-club-qr-note="" role="status" aria-live="polite"></p>
        <div className="club-qr-actions">
          <button className="primary-btn" type="button" data-club-qr-download="" disabled>
            Download PNG
          </button>
          <button className="secondary-btn" type="button" data-club-qr-close="">
            Close
          </button>
        </div>
      </dialog>
      <dialog id="collabInvitationsDialog" className="collab-invitations-dialog" aria-labelledby="collabInvitationsTitle">
        <div className="collab-dialog-shell">
          <div className="collab-dialog-header">
            <div>
              <span className="collab-dialog-eyebrow">MULTI-CLUB</span>
              <h2 id="collabInvitationsTitle">Collaboration invitations</h2>
            </div>
            <div className="modal-close-rail">
              <button type="button" className="modal-close-button" data-collab-dialog-close="" aria-label="Close collaboration invitations">
                ×
              </button>
            </div>
          </div>
          <div id="collabInvitationsDialogBody" className="collab-dialog-body"></div>
        </div>
      </dialog>
    </>
  );
}

export function App() {
  return (
    <>
      <HomepageCopy />
      <HomepageClubStats />
      <FeaturedClubs />
      <ClubFilters />
      <ClubGrid />
      <TodayEvents />
      <EventsSlideshow />
      <HomeCalendar />
      <MyForms />
      <ApplicantPhoto />
      <ApplicationEditor />
      <ApplicationSubmission />
      <StudentCheckinAuto />
      <StudentNextEvent />
      <StudentClubs />
      <MyAttendance />
      <PresidentOverview />
      <EntryPermitDialog />
      <InterviewSlots />
      <ClubQr />
      <CollaborationsDialog />
      <EventModal />
      <EventInfoPopup />
      <MemberAssignments />
      <AttendanceManager />
      <StudentProfile />
      <SupportChat />
      <DetailsPrompt />
    </>
  );
}
