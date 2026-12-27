// The header's bookmark is there only while something is saved (navigation.css). Remembered on the device, so it is right before the first paint.
(() => {
  if (typeof document === 'undefined' || !document.documentElement?.classList) return;
  const read = key => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const show = any => document.documentElement.classList.toggle('has-saved', any);
  show(read('miu:has-saved') === '1');
  window.miuShowSaved = inAccount => {
    const any = inAccount || ['miu-saved-posts', 'miu-saved-events'].some(key => (read(key) || '[]') !== '[]');
    show(any);
    try {
      localStorage.setItem('miu:has-saved', any ? '1' : '0');
    } catch {
      /* Storage is off: right until the next page. */
    }
  };
})();

// Selecting text in a popup and letting go outside it is not a click outside: the popup stays open.
(() => {
  if (typeof window.addEventListener !== 'function') return;
  let pressed = null;
  window.addEventListener(
    'pointerdown',
    event => {
      pressed = event.target;
    },
    true
  );
  window.addEventListener(
    'click',
    event => {
      const popup = event.target;
      if (pressed instanceof Node && pressed !== popup && popup.matches?.('dialog, [role="dialog"]') && popup.contains(pressed))
        event.stopImmediatePropagation();
      pressed = null;
    },
    true
  );
})();
