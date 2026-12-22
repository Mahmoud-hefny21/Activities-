import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// Back button for standalone pages without the shared header's own Back control
// (replaces public/assets/js/page-back.js). It sits just under the page header.
export function FloatingBack() {
  const [top, setTop] = useState(null);
  useLayoutEffect(() => {
    const header = document.querySelector('header');
    setTop((header?.getBoundingClientRect().bottom || 72) + 8);
  }, []);
  const back = () => {
    const fromSite = document.referrer && new URL(document.referrer).origin === location.origin;
    if (fromSite && history.length > 1) history.back(); else location.assign('/');
  };
  if (top === null) return null;
  return createPortal(
    <button type="button" className="floating-back-control" style={{ top: `${top}px` }} onClick={back}>
      <span aria-hidden="true">←</span> Back
    </button>,
    document.body
  );
}
