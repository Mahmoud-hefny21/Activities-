// The attendance scanner. The only one on the website: everyone who may scan (club leaders, Faculty Advisors,
// staff, assigned members) uses it at /pages/attendance-scanner.html, and admins in the Secure attendance tool.
// Change it here and it changes for all of them. Styles: public/assets/css/pages/attendance-scanner.css.
import { clockTime, dateTime, timeAgo } from '../../lib/helpers.js';
import { useEffect, useRef, useState } from 'react';
import { decodeMiuCircleCode, findMiuCirclePass } from '../../../circle-code/circle-decoder.js';
import { eventWhen, api, write, attendanceError, parseRef, endpointFor, useAttendanceEvents, useLifecycle } from './student-qr.jsx';

export function decodeFrame(pixels) {
  const { data, width, height } = pixels;
  return decodeMiuCircleCode(data, width, height);
}

export async function resolvePass(code) {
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
  return payload;
}

// A pass counts only when it was read the same way at least three times over half a second: one glance at a phone
// passing by, or one wrong reading, saves nothing.
export function holdPass(held, code, time) {
  const same = held?.code === code;
  const next = same ? { ...held, last: time, reads: held.reads + 1 } : { code, since: time, last: time, reads: 1 };
  return { ...next, sure: next.reads >= 3 && time - next.since >= 500 };
}

// What the student has to change, shown over the camera while their pass is not confirmed. `pass` is where it is in the
// picture and how wide (parts of the picture's width); null when there is none. The words stay 1.5 s after the pass is gone.
export const TIPS = { hold: 'Hold still', shake: 'Don’t shake', closer: 'Move closer' };
// A phone held still in the frame, a phone between two waves, arrows that bring it in, and an arrow through a door.
const ICONS = {
  hold: 'M9 7h6v10H9zM4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
  shake: 'M8 5h8v14H8zM4.5 8v8M1.5 10v4M19.5 8v8M22.5 10v4',
  closer: 'M4 4l6 6M10 5v5H5M20 4l-6 6M14 5v5h5M4 20l6-6M10 19v-5H5M20 20l-6-6M14 19v-5h5',
  in: 'M14 4h5v16h-5M4 12h10M10 8l4 4-4 4',
  out: 'M10 4H5v16h5M10 12h10M16 8l4 4-4 4'
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);
export function watchPass(watch, { code, pass, time }) {
  const still = size => (size < 0.35 ? 'closer' : 'hold');
  if (!pass && code) return { ...watch, tip: 'hold', until: time + 1500 };
  if (!pass) return time < watch.until ? { ...watch, tip: watch.tip || (watch.frames > 1 ? still(watch.last.size) : '') } : {}; // a shaken pass leaves the picture for moments
  const fresh = !watch.last || time - watch.since > 1200;
  const since = fresh ? time : watch.since,
    path = fresh ? 0 : watch.path + Math.hypot(pass.x - watch.last.x, pass.y - watch.last.y);
  const next = { since, path, last: pass, frames: (watch.frames || 0) + 1, until: time + 1500, tip: watch.tip };
  // Bringing the phone in front of the camera is not shaking: nothing is said before 0.6 s.
  if (code) next.tip = still(pass.size);
  else if (time - since >= 600) next.tip = path / (time - since) > 0.00035 ? 'shake' : still(pass.size);
  return next;
}

// Colour per outcome: green checked in, orange already checked in (nothing saved twice), red phone or account problem.
const VERDICT = {
  recorded: ['green', '✓', 'CHECKED IN', 'Attendance saved. Let the student in.'],
  duplicate: ['orange', '↺', 'ALREADY CHECKED IN', 'Recorded earlier, so it was not counted again.'],
  device_used: ['red', '✕', 'PHONE ALREADY USED', 'This phone already checked in another student. The student must use their own phone.'],
  verification_required: ['red', '!', 'ACCOUNT SWITCHED ON THIS PHONE', 'Check the student’s university ID card before approving.'],
  checked_out: ['green', '✓', 'CHECKED OUT', 'Saved. The student can leave.'],
  already_checked_out: ['orange', '↺', 'ALREADY CHECKED OUT', 'Checked out earlier, so nothing was changed.'],
  checkout_qr: ['red', '✕', 'THIS IS A CHECK-OUT QR', 'Nothing was saved. This student already checked in.'],
  checkin_qr: ['red', '✕', 'THIS IS A CHECK-IN QR', 'Nothing was saved. The student must show the Check out QR.'],
  added: ['green', '✓', 'ADDED', 'Goes to the Faculty Advisor with the list.'],
  not_checked_in: ['red', '✕', 'NOT CHECKED IN', 'There is no check-in to close. Switch to Check in first.']
};
const verdictFor = value =>
  VERDICT[value.result] || (value.color === 'green' ? VERDICT.recorded : ['red', '✕', 'NOT ACCEPTED', 'Read the reason below.']);
export const toneFor = value => verdictFor(value)[0];
// Everything the scanner checked and did, one line each, so the person scanning can confirm it.
function scanSteps(value) {
  const read = ['ok', 'QR read and still valid'];
  if (value.result === 'recorded')
    return [
      read,
      ['ok', value.registrationStatus === 'registered' ? 'Registered for this event' : 'Open entry, no registration needed'],
      ['ok', 'Phone not used by another student'],
      ...(value.cardChecked ? [['ok', 'University card checked']] : []),
      ...(value.loginNote ? [['note', value.loginNote]] : []),
      ['ok', 'Check-in saved once']
    ];
  if (value.result === 'added') return [['ok', 'Added to the list']];
  if (value.result === 'checked_out') return [read, ['ok', 'Checked in earlier'], ['ok', 'Check-out saved']];
  if (['duplicate', 'already_checked_out'].includes(value.result))
    return [read, ['note', 'Already saved earlier'], ['ok', 'Not counted twice']];
  if (value.result || value.refused)
    return [...(VERDICT[value.result] ? [read] : [['no', 'QR not accepted']]), ['no', 'Nothing was saved']];
  return [];
}
const STEP_ICON = { ok: '✓', note: '!', no: '✕' };

// "30 min of 2 h (left early)" and "2 h (full attendance)", the wording of the sheets, on lines for the person scanning.
export function stayLines(stayed) {
  const [, time, kind] = /^(.+?) \((full attendance|left early)\)$/.exec(stayed || '') || [];
  if (!time) return stayed ? [`Stayed ${stayed}`] : [];
  return kind === 'left early' ? ['Left before the event ended', `Stayed ${time}`] : [`Stayed ${time} \u00b7 full attendance`];
}

function ScanResult({ value }) {
  const [, icon, title, hint] = verdictFor(value);
  const facts = [
    ['Role', value.participation],
    ['Clubs', value.membership],
    ['Registration', value.registrationStatus],
    [value.result === 'duplicate' ? 'First check-in' : 'Check-in time', dateTime(value.attendedAt)],
    ['Check-out time', dateTime(value.checkedOutAt)],
    ['Time at event', value.stayed],
    ['Event', [value.eventTitle, value.eventType].filter(Boolean).join(' · ')]
  ].filter(([, item]) => item);
  return (
    <>
      {/* Only what is needed at a glance; everything the scanner checked is one tap away. */}
      <div className="ra-verdict">
        <span className="ra-verdict-icon" aria-hidden="true">
          {icon}
        </span>
        <b>{title}</b>
      </div>
      {value.name && <p className="ra-result-name">{value.name}</p>}
      {value.name && <p className="ra-result-id">{[value.universityId, value.major].filter(Boolean).join(' \u00b7 ')}</p>}
      <strong>{VERDICT[value.result] ? hint : value.message}</strong>
      {stayLines(value.stayed).map(line => (
        <p className="ra-result-extra" key={line}>
          {line}
        </p>
      ))}
      {value.result === 'duplicate' && <p className="ra-result-extra">First check-in: {dateTime(value.attendedAt)}</p>}
      {[value.loginNote, value.note].filter(Boolean).map(line => (
        <p className="ra-result-extra" key={line}>
          {line}
        </p>
      ))}
      {value.result === 'verification_required' && (
        <p className="ra-result-extra">
          {value.canVerify
            ? 'Card is right? Save it in the form below.'
            : 'Ask the event Faculty Advisor to check the card and scan again.'}
        </p>
      )}
      {value.name && (
        <details className="ra-result-details">
          <summary>Details</summary>
          <ul className="ra-steps">
            {scanSteps(value).map(([tone, text]) => (
              <li key={text} data-tone={tone}>
                <span aria-hidden="true">{STEP_ICON[tone]}</span>
                {text}
              </li>
            ))}
          </ul>
          <dl className="ra-result-facts">
            {facts.map(([label, item]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{item}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}

// Feel and hear the result without looking: one buzz for OK, two for a warning, three for refused.
function signal(color) {
  const pattern = color === 'green' ? [80] : color === 'orange' ? [120, 80, 120] : [200, 80, 200, 80, 200];
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* vibration unsupported */
  }
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)(),
      tone = audio.createOscillator(),
      gain = audio.createGain();
    tone.frequency.value = color === 'green' ? 880 : color === 'orange' ? 520 : 220;
    gain.gain.value = 0.08;
    tone.connect(gain).connect(audio.destination);
    tone.start();
    tone.stop(audio.currentTime + (color === 'green' ? 0.15 : 0.4));
  } catch {
    /* audio unavailable */
  }
}

// The scanner works while check-in or check-out is open; check-out runs until 2 hours after the event end.
// Once check-in ended, its side of the page adds the people who missed it.
const scanOpen = w => w?.state === 'open' || w?.checkoutState === 'open';
const scanClosesAt = (w, mode) => (mode === 'out' ? w?.checkoutClosesAt : w?.endsAt) || 0;

export function Scanner() {
  const [mode, setMode] = useState('in');
  const [details, setDetails] = useState(null);
  const [result, setResult] = useState(null);
  const [tip, setTip] = useState('');
  const [resultVersion, setResultVersion] = useState(0);
  const [verifyVisible, setVerifyVisible] = useState(false);
  const [nextVisible, setNextVisible] = useState(false);
  const [nextDisabled, setNextDisabled] = useState(false);
  const [ended, setEnded] = useState(null);
  const [addFeedback, setAddFeedback] = useState(''),
    [person, setPerson] = useState(null);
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
  const scan = useRef({
    mode: 'in',
    stream: null,
    frame: 0,
    endTimer: 0,
    detector: null,
    paused: true,
    scanning: false,
    window: null,
    serverOffset: 0,
    verificationToken: null,
    cameraGeneration: 0,
    lastCode: '',
    lastCodeAt: 0,
    canvas: null,
    context: null,
    cropStep: 0,
    part: 0,
    held: null,
    watch: {}
  });
  const s = scan.current;
  const adding = Boolean(ended) && mode === 'in';
  const endpoint = suffix => endpointFor(live.current.selected, suffix);

  function stopCamera() {
    s.cameraGeneration++;
    cancelAnimationFrame(s.frame);
    s.stream?.getTracks().forEach(track => track.stop());
    s.stream = null;
    s.paused = true;
    s.held = null;
    s.watch = {};
    setTip('');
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
  useEffect(() => {
    if (resultVersion) resultRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
  }, [resultVersion]);

  async function loadOverview() {
    if (!parseRef(live.current.selected)) return;
    const ticket = live.current.generation;
    try {
      const value = await api(endpoint());
      if (ticket !== live.current.generation) return;
      s.window = value;
      s.serverOffset = value.serverNow - Date.now();
      setStatus(
        value.message ||
          (value.state === 'waiting'
            ? `Scanning opens ${dateTime(value.opensAt)}.`
            : value.state === 'open'
              ? 'Ready to scan.' + (value.checkoutState === 'unavailable' && value.checkoutMessage ? ' ' + value.checkoutMessage : '')
              : value.checkoutState === 'open'
                ? `Check-in is closed. Check-out is open until ${clockTime(value.checkoutClosesAt)}.`
                : 'Attendance is closed for this event.')
      );
      setEnded(value.ended ? { ...value.ended, checkout: value.checkoutState === 'open' } : null);
      if (value.ended && value.checkoutState !== 'open') {
        s.mode = 'in';
        setMode('in');
      }
      if (value.ended && s.mode === 'in') stopCamera();
      // The page changes by itself when check-in ends, and again when check-out does.
      clearTimeout(s.endTimer);
      const left = (value.ended ? value.checkoutClosesAt : value.endsAt) - value.serverNow;
      if (left > 0 && left < 86400000) s.endTimer = setTimeout(loadOverview, left + 500);
      setDetails({
        when: eventWhen({
          source: value.eventType === 'miu' ? 'miu' : 'club',
          logoLabel: value.clubName || value.logoLabel,
          date: value.date,
          time: value.time
        }),
        numbers: [
          ['Registered', value.registrationCount + (value.registrationCapacity == null ? '' : ' / ' + value.registrationCapacity)],
          ['Attended', value.attendanceCount],
          ['Checked out', value.checkedOutCount ?? 0]
        ]
      });
      setCamera(current => ({ ...current, buttonDisabled: !scanOpen(value) }));
      setSettings(
        value.canManageCapacity
          ? {
              capacity: value.registrationCapacity ?? '',
              timeZone: value.settings?.timeZone || 'Africa/Cairo',
              endTime: value.settings?.endTime || '',
              cancellationEnabled: value.settings?.cancellationEnabled === true
            }
          : null
      );
    } catch (error) {
      if (ticket !== live.current.generation) return;
      s.window = null;
      setStatus(attendanceError(error));
      stopCamera();
      if (error.status === 401) events.signIn();
    }
  }

  // Returns true when the server answered (green, orange or red), false when nothing was sent or it failed.
  async function submitToken(value, verified = false) {
    if (!parseRef(live.current.selected)) {
      showResult({
        color: 'red',
        message: events.hasEvents
          ? 'Choose the assigned event first, then validate the code.'
          : 'No events are assigned to your account, so codes cannot be validated here.'
      });
      setStatus('Choose an assigned event first.');
      return false;
    }
    if (s.scanning) {
      setStatus('Still validating the previous code…');
      return false;
    }
    s.scanning = true;
    s.paused = true;
    setNextDisabled(true);
    const ticket = live.current.generation;
    setStatus('Validating with the server…');
    try {
      const form = verifyRef.current;
      const answer = await write(
        endpoint(s.mode === 'out' && !verified ? '/checkout' : '/scan'),
        verified
          ? {
              verificationToken: s.verificationToken,
              verifiedIdentity: form.elements.verified.checked,
              verificationNote: form.elements.note.value
            }
          : { token: value }
      );
      if (ticket !== live.current.generation) return false;
      if (['recorded', 'checked_out'].includes(answer.result) && answer.savedToDatabase !== true)
        throw new Error('Attendance was not confirmed by the database.');
      // Show the verdict at once; the event totals refresh in the background.
      showResult(answer);
      setStatus(answer.message);
      if (['recorded', 'checked_out'].includes(answer.result)) void loadOverview();
      return true;
    } catch (error) {
      if (ticket === live.current.generation) {
        showResult({ color: 'red', refused: error.status < 500, message: error.message });
        setStatus(error.message);
      }
      // Other refusals are about one student (not registered, old QR): the camera stays open for the next one.
      if (error.status === 401 || error.code === 'UNAUTHORIZED_SUPERVISOR') stopCamera();
      if (error.code === 'ATTENDANCE_CLOSED') void loadOverview();
      return Boolean(error.status);
    } finally {
      s.scanning = false;
      setNextDisabled(false);
    }
  }

  // The student's details appear as soon as the MIU email is complete, before anything is saved.
  function lookUp(event) {
    const email = event.currentTarget.value.trim().toLowerCase(),
      ticket = live.current.generation;
    clearTimeout(s.lookUp);
    s.asked = email;
    setPerson(null);
    setAddFeedback('');
    if (!email.endsWith('@miuegypt.edu.eg')) return;
    const current = () => s.asked === email && ticket === live.current.generation;
    s.lookUp = setTimeout(async () => {
      const url = endpoint('/late');
      try {
        const found = await api(`${url}${url.includes('?') ? '&' : '?'}email=${encodeURIComponent(email)}`);
        if (current()) setPerson(found);
      } catch (error) {
        if (current()) setAddFeedback(error.message);
      }
    }, 300);
  }

  async function addPerson(event) {
    event.preventDefault();
    if (s.scanning) return;
    const form = event.currentTarget,
      ticket = live.current.generation;
    clearTimeout(s.lookUp);
    s.asked = '';
    s.scanning = true;
    setNextDisabled(true);
    setAddFeedback('');
    try {
      const answer = await write(endpoint('/late'), { email: form.elements.email.value.trim() });
      if (ticket !== live.current.generation) return;
      if (answer.savedToDatabase !== true) throw new Error('Not saved. Try again.');
      form.reset();
      setPerson(null);
      showResult(answer);
      void loadOverview();
    } catch (error) {
      if (ticket === live.current.generation) setAddFeedback(error.message);
    } finally {
      s.scanning = false;
      setNextDisabled(false);
    }
  }

  async function submitCircleCode(code, payload) {
    s.lastCode = code;
    s.lastCodeAt = Date.now();
    s.scanning = true;
    s.paused = true;
    setNextDisabled(true);
    const ticket = live.current.generation;
    setStatus('Verifying circular pass…');
    try {
      const token = await payload;
      if (ticket !== live.current.generation) return false;
      s.scanning = false;
      return await submitToken(token);
    } catch (error) {
      if (ticket === live.current.generation) {
        const failure = { color: 'red', refused: error.status < 500, message: error.message || 'Could not verify this pass.' };
        showResult(failure);
        setStatus(failure.message);
      }
      if ([401, 403].includes(error.status)) stopCamera();
      return Boolean(error.status);
    } finally {
      s.scanning = false;
      setNextDisabled(false);
    }
  }

  function capture(source, sx, sy, sw, sh, maxDim) {
    if (!s.canvas) {
      s.canvas = document.createElement('canvas');
      s.context = s.canvas.getContext('2d', { willReadFrequently: true });
    }
    const { canvas, context } = s;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    context.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }
  const decodeRegion = (...region) => decodeFrame(capture(...region)) || '';

  // The visible square in a small picture: enough to see where the pass is.
  function findPass(video) {
    const side = Math.min(video.videoWidth, video.videoHeight),
      { data, width } = capture(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 480);
    const pass = findMiuCirclePass(data, width, width);
    return pass && { x: pass.cx / width, y: pass.cy / width, size: (pass.radius * 2) / width };
  }

  function decode(source, width, height) {
    if (!width || !height) return '';
    const minSide = Math.min(width, height);
    const squareAt = fraction => {
      const side = Math.max(120, Math.round(minSide * fraction));
      const sx = Math.max(0, Math.round((width - side) / 2));
      const sy = Math.max(0, Math.round((height - side) / 2));
      return decodeRegion(source, sx, sy, Math.min(side, width - sx), Math.min(side, height - sy), 840);
    };
    // The video fills the square viewport (object-fit: cover), so the visible area is the centred
    // square of side minSide and the guide ring covers 77% of it. Every frame reads the part that worked
    // last (first the ring plus a small margin) and one of the others: closer, the full square, the whole frame.
    const parts = [() => squareAt(0.92), () => squareAt(0.72), () => squareAt(1.0), () => decodeRegion(source, 0, 0, width, height, 960)];
    const other = (s.part + 1 + (s.cropStep++ % 3)) % 4;
    const code = parts[s.part]();
    if (code) return code;
    const found = parts[other]();
    if (found) s.part = other;
    return found;
  }

  async function openCamera() {
    if (!scanOpen(s.window)) return;
    stopCamera();
    const ticket = s.cameraGeneration;
    setStatus('Requesting camera access…');
    setCamera(current => ({ ...current, buttonDisabled: true, closeHidden: false }));
    try {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error('Camera scanning requires HTTPS and a supported browser.');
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
      if (ticket !== s.cameraGeneration) {
        opened.getTracks().forEach(track => track.stop());
        return;
      }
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
      setStatus('Fit the pass inside the ring.');
      video.scrollIntoView?.({ block: 'center', behavior: 'instant' });
      let last = 0;
      const loop = async time => {
        if (!s.stream || ticket !== s.cameraGeneration) return;
        if (scanClosesAt(s.window, s.mode) && Date.now() + s.serverOffset >= scanClosesAt(s.window, s.mode)) {
          stopCamera();
          setStatus('Attendance has closed for this event.');
          return;
        }
        if (!s.paused && !s.scanning && time - last > 60 && video.readyState >= 2) {
          last = time;
          try {
            const code = decode(video, video.videoWidth, video.videoHeight);
            const again = code === s.lastCode && Date.now() - s.lastCodeAt < 4000; // the phone that was just scanned
            s.watch = again ? {} : watchPass(s.watch, { code, pass: findPass(video), time });
            setTip(s.watch.tip || '');
            if (code && !again) {
              const held = (s.held = holdPass(s.held, code, time));
              if (held.reads === 1) {
                held.payload = resolvePass(code); // asked while the pass is held, so the answer is ready
                held.payload.catch(() => {}); // submitCircleCode shows the error
              }
              if (held.sure) {
                s.held = null;
                s.watch = {};
                setTip('');
                await submitCircleCode(code, held.payload);
              }
            } else if (s.held && time - s.held.last > 400) s.held = null;
          } catch {
            setStatus('Hold the pass steady inside the ring.');
          }
        }
        if (s.stream && ticket === s.cameraGeneration) s.frame = requestAnimationFrame(loop);
      };
      s.frame = requestAnimationFrame(loop);
    } catch (error) {
      if (ticket !== s.cameraGeneration) return;
      stopCamera();
      setStatus(
        error.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow camera access in browser settings.'
          : error.name === 'NotReadableError'
            ? 'The camera is already in use. Close the other app and try again.'
            : error.message
      );
    }
  }

  function clearEvent() {
    s.window = null;
    stopCamera();
    clearTimeout(s.endTimer);
    setEnded(null);
    setAddFeedback('');
    setDetails(null);
    setResult(null);
    setVerifyVisible(false);
    setNextVisible(false);
    setSettings(null);
    setSettingsCollapsed(false);
    s.verificationToken = null;
  }
  onChange.current = {
    reset: () => {
      s.window = null;
      stopCamera();
    },
    change: () => {
      live.current.generation++;
      clearEvent();
      return loadOverview();
    }
  };
  const lifecycle = useRef();
  lifecycle.current = {
    stop: () => {
      live.current.generation++;
      stopCamera();
    },
    resume: () => void loadOverview(),
    offline: () => {
      live.current.generation++;
      stopCamera();
      setStatus('You are offline. Attendance cannot be confirmed until the connection returns.');
    },
    online: () => {
      if (parseRef(live.current.selected)) void onChange.current.change();
    }
  };
  useLifecycle(lifecycle);
  // New events and the numbers of the chosen one, while nobody is scanning.
  const follow = useRef();
  follow.current = async () => {
    if (document.hidden || s.stream || result) return;
    await events.followEvents();
    if (!s.stream && events.hasEvents) await loadOverview();
  };
  useEffect(() => {
    void events.loadEvents();
    const onRefresh = () => {
      if (s.stream) void loadOverview();
      else void events.loadEvents();
    };
    window.addEventListener('dashboard:refresh', onRefresh);
    const timer = setInterval(() => void follow.current(), 30_000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('dashboard:refresh', onRefresh);
      live.current.generation++;
      clearTimeout(s.endTimer);
      stopCamera();
    };
  }, []);

  async function saveSettings(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setSettingsBusy(true);
    try {
      const answer = await write(
        endpoint('/settings'),
        {
          capacity: form.elements.capacity.value === '' ? null : Number(form.elements.capacity.value),
          timeZone: form.elements.timeZone.value,
          endTime: form.elements.endTime.value,
          cancellationEnabled: form.elements.cancellationEnabled.checked
        },
        'PUT'
      );
      if (answer.savedToDatabase !== true) throw new Error('The settings were not confirmed.');
      await loadOverview();
      setSettingsFeedback(answer.message);
      setSettingsCollapsed(true);
    } catch (error) {
      setSettingsFeedback(error.message);
    } finally {
      setSettingsBusy(false);
    }
  }

  function next() {
    s.paused = false;
    s.verificationToken = null;
    s.lastCodeAt = Date.now(); // the phone in front may still show the same pass
    setResult(null);
    setVerifyVisible(false);
    setNextVisible(false);
    setStatus(s.stream ? 'Ready for the next student.' : 'Open the scanner for the next student.');
  }

  const nothing = !events.hasEvents && !result; // the scanner comes only with an event: until then a card says what is happening
  return (
    <>
      <header className="ra-scanner-heading">
        <div>
          <span className="ra-hero-eyebrow">EVENT ATTENDANCE</span>
          <h1>Attendance Scanner</h1>
        </div>
      </header>{' '}
      {nothing && (
        <section className="ra-scanner-capture ra-student-pass-card is-empty">
          <span className="ra-student-empty-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="28"
              height="28"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10" />
            </svg>
          </span>
          {events.statusLine}
        </section>
      )}
      <section className="ra-scanner-event" aria-label="Assigned event" hidden={nothing}>
        <label htmlFor="scannerEvent">Assigned event</label> {events.eventSelect({ id: 'scannerEvent' }, 'Loading assigned events…')}{' '}
        {details && (
          <div data-ra-details="">
            <p>{details.when}</p>
            <dl className="ra-event-numbers">
              {details.numbers.map(([label, number]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{number}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>{' '}
      <section className="ra-scanner-capture" aria-label="Scan attendance" data-scan-mode={mode} hidden={nothing}>
        <div className="miu-listing-nav ra-mode-switch" role="group" aria-label="Scan mode" hidden={Boolean(ended) && !ended.checkout}>
          {[
            ['in', ended ? 'Add person' : 'Check in'],
            ['out', 'Check out']
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => {
                s.mode = value;
                s.lastCode = '';
                setMode(value);
                if (ended && value === 'in') stopCamera();
                setStatus(value === 'out' ? 'Scan students leaving' : 'Scan students arriving');
              }}
            >
              {label}
            </button>
          ))}
        </div>{' '}
        {/* The result takes the camera's place, with Confirm right under it: nobody has to scroll. */}
        <div className="ra-scanner-stage">
          {adding && (
            <form className="ra-late-card" data-ra-late="" hidden={Boolean(result)} onSubmit={addPerson}>
              <div className="ra-late-head">
                <span className="ra-student-empty-icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="24"
                    height="24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </svg>
                </span>
                <div>
                  <h2>Event ended</h2>
                  <p>{timeAgo(ended.at)}</p>
                </div>
              </div>
              {ended.reviewed ? (
                <p>The Faculty Advisor already reviewed this list.</p>
              ) : (
                <>
                  <label>
                    Attended without a check-in?
                    <input
                      name="email"
                      type="email"
                      required
                      maxLength="254"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck="false"
                      placeholder="Student MIU email"
                      onChange={lookUp}
                    />
                  </label>
                  {person && (
                    <div className="ra-late-person" role="status">
                      <strong>{person.name}</strong>
                      <span>{[person.universityId, person.major].filter(Boolean).join(' · ')}</span>
                    </div>
                  )}
                  <button className="primary-btn" type="submit" disabled={nextDisabled}>
                    Add person
                  </button>
                  <p className="ra-late-feedback" role="alert">
                    {addFeedback}
                  </p>
                </>
              )}
            </form>
          )}{' '}
          <div className="ra-scanner-viewport" hidden={adding} data-scan-tone={result ? toneFor(result) : undefined}>
            <video
              data-ra-video=""
              playsInline
              muted
              aria-label="Attendance scanner camera"
              hidden={camera.videoHidden}
              ref={videoRef}
            ></video>{' '}
            <div className="ra-circle-guide" aria-hidden="true" hidden={camera.videoHidden}>
              <span className="ra-circle-reticle"></span>
              <span className="ra-circle-hint" data-tip={mode}>
                <Icon name={mode} />
                {mode === 'out' ? 'Check out' : 'Check in'}
              </span>
            </div>{' '}
            <p className="ra-scan-tip" role="status" data-tip={tip || undefined}>
              {tip && (
                <>
                  <Icon name={tip} />
                  {TIPS[tip]}
                </>
              )}
            </p>{' '}
            <div className="ra-scanner-idle" hidden={!camera.videoHidden}>
              <div className="ra-idle-ring" aria-hidden="true">
                <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" strokeDasharray="3 2.5"></circle>
                  <circle cx="12" cy="12" r="5"></circle>
                  <circle cx="12" cy="12" r="1.4" fill="currentColor"></circle>
                </svg>
              </div>{' '}
              <p>Fit the pass inside the ring.</p>
            </div>
          </div>{' '}
          <section
            data-ra-result=""
            className="reverse-attendance-result"
            ref={resultRef}
            role="status"
            aria-live="polite"
            hidden={!result}
            data-color={result ? toneFor(result) : undefined}
          >
            {result && <ScanResult value={result} />}
          </section>{' '}
        </div>{' '}
        {/* The status line and Confirm share one place of one height: nothing under it moves. */}
        <div className="ra-scanner-foot" hidden={adding && !result}>
          <button
            className="primary-btn ra-next-btn"
            type="button"
            data-ra-next=""
            hidden={!nextVisible}
            disabled={nextDisabled}
            onClick={next}
          >
            {adding ? 'Add another person' : verifyVisible ? 'Skip, scan next student' : 'Confirm & scan next student'}
          </button>
          {!nothing && !result && events.statusLine}
        </div>{' '}
        <form
          data-ra-verify=""
          className="ra-verify-card"
          hidden={!verifyVisible}
          key={resultVersion}
          ref={verifyRef}
          onSubmit={event => {
            event.preventDefault();
            void submitToken('', true);
          }}
        >
          <p>Check the name and ID on the card.</p>{' '}
          <label className="reverse-checkbox">
            <input name="verified" type="checkbox" required /> I verified this student’s university card
          </label>{' '}
          <label>
            Verification note
            <textarea name="note" required minLength="5" maxLength="500" />
          </label>{' '}
          <button className="primary-btn" type="submit">
            Confirm verified attendance
          </button>
        </form>{' '}
        <div className="reverse-attendance-actions">
          <button
            type="button"
            className="primary-btn"
            data-ra-camera=""
            hidden={camera.open || adding}
            disabled={camera.buttonDisabled}
            onClick={openCamera}
          >
            Open scanner
          </button>{' '}
          <button type="button" className="secondary-btn" data-ra-close="" hidden={camera.closeHidden} onClick={stopCamera}>
            Close camera
          </button>
        </div>
      </section>{' '}
      <form
        data-ra-settings=""
        className={`ra-settings-card${settingsCollapsed ? ' is-collapsed' : ''}`}
        hidden={!settings}
        key={JSON.stringify(settings)}
        onSubmit={saveSettings}
      >
        <div className="ra-settings-head">
          <div>
            <h2>{'Capacity & attendance schedule'}</h2>{' '}
            <p>
              {settingsCollapsed
                ? [
                    settings?.capacity === '' || settings?.capacity == null ? 'Unlimited' : `${settings.capacity} max`,
                    settings?.timeZone || 'Africa/Cairo',
                    settings?.endTime ? `Ends ${window.formatSiteTime?.(settings.endTime) || settings.endTime}` : ''
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Check-out closes 2 hours after the event ends.'}
            </p>
          </div>
          <button
            type="button"
            className="secondary-btn ra-settings-toggle"
            aria-expanded={!settingsCollapsed}
            onClick={() => setSettingsCollapsed(value => !value)}
          >
            {settingsCollapsed ? 'Edit' : 'Minimize'}
          </button>
        </div>{' '}
        <div className="ra-settings-body" hidden={settingsCollapsed}>
          <div className="ra-settings-grid">
            <label>
              Max registrations
              <input
                name="capacity"
                type="number"
                min="0"
                max="100000"
                step="1"
                placeholder="Unlimited"
                defaultValue={settings?.capacity ?? ''}
              />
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
            <input name="cancellationEnabled" type="checkbox" defaultChecked={settings?.cancellationEnabled === true} /> Allow students to
            cancel before the event starts
          </label>{' '}
          <button className="primary-btn" type="submit" disabled={settingsBusy}>
            {'Save capacity & schedule'}
          </button>
        </div>{' '}
        <p data-ra-settings-feedback="" role="status">
          {settingsFeedback}
        </p>
      </form>
    </>
  );
}
