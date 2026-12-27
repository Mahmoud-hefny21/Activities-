import { mountInHost } from '../../lib/mount.jsx';
import { clubCan, isClubOwner, ownCommitteeOnly } from '../../lib/club-access.js';
import { sameCommittee } from '../../../services/clubs/committee-match.js';
import { DirectMemberQuestions } from './member-roster.jsx';
import { applyMemberSearch, connectMemberList, drawMembers, renderRoster } from './member-list.jsx';

let clubMembersLoadedAt = 0;
let clubMembersRequest = null;
let directMemberInterviewSections = [];
let directMemberInterviewLoaded = false;
let directMemberInterviewRequestPending = false;

function renderDirectMemberInterviewQuestions() {
  const container = document.getElementById('directMemberInterviewQuestions');
  if (container) mountInHost(container, <DirectMemberQuestions sections={directMemberInterviewSections} />);
}

async function loadDirectMemberInterviewQuestions() {
  if (directMemberInterviewLoaded || directMemberInterviewRequestPending) return;
  directMemberInterviewRequestPending = true;
  const submitButton = document.querySelector('#clubMemberForm button[type="submit"]');
  if (submitButton) submitButton.disabled = true;
  const container = document.getElementById('directMemberInterviewQuestions');
  if (container) mountInHost(container, 'Loading interview questions…');
  try {
    const response = await fetch('/api/club/interview-form', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Could not load interview questions.');
    directMemberInterviewSections = Array.isArray(result.sections) ? result.sections : [];
    directMemberInterviewLoaded = true;
    renderDirectMemberInterviewQuestions();
  } catch (error) {
    if (container) mountInHost(container, <p className="member-interview-empty is-error">{error.message}</p>);
  } finally {
    directMemberInterviewRequestPending = false;
    if (submitButton) submitButton.disabled = !directMemberInterviewLoaded;
  }
}

// A forced reload (after a badge edit) waits for a load already running, then reads again, so the change always shows.
export async function loadClubMembers(force = false) {
  if (clubMembersRequest) {
    if (!force) return clubMembersRequest;
    await clubMembersRequest;
  }
  if (!force && clubMembersLoadedAt && Date.now() - clubMembersLoadedAt < 25_000) return;
  clubMembersRequest = readClubMembers(force);
  try {
    await clubMembersRequest;
  } finally {
    clubMembersRequest = null;
  }
}

async function readClubMembers(force) {
  const list = document.getElementById('clubMemberList');
  const count = document.getElementById('memberRosterCount');
  const committeeSelect = document.getElementById('clubMemberCommittee');
  if (!list || !count || !committeeSelect) return;
  // Refreshing after an edit keeps the list, so the page does not jump back to the top.
  if (!force || !clubMembersLoadedAt) {
    renderRoster(list, null);
    count.textContent = 'Loading members…';
  }
  try {
    const response = await fetch('/api/club/members');
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Could not load club members.');
    const members = Array.isArray(data.members) ? data.members : [];
    window.dashboardUnread?.update(
      'clubMembers',
      members.map(member => `${member.createdAt || `${member.name}:${member.committee}:${member.position}`}`)
    );
    const committees = Array.isArray(data.committees) ? data.committees : [];
    // The club's committees and badge names, offered when adding a member or editing a badge.
    clubMemberOptions = {
      committees,
      badges: Array.isArray(data.badges) ? data.badges : ['Member'],
      committeeBadges: data.committeeBadges && typeof data.committeeBadges === 'object' ? data.committeeBadges : {},
      canManage: data.canManage === true
    };
    if (typeof state === 'object' && state) {
      const merged = new Map();
      for (const name of [...(state.clubCommittees || []), ...committees]) {
        const clean = String(name || '').trim();
        if (clean && clean.toLowerCase() !== 'general' && !merged.has(clean.toLowerCase())) merged.set(clean.toLowerCase(), clean);
      }
      state.clubCommittees = [...merged.values()].sort((left, right) => left.localeCompare(right));
      window.refreshClubApplicantFilters?.();
    }
    const badgeList = document.getElementById('clubBadgeOptions');
    if (badgeList) badgeList.replaceChildren(...clubMemberOptions.badges.map(name => new Option(name)));
    const importButton = document.getElementById('importMembersExcelBtn');
    if (importButton) importButton.hidden = !clubMemberOptions.canManage;
    count.textContent = ownCommitteeOnly(state.clubAccount, 'members')
      ? `${members.length} members in ${data.committee || state.clubAccount.committee}`
      : `${members.length} listed · ${Number(data.totalCount) || 0} total club members`;
    const head = ownCommitteeOnly(state.clubAccount, 'members');
    if (head) {
      // A head adds to their own committee only, so it is the one choice.
      const own = data.committee || state.clubAccount.committee,
        name = committees.find(item => sameCommittee(item, own)) || own;
      committeeSelect.replaceChildren(new Option(name, name));
    } else {
      const selectedCommittee = committeeSelect.value;
      committeeSelect.replaceChildren(new Option('Choose a committee', ''));
      committees.forEach(committee => committeeSelect.add(new Option(committee, committee)));
      if (committees.includes(selectedCommittee)) committeeSelect.value = selectedCommittee;
    }
    document.getElementById('showMemberFormBtn').disabled = !head && committees.length === 0;
    const excelButton = document.getElementById('downloadMembersExcelBtn');
    if (excelButton) excelButton.hidden = !clubCan(state.clubAccount, 'members');
    let notice = '';
    if (!committees.length && !head) notice = 'No members yet. Add a member with their MIU email.';
    else if (!members.length)
      notice = head
        ? `No accepted applicants or listed members are available for ${data.committee || state.clubAccount.committee} yet.`
        : `The club profile tracks ${Number(data.totalCount) || 0} members, but does not have individual names yet. Add a member to start the named roster.`;
    const reload = () => {
      refreshAccessLists();
      return loadClubMembers(true);
    };
    const president = isClubOwner(state.clubAccount);
    drawMembers(members, committees, {
      options: clubMemberOptions,
      president,
      notice,
      reload,
      reloadAfterRemoval: () => {
        clubMembersLoadedAt = 0;
        return reload();
      }
    });
    clubMembersLoadedAt = Date.now();
    const note = document.getElementById('clubMemberCountNote');
    if (note)
      note.textContent = ownCommitteeOnly(state.clubAccount, 'members')
        ? `${members.length} members in ${data.committee || state.clubAccount.committee}`
        : `${Number(data.totalCount) || 0} club members · ${members.length} named profiles`;
  } catch (error) {
    clubMembersLoadedAt = 0;
    count.textContent = 'Members could not be loaded';
    renderRoster(list, <p className="member-roster-empty">{error.message}</p>);
  }
}

// Vice President and Head badges also give access, so those lists follow the member list.
function refreshAccessLists() {
  if (state.clubAccount?.role === 'president') window.loadVicePresidents?.();
  if (['president', 'vice_president'].includes(state.clubAccount?.role)) window.loadCommitteeHeads?.();
  window.dispatchEvent(new CustomEvent('miu:members-changed'));
}

let clubMemberOptions = { committees: [], badges: ['Member'], committeeBadges: {}, canManage: false };

export function initializeMemberRoster() {
  connectMemberList('/api/club/members.xlsx');
  const memberSearchInput = document.getElementById('memberSearchInput');
  const memberManagerDialog = document.getElementById('memberManagerDialog');
  document.getElementById('openMemberManagerBtn')?.addEventListener('click', () => {
    const isHead = ownCommitteeOnly(state.clubAccount, 'members');
    const dialog = document.getElementById('memberManagerDialog');
    const heading = document.getElementById('memberManagerTitle');
    const eyebrow = dialog?.querySelector('.admin-eyebrow');
    if (heading) heading.textContent = isHead ? `${state.clubAccount.committee} members` : 'Club members';
    if (eyebrow) eyebrow.textContent = state.clubAccount?.role === 'head' ? 'COMMITTEE DASHBOARD' : 'PRESIDENT DASHBOARD';
    document.getElementById('clubMemberForm')?.classList.add('hidden');
    document.querySelector('.member-dialog-toolbar')?.classList.toggle('head-member-toolbar', isHead);
    dialog?.showModal();
    loadDirectMemberInterviewQuestions();
    loadClubMembers();
  });
  document.getElementById('closeMemberManagerBtn')?.addEventListener('click', () => memberManagerDialog?.close());
  // Every opening starts with the full list, however the window was closed.
  memberManagerDialog?.addEventListener('close', () => {
    if (memberSearchInput) memberSearchInput.value = '';
    document.querySelector('#memberCommitteeFilter .member-committee-chip')?.click();
    applyMemberSearch();
  });
  // The club's owners import many members at once: the admin's uploader (template, preview, confirm), limited to
  // their own club. Its scripts load only when it is opened.
  const loadScriptOnce = src =>
    new Promise((resolve, reject) => {
      if (document.querySelector(`script[data-lazy-src="${src}"]`)) {
        resolve();
        return;
      }
      const script = Object.assign(document.createElement('script'), { src, async: true });
      script.dataset.lazySrc = src;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('The Excel importer could not be loaded. Check your connection and try again.'));
      document.head.append(script);
    });
  document.getElementById('importMembersExcelBtn')?.addEventListener('click', async () => {
    const host = document.getElementById('clubMemberImport');
    host.hidden = !host.hidden;
    if (host.hidden) return;
    document.getElementById('clubMemberForm')?.classList.add('hidden');
    host.textContent = 'Loading the Excel importer…';
    try {
      await loadScriptOnce('/assets/js/spreadsheet-export.js?v=20261226words1');
      await loadScriptOnce('/assets/js/import-templates.js?v=20261226email1');
      await loadScriptOnce('/assets/js/pages/admin-member-import.js?v=20261226email1');
      const request = async (url, options = {}) => {
        const response = await fetch(url, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'The members file could not be checked.');
        return data;
      };
      window.mountAdminMemberImport({
        request,
        escape: escapeHtml,
        host,
        endpoint: '/api/club/members/import',
        clubName: document.getElementById('clubDashboardName')?.textContent.trim() || 'your club',
        refresh: () => {
          clubMembersLoadedAt = 0;
          refreshAccessLists();
          return loadClubMembers(true);
        }
      });
    } catch (error) {
      host.textContent = error.message;
    }
  });
  document.getElementById('showMemberFormBtn')?.addEventListener('click', () => {
    document.getElementById('clubMemberImport')?.setAttribute('hidden', '');
    const form = document.getElementById('clubMemberForm');
    form.classList.toggle('hidden');
    if (!form.classList.contains('hidden')) form.querySelector('[name="name"]')?.focus();
  });
  document.getElementById('cancelMemberFormBtn')?.addEventListener('click', () => {
    document.getElementById('clubMemberForm')?.classList.add('hidden');
  });
  const clubMemberMajor = document.getElementById('clubMemberMajor');
  if (
    clubMemberMajor &&
    clubMemberMajor.tagName === 'SELECT' &&
    window.MiuStudentFields?.faculties &&
    clubMemberMajor.options.length <= 1
  ) {
    clubMemberMajor.replaceChildren(
      new Option('Choose a faculty', ''),
      ...window.MiuStudentFields.faculties.map(({ name }) => {
        const option = new Option(name.replace(/^Faculty of /, '').replace(/ and /g, ' & '), name);
        option.title = name;
        return option;
      })
    );
  }
  const memberEmailInput = document.querySelector('#clubMemberForm input[name="email"]');
  const memberIdInput = document.querySelector('#clubMemberForm input[name="universityId"]');
  const syncMemberIdFromEmail = () => {
    if (!memberEmailInput || !memberIdInput || !window.MiuStudentFields) return;
    if (!memberIdInput.value.trim()) {
      const derived = window.MiuStudentFields.miuIdFromEmail(memberEmailInput.value);
      if (derived) memberIdInput.value = derived;
    }
  };
  memberEmailInput?.addEventListener('blur', syncMemberIdFromEmail);
  memberEmailInput?.addEventListener('change', syncMemberIdFromEmail);
  memberIdInput?.addEventListener('blur', () => {
    const normalized = window.MiuStudentFields?.normalizeMiuId(memberIdInput.value);
    if (normalized) memberIdInput.value = normalized;
  });
  const positionInput = document.getElementById('clubMemberPosition');
  const positionBox = document.getElementById('clubMemberPositionBox');
  const positionToggle = document.getElementById('clubMemberPositionToggle');
  const positionMenu = document.getElementById('clubMemberPositionMenu');
  const getDirectBadges = (filterText = '') => {
    const selectedCommittee = document.getElementById('clubMemberCommittee')?.value || '';
    const committeeSpecific = Array.isArray(clubMemberOptions.committeeBadges?.[selectedCommittee])
      ? clubMemberOptions.committeeBadges[selectedCommittee]
      : [];
    const all = [...new Set([...committeeSpecific, ...(clubMemberOptions.badges || []), 'Member'].filter(Boolean))];
    const q = normalizeMemberSearch(filterText);
    return q ? all.filter(name => normalizeMemberSearch(name).includes(q)) : all;
  };
  const closePositionMenu = () => {
    if (!positionMenu) return;
    positionMenu.hidden = true;
    positionToggle?.setAttribute('aria-expanded', 'false');
  };
  const renderPositionMenu = (filterText = '') => {
    if (!positionMenu || !positionInput) return;
    const items = getDirectBadges(filterText);
    if (!items.length) {
      closePositionMenu();
      return;
    }
    const currentVal = positionInput.value.trim().toLowerCase();
    positionMenu.replaceChildren(
      ...items.map(name => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'option';
        const selected = name.toLowerCase() === currentVal;
        btn.setAttribute('aria-selected', String(selected));
        btn.className = `badge-combobox-option${selected ? ' is-selected' : ''}`;
        btn.textContent = name;
        btn.addEventListener('mousedown', e => e.preventDefault());
        btn.addEventListener('click', () => {
          positionInput.value = name;
          closePositionMenu();
        });
        li.append(btn);
        return li;
      })
    );
    positionMenu.hidden = false;
    positionToggle?.setAttribute('aria-expanded', 'true');
  };
  positionInput?.addEventListener('focus', () => renderPositionMenu(''));
  positionInput?.addEventListener('click', () => renderPositionMenu(''));
  positionInput?.addEventListener('input', () => {
    renderPositionMenu(positionInput.value);
  });
  positionInput?.addEventListener('keydown', e => {
    if (e.key === 'Escape') closePositionMenu();
    else if (e.key === 'ArrowDown') renderPositionMenu('');
  });
  positionToggle?.addEventListener('mousedown', e => e.preventDefault());
  positionToggle?.addEventListener('click', () => {
    if (!positionMenu) return;
    if (positionMenu.hidden) {
      renderPositionMenu('');
      positionInput?.focus();
    } else closePositionMenu();
  });
  positionBox?.addEventListener('focusout', e => {
    if (!positionBox.contains(e.relatedTarget)) closePositionMenu();
  });
  document.getElementById('clubMemberCommittee')?.addEventListener('change', event => {
    const position = document.getElementById('clubMemberPosition');
    if (position)
      position.placeholder = event.currentTarget.value ? `Position in ${event.currentTarget.value}` : 'Choose or enter committee position';
    if (positionMenu && !positionMenu.hidden) renderPositionMenu('');
  });
  document.getElementById('clubMemberForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.dataset.saving === 'true' || !directMemberInterviewLoaded) return;
    form.dataset.saving = 'true';
    const feedback = document.getElementById('clubMemberFeedback');
    feedback.textContent = '';
    feedback.classList.remove('is-error');
    const submitButton = form.querySelector('button[type="submit"]');
    const originalSubmitText = submitButton.textContent;
    submitButton.disabled = true;
    submitButton.textContent = 'Adding member…';
    const formData = new FormData(form);
    const interviewAnswers = [...form.querySelectorAll('[data-direct-member-interview-answer]')].map(input => ({
      key: input.dataset.directMemberInterviewAnswer,
      value: input.value
    }));
    try {
      const response = await fetch('/api/club/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.get('name'),
          email: formData.get('email'),
          universityId: formData.get('universityId'),
          major: formData.get('major'),
          phone: formData.get('phone'),
          age: formData.get('age'),
          motivation: formData.get('motivation'),
          committee: formData.get('committee'),
          position: formData.get('position'),
          interviewAnswers,
          interviewNotes: formData.get('interviewNotes'),
          interviewRating: formData.get('interviewRating')
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not add this member.');
      form.reset();
      form.classList.add('hidden');
      document.getElementById('clubMemberPosition').placeholder = 'Enter their committee position';
      feedback.textContent = `${result.member.name} was added to ${result.member.committee} as ${result.member.position}. The club will show on their student dashboard when they sign in with ${result.member.email}.`;
      refreshAccessLists();
      await loadClubMembers(true);
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.add('is-error');
    } finally {
      form.dataset.saving = 'false';
      submitButton.disabled = false;
      submitButton.textContent = originalSubmitText;
    }
  });
}
