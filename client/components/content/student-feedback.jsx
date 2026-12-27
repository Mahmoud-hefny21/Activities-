// Student feedback, formerly public/assets/js/student-feedback.js:
// - StudentFeedbackForm: the poll / evaluation form on events, the feed, MIU Hub and club pages.
// - feedbackFormHtml + submitFeedbackForm: the same form as an HTML string, for the home page's
//   legacy form entry (client/entries/student-feedback.jsx).
// - FeedbackReview: the PR / Dean dashboards' "Club ratings & MIU results" panel.
import { plural } from '../../lib/helpers.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const RATINGS = ['1 — Poor', '2 — Fair', '3 — Good', '4 — Very good', '5 — Excellent'];
export const FEEDBACK_STYLE =
  '.student-feedback{display:grid;gap:12px;margin:20px 0;padding:20px;border:1px solid var(--border-color,#ccc);border-radius:16px;background:var(--bg-panel,#fff);color:var(--text-main,#222)}.student-feedback label{display:grid;gap:6px}.student-feedback select,.student-feedback textarea{width:100%;padding:10px;border:1px solid var(--border-color,#ccc);border-radius:8px;background:var(--bg-panel,#fff);color:inherit;font:inherit}.student-feedback p{font-size:.88rem}.feedback-results-dialog{width:min(900px,94vw);max-height:85vh;overflow:auto;border:1px solid var(--border-color,#ccc);border-radius:18px;padding:24px;background:var(--bg-panel,#fff);color:var(--text-main,#222)}.feedback-results-dialog::backdrop{background:#0008}.feedback-results-dialog article{padding:16px 0;border-bottom:1px solid #9995}.feedback-results-dialog p{white-space:pre-wrap;overflow-wrap:anywhere}.feedback-review-link{display:block;width:max-content;max-width:95%;margin:12px auto;padding:10px 18px}';

// The old script added its <style> once to every page that loaded it.
export function ensureFeedbackStyle() {
  if (typeof document === 'undefined' || document.getElementById('studentFeedbackStyle')) return;
  const style = document.createElement('style');
  style.id = 'studentFeedbackStyle';
  style.textContent = FEEDBACK_STYLE;
  document.head.append(style);
}

const optionsFor = (interaction, options) =>
  (interaction === 'poll' ? options : RATINGS).map((option, index) => ({
    value: interaction === 'poll' ? index : index + 1,
    label: option
  }));
const privacyNote = kind =>
  kind === 'club' ? 'Visible to Admin, Public Relations & Dean of Student Life only' : 'Visible to Admin & Public Relations only';

// Saves a response; returns the status text. Not signed in: go to sign in, then back to this post.
export async function submitFeedbackForm(form) {
  const response = await fetch(`/api/feedback/${form.dataset.feedbackKind}/${form.dataset.feedbackId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value: Number(form.elements.value.value), comment: form.elements.comment?.value || '' })
  });
  if (response.status === 401) {
    const post = form.closest('[id]');
    window.location.assign(
      '/pages/applicant-login.html?redirect=' + encodeURIComponent(location.pathname + location.search + (post ? '#' + post.id : ''))
    );
    return null;
  }
  const data = await response.json();
  if (!response.ok || data.saved !== true)
    throw new Error(!response.ok && data.message ? data.message : 'Could not confirm your response was saved.');
  return data.message;
}

export function StudentFeedbackForm({ kind, item }) {
  const interaction = item.interaction || 'evaluation';
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(ensureFeedbackStyle, []);
  if (!['poll', 'evaluation'].includes(interaction)) return null;
  const onSubmit = async event => {
    event.preventDefault();
    event.stopPropagation();
    const form = event.currentTarget;
    setBusy(true);
    setStatus('Saving…');
    try {
      const message = await submitFeedbackForm(form);
      if (message != null) setStatus(message);
    } catch (error) {
      setStatus(error.message || 'Could not save your response.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="student-feedback" data-feedback-kind={kind} data-feedback-id={Number(item.id)} onSubmit={onSubmit}>
      <h3>{item.question || 'How would you rate this club?'}</h3>
      <label>
        {interaction === 'poll' ? 'Your choice' : 'Your rating'}
        <select name="value" required>
          <option value="">Choose an option</option>
          {optionsFor(interaction, item.options || []).map(option => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {interaction === 'poll' ? null : (
        <label>
          Comments (optional)<textarea name="comment" maxLength={1000} rows={3}></textarea>
        </label>
      )}
      <p>{privacyNote(kind)} · You can update anytime.</p>
      <button className="primary-btn" type="submit" disabled={busy}>
        Save response
      </button>
      <p role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}

// The same form as an HTML string, for classic scripts (window.studentFeedbackForm).
export function feedbackFormHtml(kind, id, interaction = 'evaluation', question = 'How would you rate this club?', options = []) {
  if (!['poll', 'evaluation'].includes(interaction)) return '';
  const escape = window.MiuUI.escapeHtml;
  return `<form class="student-feedback" data-feedback-kind="${escape(kind)}" data-feedback-id="${Number(id)}">
      <h3>${escape(question)}</h3>
      <label>${interaction === 'poll' ? 'Your choice' : 'Your rating'}<select name="value" required><option value="">Choose an option</option>${optionsFor(
        interaction,
        options
      )
        .map(option => `<option value="${option.value}">${escape(option.label)}</option>`)
        .join('')}</select></label>
      ${interaction === 'poll' ? '' : '<label>Comments (optional)<textarea name="comment" maxlength="1000" rows="3"></textarea></label>'}
      <p>${escape(privacyNote(kind))} · You can update anytime.</p>
      <button class="primary-btn" type="submit">Save response</button><p role="status" aria-live="polite"></p>
    </form>`;
}

// ---- PR / Dean review panel ----
const rowsCache = new Map();
const loadedAt = new Map();
const pending = new Map();
const isWarm = kind => rowsCache.has(kind) && Date.now() - loadedAt.get(kind) < 30_000;
function getFeedbackRows(kind, refresh = false) {
  if (!refresh && isWarm(kind)) return Promise.resolve(rowsCache.get(kind));
  if (!refresh && pending.has(kind)) return pending.get(kind);
  const request = (async () => {
    const res = await fetch(`/api/feedback/results/${kind}`, { cache: 'no-store' });
    const rows = await res.json();
    if (!res.ok) throw new Error(rows.message);
    rowsCache.set(kind, rows);
    loadedAt.set(kind, Date.now());
    return rows;
  })();
  pending.set(kind, request);
  return request.finally(() => {
    if (pending.get(kind) === request) pending.delete(kind);
  });
}

function Stars({ average }) {
  return Array.from({ length: 5 }, (_, index) => (
    <span key={index} className={'feedback-star' + (average >= index + 0.75 ? ' is-filled' : '')} aria-hidden="true">
      ★
    </span>
  ));
}

function ClubRatings({ rows, onDetails }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const needle = query.trim().toLocaleLowerCase();
  return (
    <section className="student-feedback-section">
      <h2>Club ratings</h2>
      <div className="club-feedback-filters">
        <label>
          Search clubs
          <input
            type="search"
            className="club-feedback-search"
            placeholder="Type a club name"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </label>
        <label>
          Filter
          <select className="club-feedback-filter" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">All clubs</option>
            <option value="rated">Rated clubs</option>
            <option value="unrated">Not rated yet</option>
          </select>
        </label>
      </div>
      <div className="club-feedback-grid">
        {rows.length ? (
          rows.map((row, index) => {
            const average = Number(row.average) || 0;
            const name = String(row.title ?? '').toLowerCase();
            const rated = row.count > 0;
            const hidden = !(name.includes(needle) && (filter === 'rated' ? rated : filter === 'unrated' ? !rated : true));
            return (
              <article key={index} className="club-feedback-card" data-club-name={name} data-has-responses={String(rated)} hidden={hidden}>
                <div className="club-feedback-card-main">
                  <div>
                    <h4>{row.title}</h4>
                    <div className="club-feedback-rating" aria-label={`Average ${average.toFixed(2)} out of 5`}>
                      <Stars average={average} />
                      <span>{row.count ? `${average.toFixed(2)} / 5` : 'Not rated yet'}</span>
                    </div>
                    <p>{plural(row.count, 'response')}</p>
                  </div>
                  <button className="club-feedback-detail-button" type="button" data-club-index={index} onClick={() => onDetails(row)}>
                    Details
                  </button>
                </div>
              </article>
            );
          })
        ) : (
          <p>No clubs found.</p>
        )}
      </div>
    </section>
  );
}

function UniversityResults({ rows }) {
  return (
    <section className="student-feedback-section">
      <h2>{'MIU polls & evaluations'}</h2>
      <div className="miu-feedback-grid">
        {rows.length ? (
          rows.map((row, index) => (
            <article key={index} className="miu-feedback-card">
              <div className="miu-feedback-card-heading">
                <h3>{row.title}</h3>
                <span>{row.interaction === 'poll' ? 'POLL' : 'EVALUATION'}</span>
              </div>
              <p className="miu-feedback-question">{row.question}</p>
              <p className="miu-feedback-count">
                {plural(row.count, 'response')}
                {row.average == null ? '' : ` · Average: ${row.average.toFixed(2)} / 5`}
              </p>
              {row.counts.map((option, optionIndex) => (
                <div key={optionIndex} className="miu-feedback-option">
                  <span>{option.option}</span>
                  <strong>{plural(option.count, 'vote')}</strong>
                </div>
              ))}
              {row.interaction === 'evaluation' ? (
                <details>
                  <summary>View individual evaluations</summary>
                  {row.responses.length ? (
                    row.responses.map((item, itemIndex) => (
                      <p key={itemIndex}>
                        <strong>{item.value} / 5</strong>
                        {item.comment ? ` — ${item.comment}` : ''}
                      </p>
                    ))
                  ) : (
                    <p>No responses yet.</p>
                  )}
                </details>
              ) : null}
            </article>
          ))
        ) : (
          <p>No feedback items yet.</p>
        )}
      </div>
    </section>
  );
}

function ResultsView({ kinds, version }) {
  const [state, setState] = useState(() => ({ loading: !kinds.every(isWarm), sections: null, error: '' }));
  const [detail, setDetail] = useState(null);
  const dialogRef = useRef(null);
  useEffect(() => {
    let active = true;
    const refresh = version > 0;
    if (refresh)
      kinds.forEach(kind => {
        rowsCache.delete(kind);
        loadedAt.delete(kind);
      });
    if (!kinds.every(isWarm)) setState(previous => ({ ...previous, loading: true }));
    (async () => {
      try {
        const keys = [];
        const sections = await Promise.all(
          kinds.map(async kind => {
            const rows = await getFeedbackRows(kind, refresh);
            keys.push(...rows.flatMap(row => (row.responses || []).map(item => `${kind}:${row.id}:${item.email}:${item.updatedAt || ''}`)));
            return { kind, rows };
          })
        );
        if (!active) return;
        setState({ loading: false, sections, error: '' });
        window.dashboardUnread?.update('studentFeedback', keys);
      } catch (error) {
        if (active) setState({ loading: false, sections: null, error: error.message || 'Could not load feedback.' });
      }
    })();
    return () => {
      active = false;
    };
  }, [kinds, version]);
  useEffect(() => {
    if (detail && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [detail]);
  const row = detail?.row;
  if (state.loading) return 'Loading…';
  if (state.error) return state.error;
  if (!state.sections) return null;
  return (
    <>
      {state.sections.map(({ kind, rows }) =>
        kind === 'club' ? (
          <ClubRatings key={kind + version} rows={rows} onDetails={picked => setDetail({ row: picked, opened: Date.now() })} />
        ) : (
          <UniversityResults key={kind + version} rows={rows} />
        )
      )}
      <dialog
        ref={dialogRef}
        className="club-feedback-dialog"
        aria-label="Club rating details"
        onClick={event => {
          if (event.target === dialogRef.current) dialogRef.current.close();
        }}
      >
        {row ? (
          <>
            <div className="club-feedback-dialog-heading">
              <h3>{row.title} details</h3>
              <button
                type="button"
                className="club-feedback-dialog-close"
                aria-label="Close details"
                onClick={() => dialogRef.current?.close()}
              >
                ×
              </button>
            </div>
            <p>
              {plural(row.count, 'response')}
              {row.average == null ? '' : ` · Average ${row.average.toFixed(2)} / 5`}
            </p>
            <div className="club-feedback-dialog-responses">
              {row.responses?.length ? (
                row.responses.map((item, index) => (
                  <article key={index} className="club-feedback-response">
                    <strong>
                      {item.email || 'Student'} · {item.value} / 5
                    </strong>
                    {item.comment ? <p>{item.comment}</p> : <p>No comment left.</p>}
                  </article>
                ))
              ) : (
                <p>No responses yet.</p>
              )}
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}

// Fills #studentFeedbackResults on committee dashboards (inside .committee-sidebar pages).
export function FeedbackReview() {
  const [kinds, setKinds] = useState(null);
  const [version, setVersion] = useState(0);
  const [started, setStarted] = useState(false);
  const cleared = useRef(false);
  const target = useMemo(() => (typeof document === 'undefined' ? null : document.getElementById('studentFeedbackResults')), []);
  useEffect(ensureFeedbackStyle, []);
  useEffect(() => {
    if (!target || !document.querySelector('.committee-sidebar') || !document.getElementById('studentFeedbackPanel')) return undefined;
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/feedback/access', { cache: 'no-store', siteStartupNonBlocking: true });
        if (!response.ok) return;
        const access = await response.json();
        if (!active || (!access.club && !access.university)) return;
        setKinds([...(access.club ? ['club'] : []), ...(access.university ? ['university'] : [])]);
        const start = () => {
          if (active) setStarted(true);
        };
        if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(start);
        else start();
      } catch {
        /* Public pages remain available when session checks fail. */
      }
    })();
    return () => {
      active = false;
    };
  }, [target]);
  useEffect(() => {
    if (!kinds) return undefined;
    const button = document.getElementById('refreshStudentFeedbackBtn');
    const refresh = () => {
      setStarted(true);
      setVersion(value => value + 1);
    };
    button?.addEventListener('click', refresh);
    return () => button?.removeEventListener('click', refresh);
  }, [kinds]);
  if (!kinds || !started || !target) return null;
  // The server-rendered "Loading feedback…" goes once, before React draws into the panel.
  if (!cleared.current) {
    cleared.current = true;
    target.replaceChildren();
  }
  return createPortal(<ResultsView kinds={kinds} version={version} />, target);
}
