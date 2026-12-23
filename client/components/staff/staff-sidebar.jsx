import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const ICONS = {
  overview: '<path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9"/>',
  requests: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  approve: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  permit: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  members: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"/>',
  feedback: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>',
  attendance: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 20h.01"/>',
  sheet: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h8"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m21 17-5-5-8 7"/>',
  speaker: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  events: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'
};
// Group and icon by the link's label; anything unknown keeps its place under "More".
const RULES = [
  [/^overview/i, 'Overview', 'overview'],
  [/pending requests|club requests|approval requests|all requests/i, 'Reviews', 'requests'],
  [/attendance approvals/i, 'Reviews', 'approve'],
  [/entry permit/i, 'Reviews', 'permit'],
  [/post-event/i, 'Reviews', 'photo'],
  [/club members|assigned clubs/i, 'Clubs', 'members'],
  [/^events$/i, 'Clubs', 'events'],
  [/registrations/i, 'Clubs', 'sheet'],
  [/feedback/i, 'Clubs', 'feedback'],
  [/open event attendance|miu event attendance/i, 'Attendance', 'globe'],
  [/attendance sheets|download attendance/i, 'Attendance', 'sheet'],
  [/attendance/i, 'Attendance', 'attendance'],
  [/report/i, 'Reports', 'report'],
  [/speaker link/i, 'Speakers', 'link'],
  [/speaker/i, 'Speakers', 'speaker']
];
const GROUP_ORDER = ['Overview', 'Reviews', 'Clubs', 'Attendance', 'Reports', 'Speakers', 'More'];
// Approval dashboards: tools that belong together share one sidebar entry, and tabs above the page switch between them.
const APPROVAL_SCOPES = ['pr', 'english', 'dean', 'supervisor', 'security', 'sso'];
const SECTIONS = [
  ['Requests', 'requests', /pending requests|club requests|entry permit|all requests|restart review|approval requests/i],
  ['Attendance', 'attendance', /attendance/i],
  ['Events', 'events', /^events$|registrations/i],
  ['Reports', 'report', /report/i]
];
// The tool that opens first is the one with work to decide on.
const FIRST_TOOL = /^(pending requests|club requests|attendance (approvals|lists))/i;
// Tracking lists repeat items already counted by the tool above, so they do not add to the section's number.
const TRACKING = /^(all requests|entry permits|event attendance|all attendance history)/i;
const labelOf = (item) => (item.querySelector('.sidebar-label')?.textContent || item.childNodes[0]?.textContent || item.textContent).replace(/\s+/g, ' ').trim();
const classify = (item) => RULES.find(([pattern]) => pattern.test(labelOf(item))) || [null, 'More', null];
const toolsOf = (sidebar) => [...sidebar.children].filter((child) => child.matches('a, button') && !child.matches('.dashboard-drawer-close, .staff-section-link'));
const badgeOf = (item) => { const badge = item.querySelector('[data-unread-badge]'); return badge && !badge.hidden ? badge.textContent.trim() : ''; };
const iconSvg = (icon) => `<svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`;

function decorate(item) {
  if (item.querySelector('.sidebar-icon')) return;
  const [, , icon] = classify(item);
  // Keep badges and other child elements; wrap the text label so it can be styled.
  const textNode = [...item.childNodes].find((node) => node.nodeType === 3 && node.textContent.trim());
  if (textNode) {
    const label = document.createElement('span');
    label.className = 'sidebar-label';
    label.textContent = textNode.textContent.trim();
    textNode.replaceWith(label);
  }
  if (icon) item.insertAdjacentHTML('afterbegin', iconSvg(icon));
}

// Keep the original sidebar nodes because other dashboard controllers bind to them.
function connectStaffSidebar(sidebar, setSection) {
  const approval = APPROVAL_SCOPES.includes(sidebar.dataset.unreadScope);
  let arranging = false, frame;
  function arrange() {
    frame = undefined;
    arranging = true;
    const items = toolsOf(sidebar);
    const heading = sidebar.querySelector(':scope > h2');
    items.forEach(decorate);
    // Old group headings are replaced by the grouped ones below.
    sidebar.querySelectorAll(':scope > h3').forEach((node) => node.remove());
    const after = heading || sidebar.querySelector(':scope > .dashboard-drawer-heading');
    const fragment = document.createDocumentFragment();
    if (approval) {
      const sectionOf = (item) => (item === items[0] ? -1 : SECTIONS.findIndex(([, , pattern]) => pattern.test(labelOf(item))));
      const order = (item) => { const index = sectionOf(item); return (index < 0 ? (item === items[0] ? -1 : SECTIONS.length) : index) * 2 + (FIRST_TOOL.test(labelOf(item)) ? 0 : 1); };
      items.sort((a, b) => order(a) - order(b));
      for (const item of items) {
        const section = sections[sectionOf(item)];
        if (section && !fragment.contains(section.button)) { section.tools = []; fragment.append(section.button); }
        section?.tools.push(item);
        fragment.append(item);
      }
    } else {
      const groups = new Map(GROUP_ORDER.map((name) => [name, []]));
      for (const item of items) groups.get(classify(item)[1]).push(item);
      for (const [name, members] of groups) {
        if (!members.length) continue;
        if (name !== 'Overview') {
          const title = document.createElement('h3');
          title.className = 'staff-sidebar-group';
          title.textContent = name;
          fragment.append(title);
        }
        members.forEach((member) => fragment.append(member));
      }
    }
    if (after) after.after(fragment); else sidebar.append(fragment);
    sidebar.classList.add('is-arranged');
    syncSections();
    observer?.takeRecords();
    arranging = false;
  }

  // Each section button follows the tools behind it: selected with them, and showing their waiting work.
  const sections = !approval ? [] : SECTIONS.map(([name, icon]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'committee-sidebar-link staff-section-link';
    button.innerHTML = `${iconSvg(icon)}<span class="sidebar-label">${name}</span><span class="sidebar-unread-badge" data-unread-badge="section" hidden></span>`;
    const section = { name, button, tools: [] };
    // The tool's own click does the work (panel, badges, history); this one must not reach the sidebar's handler.
    button.addEventListener('click', (event) => { event.stopPropagation(); section.tools.find((tool) => !tool.hidden)?.click(); });
    return section;
  });
  function syncSections() {
    let open = null;
    for (const { name, button, tools } of sections) {
      const visible = tools.filter((tool) => !tool.hidden);
      const merged = visible.length > 1;
      if (button.hidden === merged) button.hidden = !merged;
      tools.forEach((tool) => tool.classList.toggle('is-in-section', merged));
      const active = merged ? visible.find((tool) => tool.matches('.is-active')) : null;
      button.classList.toggle('is-active', Boolean(active));
      if (active && !button.hasAttribute('aria-current')) button.setAttribute('aria-current', 'page');
      if (!active) button.removeAttribute('aria-current');
      const counts = visible.map((tool, index) => (index && TRACKING.test(labelOf(tool)) ? '' : badgeOf(tool)));
      const total = counts.some((count) => count.includes('+')) ? '99+' : String(counts.reduce((sum, count) => sum + (Number(count) || 0), 0));
      const badge = button.querySelector('.sidebar-unread-badge');
      if (badge.textContent !== total) badge.textContent = total;
      if (badge.hidden !== (total === '0')) badge.hidden = total === '0';
      if (active) open = { name, tools: visible.map((tool) => ({ tool, label: labelOf(tool), count: badgeOf(tool), active: tool === active })) };
    }
    setSection?.(open);
  }
  let sectionFrame;
  const sectionObserver = new MutationObserver(() => {
    sectionFrame ??= requestAnimationFrame(() => { sectionFrame = undefined; syncSections(); });
  });
  // Re-arrange only when a new, not-yet-decorated link appears; our own moves are ignored,
  // otherwise the sidebar would rebuild itself every frame and swallow clicks.
  const hasNewItem = () => [...sidebar.children].some((child) => child.matches('a, button') && !child.matches('.dashboard-drawer-close') && !child.querySelector('.sidebar-icon, .sidebar-label'));
  const queue = () => {
    if (!arranging && !frame && hasNewItem()) frame = requestAnimationFrame(arrange);
  };
  const observer = new MutationObserver(queue);
  observer.observe(sidebar, { childList: true });
  arrange();
  observer.takeRecords();
  if (approval) sectionObserver.observe(sidebar, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });

  // Overview cards: mark the ones waiting for this reviewer so phones and tablets show them first.
  const markCards = () => document.querySelectorAll('.committee-overview-stats .overview-stat-card').forEach((card) => {
    const count = Number((card.querySelector('strong')?.textContent || '').replace(/[^0-9]/g, '')) || 0;
    const hasNumber = /\d/.test(card.querySelector('strong')?.textContent || '');
    card.classList.toggle('is-waiting', count > 0);
    card.classList.toggle('is-zero', hasNumber && count === 0);
  });
  const statsSelector = '.committee-overview-stats';
  let overviewFrame;
  const overviewObserver = new MutationObserver(records => {
    if (overviewFrame || !records.some(({ target, addedNodes }) =>
      (target.parentElement?.closest(statsSelector) || target.closest?.(statsSelector)) ||
      [...addedNodes].some(node => node.matches?.(statsSelector) || node.querySelector?.(statsSelector))
    )) return;
    overviewFrame = requestAnimationFrame(() => {
      overviewFrame = null;
      markCards();
    });
  });
  overviewObserver.observe(document.querySelector('main') || document.body, { subtree: true, childList: true, characterData: true });
  markCards();

  return () => {
    observer.disconnect();
    sectionObserver.disconnect();
    cancelAnimationFrame(sectionFrame);
    overviewObserver.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(overviewFrame);
  };
}

export function StaffSidebar() {
  const [section, setSection] = useState(null); // the open section: { name, tools }, or null
  const [host, setHost] = useState(null);
  useLayoutEffect(() => {
    const sidebar = document.querySelector('.committee-sidebar');
    if (!sidebar) return undefined;
    const strip = document.createElement('div');
    strip.className = 'staff-tabs-host';
    document.querySelector('.committee-dashboard-layout .committee-top')?.after(strip);
    setHost(strip);
    const disconnect = connectStaffSidebar(sidebar, setSection);
    return () => { disconnect(); strip.remove(); };
  }, []);
  const active = section?.tools.find((tool) => tool.active)?.label;
  // On phones the strip scrolls sideways: keep the open tab in view without moving the page.
  useLayoutEffect(() => {
    const nav = host?.querySelector('.staff-tabs'), tab = nav?.querySelector('[aria-current]');
    if (tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [host, active]);
  if (!host || !section) return null;
  return createPortal(
    <nav className="staff-tabs" aria-label={section.name}>
      {section.tools.map(({ tool, label, count, active }) => (
        <button key={label} type="button" aria-current={active ? 'page' : undefined} onClick={() => tool.click()}>
          {label}{count && <span className="staff-tab-count">{count}</span>}
        </button>
      ))}
    </nav>,
    host
  );
}
