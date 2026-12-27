// The members list at work: search, committee filter, sort, drawing and "Download Excel", on the markup of MemberListTools.
// Used by the club dashboard (member-roster-controls.jsx) and the Faculty Advisor's page (advisor-members.jsx).
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { committeeGroup, MemberRoster, normalizeMemberSearch, sortMembers } from './member-roster.jsx';

let activeMemberCommitteeFilter = '';
let memberSortMode = 'role';
let drawRoster = null;

// Every typed word must appear somewhere in the member's name, email, ID, committee, position, major or phone.
export function applyMemberSearch() {
  const input = document.getElementById('memberSearchInput');
  const status = document.getElementById('memberSearchStatus');
  const clear = document.getElementById('memberSearchClear');
  const cards = [...document.querySelectorAll('#clubMemberList .member-roster-card')];
  if (!input || !status) return;
  const terms = normalizeMemberSearch(input.value).split(' ').filter(Boolean);
  const committeeFilter = activeMemberCommitteeFilter.toLowerCase();
  let shown = 0;
  cards.forEach(card => {
    const matchesCommittee = !committeeFilter || (card.dataset.memberCommittee || '') === committeeFilter;
    const match = matchesCommittee && terms.every(term => (card.dataset.memberSearch || '').includes(term));
    card.hidden = !match;
    if (match) shown++;
  });
  if (clear) clear.hidden = !input.value;
  const hasFilter = Boolean(terms.length || committeeFilter);
  status.hidden = !hasFilter;
  status.classList.toggle('is-empty', hasFilter && shown === 0);
  status.textContent = !hasFilter
    ? ''
    : shown
      ? `${shown} of ${cards.length} member${cards.length === 1 ? '' : 's'}${activeMemberCommitteeFilter ? ` in ${activeMemberCommitteeFilter}` : ' match'}`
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
      host.querySelectorAll('.member-committee-chip').forEach(chip => {
        const isCurrent = chip === btn;
        chip.classList.toggle('is-active', isCurrent);
        chip.setAttribute('aria-selected', String(isCurrent));
      });
      applyMemberSearch();
    });
    return btn;
  };
  host.replaceChildren(makeChip('All', '', members.length), ...items.map(([key, label]) => makeChip(label, label, counts.get(key) || 0)));
  host.hidden = false;
}

const rosterRoots = new WeakMap();
export function renderRoster(host, content) {
  let root = rosterRoots.get(host);
  if (!root) {
    host.replaceChildren();
    root = createRoot(host);
    rosterRoots.set(host, root);
  }
  flushSync(() => root.render(content));
}

// Draws the list with its search, sort and committee filter. roster: MemberRoster's other props.
export function drawMembers(members, committees, roster) {
  const memberSearch = document.getElementById('memberSearch'),
    sortControl = document.getElementById('memberSort');
  if (memberSearch) memberSearch.hidden = members.length === 0;
  if (sortControl) sortControl.hidden = members.length < 2;
  drawRoster = () =>
    renderRoster(document.getElementById('clubMemberList'), <MemberRoster members={sortMembers(members, memberSortMode)} {...roster} />);
  drawRoster();
  renderMemberCommitteeFilter(members, committees);
  applyMemberSearch();
}

// Search, sort and "Download Excel", on the page that shows the list. signal: ends them with the panel.
export function connectMemberList(excelUrl, signal) {
  const memberSearchInput = document.getElementById('memberSearchInput');
  if (memberSearchInput && window.matchMedia) {
    const fullHint = memberSearchInput.placeholder;
    const narrow = window.matchMedia('(max-width: 700px)');
    const fitHint = () => {
      memberSearchInput.placeholder = narrow.matches ? 'Search members' : fullHint;
    };
    narrow.addEventListener('change', fitHint, { signal });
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
  memberSearchInput?.addEventListener('keydown', event => {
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
  const membersExcelButton = document.getElementById('downloadMembersExcelBtn');
  membersExcelButton?.addEventListener('click', async () => {
    const label = membersExcelButton.textContent;
    membersExcelButton.disabled = true;
    membersExcelButton.textContent = 'Preparing Excel…';
    try {
      const response = await fetch(excelUrl, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Could not create the members Excel file.');
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || 'club-members.xlsx';
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      window.alert(error.message);
    } finally {
      membersExcelButton.disabled = false;
      membersExcelButton.textContent = label;
    }
  });
}
