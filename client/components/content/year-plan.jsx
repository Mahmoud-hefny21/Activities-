// The club's year plan: the Excel template, the upload and what is on the club calendar.
// Uploads go to review; the Dean's approval publishes them.
import { plural, shortDate } from '../../lib/helpers.js';
import { useEffect, useState } from 'react';
import { fileToDataUrl } from './content-studio.jsx';
import { confirmAction } from '../shared/site-dialog.jsx';

const STAGES = {
  pending_supervisor: 'the Faculty Advisor',
  pending_pr: 'Public Relations',
  pending_english: 'the English Department',
  pending_dean: 'the Dean of Student Life'
};

// What happened to the last upload: [tone, title, text], or nothing once it is on the calendar.
function reviewState(request) {
  if (!request || request.status === 'published') return null;
  if (STAGES[request.status])
    return ['is-waiting', `Waiting for ${STAGES[request.status]}`, request.count === 1 ? '1 activity' : `${request.count} activities`];
  if (request.status === 'changes_requested')
    return ['is-changes', 'Changes requested', `${request.notice ? `${request.notice} ` : ''}Fix the Excel sheet and upload it again.`];
  if (request.status === 'rejected') return ['is-rejected', 'Plan rejected', request.notice || ''];
  return null;
}

export function YearPlanPanel() {
  const [plan, setPlan] = useState(null);
  const [status, setStatus] = useState({ text: 'Loading…', error: false });
  const [skipped, setSkipped] = useState([]);
  const say = (text, error = false) => setStatus({ text, error });

  const load = () =>
    fetch('/api/club/year-plan', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.message);
        setPlan(result);
        say('');
      })
      .catch(error => say(error.message || 'Could not load the year plan. Try again.', true));
  useEffect(() => {
    void load();
  }, []);

  async function upload(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return say('The Excel file must be 5 MB or smaller.', true);
    say('Uploading your plan…');
    setSkipped([]);
    try {
      const response = await fetch('/api/club/year-plan', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file: await fileToDataUrl(file) })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return say(result.message || 'Could not upload the plan. Try again.', true);
      setPlan(current => ({ ...current, request: result.request }));
      say(`Plan sent for approval.${result.skipped?.length ? ` ${plural(result.skipped.length, 'row')} skipped:` : ''}`);
      setSkipped(result.skipped || []);
    } catch {
      say('Could not upload the plan. Check your connection and try again.', true);
    }
  }
  async function clear() {
    if (!(await confirmAction('Remove the approved year plan from your club calendar?'))) return;
    try {
      const response = await fetch('/api/club/year-plan', { method: 'DELETE' });
      if (!response.ok) return say('Could not remove the plan. Try again.', true);
      setSkipped([]);
      await load();
    } catch {
      say('Could not remove the plan. Check your connection and try again.', true);
    }
  }

  const review = reviewState(plan?.request);
  const inReview = review?.[0] === 'is-waiting';
  const entries = plan?.entries || [];
  return (
    <div className="year-plan-panel" id="yearPlanPanel">
      {plan && (
        <>
          {review && (
            <div className={'year-plan-review ' + review[0]}>
              <strong>{review[1]}</strong>
              {review[2] && <span>{review[2]}</span>}
            </div>
          )}
          <div className="year-plan-steps">
            <section className="panel">
              <span className="year-plan-number" aria-hidden="true">
                1
              </span>
              <div>
                <h2>Fill in the template</h2>
                <p className="meta">One event per row.</p>
              </div>
              <a className="secondary-btn" href="/api/club/year-plan/template" download="">
                Download template
              </a>
            </section>
            <section className="panel">
              <span className="year-plan-number" aria-hidden="true">
                2
              </span>
              <div>
                <h2>Upload it</h2>
                <p className="meta">Excel, up to 5 MB.</p>
              </div>
              <label className={'primary-btn year-plan-upload' + (inReview ? ' is-disabled' : '')}>
                <input
                  id="yearPlanFile"
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="visually-hidden"
                  disabled={inReview}
                  onChange={upload}
                />
                Upload Excel plan
              </label>
            </section>
          </div>
        </>
      )}
      <p id="yearPlanStatus" className={'admin-feedback' + (status.error ? ' is-error' : '')} role="status" aria-live="polite">
        {status.text}
      </p>
      {skipped.length > 0 && (
        <ul id="yearPlanSkipped" className="year-plan-skipped">
          {skipped.slice(0, 20).map(({ row, reason }, index) => (
            <li key={index}>{`Row ${row}: ${reason}`}</li>
          ))}
        </ul>
      )}
      {plan && (
        <section className="panel year-plan-calendar">
          <div className="year-plan-heading">
            <h2>On your club calendar{entries.length > 0 && <span className="year-plan-count">{entries.length}</span>}</h2>
            {plan.updatedAt && entries.length > 0 && <span className="meta">{`Approved ${shortDate(plan.updatedAt)}`}</span>}
            {entries.length > 0 && (
              <button id="yearPlanClear" className="secondary-btn" type="button" onClick={clear}>
                Remove from calendar
              </button>
            )}
          </div>
          {entries.length ? (
            <ol className="year-plan-list">
              {entries.map(entry => (
                <li key={entry.id ?? entry.date + entry.title}>
                  <time dateTime={entry.date}>{shortDate(entry.date)}</time>
                  <div>
                    <strong>{entry.title}</strong>
                    {entry.description && <p>{entry.description}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="year-plan-empty">No approved year plan yet.</p>
          )}
        </section>
      )}
    </div>
  );
}
