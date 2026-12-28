// Reverse attendance: the student's rotating circular pass (/pages/attendance-qr.html), and what it shares
// with the scanner (scanner.jsx): the event list, the status line and the requests.
import { useEffect, useRef, useState } from 'react';
import { api as requestJson, cairoToday, clockTime } from '../../lib/helpers.js';

// Official event label: "Event title — Club · Wed, 22 Oct 2026 · 6:00 PM".
export const attendanceLabel = event => `${event.title} — ${eventWhen(event)}`;
// The same without the title, for under the list that already shows it.
export function eventWhen(event) {
  const organizer = event.source === 'miu' ? 'Misr International University' : event.logoLabel || 'Club event';
  let day = 'Date not set';
  if (/^\d{4}-\d{2}-\d{2}$/.test(event.date || ''))
    day = new Date(event.date + 'T12:00:00').toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  const time = event.time ? window.formatSiteTime?.(event.time) || event.time : 'Time not set';
  return `${organizer} · ${day} · ${time}`;
}

export const api = (url, options = {}) =>
  requestJson(
    url,
    { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } },
    'The operation could not be confirmed. Check your connection and refresh.'
  );
export const write = (url, body, method = 'POST') => api(url, { method, body: JSON.stringify(body) });
export const attendanceError = error =>
  error.code === 'SCHEDULE_REQUIRED' ? 'This event has no valid date or time. Ask the organizer.' : error.message;
export const parseRef = value => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};
export function endpointFor(value, suffix = '') {
  const ref = parseRef(value);
  if (!ref) throw new Error('Select an event first.');
  return `/api/reverse-attendance/${ref.source}/${ref.clubId}/${ref.eventIndex}${suffix}${ref.eventRequestId ? '?eventRequestId=' + ref.eventRequestId : ''}`;
}

// Events grouped Today / Upcoming / Past events / Date not set, as <optgroup>s.
function groupEvents(items) {
  const today = cairoToday();
  const rank = event => (!event.date ? 3 : event.date === today ? 0 : event.date > today ? 1 : 2);
  const names = ['Today', 'Upcoming', 'Past events', 'Date not set'];
  const sorted = items
    .slice()
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (rank(a) === 2 ? String(b.date).localeCompare(String(a.date)) : String(a.date || '').localeCompare(String(b.date || ''))) ||
        String(a.time || '').localeCompare(String(b.time || ''))
    );
  const groups = [];
  for (const event of sorted) {
    const name = names[rank(event)];
    if (groups.at(-1)?.name !== name) groups.push({ name, options: [] });
    groups.at(-1).options.push({
      value: JSON.stringify({
        source: event.source,
        clubId: event.clubId,
        eventIndex: event.eventIndex,
        eventRequestId: event.eventRequestId
      }),
      label: attendanceLabel(event)
    });
  }
  return groups;
}

// What both pages share: the event list, the status line (with a Sign in link after a 401),
// and a generation counter that discards answers for an event no longer selected.
export function useAttendanceEvents({ student, onChange }) {
  const [groups, setGroups] = useState(null);
  const [selected, setSelected] = useState('');
  const [selectDisabled, setSelectDisabled] = useState(!student);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatusState] = useState({ text: student ? '' : 'Loading assigned events…', signIn: false });
  const live = useRef({ generation: 0, selected: '', refreshing: false, redirecting: false });
  const setStatus = text => setStatusState({ text, signIn: false });
  const signInHref = () => '/pages/applicant-login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
  function signIn() {
    setStatusState(current => ({ ...current, signIn: true }));
    // Students' attendance comes from their own signed-in account: take them to sign in and straight back.
    if (student && !live.current.redirecting) {
      live.current.redirecting = true;
      setTimeout(() => location.assign(signInHref()), 900);
    }
  }
  // The address keeps the chosen event, so a reload opens the same one. (Inside the admin dashboard the address is its own.)
  const select = value => {
    live.current.selected = value;
    setSelected(value);
    const ref = parseRef(value);
    if (!ref || !location.pathname.startsWith('/pages/')) return;
    const url = new URL(location.href);
    for (const [name, part] of Object.entries(ref))
      if (part != null) url.searchParams.set(name, part);
      else url.searchParams.delete(name);
    if (url.href !== location.href) history.replaceState(history.state, '', url);
  };

  async function loadEvents() {
    if (live.current.refreshing) return;
    const previous = live.current.selected;
    const params = new URLSearchParams(location.search);
    live.current.refreshing = true;
    setLoadError(false);
    setSelectDisabled(true);
    setStatus(student ? 'Loading registered events…' : 'Loading assigned events…');
    const ticket = ++live.current.generation;
    onChange.current.reset();
    try {
      const data = await api('/api/reverse-attendance/' + (student ? 'my-events' : 'managed-events'));
      if (ticket !== live.current.generation) return;
      const nextGroups = groupEvents(data.items);
      const options = nextGroups.flatMap(group => group.options);
      setGroups(nextGroups);
      const matching =
        options.find(option => option.value === previous) ||
        (params.has('source') &&
          options.find(option => {
            const event = JSON.parse(option.value);
            return (
              event.source === params.get('source') &&
              event.clubId === Number(params.get('clubId')) &&
              (params.has('eventRequestId')
                ? event.eventRequestId === Number(params.get('eventRequestId'))
                : event.eventIndex === Number(params.get('eventIndex')))
            );
          }));
      // A select shows its first option when nothing matches, as browsers do.
      select(matching ? matching.value : options[0]?.value || '');
      if (!options.length) {
        await onChange.current.change();
        setStatus(
          student ? 'No registered events yet.' : data.all ? 'There are no events yet.' : 'No events are assigned to your account.'
        );
        return;
      }
      setSelectDisabled(false);
      await onChange.current.change();
    } catch (error) {
      if (ticket !== live.current.generation) return;
      setLoadError(true);
      setStatus(attendanceError(error));
      if (error.status === 401) signIn();
    } finally {
      live.current.refreshing = false;
    }
  }

  // An event that is added or taken away comes and goes by itself; the same list changes nothing on the page.
  async function followEvents() {
    if (live.current.refreshing || status.signIn) return;
    try {
      const data = await api('/api/reverse-attendance/' + (student ? 'my-events' : 'managed-events'));
      if (loadError || JSON.stringify(groupEvents(data.items)) !== JSON.stringify(groups)) await loadEvents();
    } catch {
      /* asked again in a while */
    }
  }

  const statusLine = (
    <p data-ra-status="" role="status" aria-live="polite" className={status.signIn ? 'ra-signin-notice' : undefined}>
      <span>{status.text}</span>
      {status.signIn && (
        <a className="primary-btn ra-signin-btn" href={signInHref()}>
          Sign in
        </a>
      )}
    </p>
  );
  const eventSelect = (props, placeholder) => (
    <select
      data-ra-event=""
      disabled={selectDisabled}
      value={selected}
      {...props}
      onChange={event => {
        select(event.target.value);
        void onChange.current.change();
      }}
    >
      {!groups ? (
        <option value="">{status.signIn ? 'Sign in to view events' : loadError ? 'Could not load events' : placeholder}</option>
      ) : !groups.length ? (
        <option value="">{student ? 'No registered events' : 'No assigned events'}</option>
      ) : (
        groups.map(group => (
          <optgroup key={group.name} label={group.name}>
            {group.options.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ))
      )}
    </select>
  );
  return {
    live,
    loadEvents,
    followEvents,
    setStatus,
    signIn,
    statusLine,
    eventSelect,
    hasEvents: Boolean(groups?.length),
    needsSignIn: status.signIn
  };
}

// Pauses work while the page is hidden, and stops on pagehide and when the device goes offline.
export function useLifecycle(actions) {
  useEffect(() => {
    const visibility = () => (document.hidden ? actions.current.stop() : actions.current.resume());
    const pagehide = () => actions.current.stop();
    const offline = () => actions.current.offline();
    const online = () => actions.current.online();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', pagehide);
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', pagehide);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, []);
}

// What the student reads under the pass: not scanned yet, saved, or why the scanner refused it.
const REFUSED = {
  device_used: ['red', '✕', 'Not saved', 'This phone already checked in another student. Use your own phone.'],
  verification_required: [
    'orange',
    '!',
    'Show your university card',
    'Another account was used on this phone. Staff save your attendance after checking the card.'
  ],
  checkout_qr: ['orange', '↺', 'You are already checked in', 'Nothing was counted twice. Show this QR again when you leave.'],
  checkin_qr: ['red', '✕', 'Not saved', 'The scanner is on Check out. Ask staff to switch it to Check in.']
};
export function passNote({ showing, attendedAt, checkedOutAt, lastScan } = {}) {
  if (checkedOutAt) return ['green', '✓', 'Check-out saved', `${clockTime(checkedOutAt)} · You can leave now.`];
  // A refusal from before the check-in is over once the check-in is saved.
  const refused =
    lastScan &&
    !['recorded', 'checked_out', 'duplicate', 'already_checked_out'].includes(lastScan.result) &&
    !(new Date(attendedAt || 0).getTime() > lastScan.at);
  if (refused) return REFUSED[lastScan.result] || ['red', '✕', 'Not saved', lastScan.message];
  if (attendedAt) return ['green', '✓', 'Check-in saved', `Saved at ${clockTime(attendedAt)}.`];
  return showing ? ['wait', '', 'Not scanned yet', 'Turns green once it is read.'] : null;
}

// "3 d 6 h", "5 h 12 min", and to the second in the last hour.
export function countdown(seconds) {
  const minutes = Math.floor(seconds / 60),
    hours = Math.floor(minutes / 60);
  return hours >= 24
    ? `${Math.floor(hours / 24)} d ${hours % 24} h`
    : hours
      ? `${hours} h ${minutes % 60} min`
      : `${minutes} min ${seconds % 60} s`;
}

export function StudentQr() {
  const qrRef = useRef(null);
  const shownKind = useRef('');
  const selectRef = useRef(null);
  const [clock, setClock] = useState('');
  // What the student needs now: 'in' until checked in, then 'out', and nothing after check-out. Never both.
  const [mode, setMode] = useState('');
  const [pass, setPass] = useState({});
  const passRef = useRef({}); // what the poll compares with, between renders
  const updatePass = value => {
    passRef.current = { ...passRef.current, ...value };
    setPass(passRef.current);
  };
  const timers = useRef({ timer: 0, countdown: 0, controller: null });
  const onChange = useRef({});
  const events = useAttendanceEvents({ student: true, onChange });
  const { live, setStatus } = events;

  function stopTimers() {
    clearTimeout(timers.current.timer);
    clearInterval(timers.current.countdown);
  }
  function clearQr() {
    stopTimers();
    qrRef.current?.replaceChildren();
  }
  // The pass on the screen stays until the next one is ready to show, so the page does not jump.
  async function loadQr() {
    stopTimers();
    if (!parseRef(live.current.selected) || document.hidden) return;
    const ticket = live.current.generation;
    timers.current.controller?.abort();
    timers.current.controller = new AbortController();
    try {
      const data = await api(endpointFor(live.current.selected, '/qr'), { signal: timers.current.controller.signal });
      if (ticket !== live.current.generation) return;
      const serverOffset = data.serverNow - Date.now();
      if (!data.available) qrRef.current?.replaceChildren();
      setStatus(data.message);
      setMode(!data.attended ? 'in' : data.available ? 'out' : '');
      updatePass({ showing: Boolean(data.available), attendedAt: data.attendedAt || null, checkedOutAt: data.checkedOutAt || null });
      // Checked in and check-out open: the server sends the check-out QR (available) for staff to scan.
      if (!data.available && (data.attended || data.state === 'closed')) {
        setClock('');
        if (!data.checkedOutAt) timers.current.timer = setTimeout(loadQr, 15000);
        return;
      }
      if (data.available) {
        if (ticket !== live.current.generation || Date.now() + serverOffset >= data.expiresAt) {
          if (ticket === live.current.generation) timers.current.timer = setTimeout(loadQr, 50);
          return;
        }
        if (!data.qrImageUrl) throw new Error('Circular attendance pass image is unavailable.');
        const img = document.createElement('img');
        img.className = 'activities-circle-pass';
        img.alt = `Rotating ${data.attended ? 'check-out' : 'check-in'} QR for ${selectRef.current?.selectedOptions[0]?.textContent || 'event'}`;
        img.src = data.qrImageUrl;
        try {
          await img.decode?.();
        } catch {
          /* shows its text instead */
        }
        if (ticket !== live.current.generation) return;
        qrRef.current?.replaceChildren(img);
        // On small phones the pass starts under the bottom bar: bring it into view when it appears or turns to Check out.
        const kind = data.attended ? 'out' : 'in';
        if (shownKind.current !== kind) qrRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
        shownKind.current = kind;
      }
      const deadline = data.available ? data.expiresAt : data.opensAt;
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((deadline - Date.now() - serverOffset) / 1000));
        setClock(data.available ? `QR refreshes in ${seconds}s` : `Opens in ${countdown(seconds)}`);
      };
      tick();
      timers.current.countdown = setInterval(tick, 250);
      timers.current.timer = setTimeout(loadQr, Math.min(15000, Math.max(100, deadline - Date.now() - serverOffset + 25)));
    } catch (error) {
      if (ticket !== live.current.generation || error.name === 'AbortError') return;
      clearQr();
      setMode('');
      setClock('');
      updatePass({ showing: false });
      setStatus(attendanceError(error));
      if (error.status === 401) events.signIn();
      else timers.current.timer = setTimeout(loadQr, !error.status || error.status >= 500 ? 5000 : 15000);
    }
  }
  // While the QR is on screen, ask every 4 seconds whether it was read, so the student knows before walking in.
  async function checkPass() {
    if (document.hidden || !parseRef(live.current.selected)) return;
    const ticket = live.current.generation,
      before = passRef.current;
    try {
      const value = await api(endpointFor(live.current.selected, '/qr/status'));
      if (ticket !== live.current.generation) return;
      updatePass(value);
      if (value.lastScan?.at !== before.lastScan?.at && value.lastScan)
        try {
          navigator.vibrate?.([80]);
        } catch {
          /* vibration unsupported */
        }
      if (value.attendedAt !== before.attendedAt || value.checkedOutAt !== before.checkedOutAt) void loadQr();
    } catch {
      /* the QR's own refresh reports connection problems */
    }
  }
  useEffect(() => {
    if (!pass.showing) return undefined;
    const poll = setInterval(checkPass, 4000);
    return () => clearInterval(poll);
  }, [pass.showing]);
  const stop = () => {
    live.current.generation++;
    clearQr();
    timers.current.controller?.abort();
  };
  onChange.current = {
    reset: () => {},
    change: () => {
      live.current.generation++;
      timers.current.controller?.abort();
      clearQr();
      shownKind.current = ''; // another event: its pass is brought into view too
      passRef.current = {};
      setPass({});
      return loadQr();
    }
  };
  const lifecycle = useRef();
  lifecycle.current = {
    stop,
    resume: () => void loadQr(),
    offline: () => {
      live.current.generation++;
      clearQr();
      setStatus('You are offline. Attendance cannot be confirmed until the connection returns.');
    },
    online: () => {
      if (parseRef(live.current.selected)) void onChange.current.change();
    }
  };
  useLifecycle(lifecycle);
  const note = passNote(pass);
  const refresh = () => (parseRef(live.current.selected) ? loadQr() : events.loadEvents());
  const follow = useRef();
  follow.current = events.followEvents;
  useEffect(() => {
    void events.loadEvents();
    const onRefresh = () => void refresh();
    window.addEventListener('dashboard:refresh', onRefresh);
    const timer = setInterval(() => !document.hidden && void follow.current(), 30_000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('dashboard:refresh', onRefresh);
      stop();
    };
  }, []);

  return (
    <>
      <header className="ra-scanner-heading">
        <div>
          <span className="ra-hero-eyebrow">STUDENT ATTENDANCE</span>
          <h1>My Attendance</h1>
          <p>Show your pass to staff.</p>
        </div>
      </header>{' '}
      <section className="ra-scanner-event" hidden={events.needsSignIn || !events.hasEvents}>
        <label>
          Registered event
          {events.eventSelect({ ref: selectRef }, 'Loading registered events…')}
        </label>
      </section>{' '}
      <section
        className={'ra-scanner-capture ra-student-pass-card' + (!events.hasEvents && !events.needsSignIn ? ' is-empty' : '')}
        data-scan-mode={mode || undefined}
      >
        {mode && !events.needsSignIn && events.hasEvents && (
          <div className="ra-mode-switch is-single">
            <strong data-ra-mode="">{mode === 'out' ? 'Check out' : 'Check in'}</strong>
          </div>
        )}
        {!events.hasEvents && !events.needsSignIn && (
          <div className="ra-student-empty-icon" aria-hidden="true">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
              <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4"></path>
            </svg>
          </div>
        )}
        <div
          data-ra-qr=""
          className="reverse-qr"
          role="img"
          aria-label={mode === 'out' ? 'Personal check-out QR' : 'Personal check-in QR'}
          ref={qrRef}
          hidden={events.needsSignIn || !events.hasEvents}
        ></div>{' '}
        {note && events.hasEvents && !events.needsSignIn && (
          <div className="ra-pass-note" data-tone={note[0]} role="status">
            <span className="ra-pass-note-icon" aria-hidden="true">
              {note[1]}
            </span>
            <div>
              <b>{note[2]}</b>
              <span>{note[3]}</span>
            </div>
          </div>
        )}{' '}
        {events.statusLine}{' '}
        <div className="ra-student-actions" hidden={events.needsSignIn}>
          <p data-ra-clock="" className="ra-clock-pill" hidden={!clock}>
            {clock}
          </p>
          {!events.hasEvents && (
            <a className="primary-btn" href="/pages/events.html">
              Explore events
            </a>
          )}
        </div>
      </section>
    </>
  );
}
