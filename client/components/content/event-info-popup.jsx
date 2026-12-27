// Read-only information popup for events, feed posts, sponsors and booths (React port of
// event-info-popup.js): window.openEventInfoPopup(event, trigger, type) and
// window.openClubContentInfoPopup(item, type, club, trigger). Same markup and modal behaviour:
// the rest of the page is inert while it is open, Tab stays inside, Escape closes, focus returns.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';

const text = value => (['string', 'number'].includes(typeof value) ? String(value).trim() : '');
function dateLabel(value) {
  if (!text(value)) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}
const labels = { event: 'Event', feed: 'Feed', sponsor: 'Sponsor', booth: 'Booth' };
const detailFields = {
  feed: [['author', 'Author']],
  sponsor: [
    ['sponsorName', 'Sponsor'],
    ['sponsorCompany', 'Company'],
    ['sponsorDescription', 'About the sponsor']
  ],
  booth: [
    ['boothName', 'Booth'],
    ['boothDescription', 'About the booth'],
    ['boothLocation', 'Location'],
    ['boothOpenDate', 'Opens'],
    ['boothCloseDate', 'Closes']
  ]
};
const wrap = { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' };

// Finished club events: the approved post-event report (totals, average rating and photos).
function EventReport({ report: data, clubId, eventIndex }) {
  const rating = data.report?.rating;
  return (
    <section className="event-report-summary" aria-labelledby="eventReportSummaryTitle">
      <h3 id="eventReportSummaryTitle">Event report</h3>
      {data.reportStatus !== 'approved' ? (
        <p className="event-modal-meta">
          {data.reportStatus === 'in_review' ? 'Event ended. Report is under review.' : 'Event ended. Photos coming soon.'}
        </p>
      ) : (
        <>
          <dl className="event-report-stats">
            {[
              ['Participants (MIU)', data.report.totalParticipants],
              ['External beneficiaries', data.report.externalBeneficiaries],
              ['Student rating', rating.count ? `${rating.average} / 5 (${rating.count})` : 'No ratings yet']
            ]
              .filter(([, value]) => value !== null && value !== undefined)
              .map(([term, value]) => (
                <div key={term}>
                  <dt>{term}</dt>
                  <dd>{typeof value === 'number' ? value.toLocaleString('en-US') : value}</dd>
                </div>
              ))}
          </dl>
          {data.photos.length > 0 && (
            <ul className="event-report-photos">
              {data.photos.map((photo, index) => (
                <li key={index}>
                  <a href={photo.url} target="_blank" rel="noopener" aria-label={`Open event photo ${index + 1} in a new tab`}>
                    <img src={photo.url} alt={`Event photo ${index + 1}`} loading="lazy" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <a
        className="secondary-btn event-report-link"
        href={`/pages/event.html?club=${encodeURIComponent(clubId)}&event=${encodeURIComponent(eventIndex)}`}
      >
        {data.evaluation?.open && data.evaluation?.eligible ? 'Open event page to rate it' : 'Open event page'}
      </a>
    </section>
  );
}

function InfoModal({ event, type, onClose }) {
  const modal = useRef(null),
    panel = useRef(null),
    closeButton = useRef(null),
    picture = useRef(null);
  const [imageGone, setImageGone] = useState(false);
  const [report, setReport] = useState(null);
  const label = labels[type] || 'Item';
  const formatTime = value => (text(value) ? (window.formatSiteTime ? window.formatSiteTime(value) : text(value)) : '');
  const time = [formatTime(event.time), formatTime(event.endTime)].filter(Boolean).join(' – ');
  const meta = [dateLabel(event.date), time, text(event.location)].filter(Boolean).join(' · ');
  const description = text(event.text) || text(event.description);
  const source =
    type === 'event'
      ? window.miuEventPictures(event)[0]?.src
      : type === 'sponsor'
        ? text(event.sponsorLogo)
        : type === 'booth'
          ? ''
          : text(event.image) || text(event.clubImage);
  let imageUrl;
  try {
    const url = new URL(source, location.origin);
    if (source && (['http:', 'https:'].includes(url.protocol) || /^data:image\//i.test(source))) imageUrl = url.href;
  } catch {
    /* Missing or invalid optional media is omitted. */
  }
  const video = Boolean(imageUrl) && type === 'feed' && window.FeedMedia?.isVideo(imageUrl);
  const showImage = Boolean(imageUrl) && !imageGone;

  // Open: the rest of the page goes inert and stops scrolling until this popup closes.
  useLayoutEffect(() => {
    const element = modal.current;
    const hadScrollLock = document.body.classList.contains('modal-open');
    const previousOverflow = document.body.style.overflow;
    const background = [...document.body.children].filter(node => node !== element).map(node => [node, node.inert]);
    background.forEach(([node]) => {
      node.inert = true;
    });
    document.body.classList.add('modal-open');
    document.body.style.overflow = 'hidden';
    if (type === 'event' && picture.current) {
      const image = picture.current;
      window.showMiuEventPicture(image, event, 480);
      image.addEventListener('error', () => {
        if (image.hidden) setImageGone(true);
      });
    }
    window.MiuUI.modals.open(element);
    closeButton.current.focus({ preventScroll: true });
    const onKey = key => {
      if (key.key === 'Escape') {
        key.preventDefault();
        key.stopPropagation();
        onClose(true);
        return;
      }
      if (key.key !== 'Tab') return;
      const box = panel.current;
      const focusable = [
        ...box.querySelectorAll(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), video[controls], [tabindex]:not([tabindex="-1"])'
        )
      ].filter(node => node.getClientRects().length);
      const first = focusable[0] || box,
        last = focusable.at(-1) || box;
      if (key.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) {
        key.preventDefault();
        last.focus();
      } else if (!key.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) {
        key.preventDefault();
        first.focus();
      }
    };
    const onPageHide = () => onClose(false);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('pagehide', onPageHide, { once: true });
    return () => {
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pagehide', onPageHide);
      element.querySelectorAll('video').forEach(node => {
        node.pause?.();
        node.removeAttribute('src');
        node.load?.();
      });
      window.MiuUI.modals.close(element);
      background.forEach(([node, wasInert]) => {
        if (node.isConnected) node.inert = wasInert;
      });
      document.body.style.overflow = previousOverflow;
      if (!hadScrollLock) document.body.classList.remove('modal-open');
    };
  }, []);

  useEffect(() => {
    if (type !== 'event' || !event.reportRef) return undefined;
    const controller = new AbortController();
    const { clubId, eventIndex } = event.reportRef;
    fetch(`/api/event-feedback/${clubId}/${eventIndex}`, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (data?.completed && !controller.signal.aborted) setReport(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const extra = text(event.text) && text(event.description) && text(event.text) !== text(event.description);
  const titleText = text(event.title) || text(event.boothName) || text(event.sponsorName) || label;
  const audienceText =
    (event.registrationEnabled || event.attendanceEnabled) && ['members', 'all_students'].includes(event.attendanceAudience)
      ? event.attendanceAudience === 'members'
        ? 'Club members only'
        : 'Open to all MIU students'
      : '';
  return (
    <div
      id="eventCardInfoModal"
      className="event-modal hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="eventCardInfoTitle"
      aria-describedby={description ? 'eventCardInfoDescription' : undefined}
      ref={modal}
      onClick={click => {
        if (click.target === modal.current) onClose(true);
      }}
    >
      <article className="event-modal-panel booth-sheet event-info-sheet" tabIndex={-1} ref={panel}>
        <div className="modal-close-rail">
          <button
            type="button"
            className="calendar-close-btn event-modal-close booth-sheet-close"
            aria-label={`Close ${label.toLowerCase()} information`}
            ref={closeButton}
            onClick={() => onClose(true)}
          >
            ×
          </button>
        </div>
        <header className="booth-sheet-head">
          {showImage && !video ? (
            <span className="booth-sheet-logo">
              {type === 'event' ? (
                <img className="event-modal-image" alt={titleText} ref={picture} />
              ) : (
                <img
                  className={'event-modal-image' + (type === 'sponsor' || source === event.clubImage ? ' university-brand-image' : '')}
                  alt={titleText}
                  src={imageUrl}
                  onError={() => setImageGone(true)}
                />
              )}
            </span>
          ) : null}
          <div className="booth-sheet-heading">
            <span className="booth-sheet-club event-modal-club">{text(event.clubName) || label}</span>
            <h2 id="eventCardInfoTitle">{titleText}</h2>
            {event.attendanceEnabled === true ? (
              <p className="booth-sheet-status event-attendance-status is-open">Attendance taken</p>
            ) : null}
          </div>
        </header>
        <div className="booth-sheet-body event-modal-copy">
          {showImage && video ? (
            <video
              className="event-modal-image event-info-video"
              controls
              playsInline
              preload="none"
              poster={window.FeedMedia.poster(imageUrl)}
              aria-label={titleText}
              src={imageUrl}
              onError={() => setImageGone(true)}
            ></video>
          ) : null}
          {meta && <p className="event-modal-meta">{meta}</p>}
          {description && (
            <p className="event-modal-description" id="eventCardInfoDescription" style={wrap}>
              {description}
            </p>
          )}
          {extra && (
            <p className="event-modal-description" style={wrap}>
              {text(event.description)}
            </p>
          )}
          {(detailFields[type] || [])
            .filter(([key]) => text(event[key]))
            .map(([key, title]) => (
              <p key={key} className="event-modal-description" style={wrap}>{`${title}: ${text(event[key])}`}</p>
            ))}
          {typeof event.registrationEnabled === 'boolean' && (
            <p className="event-modal-meta">{'Registration: ' + (event.registrationEnabled ? 'Open' : 'Closed')}</p>
          )}
          {audienceText && <p className="event-modal-meta">{audienceText}</p>}
          {report && <EventReport report={report} clubId={event.reportRef.clubId} eventIndex={event.reportRef.eventIndex} />}
        </div>
      </article>
    </div>
  );
}

export function EventInfoPopup() {
  const [open, setOpen] = useState(null); // { event, type, trigger, key }
  const opens = useRef(0);
  const current = useRef(null);
  current.current = open;

  useEffect(() => {
    window.openEventInfoPopup = (event, trigger = document.activeElement, type = 'event') => {
      if (!event) return;
      setOpen({ event, type, trigger, key: ++opens.current });
    };
    window.openClubContentInfoPopup = (item, type, club, trigger) => {
      const eventIndex = type === 'event' && Array.isArray(club.events) ? club.events.indexOf(item) : -1;
      const reportRef = eventIndex >= 0 && Number(club.id) > 0 ? { clubId: Number(club.id), eventIndex } : null;
      window.openEventInfoPopup({ ...item, clubName: club.name, clubImage: club.image, reportRef }, trigger, type);
    };
  }, []);

  if (!open) return null;
  const close = restoreFocus => {
    const closing = current.current;
    if (!closing || closing.key !== open.key) return;
    flushSync(() => setOpen(null));
    if (restoreFocus && closing.trigger?.isConnected) closing.trigger.focus({ preventScroll: true });
  };
  return createPortal(<InfoModal key={open.key} event={open.event} type={open.type} onClose={close} />, document.body);
}
