// Keep the page's Back control reachable: once it scrolls under the header, a floating copy appears.
const initFloatingBack = () => {
  const backSelector =
    '[data-history-back], .club-profile-back, .event-back-link, #backHomeBtn, #myFormsBackHomeBtn, a.secondary-btn, button.secondary-btn';
  const isBackLabel = el => el.hasAttribute('data-history-back') || /^(?:←\s*)?Back(?:\b|$)/i.test(el.textContent.trim());
  const floating = document.createElement('button');
  floating.type = 'button';
  floating.className = 'floating-back-control';
  floating.hidden = true;
  floating.innerHTML = '<span aria-hidden="true">←</span> Back';
  document.body.append(floating);
  let target = null;
  // Pages without their own Back control still get one; it goes to the previous page.
  floating.addEventListener('click', () => (target ? target.click() : window.miuGoBack?.('/')));
  const isHome = () => location.pathname === '/' && Boolean(document.querySelector('#homeView.active'));

  const headerOffset = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sticky-site-header-height')) || 72;
  const findBack = except =>
    [...document.querySelectorAll(backSelector)].find(
      el =>
        el !== floating &&
        el !== except &&
        el.getClientRects().length &&
        isBackLabel(el) &&
        !el.closest('#site-header, header.site-header, dialog, .modal, .event-modal, .login-foot')
    );

  // Give every Back control on the page the same look: pill style with a leading arrow.
  const matchBackStyle = () =>
    document.querySelectorAll(backSelector).forEach(el => {
      if (
        el === floating ||
        el.classList.contains('page-back-control') ||
        !isBackLabel(el) ||
        el.closest('#site-header, header.site-header, dialog, .modal, .event-modal, .login-foot')
      )
        return;
      el.classList.add('page-back-control');
      if (!el.textContent.includes('←') && !el.querySelector('svg')) el.prepend('← ');
    });
  let queued = false;
  const update = () => {
    queued = false;
    matchBackStyle();
    target = findBack() || null;
    const hidden = !target || target.getBoundingClientRect().bottom > headerOffset();
    if (floating.hidden !== hidden) floating.hidden = hidden;
    if (target) floating.setAttribute('aria-label', target.getAttribute('aria-label') || target.textContent.trim().replace(/^←\s*/, ''));
  };
  const queue = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  document.addEventListener('click', () => setTimeout(queue, 50));
  // Pages without their own Back control get one at the top of the content (Home excepted).
  let inlineBackTimer;
  const addInlineBack = () => {
    if (findBack() || isHome() || location.pathname === '/' || /^\/admin\/?$/.test(location.pathname)) return;
    // Sign-in, password and error pages have no Back button.
    if (
      /(?:applicant-login|admin-login|club-login|\/login|404|500|offline)(?:\.html)?$/.test(location.pathname) ||
      document.querySelector('.home-action, .retry-action, .error-reference')
    )
      return;
    const main = document.querySelector('main') || document.querySelector('.page-shell, .container');
    if (!main) return;
    // These pages all get the bottom bar on small screens; saying so now keeps this button hidden there from the start.
    document.body.classList.toggle('has-bottom-bar', window.matchMedia('(max-width: 1024px)').matches);
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'secondary-btn page-back-inline';
    back.setAttribute('data-history-back', '');
    back.textContent = '← Back';
    main.prepend(back);
    queue();
  };
  // Added before the page shows, so nothing moves down later. While the page is still drawing, the button is
  // put back if React cleared it, and removed if the page brings its own Back.
  const settleInlineBack = () => {
    const added = document.querySelector('.page-back-inline');
    if (!added) addInlineBack();
    else if (findBack(added)) {
      added.remove();
      queue();
    }
  };
  const drawing = new MutationObserver(() => {
    settleInlineBack();
    queue();
  });
  const placeInlineBack = () => {
    settleInlineBack();
    drawing.observe(document.body, { childList: true, subtree: true });
    clearTimeout(inlineBackTimer);
    inlineBackTimer = setTimeout(() => {
      drawing.disconnect();
      settleInlineBack();
    }, 600);
  };
  placeInlineBack();
  update();
  // React app page change: the new page decides again whether it needs the added Back button.
  return () => {
    clearTimeout(inlineBackTimer);
    document.querySelectorAll('.page-back-inline').forEach(control => control.remove());
    placeInlineBack();
    queue();
  };
};
