// Graduate Students on the PR and Dean dashboards: the panel, and the parts in the look of those dashboards.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { shortDate } from '../../lib/admin-api.mjs';
import { plural } from '../../lib/helpers.js';
import { SiteDialog } from '../shared/site-dialog.jsx';
import { EMPTY_TEXT, GraduateStudents, NameOrder, NO_ACTIVITIES, RECEIVED, searchable } from './graduate-students.jsx';

const PAGE = 40;
const Button = ({ kind, icon, busy = false, small, disabled, children, ...props }) => (
  <button
    type="button"
    {...props}
    className={kind === 'primary' ? 'primary-btn' : 'secondary-btn'}
    disabled={disabled || busy}
    aria-busy={busy || undefined}
  >
    {children}
  </button>
);
const Lines = ({ items }) => (
  <div className="sa-events graduate-lines">
    <ul>
      {items.map(({ key, title, note, status, good, check, action }) => (
        <li key={key}>
          {check}
          <strong>{title}</strong>
          <span>{note}</span>
          {status && <em className={`sa-status ${good ? 'ok' : 'wait'}`}>{status}</em>}
          {action}
        </li>
      ))}
    </ul>
  </div>
);

function GraduateList({ graduates, onOpen }) {
  const [query, setQuery] = useState(''),
    [order, setOrder] = useState('name'),
    [shown, setShown] = useState(PAGE);
  const rows = graduates
    .filter(graduate => window.MiuSearch.matchesSearch(query, ...searchable(graduate)))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) * (order === 'name' ? 1 : -1));
  return (
    <>
      <form className="sa-filters graduate-filters" onSubmit={event => event.preventDefault()}>
        <label>
          Search
          <input
            type="search"
            name="q"
            placeholder="Name or MIU ID"
            autoComplete="off"
            value={query}
            onChange={event => {
              setShown(PAGE);
              setQuery(event.target.value);
            }}
          />
        </label>
        <label>
          Sort
          <NameOrder value={order} onChange={setOrder} />
        </label>
      </form>
      <p className="sa-note" role="status">
        {!graduates.length
          ? `No graduates yet. ${EMPTY_TEXT}`
          : rows.length
            ? plural(rows.length, 'graduate')
            : 'No graduates match this search.'}
      </p>
      <Lines
        items={rows.slice(0, shown).map(graduate => ({
          key: graduate.id,
          title: graduate.name,
          note: [
            graduate.universityId,
            `Graduated ${shortDate(graduate.graduatedAt)}`,
            graduate.activities
              ? `${graduate.activities} ${graduate.activities === 1 ? 'activity' : 'activities'}`
              : graduate.certificates > 0 && NO_ACTIVITIES
          ]
            .filter(Boolean)
            .join(' · '),
          status: graduate.certificates > 0 ? RECEIVED : !graduate.activities && NO_ACTIVITIES,
          good: graduate.certificates > 0,
          action: (
            <Button aria-label={`Open the profile of ${graduate.name}`} onClick={() => onOpen(graduate)}>
              Open profile
            </Button>
          )
        }))}
      />
      {rows.length > shown && (
        <button type="button" className="secondary-btn sa-more" onClick={() => setShown(shown + PAGE)}>
          Show more graduates
        </button>
      )}
    </>
  );
}

const ui = {
  Button,
  Lines,
  GraduateList,
  Actions: ({ children }) => <div className="certificate-actions">{children}</div>,
  Field: ({ label, children }) => (
    <label className="graduate-field">
      {label}
      {children}
    </label>
  ),
  Heading: ({ children }) => <h3 className="graduate-heading">{children}</h3>,
  Panel: ({ title, children }) => (
    <section className="sa-panel">
      <h3 className="graduate-heading">{title}</h3>
      {children}
    </section>
  ),
  Details: ({ items }) => (
    <Lines items={items.filter(([, value]) => value).map(([label, value]) => ({ key: label, title: value, note: label }))} />
  ),
  Stats: ({ items }) => (
    <div className="sa-stats graduate-stats">
      {items.map(({ label, value }) => (
        <article key={label} className="sa-stat">
          <span>{label}</span>
          <strong>{value}</strong>
        </article>
      ))}
    </div>
  ),
  // On the page itself: inside a panel the site hides a popup's close button.
  Dialog: ({ title, note, footer, onClose, children }) =>
    createPortal(
      <SiteDialog eyebrow="GRADUATE STUDENTS" title={title} note={note} onClose={onClose}>
        <div className="site-dialog-form">
          <div className="site-dialog-body sa-panel">{children}</div>
          {footer && <div className="site-dialog-footer">{footer}</div>}
        </div>
      </SiteDialog>,
      document.body
    )
};

export const GraduatesPanel = () => (
  <section id="graduateStudentsPanel" className="committee-inline-panel" hidden aria-labelledby="graduateStudentsTitle">
    <header className="student-feedback-inline-header">
      <div>
        <span className="committee-label">GRADUATE STUDENTS</span>
        <h2 id="graduateStudentsTitle">Graduate Students</h2>
      </div>
    </header>
    <div id="graduateStudentsHost"></div>
  </section>
);

// Draws the page the first time its panel is shown.
export function StaffGraduates() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const panel = document.getElementById('graduateStudentsPanel'),
      check = () => {
        if (!panel.hidden) setOpen(true);
      };
    const observer = new MutationObserver(check);
    observer.observe(panel, { attributes: true, attributeFilter: ['hidden'] });
    check();
    return () => observer.disconnect();
  }, []);
  return open && createPortal(<GraduateStudents ui={ui} />, document.getElementById('graduateStudentsHost'));
}
