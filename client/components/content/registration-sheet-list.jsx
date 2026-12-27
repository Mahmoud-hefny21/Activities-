import { useEffect, useRef, useState } from 'react';
import { text } from '../../lib/helpers.js';

function formatRegistrationTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text(window.formatSiteTime?.(value) || value);
  try {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  } catch {
    return date.toLocaleString();
  }
}

function formatEventMeta(event) {
  const timeText = event.time ? window.formatSiteTime?.(event.time) || event.time : '';
  return [event.date, timeText, event.location, event.clubName].filter(Boolean).join(' \u00b7 ') || 'Date and location not set';
}

function sheetUrl(event, sheet) {
  const params = new URLSearchParams({
    clubId: String(event.clubId ?? 0),
    eventKey: String(event.eventKey || ''),
    sheet,
    audience: event.attendanceAudience === 'all_students' ? 'all_students' : 'members',
    period: 'all'
  });
  return `/api/report-downloads/event-sheet.xlsx?${params.toString()}`;
}

async function triggerSheetDownload(event, sheet, setStatus) {
  const label = sheet === 'verified' ? 'Event attendance sheet' : 'Registration sheet';
  setStatus({ busy: sheet, message: `Preparing ${label}\u2026`, error: false });
  try {
    const response = await fetch(sheetUrl(event, sheet), { credentials: 'same-origin', cache: 'no-store' });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.message || `Could not download ${label}.`);
    }
    const emptyHeader = response.headers.get('X-Export-Empty');
    const filename = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') || '')?.[1] || `${sheet}-sheet.xlsx`;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    setStatus({
      busy: '',
      message: emptyHeader ? `${label} downloaded (0 records).` : `${label} downloaded.`,
      error: false
    });
  } catch (error) {
    setStatus({ busy: '', message: error.message || `Could not download ${label}.`, error: true });
  }
}

function RegistrationPopup({ event, onClose }) {
  const dialogRef = useRef(null);
  const [downloadStatus, setDownloadStatus] = useState({ busy: '', message: '', error: false });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    setDownloadStatus({ busy: '', message: '', error: false });
    if (event) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [event]);

  if (!event) return null;

  const registrations = Array.isArray(event.registrations) ? event.registrations : [];
  const timeText = event.time ? window.formatSiteTime?.(event.time) || event.time : '';
  const canDownload = Boolean(event.canDownloadSheets && event.eventKey);

  return (
    <dialog
      ref={dialogRef}
      className="event-modal registration-detail-modal"
      aria-labelledby="registrationPopupTitle"
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <article className="event-modal-panel booth-sheet registration-detail-sheet">
        <div className="modal-close-rail">
          <button type="button" className="booth-sheet-close" aria-label="Close registration details" onClick={onClose}>
            &times;
          </button>
        </div>
        <header className="booth-sheet-head">
          <div className="booth-sheet-logo registration-sheet-badge" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div className="booth-sheet-heading">
            <span className="booth-sheet-club">Event registrations</span>
            <h2 id="registrationPopupTitle">{text(event.title)}</h2>
            <p className="booth-sheet-status is-open">
              {registrations.length} {registrations.length === 1 ? 'registered student' : 'registered students'}
            </p>
          </div>
        </header>
        <div className="booth-sheet-body">
          {event.date || timeText || event.location ? (
            <dl className="booth-sheet-facts">
              {event.date ? (
                <div>
                  <span className="booth-sheet-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="3" y="4" width="18" height="18" rx="2" />
                      <path d="M16 2v4M8 2v4M3 10h18" />
                    </svg>
                  </span>
                  <span>
                    <dt>Date</dt>
                    <dd>{text(event.date)}</dd>
                  </span>
                </div>
              ) : null}
              {timeText ? (
                <div>
                  <span className="booth-sheet-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <path d="M12 6v6l4 2" />
                    </svg>
                  </span>
                  <span>
                    <dt>Time</dt>
                    <dd>{text(timeText)}</dd>
                  </span>
                </div>
              ) : null}
              {event.location ? (
                <div>
                  <span className="booth-sheet-icon" aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                  </span>
                  <span>
                    <dt>Location</dt>
                    <dd>{text(event.location)}</dd>
                  </span>
                </div>
              ) : null}
            </dl>
          ) : null}

          {canDownload ? (
            <section className="registration-sheet-downloads" aria-label="Download sheets">
              <div className="registration-sheet-download-actions">
                <button
                  type="button"
                  className="primary-btn"
                  disabled={Boolean(downloadStatus.busy)}
                  onClick={() => triggerSheetDownload(event, 'verified', setDownloadStatus)}
                >
                  {downloadStatus.busy === 'verified' ? 'Preparing\u2026' : 'Download attendance sheet'}
                </button>
                <button
                  type="button"
                  className="secondary-btn"
                  disabled={Boolean(downloadStatus.busy)}
                  onClick={() => triggerSheetDownload(event, 'registered', setDownloadStatus)}
                >
                  {downloadStatus.busy === 'registered' ? 'Preparing\u2026' : 'Download registration sheet'}
                </button>
              </div>
              {downloadStatus.message ? (
                <p className={`registration-sheet-feedback${downloadStatus.error ? ' is-error' : ''}`} role="status">
                  {downloadStatus.message}
                </p>
              ) : null}
            </section>
          ) : null}

          <section className="booth-sheet-about registration-people-section">
            <h3>Registered students</h3>
            {registrations.length ? (
              <ul className="registration-people-list">
                {registrations.map((person, index) => (
                  <li key={index} className="registration-person-card">
                    <div className="registration-person-info">
                      <strong>{text(person.name)}</strong>
                      {person.email ? <a href={`mailto:${text(person.email)}`}>{text(person.email)}</a> : null}
                    </div>
                    {person.registeredAt ? (
                      <time dateTime={text(person.registeredAt)}>{formatRegistrationTime(person.registeredAt)}</time>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="registration-empty-note">No one has registered yet.</p>
            )}
          </section>
        </div>
      </article>
    </dialog>
  );
}

export function RegistrationCards({
  events,
  emptyText = 'No club events are available yet.',
  cardClass = 'club-registration-event',
  headingTag = 'h4',
  emptyClass = 'club-registration-empty'
}) {
  const [selected, setSelected] = useState(null);
  if (!events?.length) return <p className={emptyClass}>{emptyText}</p>;
  const Heading = headingTag;

  return (
    <>
      {events.map((event, index) => {
        const list = Array.isArray(event.registrations) ? event.registrations : [];
        const count = list.length;
        return (
          <article
            key={event.eventKey || event.id || index}
            className={`${cardClass} registration-event-card`}
            onClick={() => setSelected(event)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelected(event);
              }
            }}
            tabIndex={0}
            role="button"
            aria-label={`Open registration details for ${text(event.title)} (${count} registered)`}
          >
            <header className="registration-card-head">
              <div className="registration-card-copy">
                <Heading className="registration-card-title">{text(event.title)}</Heading>
                <p className="registration-card-meta">{formatEventMeta(event)}</p>
              </div>
              <div className="registration-card-side">
                <strong className={`registration-count-pill${count ? ' has-signups' : ''}`}>
                  {count} {count === 1 ? 'signup' : 'signups'}
                </strong>
                <span className="registration-card-cta" aria-hidden="true">
                  Details &rarr;
                </span>
              </div>
            </header>
            {list.length ? (
              <ul className="registration-inline-preview" hidden>
                {list.map((person, pos) => (
                  <li key={pos}>
                    <a href={`mailto:${text(person.email)}`}>{text(person.email)}</a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={`${emptyClass} registration-card-empty-note`}>No one has registered yet.</p>
            )}
          </article>
        );
      })}
      <RegistrationPopup event={selected} onClose={() => setSelected(null)} />
    </>
  );
}
