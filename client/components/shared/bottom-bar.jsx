import { scrollToPageStart } from '../../lib/page-scroll.mjs';
import { useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  home: '<path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9"/>',
  feed: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
  events: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18M8 14h2M14 14h2M8 18h2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  saved: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  overview:
    '<rect x="3" y="3" width="8" height="10" rx="2"/><rect x="13" y="3" width="8" height="6" rx="2"/><rect x="13" y="11" width="8" height="10" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/>',
  inbox: '<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5 5h14l2 8v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-6z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  userPlus: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a7 7 0 0 1 14 0v1M19 8v6M16 11h6"/>',
  megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h3l8 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M19 9a4 4 0 0 1 0 6"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 20h.01M20 14v.01M14 20v.01"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1"/><path d="M16 4a3 3 0 0 1 0 6M21 20v-1a5 5 0 0 0-3-4.6"/>',
  hub: '<path d="M3 10 12 4l9 6"/><path d="M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 21h18"/>',
  sponsors: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  booths: '<path d="M3 9h18l-1.5-5h-15z"/><path d="M5 9v11h14V9M9 20v-6h6v6"/>',
  item: '<circle cx="12" cy="12" r="8"/>'
};
const svg = name =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// Pages a dashboard opens (Content Studio, forms, reports…) have no sidebar of their own. They keep the bar and the menu of the
// dashboard they came from: a copy of its sidebar, saved when the dashboard is left. A section pressed there opens on the dashboard.
const TOOL_PAGE =
  /^\/(?:speaker-request|pages\/(?:club-content|year-plan|(?:event|feed|booth|sponsor|entry-permit)-form|workflow|event-reports|post-event-reports|report-downloads|miu-attendance|attendance-scanner))\.html$/;
const SAVED_SIDEBAR = 'miu:dashboard-sidebar',
  ASKED_SECTION = 'miu:dashboard-section';
function saveSidebar(sidebar) {
  try {
    const saved = { who: window.__miuAccountSession?.email, path: location.pathname + location.search, html: sidebar.outerHTML };
    if (saved.who) localStorage.setItem(SAVED_SIDEBAR, JSON.stringify(saved));
  } catch {
    /* Storage is optional: those pages then have the website's bar. */
  }
}
function savedSidebar(labelOf) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(SAVED_SIDEBAR));
  } catch {
    /* Storage is optional. */
  }
  if (!saved?.html) return null;
  const template = document.createElement('template');
  template.innerHTML = saved.html;
  const sidebar = document.importNode(template.content, true).firstElementChild;
  for (const link of sidebar.querySelectorAll('a, button')) {
    const page = link.getAttribute('href')?.startsWith('/') && link.href;
    link.classList.remove('is-active');
    link.removeAttribute('aria-pressed');
    link.removeAttribute('aria-current');
    link.addEventListener('click', event => {
      event.preventDefault();
      if (!page) sessionStorage.setItem(ASKED_SECTION, JSON.stringify({ label: labelOf(link), at: Date.now() }));
      location.assign(page || saved.path);
    });
  }
  // This page's own line, or the section it belongs to (the section's button stands before its lines).
  let here = [...sidebar.querySelectorAll('a[href^="/"]')].find(link => link.href === location.href);
  while (here?.matches('.is-in-section')) here = here.previousElementSibling;
  here?.classList.add('is-active');
  return { sidebar, who: saved.who };
}
// Back on the dashboard: the section pressed on one of those pages.
function openAskedSection(links, labelOf) {
  const asked = JSON.parse(sessionStorage.getItem(ASKED_SECTION) || 'null');
  const link = asked && links.find(item => labelOf(item) === asked.label);
  if (!link) return; // the sidebar may still be arranging its links; the next build looks again
  sessionStorage.removeItem(ASKED_SECTION);
  if (Date.now() - asked.at > 20000) return;
  const open = () => setTimeout(() => link.click());
  if (document.readyState === 'complete') open();
  else window.addEventListener('load', open, { once: true });
}

function matchesActive(source) {
  return Boolean(source?.matches('.is-active, [aria-current="page"]'));
}

function badgeValue(source) {
  return source && !source.hidden ? source.textContent.trim() : '';
}

function BottomBarItem({ label, icon, href, onClick, active, activeFrom, badgeFrom, attributes }) {
  const [current, setCurrent] = useState(() => matchesActive(activeFrom));
  const [count, setCount] = useState(() => badgeValue(badgeFrom));

  useLayoutEffect(() => {
    if (!activeFrom) return;
    const observer = new MutationObserver(() => setCurrent(matchesActive(activeFrom)));
    observer.observe(activeFrom, { attributes: true, attributeFilter: ['class', 'aria-current'] });
    return () => observer.disconnect();
  }, [activeFrom]);

  useLayoutEffect(() => {
    if (!badgeFrom) return;
    const observer = new MutationObserver(() => setCount(badgeValue(badgeFrom)));
    observer.observe(badgeFrom, { childList: true, characterData: true, subtree: true, attributes: true });
    return () => observer.disconnect();
  }, [badgeFrom]);

  const Tag = href ? 'a' : 'button';
  return (
    <Tag
      {...attributes}
      className={'bottom-bar-item' + (active || current ? ' is-active' : '')}
      href={href}
      type={href ? undefined : 'button'}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="bottom-bar-icon">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: ICONS[icon] }}
        />
        {badgeFrom ? (
          <span className="bottom-bar-badge" hidden={!count || count === '0'}>
            {count}
          </span>
        ) : null}
      </span>
      <span className="bottom-bar-label">{label}</span>
    </Tag>
  );
}

// iPhone: after the keyboard closes, the browser can leave the page's fixed parts (header, bottom bar) shifted up by the
// keyboard's height until the app is opened again. Nothing is being typed and the visible part is still offset: a tiny
// scroll makes the browser place them again. If it does not, the bar is moved down by the same distance.
const TYPING =
  'textarea, select, [contenteditable]:not([contenteditable="false"]), input:not([type="button"], [type="submit"], [type="checkbox"], [type="radio"], [type="range"], [type="file"])';
function keepBarAtBottom(bar, signal) {
  const view = window.visualViewport;
  if (!view) return () => {};
  let timers = [];
  const shift = () => {
    // Zoomed in, or the keyboard is really open: the offset is right.
    if (Math.abs(view.scale - 1) > 0.01 || document.activeElement?.matches(TYPING)) return 0;
    // A keyboard that is still closing makes the visible part shorter than the page.
    return window.innerHeight - view.height > 120 ? 0 : Math.max(0, Math.round(view.offsetTop));
  };
  const settle = () => {
    if (shift() > 1) {
      const x = window.scrollX,
        y = window.scrollY;
      window.scrollTo({ left: x, top: y > 0 ? y - 1 : 1, behavior: 'instant' });
      window.scrollTo({ left: x, top: y, behavior: 'instant' });
    }
    const left = shift();
    bar.style.setProperty('--bar-shift', `${left > 1 ? left : 0}px`);
  };
  const check = () => {
    timers.forEach(clearTimeout);
    timers = [60, 350, 900].map(delay => setTimeout(settle, delay));
  };
  view.addEventListener('resize', check, { signal });
  view.addEventListener('scroll', check, { signal });
  document.addEventListener('focusout', check, { signal });
  document.addEventListener('visibilitychange', check, { signal });
  // A closed popup takes the field that was being typed in with it.
  document.addEventListener('close', check, { capture: true, signal });
  window.addEventListener('pageshow', check, { signal });
  return () => timers.forEach(clearTimeout);
}

export function initializeBottomBar() {
  const small = window.matchMedia('(max-width: 1024px)');
  // Sign-in, password and error pages are single-purpose screens: no bottom bar there.
  const standalone =
    /(?:applicant-login|admin-login|club-login|\/login|404|500|offline)(?:\.html)?$/.test(location.pathname) ||
    document.querySelector('.home-action, .retry-action, .error-reference');
  if (document.querySelector('.bottom-bar') || standalone) return;

  const labelOf = el =>
    (
      el.querySelector('.sidebar-label, :scope > span:not(.student-nav-count):not([class*="badge"]):not(.bottom-bar-icon)')?.textContent ||
      el.childNodes[0]?.textContent ||
      el.textContent
    )
      .replace(/\s+/g, ' ')
      .trim();

  const controller = new AbortController();
  const signal = controller.signal;
  const bar = document.createElement('nav');
  bar.className = 'bottom-bar';
  bar.setAttribute('aria-label', 'Quick navigation');

  const root = createRoot(bar);
  let generation = 0;

  // One short word per button so labels never get cut off on small phones.
  const SHORT = {
    'pending requests': 'Pending',
    'club requests': 'Requests',
    'all requests': 'Requests',
    'approval requests': 'Approvals',
    'attendance approvals': 'Attendance',
    'attendance reviews': 'Attendance',
    'entry permits': 'Permits',
    'post-event reports': 'Reports',
    'club members': 'Members',
    'student feedback': 'Feedback',
    'event attendance': 'Check-ins',
    'attendance sheets': 'Sheets',
    'open event attendance': 'Open events',
    'miu event attendance': 'MIU events',
    'event reports': 'Reports',
    'activity reports': 'Activity',
    'my clubs': 'My clubs',
    'explore clubs': 'Explore',
    'all attendance history': 'History',
    'miu events & posts': 'Posts',
    'take miu event attendance': 'Check-in',
    registrations: 'Sign-ups',
    'external speaker requests': 'Speakers',
    'content studio': 'Studio',
    applications: 'Review',
    applicants: 'Review'
  };
  // Student dashboard sections get their own short names ("Applications" there means the student's own forms).
  const STUDENT_SHORT = { profile: 'Profile', clubs: 'Clubs', applications: 'Applied', attendance: 'Attendance', qr: 'My QR' };
  const shortLabel = text => {
    const clean = text.replace(/\s+\d+$/, '').trim();
    return SHORT[clean.toLowerCase()] || clean.split(' ')[0];
  };
  // A clear icon for each kind of section, so no two buttons look alike.
  const iconFor = (link, isOverview) => {
    if (isOverview) return 'overview';
    const text = labelOf(link).toLowerCase();
    if (/attendance approval|attendance review/.test(text)) return 'check';
    if (/pending|request|approval/.test(text)) return 'inbox';
    if (/permit/.test(text)) return 'shield';
    if (/applicant|application/.test(text)) return 'userPlus';
    if (/post|feed|announce/.test(text)) return 'megaphone';
    if (/check-in|take .*attendance|event attendance/.test(text)) return 'qr';
    if (/report/.test(text)) return 'report';
    if (text === 'events') return 'events';
    if (/member|head|registration|my clubs/.test(text)) return 'users';
    return 'check';
  };
  const back = () => ({ label: 'Back', icon: 'back', onClick: () => (window.miuGoBack ? window.miuGoBack('/') : history.back()) });

  // A sidebar entry the role may not use is hidden with the hidden attribute or the .hidden class
  // (president-only items for a committee head); the bar and its menu must not offer it.
  const hiddenInside = (el, root) => {
    for (let node = el; node && node !== root; node = node.parentElement) if (node.hidden || node.classList.contains('hidden')) return true;
    return false;
  };

  function dashboardItems(sidebar) {
    const links = [...sidebar.querySelectorAll(':scope > a, :scope > button, :scope > nav > a, :scope > nav > button')].filter(
      el => !el.matches('.dashboard-drawer-close, .is-in-section') && labelOf(el) && !/log ?out|sign ?out/i.test(labelOf(el))
    );
    if (!links.length) return null;
    if (sidebar.isConnected) openAskedSection(links, labelOf);
    // Overview plus the next two sections, preferring ones with a count badge (work waiting).
    const overview = links[0];
    const rest = links.slice(1);
    // The two sections people use most on each dashboard, in order of importance.
    const PRIORITY = [
      /^my clubs/i,
      /^requests$/i,
      /^pending requests/i,
      /^club requests/i,
      /^applicants/i,
      /^all requests/i,
      /^attendance( approvals)?$/i,
      /^events$/i,
      /^entry permits/i,
      /^miu events & posts/i,
      /^registrations/i,
      /^take miu event attendance/i,
      /^post-event reports/i
    ];
    const rank = el => {
      const index = PRIORITY.findIndex(pattern => pattern.test(labelOf(el)));
      return index < 0 ? 99 : index;
    };
    const picks = rest
      .filter(el => !hiddenInside(el, sidebar))
      .sort((a, b) => rank(a) - rank(b))
      .slice(0, 2);
    // Sections with work waiting move to the top of the menu under "Needs your attention".
    const prioritise = () => {
      let urgent = 0;
      for (const link of links) {
        const badge = link.querySelector('[data-unread-badge], .badge, .sidebar-badge');
        const waiting = Boolean(badge && !badge.hidden && Number(badge.textContent.replace(/[^0-9]/g, '')) > 0);
        link.classList.toggle('is-urgent', waiting);
        if (waiting) urgent += 1;
      }
      sidebar.classList.toggle('has-urgent', urgent > 0);
      overview.classList.add('menu-first');
    };
    const fromLink = link => ({
      activeFrom: link,
      label: STUDENT_SHORT[link.dataset.studentSection] || shortLabel(labelOf(link)),
      icon: iconFor(link, link === overview),
      badgeFrom: link.querySelector('[data-unread-badge], .badge, .sidebar-badge'),
      onClick: () => {
        link.click();
        scrollToPageStart();
      }
    });
    return [
      back(),
      fromLink(overview),
      ...picks.map(fromLink),
      {
        label: 'Menu',
        icon: 'menu',
        onClick: event => {
          // Admin has no slide-out drawer: list every section in the small pop-up menu instead.
          // Every dashboard lists its sections in the same pop-up menu (the slide-out drawer did not open reliably).
          if (sidebar) {
            if (!siteMenu.hidden) {
              closeSiteMenu();
              return;
            }
            // Mirror the sidebar: its group headings (Club, Recruitment, Events…) and each link's own icon.
            const entries = [];
            const headingSelector = '.president-sidebar-group-title, .student-sidebar-label, h2, h3';
            for (const node of sidebar.querySelectorAll(`${headingSelector}, a, button`)) {
              // A label inside a link is that link's text, not a section heading.
              if (node.matches(headingSelector) && node.closest('a, button')) continue;
              if (node.matches(headingSelector)) {
                if (!hiddenInside(node, sidebar) && node.textContent.trim()) {
                  const heading = document.createElement('span');
                  heading.className = 'bottom-bar-menu-heading';
                  heading.textContent = node.textContent.trim();
                  entries.push(heading);
                }
                continue;
              }
              if (!links.includes(node) || hiddenInside(node, sidebar)) continue;
              const el = document.createElement('button');
              el.type = 'button';
              el.className = 'bottom-bar-menu-item';
              el.setAttribute('role', 'menuitem');
              const ownIcon = node.querySelector('svg');
              el.innerHTML = `${ownIcon ? ownIcon.outerHTML : svg(iconFor(node, node === overview))}<span></span>`;
              el.querySelector('span').textContent = labelOf(node).replace(/\s*\d+$/, '');
              const badge = node.querySelector('[data-unread-badge], .badge, .sidebar-badge');
              const count = badge && !badge.hidden ? badge.textContent.replace(/[^0-9]/g, '') : '';
              if (count && Number(count) > 0) {
                const b = document.createElement('b');
                b.className = 'bottom-bar-menu-badge';
                b.textContent = count;
                el.append(b);
              }
              if (node.matches('.is-active, [aria-pressed="true"], [aria-current="page"]')) el.setAttribute('aria-current', 'page');
              el.addEventListener('click', () => {
                closeSiteMenu();
                node.click();
                scrollToPageStart();
              });
              entries.push(el);
            }
            // Drop headings that ended up with no items under them.
            // The header menu is hidden next to the bottom bar, so the site's pages are listed here too.
            const siteHeading = document.createElement('span');
            siteHeading.className = 'bottom-bar-menu-heading';
            siteHeading.textContent = 'Website';
            entries.push(siteHeading, ...siteMenuEntries());
            siteMenu.replaceChildren(
              menuHeader(),
              ...entries.filter(
                (el, i) =>
                  !el.matches('.bottom-bar-menu-heading') || (entries[i + 1] && !entries[i + 1].matches('.bottom-bar-menu-heading'))
              )
            );
            if (!siteMenu.isConnected) document.body.append(siteMenu);
            event.currentTarget.dataset.siteMenu = '';
            openSiteMenu(event.currentTarget);
            return;
          }
          prioritise();
          sidebar.classList.add('as-sheet');
          // With the buttons at the top of a short page, the menu opens just under the Menu button.
          const button = event.currentTarget.getBoundingClientRect();
          const atTop = bar.classList.contains('is-inline');
          sidebar.classList.toggle('opens-down', atTop);
          sidebar.style.setProperty('--menu-top', atTop ? `${Math.round(button.bottom + 8)}px` : '');
          sidebar.style.setProperty('--menu-right', atTop ? `${Math.max(12, Math.round(window.innerWidth - button.right))}px` : '');
          event.currentTarget.setAttribute('aria-controls', sidebar.id);
          sidebar.dispatchEvent(new CustomEvent('miu:toggle-drawer', { detail: event.currentTarget }));
        }
      }
    ];
  }

  // Primary pages share the same tab order. The menu holds the other destinations.
  const siteMenu = document.createElement('div');
  siteMenu.className = 'bottom-bar-menu';
  siteMenu.hidden = true;
  siteMenu.id = 'bottomBarMenu';
  siteMenu.setAttribute('role', 'navigation');
  siteMenu.setAttribute('aria-label', 'Mobile navigation');
  let siteMenuTrigger, hideMenuTimer, menuFrame;
  // Title row at the top of every pop-up menu, with its own close button.
  const menuHeader = () => {
    const head = document.createElement('div');
    head.className = 'bottom-bar-menu-head';
    head.innerHTML = '<strong>Menu</strong><button type="button" class="bottom-bar-menu-close" aria-label="Close menu">&times;</button>';
    head.querySelector('button').addEventListener('click', () => closeSiteMenu(true));
    return head;
  };
  // `now` leaves out the closing movement: the page is being left, and must not be found again with its menu showing.
  const closeSiteMenu = (restoreFocus = false, now = false) => {
    cancelAnimationFrame(menuFrame);
    clearTimeout(hideMenuTimer);
    siteMenu.classList.remove('is-open');
    siteMenu.inert = true;
    siteMenuTrigger?.setAttribute('aria-expanded', 'false');
    siteMenuTrigger?.classList.remove('is-active');
    if (restoreFocus) siteMenuTrigger?.focus({ preventScroll: true });
    const hide = () => {
      siteMenu.hidden = true;
      if (rebuildAfterMenu) {
        rebuildAfterMenu = false;
        build();
        place();
      }
    };
    if (now) hide();
    else hideMenuTimer = setTimeout(hide, 240);
  };
  function positionSiteMenu() {
    const trigger = siteMenuTrigger.getBoundingClientRect();
    const opensDown = bar.classList.contains('is-inline');
    siteMenu.classList.toggle('opens-down', opensDown);
    siteMenu.style.setProperty('--site-menu-right', `${Math.max(10, document.documentElement.clientWidth - trigger.right)}px`);
    if (opensDown) {
      siteMenu.style.setProperty('--site-menu-top', `${Math.max(10, trigger.bottom + 8)}px`);
    } else {
      siteMenu.style.setProperty('--site-menu-bottom', `${window.innerHeight - bar.getBoundingClientRect().top + 8}px`);
    }
  }
  const openSiteMenu = trigger => {
    clearTimeout(hideMenuTimer);
    siteMenuTrigger = trigger;
    positionSiteMenu();
    siteMenu.hidden = false;
    siteMenu.inert = false;
    trigger.setAttribute('aria-expanded', 'true');
    trigger.classList.add('is-active');
    announceMenuOpen();
    menuFrame = requestAnimationFrame(() => {
      siteMenu.classList.add('is-open');
      siteMenu.querySelector('.bottom-bar-menu-close')?.focus({ preventScroll: true });
    });
  };
  // Only one menu open at a time (see layout.js): close this one when another opens, and announce when it opens.
  const announceMenuOpen = () => window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: 'bottom-bar' }));
  window.addEventListener(
    'miu:menu-open',
    event => {
      if (event.detail !== 'bottom-bar' && !siteMenu.hidden) closeSiteMenu(false, event.detail === 'leaving');
    },
    { signal }
  );
  small.addEventListener(
    'change',
    event => {
      if (!event.matches && !siteMenu.hidden) closeSiteMenu();
    },
    { signal }
  );
  window.addEventListener(
    'resize',
    () => {
      if (siteMenuTrigger?.getAttribute('aria-expanded') === 'true') positionSiteMenu();
    },
    { signal }
  );
  document.addEventListener(
    'click',
    event => {
      if (!siteMenu.hidden && !siteMenu.contains(event.target) && !event.target.closest('[data-site-menu]')) closeSiteMenu();
    },
    { signal }
  );
  document.addEventListener(
    'keydown',
    event => {
      if (event.key === 'Escape' && !siteMenu.hidden) closeSiteMenu(true);
    },
    { signal }
  );
  function siteMenuEntries() {
    const entry = (label, icon, href, onClick) => {
      const el = document.createElement(href ? 'a' : 'button');
      el.className = 'bottom-bar-menu-item';
      if (href) {
        el.href = href;
        if (location.pathname === href.split('#')[0] && !href.includes('#')) el.setAttribute('aria-current', 'page');
      } else el.type = 'button';
      el.innerHTML = `${svg(icon)}<span>${label}</span>`;
      el.addEventListener('click', () => {
        closeSiteMenu(false, Boolean(href));
        onClick?.();
      });
      return el;
    };
    // Pages already in the bottom bar are left out of the menu, so nothing shows twice.
    const where = a => {
      const url = new URL(a.getAttribute('href'), location.origin);
      return url.pathname.replace(/\/index\.html$/, '/') + url.hash;
    };
    const inBar = new Set([...bar.querySelectorAll('a[href]')].map(where));
    return [
      entry('Home', 'home', '/'),
      entry('MIU Hub', 'hub', '/pages/miu-hub.html'),
      entry('Events', 'events', '/pages/events.html'),
      entry('Feed', 'feed', '/pages/feed.html'),
      entry('Saved', 'saved', '/pages/saved.html'),
      entry('Explore clubs', 'users', '/clubs'),
      entry('Calendar', 'calendar', '/#calendar'),
      entry('Sponsors', 'sponsors', '/pages/sponsors.html'),
      entry('Booths', 'booths', '/pages/booths.html')
    ].filter(el => !(el.matches('a') && inBar.has(where(el))));
  }
  function siteItems(onStudentProfile) {
    const path = location.pathname;
    const homeRoute = path === '/' || path === '/index.html';
    const calendarOpen = homeRoute && (location.hash === '#calendar' || document.querySelector('#calendarModal:not(.hidden)'));
    const onHome = homeRoute && Boolean(document.querySelector('#homeView.active'));
    const menuButton = {
      label: 'Menu',
      icon: 'menu',
      attributes: { 'data-site-menu': '', 'aria-controls': siteMenu.id, 'aria-expanded': 'false' },
      onClick: event => {
        const trigger = event.currentTarget;
        if (trigger.getAttribute('aria-expanded') === 'true') {
          closeSiteMenu();
          return;
        }
        siteMenu.replaceChildren(menuHeader(), ...siteMenuEntries());
        openSiteMenu(trigger);
      }
    };
    if (!siteMenu.isConnected) document.body.append(siteMenu);
    const pages = {
      '/pages/miu-hub.html': ['MIU Hub', 'hub'],
      '/pages/events.html': ['Events', 'events'],
      '/pages/feed.html': ['Feed', 'feed'],
      '/pages/sponsors.html': ['Sponsors', 'sponsors'],
      '/pages/booths.html': ['Booths', 'booths']
    };
    const primary = ['/pages/miu-hub.html', '/pages/events.html', '/pages/feed.html'];
    const eventDetail = path === '/pages/event.html';
    const onClubProfile = Boolean(document.querySelector('#clubView.active'));
    const link = href => ({
      label: pages[href][0],
      icon: pages[href][1],
      href,
      active: path === href || Boolean((calendarOpen || eventDetail) && href === '/pages/events.html')
    });
    const home = { label: 'Home', icon: 'home', href: '/', active: onHome && !calendarOpen };
    if (!onClubProfile && (onHome || onStudentProfile || (primary.includes(path) && !eventDetail)))
      return [home, ...primary.map(link), menuButton];
    const shortcuts = primary.slice(0, 2);
    if (pages[path] && !shortcuts.includes(path)) shortcuts[0] = path;
    return [back(), home, ...shortcuts.map(link), menuButton];
  }

  const findSidebar = onStudentProfile =>
    [
      ...document.querySelectorAll(
        '.committee-sidebar, #presidentSidebar, .president-sidebar, .student-dashboard-sidebar, .report-admin-sidebar, .ad-sidebar #dashboardNavigation'
      )
    ].find(
      el =>
        el.querySelector('a, button') &&
        !el.closest('[hidden], .view:not(.active)') &&
        !(onStudentProfile && el.matches('.student-dashboard-sidebar'))
    );
  let remembered = TOOL_PAGE.test(location.pathname) ? savedSidebar(labelOf) : null;
  // Someone else signed in on this device: not their dashboard.
  if (remembered)
    void window.__miuAccountSessionRequest?.().then(
      session => {
        if (signal.aborted || !session || session.email === remembered?.who) return;
        localStorage.removeItem(SAVED_SIDEBAR);
        remembered = null;
        rebuild();
      },
      () => {}
    );
  window.addEventListener(
    'pagehide',
    () => {
      const sidebar = findSidebar();
      if (sidebar && !sidebar.matches('.student-dashboard-sidebar')) saveSidebar(sidebar);
    },
    { signal }
  );

  function build() {
    if (siteMenuTrigger?.getAttribute('aria-expanded') === 'true') closeSiteMenu();
    const onStudentProfile = document.querySelector('#myFormsView.active .portal-profile:not([hidden])');
    const sidebar = findSidebar(onStudentProfile) || remembered?.sidebar;
    const items = (sidebar && dashboardItems(sidebar)) || siteItems(onStudentProfile);
    generation++;
    flushSync(() => root.render(items.map((item, index) => <BottomBarItem key={generation + '-' + index} {...item} />)));
    bar.dataset.kind = sidebar ? 'dashboard' : 'site';
    bar.style.setProperty('--bb-count', String(items.length));
    requestAnimationFrame(fitLabels);
    // The site bar replaces the header's mobile menu, so that menu is hidden to avoid showing links twice.
    document.body.classList.toggle('bottom-bar-site', !sidebar);
    if (sidebar) closeSiteMenu?.();
  }

  // A label that is still too wide for its button gets slightly smaller text instead of being cut off.
  function fitLabels() {
    bar.querySelectorAll('.bottom-bar-label').forEach(label => {
      label.style.fontSize = '';
      let size = 0.95;
      for (; label.scrollWidth > label.clientWidth + 1 && size >= (bar.classList.contains('is-inline') ? 0.72 : 0.9); size -= 0.05)
        label.style.fontSize = `${size.toFixed(2)}em`;
      // One more small step for a label that had to shrink, so sub-pixel rounding never shows "…".
      if (label.style.fontSize) label.style.fontSize = `${(size - 0.05).toFixed(2)}em`;
    });
  }
  window.addEventListener('resize', () => requestAnimationFrame(fitLabels), { signal });
  // The web font can arrive after the first check and make labels wider; check again then.
  document.fonts?.ready.then(() => requestAnimationFrame(fitLabels));
  window.addEventListener('load', () => requestAnimationFrame(fitLabels), { once: true, signal });

  build();
  document.body.append(bar);
  // The home page switches between views (home, club dashboard); rebuild when that happens.
  let rebuildTimer;
  let rebuildAfterMenu = false;
  const rebuild = () => {
    clearTimeout(rebuildTimer);
    rebuildTimer = undefined;
    // Dashboards refresh their content every few seconds; rebuilding now would close an open menu.
    // Wait until the menu is closed, then rebuild once.
    if (siteMenu.classList.contains('is-open')) {
      rebuildAfterMenu = true;
      return;
    }
    const kind = bar.dataset.kind;
    build();
    if (kind !== bar.dataset.kind) setAway(false);
    place();
  };
  const navigationObserver = new MutationObserver(() => {
    rebuildTimer ||= setTimeout(rebuild, 300);
  });
  // Another page: at once, or the button of the page just left stays lit for a moment. The route event comes from inside
  // React's own work, so that one waits until it is done.
  window.addEventListener(
    'miu:route-change',
    () =>
      queueMicrotask(() => {
        if (!signal.aborted) rebuild();
      }),
    { signal }
  );
  window.addEventListener('miu:swipe-arrived', rebuild, { signal });
  navigationObserver.observe(document.querySelector('main') || document.body, {
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'hidden']
  });

  // Keep the bottom bar anchored at the bottom (never move inline to the top);
  // short pages keep the footer below the fold via CSS, and the bar slides away when the footer enters view.
  const place = () => {
    if (bar.classList.contains('is-inline')) bar.classList.remove('is-inline');
    if (bar.parentNode !== document.body) document.body.append(bar);
  };
  const setOn = () => document.body.classList.toggle('has-bottom-bar', small.matches);
  small.addEventListener('change', setOn, { signal });
  setOn();

  const stopKeepingBar = keepBarAtBottom(bar, signal);

  // Slide away when the footer comes into view; come back as soon as the visitor scrolls up.
  let lastY = window.scrollY,
    footerVisible = false;
  // toggle() touches nothing when the bar is already where it should be, which is almost every scroll step.
  const setAway = away => {
    bar.classList.toggle('is-away', away);
    document.body.classList.toggle('bottom-bar-away', away);
  };
  const syncFooterVisibility = () => {
    const y = window.scrollY;
    const footer = document.querySelector('.site-footer, footer');
    const wasVisible = footerVisible;
    footerVisible = !!footer && footer.getBoundingClientRect().top < window.innerHeight - 40;
    if (!footerVisible || (wasVisible && !footerVisible)) setAway(false);
    if (siteMenuTrigger?.getAttribute('aria-expanded') === 'true') {
      lastY = y;
      return;
    }
    const atEnd = footerVisible && y + window.innerHeight >= document.documentElement.scrollHeight - 8;
    if (atEnd || (y > lastY + 4 && footerVisible)) setAway(true);
    else if (y < lastY - 4 || y <= 4) setAway(false);
    lastY = y;
  };
  window.addEventListener('scroll', syncFooterVisibility, { passive: true, signal });
  window.addEventListener('resize', syncFooterVisibility, { passive: true, signal });

  return () => {
    controller.abort();
    stopKeepingBar();
    navigationObserver.disconnect();
    clearTimeout(hideMenuTimer);
    clearTimeout(rebuildTimer);
    cancelAnimationFrame(menuFrame);
    root.unmount();
    bar.remove();
    siteMenu.remove();
    document.body.classList.remove('has-bottom-bar', 'bottom-bar-site', 'bottom-bar-away');
  };
}
