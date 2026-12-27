// Home page parts that are React (client/components/attendance/student-checkin-auto.jsx, president-overview.jsx):
// what student-checkin-auto.js and president-overview.js did, on the home page's markup.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { Body } from '../../client/views/index.jsx';
import { StudentCheckinAuto } from '../../client/components/attendance/student-checkin-auto.jsx';
import { PresidentOverview } from '../../client/components/club-dashboard/president-overview.jsx';

let calls, answers;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
const offsetParent = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetParent');
beforeEach(() => {
  calls = [];
  answers = {};
  localStorage.clear();
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', {
    configurable: true,
    get() {
      return this.parentNode;
    }
  });
  window.formatSiteTime = value => `at ${value}`;
  window.fetch = async url => {
    calls.push(String(url));
    return answers[url] ? reply(answers[url]) : reply({}, 404);
  };
});
afterEach(() => {
  cleanup();
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', offsetParent);
  delete globalThis.state;
});
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 40));
  });
const $ = selector => document.querySelector(selector);

test('check-in banner: offers Check in, then Check out instead, and never opens the QR by itself', async () => {
  const item = {
    source: 'club',
    clubId: 4,
    eventIndex: 2,
    title: 'Expo',
    date: '2026-12-06',
    time: '10:00',
    checkIn: { state: 'open', serverNow: Date.now() }
  };
  const here = window.location.href;
  answers['/api/reverse-attendance/my-attendance'] = { registered: [item] };
  render(<Body />);
  render(<StudentCheckinAuto />);
  await settle();
  const banner = $('.student-dashboard-main').firstElementChild;
  expect(banner.className).toBe('student-checkin-banner');
  expect(banner.getAttribute('role')).toBe('status');
  expect(banner.querySelector('.student-checkin-row').textContent).toBe('CHECK-IN IS OPENExpo2026-12-06 · at 10:00Check in');
  expect(window.location.href).toBe(here);
  expect(banner.querySelector('a.primary-btn').getAttribute('href')).toBe('/pages/attendance-qr.html?source=club&clubId=4&eventIndex=2');
  const again = async attendance => {
    answers['/api/reverse-attendance/my-attendance'] = { registered: [{ ...item, attendance }] };
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
  };
  await again({ verified: true, checkoutStatus: 'open' });
  expect(banner.querySelectorAll('a')).toHaveLength(1);
  expect(banner.querySelector('.student-checkin-row').textContent).toBe('CHECK-OUT IS OPENExpo2026-12-06 · at 10:00Check out');
  answers['/api/reverse-attendance/my-attendance'] = {
    registered: [{ ...item, attendance: { verified: true, checkedOutAt: '2026-12-06T10:00:00Z', checkoutStatus: 'checked_out' } }]
  };
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
  expect($('.student-checkin-banner')).toBeNull();
});

test('needs your attention: replaces the loading line with what the president should do', async () => {
  globalThis.state = { clubAccount: { role: 'president', status: 'closed' } };
  answers['/api/post-event-reports/block-status'] = { blocked: true, pendingReports: [{ link: '/pages/post-event-reports.html?id=1' }] };
  answers['/api/club/committees'] = { committees: [{ committee: 'PR', heads: [], members: 2 }], needCommittee: 2 };
  render(<Body />);
  render(<PresidentOverview />);
  $('#statNeedsReview').textContent = '2';
  await act(async () => {
    $('#headDashboardView').classList.add('active');
  });
  await settle();
  const items = [...document.querySelectorAll('#presidentTodoList > li')];
  expect(items.map(li => li.className)).toEqual([
    'president-todo-item is-warning',
    'president-todo-item is-danger',
    'president-todo-item is-info',
    'president-todo-item is-warning',
    'president-todo-item is-info'
  ]);
  expect(items.map(li => li.querySelector('strong').textContent)).toEqual([
    '2 applicants waiting for review',
    '1 post-event report needed',
    'Applications are closed',
    '2 members need a committee',
    'No committee heads yet'
  ]);
  expect(items[1].querySelector('a').getAttribute('href')).toBe('/pages/post-event-reports.html?id=1');
  let opened = '';
  window.setPresidentDashboardSection = id => {
    opened = id;
  };
  items[0].querySelector('button').click();
  expect(opened).toBe('presidentApplicantsPanel');
  $('#statNeedsReview').textContent = '0';
  globalThis.state.clubAccount = { role: 'member' };
  await settle();
  expect($('#presidentTodoList').textContent).toBe('You’re all caught upNothing needs your attention right now.');
  delete window.setPresidentDashboardSection;
});

test('entry permit dialog: one row on open, add/remove rows, submit sends the rows and resets', async () => {
  const { EntryPermitDialog } = await import('../../client/components/club-dashboard/entry-permit-dialog.jsx');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  let sent = null,
    events = 0;
  window.addEventListener(
    'club:entry-permit-submitted',
    () => {
      events += 1;
    },
    { once: true }
  );
  window.fetch = async (url, init) => {
    sent = { url, body: JSON.parse(init.body) };
    return reply({ id: 7 });
  };
  render(<Body />);
  render(<EntryPermitDialog />);
  await act(async () => {
    $('#openEntryPermitDialogBtn').click();
  });
  expect($('#entryPermitDialog').open).toBe(true);
  const rows = () => [...document.querySelectorAll('#dashboardPermitItemsBody tr')];
  expect(rows().length).toBe(1);
  expect([...rows()[0].querySelectorAll('td')].map(td => td.dataset.label)).toEqual(['Quantity', 'Number / ID', 'Details', 'Remove']);
  await act(async () => {
    $('#addPermitItemRowBtn').click();
  });
  expect(rows().length).toBe(2);
  await act(async () => {
    rows()[1].querySelector('.entry-permit-row-remove').click();
  });
  expect(rows().length).toBe(1);
  const type = async (input, value) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  await type(rows()[0].querySelector('[name="number"]'), 'A1');
  await act(async () => {
    rows()[0].querySelector('.entry-permit-row-remove').click();
  }); // the last row is cleared, not removed
  expect(rows()[0].querySelector('[name="number"]').value).toBe('');
  await type(rows()[0].querySelector('[name="quantity"]'), '3');
  await type(rows()[0].querySelector('[name="number"]'), ' B2 ');
  await type(rows()[0].querySelector('[name="details"]'), 'Speakers');
  const form = $('#dashboardEntryPermitForm');
  form.elements.title.value = 'Gear';
  form.elements.date.value = '2026-12-20';
  form.elements.time.value = '09:00';
  form.elements.location.value = 'Gate 1';
  await act(async () => {
    form.requestSubmit();
  });
  await settle();
  expect(sent).toEqual({
    url: '/api/club/content/entry_permit',
    body: {
      title: 'Gear',
      date: '2026-12-20',
      time: '09:00',
      location: 'Gate 1',
      permitItems: [{ quantity: 3, number: 'B2', details: 'Speakers' }],
      submit: true
    }
  });
  expect($('#dashboardEntryPermitFeedback').textContent).toBe(
    'Entry permit submitted to Public Relations. You can follow its progress in Approval checkpoints.'
  );
  expect(events).toBe(1);
  expect(form.elements.title.value).toBe('');
  expect(rows().length).toBe(1);
  expect(rows()[0].querySelector('[name="details"]').value).toBe('');
});

test('interview times: load when the section opens, empty line, seats and remove', async () => {
  const { InterviewSlots } = await import('../../client/components/club-dashboard/interview-slots.jsx');
  let slots = [],
    puts = [],
    confirmWrite = false;
  window.fetch = async (url, init = {}) => {
    if (init.method === 'PUT' && !confirmWrite) return reply({ message: 'OK' });
    if (init.method === 'PUT') {
      puts.push(JSON.parse(init.body));
      slots = JSON.parse(init.body).slots.map((slot, i) => ({
        ...slot,
        id: slot.id || 's' + i,
        label: `${slot.date} ${slot.start}`,
        booked: 0
      }));
    }
    return reply({ slots, saved: init.method === 'PUT' });
  };
  render(<Body />);
  render(<InterviewSlots />);
  const section = $('#presidentInterviewSlots').closest('section');
  section.classList.add('hidden');
  await settle();
  expect($('#interviewSlotList').children.length).toBe(0);
  await act(async () => {
    section.classList.remove('hidden');
  });
  await settle();
  expect($('#interviewSlotList').textContent).toBe('No interview times yet.');
  const form = $('#interviewSlotForm');
  form.elements.date.value = '2026-12-20';
  form.elements.start.value = '10:00';
  form.elements.end.value = '09:00';
  await act(async () => {
    form.requestSubmit();
  });
  expect($('#interviewSlotFeedback').textContent).toBe('The end time must be after the start time.');
  form.elements.end.value = '11:00';
  await act(async () => {
    form.requestSubmit();
  });
  await settle();
  expect($('#interviewSlotFeedback').textContent).toBe('Could not confirm the interview times were saved.');
  expect(form.elements.start.value).toBe('10:00');
  expect(form.elements.end.value).toBe('11:00');
  confirmWrite = true;
  await act(async () => {
    form.requestSubmit();
  });
  await settle();
  expect($('#interviewSlotFeedback').textContent).toBe('Interview time added.');
  expect(form.elements.start.value).toBe('11:00');
  const item = $('#interviewSlotList .interview-slot-item');
  expect(item.textContent).toContain('2026-12-20 10:00');
  const seats = item.querySelector('input');
  seats.value = '0';
  await act(async () => {
    seats.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect($('#interviewSlotFeedback').textContent).toBe('Seats cannot be fewer than 1.');
  expect(seats.value).toBe(String(slots[0].capacity));
  await act(async () => {
    item.querySelector('button').click();
  });
  await settle();
  expect(puts.at(-1)).toEqual({ slots: [] });
  expect($('#interviewSlotFeedback').textContent).toBe('Interview time removed.');
});

test('member tasks: loads into the list, counts, accept, and the usher task asks for missing details', async () => {
  const { MemberAssignments } = await import('../../client/components/attendance/member-assignments.jsx');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  let assignments = [
    {
      id: 'a1',
      eventTitle: 'Expo',
      clubName: 'Chess',
      itemType: 'event',
      eventDate: today,
      eventTime: '10:00',
      committee: 'HR',
      assignedBy: 'Ada',
      status: 'assigned'
    }
  ];
  const posts = [];
  window.MiuUI = {
    createJsonClient: () => async (url, init) => {
      posts.push(url);
      if (url.endsWith('/accept')) assignments = [{ ...assignments[0], status: 'accepted' }];
      return { savedToDatabase: true };
    }
  };
  window.fetch = async url => {
    if (url === '/api/miu-attendance-task')
      return reply({
        task: {
          eventTitle: 'MIU Day',
          eventDate: today,
          accepted: true,
          attendanceAsUsher: false,
          profile: { name: 'Bo', universityId: '', major: 'CS' }
        }
      });
    if (url === '/api/member/attendance-assignments') return reply(assignments);
    return reply({}, 404);
  };
  render(<Body />);
  render(<MemberAssignments />);
  expect($('#memberAssignmentsList').textContent).toBe('Sign in to load your member assignments.');
  await act(async () => {
    await window.loadMemberAttendanceAssignments();
  });
  await settle();
  const cards = () => [...document.querySelectorAll('#memberAssignmentsList .member-assignment-card')];
  expect(cards().length).toBe(2);
  expect($('#studentDashboardAttendanceCount').textContent).toBe('2');
  expect([...document.querySelectorAll('#myFormsView [data-task-entry]')].every(node => !node.hidden)).toBe(true);
  const usher = cards()[0];
  expect(usher.textContent).toContain('Usher · Assigned by the university events team');
  expect([...usher.querySelectorAll('input')].map(input => input.name)).toEqual(['universityId']);
  await act(async () => {
    [...usher.querySelectorAll('button')].find(button => button.textContent === 'Take my attendance').click();
  });
  expect(usher.querySelector('[role="status"]').textContent).toBe('Enter your full name, MIU ID and major first.');
  const club = cards()[1];
  expect(club.querySelector('.member-assignment-status').textContent).toBe('New request');
  expect(club.querySelector('p').textContent).toBe(`Chess · Event · ${today} · 10:00`);
  await act(async () => {
    club.querySelector('.member-assignment-actions button').click();
  });
  await settle();
  expect(posts).toContain('/api/member/attendance-assignments/a1/accept');
  const accepted = cards()[1];
  expect(accepted.querySelector('.member-assignment-status').textContent).toBe('Accepted');
  expect([...accepted.querySelectorAll('.member-assignment-actions button')].map(button => button.textContent)).toEqual([
    'Take my attendance',
    'Open attendance scanner'
  ]);
});

test('member tasks: after taking their own attendance, organizers and ushers get a Check out button', async () => {
  vi.resetModules(); // the module keeps its JSON client: a fresh copy uses this test's MiuUI
  const { MemberAssignments } = await import('../../client/components/attendance/member-assignments.jsx');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
  let assignment = {
    id: 'a2',
    eventTitle: 'Expo',
    clubName: 'Chess',
    itemType: 'event',
    eventDate: today,
    eventTime: '10:00',
    committee: 'HR',
    assignedBy: 'Ada',
    status: 'accepted',
    attendanceRecorded: true,
    attendanceRole: 'organizer',
    checkedOut: false
  };
  const posts = [];
  window.MiuUI = {
    createJsonClient:
      () =>
      async (url, init = {}) => {
        posts.push([url, init.body ? JSON.parse(init.body) : null]);
        if (url.endsWith('/a2/check-in')) assignment = { ...assignment, checkedOut: true };
        return { savedToDatabase: true };
      }
  };
  window.fetch = async url => {
    if (url === '/api/miu-attendance-task')
      return reply({
        task: {
          eventTitle: 'MIU Day',
          eventDate: today,
          accepted: true,
          attendanceAsUsher: true,
          checkedOut: false,
          profile: { name: 'Bo', universityId: '2024/00001', major: 'CS' }
        }
      });
    if (url === '/api/member/attendance-assignments') return reply([assignment]);
    return reply({}, 404);
  };
  render(<Body />);
  render(<MemberAssignments />);
  await act(async () => {
    await window.loadMemberAttendanceAssignments(true);
  });
  await settle();
  const [usher, organizer] = [...document.querySelectorAll('#memberAssignmentsList .member-assignment-card')];
  const labels = card => [...card.querySelectorAll('.member-assignment-actions button')].map(button => button.textContent);
  expect(labels(usher)).toEqual(['Open attendance scanner', 'Check out']);
  expect(labels(organizer)).toEqual(['Check out', 'Open attendance scanner']);
  await act(async () => {
    [...organizer.querySelectorAll('button')].find(button => button.textContent === 'Check out').click();
  });
  await settle();
  expect(posts).toContainEqual(['/api/member/attendance-assignments/a2/check-in', { action: 'checkout' }]);
  const after = document.querySelectorAll('#memberAssignmentsList .member-assignment-card')[1];
  expect(after.querySelector('.member-assignment-status').textContent).toBe('Checked out');
  expect(labels(after)).toEqual(['Open attendance scanner']);
  const usherNow = document.querySelectorAll('#memberAssignmentsList .member-assignment-card')[0]; // redrawn after the reload
  await act(async () => {
    [...usherNow.querySelectorAll('button')].find(button => button.textContent === 'Check out').click();
  });
  await settle();
  expect(posts.some(([url, body]) => url === '/api/miu-attendance-task/check-in' && body.action === 'checkout')).toBe(true);
});

test('event attendance dialog: options, activities, records filter and ending attendance', async () => {
  const { AttendanceManager } = await import('../../client/components/attendance/attendance-manager.jsx');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.formatSiteTime = value => (value ? String(value) : '');
  window.ensureQRCode = async () => {};
  window.miuConfirmAction = async () => true;
  let events = [
    {
      clubId: 4,
      clubName: 'Chess',
      itemType: 'booth',
      eventRequestId: 7,
      title: 'Stand',
      date: '2026-12-06',
      time: '10:00',
      attendanceAudience: 'members'
    }
  ];
  const records = [
    {
      clubId: 4,
      itemType: 'booth',
      eventRequestId: 7,
      name: 'Ada',
      email: 'ada@x',
      approvalStatus: 'pending_pr',
      attendedAt: '2026-12-06T08:00:00Z',
      eventTitle: 'Stand',
      checkoutStatus: 'not_checked_out'
    },
    {
      clubId: 4,
      itemType: 'event',
      eventRequestId: 3,
      name: 'Bo',
      email: 'bo@x',
      approvalStatus: 'approved',
      attendedAt: '2026-12-01T08:00:00Z',
      eventTitle: 'Old talk',
      eventDate: '2026-12-01'
    }
  ];
  const posts = [];
  window.MiuUI = {
    attendanceEventRoleLabel: () => 'Attendee',
    createJsonClient: () => async (url, init) => {
      if (init?.method === 'POST') {
        posts.push(url);
        events = events.map(event => ({ ...event, attendanceEnded: true }));
        return {};
      }
      if (url === '/api/club/attendance-events') return structuredClone(events);
      if (url === '/api/club/attendance-records') return structuredClone(records);
      return {};
    }
  };
  render(<Body />);
  render(<AttendanceManager />);
  $('#attendanceQrDialog').dataset.clubId = '4';
  await act(async () => {
    $('#openAttendanceManagerBtn').click();
  });
  await settle();
  expect([...$('#attendanceEventSelect').options].map(option => option.textContent)).toEqual([
    'Choose an event or booth happening today',
    'Booth · Chess · Stand · 2026-12-06 · 10:00'
  ]);
  expect($('#attendanceEventSelect').options[1].dataset.attendanceAudience).toBe('members');
  expect($('#createAttendanceQrBtn').disabled).toBe(false);
  // The button says what it does: a booth shows a code, an event opens the scanner.
  const choose = async (value, type) => {
    const select = $('#attendanceEventSelect');
    select.options[1].dataset.itemType = type;
    select.value = value;
    await act(async () => {
      select.dispatchEvent(new Event('change'));
    });
    return $('#createAttendanceQrBtn').textContent;
  };
  const booth = $('#attendanceEventSelect').options[1].value;
  expect($('#createAttendanceQrBtn').textContent).toBe('Take attendance');
  expect(await choose(booth, 'event')).toBe('Open scanner');
  expect(await choose(booth, 'booth')).toBe('Show attendance QR');
  expect($('#attendanceActivityList .attendance-activity-status').textContent).toBe('Attendance open');
  expect([...$('#attendanceRecordsActivityFilter').options].map(option => option.textContent)).toEqual([
    'All event and booth history',
    'Booth · Chess · Stand · 2026-12-06 · 10:00',
    'Event · Old talk · 2026-12-01'
  ]);
  expect(document.querySelectorAll('#attendanceRecordsList tbody tr').length).toBe(2);
  expect($('#attendanceRecordsList tbody tr td:nth-child(13)').textContent).toBe('Not checked out');
  expect($('#attendanceRecordsList tbody tr td:nth-child(14)').textContent).toBe('Waiting for Public Relations');
  const filter = $('#attendanceRecordsActivityFilter');
  filter.value = '4:event:3';
  await act(async () => {
    filter.dispatchEvent(new Event('change'));
  });
  expect([...document.querySelectorAll('#attendanceRecordsList tbody tr td:first-child')].map(cell => cell.textContent)).toEqual(['Bo']);
  await act(async () => {
    $('.attendance-activity-end').click();
  });
  await settle();
  expect(posts).toEqual(['/api/club/attendance-events/4/booth/7/end']);
  expect($('#attendanceManagerFeedback').textContent).toBe('Stand: attendance ended. The list is waiting for the Faculty Advisor.');
  expect($('#attendanceActivityList .attendance-activity-status').textContent).toBe('Attendance closed · Review in progress');
  expect([...$('#attendanceEventSelect').options].map(option => option.textContent)).toEqual(['No open events or booths today']);
  expect($('#createAttendanceQrBtn').disabled).toBe(true);
  expect(filter.value).toBe('4:event:3');
  $('#attendanceQrDialog').close();
});

test('an event run with another club: listed without End attendance, and it closes here when the main club ends it', async () => {
  vi.resetModules();
  const { AttendanceManager } = await import('../../client/components/attendance/attendance-manager.jsx');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.ensureQRCode = async () => {};
  let ended = false;
  window.MiuUI = {
    attendanceEventRoleLabel: () => 'Attendee',
    createJsonClient: () => async url => {
      if (url === '/api/club/attendance-events')
        return [
          {
            clubId: 9,
            clubName: 'Main',
            itemType: 'event',
            eventRequestId: 3,
            title: 'Expo',
            date: '2026-12-06',
            shared: true,
            attendanceEnded: ended
          }
        ];
      return url.startsWith('/api/club/attendance') ? [] : {};
    }
  };
  render(<Body />);
  render(<AttendanceManager />);
  Object.assign($('#attendanceQrDialog').dataset, { clubId: '4', historyOnly: 'false', selfCheckin: 'false' });
  await act(async () => {
    $('#openAttendanceManagerBtn').click();
  });
  await settle();
  const card = () => $('#attendanceActivityList').textContent;
  expect(card()).toContain('Attendance open');
  expect(card()).toContain('Main ends attendance.');
  expect($('.attendance-activity-end')).toBeNull();
  expect($('#attendanceEventSelect').options.length).toBe(2);
  expect($('#attendanceSelfCheckinEvent').options.length).toBe(2);
  ended = true;
  await waitFor(() => expect(card()).toContain('Attendance closed'), { timeout: 4000 });
  expect($('#attendanceEventSelect').options.length).toBe(1);
  $('#attendanceQrDialog').close();
});

test('check in for yourself: name, MIU ID and major come from the person’s own record, like a student', async () => {
  vi.resetModules(); // the attendance module keeps its JSON client; load a fresh one for this test's replies
  const { AttendanceManager } = await import('../../client/components/attendance/attendance-manager.jsx');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.ensureQRCode = async () => {};
  window.MiuUI = {
    attendanceEventRoleLabel: () => 'Attendee',
    createJsonClient: () => async url => {
      if (url === '/api/attendance/self-profile') return { name: 'Mona Head', universityId: '2024/06700', major: '' };
      return url.startsWith('/api/club/attendance') ? [] : {};
    }
  };
  render(<Body />);
  render(<AttendanceManager />);
  Object.assign($('#attendanceQrDialog').dataset, { clubId: '4', selfCheckin: 'true' });
  await act(async () => {
    $('#openAttendanceManagerBtn').click();
  });
  await settle();
  expect($('#attendanceSelfCheckinWho').hidden).toBe(false);
  expect($('#attendanceSelfCheckinWho').textContent).toBe('Checking in as Mona Head · 2024/06700');
  expect($('#attendanceSelfCheckinName').value).toBe('Mona Head');
  expect($('#attendanceSelfCheckinName').readOnly).toBe(true);
  expect($('#attendanceSelfCheckinName').closest('label').classList.contains('hidden')).toBe(true);
  expect($('#attendanceSelfCheckinId').closest('label').classList.contains('hidden')).toBe(true);
  // The record has no major, so that one stays a field to fill in.
  expect($('#attendanceSelfCheckinMajor').closest('label').classList.contains('hidden')).toBe(false);
  expect($('#attendanceSelfCheckinMajor').readOnly).toBe(false);
  $('#attendanceQrDialog').close();
});

test('assign attendance: names appear only while typing, and the chosen member is the one sent', async () => {
  vi.resetModules();
  const { AttendanceManager } = await import('../../client/components/attendance/attendance-manager.jsx');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  window.ensureQRCode = async () => {};
  window.MiuSearch = { matchesSearch: (query, ...values) => values.join(' ').toLowerCase().includes(query.toLowerCase()) };
  const sent = [];
  window.MiuUI = {
    attendanceEventRoleLabel: () => 'Attendee',
    createJsonClient: () => async (url, init) => {
      if (init?.method === 'POST') {
        sent.push(JSON.parse(init.body));
        return { savedToDatabase: true, assignment: { memberName: 'Mona Ali', eventTitle: 'Expo' } };
      }
      if (url === '/api/club/attendance-assignment-options')
        return {
          members: [
            { name: 'Ada Omar', email: 'ada@x' },
            { name: 'Mona Ali', email: 'mona@x' }
          ],
          events: [{ clubId: 4, itemType: 'event', eventRequestId: 3, title: 'Expo', date: '2026-12-06', time: '10:00' }]
        };
      return url.startsWith('/api/club/attendance') ? [] : {};
    }
  };
  render(<Body />);
  render(<AttendanceManager />);
  $('#attendanceQrDialog').dataset.clubId = '4';
  $('#attendanceDelegationPanel').classList.remove('hidden');
  await act(async () => {
    $('#openAttendanceManagerBtn').click();
  });
  await act(async () => {
    $('#attendanceDelegationPanel').open = true;
    $('#attendanceDelegationPanel').dispatchEvent(new Event('toggle'));
  });
  await settle();
  const box = $('#attendanceDelegationMember'),
    names = () => [...box.querySelectorAll('button')].map(item => item.textContent);
  const type = value =>
    act(async () => {
      const input = box.querySelector('input');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const send = () =>
    act(async () => {
      $('#attendanceDelegationForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  expect(box.querySelector('input').placeholder).toBe('Search by name');
  expect(box.querySelector('ul')).toBeNull();
  await type('zz');
  expect(box.querySelector('ul').textContent).toBe('No member matches that name.');
  await type('mon');
  expect(names()).toEqual(['Mona Ali']);
  const activity = $('#attendanceDelegationEvent');
  activity.value = activity.options[1].value;
  await send();
  expect(sent).toEqual([]); // typed text alone is not a choice
  expect($('#attendanceDelegationFeedback').textContent).toBe('Choose a member from the names that appear.');
  await act(async () => {
    box.querySelector('button').click();
  });
  expect(box.querySelector('input').value).toBe('Mona Ali');
  expect(box.querySelector('ul')).toBeNull();
  await send();
  await settle();
  expect(sent).toEqual([{ memberEmail: 'mona@x', clubId: 4, itemType: 'event', eventRequestId: 3 }]);
  expect(box.querySelector('input').value).toBe('');
  $('#attendanceQrDialog').close();
});

test('student profile: a call before mount waits, then fills the panel; editing saves through saveStudentProfile', async () => {
  const { StudentProfile } = await import('../../client/components/student/student-profile.jsx'),
    { default: MiuStudentFields } = await import('../../public/assets/js/student-fields.js');
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
  };
  window.fetch = async () => reply({ name: 'ada lovelace', major: 'Architecture', email: 'ada@x' });
  window.MiuStudentFields = MiuStudentFields;
  window.loadAccountPhoto = async () => ({ url: 'https://x.test/me.jpg' });
  let saved = null;
  window.saveStudentProfile = async profile => {
    saved = profile;
    return profile;
  };
  render(<Body />);
  const major = $('#studentProfileMajorInput'); // a list, filled by client/entries/home-page.jsx
  MiuStudentFields.faculties.forEach(({ name }) => major.add(new Option(name, name)));
  const early = window.loadStudentProfileView();
  render(<StudentProfile />);
  await act(async () => {
    await early;
  });
  expect($('#studentProfileName').textContent).toBe('ada lovelace');
  expect($('#studentProfileInitial').textContent).toBe('A');
  expect($('#studentProfileDetails').hidden).toBe(false);
  expect($('#studentProfilePhoto').getAttribute('src')).toBe('https://x.test/me.jpg');
  $('#studentProfileEditButton').click();
  expect($('#studentProfileEditor').open).toBe(true);
  const nameInput = $('#studentProfileForm input[name="name"]');
  expect(nameInput.value).toBe('ada lovelace');
  expect(major.value, 'an older name of a major is chosen in the list').toBe('Faculty of Engineering Sciences & Arts');
  major.value = '';
  expect($('#studentProfileForm').checkValidity(), 'a major must be chosen').toBe(false);
  major.value = 'Faculty of Pharmacy';
  nameInput.value = 'Ada L';
  await act(async () => {
    $('#studentProfileForm').requestSubmit();
  });
  expect([saved.name, saved.major]).toEqual(['Ada L', 'Faculty of Pharmacy']);
  expect($('#studentProfileStatus').textContent).toBe('Profile updated.');
  expect($('#studentProfileEditor').open).toBe(false);
});
