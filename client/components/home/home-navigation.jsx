import { scrollToPageStart } from '../../lib/page-scroll.mjs';
import { mountInHost } from '../../lib/mount.jsx';
import { clubCan } from '../../lib/club-access.js';
import { HomeLoadError } from './home-load-error.jsx';
import { showClubStatus } from '../club-dashboard/club-portal.jsx';

export async function deleteApplication(appId) {
  const response = await fetch(`/api/applications/${appId}`, { method: 'DELETE' });
  if (!response.ok) {
    window.alert('Could not delete this application.');
    return;
  }

  await loadApplications();
}

function mountCommitteeOptions(prompt, committees = []) {
  mountInHost(
    applicationCommitteeInput,
    <>
      <option value="">{prompt}</option>
      {committees.map((committee, index) => (
        <option key={index} value={String(committee.committee)} disabled={committee.selectable !== true}>
          {String(committee.label || committee.committee)}
        </option>
      ))}
    </>
  );
}

export async function loadApplicationCommittees(clubId) {
  mountCommitteeOptions('Loading committees…');
  applicationCommitteeInput.disabled = true;
  applicationForm.querySelector('[type="submit"]').disabled = true;
  try {
    const response = await fetch(`/api/clubs/${clubId}/application-committees`, { cache: 'no-store' });
    const committees = await response.json();
    if (!response.ok) throw new Error(committees.message || 'Could not load this club’s committees.');
    mountCommitteeOptions('Choose a committee', committees);
    const hasOpenCommittees = committees.some(committee => committee.selectable === true);
    applicationCommitteeInput.disabled = committees.length === 0;
    applicationForm.querySelector('[type="submit"]').disabled = !hasOpenCommittees;
    if (!committees.length) {
      applicationFeedback.textContent = 'Applications are not open yet.';
      applicationFeedback.classList.add('is-error');
    } else if (!hasOpenCommittees) {
      applicationFeedback.textContent = 'All committees are currently full or closed.';
      applicationFeedback.classList.add('is-error');
    }
  } catch (error) {
    mountCommitteeOptions('Committees could not be loaded');
    applicationFeedback.textContent = error.message;
    applicationFeedback.classList.add('is-error');
  }
}

export function setStudentDashboardSection(sectionName, { updateUrl = true } = {}) {
  // The dashboard opens on My Profile; the old Overview panel is no longer shown (old links land on the profile).
  const section = ['profile', 'clubs', 'applications', 'attendance', 'my-attendance'].includes(sectionName) ? sectionName : 'profile';
  document.querySelectorAll('[data-student-panel]').forEach(panel => {
    panel.hidden = panel.dataset.studentPanel !== section;
  });
  document.querySelectorAll('.student-dashboard-nav [data-student-section]').forEach(button => {
    const active = button.dataset.studentSection === section;
    button.classList.toggle('is-active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  scrollToPageStart();
  void window.loadMemberAttendanceAssignments?.();
  if (section === 'profile') void window.loadStudentProfileView?.();
  if (section === 'my-attendance' || section === 'profile') void window.loadMyAttendance();
  void window.loadStudentClubs(section === 'clubs');
  if (updateUrl) {
    const url = new URL(window.location.href);
    url.searchParams.set('myForms', '1');
    if (section === 'profile') url.searchParams.delete('section');
    else url.searchParams.set('section', section === 'applications' ? 'forms' : section);
    url.hash = '';
    window.history.replaceState(window.history.state, '', url);
  }
  persistCurrentViewState();
}
const lastAppViewStorageKey = 'miu-last-app-view';

export function persistCurrentViewState() {
  const viewName = Object.keys(views).find(key => views[key]?.classList.contains('active'));
  if (!viewName || viewName === 'authLoading') return;
  const activeStudentSection =
    document.querySelector('.student-dashboard-nav [data-student-section].is-active')?.dataset.studentSection || 'profile';
  const snapshot = {
    viewName,
    clubId: Number(state.selectedClub?.id) || null,
    editingFormId: Number(state.editingMyForm?.id) || null,
    studentSection: activeStudentSection
  };
  try {
    sessionStorage.setItem(lastAppViewStorageKey, JSON.stringify(snapshot));
  } catch {}
}

function readLastAppView() {
  try {
    const snapshot = JSON.parse(sessionStorage.getItem(lastAppViewStorageKey) || 'null');
    return snapshot && typeof snapshot === 'object' ? snapshot : null;
  } catch {
    return null;
  }
}

const appViewBackStack = [];
let returningToAppView = false;
function returnToPreviousAppView() {
  const previous = appViewBackStack.pop();
  if (!previous) {
    window.miuGoBack?.('/');
    return;
  }
  returningToAppView = true;
  showView(previous);
  returningToAppView = false;
}
// A club opened from the list (the address stays the same): Back closes it and the list is where it was left.
// A club opened by its own link goes back to the page it was opened from.
let listScroll = 0;
const clubOverList = () =>
  Boolean(views.club?.classList.contains('active')) &&
  appViewBackStack.at(-1) === 'home' &&
  !new URLSearchParams(window.location.search).has('club');
// The application form opened from a club or the list, not by its own link.
const formOverPage = () => Boolean(views.application?.classList.contains('active') && window.history.state?.miuStep !== undefined);
function closeApplicationForm() {
  state.editingMyForm = null;
  const returnView =
    views[state.applicationReturnView] && state.applicationReturnView !== 'application' ? state.applicationReturnView : 'home';
  returningToAppView = appViewBackStack.at(-1) === returnView;
  if (returningToAppView) appViewBackStack.pop();
  showView(returnView);
  returningToAppView = false;
}
if (typeof window !== 'undefined') {
  window.miuViewCanGoBack = () => clubOverList() || formOverPage();
  window.miuViewGoBack = () => {
    if (formOverPage()) {
      closeApplicationForm();
      return true;
    }
    if (!clubOverList()) return false;
    returnToPreviousAppView();
    window.requestAnimationFrame(() => window.scrollTo({ top: listScroll, left: 0, behavior: 'instant' }));
    return true;
  };
}
let started = false;
export function showView(viewName) {
  const current = Object.entries(views).find(([, view]) => view.classList.contains('active'))?.[0];
  if (!returningToAppView && current && current !== viewName && current !== 'authLoading') appViewBackStack.push(current);
  if (current === 'home') listScroll = window.scrollY;
  // A step the visitor takes in the page, not what the address or a refresh opens (init).
  if (started && !returningToAppView && current !== viewName && ['club', 'application'].includes(viewName)) {
    if (viewName === 'club') window.miuKeepPage?.();
    window.miuAddStep?.();
  }
  Object.entries(views).forEach(([key, view]) => {
    view.classList.toggle('active', key === viewName);
  });
  window.resetPageScroll();
  if (viewName !== 'authLoading') {
    document.documentElement.classList.remove('auth-route-pending');
    persistCurrentViewState();
  }
}

async function restoreLastAppView() {
  const savedView = readLastAppView();
  if (!savedView || !views[savedView.viewName]) return false;

  if (savedView.viewName === 'club' && state.clubs.some(club => Number(club.id) === Number(savedView.clubId))) {
    openClubDetail(Number(savedView.clubId));
    return true;
  }
  if (savedView.viewName === 'application' && state.clubs.some(club => Number(club.id) === Number(savedView.clubId))) {
    if (savedView.editingFormId) {
      await loadMyForms();
      const savedForm = state.myForms.find(item => Number(item.id) === Number(savedView.editingFormId));
      if (savedForm) {
        await startEditingMyForm(savedForm);
        return true;
      }
    }
    await openApplicationForm(Number(savedView.clubId), true);
    return true;
  }
  if (savedView.viewName === 'myForms') {
    const studentSession = await fetch('/api/student-auth/session', { cache: 'no-store' }).catch(() => null);
    if (!studentSession?.ok) {
      try {
        sessionStorage.removeItem(lastAppViewStorageKey);
      } catch {}
      return false;
    }
    await loadMyForms();
    showView('myForms');
    if (savedView.studentSection) setStudentDashboardSection(savedView.studentSection, { updateUrl: false });
    return true;
  }
  if (savedView.viewName === 'head') {
    await openClubPortal();
    return true;
  }
  return false;
}

async function init() {
  const pathname = window.location.pathname;
  if (pathname === '/club-login' || pathname === '/club-dashboard') {
    showView('authLoading');
    await openClubPortal();
    return;
  }

  await loadClubs();
  if (window.siteStartup?.afterStartup) {
    window.siteStartup.afterStartup(async () => {
      try {
        await window.loadHomepageSettings();
      } catch {
        /* Keep the default homepage copy if settings are temporarily unavailable. */
      }
    });
  } else {
    await window.loadHomepageSettings().catch(() => {});
  }
  {
    const query = new URLSearchParams(window.location.search);
    if (query.has('calendarYear') && query.has('calendarMonth')) {
      const year = Number(query.get('calendarYear'));
      const month = Number(query.get('calendarMonth'));
      const day = Number(query.get('calendarDay'));
      showView('home');
      const reopenCalendar = () => window.openCalendarAt(year, month, Number.isInteger(day) ? day : null);
      if (typeof window.openCalendarAt === 'function') reopenCalendar();
      else document.addEventListener('DOMContentLoaded', reopenCalendar, { once: true });
      return;
    }
    const requestedApplicationClubId = Number(query.get('apply'));
    if (query.has('apply')) {
      // Opening the form is a one-time action: drop ?apply= from the address so Back and reload
      // do not keep reopening the application.
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('apply');
      window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    }
    if (requestedApplicationClubId && state.clubs.some(club => club.id === requestedApplicationClubId)) {
      await openApplicationForm(requestedApplicationClubId);
      return;
    }
    const requestedRatingClubId = Number(query.get('rate'));
    if (requestedRatingClubId && state.clubs.some(club => club.id === requestedRatingClubId)) {
      await openClubDetail(requestedRatingClubId);
      document.querySelector('[data-action="rate-club"]')?.click();
      return;
    }
    const requestedClubId = Number(query.get('club'));
    if (requestedClubId && state.clubs.some(club => club.id === requestedClubId)) {
      await openClubDetail(requestedClubId);
      return;
    }
    if (query.get('myForms') === '1') {
      await loadMyForms();
      showView('myForms');
      const requestedSection = query.get('section') === 'forms' ? 'applications' : query.get('section');
      setStudentDashboardSection(requestedSection, { updateUrl: false });
      return;
    }
    if (query.get('explore') === 'clubs' && location.pathname !== '/clubs') {
      location.replace('/clubs');
      return;
    }
    if (query.get('explore') === 'clubs') {
      showView('home');
      if (location.hash === '#browseClubs')
        requestAnimationFrame(() => {
          const target = document.getElementById('browseClubs');
          if (!target) return;
          const stickyHeaderHeight = document.querySelector('.topbar-nav')?.getBoundingClientRect().height || 0;
          const targetTop = target.getBoundingClientRect().top + window.scrollY - stickyHeaderHeight - 16;
          window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        });
      return;
    }
    const navigationEntry = window.performance?.getEntriesByType?.('navigation')?.[0];
    const isReload = navigationEntry?.type === 'reload' || (!navigationEntry && window.performance?.navigation?.type === 1);
    if (isReload && (await restoreLastAppView())) return;
    showView('home');
  }
}

// A busy server or database can fail for a moment: retry quietly before showing an error.
async function initWithRetry() {
  for (let attempt = 0; ; attempt++) {
    try {
      await init();
      started = true;
      return;
    } catch (error) {
      if (attempt >= 2 || navigator.onLine === false) throw error;
      await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1)));
    }
  }
}
export function startHomePage() {
  const pageStartup = initWithRetry().catch(() => {
    // Keep the failure panel visible while the public club endpoint recovers.
    mountInHost(document.querySelector('main'), <HomeLoadError />);
    document.documentElement.classList.remove('auth-route-pending');
  });
  window.siteStartup?.track(pageStartup);
  return pageStartup;
}

export function initializeHomeNavigation() {
  document.getElementById('myFormsButton')?.addEventListener('click', () => {});
  document.getElementById('myFormsBackHomeBtn')?.addEventListener('click', returnToPreviousAppView);

  document.querySelectorAll('[data-student-section]').forEach(button => {
    button.addEventListener('click', () => setStudentDashboardSection(button.dataset.studentSection));
  });
  document.getElementById('applicationBackHomeBtn')?.addEventListener('click', () => {
    if (window.history.state?.miuStep) window.miuGoBack();
    else closeApplicationForm();
  });
  // Coming back to this page with the browser's Back/Forward button should never land on the
  // application form again: if the page is restored from the back/forward cache with the form open, close it.
  window.addEventListener('pageshow', event => {
    if (event.persisted && views.application?.classList.contains('active')) {
      document.getElementById('applicationBackHomeBtn')?.click();
    }
  });
  document.getElementById('backHomeBtn')?.addEventListener('click', returnToPreviousAppView);

  document.getElementById('presidentClubStatusForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const select = document.getElementById('presidentClubStatusSelect');
    const feedback = document.getElementById('presidentClubStatusFeedback');
    const saveButton = form.querySelector('button[type="submit"]');
    if (!clubCan(state.clubAccount, 'recruitment')) {
      feedback.textContent = 'Only the club president or vice president can change club status.';
      return;
    }
    saveButton.disabled = true;
    feedback.textContent = 'Saving club status…';
    feedback.classList.remove('is-error');
    try {
      const response = await fetch('/api/club/status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: select.value })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.savedToDatabase !== true) throw new Error(result.message || 'Could not save club status.');
      state.clubAccount.status = result.status;
      showClubStatus(result.status);
      const club = state.clubs.find(item => Number(item.id) === Number(result.clubId));
      if (club) {
        club.status = result.status;
        if (Number.isFinite(Number(result.applicants))) club.applicants = Number(result.applicants);
      }
      if (typeof renderClubGrid === 'function') renderClubGrid();
      const labels = { open: 'Open', 'opening-soon': 'Opening soon', full: 'Full', closed: 'Closed' };
      feedback.textContent = `Club status saved as ${labels[result.status] || result.status}.`;
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.add('is-error');
    } finally {
      saveButton.disabled = false;
    }
  });

  document.addEventListener('keydown', event => {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      location.assign('/admin');
    }
  });
}
