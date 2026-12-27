// The event popup (React port of event-modal.js): window.openEventModal(event) shows an event in
// #eventModal (the home page's markup, or /components/event-popup.html added by event-popup-loader.js).
// React draws the panel in the same layout as the Sponsors / Booths popup (.booth-sheet), exactly as the
// old script rebuilt it: the close button sits in the .modal-close-rail that MiuUI.initModalControls
// would have moved it into. Registration uses client/components/content/event-registration.jsx.
import { CollabAttribution } from './collaboration.jsx';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { EventRegistration } from './event-registration.jsx';

const svg = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: '1.9',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': 'true'
};
const factIcons = {
  Date: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  Time: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  Location: (
    <>
      <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
      <circle cx="12" cy="11" r="2.2" />
    </>
  )
};
const siteTime = value => (window.formatSiteTime ? window.formatSiteTime(value) : value);
const shortDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value || '')
    : date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};
const longDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value || '')
    : date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};

function pageParams(event) {
  const universityId = Number(event.universityContentId || event.id),
    clubId = Number(event.clubId),
    index = Number(event.eventIndex);
  return event.university
    ? universityId > 0
      ? { university: universityId }
      : null
    : clubId > 0 && Number.isInteger(index) && index >= 0
      ? { club: clubId, event: index }
      : null;
}

function registrationFor(event) {
  if (!event) return { mode: 'public', endpoint: '', hidden: false };
  if (!event.university)
    return {
      mode: 'student',
      endpoint: `/api/events/${event.clubId}/${event.eventIndex}/registrations${event.requestId > 0 ? '?eventRequestId=' + event.requestId : ''}`,
      hidden: false
    };
  const id = event.universityContentId || event.id;
  if (event.registrationEnabled === true)
    return { mode: 'student', endpoint: `/api/university-content/${encodeURIComponent(id)}/registrations`, hidden: false };
  return { mode: 'student', endpoint: `/api/university-content/${encodeURIComponent(id)}/registrations`, hidden: true };
}

export function EventModal() {
  const [panel, setPanel] = useState(null);
  const [shown, setShown] = useState({ event: null, opens: 0 });
  const refs = { image: useRef(null), logo: useRef(null), close: useRef(null) };
  const active = useRef(null);
  const modal = () => document.getElementById('eventModal');
  const close = () => {
    window.MiuUI.modals.close(modal());
    document.body.classList.remove('modal-open');
  };

  // Take over the panel once: React draws everything inside it from now on.
  useLayoutEffect(() => {
    const target = modal()?.querySelector('.event-modal-panel');
    if (!target) return;
    target.classList.add('booth-sheet');
    target.replaceChildren();
    setPanel(target);
  }, []);

  useLayoutEffect(() => {
    if (!panel) return undefined;
    const show = (event, opening) => {
      active.current = event;
      flushSync(() => setShown(current => ({ event, opens: opening ? current.opens + 1 : current.opens })));
      window.showMiuEventPicture(refs.image.current, event, 480, refs.logo.current);
    };
    window.openEventModal = event => {
      if (!event) return;
      if (!event.university && Number.isInteger(Number(event.clubId)) && Number.isInteger(Number(event.eventIndex))) {
        fetch(`/api/events/${encodeURIComponent(event.clubId)}/${encodeURIComponent(event.eventIndex)}/view`, {
          method: 'POST',
          cache: 'no-store'
        }).catch(() => {});
      }
      show(event, true);
      window.MiuUI.modals.open(modal());
      document.body.classList.add('modal-open');
      refs.close.current.focus({ preventScroll: true });
      panel.scrollTop = 0;
    };
    const onBackdrop = event => {
      if (event.target === modal()) close();
    };
    const onKey = event => {
      if (event.key === 'Escape' && !modal().classList.contains('hidden')) close();
    };
    modal().addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKey);

    // An open MIU event follows live changes; it closes if the event was removed.
    let refresh = null;
    window.siteStartup?.watch(() => {
      const previous = active.current;
      if (!previous?.university || modal().classList.contains('hidden')) return undefined;
      if (refresh) return refresh;
      refresh = (async () => {
        try {
          const response = await fetch('/api/university-content/' + (previous.universityContentId || previous.id), { cache: 'no-store' });
          if (active.current !== previous || modal().classList.contains('hidden')) return;
          if (response.status === 404) {
            close();
            active.current = null;
            return;
          }
          if (!response.ok) return;
          const event = await response.json();
          if (active.current !== previous || modal().classList.contains('hidden')) return;
          show(
            {
              ...event,
              university: true,
              universityContentId: event.id,
              clubId: 0,
              clubName: event.organization?.name || 'Misr International University',
              clubImage: event.organization?.image
            },
            false
          );
        } catch {
          /* Keep the visible saved event while the connection recovers. */
        } finally {
          refresh = null;
        }
      })();
      return refresh;
    });
    return () => {
      modal()?.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKey);
    };
  }, [panel]);

  if (!panel) return null;
  const { event, opens } = shown;
  const params = event && pageParams(event);
  const facts = event
    ? [
        ['Date', event.date ? shortDate(event.date) : 'To be announced'],
        ['Time', siteTime(event.time)],
        ['Location', event.location]
      ].filter(([, value]) => String(value || '').trim())
    : [];
  let description = event?.description || '';
  if (event?.registrationEnabled === true && event.attendanceAudience) {
    description += `\n\n${event.attendanceAudience === 'members' ? (event.university ? 'MIU club members only.' : 'Club members only.') : 'Open to all MIU students.'}`;
  }
  const registration = registrationFor(event);
  const onLogo = () => {
    const current = active.current;
    if (!current) return;
    const index = window.miuEventPictures(current).findIndex(picture => picture.src === refs.image.current.getAttribute('src'));
    window.openMiuEventPhoto(window.miuEventPictures(current, 1400)[index], current.title);
  };
  return createPortal(
    <>
      <div className="modal-close-rail">
        <button id="eventModalClose" className="booth-sheet-close" type="button" aria-label="Close event" ref={refs.close} onClick={close}>
          ×
        </button>
      </div>
      <header className="booth-sheet-head">
        <button
          type="button"
          className="booth-sheet-logo"
          aria-label="Enlarge event image"
          aria-haspopup="dialog"
          ref={refs.logo}
          onClick={onLogo}
        >
          <img id="eventModalImage" className="" alt="" ref={refs.image} />
        </button>
        <div className="booth-sheet-heading">
          <span id="eventModalClub" className="booth-sheet-club">
            {event ? (event.university ? event.organization?.name || 'Misr International University' : event.clubName || '') : ''}
            <CollabAttribution collaborators={event?.collaborators} />
          </span>
          <h2 id="eventModalTitle">{event ? event.title || 'Event' : ''}</h2>
          <p id="eventModalAttendance" className="booth-sheet-status is-open" hidden={event?.attendanceEnabled !== true}>
            {event ? 'Attendance taken' : ''}
          </p>
        </div>
      </header>
      <div className="booth-sheet-body">
        <p id="eventModalMeta" className="event-modal-meta" hidden>
          {event
            ? [event.date ? longDate(event.date) : 'Date to be announced', siteTime(event.time), event.location].filter(Boolean).join(' · ')
            : ''}
        </p>
        <dl className="booth-sheet-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <span className="booth-sheet-icon">
                <svg {...svg}>{factIcons[label]}</svg>
              </span>
              <span>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </span>
            </div>
          ))}
        </dl>
        <section className="booth-sheet-about" hidden={event ? !description.trim() : undefined}>
          <h3>About this event</h3>
          <p id="eventModalDescription" className="event-modal-description">
            {description}
          </p>
        </section>
        <EventRegistration
          key={opens}
          {...registration}
          idPrefix="eventModal"
          formId="eventModalForm"
          feedbackId="eventModalFeedback"
          qrEventId={event ? event.universityContentId || event.id : ''}
        />
        <a
          className="booth-sheet-cta"
          hidden={event ? !params : undefined}
          href={params ? '/pages/event.html?' + new URLSearchParams(params) : undefined}
        >
          Full event page →
        </a>
      </div>
    </>,
    panel
  );
}
