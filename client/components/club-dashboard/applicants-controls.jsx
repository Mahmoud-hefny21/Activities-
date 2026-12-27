import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { mountInHost } from '../../lib/mount.jsx';
import { FilterButton } from '../shared/filter-button.jsx';
import { ApplicantList, InterviewRows, RecentApplicants } from './applicants.jsx';

// Drawn in the same root every time: the filters stay open while one is chosen.
const filterButtons = new WeakMap();
function showFilterButton(host, count) {
  if (!filterButtons.has(host)) filterButtons.set(host, createRoot(host));
  flushSync(() => filterButtons.get(host).render(<FilterButton count={count} />));
}

export function renderHeadDashboard() {
  const clubApplications = state.applications;

  const total = clubApplications.length;
  const accepted = clubApplications.filter(app => app.status === 'accepted').length;
  const rejected = clubApplications.filter(app => app.status === 'rejected').length;
  const needsReview = clubApplications.filter(app => app.status === 'pending' && !app.interviewed).length;

  statTotal.textContent = total;
  statAccepted.textContent = accepted;
  statRejected.textContent = rejected;
  const needsReviewStat = document.getElementById('statNeedsReview');
  if (needsReviewStat) needsReviewStat.textContent = needsReview;
  needsReviewStat?.closest('.stat-box')?.classList.toggle('has-items', Number(needsReview) > 0);

  // "Today", "3 days ago" or a date, so presidents see how fresh each application is.
  function recentApplicantTime(value) {
    const date = new Date(value || '');
    if (Number.isNaN(date.getTime())) return '';
    const days = Math.floor((Date.now() - date.getTime()) / 86400000);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  }
  const recentSection = document.getElementById('presidentRecentApplicants');
  const recentList = document.getElementById('presidentRecentApplicantsList');
  if (recentSection && recentList) {
    const recent = [...clubApplications]
      .sort(
        (left, right) =>
          new Date(right.updatedAt || right.createdAt || 0) - new Date(left.updatedAt || left.createdAt || 0) ||
          Number(right.id) - Number(left.id)
      )
      .slice(0, 3);
    mountInHost(
      recentList,
      <RecentApplicants
        applications={recent}
        committee={state.clubAccount?.committee}
        formatDate={recentApplicantTime}
        onReview={openReviewModal}
      />
    );
  }

  clubDashboardName.textContent = state.clubAccount?.name || 'Club dashboard';

  const search = String(document.getElementById('applicantSearchFilter')?.value || '')
    .trim()
    .toLowerCase();
  const statusFilter = document.getElementById('applicantStatusFilter')?.value || 'all';
  const committeeFilter = document.getElementById('applicantCommitteeFilter');
  if (committeeFilter) {
    const selectedCommittee = committeeFilter.value || 'all';
    const committeeMap = new Map();
    const addCommittee = (value, allowGeneral = false) => {
      const name = String(value || '').trim();
      if (!name) return;
      if (!allowGeneral && name.toLowerCase() === 'general') return;
      if (!committeeMap.has(name.toLowerCase())) committeeMap.set(name.toLowerCase(), name);
    };
    (Array.isArray(state.clubCommittees) ? state.clubCommittees : []).forEach(name => addCommittee(name, false));
    clubApplications.forEach(app => addCommittee(app.committee, true));
    const committees = [...committeeMap.values()].sort((left, right) => left.localeCompare(right));
    committeeFilter.replaceChildren(new Option('All committees', 'all'));
    committees.forEach(committee => committeeFilter.add(new Option(committee, committee)));
    if (committees.includes(selectedCommittee)) committeeFilter.value = selectedCommittee;
  }
  const selectedCommittee = committeeFilter?.value || 'all';
  const visibleApplications = clubApplications.filter(app => {
    const matchesSearch = window.MiuSearch.matchesSearch(
      search,
      app.studentName,
      app.email,
      app.universityId,
      app.major,
      app.phone,
      app.committee
    );
    const matchesCommittee = selectedCommittee === 'all' || app.committee === selectedCommittee;
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'pending' && app.status === 'pending' && !app.interviewed) ||
      (statusFilter === 'processing' && app.status === 'pending' && app.interviewed) ||
      (['accepted', 'rejected', 'removed'].includes(statusFilter) && app.status === statusFilter);
    return matchesSearch && matchesCommittee && matchesStatus;
  });
  showFilterButton(
    document.getElementById('applicantFilterButton'),
    [statusFilter, selectedCommittee].filter(value => value !== 'all').length
  );
  const resultsCount = document.getElementById('applicantResultsCount');
  if (resultsCount) resultsCount.textContent = `${visibleApplications.length} of ${clubApplications.length} applicants`;

  renderInterviewOverview(clubApplications);
  mountInHost(
    applicationsList,
    <ApplicantList
      applications={visibleApplications}
      committee={state.clubAccount?.committee}
      onReview={openReviewModal}
      onDelete={deleteApplication}
    />
  );
}

// Interview slots read like "Fri, 25 Dec 2026 · 1:00 PM – 1:15 PM" (services/clubs/interview-slots.js). Older
// applications have "Saturday 1:00 PM - 1:10 PM": the next date that weekday and time falls on.
function nextSlotDate(slot) {
  const dated = /^(\w+, (\d{1,2}) (\w{3})\w*) (\d{4}) \S (\d{1,2}):(\d{2}) (AM|PM)/.exec(String(slot || ''));
  if (dated) {
    const [, label, day, month, year, hour, minutes, half] = dated;
    const date = new Date(`${month} ${day}, ${year} ${hour}:${minutes} ${half}`);
    return date < new Date(Date.now() - 15 * 60000) ? null : { date, day: label, time: `${hour}:${minutes} ${half}` };
  }
  const match = /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(
    String(slot || '').trim()
  );
  if (!match) return null;
  const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(match[1].toLowerCase());
  let hours = (Number(match[2]) % 12) + (match[4].toLowerCase() === 'pm' ? 12 : 0);
  const date = new Date();
  date.setHours(hours, Number(match[3]), 0, 0);
  date.setDate(date.getDate() + ((day - date.getDay() + 7) % 7));
  if (date < new Date(Date.now() - 15 * 60000)) date.setDate(date.getDate() + 7);
  return {
    date,
    day: match[1][0].toUpperCase() + match[1].slice(1).toLowerCase(),
    time: `${match[2]}:${match[3]} ${match[4].toUpperCase()}`
  };
}

function upcomingInterviews(applications) {
  return applications
    .filter(app => app.status === 'pending' && !app.interviewed)
    .map(app => ({ app, slot: nextSlotDate(app.slot) }))
    .filter(item => item.slot)
    .sort((left, right) => left.slot.date - right.slot.date);
}

function renderInterviewRows(list, upcoming, onSelect) {
  return mountInHost(list, <InterviewRows upcoming={upcoming} committee={state.clubAccount?.committee} onSelect={onSelect} />);
}

function renderInterviewOverview(applications) {
  const count = test => applications.filter(test).length;
  const accepted = count(app => app.status === 'accepted');
  const decided = accepted + count(app => app.status === 'rejected');
  const values = {
    headStatTotal: applications.length,
    headStatAccepted: accepted,
    headStatInterviewed: count(app => app.status === 'pending' && app.interviewed),
    headStatPending: count(app => app.status === 'pending' && !app.interviewed)
  };
  Object.entries(values).forEach(([id, value]) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  });
  // Completion: applicants who already have a decision (accepted or not accepted).
  const percent = applications.length ? Math.round((100 * decided) / applications.length) : 0;
  const completion = document.getElementById('headCompletionValue');
  if (completion) completion.textContent = `${percent}%`;
  const bar = document.getElementById('headCompletionBar');
  if (bar) {
    bar.setAttribute('aria-valuenow', String(percent));
    bar.firstElementChild?.style.setProperty('--head-completion', `${percent}%`);
  }

  const list = document.getElementById('headNextInterviewsList');
  if (list) renderInterviewRows(list, upcomingInterviews(applications).slice(0, 3), openReviewModal);
}

export function initializeDashboardApplicants() {
  document.getElementById('headViewScheduleBtn')?.addEventListener('click', () => {
    const list = document.createElement('div');
    list.className = 'head-next-list';
    const { root } = renderInterviewRows(list, upcomingInterviews(state.applications), appId => {
      dialog.close();
      openReviewModal(appId);
    });
    const dialog = window.MiuUI.openListDialog('Interview schedule', state.clubAccount?.name || '', list);
    dialog.addEventListener('close', () => root.unmount(), { once: true });
  });

  window.refreshClubApplicantFilters = () => {
    if (state.clubAccount) renderHeadDashboard();
  };
  document.getElementById('applicantSearchFilter')?.addEventListener('input', renderHeadDashboard);
  document.getElementById('applicantStatusFilter')?.addEventListener('change', renderHeadDashboard);
  document.getElementById('applicantCommitteeFilter')?.addEventListener('change', renderHeadDashboard);
}
