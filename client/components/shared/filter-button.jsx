// On a phone the filters of a list wait behind this button, so the list itself is in view. It stands inside the box of the
// filters, which has the class "filter-fold"; the search stays outside. On a wider screen nothing changes (27-shared-page-parts.css).
import { useState } from 'react';

export function FilterButton({ count = 0 }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" className="filter-fold-btn" aria-expanded={open} onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h16M7 12h10M10 17h4" />
      </svg>
      Filters{count > 0 && <b>{count}</b>}
    </button>
  );
}
