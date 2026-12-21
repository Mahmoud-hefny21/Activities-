import { initializeHomeData } from '../lib/home-data.js';
import { initializeClubPortal, openClubPortal, setPresidentDashboardSection } from '../components/club-portal.jsx';
import { initializeApprovalCheckpoints, loadClubReviewNotifications, startApprovalCheckpointLiveUpdates } from '../components/approval-checkpoints.jsx';
import { deleteApplication, initializeHomeNavigation, loadApplicationCommittees, persistCurrentViewState, setStudentDashboardSection, showView, startHomePage } from '../components/home-navigation.jsx';
import { initializeMemberRoster, loadClubMembers } from '../components/member-roster-controls.jsx';
import { initializeCommitteeHeads, loadCommitteeHeads, loadVicePresidents } from '../components/committee-head-controls.jsx';
import { initializeInterviewReview, openReviewModal } from '../components/interview-review-controls.jsx';
import { initializeDashboardApplicants, renderHeadDashboard } from '../components/dashboard-applicant-controls.jsx';
import { initializeQuestionBuilders } from '../components/question-builder-controls.jsx';
import { loadMyAttendance } from '../components/my-attendance.jsx';
import { loadStudentClubs } from '../components/student-clubs.jsx';
import { ApplicationFields } from '../components/application-fields.jsx';
import { ApplicationSlotPicker, ApplicationSlots } from '../components/application-slots.jsx';
import { openApplicationForm, saveStudentProfile, startEditingMyForm } from '../components/application-editor.jsx';
import { ClubProfile } from '../components/club-profile.jsx';
import { mountInHost } from '../mount.jsx';
import { initializeHomeCalendar } from '../components/home-calendar.jsx';
import { updateEventsSlideshow } from '../components/events-slideshow.jsx';
import { loadMyForms, rememberMyForm } from '../components/my-forms.jsx';
import { updateTodayEvents } from '../components/today-events.jsx';
import { updateClubGrid } from '../components/club-grid.jsx';
import { updateClubFilters } from '../components/club-filters.jsx';
import { updateFeaturedClubs } from '../components/featured-clubs.jsx';
import { updateHomepageClubStats } from '../components/homepage-club-stats.jsx';
import { loadHomepageSettings } from '../components/homepage-copy.jsx';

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
const faculty = document.getElementById('applicationMajor');
if (faculty && window.MiuStudentFields?.faculties) {
  mountInHost(faculty, <>
    <option value="">Choose your faculty</option>
    {window.MiuStudentFields.faculties.map(({ name }) => <option key={name} value={name} title={name}>
      {name.replace(/^Faculty of /, '').replace(/ and /g, ' & ')}
    </option>)}
  </>);
}
window.applicationEditor = { open: openApplicationForm, startEdit: startEditingMyForm };
window.saveStudentProfile = saveStudentProfile;
window.mountApplicationFields = (host, fields) => mountInHost(host, <ApplicationFields fields={fields} />);
window.mountApplicationSlots = (host, slots, currentId, currentLabel) => mountInHost(host,
  <ApplicationSlots slots={slots} currentId={currentId} currentLabel={currentLabel} />
);
window.mountApplicationSlotPicker = (host, slots, currentId, currentLabel, select, clubId) => mountInHost(host,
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
  Object.assign(window, { openClubPortal, setPresidentDashboardSection });
  initializeClubPortal();
  initializeApprovalCheckpoints();
  initializeHomeNavigation();
  startHomePage();
}
