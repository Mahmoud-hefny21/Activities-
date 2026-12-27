// Marks a page that is taller than the window (theme.css keeps the scrollbar's space only there).
(() => {
  const start = () => {
    const root = document.documentElement;
    // While the page is still filling, being short means nothing yet. A short page is only remembered: taking the
    // space away while someone reads would move the page.
    let settled = false;
    const mark = () => {
      const key = 'miu-short:' + location.pathname;
      const tall = root.scrollHeight > root.clientHeight;
      try {
        if (tall) localStorage.removeItem(key);
        else if (localStorage.getItem(key)) root.removeAttribute('data-scrolls');
        else if (settled) localStorage.setItem(key, '1');
      } catch {
        /* Not remembered. */
      }
      if (tall) root.setAttribute('data-scrolls', '');
    };
    const settle = () =>
      setTimeout(() => {
        settled = true;
        mark();
      }, 1500);
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle);
    if (typeof ResizeObserver === 'function') new ResizeObserver(mark).observe(document.body);
    window.addEventListener('resize', mark);
    mark();
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
})();
