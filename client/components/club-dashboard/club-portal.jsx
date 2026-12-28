import { scrollToPageStart } from '../../lib/page-scroll.mjs';
import { mountInHost } from '../../lib/mount.jsx';
import { RegistrationCards } from '../content/registration-sheet-list.jsx';
import { MIU_LOGO } from '../../lib/brand.js';
import { isItCommittee } from '../../../services/clubs/committee-match.js';
import { clubCan, isClubOwner, ownCommitteeOnly } from '../../lib/club-access.js';
import { holdCheckpointSpace } from './approval-checkpoints.jsx';
import { cairoToday } from '../../lib/helpers.js';
import { keepFresh } from '../../lib/keep-fresh.js';

// The next event first. Events that are over wait in one closed line, so the list stays short.
function ClubRegistrationList({ events }) {
  const cards = list => (
    <RegistrationCards
      events={list}
      emptyText="No club events are available yet."
      cardClass="club-registration-event"
      headingTag="h4"
      emptyClass="club-registration-empty"
    />
  );
  const today = cairoToday();
  const isOver = event => Boolean(event.date) && event.date < today;
  const inOrder = [...events].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const coming = inOrder.filter(event => !isOver(event)),
    over = inOrder.filter(isOver).reverse();
  return (
    <>
      {coming.length || !over.length ? cards(coming) : null}
      {over.length ? (
        <details className="club-past-registrations">
          <summary>Past events · {over.length}</summary>
          {cards(over)}
        </details>
      ) : null}
    </>
  );
}

function ClubPortalError({ message, retry }) {
  return (
    <>
      <p>{message}</p>
      <button type="button" className="secondary-btn" onClick={retry}>
        Try again
      </button>
    </>
  );
}

function renderClubPortalError(message) {
  mountInHost(views.authLoading, <ClubPortalError message={message} retry={() => openClubPortal()} />);
}

// "Open" beside its dot, also after the president changes it.
export function showClubStatus(status) {
  const dot = document.getElementById('clubDashboardStatus');
  if (!dot) return;
  dot.dataset.status = status || 'open';
  dot.textContent = { 'opening-soon': 'Opening soon', full: 'Full', closed: 'Closed' }[status] || 'Open';
}

// What this person sees on the dashboard: their name plate, tiles, tools and menu lines. Drawn when it opens, and again
// in place when the president changes a head's permissions.
function showClubAccess(club) {
  const canManageSpeakers = ['president', 'vice_president', 'head'].includes(club.role);
  if (canManageSpeakers && !window.speakerDashboardScriptLoaded) {
    window.speakerDashboardScriptLoaded = true;
    const speakerScript = document.createElement('script');
    speakerScript.src = '/assets/js/speaker-request.js?v=20261226names1';
    speakerScript.defer = true;
    speakerScript.onerror = () => {
      window.speakerDashboardScriptLoaded = false;
    };
    document.body.append(speakerScript);
  }
  clubDashboardName.textContent = club.name;
  clubDashboardLogo.src = club.image;
  clubDashboardLogo.alt = `${club.name} logo`;
  showClubStatus(club.status);
  const members = Number(club.members) || 0,
    membersLine = document.getElementById('clubDashboardMembers');
  if (membersLine) membersLine.textContent = `${members} ${members === 1 ? 'member' : 'members'}`;
  // One dashboard for everyone in the club; a committee head sees only their own committee and tools.
  const dashboardTitle =
    { president: 'President Dashboard', vice_president: 'Vice President Dashboard' }[club.role] || `${club.committee} Committee`;
  document.getElementById('clubDashboardRoleLabel').textContent = dashboardTitle.toUpperCase();
  document.getElementById('applicantCommitteeFilter')?.closest('label').classList.toggle('hidden', ownCommitteeOnly(club, 'recruitment'));
  document.querySelectorAll('[data-speaker-manager-only]').forEach(element => element.classList.toggle('hidden', !canManageSpeakers));
  // The vice president runs the club like the president: same tiles, tools and sections.
  const isPresident = ['president', 'vice_president'].includes(club.role);
  const canManageQuestions = ['president', 'vice_president', 'head'].includes(club.role);
  // Sidebar header: the club's logo, name and dashboard type.
  const sidebarLogo = document.getElementById('presidentSidebarLogo');
  if (sidebarLogo) {
    sidebarLogo.src = club.image || MIU_LOGO;
    sidebarLogo.alt = `${club.name} logo`;
  }
  const sidebarName = document.getElementById('presidentSidebarName');
  if (sidebarName) sidebarName.textContent = club.name;
  const sidebarRole = document.getElementById('presidentSidebarRole');
  if (sidebarRole) sidebarRole.textContent = dashboardTitle;
  document.getElementById('presidentClubStatusPanel')?.classList.toggle('hidden', !clubCan(club, 'recruitment'));
  const presidentStatusSelect = document.getElementById('presidentClubStatusSelect');
  if (presidentStatusSelect)
    presidentStatusSelect.value = ['open', 'opening-soon', 'full', 'closed'].includes(club.status) ? club.status : 'open';
  const presidentStatusFeedback = document.getElementById('presidentClubStatusFeedback');
  if (presidentStatusFeedback) presidentStatusFeedback.textContent = '';
  // Entry permits have their own dialog, so that permission alone does not open the studio.
  const managesContent = isPresident || club.canManageContent === true || Boolean(club.contentTypes?.some(type => type !== 'entry_permit'));
  const contentStudioButton = document.getElementById('openContentStudioBtn');
  if (contentStudioButton) {
    const hasAssignedContent = managesContent || club.hasAssignedContent === true;
    contentStudioButton.classList.toggle('hidden', !hasAssignedContent);
    contentStudioButton.textContent = managesContent ? 'Open Content Studio' : 'Assigned content task';
  }
  // Content Studio is the president's; a committee head only gets it when the president assigns them a task.
  document
    .querySelectorAll('[data-assigned-content-only]')
    .forEach(item => item.classList.toggle('hidden', !(managesContent || club.hasAssignedContent === true)));
  const isItCommitteeHead = club.role === 'head' && isItCommittee(club.committee);
  const canManageAttendanceTools = clubCan(club, 'attendance') || isItCommitteeHead;
  const canViewAttendanceHistory = isPresident || club.role === 'head';
  presidentHeadManager.classList.toggle('hidden', !isPresident);
  // Only the president appoints vice presidents.
  for (const part of document.querySelectorAll('#vicePresidentManager, [data-team-tab-btn="vps"]'))
    part.classList.toggle('hidden', club.role !== 'president');
  presidentFormManager.classList.toggle('hidden', !canManageQuestions);
  const canViewClubOperations = canManageQuestions;
  presidentSidebar.classList.toggle('hidden', !canViewClubOperations);
  presidentDashboardLayout.classList.toggle('is-president', canViewClubOperations);
  (document.getElementById('presidentDashboardLayout') || presidentSidebar)
    .querySelectorAll('[data-president-only]')
    .forEach(item => item.classList.toggle('hidden', !isPresident));
  // Club-wide views for the president and vice president only (event registrations), not committee heads.
  document
    .querySelectorAll('[data-club-owner-only]')
    .forEach(item => item.classList.toggle('hidden', !['president', 'vice_president'].includes(club.role)));
  // The vice president and Head of Media create events and posts and follow their reports like the president.
  if (club.canManageContent) document.querySelectorAll('[data-content-manager]').forEach(item => item.classList.remove('hidden'));
  // A head also gets the tools of the permissions they were given.
  document.querySelectorAll('[data-permission]').forEach(item => {
    if (item.dataset.permission.split(' ').some(key => (key === 'attendance' ? canManageAttendanceTools : clubCan(club, key))))
      item.classList.remove('hidden');
  });
  holdCheckpointSpace();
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
    // A head who runs attendance records their own at events too; everyone else shows their QR to be scanned.
    attendanceDialog.dataset.selfEvents = String(club.role === 'head' && canManageAttendanceTools);
    attendanceDialog.dataset.clubId = String(club.id);
  }
  document.getElementById('attendanceDelegationPanel')?.classList.toggle('hidden', !canManageAttendanceTools);
  // Entry permits are owned by the club president; a committee head creates them only when given that permission.
  document.getElementById('openEntryPermitDialogBtn')?.classList.toggle('hidden', !clubCan(club, 'entry_permits'));
  document.getElementById('interviewFormHeading').textContent = !ownCommitteeOnly(club, 'recruitment')
    ? 'Interview form'
    : `${club.committee} interview form`;
}

function allowedSections(club) {
  return new Set(
    isClubOwner(club)
      ? [
          'presidentOverviewPanel',
          'presidentClubStatusPanel',
          'presidentHeadManager',
          'presidentFormManager',
          'interviewFormManager',
          'presidentApplicantsPanel',
          'clubRegistrationsPanel',
          'speakerRequestDashboardPanel',
          'speakerInviteDashboardPanel'
        ]
      : [
          'presidentOverviewPanel',
          'presidentFormManager',
          'interviewFormManager',
          'presidentApplicantsPanel',
          'speakerRequestDashboardPanel',
          'speakerInviteDashboardPanel',
          ...(clubCan(club, 'recruitment') ? ['presidentClubStatusPanel'] : []),
          ...(clubCan(club, 'events') ? ['clubRegistrationsPanel'] : [])
        ]
  );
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
      if (session.student) {
        window.location.replace('/?myForms=1');
        return;
      }
      window.location.replace('/pages/applicant-login.html?redirect=%2Fclub-dashboard');
      return;
    }

    if (session.club && ['pr', 'english', 'security', 'sso', 'dean', 'supervisor', 'software_development'].includes(session.club.role)) {
      const routes = {
        software_development: '/admin',
        supervisor: '/dashboards/supervisor-dashboard.html',
        pr: '/dashboards/pr-dashboard.html',
        english: '/dashboards/english-dashboard.html',
        security: '/dashboards/security-dashboard.html',
        sso: '/dashboards/sso-dashboard.html',
        dean: '/dashboards/dean-dashboard.html'
      };
      window.location.assign(routes[session.club.role]);
      return;
    }

    const club = session.club;
    if (!club) throw new Error('Could not load club dashboard.');

    state.clubAccount = club;
    const isPresident = isClubOwner(club);
    showClubAccess(club);
    interviewFormManager.classList.add('hidden');
    toggleInterviewFormBtn.classList.remove('hidden');
    toggleInterviewFormBtn.setAttribute('aria-expanded', 'false');
    toggleInterviewFormBtn.textContent = 'Interview form';
    const navigationEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
    const isReloadNavigation =
      ['reload', 'back_forward'].includes(navigationEntry?.type) || (!navigationEntry && window.performance?.navigation?.type === 1);
    const allowed = allowedSections(club);
    let savedSection = '';
    if (isReloadNavigation) {
      try {
        savedSection =
          localStorage.getItem(`miu-club-dashboard-section:${club.id}:${club.role}`) ||
          (club.role === 'president' ? localStorage.getItem(`miu-club-dashboard-section:${club.id}`) : '') ||
          '';
      } catch {
        /* Start at Overview when storage is unavailable. */
      }
    }
    const requestedSection = location.hash.slice(1);
    const initialSection = allowed.has(requestedSection) ? requestedSection : savedSection;
    setPresidentDashboardSection(allowed.has(initialSection) ? initialSection : 'presidentOverviewPanel');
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
          if (feedback) {
            feedback.textContent = results[0].reason?.message || 'The interview form could not be loaded.';
            feedback.classList.add('is-error');
          }
        }
        if (results[1].status === 'rejected') {
          const feedback = document.getElementById('committeeHeadFeedback');
          if (feedback) {
            feedback.textContent = results[1].reason?.message || 'Committee heads could not be loaded.';
            feedback.classList.add('is-error');
          }
        }
      });
      window.siteStartup?.afterStartup?.(async () => {
        const results = await Promise.allSettled([loadPresidentApplicationForm(), loadClubReviewNotifications(), loadClubMembers()]);
        if (results[0].status === 'rejected') {
          const feedback = document.getElementById('presidentFormFeedback');
          if (feedback) {
            feedback.textContent = results[0].reason?.message || 'The application form could not be loaded.';
            feedback.classList.add('is-error');
          }
        }
      });
    } else {
      if (club.role === 'head') window.siteStartup?.afterStartup?.(() => loadClubMembers());
    }
    await Promise.all(dashboardLoads);
    if (['president', 'vice_president'].includes(club.role)) startApprovalCheckpointLiveUpdates();
    // Dialogs no longer reopen on reload: drop the key older versions saved.
    try {
      sessionStorage.removeItem(`miu-club-dashboard-dialog:${club.id}`);
    } catch {}
  } catch (error) {
    // The role changed while the dashboard was loading: open the right one instead of an error.
    if (state.clubAccount && (await followRoleChange().catch(() => false))) return;
    document.documentElement.classList.remove('auth-route-pending');
    renderClubPortalError(error.message || 'Could not load your club dashboard. Please try again.');
    showView('authLoading');
  }
}

export function setPresidentDashboardSection(sectionId) {
  if (sectionId === 'speakerInviteDashboardPanel') {
    sectionId = 'speakerRequestDashboardPanel';
    const invite = document.getElementById('speakerInviteDashboardPanel');
    if (invite && clubCan(state.clubAccount, 'speakers')) invite.open = true;
  }
  if (sectionId === 'speakerRequestDashboardPanel' && !['president', 'vice_president', 'head'].includes(state.clubAccount?.role))
    sectionId = 'presidentOverviewPanel';
  const sectionIds = [
    'presidentOverviewPanel',
    'presidentClubStatusPanel',
    'presidentHeadManager',
    'presidentFormManager',
    'interviewFormManager',
    'presidentApplicantsPanel',
    'clubRegistrationsPanel',
    'speakerRequestDashboardPanel',
    'reportInlinePanel'
  ];
  if (
    state.clubAccount?.id &&
    ['president', 'vice_president', 'head'].includes(state.clubAccount.role) &&
    sectionIds.includes(sectionId) &&
    sectionId !== 'reportInlinePanel'
  ) {
    try {
      localStorage.setItem(`miu-club-dashboard-section:${state.clubAccount.id}:${state.clubAccount.role}`, sectionId);
      if (state.clubAccount.role === 'president') localStorage.setItem(`miu-club-dashboard-section:${state.clubAccount.id}`, sectionId);
    } catch {
      /* The section still changes for this visit. */
    }
  }
  sectionIds.forEach(id => document.getElementById(id)?.classList.toggle('hidden', id !== sectionId));
  toggleInterviewFormBtn.classList.add('hidden');
  presidentSidebar?.querySelectorAll('[data-dashboard-section]').forEach(item => {
    item.classList.toggle('is-active', item.dataset.dashboardSection === sectionId);
  });
  const unreadSection = { presidentHeadManager: 'committeeHeads', presidentApplicantsPanel: 'applicants' }[sectionId];
  window.dashboardUnread?.activate(unreadSection || '');
  scrollToPageStart();
  if (sectionId === 'clubRegistrationsPanel') loadClubEventRegistrations();
}

// Opened by the user from a card: through its sidebar link, so Back and the highlighted section know about it.
export function openPresidentDashboardSection(sectionId) {
  const link = document.querySelector(`#presidentSidebar [data-dashboard-section="${sectionId}"]`);
  if (link) link.click();
  else setPresidentDashboardSection(sectionId);
}

let clubRegistrationsLoadVersion = 0;
export async function loadClubEventRegistrations() {
  const message = document.getElementById('clubRegistrationsMessage');
  const list = document.getElementById('clubRegistrationsList');
  if (!message || !list) return;
  const version = ++clubRegistrationsLoadVersion;
  const shown = list.childElementCount > 0;
  if (!shown) message.textContent = 'Loading registrations…';
  try {
    const response = await fetch('/api/club/event-registrations', { credentials: 'same-origin', cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Could not load registrations.');
    if (version !== clubRegistrationsLoadVersion) return;
    const events = Array.isArray(data) ? data : [];
    const total = events.reduce((sum, event) => sum + (Array.isArray(event.registrations) ? event.registrations.length : 0), 0);
    message.classList.remove('is-error');
    message.textContent = `${events.length} event${events.length === 1 ? '' : 's'} · ${total} registration${total === 1 ? '' : 's'}.`;
    mountInHost(list, <ClubRegistrationList events={events} />);
  } catch (error) {
    if (version !== clubRegistrationsLoadVersion || shown) return;
    message.textContent = error.message || 'Could not load registrations.';
    message.classList.add('is-error');
    mountInHost(list, null);
  }
}
// Permissions given or taken back change the open dashboard where it stands: tools appear or go, nothing reloads.
async function showNewPermissions(club) {
  state.clubAccount = club;
  const open =
    document.querySelector('#presidentSidebar [data-dashboard-section].is-active')?.dataset.dashboardSection || 'presidentOverviewPanel';
  const top = window.scrollY,
    stays = allowedSections(club).has(open);
  showClubAccess(club);
  setPresidentDashboardSection(stays ? open : 'presidentOverviewPanel');
  if (stays) window.scrollTo(0, top);
  await readCommitteesAgain();
}

// The lists and forms that depend on the club's committees or on what this person may see. Unsaved questions are kept.
async function readCommitteesAgain() {
  state.clubCommittees = [];
  await Promise.allSettled([
    loadClubMembers(true),
    loadApplications(),
    state.interviewFormDirty || loadInterviewForm(),
    state.applicationFormDirty || loadPresidentApplicationForm()
  ]);
}

// A role changed by the president or an administrator applies to the open dashboard, without signing in again.
async function followRoleChange() {
  const response = await fetch('/api/club-auth/session', { cache: 'no-store' });
  if (!response.ok) return false;
  const session = await response.json();
  const current = state.clubAccount;
  if (!session.authenticated && !session.student) return false;
  if (session.authenticated && ['id', 'role', 'committee'].every(key => String(session.club?.[key]) === String(current[key]))) {
    if (String(session.club.permissions) !== String(current.permissions)) await showNewPermissions(session.club);
    return false;
  }
  window.location.reload();
  return true;
}

export function initializeClubPortal() {
  window.addEventListener('miu:committees-changed', () => void readCommitteesAgain());
  keepFresh('clubRegistrationsList', loadClubEventRegistrations);

  // Overview quick actions that open a dashboard section.
  document.querySelectorAll('[data-quick-section]').forEach(button =>
    button.addEventListener('click', () => {
      if (['president', 'vice_president', 'head'].includes(state.clubAccount?.role))
        openPresidentDashboardSection(button.dataset.quickSection);
    })
  );

  document.getElementById('presidentOverviewApplicantsBtn')?.addEventListener('click', () => {
    if (['president', 'vice_president', 'head'].includes(state.clubAccount?.role))
      openPresidentDashboardSection('presidentApplicantsPanel');
    else document.getElementById('applicationsList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document
    .getElementById('presidentSidebar')
    ?.querySelectorAll('[data-dashboard-section]')
    .forEach(link => {
      link.addEventListener('click', event => {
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
      if (!document.querySelector('dialog[open]:not([data-startup-prompt])') && (await followRoleChange())) return;
      await loadApplications();
    } catch {
      /* Quiet background sync. */
    } finally {
      appsSyncBusy = false;
    }
  };
  window.setInterval(syncClubApplications, 15000);
  window.addEventListener('focus', syncClubApplications);
  window.addEventListener('online', syncClubApplications);
  window.addEventListener('dashboard:refresh', syncClubApplications);
  document.addEventListener('visibilitychange', syncClubApplications);
}
