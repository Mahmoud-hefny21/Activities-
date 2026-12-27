// Runs start once the page's deferred classic scripts have run (after DOMContentLoaded), so the globals
// they define (window.dashboardPanels, the home page's state, ...) exist. Page bundles load in <head>.
export const whenReady = start => {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
};
