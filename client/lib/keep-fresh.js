// Reads a list again by itself while the person has it on the screen, and when they come back to the page: no Refresh button.
export function keepFresh(id, load, every = 30_000) {
  const read = () => {
    const list = document.getElementById(id);
    if (document.visibilityState !== 'visible' || !list) return;
    if (list.checkVisibility?.() ?? !list.closest('[hidden], .hidden')) void load();
  };
  const timer = setInterval(read, every);
  document.addEventListener('visibilitychange', read);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', read);
  };
}
