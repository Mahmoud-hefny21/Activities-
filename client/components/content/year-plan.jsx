// President-only Excel upload for the club's year plan calendar (React port of year-plan-studio.js).
// Uploads go to review; the Dean's approval publishes them. The server only answers presidents,
// so a failed load keeps the panel hidden.
import { useEffect, useState } from 'react';
import { fileToDataUrl } from './content-studio.jsx';
import { confirmAction } from '../shared/site-dialog.jsx';

const STAGES = { pending_supervisor: 'the Faculty Advisor', pending_pr: 'the PR Department', pending_english: 'the English Department', pending_dean: 'the Dean' };
const formatDate = value => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function describe(plan) {
  const count = plan.entries.length;
  const published = count
    ? `${count} ${count === 1 ? 'activity is' : 'activities are'} on your club calendar${plan.updatedAt ? ` (approved ${formatDate(plan.updatedAt)})` : ''}.`
    : 'No approved year plan on your club calendar yet.';
  const request = plan.request;
  if (!request || request.status === 'published') return published;
  if (STAGES[request.status]) return `${published} Your new plan (${request.count} activities) is waiting for approval from ${STAGES[request.status]}.`;
  if (request.status === 'changes_requested') return `${published} Reviewers asked for changes to your last plan${request.notice ? `: ${request.notice}` : '.'} Fix the Excel sheet and upload it again.`;
  if (request.status === 'rejected') return `${published} Your last plan was rejected${request.notice ? `: ${request.notice}` : '.'}`;
  return published;
}

export function YearPlanPanel({ enabled }) {
  const [plan, setPlan] = useState(null);
  const [status, setStatus] = useState({ text: '', error: false });
  const [skipped, setSkipped] = useState([]);
  const say = (text, error = false) => setStatus({ text, error });

  const load = () => fetch('/api/club/year-plan', { cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .then(result => { if (result) { setPlan(result); say(describe(result)); } })
    .catch(() => {});
  useEffect(() => { if (enabled) void load(); }, [enabled]);

  async function upload(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return say('The Excel file must be 5 MB or smaller.', true);
    say('Uploading your plan…');
    setSkipped([]);
    try {
      const response = await fetch('/api/club/year-plan', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file: await fileToDataUrl(file) }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return say(result.message || 'Could not upload the plan. Try again.', true);
      const next = { ...(plan || { entries: [] }), request: result.request };
      setPlan(next);
      say(`Plan sent for approval. ${describe(next)}${result.skipped?.length ? ` ${result.skipped.length} row(s) were skipped:` : ''}`);
      setSkipped(result.skipped || []);
    } catch {
      say('Could not upload the plan. Check your connection and try again.', true);
    }
  }
  async function clear() {
    if (!await confirmAction('Remove the approved year plan from your club calendar?')) return;
    try {
      const response = await fetch('/api/club/year-plan', { method: 'DELETE' });
      if (!response.ok) return say('Could not remove the plan. Try again.', true);
      setSkipped([]);
      await load();
    } catch {
      say('Could not remove the plan. Check your connection and try again.', true);
    }
  }

  const inReview = Boolean(STAGES[plan?.request?.status]);
  return (
    <div className="panel year-plan-panel" id="yearPlanPanel" hidden={!plan}>
      <h2>Year plan calendar</h2>
      {' '}
      <p className="meta">
        Download the template, fill it in as an Excel sheet with one event per row (
        <strong>Event Name</strong>
        ,
        {' '}
        <strong>Date</strong>
        ,
        {' '}
        <strong>Description</strong>
        ), then upload it here.
      </p>
      {' '}
      <div className="year-plan-actions">
        <a className="secondary-btn" href="/api/club/year-plan/template" download="">Download template</a>
        {' '}
        <label className={'primary-btn year-plan-upload' + (inReview ? ' is-disabled' : '')}>
          {' '}
          <input id="yearPlanFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden disabled={inReview} onChange={upload} />
          Upload Excel plan
        </label>
        {' '}
        <button id="yearPlanClear" className="secondary-btn" type="button" hidden={!plan?.entries.length} onClick={clear}>Remove from calendar</button>
      </div>
      {' '}
      <p id="yearPlanStatus" className={'admin-feedback' + (status.error ? ' is-error' : '')} role="status" aria-live="polite">{status.text}</p>
      {' '}
      <ul id="yearPlanSkipped" className="year-plan-skipped" hidden={!skipped.length}>
        {skipped.slice(0, 20).map(({ row, reason }, index) => <li key={index}>{`Row ${row}: ${reason}`}</li>)}
      </ul>
    </div>
  );
}
