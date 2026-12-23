import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { mountInHost } from '../../lib/mount.jsx';
import { clubCan, isClubOwner, ownCommitteeOnly } from '../../lib/club-access.js';
import { sameCommittee } from '../../../services/clubs/committee-match.js';
import { committeeGroup, DirectMemberQuestions, MemberRoster, normalizeMemberSearch, sortMembers } from './member-roster.jsx';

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

let activeMemberCommitteeFilter = '';
let memberSortMode = 'role';
let drawRoster = null;

// Every typed word must appear somewhere in the member's name, email, ID, committee, position, major or phone.
function applyMemberSearch() {
  const input = document.getElementById('memberSearchInput');
  const status = document.getElementById('memberSearchStatus');
  const clear = document.getElementById('memberSearchClear');
  const cards = [...document.querySelectorAll('#clubMemberList .member-roster-card')];
  if (!input || !status) return;
  const terms = normalizeMemberSearch(input.value).split(' ').filter(Boolean);
  const committeeFilter = activeMemberCommitteeFilter.toLowerCase();
  let shown = 0;
  cards.forEach((card) => {
    const matchesCommittee = !committeeFilter || (card.dataset.memberCommittee || '') === committeeFilter;
    const match = matchesCommittee && terms.every((term) => (card.dataset.memberSearch || '').includes(term));
    card.hidden = !match;
    if (match) shown++;
  });
  if (clear) clear.hidden = !input.value;
  const hasFilter = Boolean(terms.length || committeeFilter);
  status.hidden = !hasFilter;
  status.classList.toggle('is-empty', hasFilter && shown === 0);
  status.textContent = !hasFilter ? ''
    : shown ? `${shown} of ${cards.length} member${cards.length === 1 ? '' : 's'}${activeMemberCommitteeFilter ? ` in ${activeMemberCommitteeFilter}` : ' match'}`
      : `No members match${activeMemberCommitteeFilter ? ` in ${activeMemberCommitteeFilter}` : ''}${input.value.trim() ? ` for “${input.value.trim()}”` : ''}.`;
}

function renderMemberCommitteeFilter(members, committees) {
  const host = document.getElementById('memberCommitteeFilter');
  if (!host) return;
  const counts = new Map();
  const labels = new Map();
  for (const member of members) {
    const comm = committeeGroup(member);
    if (!comm) continue;
    const key = comm.toLowerCase();
    if (!labels.has(key)) labels.set(key, comm);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  for (const comm of committees) {
    const clean = String(comm || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!labels.has(key)) labels.set(key, clean);
  }
  const items = [...labels.entries()]
    .filter(([key]) => (counts.get(key) || 0) > 0)
    .sort((a, b) => {
      if (a[0] === 'board') return -1;
      if (b[0] === 'board') return 1;
      return (counts.get(b[0]) || 0) - (counts.get(a[0]) || 0) || a[1].localeCompare(b[1]);
    });
  if (items.length <= 1) {
    activeMemberCommitteeFilter = '';
    host.hidden = true;
    host.replaceChildren();
    return;
  }
  if (activeMemberCommitteeFilter && !items.some(([key]) => key === activeMemberCommitteeFilter.toLowerCase())) {
    activeMemberCommitteeFilter = '';
  }
  const makeChip = (label, value, count) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    const selected = value.toLowerCase() === activeMemberCommitteeFilter.toLowerCase();
    btn.className = `member-committee-chip${selected ? ' is-active' : ''}`;
    btn.setAttribute('aria-selected', String(selected));
    btn.setAttribute('aria-label', `${label}, ${count} member${count === 1 ? '' : 's'}`);
    const count_ = document.createElement('span');
    count_.className = 'member-committee-chip-count';
    count_.textContent = String(count);
    btn.replaceChildren(label, count_);
    btn.addEventListener('click', () => {
      activeMemberCommitteeFilter = value;
      host.querySelectorAll('.member-committee-chip').forEach((chip) => {
        const isCurrent = chip === btn;
        chip.classList.toggle('is-active', isCurrent);
        chip.setAttribute('aria-selected', String(isCurrent));
      });
      applyMemberSearch();
    });
    return btn;
  };
  host.replaceChildren(
    makeChip('All', '', members.length),
    ...items.map(([key, label]) => makeChip(label, label, counts.get(key) || 0))
  );
  host.hidden = false;
}
// A forced reload (after a badge edit) waits for a load already running, then reads again, so the change always shows.
export async function loadClubMembers(force = false) {
  if (clubMembersRequest) {
    if (!force) return clubMembersRequest;
    await clubMembersRequest;
  }
  if (!force && clubMembersLoadedAt && Date.now() - clubMembersLoadedAt < 25_000) return;
  clubMembersRequest = readClubMembers(force);
  try { await clubMembersRequest; } finally { clubMembersRequest = null; }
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
    window.dashboardUnread?.update('clubMembers', members.map((member) => `${member.createdAt || `${member.name}:${member.committee}:${member.position}`}`));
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
      const own = data.committee || state.clubAccount.committee, name = committees.find(item => sameCommittee(item, own)) || own;
      committeeSelect.replaceChildren(new Option(name, name));
    } else {
      const selectedCommittee = committeeSelect.value;
      committeeSelect.replaceChildren(new Option('Choose a committee', ''));
      committees.forEach((committee) => committeeSelect.add(new Option(committee, committee)));
      if (committees.includes(selectedCommittee)) committeeSelect.value = selectedCommittee;
    }
    document.getElementById('showMemberFormBtn').disabled = !head && committees.length === 0;
    const excelButton = document.getElementById('downloadMembersExcelBtn');
    if (excelButton) excelButton.hidden = !clubCan(state.clubAccount, 'members');
    let notice = '';
    if (!committees.length && !head) notice = 'No members yet. Add a member with their MIU email.';
    else if (!members.length) notice = head
      ? `No accepted applicants or listed members are available for ${data.committee || state.clubAccount.committee} yet.`
      : `The club profile tracks ${Number(data.totalCount) || 0} members, but does not have individual names yet. Add a member to start the named roster.`;
    const memberSearch = document.getElementById('memberSearch');
    if (memberSearch) memberSearch.hidden = members.length === 0;
    const sortControl = document.getElementById('memberSort');
    if (sortControl) sortControl.hidden = members.length < 2;
    const reload = () => { refreshAccessLists(); return loadClubMembers(true); };
    const president = isClubOwner(state.clubAccount);
    drawRoster = () => renderRoster(list, <MemberRoster members={sortMembers(members, memberSortMode)} options={clubMemberOptions}
      president={president} notice={notice} reload={reload}
      reloadAfterRemoval={() => { clubMembersLoadedAt = 0; return reload(); }} />);
    drawRoster();
    renderMemberCommitteeFilter(members, committees);
    applyMemberSearch();
    clubMembersLoadedAt = Date.now();
    const note = document.getElementById('clubMemberCountNote');
      if (note) note.textContent = ownCommitteeOnly(state.clubAccount, 'members')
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

const rosterRoots = new WeakMap();
function renderRoster(host, content) {
  let root = rosterRoots.get(host);
  if (!root) {
    host.replaceChildren();
    root = createRoot(host);
    rosterRoots.set(host, root);
  }
  flushSync(() => root.render(content));
}

let clubMemberOptions = { committees: [], badges: ['Member'], committeeBadges: {}, canManage: false };

export function initializeMemberRoster() {
  const memberSearchInput = document.getElementById('memberSearchInput');
  if (memberSearchInput && window.matchMedia) {
    const fullHint = memberSearchInput.placeholder;
    const narrow = window.matchMedia('(max-width: 700px)');
    const fitHint = () => { memberSearchInput.placeholder = narrow.matches ? 'Search members' : fullHint; };
    narrow.addEventListener('change', fitHint);
    fitHint();
  }
  memberSearchInput?.addEventListener('input', applyMemberSearch);
  // Sorting reorders the cards; the search and committee filter stay as they were.
  const memberSortSelect = document.getElementById('memberSortSelect');
  if (memberSortSelect) memberSortSelect.value = memberSortMode;
  memberSortSelect?.addEventListener('change', () => {
    memberSortMode = memberSortSelect.value;
    drawRoster?.();
    applyMemberSearch();
  });
  memberSearchInput?.addEventListener('keydown', (event) => {
    // Esc clears the search first; a second Esc closes the window as usual.
    if (event.key !== 'Escape' || !memberSearchInput.value) return;
    event.preventDefault();
    event.stopPropagation();
    memberSearchInput.value = '';
    applyMemberSearch();
  });
  document.getElementById('memberSearchClear')?.addEventListener('click', () => {
    memberSearchInput.value = '';
    applyMemberSearch();
    memberSearchInput.focus();
  });

  const memberManagerDialog = document.getElementById('memberManagerDialog');
  document.getElementById('openMemberManagerBtn')?.addEventListener('click', () => {
    const isHead = ownCommitteeOnly(state.clubAccount, 'members');
    const dialog = document.getElementById('memberManagerDialog');
    const heading = document.getElementById('memberManagerTitle');
    const eyebrow = dialog?.querySelector('.admin-eyebrow');
    const description = dialog?.querySelector('.member-dialog-header p');
    if (heading) heading.textContent = isHead ? `${state.clubAccount.committee} members` : 'Club members';
    if (eyebrow) eyebrow.textContent = state.clubAccount?.role === 'head' ? 'COMMITTEE DASHBOARD' : 'PRESIDENT DASHBOARD';
    if (description) description.textContent = isHead
      ? 'Add and remove members of your committee, and edit their badges.'
      : 'Manage club members, committees, and badges.';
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
  const membersExcelButton = document.getElementById('downloadMembersExcelBtn');
  membersExcelButton?.addEventListener('click', async () => {
    const label = membersExcelButton.textContent;
    membersExcelButton.disabled = true;
    membersExcelButton.textContent = 'Preparing Excel…';
    try {
      const response = await fetch('/api/club/members.xlsx', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Could not create the members Excel file.');
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || 'club-members.xlsx';
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      window.alert(error.message);
    } finally {
      membersExcelButton.disabled = false;
      membersExcelButton.textContent = label;
    }
  });
  // The club's owners import many members at once: the admin's uploader (template, preview, confirm), limited to
  // their own club. Its scripts load only when it is opened.
  const loadScriptOnce = src => new Promise((resolve, reject) => {
    if (document.querySelector(`script[data-lazy-src="${src}"]`)) { resolve(); return; }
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
      await loadScriptOnce('/assets/js/import-templates.js?v=20261201owner1');
      await loadScriptOnce('/assets/js/pages/admin-member-import.js?v=20261223tidy1');
      const request = async (url, options = {}) => {
        const response = await fetch(url, { ...options, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'The members file could not be checked.');
        return data;
      };
      window.mountAdminMemberImport({
        request, escape: escapeHtml, host, endpoint: '/api/club/members/import',
        clubName: document.getElementById('clubDashboardName')?.textContent.trim() || 'your club',
        refresh: () => { clubMembersLoadedAt = 0; refreshAccessLists(); return loadClubMembers(true); }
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
  if (clubMemberMajor && clubMemberMajor.tagName === 'SELECT' && window.MiuStudentFields?.faculties && clubMemberMajor.options.length <= 1) {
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
      ? clubMemberOptions.committeeBadges[selectedCommittee] : [];
    const all = [...new Set([...committeeSpecific, ...(clubMemberOptions.badges || []), 'Member'].filter(Boolean))];
    const q = normalizeMemberSearch(filterText);
    return q ? all.filter((name) => normalizeMemberSearch(name).includes(q)) : all;
  };
  const closePositionMenu = () => {
    if (!positionMenu) return;
    positionMenu.hidden = true;
    positionToggle?.setAttribute('aria-expanded', 'false');
  };
  const renderPositionMenu = (filterText = '') => {
    if (!positionMenu || !positionInput) return;
    const items = getDirectBadges(filterText);
    if (!items.length) { closePositionMenu(); return; }
    const currentVal = positionInput.value.trim().toLowerCase();
    positionMenu.replaceChildren(...items.map((name) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.role = 'option';
      const selected = name.toLowerCase() === currentVal;
      btn.setAttribute('aria-selected', String(selected));
      btn.className = `badge-combobox-option${selected ? ' is-selected' : ''}`;
      btn.textContent = name;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        positionInput.value = name;
        closePositionMenu();
      });
      li.append(btn);
      return li;
    }));
    positionMenu.hidden = false;
    positionToggle?.setAttribute('aria-expanded', 'true');
  };
  positionInput?.addEventListener('focus', () => renderPositionMenu(''));
  positionInput?.addEventListener('click', () => renderPositionMenu(''));
  positionInput?.addEventListener('input', () => {
    renderPositionMenu(positionInput.value);
  });
  positionInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePositionMenu();
    else if (e.key === 'ArrowDown') renderPositionMenu('');
  });
  positionToggle?.addEventListener('mousedown', (e) => e.preventDefault());
  positionToggle?.addEventListener('click', () => {
    if (!positionMenu) return;
    if (positionMenu.hidden) { renderPositionMenu(''); positionInput?.focus(); }
    else closePositionMenu();
  });
  positionBox?.addEventListener('focusout', (e) => {
    if (!positionBox.contains(e.relatedTarget)) closePositionMenu();
  });
  document.getElementById('clubMemberCommittee')?.addEventListener('change', (event) => {
    const position = document.getElementById('clubMemberPosition');
    if (position) position.placeholder = event.currentTarget.value ? `Position in ${event.currentTarget.value}` : 'Choose or enter committee position';
    if (positionMenu && !positionMenu.hidden) renderPositionMenu('');
  });
  document.getElementById('clubMemberForm')?.addEventListener('submit', async (event) => {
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
