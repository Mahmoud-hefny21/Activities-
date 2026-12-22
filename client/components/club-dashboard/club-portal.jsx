import { scrollToPageStart } from '../../lib/page-scroll.mjs';
import { mountInHost } from '../../mount.jsx';
import { RegistrationCards } from '../content/registration-sheet-list.jsx';

function ClubRegistrationList({ events }) {
  return <RegistrationCards events={events} emptyText="No club events are available yet." cardClass="club-registration-event" headingTag="h4" emptyClass="club-registration-empty" />;
}

function ClubPortalError({ message, retry }) {
  return <><p>{message}</p><button type="button" className="secondary-btn" onClick={retry}>Try again</button></>;
}

function renderClubPortalError(message) {
  mountInHost(views.authLoading, <ClubPortalError message={message} retry={() => openClubPortal()} />);
}

export async function openClubPortal(initialSession = null) {
  try {
    let session = initialSession;
    if (!session) {
      const sessionResponse = await fetch('/api/club-auth/session');
      if (!sessionResponse.ok) throw new Error('Club access is temporarily unavailable. Please try again.');
      session = await sessionResponse.json();
    }
    if (!session.authenticated) {
      document.documentElement.classList.remove('auth-route-pending');
      state.clubAccount = null;
      state.applications = [];
      // Their last staff role was removed: they are still signed in, as a student.
      if (session.student) { window.location.replace('/?myForms=1'); return; }
      window.location.replace('/pages/applicant-login.html?redirect=%2Fclub-dashboard');
      return;
    }

    if (session.club && ['pr', 'english', 'security', 'sso', 'dean', 'supervisor', 'software_development'].includes(session.club.role)) {
      const routes = { software_development: '/admin', supervisor: '/dashboards/supervisor-dashboard.html', pr: '/dashboards/pr-dashboard.html', english: '/dashboards/english-dashboard.html', security: '/dashboards/security-dashboard.html', sso: '/dashboards/sso-dashboard.html', dean: '/dashboards/dean-dashboard.html' };
      window.location.assign(routes[session.club.role]);
      return;
    }

    const club = session.club;
    if (!club) throw new Error('Could not load club dashboard.');

    state.clubAccount = club;
    const canManageSpeakers = ['president', 'vice_president', 'head'].includes(club.role);
    if (canManageSpeakers && !window.speakerDashboardScriptLoaded) {
      window.speakerDashboardScriptLoaded = true;
      const speakerScript = document.createElement('script');
      speakerScript.src = '/assets/js/speaker-request.js?v=20261207confirm1';
      speakerScript.defer = true;
      speakerScript.onerror = () => { window.speakerDashboardScriptLoaded = false; };
      document.body.append(speakerScript);
    }
    clubDashboardName.textContent = club.name;
    clubDashboardLogo.src = club.image;
    clubDashboardLogo.alt = `${club.name} logo`;
    document.getElementById('clubDashboardRoleLabel').textContent = club.role === 'president'
      ? 'PRESIDENT DASHBOARD - ALL COMMITTEES'
      : `${club.committee} COMMITTEE · ${club.name}`;
    // Committee heads get the interview dashboard: one template for every committee, filled from its applications.
    const isCommitteeHead = club.role === 'head';
    document.getElementById('headDashboardView')?.classList.toggle('is-head-interview', isCommitteeHead);
    document.querySelectorAll('.head-hero-title, .head-hero-subtitle').forEach(element => { element.hidden = !isCommitteeHead; });
    const headOverview = document.getElementById('headInterviewOverview');
    // The club's owners (president and vice presidents) keep their stat tiles and get the same Recruitment Overview
    // and Next Interviews cards right after them, for the whole club.
    const isClubOwner = ['president', 'vice_president'].includes(club.role);
    const presidentStats = document.querySelector('#presidentOverviewPanel .stats-row');
    if (headOverview && isClubOwner && presidentStats) presidentStats.after(headOverview);
    if (headOverview) headOverview.hidden = !(isCommitteeHead || isClubOwner);
    const headViewAll = document.getElementById('headApplicantsViewAll');
    if (headViewAll) headViewAll.hidden = !isCommitteeHead;
    document.querySelectorAll('[data-speaker-manager-only]').forEach(element => element.classList.toggle('hidden', !canManageSpeakers));
    // The vice president runs the club like the president: same tiles, tools and sections.
    const isPresident = ['president', 'vice_president'].includes(club.role);
    const canManageQuestions = ['president', 'vice_president', 'head'].includes(club.role);
    if (club.role === 'vice_president') document.getElementById('clubDashboardRoleLabel').textContent = 'VICE PRESIDENT DASHBOARD';
    // Use the same resolved image for the foreground logo and both responsive covers.
    const dashboardHeader = clubDashboardLogo.closest('.committee-top');
    if (dashboardHeader) {
      if (club.image) dashboardHeader.style.setProperty('--club-flag', 'url(' + JSON.stringify(clubDashboardLogo.src) + ')');
      else dashboardHeader.style.removeProperty('--club-flag');
    }
    // Sidebar header: the club's logo, name and dashboard type.
    const sidebarLogo = document.getElementById('presidentSidebarLogo');
    if (sidebarLogo) { sidebarLogo.src = club.image || 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp'; sidebarLogo.alt = `${club.name} logo`; }
    const sidebarName = document.getElementById('presidentSidebarName');
    if (sidebarName) sidebarName.textContent = club.name;
    const sidebarRole = document.getElementById('presidentSidebarRole');
    if (sidebarRole) sidebarRole.textContent = { president: 'President Dashboard', vice_president: 'Vice President Dashboard' }[club.role] || 'Head Dashboard';
    document.getElementById('presidentClubStatusPanel')?.classList.toggle('hidden', !isPresident);
    const presidentStatusSelect = document.getElementById('presidentClubStatusSelect');
    if (presidentStatusSelect) presidentStatusSelect.value = ['open', 'opening-soon', 'full', 'closed'].includes(club.status) ? club.status : 'open';
    const presidentStatusFeedback = document.getElementById('presidentClubStatusFeedback');
    if (presidentStatusFeedback) presidentStatusFeedback.textContent = '';
    const contentStudioButton = document.getElementById('openContentStudioBtn');
    if (contentStudioButton) {
      const hasAssignedContent = isPresident || club.canManageContent === true || club.hasAssignedContent === true;
      contentStudioButton.classList.toggle('hidden', !hasAssignedContent);
      contentStudioButton.textContent = isPresident || club.canManageContent ? 'Open Content Studio' : 'Assigned content task';
    }
    // Content Studio is the president's; a committee head only gets it when the president assigns them a task.
    document.querySelectorAll('[data-assigned-content-only]').forEach(item => item.classList.toggle('hidden', !(isPresident || club.canManageContent === true || club.hasAssignedContent === true)));
    const attendanceCommittee = String(club.committee || '').trim().toLowerCase();
    const isItCommitteeHead = club.role === 'head'
      && (/(^|[^a-z])it([^a-z]|$)/.test(attendanceCommittee) || attendanceCommittee.includes('information technology'));
    const canManageAttendanceTools = isPresident || isItCommitteeHead;
    const canViewAttendanceHistory = isPresident || club.role === 'head';
    presidentHeadManager.classList.toggle('hidden', !isPresident);
    // Only the president appoints vice presidents.
    document.getElementById('vicePresidentManager')?.classList.toggle('hidden', club.role !== 'president');
    presidentFormManager.classList.toggle('hidden', !canManageQuestions);
    const canViewClubOperations = canManageQuestions;
    presidentSidebar.classList.toggle('hidden', !canViewClubOperations);
    presidentDashboardLayout.classList.toggle('is-president', canViewClubOperations);
    (document.getElementById('presidentDashboardLayout') || presidentSidebar).querySelectorAll('[data-president-only]').forEach((item) => item.classList.toggle('hidden', !isPresident));
    // Club-wide views for the president and vice president only (event registrations), not committee heads.
    document.querySelectorAll('[data-club-owner-only]').forEach((item) => item.classList.toggle('hidden', !['president', 'vice_president'].includes(club.role)));
    // The vice president and Head of Media create events and posts and follow their reports like the president.
    if (club.canManageContent) document.querySelectorAll('[data-content-manager]').forEach(item => item.classList.remove('hidden'));
    document.getElementById('approvalCheckpointPanel')?.classList.add('hidden');
    document.getElementById('openMemberManagerBtn')?.classList.toggle('hidden', !['president', 'vice_president', 'head'].includes(club.role));
    const attendanceButton = document.getElementById('openAttendanceManagerBtn');
    attendanceButton?.classList.toggle('hidden', !canViewAttendanceHistory);
    attendanceButton?.setAttribute('aria-label', canManageAttendanceTools ? 'Event attendance and history' : 'Attendance history');
    if (attendanceButton?.firstChild?.nodeType === Node.TEXT_NODE) {
      attendanceButton.firstChild.textContent = canManageAttendanceTools ? 'Event attendance ' : 'Attendance history ';
    }
    const attendanceDialog = document.getElementById('attendanceQrDialog');
    if (attendanceDialog) {
      attendanceDialog.dataset.historyOnly = String(!canManageAttendanceTools);
      attendanceDialog.dataset.selfCheckin = String(canViewAttendanceHistory);
      attendanceDialog.dataset.clubId = String(club.id);
      const attendanceDescription = document.getElementById('attendanceDialogDescription');
      if (attendanceDescription) attendanceDescription.textContent = canManageAttendanceTools
        ? 'QR codes refresh every 15 seconds. You can also record your own attendance.'
        : 'Record your own attendance and browse your club’s attendance history.';
    }
    document.getElementById('attendanceDelegationPanel')?.classList.toggle('hidden', !canManageAttendanceTools);
    // Entry permits are owned by the club president; committee heads cannot create them.
    document.getElementById('openEntryPermitDialogBtn')?.classList.toggle('hidden', !isPresident);
    interviewFormManager.classList.add('hidden');
    toggleInterviewFormBtn.classList.remove('hidden');
    toggleInterviewFormBtn.setAttribute('aria-expanded', 'false');
    toggleInterviewFormBtn.textContent = 'Manage interview questions';
    const navigationEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
    const isReloadNavigation = navigationEntry?.type === 'reload' || (!navigationEntry && window.performance?.navigation?.type === 1);
    const allowedSections = new Set(
      isPresident
        ? ['presidentOverviewPanel', 'presidentClubStatusPanel', 'presidentHeadManager', 'presidentFormManager', 'interviewFormManager', 'presidentApplicantsPanel', 'clubRegistrationsPanel', 'speakerRequestDashboardPanel', 'speakerInviteDashboardPanel']
        : ['presidentOverviewPanel', 'presidentFormManager', 'interviewFormManager', 'presidentApplicantsPanel', 'speakerRequestDashboardPanel', 'speakerInviteDashboardPanel']
    );
    let savedSection = '';
    if (isReloadNavigation) {
      try {
        savedSection = localStorage.getItem(`miu-club-dashboard-section:${club.id}:${club.role}`)
          || (club.role === 'president' ? localStorage.getItem(`miu-club-dashboard-section:${club.id}`) : '')
          || '';
      } catch { /* Start at Overview when storage is unavailable. */ }
    }
    const requestedSection = location.hash.slice(1);
    const initialSection = allowedSections.has(requestedSection) ? requestedSection : savedSection;
    setPresidentDashboardSection(allowedSections.has(initialSection) ? initialSection : 'presidentOverviewPanel');
    document.getElementById('interviewFormHeading').textContent = club.role !== 'head'
      ? 'Club interview questions'
      : `${club.committee} interview questions`;
    document.getElementById('interviewFormDescription').textContent = club.role !== 'head'
      ? 'Questions used when reviewing club applicants.'
      : 'Questions used when reviewing your committee’s applicants.';
    showView('head');
    document.documentElement.classList.remove('auth-route-pending');
    const dashboardLoads = ['president', 'vice_president'].includes(club.role)
      ? [loadApplications()]
      : [loadApplications(), loadInterviewForm(), loadPresidentApplicationForm()];
    if (isPresident) {
      if (club.role === 'president') window.siteStartup?.afterStartup?.(() => loadVicePresidents());
      // Paint the overview first; prepare its nested management sections in
      // ordered background stages so they are ready before the user opens them.
      window.siteStartup?.afterStartup?.(async () => {
        const results = await Promise.allSettled([loadInterviewForm(), loadCommitteeHeads()]);
        if (results[0].status === 'rejected') {
          const feedback = document.getElementById('interviewFormFeedback');
          if (feedback) { feedback.textContent = results[0].reason?.message || 'Interview questions could not be loaded.'; feedback.classList.add('is-error'); }
        }
        if (results[1].status === 'rejected') {
          const feedback = document.getElementById('committeeHeadFeedback');
          if (feedback) { feedback.textContent = results[1].reason?.message || 'Committee heads could not be loaded.'; feedback.classList.add('is-error'); }
        }
      });
      window.siteStartup?.afterStartup?.(async () => {
        const results = await Promise.allSettled([
          loadPresidentApplicationForm(),
          loadClubReviewNotifications(false),
          loadClubMembers()
        ]);
        if (results[0].status === 'rejected') {
          const feedback = document.getElementById('presidentFormFeedback');
          if (feedback) { feedback.textContent = results[0].reason?.message || 'The application form could not be loaded.'; feedback.classList.add('is-error'); }
        }
      });
    } else {
      if (club.role === 'head') window.siteStartup?.afterStartup?.(() => loadClubMembers());
    }
    await Promise.all(dashboardLoads);
    if (['president', 'vice_president'].includes(club.role)) startApprovalCheckpointLiveUpdates();
    // Dialogs no longer reopen on reload: drop the key older versions saved.
    try { sessionStorage.removeItem(`miu-club-dashboard-dialog:${club.id}`); } catch {}
  } catch (error) {
    // The role changed while the dashboard was loading: open the right one instead of an error.
    if (state.clubAccount && await followRoleChange().catch(() => false)) return;
    document.documentElement.classList.remove('auth-route-pending');
    renderClubPortalError(error.message || 'Could not load your club dashboard. Please try again.');
    showView('authLoading');
  }
}

export function setPresidentDashboardSection(sectionId) {
  if (sectionId === 'speakerInviteDashboardPanel') {
    sectionId = 'speakerRequestDashboardPanel';
    const invite = document.getElementById('speakerInviteDashboardPanel');
    if (invite && ['president', 'vice_president'].includes(state.clubAccount?.role)) invite.open = true;
  }
  if (sectionId === 'speakerRequestDashboardPanel' && !['president', 'vice_president', 'head'].includes(state.clubAccount?.role)) sectionId = 'presidentOverviewPanel';
  const sectionIds = ['presidentOverviewPanel', 'presidentClubStatusPanel', 'presidentHeadManager', 'presidentFormManager', 'interviewFormManager', 'presidentApplicantsPanel', 'clubRegistrationsPanel', 'speakerRequestDashboardPanel', 'reportInlinePanel'];
  if (state.clubAccount?.id && ['president', 'vice_president', 'head'].includes(state.clubAccount.role) && sectionIds.includes(sectionId) && sectionId !== 'reportInlinePanel') {
    try {
      localStorage.setItem(`miu-club-dashboard-section:${state.clubAccount.id}:${state.clubAccount.role}`, sectionId);
      if (state.clubAccount.role === 'president') localStorage.setItem(`miu-club-dashboard-section:${state.clubAccount.id}`, sectionId);
    } catch { /* The section still changes for this visit. */ }
  }
  sectionIds.forEach((id) => document.getElementById(id)?.classList.toggle('hidden', id !== sectionId));
  toggleInterviewFormBtn.classList.add('hidden');
  presidentSidebar?.querySelectorAll('[data-dashboard-section]').forEach((item) => {
    item.classList.toggle('is-active', item.dataset.dashboardSection === sectionId);
  });
  const unreadSection = ({ presidentHeadManager: 'committeeHeads', presidentApplicantsPanel: 'applicants' })[sectionId];
  window.dashboardUnread?.activate(unreadSection || '');
  scrollToPageStart();
  if (sectionId === 'clubRegistrationsPanel') loadClubEventRegistrations();
}

let clubRegistrationsLoadVersion = 0;
export async function loadClubEventRegistrations() {
  const message = document.getElementById('clubRegistrationsMessage');
  const list = document.getElementById('clubRegistrationsList');
  if (!message || !list) return;
  const version = ++clubRegistrationsLoadVersion;
  message.textContent = 'Loading registrations…';
  message.classList.remove('is-error');
  try {
    const response = await fetch('/api/club/event-registrations', { credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Could not load registrations.');
    if (version !== clubRegistrationsLoadVersion) return;
    const events = Array.isArray(data) ? data : [];
    const total = events.reduce((sum, event) => sum + (Array.isArray(event.registrations) ? event.registrations.length : 0), 0);
    message.textContent = `${events.length} event${events.length === 1 ? '' : 's'} · ${total} registration${total === 1 ? '' : 's'}.`;
    mountInHost(list, <ClubRegistrationList events={events} />);
  } catch (error) {
    if (version !== clubRegistrationsLoadVersion) return;
    message.textContent = error.message || 'Could not load registrations.';
    message.classList.add('is-error');
    mountInHost(list, null);
  }
}
// A role changed by the president or an administrator applies to the open dashboard, without signing in again.
async function followRoleChange() {
  const response = await fetch('/api/club-auth/session', { cache: 'no-store' });
  if (!response.ok) return false;
  const session = await response.json();
  const current = state.clubAccount;
  if (!session.authenticated && !session.student) return false;
  if (session.authenticated && ['id', 'role', 'committee'].every(key => session.club?.[key] === current[key])) return false;
  window.location.reload();
  return true;
}

export function initializeClubPortal() {
  document.getElementById('refreshClubRegistrationsBtn')?.addEventListener('click', loadClubEventRegistrations);

  // Overview quick actions that open a dashboard section.
  document.querySelectorAll('[data-quick-section]').forEach((button) => button.addEventListener('click', () => {
    if (['president', 'vice_president', 'head'].includes(state.clubAccount?.role)) setPresidentDashboardSection(button.dataset.quickSection);
  }));

  document.getElementById('presidentOverviewApplicantsBtn')?.addEventListener('click', () => {
    if (['president', 'vice_president', 'head'].includes(state.clubAccount?.role)) setPresidentDashboardSection('presidentApplicantsPanel');
    else document.getElementById('applicationsList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('presidentSidebar')?.querySelectorAll('[data-dashboard-section]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      setPresidentDashboardSection(link.dataset.dashboardSection);
    });
  });

  // Live sync applications & bookings while the club dashboard is visible (never interrupts an open interview review).
  let appsSyncBusy = false;
  const syncClubApplications = async () => {
    if (appsSyncBusy || document.visibilityState !== 'visible' || !state.clubAccount) return;
    if (!document.getElementById('headDashboardView')?.classList.contains('active')) return;
    const reviewModal = document.getElementById('reviewModal');
    if (reviewModal && !reviewModal.classList.contains('hidden')) return;
    appsSyncBusy = true;
    try {
      if (!document.querySelector('dialog[open]:not([data-startup-prompt])') && await followRoleChange()) return;
      await loadApplications();
    } catch { /* Quiet background sync. */ }
    finally { appsSyncBusy = false; }
  };
  window.setInterval(syncClubApplications, 15000);
  window.addEventListener('focus', syncClubApplications);
  window.addEventListener('online', syncClubApplications);
  window.addEventListener('dashboard:refresh', syncClubApplications);
  document.addEventListener('visibilitychange', syncClubApplications);
}
