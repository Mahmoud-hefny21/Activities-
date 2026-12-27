// Dean dashboard "External speaker requests" (React port of the review half of speaker-review.js).
// The panel (message line, search, status filter, Export) stays server-rendered; React draws the cards
// into #speakerReviewList. Loads after startup or when the panel opens.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { el, plainWords as plain, api, dateTime } from '../../lib/helpers.js';

const attachmentsOf = item =>
  Array.isArray(item.attachments) && item.attachments.length
    ? item.attachments
    : item.cvAvailable
      ? [{ index: 0, name: item.cvName || 'Speaker material' }]
      : [];
const searchable = item => [
  item.speakerName,
  item.speakerEmail,
  item.jobTitleCompany,
  item.linkedinProfile,
  item.proposedTopic,
  item.speakerSelectionReason,
  item.expectedStudentBenefit,
  item.shortBio,
  item.sessionFormat,
  item.availability,
  item.specialRequirements,
  item.clubName
];

function SpeakerCard({ item, hidden, feedback, reload }) {
  const [busy, setBusy] = useState('');
  const comment = useRef(null);
  const attachments = attachmentsOf(item);
  const names = attachments.map(attachment => attachment.name).filter(Boolean);
  const line = (value, className) => <p className={className}>{value || ''}</p>;
  async function download(attachment) {
    setBusy('cv' + attachment.index);
    try {
      const result = await api(
        `/api/speaker-requests/${encodeURIComponent(item.id)}/cv?${new URLSearchParams({ attachmentIndex: String(attachment.index) })}`
      );
      window.location.assign(result.url);
    } catch (error) {
      feedback(error.message, true);
    } finally {
      setBusy('');
    }
  }
  async function decide(action) {
    if (item.workflow) {
      window.location.assign(`/pages/workflow.html?kind=speaker&id=${encodeURIComponent(item.id)}`);
      return;
    }
    setBusy(action);
    try {
      await api(`/api/dean/speaker-requests/${encodeURIComponent(item.id)}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment: comment.current.value })
      });
      await reload();
    } catch (error) {
      feedback(error.message, true);
      setBusy('');
    }
  }
  return (
    <article className="speaker-request-card" data-speaker-request-id={item.id} hidden={hidden}>
      <h2>{item.speakerName || ''}</h2>
      {line(
        `${item.clubName} · Requested by ${item.requesterType === 'student' ? 'student' : item.requesterType === 'speaker' ? 'external speaker' : 'club representative'} · ${item.requesterEmail}`,
        'speaker-request-meta'
      )}
      <span className={`speaker-status ${item.status}`}>{plain(item.status)}</span>
      {item.clubReviewedAt &&
        line(
          `Accepted by the club ${dateTime(item.clubReviewedAt)}${item.clubReviewerEmail ? ` · ${item.clubReviewerEmail}` : ''}${item.clubReviewerComment ? ` · Note: ${item.clubReviewerComment}` : ''}`,
          'speaker-request-meta'
        )}
      {line(`Current position & company: ${item.jobTitleCompany || item.professionalDetails}`)}
      {item.speakerSelectionReason && line(`Why this speaker was chosen: ${item.speakerSelectionReason}`)}
      {item.expectedStudentBenefit && line(`Expected benefit to students: ${item.expectedStudentBenefit}`)}
      {item.shortBio && line(`Short bio: ${item.shortBio}`)}
      {item.linkedinProfile && line(`LinkedIn profile: ${item.linkedinProfile}`)}
      {item.speakerEmail && line(`Speaker email: ${item.speakerEmail}`)}
      {line(`Proposed topic: ${item.proposedTopic}`)}
      {item.eventPurpose && line(`Event purpose: ${item.eventPurpose}`)}
      {item.sessionFormat && line(`Preferred session format: ${item.sessionFormat}`)}
      {item.availability && line(`Availability: ${item.availability}`)}
      {item.specialRequirements && line(`Special requirements: ${item.specialRequirements}`)}
      {item.proposedDate && line(`Proposed date: ${new Date(item.proposedDate).toLocaleDateString()}`)}
      {line(
        `Submitted ${dateTime(item.submittedAt)}${item.decidedAt ? ` · Last decision ${dateTime(item.decidedAt)}` : ''}`,
        'speaker-request-meta'
      )}
      {item.reviewerComment && line(`Previous Dean of Student Life feedback: ${item.reviewerComment}`)}
      {names.length > 0 && line(`Attached material: ${names.join(', ')}`, 'speaker-request-meta')}
      <div className="speaker-form-actions">
        {attachments.map(attachment => (
          <button
            key={attachment.index}
            type="button"
            className="secondary-btn"
            disabled={busy === 'cv' + attachment.index}
            onClick={() => download(attachment)}
          >{`Download ${attachment.name || 'private attachment'}`}</button>
        ))}
        {item.status === 'pending_dean' && (
          <>
            <textarea
              ref={comment}
              maxLength={2000}
              rows={2}
              placeholder="Reviewer comment (required when requesting changes)"
              aria-label={`Reviewer comment for ${item.speakerName}`}
            ></textarea>
            {[
              ['approve', 'Approve', 'primary-btn'],
              ['reject', 'Reject', 'secondary-btn'],
              ['request_changes', 'Request changes', 'secondary-btn']
            ].map(([action, label, className]) => (
              <button key={action} type="button" className={className} disabled={busy === action} onClick={() => decide(action)}>
                {label}
              </button>
            ))}
          </>
        )}
      </div>
    </article>
  );
}

export function SpeakerReview() {
  const [records, setRecords] = useState(null); // { items, key }
  const [filter, setFilter] = useState({ query: '', status: 'all' });
  const s = useRef({ loaded: false, keys: 0, items: [] }).current;
  const feedback = (value, error = false) => {
    const message = el('speakerReviewMessage');
    message.textContent = value;
    message.classList.toggle('is-error', error);
  };
  const visible = items =>
    items.filter(
      item =>
        (filter.status === 'all' || item.status === filter.status) && window.MiuSearch.matchesSearch(filter.query, ...searchable(item))
    );

  async function load() {
    feedback('Loading speaker requests…');
    setRecords(null);
    try {
      const session = await api('/api/club-auth/session');
      if (session.club?.role !== 'dean')
        throw new Error('Sign in with the Dean of Student Life committee account to review these requests.');
      const items = await api('/api/dean/speaker-requests');
      s.items = items;
      el('speakerReviewTools').hidden = false;
      el('speakerReviewExport').disabled = !items.length;
      feedback(
        items.length
          ? `${items.filter(record => record.status === 'pending_dean').length} waiting for Dean of Student Life review · ${items.length} total`
          : 'No speaker requests waiting.'
      );
      if (items.length) setRecords({ items, key: ++s.keys });
    } catch (error) {
      s.loaded = false;
      feedback(error.message, true);
    }
  }
  useEffect(() => {
    const search = el('speakerReviewSearch'),
      status = el('speakerReviewFilter'),
      exportButton = el('speakerReviewExport');
    const onFilter = () => setFilter({ query: search.value.trim().toLowerCase(), status: status.value });
    const onExport = () => {
      const query = search.value.trim().toLowerCase(),
        chosen = status.value;
      const time = dateTime;
      const columns = [
        ['Full name', 'speakerName'],
        ['Position and company', 'jobTitleCompany'],
        ['Email', 'speakerEmail'],
        ['LinkedIn', 'linkedinProfile'],
        ['Hosting club', 'clubName'],
        ['Topic', 'proposedTopic'],
        ['Reason for selection', 'speakerSelectionReason'],
        ['Expected benefit to students', 'expectedStudentBenefit'],
        ['Biography', 'shortBio'],
        ['Session format', 'sessionFormat'],
        ['Availability', 'availability'],
        ['Special requirements', 'specialRequirements'],
        ['Status', item => plain(item.status)],
        ['Submitted at', item => time(item.submittedAt)],
        [
          'Attachments',
          item =>
            attachmentsOf(item)
              .map(attachment => attachment.name)
              .join('; ')
        ]
      ];
      const rows = s.items.filter(
        item => (chosen === 'all' || item.status === chosen) && window.MiuSearch.matchesSearch(query, ...searchable(item))
      );
      window
        .downloadFormattedExcel(
          [
            columns.map(([label]) => label),
            ...rows.map(item => columns.map(([, value]) => (typeof value === 'string' ? item[value] : value(item))))
          ],
          'university-speaker-requests.xlsx',
          'External speaker requests'
        )
        .catch(error => window.alert(error.message));
    };
    const preload = () => {
      if (s.loaded) return undefined;
      s.loaded = true;
      return load();
    };
    const onPanel = event => {
      if (event.detail?.panelId === 'speakerReviewPanel') preload();
    };
    search.addEventListener('input', onFilter);
    status.addEventListener('change', onFilter);
    exportButton.addEventListener('click', onExport);
    window.addEventListener('dashboard:panel-change', onPanel);
    if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(preload);
    else preload();
    return () => {
      search.removeEventListener('input', onFilter);
      status.removeEventListener('change', onFilter);
      exportButton.removeEventListener('click', onExport);
      window.removeEventListener('dashboard:panel-change', onPanel);
    };
  }, []);

  if (!records) return null;
  const shown = new Set(visible(records.items).map(item => item.id));
  return createPortal(
    records.items.map(item => (
      <SpeakerCard key={`${records.key}:${item.id}`} item={item} hidden={!shown.has(item.id)} feedback={feedback} reload={load} />
    )),
    el('speakerReviewList')
  );
}
