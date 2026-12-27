// The club content studio shared by the Event, Feed, Sponsor, Booth and Entry Permit forms and the
// "All content" hub (React port of content-studio.js, content-studio-summary.js and date-time-picker.js).
// Each form page assigns its own content type; the user never picks one.
// Form fields stay plain (uncontrolled) inputs: a page's collect(form) reads them, fill(form, item)
// writes them, reset() clears the page's own extras (uploaded media, rows).
import { useEffect, useRef, useState } from 'react';
import { toWebp } from '../../lib/webp.js';
import { localInputValue, publishTime } from '../../lib/publish-time.js';
import { FeedMedia, siteTime } from './public-content.jsx';
import { SiteHead } from '../shared/page-head.jsx';
import { CollaboratorPicker, CollaboratorStatuses } from './collaboration.jsx';
import { activeComment, plainWords } from '../../lib/helpers.js';
import { clubCan } from '../../lib/club-access.js';
import { confirmAction } from '../shared/site-dialog.jsx';
import REQUIRED from '../../../services/content/required-fields.json';

const REVIEWERS = {
  pr: 'Public Relations',
  english: 'English Department',
  security: 'Security Office',
  dean: 'Dean of Student Life',
  supervisor: 'Faculty Advisor'
};
const TYPE_LABELS = {
  event: 'Event',
  feed: 'Feed',
  sponsor: 'Sponsor',
  booth: 'Booth',
  entry_permit: 'Entry Permit',
  year_plan: 'Year plan'
};
const EDITABLE = ['draft', 'changes_requested', 'rejected'];
const MODULES = [
  ['event', 'event-form', 'Events'],
  ['feed', 'feed-form', 'Feed'],
  ['sponsor', 'sponsor-form', 'Sponsors'],
  ['booth', 'booth-form', 'Booths'],
  [null, 'club-content', 'All content']
];
const GROUPS = [
  { key: 'action', label: 'Needs your action', test: (status, item) => EDITABLE.includes(status) || (item ? needsNewTime(item) : false) },
  { key: 'review', label: 'In review', test: status => status.startsWith('pending_') },
  { key: 'scheduled', label: 'Approved & scheduled', test: status => status === 'scheduled' },
  { key: 'live', label: 'Published', test: (status, item) => ['published', 'approved'].includes(status) && !(item && needsNewTime(item)) },
  { key: 'all', label: 'All', test: () => true }
];
const PAGE = 6;
// Content that can be scheduled: it goes live on approval, or at the chosen time if that is later.
const SCHEDULABLE = ['event', 'feed', 'sponsor', 'booth'];
// Content that can be published together with other clubs.
const COLLABORATIVE = ['event', 'feed'];

export const fileToDataUrl = async file => {
  const upload = await toWebp(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(upload);
  });
};

// Plain text fields by payload key → input id.
export const readFields = (form, fields) => Object.fromEntries(Object.entries(fields).map(([key, id]) => [key, form.elements[id].value]));
export const writeFields = (form, fields, item, defaults = {}) =>
  Object.entries(fields).forEach(([key, id]) => {
    form.elements[id].value = item[key] || defaults[key] || '';
  });

function contentMeta(item) {
  if (item.type === 'sponsor') return [item.sponsorCompany, item.sponsorType, item.sponsorAmount].filter(Boolean).join(' · ');
  if (item.type === 'booth') return [item.boothLocation, item.boothSize, item.boothOpenDate].filter(Boolean).join(' · ');
  if (item.type === 'feed') return [item.date, siteTime(item.time)].filter(Boolean).join(' · ');
  return [item.date, [item.time, item.endTime].filter(Boolean).map(siteTime).join(' – '), item.location].filter(Boolean).join(' · ');
}

// The opener of a date or time input's native picker (also Alt+ArrowDown in the field).
export function openPicker(input) {
  if (!input) return;
  try {
    if (typeof input.showPicker === 'function') input.showPicker();
    else {
      input.focus();
      input.click();
    }
  } catch {
    input.focus();
    input.click();
  }
}
const PICKER_ICONS = {
  date: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2"></rect>
      <path d="M7.5 3.5v3M16.5 3.5v3M3.5 9.5h17M8 13h.01M12 13h.01M16 13h.01M8 16.5h.01M12 16.5h.01"></path>
    </svg>
  ),
  time: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5"></circle>
      <path d="M12 7v5l3.5 2"></path>
    </svg>
  )
};
export const PickerIcon = ({ kind }) => PICKER_ICONS[kind];

// A date or time input with its calendar/clock button, as date-time-picker.js built it.
export function PickerInput({ id, type = 'date', label, ...props }) {
  const ref = useRef(null);
  return (
    <div className="date-time-picker">
      <input
        ref={ref}
        id={id}
        type={type}
        {...props}
        onKeyDown={event => {
          if (event.altKey && event.key === 'ArrowDown') {
            event.preventDefault();
            openPicker(ref.current);
          }
        }}
      />
      <button
        type="button"
        data-open-picker={id}
        aria-label={`Choose ${type}${label ? ` for ${label}` : ''}`}
        title={`Choose ${type}`}
        data-picker-ready="true"
        onClick={() => openPicker(ref.current)}
      >
        {PICKER_ICONS[type]}
      </button>
    </div>
  );
}

function PermitItems({ item }) {
  if (item.type !== 'entry_permit' || !Array.isArray(item.permitItems) || !item.permitItems.length) return null;
  return (
    <div className="entry-permit-table-wrap content-card-permit-items">
      <table className="entry-permit-table">
        <thead>
          <tr>
            <th>Qty</th>
            <th>Number / ID</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody>
          {item.permitItems.map((row, index) => (
            <tr key={index}>
              <td data-label="Quantity">{row.quantity}</td>
              <td data-label="Number / ID">{row.number}</td>
              <td data-label="Details">{row.details}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Approved, but the publication time chosen by the club passed before the final approval: it waits for a new time.
const needsNewTime = item =>
  item.status === 'approved' && ['event', 'feed'].includes(item.type) && Boolean(item.publishAt) && !item.publishedAt;

function RescheduleForm({ item, actions }) {
  const [at, setAt] = useState('');
  return (
    <div className="content-reschedule" role="group" aria-label="Choose a new publication time">
      <p className="meta">{`Approved, but the time you chose (${publishTime(item.publishAt)}) passed before approval. It stays hidden until you pick a new time.`}</p>
      <label htmlFor={`rescheduleAt${item.id}`}>
        New publication date and time
        <input
          id={`rescheduleAt${item.id}`}
          type="datetime-local"
          value={at}
          min={localInputValue(new Date())}
          onChange={event => setAt(event.target.value)}
        />
      </label>
      <div className="content-task-actions">
        <button type="button" className="mini-btn" disabled={!at} onClick={() => actions.reschedule(item.id, new Date(at).toISOString())}>
          Schedule it
        </button>
        <button type="button" className="mini-btn" onClick={() => actions.reschedule(item.id, null)}>
          Publish now
        </button>
      </div>
    </div>
  );
}

// An approved event stays off the website while the club still owes the report of an earlier event.
const waitsForReport = item =>
  item.type === 'event' && item.status === 'scheduled' && (!item.publishAt || new Date(item.publishAt).getTime() <= Date.now());
function ContentCard({ item, role, heads, hidden, actions }) {
  const comment = activeComment(item);
  const image = item.type === 'sponsor' ? item.sponsorLogo || '' : item.image || '';
  const label = TYPE_LABELS[item.type] || item.type;
  const editable = EDITABLE.includes(item.status);
  return (
    <article className="content-card" hidden={hidden}>
      {image ? (
        <FeedMedia source={image} title={item.title} className="content-card-media" />
      ) : (
        <div className="content-card-type" aria-hidden="true">
          {label}
        </div>
      )}
      <div className="content-card-body">
        <strong>{item.title}</strong>
        <div className="meta">
          <span className={`type-badge type-${item.type}`}>{label}</span>
          {contentMeta(item) || 'no details'}
        </div>
        <PermitItems item={item} />
        <div>
          <span className={`status-badge status-${item.status}`} title="Request status">
            {waitsForReport(item)
              ? 'Approved · waiting for your event report'
              : item.status === 'scheduled'
                ? 'Approved & scheduled'
                : needsNewTime(item)
                  ? 'Approved · needs a new time'
                  : plainWords(item.status)}
          </span>
        </div>
        <CollaboratorStatuses collaborators={item.collaborators} />
        {needsNewTime(item) && <RescheduleForm item={item} actions={actions} />}
        {waitsForReport(item) && (
          <p className="meta content-report-wait">
            Waiting for your last event’s report. <a href="/pages/post-event-reports.html">Open reports</a>
          </p>
        )}
        {item.publishAt && !waitsForReport(item) && !['published', 'approved', 'deleted'].includes(item.status) && (
          <p className="meta content-publish-time">{`${item.status === 'scheduled' ? 'Goes live' : 'Requested publication'}: ${publishTime(item.publishAt)}`}</p>
        )}
        {item.clubNotice && (
          <details className="content-review-update">
            <summary title="Open the full review update">Review update</summary>
            <p>{window.MiuUI.facultyAdvisorText(item.clubNotice)}</p>
          </details>
        )}
        {comment && (
          <section className="review-comments u-gap-above">
            <strong>Active comment</strong>
            <p className="meta">
              <strong>{`${REVIEWERS[comment.role]}:`}</strong>
              {` ${comment.text}`}
            </p>
          </section>
        )}
        <div className="content-task-actions">
          {item.workflow ? (
            item.canDelete ||
            (role !== 'head' && ['event', 'feed'].includes(item.type) && ['published', 'scheduled', 'approved'].includes(item.status)) ? (
              <button className="mini-btn" data-delete={item.id} onClick={() => actions.remove(item.id)}>
                Delete
              </button>
            ) : null
          ) : role === 'head' ? (
            <a className="mini-btn" href={`/pages/${item.type.replace('_', '-')}-form.html?edit=${Number(item.id)}`}>
              Open assigned task
            </a>
          ) : (
            <>
              {editable && (
                <>
                  <button className="mini-btn" data-edit={item.id} onClick={() => actions.edit(item.id)}>
                    Edit
                  </button>
                  <button className="mini-btn" data-submit={item.id} onClick={() => actions.submit(item.id)}>
                    Submit
                  </button>
                </>
              )}
              {item.status !== 'deleted' && (
                <button className="mini-btn" data-delete={item.id} onClick={() => actions.remove(item.id)}>
                  Delete
                </button>
              )}
              {item.type !== 'entry_permit' && role === 'president' && (
                <label className="content-task-assignment">
                  Assigned head{' '}
                  <select
                    key={item.assignedHeadEmail || ''}
                    data-assign-content={Number(item.id)}
                    data-saved-value={item.assignedHeadEmail || ''}
                    defaultValue={item.assignedHeadEmail || ''}
                    disabled={!editable}
                    onChange={event => actions.assign(Number(item.id), event.currentTarget)}
                  >
                    <option value="">Not assigned</option>
                    {heads.map(head => (
                      <option key={head.email} value={head.email}>{`${head.committee} · ${head.email}`}</option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}

// "All content" hub: status chips above the list and a "Show more" button below it.
function SummaryList({ items, render }) {
  const [active, setActive] = useState('all');
  const [limit, setLimit] = useState(PAGE);
  const cards = Array.isArray(items) ? items : [];
  const group = GROUPS.find(entry => entry.key === active);
  let shown = 0;
  const hidden = cards.map(item => {
    const matches = group.test(item.status, item);
    const hide = !matches || shown >= limit;
    if (matches) shown += 1;
    return hide;
  });
  const remaining = shown - Math.min(shown, limit);
  return (
    <>
      <div className="content-status-bar" role="group" aria-label="Filter your content by status" hidden={!cards.length}>
        {GROUPS.filter(entry => entry.key !== 'scheduled' || cards.some(item => item.status === 'scheduled')).map(entry => (
          <button
            key={entry.key}
            type="button"
            className={`content-status-chip is-${entry.key}${entry.key === active ? ' is-active' : ''}`}
            aria-pressed={String(entry.key === active)}
            onClick={() => {
              setActive(entry.key);
              setLimit(PAGE);
            }}
          >{`${entry.label} · ${cards.filter(item => entry.test(item.status, item)).length}`}</button>
        ))}
      </div>
      {render(hidden)}
      <button
        type="button"
        className="secondary-btn content-show-more"
        hidden={remaining <= 0}
        onClick={() => setLimit(value => value + PAGE)}
      >{`Show ${Math.min(remaining, PAGE)} more (${remaining} hidden)`}</button>
    </>
  );
}

// The <head> of the content forms. styles: the form's own stylesheets; scripts: its extra scripts.
export const StudioHead = ({ title, styles = ['pages/content-form'], scripts = [] }) => (
  <SiteHead
    title={`${title} · MIU Activities`}
    styles={['pages/content-studio', ...styles, 'modal-controls']}
    scripts={['feed-media', ...scripts]}
  />
);

export function ContentStudio({
  type = null,
  pageTitle,
  label,
  formTitle,
  listTitle,
  collect,
  fill,
  reset,
  formNote,
  feedbackProps,
  panels,
  after,
  summary = false,
  children
}) {
  const page = useRef(null);
  page.current = { collect, fill, reset };
  const formRef = useRef(null);
  const state = useRef({ role: '', editing: null, saving: false });
  const [session, setSession] = useState({ message: '', ready: false, role: '', club: '' });
  const [heads, setHeads] = useState([]);
  const [items, setItems] = useState(null);
  const [title, setTitle] = useState(formTitle);
  const [feedback, setFeedback] = useState('');
  const [assigned, setAssigned] = useState('');
  const [formOpen, setFormOpen] = useState(true);
  const [block, setBlock] = useState(null);
  const [publishLater, setPublishLater] = useState(false);
  const [publishAt, setPublishAt] = useState('');
  const [collaborators, setCollaborators] = useState([]);
  const role = session.role;

  async function clubContent(fallback) {
    const response = await fetch('/api/club/content');
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || fallback);
    return data;
  }
  async function loadContent() {
    try {
      const data = await clubContent('Could not load');
      setItems(type ? data.filter(item => item.type === type) : data);
    } catch (error) {
      setItems(error.message);
    }
  }
  // The saved invitations only keep club names; fetch the logos so the picker shows them again.
  async function withLogos(saved) {
    if (!Array.isArray(saved) || !saved.length) return [];
    let known = [];
    try {
      known = await (await fetch('/api/club/collaboration/clubs', { cache: 'no-store' })).json();
    } catch {
      /* names alone are enough */
    }
    return saved.map(entry => ({
      id: entry.clubId,
      name: entry.clubName,
      image: known.find(club => club.id === entry.clubId)?.image || ''
    }));
  }
  async function reschedule(id, at) {
    setFeedback('');
    try {
      const response = await fetch(`/api/club/content/${id}/reschedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishAt: at })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not reschedule this content.');
      setFeedback(result.status === 'scheduled' ? 'Scheduled. It goes live at the new time.' : 'Published.');
      await loadContent();
    } catch (error) {
      setFeedback(error.message);
    }
  }
  async function startEdit(id) {
    try {
      const item = (await clubContent('Could not load this content.')).find(entry => entry.id === id);
      if (!item || (type && item.type !== type)) throw new Error('This content could not be found.');
      if (item.workflow) {
        window.location.assign(`/pages/workflow.html?kind=content&id=${Number(item.id)}`);
        return;
      }
      // "All content" has no form of its own.
      if (!type) {
        window.location.assign(`/pages/${item.type.replace('_', '-')}-form.html?edit=${Number(item.id)}`);
        return;
      }
      state.current.editing = id;
      setAssigned(item.assignedHeadEmail || '');
      setPublishLater(Boolean(item.publishAt));
      setPublishAt(item.publishAt ? localInputValue(new Date(item.publishAt)) : '');
      setCollaborators(await withLogos(item.collaborators));
      if (state.current.role === 'head') setFormOpen(true);
      setTitle(`Edit ${TYPE_LABELS[item.type] || 'content'}`);
      if (formRef.current) page.current.fill?.(formRef.current, item);
      setFeedback('');
    } catch (error) {
      setFeedback(error.message);
    }
  }
  async function assign(id, select) {
    select.disabled = true;
    try {
      const response = await fetch(`/api/club/content/${id}/assignment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: select.value })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not assign this task.');
      select.dataset.savedValue = select.value;
    } catch (error) {
      window.alert(error.message);
      select.value = select.dataset.savedValue || '';
    } finally {
      select.disabled = false;
    }
  }
  async function remove(id) {
    // Still waiting for its first approval: it leaves the review too. The revision stops it if a reviewer just answered.
    const item = Array.isArray(items) ? items.find(entry => entry.id === id) : null,
      waiting = item?.workflow && item.canDelete;
    if (
      !(await confirmAction(
        waiting
          ? {
              title: `Delete “${item.title || 'this request'}”?`,
              confirm: 'Delete',
              danger: true,
              message: 'It is still waiting for its first approval. It leaves the review and cannot be brought back.'
            }
          : 'Delete this content?'
      ))
    )
      return;
    setFeedback('');
    try {
      const response = await fetch(
        waiting ? `/api/workflow/requests/content/${id}?revision=${item.workflow.revision}` : `/api/club/content/${id}`,
        { method: 'DELETE' }
      );
      const result = response.status === 204 ? {} : await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not delete this content.');
      setFeedback('Deleted successfully.');
      await loadContent();
    } catch (error) {
      setFeedback(error.message);
    }
  }
  function confirmContentSave(result, submit) {
    const status = result?.status;
    if (
      !Number.isSafeInteger(result?.id) ||
      result.id < 1 ||
      (submit ? !(typeof status === 'string' && status.startsWith('pending_')) : status !== 'draft')
    ) {
      throw new Error('Could not confirm this request was saved. Check the content list before trying again.');
    }
  }

  function eventSaveFeedback(submit) {
    return submit ? 'Submitted for review.' : 'Draft saved.';
  }

  async function submitExisting(id) {
    setFeedback('');
    try {
      const item = (await clubContent('Could not load this content.')).find(entry => entry.id === id);
      if (!item) throw new Error('This content could not be found.');
      const response = await fetch(`/api/club/content/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...(item.type === 'event' ? { 'X-Miu-Silent': '1' } : {}) },
        body: JSON.stringify({ ...item, submit: true })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not submit for review.');
      confirmContentSave(result, true);
      setFeedback(item.type === 'event' ? eventSaveFeedback(true) : 'Submitted for review.');
      await loadContent();
    } catch (error) {
      setFeedback(error.message);
    }
  }
  function resetForm() {
    state.current.editing = null;
    setTitle(formTitle);
    formRef.current?.reset();
    setAssigned('');
    setPublishLater(false);
    setPublishAt('');
    setCollaborators([]);
    page.current.reset?.();
    if (state.current.role === 'head') setFormOpen(false);
    setFeedback('');
  }

  async function save(submit) {
    const { block: paused } = state.current;
    if (type === 'event' && !state.current.editing && paused?.blocked === true) {
      setFeedback(paused.message);
      return;
    }
    if (state.current.saving) return;
    state.current.saving = true;
    const controls = [...formRef.current.querySelectorAll('button')];
    controls.forEach(button => {
      button.disabled = true;
    });
    try {
      await performSave(submit);
    } finally {
      state.current.saving = false;
      controls.forEach(button => {
        button.disabled = false;
      });
    }
  }
  async function performSave(submit) {
    const form = formRef.current;
    setFeedback('');
    if (window.validateDataEntryForm && !window.validateDataEntryForm(form)) return;
    const refuse = (message, id) => {
      setFeedback(message);
      const field = document.getElementById(id);
      field?.setCustomValidity(message);
      field?.reportValidity();
      field?.focus();
    };
    const read = id => form.elements[id].value.trim();
    // Before collect(), which uploads the image.
    const missing = submit && REQUIRED[type]?.find(([, , id]) => !read(id));
    if (missing) return refuse(`${missing[1]} is required.`, missing[2]);
    if (type === 'event' && read('timeInput') && read('endTimeInput') && read('endTimeInput') <= read('timeInput'))
      return refuse('End time must be after the start time.', 'endTimeInput');
    let payload;
    try {
      payload = { ...(page.current.collect ? await page.current.collect(form, setFeedback) : {}), submit };
    } catch (error) {
      setFeedback(error.message || 'Could not upload this media. Try again.');
      return;
    }
    if (role === 'president' && type !== 'entry_permit') payload.assignedHeadEmail = assigned;
    if (COLLABORATIVE.includes(type)) payload.collaboratorIds = collaborators.map(club => club.id);
    if (SCHEDULABLE.includes(type)) {
      const at = publishLater ? new Date(publishAt) : null;
      if (publishLater && (!publishAt || Number.isNaN(at.getTime())))
        return refuse('Choose the publication date and time.', 'publishAtInput');
      if (publishLater && at.getTime() <= Date.now()) return refuse('Choose a publication time in the future.', 'publishAtInput');
      payload.publishAt = at ? at.toISOString() : null;
    }
    if (submit && (type === 'event' || type === 'feed') && !String(payload.image || '').trim())
      return refuse(
        type === 'feed'
          ? 'Add an image or video before submitting this post for review.'
          : 'Add an image before submitting this content for review.',
        'imageInput'
      );
    if (submit && type === 'sponsor' && !String(payload.sponsorLogo || '').trim())
      return refuse('Add the company logo before submitting this sponsor for review.', 'sponsorLogoInput');
    const editing = state.current.editing;
    try {
      const response = await fetch(editing ? `/api/club/content/${editing}` : `/api/club/content/${type}`, {
        method: editing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', ...(type === 'event' ? { 'X-Miu-Silent': '1' } : {}) },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Not saved. Try again.');
      confirmContentSave(result, submit);
      const saved =
        type === 'event'
          ? eventSaveFeedback(submit)
          : !submit
            ? 'Saved as draft.'
            : {
                pending_supervisor: 'Submitted to your Faculty Advisor for approval.',
                pending_english: 'Resubmitted to English Department.',
                pending_security: 'Resubmitted to Security Office.',
                pending_dean: 'Resubmitted to the Dean of Student Life.',
                pending_pr: 'Submitted to Public Relations.'
              }[result.status] || 'Submitted for review.';
      resetForm();
      setFeedback(saved);
      if (state.current.role === 'head' && submit) {
        window.location.assign('/pages/club-content.html');
        return;
      }
      await loadContent();
    } catch (error) {
      setFeedback(error.message);
    }
  }

  useEffect(() => {
    let live = true;
    const embed = new URLSearchParams(window.location.search).get('embed') === '1';
    if (embed) document.body.classList.add('embed');
    let access;
    (async () => {
      let club, rights;
      try {
        const data = await (await fetch('/api/club-auth/session')).json();
        club = data.club;
        rights = club?.contentTypes;
        // A head given permissions manages those kinds of content; the others stay tasks assigned to them.
        const types = club?.canManageContent || !club?.contentTypes?.length ? null : club.contentTypes;
        const manages = Boolean(types && (type ? types.includes(type) : types.some(kind => kind !== 'entry_permit')));
        const refusal =
          !data.authenticated || !club
            ? 'Sign in as a club president or head to manage content.'
            : !['president', 'head'].includes(club.role) && !club.canManageContent
              ? 'This account is for a committee dashboard. Open the right dashboard instead.'
              : type === 'entry_permit' && !clubCan(club, 'entry_permits')
                ? 'Only the club president or vice president can create or manage Entry Permits.'
                : club.role === 'head' && !club.canManageContent && !manages && club.hasAssignedContent !== true
                  ? 'No tasks for you.'
                  : '';
        // The vice president has every president tool here (assigning heads, year plan, entry permits). The Head of
        // Media works like them on content ("manager"); other heads see only the tasks assigned to them.
        if (club?.role === 'vice_president') club = { ...club, role: 'president' };
        if ((club?.canManageContent || manages) && club.role !== 'president') club = { ...club, role: 'manager', types };
        if (refusal) {
          if (live) setSession(current => ({ ...current, message: refusal }));
          return;
        }
        if (club.role === 'president') {
          const response = await fetch('/api/club/heads');
          if (response.ok) {
            const list = await response.json();
            if (live) setHeads(list);
          }
        }
      } catch {
        if (live) setSession(current => ({ ...current, message: 'Could not check your session.' }));
        return;
      }
      // New events are approved as usual but go live only after the reports of completed events are approved. The notice
      // is above the form, so the form waits for it (a second at most) and does not move down later.
      const blocked =
        type !== 'event' && type !== null
          ? null
          : fetch('/api/post-event-reports/block-status', { cache: 'no-store' })
              .then(response => (response.ok ? response.json() : null))
              .then(result => {
                if (live && result) setBlock(result);
              })
              .catch(() => {
                /* The server still enforces the rule. */
              });
      await Promise.race([
        blocked,
        new Promise(resolve => {
          setTimeout(resolve, 1000);
        })
      ]);
      if (!live) return;
      state.current.role = club.role;
      setSession({ message: '', ready: true, role: club.role, club: club.name, types: club.types, permissions: club.permissions });
      if (club.role === 'head') setFormOpen(false);
      // A permission taken back while the page is open: read the page again without it. A new one never interrupts work.
      if (club.role !== 'president')
        access = setInterval(async () => {
          const now =
            document.visibilityState === 'visible' &&
            (await fetch('/api/club-auth/session', { cache: 'no-store' })
              .then(response => (response.ok ? response.json() : null))
              .catch(() => null));
          if (live && now && rights?.includes(type) && !now.club?.contentTypes?.includes(type)) window.location.reload();
        }, 15000);
      await loadContent();
      const requested = Number(new URLSearchParams(window.location.search).get('edit'));
      if (live && type && requested > 0) await startEdit(requested);
    })();
    return () => {
      live = false;
      clearInterval(access);
      if (embed) document.body.classList.remove('embed');
    };
  }, []);

  const actions = { edit: startEdit, submit: submitExisting, remove, assign, reschedule };
  const isPublished = item => ['published', 'approved'].includes(item.status) && !needsNewTime(item);
  const roleFor = item => (session.types && !session.types.includes(item.type) ? 'head' : role);
  const cards = hidden => {
    if (typeof items === 'string')
      return (
        <div className="content-list" id="contentList">
          {items}
        </div>
      );
    if (!Array.isArray(items)) return <div className="content-list" id="contentList" />;
    if (!items.length)
      return (
        <div className="content-list" id="contentList">
          <p>{role === 'head' ? 'No tasks for you.' : 'No content yet.'}</p>
        </div>
      );
    if (summary) {
      return (
        <div className="content-list" id="contentList">
          {items.map((item, index) => (
            <ContentCard key={item.id} item={item} role={roleFor(item)} heads={heads} hidden={hidden?.[index]} actions={actions} />
          ))}
        </div>
      );
    }
    const activeItems = items.filter(item => !isPublished(item));
    const publishedItems = items.filter(isPublished);
    return (
      <div className="content-list" id="contentList">
        {activeItems.map(item => (
          <ContentCard key={item.id} item={item} role={roleFor(item)} heads={heads} actions={actions} />
        ))}
        {publishedItems.length > 0 && (
          <details className="content-published-collapse">
            <summary>{`Published (${publishedItems.length})`}</summary>
            <div className="content-published-list">
              {publishedItems.map(item => (
                <ContentCard key={item.id} item={item} role={roleFor(item)} heads={heads} actions={actions} />
              ))}
            </div>
          </details>
        )}
      </div>
    );
  };
  const studioTitle = !session.ready
    ? pageTitle
    : role === 'head'
      ? `${session.club} · Assigned content`
      : `${session.club} — ${pageTitle}`;
  return (
    <>
      <h1 className="visually-hidden">{pageTitle}</h1>
      <section className="committee-card">
        <div className="committee-top">
          <div>
            <div className="committee-label">{label}</div>
            <h2 id="studioTitle">{studioTitle}</h2>
          </div>
          <div className="top-actions">
            <a className="secondary-btn page-back-control" href="/" data-history-back="">
              Back
            </a>
          </div>
        </div>{' '}
        {type && (
          <nav className={'module-nav' + (role === 'head' ? ' hidden' : '')} aria-label="Content modules">
            {MODULES.filter(([key]) => !key || !session.types || session.types.includes(key)).map(([key, file, text]) => (
              <a key={file} href={`/pages/${file}.html`} className={key === type ? 'is-active' : undefined}>
                {text}
              </a>
            ))}
          </nav>
        )}{' '}
        <p id="sessionMessage">{session.message}</p>{' '}
        {block?.blocked && (
          <div className="post-event-block-banner" role="alert">
            <strong>Your new events are waiting for a report</strong>
            <p>{block.message}</p>
            <ul>
              {block.pendingReports.map((pending, index) => (
                <li key={index}>
                  <a href={pending.link}>{`${pending.title} — ${pending.statusLabel}`}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="content-layout" id="contentLayout" hidden={!session.ready}>
          {panels ? (
            <>
              {panels(role, session)}
              <p id="formFeedback" role="status">
                {feedback}
              </p>
            </>
          ) : (
            <div className={'panel' + (formOpen ? '' : ' hidden')}>
              <h2 id="formTitle">{title}</h2> {formNote}
              <form
                id="contentForm"
                ref={formRef}
                noValidate
                onSubmit={event => {
                  event.preventDefault();
                  void save(false);
                }}
              >
                {typeof children === 'function' ? children(setFeedback) : children}{' '}
                {COLLABORATIVE.includes(type) && role !== 'head' && (
                  <CollaboratorPicker value={collaborators} onChange={setCollaborators} />
                )}{' '}
                {SCHEDULABLE.includes(type) && (
                  <fieldset className="feed-format-choice publish-timing-choice">
                    <legend>Publishing</legend>
                    <label>
                      <input
                        type="radio"
                        name="publishTiming"
                        value="approval"
                        checked={!publishLater}
                        onChange={() => setPublishLater(false)}
                      />
                      <span>
                        <strong>Publish on approval</strong> <small>Goes live once approved</small>
                      </span>
                    </label>
                    <label>
                      <input
                        type="radio"
                        name="publishTiming"
                        value="later"
                        checked={publishLater}
                        onChange={() => setPublishLater(true)}
                      />
                      <span>
                        <strong>Schedule for later</strong> <small>Goes live at chosen time</small>
                      </span>
                    </label>
                    {publishLater && (
                      <label className="publish-timing-time" htmlFor="publishAtInput">
                        Publication date and time
                        <input
                          id="publishAtInput"
                          type="datetime-local"
                          required
                          value={publishAt}
                          min={localInputValue(new Date())}
                          onChange={event => setPublishAt(event.target.value)}
                        />
                        <small>Hidden until then.</small>
                      </label>
                    )}
                  </fieldset>
                )}{' '}
                {role === 'president' && type !== 'entry_permit' && (
                  <label
                    className="content-form-assignment"
                    htmlFor="assignedHeadInput"
                    title={heads.length ? '' : 'Add a committee head to your club before assigning a request.'}
                  >
                    Assigned committee head (optional)
                    <select id="assignedHeadInput" value={assigned} onChange={event => setAssigned(event.target.value)}>
                      <option value="">No committee head selected</option>
                      {heads.map(head => (
                        <option key={head.email} value={head.email}>{`${head.committee} · ${head.email}`}</option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="content-form-actions">
                  <button className="primary-btn" type="submit" name="action" value="draft">
                    Save as draft
                  </button>
                  <button
                    className="secondary-btn"
                    type="button"
                    id="submitReviewBtn"
                    onClick={event => {
                      event.preventDefault();
                      void save(true);
                    }}
                  >
                    Submit for review
                  </button>
                  <button className="secondary-btn" type="button" id="resetFormBtn" onClick={resetForm}>
                    Clear
                  </button>
                </div>
                <p id="formFeedback" {...feedbackProps}>
                  {feedback}
                </p>
              </form>
            </div>
          )}{' '}
          {summary || role === 'head' ? (
            <div className="panel">
              <h2>{type === null && role === 'head' ? 'Assigned tasks' : listTitle}</h2>{' '}
              {summary ? <SummaryList items={items} render={cards} /> : cards()}
            </div>
          ) : (
            <details className="panel content-list-collapse">
              <summary>
                <h2>
                  {listTitle}
                  {Array.isArray(items) && items.length > 0 ? ` (${items.length})` : ''}
                </h2>
              </summary>
              {cards()}
            </details>
          )}
        </div>
        {typeof after === 'function' ? after(session.ready) : after}
      </section>
    </>
  );
}
