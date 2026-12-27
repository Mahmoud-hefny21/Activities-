// The page at /pages/post-event-reports.html, served by Express (services/platform/react-pages.js) from this file.
import { Fragment, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api as requestJson, dateTime } from '../../lib/helpers.js';
import { toWebp } from '../../lib/webp.js';
import ROLE_NAMES from '../../../services/staff/role-names.json';
import { asset, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <SiteHead title="Post-event reports · MIU Activities" styles={['pages/post-event-reports', 'modal-controls']} />;

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container per-page" data-react-root></main>
      <div id="site-footer"></div>
      <script src="/assets/js/cloudinary-upload.js" defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. Presidents report on finished events;
// the Dean reviews them; Faculty Advisor, PR and English can read them. ?club=&event= opens one report.
export const panel = 'mountPostEventReports';
const MAX_PHOTOS = 12;
const MAX_FEED_MEDIA = 10;
const isVideo = url => /\/video\/upload\//.test(url || '');
const STATUS_CLASS = {
  missing: 'is-required',
  draft: 'is-draft',
  changes_requested: 'is-changes',
  approved: 'is-approved',
  pending_dean: 'is-pending'
};
const CHIPS = [
  ['missing', 'Missing'],
  ['draft', 'Drafts'],
  ['pending_dean', 'Pending Dean of Student Life'],
  ['changes_requested', 'Changes requested'],
  ['approved', 'Fully approved']
];
const HISTORY_LABELS = {
  draft_saved: 'Draft saved',
  submitted: 'Submitted',
  resubmitted: 'Resubmitted',
  approved: 'Approved',
  changes_requested: 'Changes requested'
};
const HISTORY_ROLES = { ...ROLE_NAMES, president: 'Club President', vice_president: 'Club Vice President', head: 'Head of Media' };
const LOADING_REPORTS = 'Loading reports…';
const LOADING_REPORT = 'Loading report…';

const Pill = ({ status, label }) => <span className={`per-pill ${STATUS_CLASS[status] || ''}`}>{label}</span>;
const formatDate = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  return match
    ? new Date(+match[1], +match[2] - 1, +match[3]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : value || '—';
};
const formatTime = dateTime;

const api = (path, options = {}) =>
  requestJson(
    `/api/post-event-reports${path}`,
    { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } },
    'Something went wrong. Please try again.'
  );

async function readFileAsDataUrl(file) {
  const upload = await toWebp(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(upload);
  });
}
async function uploadPhoto(file) {
  try {
    return await window.uploadImageToCloudinary(file, 'eventReport');
  } catch (error) {
    // Without Cloudinary the server accepts small images directly.
    if (!/not configured/i.test(error.message)) throw error;
    if (file.size > 1.5 * 1024 * 1024) throw new Error('Photo storage is not configured; choose images up to 1.5 MB.');
    return { url: await readFileAsDataUrl(file) };
  }
}

function PhotoGrid({ photos, onOpen, onRemove }) {
  if (!photos.length) return <p className="per-muted">No photos added yet.</p>;
  return (
    <ul className="per-photos">
      {photos.map((photo, index) => (
        <li key={index}>
          <button type="button" className="per-photo" aria-label={`Open photo ${index + 1}`} onClick={() => onOpen(photo.url)}>
            <img src={photo.url} alt={`Event photo ${index + 1}`} loading="lazy" />
          </button>
          {onRemove && (
            <button type="button" className="per-photo-remove" aria-label={`Remove photo ${index + 1}`} onClick={() => onRemove(index)}>
              Remove
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

// The club decides whether this event also becomes a Feed post, and writes it. It goes live with the report's final approval.
function FeedShare({ feed, onChange, photos, onVideos }) {
  const media = feedMedia(feed, photos);
  const toggle = url =>
    onChange({ skipped: feed.skipped.includes(url) ? feed.skipped.filter(item => item !== url) : [...feed.skipped, url] });
  const option = (value, title, hint) => (
    <label className="per-choice">
      <input type="radio" name="perFeedChoice" value={value} checked={feed.choice === value} onChange={() => onChange({ choice: value })} />
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
    </label>
  );
  return (
    <fieldset className="per-share">
      <legend className="per-label">Share this event on the Feed?</legend>
      <div className="per-choices">
        {option('post', 'Yes, post it', 'Goes live after Dean of Student Life approval')}
        {option('none', 'No, report only', 'Nothing appears on the Feed')}
      </div>
      {feed.choice === 'post' && (
        <>
          <label htmlFor="perFeedTitle">
            <span>Post title</span>
            <input
              id="perFeedTitle"
              type="text"
              maxLength="160"
              value={feed.title}
              onChange={event => onChange({ title: event.target.value })}
            />
          </label>
          <label htmlFor="perFeedText">
            <span>Post text</span>
            <textarea
              id="perFeedText"
              rows="4"
              maxLength="2000"
              value={feed.text}
              onChange={event => onChange({ text: event.target.value })}
            />
          </label>
          <div className="per-photo-field">
            <span className="per-label">{`Photos and videos in the post (${media.length} of ${MAX_FEED_MEDIA})`}</span>
            <small>Untick photos you do not want. Videos up to 50 MB.</small>
            {photos.length + feed.videos.length > 0 && (
              <ul className="per-photos">
                {photos.map((photo, index) => (
                  <li key={photo.url}>
                    <label className="per-pick">
                      <img src={photo.url} alt={`Event photo ${index + 1}`} loading="lazy" />
                      <input
                        type="checkbox"
                        aria-label={`Include photo ${index + 1} in the post`}
                        checked={!feed.skipped.includes(photo.url)}
                        onChange={() => toggle(photo.url)}
                      />
                    </label>
                  </li>
                ))}
                {feed.videos.map((video, index) => (
                  <li key={video.url}>
                    <div className="per-pick">
                      <video src={video.url} aria-label={`Event video ${index + 1}`} controls playsInline preload="metadata" />
                    </div>
                    <button
                      type="button"
                      className="per-photo-remove"
                      aria-label={`Remove video ${index + 1}`}
                      onClick={() => onChange({ videos: feed.videos.filter(item => item !== video) })}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <label htmlFor="perVideoInput" className="secondary-btn per-upload">
              Add videos
            </label>
            <input
              id="perVideoInput"
              type="file"
              accept="video/mp4,video/webm"
              multiple
              className="visually-hidden"
              onChange={event => onVideos(event.target)}
            />
          </div>
        </>
      )}
    </fieldset>
  );
}
const feedMedia = (feed, photos) =>
  [...photos.filter(photo => !feed.skipped.includes(photo.url)), ...feed.videos].map(({ url, publicId }) => ({ url, publicId }));
function initialFeed(data) {
  const saved = data.event.report?.feedPost,
    media = saved?.media || [];
  const urls = media.map(item => item.url);
  return {
    choice: saved?.choice || '',
    title: saved?.title ?? data.event.title,
    text: saved?.text || '',
    videos: media.filter(item => isVideo(item.url)),
    skipped: saved?.choice === 'post' ? (data.event.report.photos || []).map(photo => photo.url).filter(url => !urls.includes(url)) : []
  };
}

// The Feed post as reviewers see it before approving the report.
function FeedPostPreview({ post, onOpenPhoto }) {
  if (!post) return null;
  if (post.choice !== 'post')
    return (
      <>
        <h3>Feed post</h3>
        <p className="per-muted">Not shared on the Feed.</p>
      </>
    );
  const videos = post.media.filter(item => isVideo(item.url));
  return (
    <>
      <h3>Feed post</h3>
      <p className="per-muted per-small">{post.contentId ? 'Published on the Feed.' : 'Goes live after final approval.'}</p>
      <div className="per-post">
        <strong>{post.title}</strong>
        <p>{post.text}</p>
      </div>
      {post.media.length > videos.length && <PhotoGrid photos={post.media.filter(item => !isVideo(item.url))} onOpen={onOpenPhoto} />}
      {videos.length > 0 && (
        <ul className="per-photos">
          {videos.map((video, index) => (
            <li key={video.url}>
              <div className="per-pick">
                <video src={video.url} aria-label={`Post video ${index + 1}`} controls playsInline preload="metadata" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function reportActionLabel(event) {
  if (event.status === 'missing') return 'Submit event report';
  if (event.status === 'draft') return 'Edit draft';
  if (event.status === 'changes_requested') return 'Edit and resubmit';
  if (['submitted', 'reviewed'].includes(event.status)) return 'Submit event report';
  return 'View report';
}

function EventCard({ event, overview, showClub, onOpen }) {
  const primary = event.awaitingYou || ['missing', 'draft', 'changes_requested'].includes(event.status);
  return (
    <li className={`per-card${event.awaitingYou ? ' is-awaiting' : ''}`}>
      <div className="per-card-main">
        {showClub && <span className="per-card-club">{event.club.name}</span>}
        <strong className="per-card-title">{event.title}</strong>
        <span className="per-muted">{[formatDate(event.date), event.location].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="per-card-side">
        <Pill status={event.status} label={event.statusLabel} />
        {event.awaitingYou && <span className="per-awaiting">Awaiting your decision</span>}
        {!event.required && event.status === 'missing' && (
          <span className="per-muted per-small">Optional (before reports were required)</span>
        )}
        <button
          type="button"
          className={primary ? 'primary-btn' : 'secondary-btn'}
          onClick={() => onOpen(event.club?.id || overview.club?.id, event.key)}
        >
          {overview.role === 'president' ? reportActionLabel(event) : event.awaitingYou ? 'Review report' : 'View report'}
        </button>
      </div>
    </li>
  );
}

function Overview({ overview, onOpen }) {
  const [filter, setFilter] = useState('');
  if (overview.role === 'president') {
    const { block } = overview;
    return (
      <div id="perOverview">
        {block.blocked ? (
          <div className="per-banner is-blocked" role="alert">
            <strong>Your new events are waiting for a report</strong>
            <p>{`${block.message}`}</p>
          </div>
        ) : (
          <div className="per-banner is-clear">
            <strong>Your new events can go live</strong>
          </div>
        )}
        <h2 className="per-section-title">Completed events</h2>
        {overview.events.length ? (
          <ul className="per-list">
            {overview.events.map(event => (
              <EventCard key={event.key} event={event} overview={overview} onOpen={onOpen} />
            ))}
          </ul>
        ) : (
          <p className="per-empty">No completed events yet.</p>
        )}
        <p className="per-muted per-small">{`Required for events since ${formatDate(overview.requiredFrom)}.`}</p>
      </div>
    );
  }
  const admin = overview.role === 'admin';
  const chips = CHIPS.filter(([status]) => admin || !['missing', 'draft'].includes(status));
  const awaiting = overview.reports.filter(report => report.awaitingYou);
  const rows = overview.reports.filter(report => !filter || report.status === filter);
  const card = report => <EventCard key={report.club.id + ':' + report.key} event={report} overview={overview} showClub onOpen={onOpen} />;
  return (
    <div id="perOverview">
      <div className="per-stats">
        {chips.map(([status, label]) => (
          <div key={status} className="per-stat">
            <strong>{String(overview.counts[status] || 0)}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {overview.role === 'dean' && (
        <>
          <h2 className="per-section-title">{`Awaiting your decision (${awaiting.length})`}</h2>
          {awaiting.length ? (
            <ul className="per-list">{awaiting.map(card)}</ul>
          ) : (
            <p className="per-empty">Nothing is waiting for you right now.</p>
          )}
        </>
      )}
      {overview.blockedClubs && (
        <>
          <h2 className="per-section-title">{`Clubs whose new events are on hold (${overview.blockedClubs.length})`}</h2>
          {overview.blockedClubs.length ? (
            <ul className="per-blocked">
              {overview.blockedClubs.map(club => (
                <li key={club.name}>{`${club.name} — ${club.pending} report${club.pending === 1 ? '' : 's'} not fully approved`}</li>
              ))}
            </ul>
          ) : (
            <p className="per-empty">No club is on hold.</p>
          )}
        </>
      )}
      <div className="per-section-head">
        <h2 className="per-section-title">All reports</h2>
        <select aria-label="Filter reports by status" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">All statuses</option>
          {chips.map(([status, label]) => (
            <option key={status} value={status}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <ul className="per-list">{rows.length ? rows.map(card) : <li className="per-empty">No reports match this filter.</li>}</ul>
    </div>
  );
}

function StageTrack({ data }) {
  const report = data.event.report;
  const approved = new Set((report?.approvals || []).map(approval => approval.role));
  const current = report?.status?.startsWith('pending_') ? report.status.slice(8) : '';
  return (
    <ol className="per-stages" aria-label="Approval progress">
      {data.stages.map(({ stage, label }) => {
        const state = approved.has(stage) ? 'is-done' : stage === current ? 'is-current' : '';
        return (
          <li key={stage} className={state || undefined}>
            <span className="per-stage-dot" aria-hidden="true"></span>
            <span>{label}</span>
            <span className="visually-hidden">{state === 'is-done' ? ' (approved)' : state === 'is-current' ? ' (current)' : ''}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Bars({ rows, total, labelOf }) {
  return (
    <ul className="per-bars">
      {rows.map((row, index) => {
        const percent = total ? Math.round((row.count / total) * 100) : 0;
        return (
          <li key={index}>
            <span className="per-bar-label">{labelOf(row)}</span>
            <span className="per-bar-track" aria-hidden="true">
              <span className="per-bar-fill" style={{ width: `${percent}%` }}></span>
            </span>
            <span className="per-bar-value">{`${row.count} (${percent}%)`}</span>
          </li>
        );
      })}
    </ul>
  );
}

const Quotes = ({ items }) => (
  <ul className="per-quotes">
    {items.map((text, index) => (
      <li key={index}>{text}</li>
    ))}
  </ul>
);
const star = row => `${row.star} ★`;

function Evaluation({ evaluation }) {
  return (
    <section className="per-block" aria-labelledby="perEvalTitle">
      <h2 id="perEvalTitle">Student evaluation results</h2>
      {!evaluation.count ? (
        <p className="per-empty">No evaluations submitted yet.</p>
      ) : (
        <>
          <div className="per-stats">
            <div className="per-stat">
              <strong>{`${evaluation.average} / 5`}</strong>
              <span>Average rating</span>
            </div>
            <div className="per-stat">
              <strong>{String(evaluation.count)}</strong>
              <span>Responses</span>
            </div>
          </div>
          <h3>Rating distribution</h3>
          <Bars rows={evaluation.distribution} total={evaluation.count} labelOf={star} />
          {evaluation.questions.map((question, index) => (
            <div key={index} className="per-question">
              <h3>{question.text}</h3>
              {question.kind === 'scale' ? (
                <>
                  <p className="per-muted">
                    {question.average === null ? 'No answers yet.' : `Average ${question.average} / 5 from ${question.responses} answers`}
                  </p>
                  <Bars rows={question.distribution} total={question.responses} labelOf={star} />
                </>
              ) : question.kind === 'choice' ? (
                <Bars rows={question.counts} total={question.responses} labelOf={row => row.option} />
              ) : question.answers.length ? (
                <Quotes items={question.answers} />
              ) : (
                <p className="per-muted">No suggestions yet.</p>
              )}
            </div>
          ))}
          {evaluation.comments.length > 0 && (
            <>
              <h3>Student feedback</h3>
              <Quotes items={evaluation.comments} />
            </>
          )}
          <p className="per-muted per-small">Anonymous</p>
        </>
      )}
    </section>
  );
}

function History({ report }) {
  if (!report?.history?.length) return null;
  return (
    <section className="per-block">
      <h2>Approval history</h2>
      <ol className="per-history">
        {[...report.history].reverse().map((entry, index) => (
          <li key={index}>
            <strong>{`${HISTORY_LABELS[entry.action] || entry.action} — ${HISTORY_ROLES[entry.role] || entry.role || ''}`}</strong>
            <span className="per-muted">{`${entry.actor || ''} · ${formatTime(entry.at)}`}</span>
            {entry.note && <p>{entry.note}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// Runs a save: disables the form's buttons, and on failure shows the message and refocuses the button.
function useAction() {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  async function run(button, work) {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      setFeedback(error.message);
      setBusy(false);
      requestAnimationFrame(() => button.focus());
    }
  }
  return { busy, feedback, setFeedback, run };
}

function EditForm({ data, onOpenPhoto, onSaved }) {
  const report = data.event.report;
  const [participants, setParticipants] = useState(String(report?.totalParticipants ?? ''));
  const [external, setExternal] = useState(String(report?.externalBeneficiaries ?? ''));
  const [photos, setPhotos] = useState(() => [...(report?.photos || [])]);
  const [feed, setFeed] = useState(() => initialFeed(data));
  const { busy, feedback, setFeedback, run } = useAction();
  const changes =
    report?.status === 'changes_requested'
      ? [...(report.history || [])].reverse().find(entry => entry.action === 'changes_requested')
      : null;

  async function addPhotos(input) {
    const files = [...input.files];
    input.value = '';
    if (photos.length + files.length > MAX_PHOTOS) {
      setFeedback(`Add up to ${MAX_PHOTOS} photos.`);
      return;
    }
    for (const [index, file] of files.entries()) {
      setFeedback(`Uploading photo ${index + 1} of ${files.length}…`);
      try {
        const photo = await uploadPhoto(file);
        setPhotos(current => [...current, photo]);
      } catch (error) {
        setFeedback(error.message);
        return;
      }
    }
    setFeedback(`${files.length} photo${files.length === 1 ? '' : 's'} added. Save or submit to keep them.`);
  }

  async function addVideos(input) {
    const files = [...input.files];
    input.value = '';
    for (const [index, file] of files.entries()) {
      setFeedback(`Uploading video ${index + 1} of ${files.length}…`);
      try {
        const video = await window.uploadFeedVideo(file);
        setFeed(current => ({ ...current, videos: [...current.videos, video] }));
      } catch (error) {
        setFeedback(error.message);
        return;
      }
    }
    setFeedback(`${files.length} video${files.length === 1 ? '' : 's'} added. Save or submit to keep them.`);
  }

  const save = (submit, button) =>
    run(button, async () => {
      const media = feedMedia(feed, photos);
      if (submit && !feed.choice) throw new Error('Choose whether to share this event on the Feed.');
      if (submit && feed.choice === 'post' && (!feed.title.trim() || !feed.text.trim()))
        throw new Error('Write a title and text for the Feed post.');
      if (feed.choice === 'post' && media.length > MAX_FEED_MEDIA)
        throw new Error(`A Feed post holds up to ${MAX_FEED_MEDIA} photos and videos. Untick ${media.length - MAX_FEED_MEDIA}.`);
      setFeedback(submit ? 'Submitting…' : 'Saving…');
      const result = await api(`/reports/${data.club.id}/${encodeURIComponent(data.event.key)}`, {
        method: 'PUT',
        body: JSON.stringify({
          revision: report?.revision || 0,
          submit,
          totalParticipants: participants === '' ? null : Number(participants),
          externalBeneficiaries: external === '' ? null : Number(external),
          photos,
          feed: feed.choice === 'post' ? { choice: 'post', title: feed.title, text: feed.text, media } : { choice: feed.choice }
        })
      });
      if (
        !Number.isSafeInteger(result?.report?.revision) ||
        result.report.revision !== (report?.revision || 0) + 1 ||
        result.report.status !== (submit ? 'pending_dean' : 'draft')
      ) {
        throw new Error('Could not confirm the report was saved. Check its current status before retrying.');
      }
      await onSaved(result.message);
    });

  return (
    <form className="per-block per-form" onSubmit={event => event.preventDefault()}>
      <h2>Your report</h2>
      {changes && (
        <div className="per-banner is-blocked">
          <strong>Changes requested</strong>
          <p>{changes.note}</p>
        </div>
      )}
      <div className="per-fields">
        <label htmlFor="perParticipants">
          <span>Total participants (inside MIU)</span>
          <small>All MIU attendees.</small>
          <input
            id="perParticipants"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={participants}
            onChange={event => setParticipants(event.target.value)}
          />
        </label>
        <label htmlFor="perExternal">
          <span>Total external beneficiaries</span>
          <small>Non-MIU beneficiaries.</small>
          <input
            id="perExternal"
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={external}
            onChange={event => setExternal(event.target.value)}
          />
        </label>
      </div>
      <div className="per-photo-field">
        <span className="per-label">{`Event photos (${MAX_PHOTOS} max)`}</span>
        <small>PNG/JPG/WebP · public after Dean of Student Life approval.</small>
        <div>
          <PhotoGrid photos={photos} onOpen={onOpenPhoto} onRemove={index => setPhotos(current => current.filter((_, i) => i !== index))} />
        </div>
        <label htmlFor="perPhotoInput" className="secondary-btn per-upload">
          Add photos
        </label>
        <input
          id="perPhotoInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="visually-hidden"
          onChange={event => addPhotos(event.target)}
        />
      </div>
      <FeedShare
        feed={feed}
        photos={photos}
        onVideos={addVideos}
        onChange={change => {
          setFeedback('');
          setFeed(current => ({ ...current, ...change }));
        }}
      />
      <div className="per-actions">
        <button type="button" className="secondary-btn" disabled={busy} onClick={event => save(false, event.currentTarget)}>
          Save draft
        </button>
        <button type="button" className="primary-btn" disabled={busy} onClick={event => save(true, event.currentTarget)}>
          {report?.status === 'changes_requested' ? 'Resubmit report' : 'Submit report'}
        </button>
      </div>
      <p className="admin-feedback" role="status" aria-live="polite">
        {feedback}
      </p>
    </form>
  );
}

function DecisionForm({ data, onSaved }) {
  const [comment, setComment] = useState('');
  const commentRef = useRef(null);
  const { busy, feedback, setFeedback, run } = useAction();
  function decide(action, button) {
    if (action === 'request_changes' && !comment.trim()) {
      setFeedback('Add a comment explaining the changes you need.');
      commentRef.current.focus();
      return;
    }
    run(button, async () => {
      const result = await api(`/reports/${data.club.id}/${encodeURIComponent(data.event.key)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, comment, revision: data.event.report.revision })
      });
      const report = result?.report;
      const expectedStatus = action === 'request_changes' ? report?.status === 'changes_requested' : report?.status === 'approved';
      if (!expectedStatus || report.revision !== data.event.report.revision + 1) {
        throw new Error('Could not confirm the report decision. Check its current status before retrying.');
      }
      await onSaved(result.message);
    });
  }
  return (
    <form className="per-block per-form" onSubmit={event => event.preventDefault()}>
      <h2>Your decision</h2>
      <label htmlFor="perDecisionComment">
        <span>Comment</span>
        <small>Required when requesting changes.</small>
        <textarea
          id="perDecisionComment"
          rows="3"
          maxLength="2000"
          ref={commentRef}
          value={comment}
          onChange={event => setComment(event.target.value)}
        />
      </label>
      <div className="per-actions">
        <button type="button" className="secondary-btn" disabled={busy} onClick={event => decide('request_changes', event.currentTarget)}>
          Request changes
        </button>
        <button type="button" className="primary-btn" disabled={busy} onClick={event => decide('approve', event.currentTarget)}>
          Approve
        </button>
      </div>
      <p className="admin-feedback" role="status" aria-live="polite">
        {feedback}
      </p>
    </form>
  );
}

function Detail({ data, version, onBack, onOpenPhoto, onSaved }) {
  const { event } = data;
  const report = event.report;
  return (
    <div id="perDetail">
      <button type="button" className="club-profile-back" onClick={onBack}>
        <span aria-hidden="true">←</span> All reports
      </button>
      <div className="per-detail-head">
        <StageTrack data={data} />
      </div>
      <section className="per-block">
        <div className="per-section-head">
          <h2>Event details</h2>
          <Pill status={event.status} label={event.statusLabel} />
        </div>
        <dl className="per-info">
          {[
            ['Club', event.clubName],
            ['Event', event.title],
            ['Date', formatDate(event.date)],
            ['Location', event.location || '—']
          ].map(([term, value]) => (
            <Fragment key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </Fragment>
          ))}
        </dl>
        <p className="per-muted per-small">Locked from the approved event.</p>
      </section>
      {data.canEdit ? (
        <EditForm key={version} data={data} onOpenPhoto={onOpenPhoto} onSaved={onSaved} />
      ) : (
        report && (
          <section className="per-block">
            <h2>Report</h2>
            <dl className="per-info">
              <dt>Total participants (inside MIU)</dt>
              <dd>{report.totalParticipants ?? '—'}</dd>
              <dt>Total external beneficiaries</dt>
              <dd>{report.externalBeneficiaries ?? '—'}</dd>
              <dt>Submitted</dt>
              <dd>{formatTime(report.submittedAt) || '—'}</dd>
            </dl>
            <h3>Event photos</h3>
            <PhotoGrid photos={report.photos || []} onOpen={onOpenPhoto} />
            <FeedPostPreview post={report.feedPost} onOpenPhoto={onOpenPhoto} />
          </section>
        )
      )}
      {!data.canEdit && !report && <p className="per-empty">Not submitted yet.</p>}
      {data.canDecide && <DecisionForm key={version} data={data} onSaved={onSaved} />}
      <Evaluation evaluation={data.evaluation} />
      <History report={report} />
    </div>
  );
}

// The report open inside a dashboard, so that a refresh opens it again; report-dashboard-panels.mjs clears it when the
// section is left. (The page of its own has the report in its address.)
const OPEN = 'miu:open-event-report';
const remember = report => {
  try {
    if (report) sessionStorage.setItem(OPEN, JSON.stringify(report));
    else sessionStorage.removeItem(OPEN);
  } catch {
    /* Storage is optional. */
  }
};
const openBeforeRefresh = () => {
  if (performance.getEntriesByType?.('navigation')?.[0]?.type !== 'reload') return null;
  try {
    return JSON.parse(sessionStorage.getItem(OPEN));
  } catch {
    return null;
  }
};

export function App({ standalone = true } = {}) {
  const [status, setStatusState] = useState({ text: LOADING_REPORTS, error: false });
  const [view, setView] = useState(null);
  const [photo, setPhoto] = useState('');
  const overviewRef = useRef(null);
  const versionRef = useRef(0);
  const dialogRef = useRef(null);
  const setStatus = (text, error = false) => setStatusState({ text, error });
  // Clears the status only while it still says "loading": a save message stays visible.
  const clearLoading = loading => setStatusState(current => (current.text === loading ? { text: '', error: false } : current));

  // Tells Back, the swipe and the phone's Back that one report is open over the list (layout.js).
  function setInnerView(open) {
    window.miuInnerView = open && (!standalone || history.state?.per) ? { url: listAddress(), back: closeDetail } : null;
  }
  const listAddress = () => location.pathname + (standalone ? '' : '#event-reports');
  function closeDetail() {
    if (standalone) {
      history.back();
      return;
    }
    remember(null);
    void showOverview();
  }

  async function loadDetail(clubId, eventKey) {
    const version = ++versionRef.current;
    setInnerView(true);
    setStatus(LOADING_REPORT);
    try {
      const data = await api(`/reports/${encodeURIComponent(clubId)}/${encodeURIComponent(eventKey)}`);
      if (version !== versionRef.current) return;
      clearLoading(LOADING_REPORT);
      setView({ kind: 'detail', data, version });
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (error) {
      if (version === versionRef.current) setStatus(error.message, true);
    }
  }

  // Coming back from a report: the list as it was at once, then with the decisions made in the report.
  async function showOverview() {
    const version = ++versionRef.current;
    const show = () => setView({ kind: 'overview', data: overviewRef.current, version });
    setInnerView(false);
    clearLoading(LOADING_REPORT);
    if (overviewRef.current) show();
    try {
      overviewRef.current = await api('/overview');
    } catch (error) {
      if (version === versionRef.current)
        setStatus(error.status === 401 ? 'Sign in with your club or staff account to see post-event reports.' : error.message, true);
      return;
    }
    if (version !== versionRef.current) return;
    clearLoading(LOADING_REPORTS);
    show();
  }

  async function route() {
    const params = new URLSearchParams(location.search);
    const [club, event] = standalone ? [params.get('club'), params.get('event')] : openBeforeRefresh() || [];
    if (club && event) {
      if (!overviewRef.current) {
        try {
          overviewRef.current = await api('/overview');
        } catch {
          /* the detail view reports its own errors */
        }
      }
      await loadDetail(club, event);
    } else await showOverview();
  }

  useEffect(() => {
    void route();
    if (standalone) window.addEventListener('popstate', route);
    return () => {
      window.removeEventListener('popstate', route);
      window.miuInnerView = null;
    };
  }, [standalone]);

  function openDetail(clubId, eventKey) {
    window.miuKeepPage?.(listAddress());
    if (!standalone) {
      remember([clubId, eventKey]);
      window.miuAddStep?.();
    } else {
      const url = new URL(location.href);
      url.searchParams.set('club', clubId);
      url.searchParams.set('event', eventKey);
      history.pushState({ per: true }, '', url);
    }
    void loadDetail(clubId, eventKey);
  }

  function openPhoto(url) {
    setPhoto(url);
    const dialog = dialogRef.current;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else window.open(url, '_blank', 'noopener');
  }

  async function saved(message, data) {
    setStatus(message);
    await loadDetail(data.club.id, data.event.key);
  }

  const title =
    view?.kind === 'detail'
      ? view.data.event.title
      : view?.kind === 'overview'
        ? view.data.role === 'president'
          ? `${view.data.club.name} — post-event reports`
          : view.data.role === 'admin'
            ? 'Post-event reports — oversight'
            : view.data.role === 'dean'
              ? 'Post-event reports to review'
              : 'Post-event reports'
        : 'Post-event reports';

  return (
    <>
      <section className="committee-card">
        <div className="committee-top">
          <div>
            <div className="committee-label">AFTER THE EVENT</div>{' '}
            <h1 id="perTitle" className="per-title">
              {title}
            </h1>
          </div>{' '}
          {standalone ? (
            <div className="top-actions">
              <a className="secondary-btn" href="/" data-history-back="">
                Back
              </a>
            </div>
          ) : null}
        </div>{' '}
        <p
          id="perStatus"
          className={'admin-feedback' + (status.error ? ' is-error' : '')}
          role="status"
          aria-live="polite"
          hidden={!status.text}
        >
          {status.text}
        </p>{' '}
        {view?.kind === 'overview' && <Overview key={view.version} overview={view.data} onOpen={openDetail} />}
        {view?.kind === 'detail' && (
          <Detail
            data={view.data}
            version={view.version}
            onOpenPhoto={openPhoto}
            onBack={() => {
              if (standalone && !history.state?.per) {
                history.pushState({}, '', location.pathname);
                void route();
              } else closeDetail();
            }}
            onSaved={message => saved(message, view.data)}
          />
        )}
      </section>
      {createPortal(
        <dialog
          id="perPhotoDialog"
          className="per-photo-dialog"
          aria-label="Event photo"
          ref={dialogRef}
          onClick={event => {
            if (event.target === dialogRef.current) dialogRef.current.close();
          }}
        >
          <button
            type="button"
            className="close-btn"
            data-close-photo=""
            aria-label="Close photo"
            onClick={() => dialogRef.current.close()}
          >
            ×
          </button>{' '}
          <img id="perPhotoLarge" alt="" src={photo || undefined} />
        </dialog>,
        document.body
      )}
    </>
  );
}
