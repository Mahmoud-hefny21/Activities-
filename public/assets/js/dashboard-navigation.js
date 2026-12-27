(() => {
  // The new admin tools use actual pages and browser history, not hidden panels.
  if (location.pathname === '/admin' || location.pathname.startsWith('/admin/')) return;
  const key = 'miu:dashboard-navigation:' + location.pathname;
  let saved = { current: null, stack: [] };
  try {
    saved = JSON.parse(sessionStorage.getItem(key)) || saved;
  } catch {}
  if (!Array.isArray(saved.stack)) saved.stack = [];
  const modalTriggers = new Set([
    'openMemberManagerBtn',
    'openAttendanceManagerBtn',
    'openEntryPermitDialogBtn',
    'openClubRequestHistoryBtn'
  ]);
  const isModalItem = item => Boolean(item && item.attribute === 'id' && modalTriggers.has(item.value));
  if (isModalItem(saved.current)) {
    saved.current = null;
  }
  saved.stack = saved.stack.filter(item => !isModalItem(item));
  const sidebar = '.committee-sidebar, .president-sidebar, .student-dashboard-sidebar, .report-admin-sidebar';
  const attributes = [
    'data-report-mode',
    'data-dashboard-panel',
    'data-dashboard-section',
    'data-panel',
    'data-tab',
    'data-student-section'
  ];
  const descriptor = element => {
    if (!element || element.matches('.dashboard-drawer-close')) return null;
    if (element.id && modalTriggers.has(element.id)) return null;
    // The id first: "All requests" and "Entry permits" open the same panel, so the panel alone cannot tell them apart.
    if (element.tagName === 'BUTTON' && element.id) return { attribute: 'id', value: element.id };
    for (const attribute of attributes) if (element.hasAttribute(attribute)) return { attribute, value: element.getAttribute(attribute) };
    if (
      element.matches(
        'a[href*="/pages/report-downloads.html"], a[href="/pages/post-event-reports.html"], a[href="/pages/workflow.html"], a[href="/pages/miu-attendance.html"]'
      )
    )
      return { attribute: 'href', value: element.getAttribute('href') };
    return null;
  };
  const equal = (a, b) => a && b && a.attribute === b.attribute && a.value === b.value;
  const find = item =>
    item &&
    [...document.querySelectorAll(sidebar)]
      .flatMap(nav => [...nav.querySelectorAll('a, button')])
      .find(element => element.getAttribute(item.attribute) === item.value && element.getClientRects().length && !element.disabled);
  const persist = () => {
    try {
      sessionStorage.setItem(key, JSON.stringify(saved));
    } catch {}
  };
  // Coming back from another page opens the section that was left, like a refresh.
  const type = performance.getEntriesByType('navigation')[0]?.type;
  const reload = type === 'reload' || type === 'back_forward';
  // Left through a sidebar link: opening that link again would leave once more.
  if (type === 'back_forward') while (saved.current?.attribute === 'href') saved.current = saved.stack.pop() || null;
  // A click made before this script loaded was missed by the listener below, but it is still the user's choice.
  let restoring = Boolean(reload && saved.current && !window.navigator?.userActivation?.hasBeenActive);
  let replaying = false;
  if (!reload) {
    saved = { current: null, stack: [] };
    persist();
  }
  document.addEventListener(
    'click',
    event => {
      const target = event.target.closest('a, button');
      // Section buttons, tabs, overview cards and the phone bar pass the click on to a sidebar tool: that is a user's choice too.
      if (
        event.isTrusted &&
        target?.closest(
          '.staff-section-link, .staff-tabs, .overview-stat-card, .staff-todo, .president-todo-action, [data-quick-section], #presidentOverviewApplicantsBtn, .bottom-bar-item:not([aria-haspopup])'
        )
      )
        restoring = false;
      // A card in the page opens the same section as the sidebar tool of that name or address, so it is the same step.
      const tool =
        !target || target.closest(sidebar)
          ? target
          : ['href', ...attributes]
              .map(attribute => target.hasAttribute(attribute) && find({ attribute, value: target.getAttribute(attribute) }))
              .find(Boolean);
      if (!tool?.closest(sidebar) || replaying) return;
      if (restoring && !event.isTrusted) return;
      // Before a popup's button takes the highlight: the section under it is where Back leads.
      if (!saved.current) saved.current = descriptor(tool.closest(sidebar).querySelector('.is-active, .active, [aria-current="page"]'));
      const next = descriptor(tool);
      if (!next) return;
      // A real user selection takes precedence over pending restoration.
      if (event.isTrusted) restoring = false;
      if (!equal(next, saved.current)) {
        if (saved.current) {
          window.miuKeepPage?.(section(saved.current));
          saved.stack.push(saved.current);
          window.miuAddStep?.(); // The phone's own Back undoes it too (layout.js).
        }
        saved.stack = saved.stack.slice(-40);
        saved.current = next;
        persist();
      }
    },
    true
  );
  // The name the swipe keeps a section's picture under (client/components/shared/swipe-back.jsx).
  const section = item => `${location.pathname}#section:${item.attribute}=${item.value}`;
  window.miuDashboardPrevious = () => {
    const item = saved.stack.findLast(entry => find(entry));
    return item ? section(item) : '';
  };
  window.miuDashboardCanGoBack = () => saved.stack.some(entry => find(entry));
  window.miuDashboardGoBack = () => {
    while (saved.stack.length) {
      const previous = saved.stack.pop(),
        control = find(previous);
      if (!control) continue;
      restoring = false;
      replaying = true;
      try {
        control.click();
      } finally {
        replaying = false;
      }
      saved.current = previous;
      persist();
      return true;
    }
    return false;
  };
  if (restoring) {
    const started = Date.now();
    const timer = setInterval(() => {
      if (!restoring || Date.now() - started > 15000) {
        clearInterval(timer);
        return;
      }
      const control = find(saved.current);
      if (!control) return;
      // Wait for account-specific dashboard initialization to finish.
      const view = control.closest('.view');
      if (view && !view.classList.contains('active')) return;
      if (document.documentElement.classList.contains('auth-route-pending')) return;
      restoring = false;
      replaying = true;
      try {
        control.click();
      } finally {
        replaying = false;
        clearInterval(timer);
      }
    }, 150);
  }
})();
