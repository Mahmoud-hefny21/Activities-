import { initializeHomeData } from '../lib/home-data.js';
import { initializeClubPortal, openClubPortal, openPresidentDashboardSection } from '../components/club-dashboard/club-portal.jsx';
import {
  initializeApprovalCheckpoints,
  loadClubReviewNotifications,
  startApprovalCheckpointLiveUpdates
} from '../components/club-dashboard/approval-checkpoints.jsx';
import {
  deleteApplication,
  initializeHomeNavigation,
  loadApplicationCommittees,
  persistCurrentViewState,
  setStudentDashboardSection,
  showView,
  startHomePage
} from '../components/home/home-navigation.jsx';
import { initializeMemberRoster, loadClubMembers } from '../components/club-dashboard/member-roster-controls.jsx';
import {
  initializeCommitteeHeads,
  loadCommitteeHeads,
  loadVicePresidents
} from '../components/club-dashboard/committee-heads-controls.jsx';
import { initializeInterviewReview, openReviewModal } from '../components/club-dashboard/interview-review-controls.jsx';
import { initializeDashboardApplicants, renderHeadDashboard } from '../components/club-dashboard/applicants-controls.jsx';
import { initializeQuestionBuilders } from '../components/club-dashboard/question-builders-controls.jsx';
import { loadMyAttendance } from '../components/attendance/my-attendance.jsx';
import { loadStudentClubs } from '../components/student/student-clubs.jsx';
import { ApplicationFields } from '../components/applications/application-fields.jsx';
import { ApplicationSlotPicker, ApplicationSlots } from '../components/applications/application-slots.jsx';
import { openApplicationForm, saveStudentProfile, startEditingMyForm } from '../components/applications/application-editor.jsx';
import { ClubProfile } from '../components/clubs/club-profile.jsx';
import { mountInHost } from '../lib/mount.jsx';
import { initializeHomeCalendar } from '../components/home/home-calendar.jsx';
import { updateEventsSlideshow } from '../components/home/events-slideshow.jsx';
import { loadMyForms, rememberMyForm } from '../components/student/my-forms.jsx';
import { updateTodayEvents } from '../components/home/today-events.jsx';
import { updateClubGrid } from '../components/clubs/club-grid.jsx';
import { updateClubFilters } from '../components/clubs/club-filters.jsx';
import { updateFeaturedClubs } from '../components/home/featured-clubs.jsx';
import { updateHomepageClubStats } from '../components/home/homepage-club-stats.jsx';
import { loadHomepageSettings } from '../components/home/welcome-text.jsx';

window.loadHomepageSettings = loadHomepageSettings;
window.updateHomepageClubStats = updateHomepageClubStats;
window.updateFeaturedClubs = updateFeaturedClubs;
window.updateClubFilters = updateClubFilters;
window.updateClubGrid = updateClubGrid;
window.updateTodayEvents = updateTodayEvents;
window.loadStudentForms = loadMyForms;
window.rememberStudentForm = rememberMyForm;
window.updateEventsSlideshow = updateEventsSlideshow;
document.addEventListener('DOMContentLoaded', initializeHomeCalendar, { once: true });
window.openClubDetail = clubId => {
  const normalizedClubId = Number(clubId);
  const club = state.clubs.find(item => Number(item.id) === normalizedClubId);
  if (!club) return;
  fetch('/api/clubs/' + encodeURIComponent(normalizedClubId) + '/view', { method: 'POST', cache: 'no-store' }).catch(() => {});
  state.selectedClub = club;
  mountInHost(clubDetail, <ClubProfile host={clubDetail} club={club} applyForClub={openApplicationForm} />);
  showView('club');
};
window.openApplicationForm = openApplicationForm;
for (const id of ['applicationMajor', 'studentProfileMajorInput']) {
  const faculty = document.getElementById(id);
  if (faculty && window.MiuStudentFields?.faculties)
    mountInHost(
      faculty,
      <>
        <option value="">Choose your faculty</option>
        {window.MiuStudentFields.faculties.map(({ name }) => (
          <option key={name} value={name} title={name}>
            {name.replace(/^Faculty of /, '').replace(/ and /g, ' & ')}
          </option>
        ))}
      </>
    );
}
window.applicationEditor = { open: openApplicationForm, startEdit: startEditingMyForm };
window.saveStudentProfile = saveStudentProfile;
window.mountApplicationFields = (host, fields) => mountInHost(host, <ApplicationFields fields={fields} />);
window.mountApplicationSlots = (host, slots, currentId, currentLabel) =>
  mountInHost(host, <ApplicationSlots slots={slots} currentId={currentId} currentLabel={currentLabel} />);
window.mountApplicationSlotPicker = (host, slots, currentId, currentLabel, select, clubId) =>
  mountInHost(
    host,
    <ApplicationSlotPicker slots={slots} currentId={currentId} currentLabel={currentLabel} select={select} clubId={clubId} />
  );
window.loadStudentClubs = loadStudentClubs;
window.loadMyAttendance = loadMyAttendance;
if (document.getElementById('presidentFormEditor')) {
  const { loadPresidentApplicationForm, loadInterviewForm } = initializeQuestionBuilders();
  window.loadPresidentApplicationForm = loadPresidentApplicationForm;
  window.loadInterviewForm = loadInterviewForm;
}
window.renderHeadDashboard = renderHeadDashboard;
initializeDashboardApplicants();
window.openReviewModal = openReviewModal;
initializeInterviewReview();
window.loadCommitteeHeads = loadCommitteeHeads;
window.loadVicePresidents = loadVicePresidents;
initializeCommitteeHeads();
window.loadClubMembers = loadClubMembers;
initializeMemberRoster();
Object.assign(window, { deleteApplication, loadApplicationCommittees, persistCurrentViewState, setStudentDashboardSection, showView });
if (document.querySelector('[data-react-root]')) {
  initializeHomeData();
  Object.assign(window, { loadClubReviewNotifications, startApprovalCheckpointLiveUpdates });
  Object.assign(window, { openClubPortal, setPresidentDashboardSection: openPresidentDashboardSection });
  initializeClubPortal();
  initializeApprovalCheckpoints();
  initializeHomeNavigation();
  startHomePage();
}
