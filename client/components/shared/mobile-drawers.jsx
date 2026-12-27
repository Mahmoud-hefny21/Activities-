import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

function connectMobileDrawers(overlay, setHeadings) {
  const controller = new AbortController();
  const signal = controller.signal;
  // Phones and tablets use the slide-out menu; the full sidebar is for laptops and up.
  const mobile = window.matchMedia('(max-width: 1024px)');
  const initialized = new WeakSet();
  const drawers = [];
  let active = null;
  function close() {
    if (!active) return;
    const previous = active;
    active = null;
    previous.sidebar.classList.remove('drawer-open');
    previous.sidebar.inert = mobile.matches;
    previous.trigger.setAttribute('aria-expanded', 'false');
    overlay.hidden = true;
    document.body.classList.remove('dashboard-drawer-open');
    if (previous.sidebar.contains(document.activeElement)) previous.trigger.focus({ preventScroll: true });
  }
  overlay.addEventListener('click', close, { signal });
  // Only one menu open at a time (see layout.js): another menu opening closes the drawer.
  window.addEventListener(
    'miu:menu-open',
    event => {
      if (event.detail !== 'drawer') close();
    },
    { signal }
  );
  document.addEventListener(
    'keydown',
    event => {
      if (!active) return;
      if (event.key === 'Escape') {
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = [
        ...active.sidebar.querySelectorAll('a[href], button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]')
      ].filter(el => el.getClientRects().length);
      if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) {
        event.preventDefault();
        items.at(-1).focus();
      } else if (!event.shiftKey && document.activeElement === items.at(-1)) {
        event.preventDefault();
        items[0].focus();
      }
    },
    { signal }
  );
  function scan() {
    const additions = [];
    document
      .querySelectorAll('.committee-sidebar, .president-sidebar, .student-dashboard-sidebar, .report-admin-sidebar')
      .forEach(sidebar => {
        if (initialized.has(sidebar)) return;
        initialized.add(sidebar);
        const previous = { id: sidebar.id, inert: sidebar.inert };
        sidebar.classList.add('mobile-dashboard-drawer');
        sidebar.id ||= `dashboardDrawer${drawers.length + 1}`;
        const heading = document.createElement('div');
        heading.className = 'dashboard-drawer-heading';
        const title = document.createElement('strong');
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.className = 'dashboard-drawer-close';
        closeButton.textContent = '\u00d7';
        closeButton.setAttribute('aria-label', 'Close dashboard menu');
        closeButton.title = 'Close menu';
        // Shared modal controls can move this button into a rail in the sidebar.
        closeButton.addEventListener('click', close, { signal });
        heading.append(title, closeButton);
        sidebar.prepend(heading);
        additions.push(title);
        const entry = { sidebar, heading, closeButton, previous, trigger: null };
        drawers.push(entry);
        sidebar.inert = mobile.matches;
        let touchStartY = null;
        let suppressTapUntil = 0;
        sidebar.addEventListener(
          'touchstart',
          event => {
            touchStartY = event.touches[0]?.clientY ?? null;
            suppressTapUntil = 0;
          },
          { passive: true, signal }
        );
        sidebar.addEventListener(
          'touchmove',
          event => {
            const currentY = event.touches[0]?.clientY;
            if (touchStartY !== null && currentY !== undefined && Math.abs(currentY - touchStartY) > 8) {
              suppressTapUntil = performance.now() + 450;
            }
          },
          { passive: true, signal }
        );
        sidebar.addEventListener(
          'miu:toggle-drawer',
          ({ detail: trigger }) => {
            if (active === entry) {
              close();
              return;
            }
            close();
            entry.trigger = trigger;
            active = entry;
            sidebar.inert = false;
            sidebar.classList.add('drawer-open');
            overlay.hidden = false;
            document.body.classList.add('dashboard-drawer-open');
            trigger.setAttribute('aria-expanded', 'true');
            window.dispatchEvent(new CustomEvent('miu:menu-open', { detail: 'drawer' }));
            // Tap outside, Escape or choosing an item closes the drawer.
            sidebar.querySelector('a[href], button:not(:disabled)')?.focus();
          },
          { signal }
        );
        sidebar.addEventListener(
          'click',
          event => {
            if (mobile.matches && performance.now() < suppressTapUntil) {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            if (mobile.matches && event.target.closest('a, button')) {
              // Let existing dashboard selection handlers finish before closing.
              window.setTimeout(close, 0);
            }
          },
          { signal }
        );
      });
    if (additions.length) setHeadings(headings => [...headings, ...additions]);
  }
  mobile.addEventListener(
    'change',
    () => {
      close();
      drawers.forEach(({ sidebar }) => (sidebar.inert = mobile.matches));
    },
    { signal }
  );
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });

  return () => {
    controller.abort();
    observer.disconnect();
    close();
    for (const { sidebar, heading, closeButton, previous } of drawers) {
      const rail = closeButton.closest('.modal-close-rail');
      closeButton.remove();
      if (rail && !rail.childElementCount) rail.remove();
      heading.remove();
      sidebar.inert = previous.inert;
      sidebar.id = previous.id;
      sidebar.classList.remove('mobile-dashboard-drawer');
    }
  };
}

export function MobileDrawers() {
  const overlay = useRef(null);
  const [headings, setHeadings] = useState([]);
  useLayoutEffect(() => connectMobileDrawers(overlay.current, setHeadings), []);

  return (
    <>
      {createPortal(<div ref={overlay} className="dashboard-drawer-overlay" hidden />, document.body)}
      {headings.map((title, index) => createPortal('Dashboard', title, index))}
    </>
  );
}
