// The event popup (client/components/content/event-modal.jsx): what event-modal.js did to #eventModal.
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { Body } from '../../client/views/index.jsx';
import { EventModal } from '../../client/components/content/event-modal.jsx';

let calls;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
beforeEach(() => {
  calls = [];
  window.MiuUI = { modals: { open: element => element.classList.remove('hidden'), close: element => element.classList.add('hidden') } };
  window.miuEventPictures = event => (event.image ? [{ src: event.image }] : []);
  window.showMiuEventPicture = (image, event, width, frame) => {
    const [picture] = window.miuEventPictures(event);
    frame.hidden = !picture;
    if (picture) image.src = picture.src;
  };
  window.formatSiteTime = value => (value ? `${value} PM` : '');
  delete window.siteStartup;
  window.fetch = async (url, init = {}) => {
    calls.push(`${init.method || 'GET'} ${url}`);
    if (init.method === 'POST' && String(url).includes('/registrations')) return reply({ registered: true, message: 'Registered.' }, 201);
    if (String(url).includes('/registrations'))
      return reply(
        String(url).startsWith('/api/university')
          ? { message: 'Open.', registeredCount: 3, capacity: 50, eligible: true }
          : { message: 'You can register.', eligible: true, registered: false }
      );
    return reply({});
  };
});
afterEach(() => {
  cleanup();
  delete window.openEventModal;
});
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });
const $ = selector => document.querySelector(selector);

test('a club event: booth-sheet layout, facts, members note, student registration and the full page link', async () => {
  render(<Body />);
  render(<EventModal />);
  const panel = $('#eventModal .event-modal-panel');
  expect(panel.className).toBe('event-modal-panel booth-sheet');
  await act(async () => {
    window.openEventModal({
      clubId: 4,
      eventIndex: 2,
      clubName: 'Chess',
      title: 'Expo',
      date: '2026-12-20',
      time: '18:00',
      location: 'Hall A',
      description: 'Bring a friend.',
      registrationEnabled: true,
      attendanceAudience: 'members',
      attendanceEnabled: true,
      image: '/x.png'
    });
  });
  await settle();
  expect($('#eventModal').classList.contains('hidden')).toBe(false);
  expect(document.body.classList.contains('modal-open')).toBe(true);
  expect([...panel.children].map(node => node.className)).toEqual(['modal-close-rail', 'booth-sheet-head', 'booth-sheet-body']);
  expect(document.activeElement.id).toBe('eventModalClose');
  expect($('#eventModalImage').getAttribute('src')).toBe('/x.png');
  expect($('#eventModalClub').textContent).toBe('Chess');
  expect($('#eventModalTitle').textContent).toBe('Expo');
  expect($('#eventModalAttendance').hidden).toBe(false);
  expect([...document.querySelectorAll('.booth-sheet-facts > div')].map(row => row.textContent)).toEqual([
    'DateSun, Dec 20, 2026',
    'Time18:00 PM',
    'LocationHall A'
  ]);
  expect($('#eventModalDescription').textContent).toBe('Bring a friend.\n\nClub members only.');
  expect($('#eventModalMeta').hidden).toBe(true);
  expect($('.booth-sheet-cta').getAttribute('href')).toBe('/pages/event.html?club=4&event=2');
  expect(calls).toContain('POST /api/events/4/2/view');
  expect(calls).toContain('GET /api/events/4/2/registrations');
  expect($('#eventModalForm').className).toBe('student-event-registration-active');
  expect($('#eventModalFeedback').textContent).toBe('You can register.');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect($('#eventModal').classList.contains('hidden')).toBe(true);
  expect(document.body.classList.contains('modal-open')).toBe(false);
});

test('an MIU event open to everyone: signed-in student registration uses profile directly without manual inputs', async () => {
  render(<Body />);
  render(<EventModal />);
  await act(async () => {
    window.openEventModal({
      id: 9,
      university: true,
      organization: { name: 'MIU' },
      title: 'Fair',
      registrationEnabled: true,
      attendanceAudience: 'all',
      description: ''
    });
  });
  await settle();
  expect($('#eventModalClub').textContent).toBe('MIU');
  expect($('#eventModalDescription').textContent).toBe('\n\nOpen to all MIU students.');
  expect($('#eventModalForm').className).toBe('student-event-registration-active');
  expect($('#eventModalName').closest('.field-group').hidden).toBe(true);
  expect($('#eventModalEmail').closest('.field-group').hidden).toBe(true);
  expect($('#eventModalFeedback').textContent).toBe('Open. 3 of 50 places taken.');
  expect($('.booth-sheet-cta').getAttribute('href')).toBe('/pages/event.html?university=9');
  expect($('.booth-sheet-logo').hidden).toBe(true);
  await act(async () => {
    $('#eventModalForm').requestSubmit();
  });
  await settle();
  expect(calls).toContain('POST /api/university-content/9/registrations');
  expect($('#eventModalFeedback').textContent).toBe('Registered.');
  // Opening another event with registration disabled hides the form cleanly.
  await act(async () => {
    window.openEventModal({ id: 10, university: true, title: 'Talk', registrationEnabled: false });
  });
  expect($('#eventModalForm').hidden).toBe(true);
  expect($('#eventModalFeedback').textContent).toBe('');
  expect($('.booth-sheet-about').hidden).toBe(true);
});

test('signed-out visitor: status answers 200 { signedIn: false } and shows the sign-in state; the old 401 does too', async () => {
  for (const [status, body, text, button] of [
    [
      200,
      { signedIn: false, message: 'Sign in with your verified MIU account to check in.' },
      'Sign in with your MIU student account to register.',
      'Sign in to register'
    ],
    [
      200,
      { signedIn: false, code: 'STUDENT_SESSION_REQUIRED', message: 'x' },
      'Use your student Google account to register.',
      'Verify MIU account'
    ],
    [401, { message: 'x' }, 'Sign in with your MIU student account to register.', 'Sign in to register']
  ]) {
    render(<Body />);
    render(<EventModal />);
    window.fetch = async (url, init = {}) => {
      calls.push(`${init.method || 'GET'} ${url}`);
      return reply(String(url).includes('/registrations') ? body : {}, String(url).includes('/registrations') ? status : 200);
    };
    await act(async () => {
      window.openEventModal({
        id: 9,
        university: true,
        title: 'Fair',
        registrationEnabled: true,
        attendanceAudience: 'all',
        description: ''
      });
    });
    await settle();
    expect($('#eventModalFeedback').textContent).toBe(text);
    expect($('#eventModalForm .primary-btn').textContent).toBe(button);
    expect($('#eventModalForm .primary-btn').disabled).toBe(false);
    cleanup();
  }
});

test('info popup: markup, inert page, report section, Escape closes and focus returns', async () => {
  const { EventInfoPopup } = await import('../../client/components/content/event-info-popup.jsx');
  window.MiuUI.modals = { open: element => element.classList.remove('hidden'), close: element => element.classList.add('hidden') };
  window.fetch = async () =>
    reply({
      completed: true,
      reportStatus: 'approved',
      report: { totalParticipants: 1200, externalBeneficiaries: null, rating: { count: 2, average: 4.5 } },
      photos: [{ url: 'https://x.test/p.jpg' }],
      evaluation: { open: true, eligible: true }
    });
  const trigger = document.createElement('button');
  document.body.append(trigger);
  trigger.focus();
  render(<EventInfoPopup />);
  const club = { id: 4, name: 'Chess', image: 'https://x.test/logo.png', events: [] };
  const item = {
    title: 'Expo',
    date: '2026-12-20',
    time: '18:00',
    location: 'Hall',
    description: 'Line one',
    registrationEnabled: true,
    attendanceAudience: 'members',
    attendanceEnabled: true
  };
  club.events.push(item);
  await act(async () => {
    window.openClubContentInfoPopup(item, 'event', club, trigger);
  });
  await settle();
  const modal = $('#eventCardInfoModal');
  expect(modal.parentElement).toBe(document.body);
  expect(modal.className).toBe('event-modal');
  expect(modal.getAttribute('aria-describedby')).toBe('eventCardInfoDescription');
  expect(trigger.inert).toBe(true);
  expect(document.body.style.overflow).toBe('hidden');
  expect(document.activeElement.getAttribute('aria-label')).toBe('Close event information');
  expect([...modal.querySelectorAll('.booth-sheet-heading > *')].map(node => node.textContent)).toEqual([
    'Chess',
    'Expo',
    'Attendance taken'
  ]);
  expect([...modal.querySelectorAll('.event-modal-copy > *')].map(node => node.textContent)).toEqual([
    'Sunday, December 20, 2026 · 18:00 PM · Hall',
    'Line one',
    'Registration: Open',
    'Club members only',
    'Event reportParticipants (MIU)1,200Student rating4.5 / 5 (2)Open event page to rate it'
  ]);
  expect(modal.querySelector('.event-report-link').getAttribute('href')).toBe('/pages/event.html?club=4&event=0');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect($('#eventCardInfoModal')).toBeNull();
  expect(trigger.inert).toBeFalsy();
  expect(document.body.style.overflow).toBe('');
  expect(document.activeElement).toBe(trigger);
  await act(async () => {
    window.openEventInfoPopup({ sponsorName: 'Acme', sponsorLogo: 'https://x.test/a.png', sponsorCompany: 'Acme Inc' }, trigger, 'sponsor');
  });
  expect($('#eventCardInfoModal img').className).toBe('event-modal-image university-brand-image');
  expect($('#eventCardInfoTitle').textContent).toBe('Acme');
  expect([...document.querySelectorAll('#eventCardInfoModal .event-modal-description')].map(node => node.textContent)).toEqual([
    'Sponsor: Acme',
    'Company: Acme Inc'
  ]);
  await act(async () => {
    $('#eventCardInfoModal').click();
  });
  expect($('#eventCardInfoModal')).toBeNull();
  trigger.remove();
});
