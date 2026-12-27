// Home page, club dashboard: the "Event attendance" dialog (React port of attendance-dashboard.js).
// The dialog and its forms stay server-rendered; React draws the options of its selects, today's
// activities and the check-in records table. The rotating QR is drawn by window.renderAttendanceQr
// (attendance-qr-style.js) into #attendanceQrCanvas, as before.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { stayText } from '../../lib/checkout-label.js';
import { cairoToday, el } from '../../lib/helpers.js';
import { confirmAction } from '../shared/site-dialog.jsx';

const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};
const formatTime = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : window.formatSiteTime(date);
};
const approvalLabel = status =>
  ({
    pending_supervisor: 'Waiting for Faculty Advisor',
    pending_pr: 'Waiting for Public Relations',
    pending_sso: 'Waiting for Student Support Office',
    approved: 'Student Support Office approved · Internal',
    rejected: 'Rejected'
  })[status] || 'Waiting for Public Relations';
const activityKey = activity => `${activity.clubId}:${activity.itemType || 'event'}:${activity.eventRequestId}`;
const optionValue = activity => `${activity.clubId}:${activity.itemType}:${activity.eventRequestId}`;
// This club's own activities, and the events it runs together with other clubs.
const isOurs = (activity, clubId) => activity.shared || String(activity.clubId) === String(clubId);
// The scanner page opens on the event chosen here.
export const scannerAddress = ({ clubId, eventRequestId }) =>
  `/pages/attendance-scanner.html?${new URLSearchParams({ source: 'club', clubId, eventRequestId })}`;
const kindOf = activity => (activity.itemType === 'booth' ? 'Booth' : 'Event');
let client;
const apiJson = (...args) => {
  client ||= window.MiuUI.createJsonClient({
    defaults: { cache: 'no-store' },
    fallbackMessage: 'The request failed.',
    tolerateInvalidJson: true,
    includeStatus: false
  });
  return client(...args);
};
const say = (node, text, error = false) => {
  if (!node) return;
  node.textContent = text;
  node.classList.toggle('is-error', error);
};
// The first time React fills one of the frame's elements, the server's placeholder goes.
const cleared = new WeakSet();
const host = id => {
  const node = el(id);
  if (node && !cleared.has(node)) {
    cleared.add(node);
    node.replaceChildren();
  }
  return node;
};

function ActivityCard({ activity, canEnd, onEnd }) {
  const [busy, setBusy] = useState(false);
  return (
    <article className="attendance-activity-card">
      <div className="attendance-activity-content">
        <h3>{activity.title}</h3>
        <p className="attendance-activity-meta">
          {[activity.clubName, kindOf(activity), activity.date, window.formatSiteTime(activity.time)].filter(Boolean).join(' · ')}
        </p>
        <span className={`attendance-activity-status${activity.attendanceEnded ? ' is-processing' : ' is-pending'}`}>
          {activity.attendanceEnded ? 'Attendance closed · Review in progress' : 'Attendance open'}
        </span>
        {activity.shared && !activity.attendanceEnded && (
          <p className="attendance-activity-meta">{`${activity.clubName} ends attendance.`}</p>
        )}
      </div>
      {!activity.attendanceEnded && !activity.shared && canEnd && (
        <button type="button" className="attendance-activity-end" disabled={busy} onClick={() => onEnd(activity, setBusy)}>
          End attendance
        </button>
      )}
    </article>
  );
}

function RecordsTable({ records }) {
  return (
    <table className="attendance-records-table">
      <thead>
        <tr>
          {[
            'Name',
            'Email',
            'Event role',
            'Membership',
            'Member clubs',
            'Activity',
            'Activity date',
            'Activity time',
            'Club',
            'Check-in date',
            'Check-in time',
            'Check-out time',
            'Time stayed',
            'Approval status',
            'Note'
          ].map(label => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {records.map((record, index) => {
          const membership =
            record.membershipStatus === 'member' ? 'Member' : record.membershipStatus === 'non_member' ? 'Non-member' : 'Club member';
          const values = [
            record.name,
            record.email,
            window.MiuUI.attendanceEventRoleLabel(record),
            membership,
            (record.memberClubNames || []).join(', '),
            `${kindOf(record)}: ${record.eventTitle || ''}`,
            record.eventDate,
            window.formatSiteTime(record.eventTime),
            record.clubName,
            formatDate(record.attendedAt),
            formatTime(record.attendedAt),
            record.checkedOutAt ? formatTime(record.checkedOutAt) : '',
            stayText(record)
          ];
          return (
            <tr key={index}>
              {values.map((value, cell) => (
                <td key={cell}>{value || '—'}</td>
              ))}
              <td>
                <span className="attendance-approval-status">
                  {record.approvalStatus === 'pending_pr' && record.attendanceEnded
                    ? 'Processing · Public Relations review'
                    : approvalLabel(record.approvalStatus)}
                </span>
              </td>
              <td>{record.note || '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// A search field: names appear only while typing, and one of them must be chosen.
function MemberSearch({ people, loading, chosen, onChoose }) {
  const [query, setQuery] = useState(''),
    [open, setOpen] = useState(false);
  const found = query.trim()
    ? people.filter(person => window.MiuSearch.matchesSearch(query, person.name, person.email, person.clubName))
    : [];
  const names = people.map(person => person.name);
  const listed = open && !chosen && Boolean(query.trim()),
    list = useRef(null);
  useEffect(() => {
    if (listed) list.current?.scrollIntoView?.({ block: 'nearest' });
  }, [listed]);
  return (
    <>
      <input
        type="search"
        required
        autoComplete="off"
        placeholder={loading ? 'Loading members…' : 'Search by name'}
        disabled={loading}
        value={chosen ? chosen.name : query}
        onChange={event => {
          setQuery(event.target.value);
          setOpen(true);
          onChoose(null);
        }}
        onFocus={() => setOpen(true)}
        onBlur={event => {
          if (!event.relatedTarget?.closest?.('#attendanceDelegationMember')) setOpen(false);
        }}
      />
      {listed && (
        <ul ref={list} className="badge-combobox-menu" role="listbox" aria-label="Club members">
          {found.length ? (
            found.map(person => (
              <li key={`${person.clubId || ''}:${person.email}`}>
                <button
                  type="button"
                  className="badge-combobox-option"
                  role="option"
                  aria-selected="false"
                  onClick={() => {
                    onChoose(person);
                    setOpen(false);
                  }}
                >
                  <span>
                    {[
                      person.name,
                      person.clubName && `${person.clubName} (collaborating club)`,
                      names.indexOf(person.name) !== names.lastIndexOf(person.name) && person.email
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
              </li>
            ))
          ) : (
            <li className="badge-combobox-option" role="status">
              No member matches that name.
            </li>
          )}
        </ul>
      )}
    </>
  );
}

export function AttendanceManager() {
  const [, setTick] = useState(0);
  const rerender = () => setTick(value => value + 1);
  const s = useRef({
    events: null,
    eventsDraw: 0,
    eventsLoading: false,
    records: [],
    recordsReady: false,
    filter: 'all',
    delegation: null,
    delegationLoaded: false,
    delegationDate: '',
    dataDate: '',
    qrToken: '',
    qrActivity: '',
    qrLogo: '',
    qrLabel: 'MIU',
    qrTimeout: 0,
    qrCountdown: 0,
    pollTimeout: 0,
    polling: false
  }).current;

  const dialog = () => el('attendanceQrDialog');
  const feedback = () => el('attendanceManagerFeedback');
  const stopQr = () => {
    window.clearTimeout(s.qrTimeout);
    window.clearInterval(s.qrCountdown);
    s.qrTimeout = 0;
    s.qrCountdown = 0;
    s.qrToken = '';
  };

  async function refreshQr(token) {
    const canvas = el('attendanceQrCanvas'),
      status = el('attendanceQrRefreshStatus');
    try {
      const challenge = await apiJson('/api/club/attendance-qr-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      if (!dialog().open || s.qrToken !== token) return;
      const scanUrl = new URL('/attendance', window.location.origin);
      scanUrl.searchParams.set('token', token);
      scanUrl.searchParams.set('code', challenge.code);
      canvas.replaceChildren();
      await window.renderAttendanceQr(canvas, scanUrl.toString(), {
        size: 320,
        logo: s.qrLogo,
        label: s.qrLabel,
        alt: `Rotating attendance QR for ${el('attendanceQrEventTitle').textContent}`
      });
      window.clearInterval(s.qrCountdown);
      const updateCountdown = () => {
        status.textContent = `A new QR code will appear automatically in ${Math.max(0, Math.ceil((challenge.expiresAt - Date.now()) / 1000))} seconds. Attendees need a verified MIU account.`;
      };
      updateCountdown();
      s.qrCountdown = window.setInterval(updateCountdown, 250);
      s.qrTimeout = window.setTimeout(() => refreshQr(token), Math.max(250, challenge.expiresAt - Date.now() + 100));
    } catch (error) {
      if (s.qrToken !== token) return;
      window.clearInterval(s.qrCountdown);
      canvas.replaceChildren();
      if (/event day is over|has expired/i.test(error.message)) {
        stopQr();
        status.textContent = 'This attendance QR expired when the event day ended.';
        feedback().textContent = 'Attendance is closed for this event.';
        return;
      }
      status.textContent = `${error.message} Retrying shortly…`;
      s.qrTimeout = window.setTimeout(() => refreshQr(token), 2500);
    }
  }

  // Staff scan the students' passes at an event; only a booth shows a code that visitors scan.
  function nameQrButton() {
    const type = el('attendanceEventSelect')?.selectedOptions[0]?.dataset.itemType,
      button = el('createAttendanceQrBtn');
    if (button) button.textContent = type === 'event' ? 'Open scanner' : type === 'booth' ? 'Show attendance QR' : 'Take attendance';
  }
  useEffect(nameQrButton);

  async function loadEvents() {
    s.eventsLoading = true;
    rerender();
    // A failed load leaves the "Loading…" choice in place, as before.
    s.events = await apiJson('/api/club/attendance-events');
    s.eventsDraw += 1;
    s.eventsLoading = false;
    rerender();
    const open = s.events.filter(activity => !activity.attendanceEnded);
    const own = open.filter(activity => isOurs(activity, dialog().dataset.clubId));
    const selfEvent = el('attendanceSelfCheckinEvent');
    if (selfEvent) {
      selfEvent.disabled = own.length === 0;
      el('attendanceSelfCheckinBtn').disabled = own.length === 0;
      const checkout = el('attendanceSelfCheckoutBtn');
      if (checkout) checkout.disabled = own.length === 0;
    }
    el('attendanceEventSelect').disabled = open.length === 0;
    el('createAttendanceQrBtn').disabled = open.length === 0;
  }

  async function loadRecords() {
    s.records = await apiJson('/api/club/attendance-records');
    s.recordsReady = true;
    window.dashboardUnread?.update(
      'eventAttendance',
      s.records.map(record => `${record.itemType}:${record.eventRequestId}:${record.email}:${record.attendedAt}`)
    );
    rerender();
  }

  async function loadDelegation() {
    const panel = el('attendanceDelegationPanel');
    if (!panel || panel.classList.contains('hidden') || !panel.open) return;
    s.delegationLoaded = false;
    s.delegation = { loading: true };
    rerender();
    try {
      const options = await apiJson('/api/club/attendance-assignment-options');
      s.delegation = {
        members: options.members,
        events: options.events,
        collaboratorMembers: options.collaboratorMembers || [],
        assignments: options.assignments || [],
        draw: (s.delegation?.draw || 0) + 1
      };
      s.delegationLoaded = true;
      s.delegationDate = cairoToday();
    } catch (error) {
      s.delegation = { error: true };
      say(el('attendanceDelegationFeedback'), error.message, true);
    }
    rerender();
  }

  async function refreshDashboard() {
    say(feedback(), 'Loading attendance data…');
    try {
      const historyOnly = dialog().dataset.historyOnly === 'true',
        selfCheckin = dialog().dataset.selfCheckin === 'true';
      await Promise.all([...(historyOnly && !selfCheckin ? [] : [loadEvents()]), loadRecords()]);
      s.dataDate = cairoToday();
      feedback().textContent = '';
    } catch (error) {
      say(feedback(), error.message, true);
    }
  }

  async function poll() {
    if (!dialog().open) return;
    if (!s.polling && document.visibilityState === 'visible') {
      s.polling = true;
      try {
        if (s.dataDate && s.dataDate !== cairoToday()) {
          await refreshDashboard();
          if (el('attendanceDelegationPanel')?.open) await loadDelegation();
        } else {
          await loadRecords();
          // The main club can end a shared event at any moment: it closes here too.
          if (s.events?.some(activity => activity.shared && !activity.attendanceEnded)) {
            const ended = new Set(
              (await apiJson('/api/club/attendance-events')).filter(activity => activity.attendanceEnded).map(activityKey)
            );
            if (s.events.some(activity => !activity.attendanceEnded && ended.has(activityKey(activity)))) await loadEvents();
          }
        }
      } catch {
        /* Keep the last confirmed records and retry on the next poll. */
      }
      s.polling = false;
    }
    if (dialog().open) s.pollTimeout = window.setTimeout(poll, 2000);
  }

  async function endActivity(activity, setBusy) {
    if (
      !(await confirmAction(
        `End attendance for “${activity.title}”? New check-ins will stop and the full list will go to the Faculty Advisor. Anyone who leaves from now on has full attendance.`
      ))
    )
      return;
    setBusy(true);
    say(feedback(), 'Ending attendance and sending the list to the Faculty Advisor…');
    try {
      await apiJson(
        `/api/club/attendance-events/${encodeURIComponent(activity.clubId)}/${encodeURIComponent(activity.itemType)}/${encodeURIComponent(activity.eventRequestId)}/end`,
        { method: 'POST' }
      );
      if (s.qrActivity === activityKey(activity)) {
        stopQr();
        s.qrActivity = '';
        el('attendanceQrCanvas').replaceChildren();
        el('attendanceQrResult').classList.add('hidden');
      }
      feedback().textContent = `${activity.title}: attendance ended. The list is waiting for the Faculty Advisor.`;
      await Promise.all([loadEvents(), loadRecords()]);
    } catch (error) {
      setBusy(false);
      say(feedback(), error.message, true);
    }
  }

  // Like a student's check-in, the name, MIU ID and major come from the person's own record.
  // Only what the record does not have stays as a field to fill in.
  async function fillSelfProfile() {
    const fields = [
      ['name', 'attendanceSelfCheckinName'],
      ['universityId', 'attendanceSelfCheckinId'],
      ['major', 'attendanceSelfCheckinMajor']
    ];
    let own = {};
    try {
      own = await apiJson('/api/attendance/self-profile');
    } catch {
      own = {};
    }
    for (const [key, id] of fields) {
      const input = el(id),
        value = String(own?.[key] || '').trim();
      if (!input) continue;
      if (value) {
        input.value = value;
        input.defaultValue = value;
      }
      input.readOnly = Boolean(value);
      input.closest('label')?.classList.toggle('hidden', Boolean(value));
    }
    const who = el('attendanceSelfCheckinWho');
    const known = fields.map(([key]) => String(own?.[key] || '').trim()).filter(Boolean);
    if (who) {
      who.textContent = known.length ? `Checking in as ${known.join(' · ')}` : '';
      who.hidden = !known.length;
    }
  }

  useEffect(() => {
    const openButton = el('openAttendanceManagerBtn');
    if (!openButton || !dialog()) return undefined;
    const delegationPanel = el('attendanceDelegationPanel'),
      delegationForm = el('attendanceDelegationForm');
    const selfForm = el('attendanceSelfCheckinForm'),
      qrForm = el('attendanceQrForm'),
      eventSelect = el('attendanceEventSelect');
    const filter = el('attendanceRecordsActivityFilter'),
      closeButton = el('closeAttendanceQrBtn'),
      refreshButton = el('refreshAttendanceBtn');
    const delegationStale = () => !s.delegationLoaded || s.delegationDate !== cairoToday();

    const onOpen = () => {
      stopQr();
      el('attendanceQrResult').classList.add('hidden');
      el('attendanceQrCanvas').replaceChildren();
      const historyOnly = dialog().dataset.historyOnly === 'true';
      qrForm.hidden = historyOnly;
      selfForm?.classList.toggle('hidden', dialog().dataset.selfCheckin !== 'true');
      say(el('attendanceSelfCheckinFeedback'), '');
      if (selfForm && dialog().dataset.selfCheckin === 'true') void fillSelfProfile();
      delegationPanel?.classList.toggle('hidden', historyOnly || delegationPanel.classList.contains('hidden'));
      const details = el('attendanceRecordsDetails');
      if (details) details.open = historyOnly;
      dialog().showModal();
      if (delegationPanel?.open && delegationStale()) loadDelegation();
      if (!historyOnly)
        window.ensureQRCode().catch(error => {
          if (dialog().open) say(feedback(), error.message, true);
        });
      refreshDashboard().finally(() => {
        if (dialog().open) s.pollTimeout = window.setTimeout(poll, 2000);
      });
    };
    const onClose = () => {
      stopQr();
      dialog().close();
    };
    const onDialogClose = () => {
      stopQr();
      window.clearTimeout(s.pollTimeout);
      s.pollTimeout = 0;
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !dialog().open) return;
      if (s.qrToken) {
        window.clearTimeout(s.qrTimeout);
        refreshQr(s.qrToken);
      }
      if (!s.polling) {
        window.clearTimeout(s.pollTimeout);
        poll();
      }
    };
    const onFilter = () => {
      s.filter = filter.value;
      rerender();
    };
    const onSelfCheckin = async event => {
      event.preventDefault();
      const select = el('attendanceSelfCheckinEvent'),
        option = select.selectedOptions[0];
      if (option?.dataset.itemType === 'event' && dialog().dataset.selfEvents !== 'true') {
        window.location.href = '/pages/attendance-qr.html';
        return;
      }
      const name = el('attendanceSelfCheckinName').value.trim();
      // The "Check out" button submits the same form: it closes your own check-in for the chosen activity.
      const checkout = event.submitter?.value === 'checkout';
      if ((!name && !checkout) || !option?.dataset.clubId) return;
      const button = event.submitter || el('attendanceSelfCheckinBtn'),
        message = el('attendanceSelfCheckinFeedback');
      button.disabled = true;
      say(message, checkout ? 'Recording your check-out…' : 'Recording your attendance…');
      try {
        const result = await apiJson('/api/attendance/admin-self-checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name,
            universityId: el('attendanceSelfCheckinId').value.trim(),
            major: el('attendanceSelfCheckinMajor').value.trim(),
            clubId: Number(option.dataset.clubId),
            itemType: option.dataset.itemType,
            eventRequestId: Number(option.dataset.eventRequestId),
            ...(checkout ? { action: 'checkout' } : {})
          })
        });
        if (result.savedToDatabase !== true)
          throw new Error(checkout ? 'The database did not confirm your check-out.' : 'The database did not confirm your attendance.');
        message.textContent = result.message || 'Your attendance was recorded.';
        if (!checkout) selfForm.reset();
        await loadRecords();
      } catch (error) {
        say(message, error.message, true);
      } finally {
        button.disabled = select.disabled;
      }
    };
    const onToggle = () => {
      if (delegationPanel.open && delegationStale()) loadDelegation();
    };
    // Members of a collaborating club are offered only for the events that club accepted.
    const onDelegationEvent = event => {
      s.delegationEvent = event.target.value;
      if (s.delegationMember?.clubId) s.delegationMember = null;
      rerender();
    };
    const onDelegate = async event => {
      event.preventDefault();
      const member = s.delegationMember,
        activity = el('attendanceDelegationEvent').selectedOptions[0];
      const button = el('sendAttendanceDelegationBtn'),
        message = el('attendanceDelegationFeedback');
      if (!member) {
        say(message, 'Choose a member from the names that appear.', true);
        return;
      }
      if (!activity?.dataset.clubId) return;
      button.disabled = true;
      say(message, 'Saving request…');
      try {
        const result = await apiJson('/api/club/attendance-assignments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberEmail: member.email,
            clubId: Number(activity.dataset.clubId),
            itemType: activity.dataset.itemType,
            eventRequestId: Number(activity.dataset.eventRequestId),
            ...(member.clubId ? { memberClubId: member.clubId } : {})
          })
        });
        if (result.savedToDatabase !== true) throw new Error('The database did not confirm this request.');
        message.textContent = `Request sent to ${result.assignment.memberName} for ${result.assignment.eventTitle}.`;
        delegationForm.reset();
        s.delegationMember = null;
        s.delegationSent = (s.delegationSent || 0) + 1; // empties the search field
        s.delegationEvent = '';
        s.delegationLoaded = false;
        await loadDelegation();
      } catch (error) {
        say(message, error.message, true);
      } finally {
        button.disabled = false;
      }
    };
    const onCreateQr = async event => {
      event.preventDefault();
      const option = eventSelect.selectedOptions[0];
      if (!option?.dataset.clubId) return;
      if (option.dataset.itemType === 'event') {
        window.location.href = scannerAddress(option.dataset);
        return;
      }
      const audience = el('attendanceAllStudents');
      if (audience && option.dataset.attendanceAudience) audience.checked = option.dataset.attendanceAudience === 'all_students';
      const button = el('createAttendanceQrBtn'),
        result = el('attendanceQrResult');
      stopQr();
      button.disabled = true;
      say(feedback(), 'Creating QR code…');
      el('attendanceQrCanvas').replaceChildren();
      try {
        await window.ensureQRCode();
        const session = await apiJson('/api/club/attendance-sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clubId: Number(option.dataset.clubId),
            itemType: option.dataset.itemType,
            eventRequestId: Number(option.dataset.eventRequestId),
            audience: option.dataset.attendanceAudience || (audience?.checked ? 'all_students' : 'members')
          })
        });
        s.qrToken = session.token;
        s.qrLogo = option.dataset.logo || '';
        s.qrLabel = option.dataset.logoLabel || 'MIU';
        s.qrActivity = activityKey({
          clubId: option.dataset.clubId,
          itemType: option.dataset.itemType,
          eventRequestId: option.dataset.eventRequestId
        });
        el('attendanceQrEventTitle').textContent =
          `${option.dataset.itemType === 'booth' ? 'Booth' : 'Event'}: ${option.dataset.title}${option.dataset.clubName ? ` — ${option.dataset.clubName}` : ''}`;
        result.classList.remove('hidden');
        feedback().textContent = 'Attendance session saved. Starting the rotating QR code…';
        result.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        await refreshQr(s.qrToken);
        await loadRecords();
      } catch (error) {
        say(feedback(), error.message, true);
      } finally {
        button.disabled = eventSelect.disabled;
      }
    };
    const onEventChoice = () => {
      nameQrButton();
      const option = eventSelect.selectedOptions[0],
        control = el('attendanceAllStudents');
      if (!control) return;
      const configured = option?.dataset.attendanceAudience || '';
      control.disabled = Boolean(configured);
      if (configured) control.checked = configured === 'all_students';
    };
    const listeners = [
      [openButton, 'click', onOpen],
      [closeButton, 'click', onClose],
      [dialog(), 'close', onDialogClose],
      [document, 'visibilitychange', onVisible],
      [refreshButton, 'click', refreshDashboard],
      [filter, 'change', onFilter],
      [selfForm, 'submit', onSelfCheckin],
      [delegationPanel, 'toggle', onToggle],
      [delegationForm, 'submit', onDelegate],
      [qrForm, 'submit', onCreateQr],
      [eventSelect, 'change', onEventChoice],
      [el('attendanceDelegationEvent'), 'change', onDelegationEvent]
    ].filter(([target]) => target);
    let live = true;
    whenReady(() => {
      if (live) listeners.forEach(([target, type, listener]) => target.addEventListener(type, listener));
    });
    return () => {
      live = false;
      listeners.forEach(([target, type, listener]) => target.removeEventListener(type, listener));
      stopQr();
      window.clearTimeout(s.pollTimeout);
    };
  }, []);

  if (!el('openAttendanceManagerBtn') || !dialog()) return null;
  const portals = [];
  const loadingOption = (
    <option key="loading" value="">
      Loading today’s events…
    </option>
  );
  if (s.eventsLoading || s.events) {
    const open = (s.events || []).filter(activity => !activity.attendanceEnded);
    const own = open.filter(activity => isOurs(activity, dialog().dataset.clubId));
    const draw = s.eventsDraw;
    portals.push(
      createPortal(
        s.eventsLoading
          ? loadingOption
          : [
              <option key={`${draw}:`} value="">
                {open.length ? 'Choose an event or booth happening today' : 'No open events or booths today'}
              </option>,
              ...open.map(activity => (
                <option
                  key={`${draw}:${optionValue(activity)}`}
                  value={optionValue(activity)}
                  data-club-id={String(activity.clubId)}
                  data-club-name={activity.clubName || ''}
                  data-item-type={activity.itemType || 'event'}
                  data-event-request-id={String(activity.eventRequestId)}
                  data-title={activity.title}
                  data-logo={activity.logo || ''}
                  data-logo-label={activity.clubName || 'MIU'}
                  data-attendance-audience={activity.attendanceAudience || ''}
                >
                  {[kindOf(activity), activity.clubName, activity.title, activity.date, window.formatSiteTime(activity.time)]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))
            ],
        host('attendanceEventSelect'),
        'events'
      )
    );
    if (el('attendanceSelfCheckinEvent'))
      portals.push(
        createPortal(
          s.eventsLoading
            ? loadingOption
            : [
                <option key={`${draw}:`} value="">
                  {own.length ? 'Choose your club’s event or booth' : 'No open events or booths today'}
                </option>,
                ...own.map(activity => (
                  <option
                    key={`${draw}:${optionValue(activity)}`}
                    value={optionValue(activity)}
                    data-club-id={String(activity.clubId)}
                    data-item-type={activity.itemType}
                    data-event-request-id={String(activity.eventRequestId)}
                    data-title={activity.title}
                  >
                    {`${kindOf(activity)} · ${activity.title} · ${activity.date} · ${window.formatSiteTime(activity.time)}`}
                  </option>
                ))
              ],
          host('attendanceSelfCheckinEvent'),
          'self'
        )
      );
  }
  if (s.events && el('attendanceActivityList')) {
    const managed = s.events.filter(activity => isOurs(activity, dialog().dataset.clubId));
    portals.push(
      createPortal(
        managed.length ? (
          managed.map(activity => (
            <ActivityCard
              key={`${s.eventsDraw}:${activityKey(activity)}`}
              activity={activity}
              canEnd={dialog().dataset.historyOnly !== 'true'}
              onEnd={endActivity}
            />
          ))
        ) : (
          <p className="committee-head-empty">No events or booths today.</p>
        ),
        host('attendanceActivityList'),
        'activities'
      )
    );
  }
  if (s.recordsReady || s.events) {
    const activities = new Map();
    (s.events || []).forEach(activity => activities.set(optionValue(activity), activity));
    s.records.forEach(record => {
      const key = activityKey(record);
      if (!activities.has(key))
        activities.set(key, {
          clubId: record.clubId,
          clubName: record.clubName || '',
          itemType: record.itemType || 'event',
          eventRequestId: record.eventRequestId,
          title: record.eventTitle || 'Archived activity',
          date: record.eventDate || '',
          time: record.eventTime || ''
        });
    });
    const choices = [...activities.values()].sort(
      (left, right) => String(right.date).localeCompare(String(left.date)) || left.title.localeCompare(right.title)
    );
    if (!choices.some(activity => optionValue(activity) === s.filter)) s.filter = 'all';
    portals.push(
      createPortal(
        [
          <option key="all" value="all">
            All event and booth history
          </option>,
          ...choices.map(activity => (
            <option key={optionValue(activity)} value={optionValue(activity)}>
              {[kindOf(activity), activity.clubName, activity.title, activity.date, window.formatSiteTime(activity.time)]
                .filter(Boolean)
                .join(' · ')}
            </option>
          ))
        ],
        host('attendanceRecordsActivityFilter'),
        'filter'
      )
    );
  }
  if (s.recordsReady) {
    const records = s.records.filter(record => s.filter === 'all' || activityKey(record) === s.filter);
    portals.push(
      createPortal(
        records.length ? (
          <RecordsTable records={records} />
        ) : (
          <p className="committee-head-empty">{s.filter === 'all' ? 'No one has checked in yet.' : 'No attendance yet.'}</p>
        ),
        host('attendanceRecordsList'),
        'records'
      )
    );
  }
  if (s.delegation) {
    const { loading, error, members = [], events = [], collaboratorMembers = [], assignments = [], draw } = s.delegation;
    const chosen = events.find(activity => optionValue(activity) === s.delegationEvent);
    const guests = collaboratorMembers.filter(member => chosen?.collaboratorClubIds?.includes(member.clubId));
    portals.push(
      createPortal(
        <MemberSearch
          key={s.delegationSent || 0}
          people={error ? [] : [...members, ...guests]}
          loading={Boolean(loading)}
          chosen={s.delegationMember}
          onChoose={person => {
            s.delegationMember = person;
            rerender();
          }}
        />,
        host('attendanceDelegationMember'),
        'members'
      )
    );
    const list = host('attendanceDelegationList');
    if (list && !loading && !error)
      portals.push(
        createPortal(
          assignments.length ? (
            <ul className="attendance-delegation-assignments">
              {assignments.map(task => (
                <li key={task.id}>
                  <span>{`${task.memberName}${task.memberClubName ? ' · ' + task.memberClubName : ''} — ${task.eventTitle} (${task.status === 'accepted' ? 'accepted' : 'waiting for answer'})`}</span>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={async click => {
                      const button = click.currentTarget;
                      button.disabled = true;
                      try {
                        await apiJson('/api/club/attendance-assignments/' + encodeURIComponent(task.id), { method: 'DELETE' });
                        say(el('attendanceDelegationFeedback'), `Access removed for ${task.memberName}.`);
                        s.delegationLoaded = false;
                        await loadDelegation();
                      } catch (failure) {
                        say(el('attendanceDelegationFeedback'), failure.message, true);
                        button.disabled = false;
                      }
                    }}
                  >
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="committee-head-empty">No one is assigned today.</p>
          ),
          list,
          'assignments'
        )
      );
    portals.push(
      createPortal(
        loading ? (
          <option value="">Loading today’s activities…</option>
        ) : error ? (
          <option value="">Could not load activities</option>
        ) : (
          [
            <option key={`${draw}:`} value="">
              {events.length ? 'Choose today’s event or booth' : 'No events or booths today'}
            </option>,
            ...events.map(activity => (
              <option
                key={`${draw}:${optionValue(activity)}`}
                value={optionValue(activity)}
                data-club-id={String(activity.clubId)}
                data-item-type={activity.itemType}
                data-event-request-id={String(activity.eventRequestId)}
              >
                {`${activity.date} · ${kindOf(activity)} · ${activity.title} · ${activity.clubName}`}
              </option>
            ))
          ]
        ),
        host('attendanceDelegationEvent'),
        'delegation'
      )
    );
  }
  return portals;
}
