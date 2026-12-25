// Applies the saved theme before the page paints.
try {
  const theme = localStorage.getItem('miu-site-theme') === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  const color = document.querySelector('meta[name="theme-color"]');
  if (color) color.content = theme === 'dark' ? '#0b1220' : '#f8fafc';
} catch (_) {}
// The scrollbar's space is there from the start, so a page that grows does not move sideways; a page that was short last time has none (shared.js).
try {
  document.documentElement.toggleAttribute('data-scrolls', !localStorage.getItem('miu-short:' + location.pathname));
} catch (_) {}
