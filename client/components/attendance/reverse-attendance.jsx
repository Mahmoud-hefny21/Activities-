// Reverse attendance: the student's rotating circular pass (/pages/attendance-qr.html) and the
// scanner that attendance takers use (/pages/attendance-scanner.html and the admin Secure attendance tool).
import { useEffect, useRef, useState } from 'react';
import { decodeMiuCircleCode } from '../../../circle-code/circle-decoder.js';
import { api as requestJson } from '../../lib/helpers.js';

export function decodeFrame(pixels) {
  const { data, width, height } = pixels;
  return decodeMiuCircleCode(data, width, height);
}

export async function handleScan(code, handleExistingScan) {
  if (!code) return false;
  const response = await fetch('/api/qr/resolve-circle', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message || body.error || 'Could not verify this pass.');
    error.status = response.status;
    throw error;
  }
  const { payload } = body;
  if (typeof payload !== 'string') throw new Error('Invalid pass response.');
  return handleExistingScan(payload);
}

// Official event label: "Event title — Club · Wed, 22 Oct 2026 · 6:00 PM".
export function attendanceLabel(event) {
  const organizer = event.source === 'miu' ? 'Misr International University' : (event.logoLabel || 'Club event');
  let day = 'Date not set';
  if (/^\d{4}-\d{2}-\d{2}$/.test(event.date || '')) day = new Date(event.date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = event.time ? (window.formatSiteTime?.(event.time) || event.time) : 'Time not set';
  return `${event.title} — ${organizer} · ${day} · ${time}`;
}

const api = (url, options = {}) => requestJson(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } },
  'The operation could not be confirmed. Check your connection and refresh.');
const write = (url, body, method = 'POST') => api(url, { method, body: JSON.stringify(body) });
const attendanceError = error => error.code === 'SCHEDULE_REQUIRED'
  ? 'This event needs a valid date and start time. Ask the event organizer to update the event schedule. The QR opens 30 minutes before it starts and refreshes every 15 seconds.'
  : error.message;
const parseRef = value => { try { return JSON.parse(value); } catch { return null; } };
function endpointFor(value, suffix = '') {
  const ref = parseRef(value);
  if (!ref) throw new Error('Select an event first.');
  return `/api/reverse-attendance/${ref.source}/${ref.clubId}/${ref.eventIndex}${suffix}${ref.eventRequestId ? '?eventRequestId=' + ref.eventRequestId : ''}`;
}

// Events grouped Today / Upcoming / Past events / Date not set, as <optgroup>s.
function groupEvents(items) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  const rank = event => !event.date ? 3 : event.date === today ? 0 : event.date > today ? 1 : 2;
  const names = ['Today', 'Upcoming', 'Past events', 'Date not set'];
  const sorted = items.slice().sort((a, b) => rank(a) - rank(b)
    || (rank(a) === 2 ? String(b.date).localeCompare(String(a.date)) : String(a.date || '').localeCompare(String(b.date || '')))
    || String(a.time || '').localeCompare(String(b.time || '')));
  const groups = [];
  for (const event of sorted) {
    const name = names[rank(event)];
    if (groups.at(-1)?.name !== name) groups.push({ name, options: [] });
    groups.at(-1).options.push({ value: JSON.stringify({ source: event.source, clubId: event.clubId, eventIndex: event.eventIndex, eventRequestId: event.eventRequestId }), label: attendanceLabel(event) });
  }
  return groups;
}

// What both pages share: the event list, the status line (with a Sign in link after a 401),
// and a generation counter that discards answers for an event no longer selected.
function useAttendanceEvents({ student, onChange }) {
  const [groups, setGroups] = useState(null);
  const [selected, setSelected] = useState('');
  const [selectDisabled, setSelectDisabled] = useState(!student);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [status, setStatusState] = useState({ text: student ? '' : 'Loading assigned events…', signIn: false });
  const live = useRef({ generation: 0, selected: '', refreshing: false, redirecting: false });
  const setStatus = text => setStatusState({ text, signIn: false });
  const signInHref = () => '/pages/applicant-login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
  function signIn() {
    setStatusState(current => ({ ...current, signIn: true }));
    // Students' attendance comes from their own signed-in account: take them to sign in and straight back.
    if (student && !live.current.redirecting) { live.current.redirecting = true; setTimeout(() => location.assign(signInHref()), 900); }
  }
  const select = value => { live.current.selected = value; setSelected(value); };

  async function loadEvents() {
    if (live.current.refreshing) return;
    const previous = live.current.selected;
    const params = new URLSearchParams(location.search);
    live.current.refreshing = true; setRefreshing(true);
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
      const matching = options.find(option => option.value === previous) || (params.has('eventIndex') && options.find(option => {
        const event = JSON.parse(option.value);
        return event.source === params.get('source') && event.clubId === Number(params.get('clubId')) &&
          (params.has('eventRequestId') ? event.eventRequestId === Number(params.get('eventRequestId')) : event.eventIndex === Number(params.get('eventIndex')));
      }));
      // A select shows its first option when nothing matches, as browsers do.
      select(matching ? matching.value : options[0]?.value || '');
      if (!options.length) {
        await onChange.current.change();
        setStatus(student ? 'No registered events yet. Register from an event page first.' : 'No events are assigned to your account.');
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
      live.current.refreshing = false; setRefreshing(false);
    }
  }

  const statusLine = (
    <p data-ra-status="" role="status" aria-live="polite" className={status.signIn ? 'ra-signin-notice' : undefined}>
      <span>{status.text}</span>
      {status.signIn && <a className="primary-btn ra-signin-btn" href={signInHref()}>Sign in</a>}
    </p>
  );
  const eventSelect = (props, placeholder) => (
    <select data-ra-event="" disabled={selectDisabled} value={selected} {...props}
      onChange={event => { select(event.target.value); void onChange.current.change(); }}>
      {!groups ? <option value="">{status.signIn ? 'Sign in to view events' : loadError ? 'Could not load events' : placeholder}</option>
        : !groups.length ? <option value="">{student ? 'No registered events' : 'No assigned events'}</option>
          : groups.map(group => <optgroup key={group.name} label={group.name}>{group.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</optgroup>)}
    </select>
  );
  return { live, loadEvents, refreshing, setStatus, signIn, statusLine, eventSelect, hasEvents: Boolean(groups?.length), needsSignIn: status.signIn };
}

// Pauses work while the page is hidden, and stops on pagehide and when the device goes offline.
function useLifecycle(actions) {
  useEffect(() => {
    const visibility = () => document.hidden ? actions.current.stop() : actions.current.resume();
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
const clockTime = value => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const REFUSED = {
  device_used: ['red', '✕', 'Not saved', 'This phone already checked in another student. Use your own phone.'],
  verification_required: ['orange', '!', 'Show your university card', 'Another account was used on this phone. Staff save your attendance after checking the card.'],
  checkout_qr: ['orange', '↺', 'You are already checked in', 'Nothing was counted twice. Show this QR again when you leave.'],
  checkin_qr: ['red', '✕', 'Not saved', 'The scanner is on Check out. Ask staff to switch it to Check in.']
};
export function passNote({ showing, attendedAt, checkedOutAt, lastScan } = {}) {
  if (checkedOutAt) return ['green', '✓', 'Check-out saved', `${clockTime(checkedOutAt)} · You can leave now.`];
  // A refusal from before the check-in is over once the check-in is saved.
  const refused = lastScan && !['recorded', 'checked_out', 'duplicate', 'already_checked_out'].includes(lastScan.result) && !(new Date(attendedAt || 0).getTime() > lastScan.at);
  if (refused) return REFUSED[lastScan.result] || ['red', '✕', 'Not saved', lastScan.message];
  if (attendedAt) return ['green', '✓', 'Check-in saved', `Saved at ${clockTime(attendedAt)}.`];
  return showing ? ['wait', '', 'Not scanned yet', 'Turns green once it is read.'] : null;
}

export function StudentQr() {
  const qrRef = useRef(null);
  const selectRef = useRef(null);
  const [clock, setClock] = useState('');
  // What the student needs now: 'in' until checked in, then 'out', and nothing after check-out. Never both.
  const [mode, setMode] = useState('');
  const [pass, setPass] = useState({});
  const passRef = useRef({}); // what the poll compares with, between renders
  const updatePass = value => { passRef.current = { ...passRef.current, ...value }; setPass(passRef.current); };
  const timers = useRef({ timer: 0, countdown: 0, controller: null });
  const onChange = useRef({});
  const events = useAttendanceEvents({ student: true, onChange });
  const { live, setStatus } = events;

  function clearQr() { clearTimeout(timers.current.timer); clearInterval(timers.current.countdown); qrRef.current?.replaceChildren(); }
  async function loadQr() {
    clearQr(); if (!parseRef(live.current.selected) || document.hidden) return;
    const ticket = live.current.generation;
    timers.current.controller?.abort(); timers.current.controller = new AbortController();
    try {
      const data = await api(endpointFor(live.current.selected, '/qr'), { signal: timers.current.controller.signal });
      if (ticket !== live.current.generation) return;
      const serverOffset = data.serverNow - Date.now();
      setStatus(data.message);
      setMode(!data.attended ? 'in' : data.available ? 'out' : '');
      updatePass({ showing: Boolean(data.available), attendedAt: data.attendedAt || null, checkedOutAt: data.checkedOutAt || null });
      // Checked in and check-out open: the server sends the check-out QR (available) for staff to scan.
      if (!data.available && (data.attended || data.state === 'closed')) {
        setClock(data.checkedOutAt ? 'Checked out: ' + new Date(data.checkedOutAt).toLocaleString() : data.attendedAt ? 'Recorded: ' + new Date(data.attendedAt).toLocaleString() : '');
        return;
      }
      if (data.available) {
        if (ticket !== live.current.generation || Date.now() + serverOffset >= data.expiresAt) { if (ticket === live.current.generation) timers.current.timer = setTimeout(loadQr, 50); return; }
        if (!data.qrImageUrl) throw new Error('Circular attendance pass image is unavailable.');
        const img = document.createElement('img');
        img.className = 'activities-circle-pass';
        img.alt = `Rotating ${data.attended ? 'check-out' : 'check-in'} QR for ${selectRef.current?.selectedOptions[0]?.textContent || 'event'}`;
        img.src = data.qrImageUrl;
        qrRef.current?.replaceChildren(img);
      }
      const deadline = data.available ? data.expiresAt : data.opensAt;
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((deadline - Date.now() - serverOffset) / 1000));
        setClock(data.available ? `QR refreshes in ${seconds}s` : `QR available in ${Math.floor(seconds / 60)}m ${seconds % 60}s (${data.timeZone})`);
        if (!seconds) qrRef.current?.replaceChildren();
      };
      tick(); timers.current.countdown = setInterval(tick, 250);
      timers.current.timer = setTimeout(loadQr, Math.min(15000, Math.max(100, deadline - Date.now() - serverOffset + 25)));
    } catch (error) {
      if (ticket !== live.current.generation || error.name === 'AbortError') return;
      clearQr(); setMode(''); setClock(''); updatePass({ showing: false }); setStatus(attendanceError(error));
      if (error.status === 401) events.signIn();
      else if (!error.status || error.status >= 500) timers.current.timer = setTimeout(loadQr, 5000);
    }
  }
  // While the QR is on screen, ask every 4 seconds whether it was read, so the student knows before walking in.
  async function checkPass() {
    if (document.hidden || !parseRef(live.current.selected)) return;
    const ticket = live.current.generation, before = passRef.current;
    try {
      const value = await api(endpointFor(live.current.selected, '/qr/status'));
      if (ticket !== live.current.generation) return;
      updatePass(value);
      if (value.lastScan?.at !== before.lastScan?.at && value.lastScan) try { navigator.vibrate?.([80]); } catch { /* vibration unsupported */ }
      if (value.attendedAt !== before.attendedAt || value.checkedOutAt !== before.checkedOutAt) void loadQr();
    } catch { /* the QR's own refresh reports connection problems */ }
  }
  useEffect(() => {
    if (!pass.showing) return undefined;
    const poll = setInterval(checkPass, 4000);
    return () => clearInterval(poll);
  }, [pass.showing]);
  const stop = () => { live.current.generation++; clearQr(); timers.current.controller?.abort(); };
  onChange.current = {
    reset: () => {},
    change: () => { live.current.generation++; timers.current.controller?.abort(); clearQr(); passRef.current = {}; setPass({}); return loadQr(); }
  };
  const lifecycle = useRef();
  lifecycle.current = {
    stop, resume: () => void loadQr(),
    offline: () => { live.current.generation++; clearQr(); setStatus('You are offline. Attendance cannot be confirmed until the connection returns.'); },
    online: () => { if (parseRef(live.current.selected)) void onChange.current.change(); }
  };
  useLifecycle(lifecycle);
  // On small phones the pass starts under the bottom bar: bring it into view when it appears or turns to Check out.
  useEffect(() => { if (mode) qrRef.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' }); }, [mode]);
  const note = passNote(pass);
  const refresh = () => parseRef(live.current.selected) ? onChange.current.change() : events.loadEvents();
  useEffect(() => {
    void events.loadEvents();
    const onRefresh = () => void refresh();
    window.addEventListener('dashboard:refresh', onRefresh);
    return () => { window.removeEventListener('dashboard:refresh', onRefresh); stop(); };
  }, []);

  return (
    <>
      <header className="ra-scanner-heading">
        <div>
          <span className="ra-hero-eyebrow">STUDENT ATTENDANCE</span>
          <h1>My Attendance</h1>
          <p>Show your pass to staff. It refreshes every 15 seconds.</p>
        </div>
      </header>{' '}
      <nav className="miu-listing-nav ra-student-tabs" aria-label="Attendance pages">
        <a className="miu-intro-link" href="/pages/attendance-qr.html" aria-current="page">My QR</a>{' '}
        <a className="miu-intro-link" href="/?myForms=1&section=my-attendance">Attendance History</a>
      </nav>{' '}
      <section className="ra-scanner-event" hidden={events.needsSignIn}>
        <label>
          Registered event
          {events.eventSelect({ ref: selectRef }, 'Loading registered events…')}
        </label>
      </section>{' '}
      <section className={'ra-scanner-capture ra-student-pass-card' + (!events.hasEvents && !events.needsSignIn ? ' is-empty' : '')} data-scan-mode={mode || undefined}>
        {mode && !events.needsSignIn && events.hasEvents && (
          <div className="ra-mode-switch is-single"><strong data-ra-mode="">{mode === 'out' ? 'Check out' : 'Check in'}</strong></div>
        )}
        {!events.hasEvents && !events.needsSignIn && (
          <div className="ra-student-empty-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="14" y="3" width="7" height="7" rx="1.5"></rect>
              <rect x="3" y="14" width="7" height="7" rx="1.5"></rect>
              <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4"></path>
            </svg>
          </div>
        )}
        <div data-ra-qr="" className="reverse-qr" role="img" aria-label={mode === 'out' ? 'Personal check-out QR' : 'Personal check-in QR'} ref={qrRef} hidden={events.needsSignIn || !events.hasEvents}></div>{' '}
        {note && events.hasEvents && !events.needsSignIn && (
          <div className="ra-pass-note" data-tone={note[0]} role="status">
            <span className="ra-pass-note-icon" aria-hidden="true">{note[1]}</span><div><b>{note[2]}</b><span>{note[3]}</span></div>
          </div>
        )}{' '}
        {events.statusLine}{' '}
        <p data-ra-clock="" className="ra-clock-pill" hidden={events.needsSignIn || !clock}>{clock}</p>
        <div className="ra-student-actions" hidden={events.needsSignIn}>
          <button type="button" className="secondary-btn" data-ra-refresh="" disabled={events.refreshing}
            onClick={() => void refresh()}>Refresh status</button>
          {!events.hasEvents && <a className="primary-btn" href="/pages/events.html">Explore events</a>}
        </div>
      </section>
    </>
  );
}

// Colour per outcome: green checked in, orange already checked in (nothing saved twice), red phone or account problem.
const VERDICT = {
  recorded: ['green', '✓', 'CHECKED IN', 'Attendance saved. Let the student in.'],
  duplicate: ['orange', '↺', 'ALREADY CHECKED IN', 'Recorded earlier, so it was not counted again.'],
  device_used: ['red', '✕', 'PHONE ALREADY USED', 'This phone already checked in another student. The student must use their own phone.'],
  verification_required: ['red', '!', 'ACCOUNT SWITCHED ON THIS PHONE', 'Check the student’s university ID card before approving.'],
  checked_out: ['green', '✓', 'CHECKED OUT', 'Check-out saved. The student can leave.'],
  already_checked_out: ['orange', '↺', 'ALREADY CHECKED OUT', 'Checked out earlier, so nothing was changed.'],
  checkout_qr: ['red', '✕', 'THIS IS A CHECK-OUT QR', 'Nothing was saved. This student already checked in.'],
  checkin_qr: ['red', '✕', 'THIS IS A CHECK-IN QR', 'Nothing was saved. The student must show the Check out QR.'],
  not_checked_in: ['red', '✕', 'NOT CHECKED IN', 'There is no check-in to close. Switch to Check in first.']
};
const verdictFor = value => VERDICT[value.result] || (value.color === 'green' ? VERDICT.recorded : ['red', '✕', 'NOT ACCEPTED', 'Read the reason below.']);
export const toneFor = value => verdictFor(value)[0];
// Everything the scanner checked and did, one line each, so the person scanning can confirm it.
function scanSteps(value) {
  const read = ['ok', 'QR read and still valid'];
  if (value.result === 'recorded') return [read,
    ['ok', value.registrationStatus === 'registered' ? 'Registered for this event' : 'Open entry, no registration needed'],
    ['ok', 'Phone not used by another student'],
    ...(value.cardChecked ? [['ok', 'University card checked']] : []),
    ...(value.loginNote ? [['note', value.loginNote]] : []),
    ['ok', 'Check-in saved once']];
  if (value.result === 'checked_out') return [read, ['ok', 'Checked in earlier'], ['ok', 'Check-out saved']];
  if (['duplicate', 'already_checked_out'].includes(value.result)) return [read, ['note', 'Already saved earlier'], ['ok', 'Not counted twice']];
  if (value.result || value.refused) return [...(VERDICT[value.result] ? [read] : [['no', 'QR not accepted']]), ['no', 'Nothing was saved']];
  return [];
}
const STEP_ICON = { ok: '✓', note: '!', no: '✕' };
const when = value => value ? new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';

// "30 min (partial, 25% of 2 h)", the wording of the sheets, in plain words for the person scanning.
export function stayLines(stayed) {
  const [, time, kind] = /^(.+?) \((full|partial)\b.*\)$/.exec(stayed || '') || [];
  if (!time) return stayed ? [`Stayed ${stayed}`] : [];
  return kind === 'full' ? [`Stayed ${time} \u00b7 full attendance`] : ['Left before the event ended', `Stayed ${time} \u00b7 partial attendance`];
}

function ScanResult({ value }) {
  const [, icon, title, hint] = verdictFor(value);
  const facts = [['Role', value.participation], ['Clubs', value.membership],
    ['Registration', value.registrationStatus], [value.result === 'duplicate' ? 'First check-in' : 'Check-in time', when(value.attendedAt)],
    ['Check-out time', when(value.checkedOutAt)], ['Time at event', value.stayed],
    ['Event', [value.eventTitle, value.eventType].filter(Boolean).join(' · ')]].filter(([, item]) => item);
  return (
    <>
      {/* Only what is needed at a glance; everything the scanner checked is one tap away. */}
      <div className="ra-verdict"><span className="ra-verdict-icon" aria-hidden="true">{icon}</span><b>{title}</b></div>
      {value.name && <p className="ra-result-name">{value.name}</p>}
      {value.name && <p className="ra-result-id">{[value.universityId, value.major].filter(Boolean).join(' \u00b7 ')}</p>}
      <strong>{VERDICT[value.result] ? hint : value.message}</strong>
      {stayLines(value.stayed).map(line => <p className="ra-result-extra" key={line}>{line}</p>)}
      {value.result === 'duplicate' && <p className="ra-result-extra">First check-in: {when(value.attendedAt)}</p>}
      {value.loginNote && <p className="ra-result-extra">{value.loginNote}</p>}
      {value.result === 'verification_required' && <p className="ra-result-extra">{value.canVerify ? 'Card is right? Save it in the form below.' : 'Ask the event Faculty Advisor to check the card and scan again.'}</p>}
      {value.name && <details className="ra-result-details"><summary>Details</summary>
        <ul className="ra-steps">{scanSteps(value).map(([tone, text]) => <li key={text} data-tone={tone}><span aria-hidden="true">{STEP_ICON[tone]}</span>{text}</li>)}</ul>
        <dl className="ra-result-facts">{facts.map(([label, item]) => <div key={label}><dt>{label}</dt><dd>{item}</dd></div>)}</dl>
      </details>}
    </>
  );
}

// Feel and hear the result without looking: one buzz for OK, two for a warning, three for refused.
function signal(color) {
  const pattern = color === 'green' ? [80] : color === 'orange' ? [120, 80, 120] : [200, 80, 200, 80, 200];
  try { navigator.vibrate?.(pattern); } catch { /* vibration unsupported */ }
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)(), tone = audio.createOscillator(), gain = audio.createGain();
    tone.frequency.value = color === 'green' ? 880 : color === 'orange' ? 520 : 220; gain.gain.value = 0.08;
    tone.connect(gain).connect(audio.destination); tone.start(); tone.stop(audio.currentTime + (color === 'green' ? 0.15 : 0.4));
  } catch { /* audio unavailable */ }
}

// The scanner works while check-in or check-out is open; check-out runs until 2 hours after the event end.
const scanOpen = w => w?.state === 'open' || w?.checkoutState === 'open';
const scanClosesAt = w => Math.max(w?.state === 'open' ? w.endsAt || 0 : 0, w?.checkoutState === 'open' ? w.checkoutClosesAt || 0 : 0);

export function Scanner() {
  const [mode, setMode] = useState('in');
  const [details, setDetails] = useState('');
  const [result, setResult] = useState(null);
  const [resultVersion, setResultVersion] = useState(0);
  const [verifyVisible, setVerifyVisible] = useState(false);
  const [nextVisible, setNextVisible] = useState(false);
  const [nextDisabled, setNextDisabled] = useState(false);
  const [settings, setSettings] = useState(null);
  const [settingsFeedback, setSettingsFeedback] = useState('');
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsCollapsed, setSettingsCollapsed] = useState(false);
  const [camera, setCamera] = useState({ open: false, buttonDisabled: true, closeHidden: true, videoHidden: true });
  const videoRef = useRef(null);
  const verifyRef = useRef(null);
  const resultRef = useRef(null);
  const onChange = useRef({});
  const events = useAttendanceEvents({ student: false, onChange });
  const { live, setStatus } = events;
  // Mutable scanner state the camera loop reads between renders.
  const scan = useRef({ mode: 'in', stream: null, frame: 0, detector: null, paused: true, scanning: false, window: null, serverOffset: 0,
    verificationToken: null, cameraGeneration: 0, lastCode: '', lastCodeAt: 0, canvas: null, context: null, cropStep: 0 });
  const s = scan.current;
  const endpoint = suffix => endpointFor(live.current.selected, suffix);

  function stopCamera() {
    s.cameraGeneration++;
    cancelAnimationFrame(s.frame);
    s.stream?.getTracks().forEach(track => track.stop());
    s.stream = null; s.paused = true;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera({ open: false, buttonDisabled: !scanOpen(s.window), closeHidden: true, videoHidden: true });
  }

  function showResult(value) {
    setResult(value);
    signal(toneFor(value));
    s.verificationToken = value.verificationToken;
    setVerifyVisible(Boolean(value.result === 'verification_required' && value.canVerify && s.verificationToken));
    setResultVersion(version => version + 1); // resets the verification form
    setNextVisible(true);
  }

  // The camera waits until the person scanning has seen the result and pressed Confirm.
  useEffect(() => { if (resultVersion) resultRef.current?.scrollIntoView?.({ block: 'center', behavior: 'instant' }); }, [resultVersion]);

  async function loadOverview() {
    if (!parseRef(live.current.selected)) return;
    const ticket = live.current.generation;
    try {
      const value = await api(endpoint());
      if (ticket !== live.current.generation) return;
      s.window = value;
      s.serverOffset = value.serverNow - Date.now();
      setStatus(value.message || (value.state === 'waiting'
        ? `Scanning opens ${new Date(value.opensAt).toLocaleString()}.`
        : value.state === 'open' ? 'Ready to scan.' + (value.checkoutState === 'unavailable' && value.checkoutMessage ? ' ' + value.checkoutMessage : '') : value.checkoutState === 'open'
          ? `Check-in is closed. Check-out is open until ${new Date(value.checkoutClosesAt).toLocaleString([], { timeStyle: 'short' })}.`
          : 'Attendance is closed for this event.'));
      if (value.state !== 'open' && value.checkoutState === 'open' && s.mode === 'in') { s.mode = 'out'; setMode('out'); }
      setDetails(`${attendanceLabel({ title: value.title, source: value.eventType === 'miu' ? 'miu' : 'club', logoLabel: value.clubName || value.logoLabel, date: value.date, time: value.time })} · ${value.registrationCount} registered / ${value.registrationCapacity ?? 'unlimited'} places · ${value.attendanceCount} attended · ${value.checkedOutCount ?? 0} checked out`);
      setCamera(current => ({ ...current, buttonDisabled: !scanOpen(value) }));
      setSettings(value.canManageCapacity ? {
        key: Date.now(), capacity: value.registrationCapacity ?? '', timeZone: value.settings?.timeZone || 'Africa/Cairo',
        endTime: value.settings?.endTime || '', cancellationEnabled: value.settings?.cancellationEnabled === true
      } : null);
    } catch (error) {
      if (ticket !== live.current.generation) return;
      s.window = null; setStatus(attendanceError(error)); stopCamera();
      if (error.status === 401) events.signIn();
    }
  }

  // Returns true when the server answered (green, orange or red), false when nothing was sent or it failed.
  async function submitToken(value, verified = false, resolved = false) {
    // The camera reads the same pass many times a second; submitCircleCode already de-duplicates resolved codes.
    if (!verified && !resolved && value === s.lastCode && Date.now() - s.lastCodeAt < 4000) return false;
    // A camera scan keeps its own code there, so the same pass is not read again right after Confirm.
    if (!verified && !resolved) { s.lastCode = value; s.lastCodeAt = Date.now(); }
    if (!parseRef(live.current.selected)) {
      showResult({ color: 'red', message: events.hasEvents ? 'Choose the assigned event first, then validate the code.' : 'No events are assigned to your account, so codes cannot be validated here.' });
      setStatus('Choose an assigned event first.');
      return false;
    }
    if (s.scanning) { setStatus('Still validating the previous code…'); return false; }
    s.scanning = true; s.paused = true; setNextDisabled(true);
    const ticket = live.current.generation; setStatus('Validating with the server…');
    try {
      const form = verifyRef.current;
      const answer = await write(endpoint(s.mode === 'out' && !verified ? '/checkout' : '/scan'), verified
        ? { verificationToken: s.verificationToken, verifiedIdentity: form.elements.verified.checked, verificationNote: form.elements.note.value }
        : { token: value });
      if (ticket !== live.current.generation) return false;
      if (['recorded', 'checked_out'].includes(answer.result) && answer.savedToDatabase !== true) throw new Error('Attendance was not confirmed by the database.');
      // Show the verdict at once; the event totals refresh in the background.
      showResult(answer); setStatus(answer.message);
      if (['recorded', 'checked_out'].includes(answer.result)) void loadOverview();
      return true;
    } catch (error) {
      if (ticket === live.current.generation) { showResult({ color: 'red', refused: error.status < 500, message: error.message }); setStatus(error.message); }
      // Other refusals are about one student (not registered, old QR): the camera stays open for the next one.
      if (error.status === 401 || error.code === 'UNAUTHORIZED_SUPERVISOR') stopCamera();
      return Boolean(error.status);
    } finally { s.scanning = false; setNextDisabled(false); }
  }

  async function submitCircleCode(code) {
    if (!code) return false;
    if (code === s.lastCode && Date.now() - s.lastCodeAt < 4000) return false;
    if (!parseRef(live.current.selected)) {
      showResult({ color: 'red', message: events.hasEvents ? 'Choose the assigned event first, then validate the code.' : 'No events are assigned to your account, so codes cannot be validated here.' });
      setStatus('Choose an assigned event first.');
      return false;
    }
    if (s.scanning) { setStatus('Still validating the previous code…'); return false; }
    s.lastCode = code; s.lastCodeAt = Date.now();
    s.scanning = true; s.paused = true; setNextDisabled(true);
    const ticket = live.current.generation; setStatus('Verifying circular pass…');
    try {
      let resolvedPayload;
      await handleScan(code, payload => { resolvedPayload = payload; });
      if (ticket !== live.current.generation) return false;
      s.scanning = false;
      return await submitToken(resolvedPayload, false, true);
    } catch (error) {
      if (ticket === live.current.generation) {
        const failure = { color: 'red', refused: error.status < 500, message: error.message || 'Could not verify this pass.' };
        showResult(failure); setStatus(failure.message);
      }
      if ([401, 403].includes(error.status)) stopCamera();
      return Boolean(error.status);
    } finally { s.scanning = false; setNextDisabled(false); }
  }

  function decodeRegion(source, sx, sy, sw, sh, maxDim = 960) {
    if (!s.canvas) { s.canvas = document.createElement('canvas'); s.context = s.canvas.getContext('2d', { willReadFrequently: true }); }
    const { canvas, context } = s;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return decodeFrame(image) || '';
  }

  function decode(source, width, height) {
    if (!width || !height) return '';
    const minSide = Math.min(width, height);
    const squareAt = (fraction) => {
      const side = Math.max(120, Math.round(minSide * fraction));
      const sx = Math.max(0, Math.round((width - side) / 2));
      const sy = Math.max(0, Math.round((height - side) / 2));
      return decodeRegion(source, sx, sy, Math.min(side, width - sx), Math.min(side, height - sy), 840);
    };
    // The video fills the square viewport (object-fit: cover), so the visible area is the centred
    // square of side minSide and the guide ring covers 84% of it. Read the ring plus a small margin
    // every frame, and one fallback crop per frame (pass held closer, full square, whole frame).
    const first = squareAt(0.92);
    if (first) return first;
    const step = s.cropStep++ % 3;
    return step === 0 ? squareAt(0.72) : step === 1 ? squareAt(1.0) : decodeRegion(source, 0, 0, width, height, 960);
  }

  async function openCamera() {
    if (!scanOpen(s.window)) return;
    stopCamera(); const ticket = s.cameraGeneration; setStatus('Requesting camera access…');
    setCamera(current => ({ ...current, buttonDisabled: true, closeHidden: false }));
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('Camera scanning requires HTTPS and a supported browser.');
      let opened;
      try {
        opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1080 }, height: { ideal: 1080 } },
          audio: false
        });
      } catch {
        opened = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
      }
      if (ticket !== s.cameraGeneration) { opened.getTracks().forEach(track => track.stop()); return; }
      const [videoTrack] = opened.getVideoTracks();
      if (videoTrack?.applyConstraints) {
        const caps = videoTrack.getCapabilities?.() || {};
        const advanced = [];
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) advanced.push({ focusMode: 'continuous' });
        if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) advanced.push({ exposureMode: 'continuous' });
        if (advanced.length) videoTrack.applyConstraints({ advanced }).catch(() => {});
      }
      s.stream = opened;
      const video = videoRef.current;
      video.srcObject = s.stream;
      video.hidden = false;
      await video.play();
      if (ticket !== s.cameraGeneration) return;
      setCamera(current => ({ ...current, open: true, videoHidden: false }));
      s.paused = false;
      setStatus('Align the circular MIU pass inside the ring.');
      video.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      let last = 0;
      const loop = async time => {
        if (!s.stream || ticket !== s.cameraGeneration) return;
        if (scanClosesAt(s.window) && Date.now() + s.serverOffset >= scanClosesAt(s.window)) { stopCamera(); setStatus('Attendance has closed for this event.'); return; }
        if (!s.paused && !s.scanning && time - last > 100 && video.readyState >= 2) {
          last = time;
          try { const code = decode(video, video.videoWidth, video.videoHeight); if (code && ticket === s.cameraGeneration) await submitCircleCode(code); }
          catch { setStatus('Could not read this frame. Hold the circular pass steady inside the ring.'); }
        }
        if (s.stream && ticket === s.cameraGeneration) s.frame = requestAnimationFrame(loop);
      };
      s.frame = requestAnimationFrame(loop);
    } catch (error) {
      if (ticket !== s.cameraGeneration) return;
      stopCamera();
      setStatus(error.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in browser settings.'
        : error.name === 'NotReadableError' ? 'The camera is already in use. Close the other app and try again.' : error.message);
    }
  }

  function clearEvent() {
    s.window = null; stopCamera();
    setDetails(''); setResult(null); setVerifyVisible(false); setNextVisible(false); setSettings(null); setSettingsCollapsed(false); s.verificationToken = null;
  }
  onChange.current = {
    reset: () => { s.window = null; stopCamera(); },
    change: () => { live.current.generation++; clearEvent(); return loadOverview(); }
  };
  const lifecycle = useRef();
  lifecycle.current = {
    stop: () => { live.current.generation++; stopCamera(); },
    resume: () => void loadOverview(),
    offline: () => { live.current.generation++; stopCamera(); setStatus('You are offline. Attendance cannot be confirmed until the connection returns.'); },
    online: () => { if (parseRef(live.current.selected)) void onChange.current.change(); }
  };
  useLifecycle(lifecycle);
  useEffect(() => {
    void events.loadEvents();
    const onRefresh = () => { if (s.stream) void loadOverview(); else void events.loadEvents(); };
    window.addEventListener('dashboard:refresh', onRefresh);
    return () => { window.removeEventListener('dashboard:refresh', onRefresh); live.current.generation++; stopCamera(); };
  }, []);

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setSettingsBusy(true);
    try {
      const answer = await write(endpoint('/settings'), {
        capacity: form.elements.capacity.value === '' ? null : Number(form.elements.capacity.value), timeZone: form.elements.timeZone.value,
        endTime: form.elements.endTime.value, cancellationEnabled: form.elements.cancellationEnabled.checked
      }, 'PUT');
      if (answer.savedToDatabase !== true) throw new Error('The settings were not confirmed.');
      await loadOverview();
      setSettingsFeedback(answer.message);
      setSettingsCollapsed(true);
    } catch (error) { setSettingsFeedback(error.message); }
    finally { setSettingsBusy(false); }
  }

  function next() {
    s.paused = false; s.verificationToken = null; s.lastCodeAt = Date.now(); // the phone in front may still show the same pass
    setResult(null); setVerifyVisible(false); setNextVisible(false);
    setStatus(s.stream ? 'Ready for the next student.' : 'Open the scanner for the next student.');
  }

  return (
    <>
      <header className="ra-scanner-heading">
        <div>
          <span className="ra-hero-eyebrow">EVENT ATTENDANCE</span>
          <h1>Attendance Scanner</h1>
          <p>Scan student QR passes for check-in and check-out.</p>
        </div>
        <button type="button" className="secondary-btn" data-ra-refresh="" disabled={events.refreshing}
          onClick={() => void events.loadEvents()}>Refresh events</button>
      </header>{' '}
      <section className="ra-scanner-event" aria-label="Assigned event">
        <label htmlFor="scannerEvent">Assigned event</label>{' '}
        {events.eventSelect({ id: 'scannerEvent' }, 'Loading assigned events…')}{' '}
        <p data-ra-details="" hidden={!details}>{details}</p>
      </section>{' '}
      <section className="ra-scanner-capture" aria-label="Scan attendance" data-scan-mode={mode}>
        <div className="miu-listing-nav ra-mode-switch" role="group" aria-label="Scan mode">
          {[['in', 'Check in'], ['out', 'Check out']].map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => {
              s.mode = value; s.lastCode = ''; setMode(value);
              setStatus(value === 'out' ? 'Check-out mode: scan the pass of each student who is leaving.' : 'Check-in mode: scan the pass of each arriving student.');
            }}>{label}</button>
          ))}
        </div>{' '}
        {/* The result takes the camera's place, with Confirm right under it: nobody has to scroll. */}
        <div className="ra-scanner-stage">
          <div className="ra-scanner-viewport" data-scan-tone={result ? toneFor(result) : undefined}>
            <video data-ra-video="" playsInline muted aria-label="Attendance scanner camera" hidden={camera.videoHidden} ref={videoRef}></video>{' '}
            <div className="ra-circle-guide" aria-hidden="true" hidden={camera.videoHidden}>
              <span className="ra-circle-reticle"></span>
              <span className="ra-circle-hint">{mode === 'out' ? 'Check-out · Fit pass inside ring' : 'Check-in · Fit pass inside ring'}</span>
            </div>{' '}
            <div className="ra-scanner-idle" hidden={!camera.videoHidden}>
              <div className="ra-idle-ring" aria-hidden="true">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" strokeDasharray="3 2.5"></circle>
                  <circle cx="12" cy="12" r="5"></circle>
                  <circle cx="12" cy="12" r="1.4" fill="currentColor"></circle>
                </svg>
              </div>{' '}
              <p>Align the student’s circular QR pass inside the ring.</p>
            </div>
          </div>{' '}
          <section data-ra-result="" className="reverse-attendance-result" ref={resultRef} role="status" aria-live="polite" hidden={!result} data-color={result ? toneFor(result) : undefined}>
            {result && <ScanResult value={result} />}
          </section>{' '}
        </div>{' '}
        <button className="primary-btn ra-next-btn" type="button" data-ra-next="" hidden={!nextVisible} disabled={nextDisabled} onClick={next}>{verifyVisible ? 'Skip, scan next student' : 'Confirm & scan next student'}</button>{' '}
        <form data-ra-verify="" className="ra-verify-card" hidden={!verifyVisible} key={resultVersion} ref={verifyRef} onSubmit={event => { event.preventDefault(); void submitToken('', true); }}>
          <p>Verify the student’s name and MIU ID against their university card.</p>{' '}
          <label className="reverse-checkbox">
            <input name="verified" type="checkbox" required />{' '}
            I verified this student’s university card
          </label>{' '}
          <label>
            Verification note
            <textarea name="note" required minLength="5" maxLength="500" />
          </label>{' '}
          <button className="primary-btn" type="submit">Confirm verified attendance</button>
        </form>{' '}
        <div hidden={Boolean(result)}>{events.statusLine}</div>{' '}
        <div className="reverse-attendance-actions">
          <button type="button" className="primary-btn" data-ra-camera="" hidden={camera.open} disabled={camera.buttonDisabled} onClick={openCamera}>Open scanner</button>{' '}
          <button type="button" className="secondary-btn" data-ra-close="" hidden={camera.closeHidden} onClick={stopCamera}>Close camera</button>
        </div>
      </section>{' '}
      <form data-ra-settings="" className={`ra-settings-card${settingsCollapsed ? ' is-collapsed' : ''}`} hidden={!settings} key={settings?.key} onSubmit={saveSettings}>
        <div className="ra-settings-head">
          <div>
            <h2>{"Capacity & attendance schedule"}</h2>{' '}
            <p>{settingsCollapsed
              ? [settings?.capacity === '' || settings?.capacity == null ? 'Unlimited' : `${settings.capacity} max`, settings?.timeZone || 'Africa/Cairo', settings?.endTime ? `Ends ${window.formatSiteTime?.(settings.endTime) || settings.endTime}` : ''].filter(Boolean).join(' · ')
              : 'Lowering capacity keeps existing registrations. Check-out stays open 2 hours after the event end time, then everyone left is checked out automatically.'}</p>
          </div>
          <button type="button" className="secondary-btn ra-settings-toggle" aria-expanded={!settingsCollapsed} onClick={() => setSettingsCollapsed(value => !value)}>
            {settingsCollapsed ? 'Edit' : 'Minimize'}
          </button>
        </div>{' '}
        <div className="ra-settings-body" hidden={settingsCollapsed}>
          <div className="ra-settings-grid">
            <label>
              Max registrations
              <input name="capacity" type="number" min="0" max="100000" step="1" placeholder="Unlimited" defaultValue={settings?.capacity ?? ''} />
            </label>{' '}
            <label>
              Event timezone
              <input name="timeZone" defaultValue={settings?.timeZone || 'Africa/Cairo'} required maxLength="80" />
            </label>{' '}
            <label>
              Event end time
              <input name="endTime" type="time" defaultValue={settings?.endTime || ''} required />
            </label>
          </div>{' '}
          <label className="reverse-checkbox">
            <input name="cancellationEnabled" type="checkbox" defaultChecked={settings?.cancellationEnabled === true} />{' '}
            Allow students to cancel before event starts
          </label>{' '}
          <button className="primary-btn" type="submit" disabled={settingsBusy}>{"Save capacity & schedule"}</button>
        </div>{' '}
        <p data-ra-settings-feedback="" role="status">{settingsFeedback}</p>
      </form>
    </>
  );
}
