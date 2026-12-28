// The club dashboard's sidebar. A line with "is-in-section" is not shown: it is a tab of the page above it (report-dashboard-panels.mjs).
// dashboard-sidebar.jsx opens its sections; club-portal.jsx shows each role its links.
import { LineIcon } from '../shared/line-icon.jsx';

export const ClubSidebar = () => (
  <nav id="presidentSidebar" className="president-sidebar hidden" data-unread-scope="club-president" aria-label="Club dashboard sections">
    <div className="president-sidebar-brand" aria-hidden="true">
      <img id="presidentSidebarLogo" alt="" />
      <span>
        <strong id="presidentSidebarName">Club</strong>
        <small id="presidentSidebarRole">Club Dashboard</small>
      </span>
    </div>
    <span className="president-sidebar-title">Club dashboard</span>{' '}
    <a href="#presidentOverviewPanel" data-dashboard-section="presidentOverviewPanel">
      <LineIcon className="sidebar-icon">
        <path d="m3 10 9-7 9 7"></path>
        <path d="M5 9v11h14V9"></path>
      </LineIcon>
      <span className="sidebar-label">Overview</span>
    </a>{' '}
    <span className="president-sidebar-group-title">Club</span>{' '}
    <a
      href="#presidentClubStatusPanel"
      data-dashboard-section="presidentClubStatusPanel"
      data-president-only=""
      data-permission="recruitment"
    >
      <LineIcon className="sidebar-icon">
        <circle cx="12" cy="12" r="9"></circle>
        <path d="m8 12 3 3 5-6"></path>
      </LineIcon>
      <span className="sidebar-label">Club status</span>
    </a>{' '}
    <a
      href="#presidentHeadManager"
      data-dashboard-section="presidentHeadManager"
      data-unread-section="committeeHeads"
      data-president-only=""
    >
      <LineIcon className="sidebar-icon">
        <circle cx="9" cy="8" r="3"></circle>
        <path d="M3 20v-1a6 6 0 0 1 12 0v1"></path>
        <path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"></path>
      </LineIcon>
      <span className="sidebar-label">Committee heads</span>
      <span className="sidebar-unread-badge" data-unread-badge="committeeHeads" hidden></span>
    </a>{' '}
    <button id="openMemberManagerBtn" className="president-sidebar-action hidden" data-unread-section="clubMembers" type="button">
      <LineIcon className="sidebar-icon">
        <circle cx="12" cy="7" r="3.5"></circle>
        <path d="M5 21v-1a7 7 0 0 1 14 0v1"></path>
      </LineIcon>
      <span className="sidebar-label">Club members</span>
      <span className="sidebar-unread-badge" data-unread-badge="clubMembers" hidden></span>
    </button>{' '}
    <button className="president-sidebar-action" data-president-only="" data-open-chats="" type="button">
      <LineIcon className="sidebar-icon">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"></path>
      </LineIcon>
      <span className="sidebar-label">Messages</span>
      <span className="sidebar-unread-badge" data-chat-badge="club" hidden></span>
    </button>{' '}
    <span className="president-sidebar-group-title">Recruitment</span>{' '}
    <a href="#presidentFormManager" data-dashboard-section="presidentFormManager">
      <LineIcon className="sidebar-icon">
        <rect x="5" y="3" width="14" height="18" rx="2"></rect>
        <path d="M9 8h6M9 12h6M9 16h4"></path>
      </LineIcon>
      <span className="sidebar-label">Application form</span>
    </a>{' '}
    <a href="#interviewFormManager" data-dashboard-section="interviewFormManager">
      <LineIcon className="sidebar-icon">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"></path>
        <path d="M10.7 10a2.3 2.3 0 1 1 3.3 2.1c-.7.3-1 .7-1 1.4M13 16h.01"></path>
      </LineIcon>
      <span className="sidebar-label">Interview form</span>
    </a>{' '}
    <a href="#presidentApplicantsPanel" data-dashboard-section="presidentApplicantsPanel" data-unread-section="applicants">
      <LineIcon className="sidebar-icon">
        <path d="M16 21v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1"></path>
        <circle cx="9" cy="8" r="4"></circle>
        <path d="m17 11 2 2 4-4"></path>
      </LineIcon>
      <span className="sidebar-label">Applicants</span>
      <span className="sidebar-unread-badge" data-unread-badge="applicants" hidden></span>
    </a>{' '}
    <span className="president-sidebar-group-title">Events</span>{' '}
    <button id="openAttendanceManagerBtn" className="president-sidebar-action hidden" type="button">
      <LineIcon className="sidebar-icon">
        <rect x="3" y="3" width="7" height="7" rx="1"></rect>
        <rect x="14" y="3" width="7" height="7" rx="1"></rect>
        <rect x="3" y="14" width="7" height="7" rx="1"></rect>
        <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"></path>
      </LineIcon>
      <span className="sidebar-label">Event attendance</span>
    </button>{' '}
    <a href="#clubRegistrationsPanel" data-dashboard-section="clubRegistrationsPanel" data-club-owner-only="" data-permission="events">
      <LineIcon className="sidebar-icon">
        <path d="M9 5h6M9 3h6v4H9z"></path>
        <rect x="5" y="5" width="14" height="16" rx="2"></rect>
        <path d="m9 14 2 2 4-4"></path>
      </LineIcon>
      <span className="sidebar-label">Event registrations</span>
    </a>{' '}
    <a
      href="/pages/report-downloads.html?type=attendance"
      className="president-sidebar-action"
      data-president-only=""
      data-permission="attendance"
    >
      <LineIcon className="sidebar-icon">
        <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"></path>
        <path d="M14 3v6h6M8 13h8M8 17h8"></path>
      </LineIcon>
      <span className="sidebar-label">Attendance sheets</span>
    </a>{' '}
    <a
      href="/pages/report-downloads.html?type=attendance&audience=all_students"
      className="president-sidebar-action is-in-section"
      data-president-only=""
      data-permission="attendance"
    >
      <LineIcon className="sidebar-icon">
        <circle cx="12" cy="12" r="9"></circle>
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"></path>
      </LineIcon>
      <span className="sidebar-label">Open-event attendance</span>
    </a>{' '}
    <a href="/pages/post-event-reports.html" data-president-only="" data-content-manager="" data-permission="events">
      <LineIcon className="sidebar-icon">
        <rect x="3" y="5" width="18" height="14" rx="2"></rect>
        <circle cx="9" cy="11" r="2"></circle>
        <path d="m21 17-5-5-8 7"></path>
      </LineIcon>
      <span className="sidebar-label">Post-event reports</span>
    </a>{' '}
    <a href="/pages/report-downloads.html?type=reports" data-president-only="" data-permission="events">
      <LineIcon className="sidebar-icon">
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2"></path>
      </LineIcon>
      <span className="sidebar-label">Report downloads</span>
    </a>{' '}
    <span className="president-sidebar-group-title">Requests</span>{' '}
    <button id="openClubRequestHistoryBtn" className="president-sidebar-action hidden" data-president-only="" type="button">
      <LineIcon className="sidebar-icon">
        <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"></path>
      </LineIcon>
      <span className="sidebar-label">All requests</span>
    </button>{' '}
    <button id="openEntryPermitDialogBtn" className="president-sidebar-action hidden" type="button">
      <LineIcon className="sidebar-icon">
        <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"></path>
      </LineIcon>
      <span className="sidebar-label">Entry permits</span>
    </button>{' '}
    <a href="#speakerRequestDashboardPanel" data-dashboard-section="speakerRequestDashboardPanel" data-speaker-manager-only="">
      <LineIcon className="sidebar-icon">
        <rect x="9" y="2" width="6" height="12" rx="3"></rect>
        <path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"></path>
      </LineIcon>
      <span className="sidebar-label">Speaker requests</span>
    </a>
  </nav>
);
