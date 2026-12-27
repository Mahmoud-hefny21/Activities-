import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ApplicationEditor } from '../../client/components/applications/application-editor.jsx';
import '../../client/entries/home-page.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the application editor opens, prefills, autosaves and reopens an existing application', async () => {
  vi.useFakeTimers();
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ApplicationEditor />);
  const form = container.querySelector('#applicationForm');
  const committee = form.elements.namedItem('committee');
  const fieldHost = container.querySelector('#applicationCustomFields');
  const club = { id: 9, name: 'Art Club', status: 'open', image: '/logo.png' };
  const profile = {
    name: 'Test Student',
    major: '',
    email: 'student@example.test',
    universityId: '2024/06700',
    phone: '01000000000',
    age: '20'
  };
  const state = { clubs: [club] };
  const get = id => container.querySelector('#' + id);
  const showView = vi.fn();
  const persist = vi.fn();
  const payloads = [];
  const fetch = vi.fn(async (url, options) => {
    if (url === '/api/student-auth/profile' && options.method === 'PUT') {
      payloads.push(JSON.parse(options.body));
    }
    const result =
      url === '/api/student-auth/profile'
        ? profile
        : url.endsWith('/application-form')
          ? { applicationFields: [{ key: 'why', type: 'text', label: 'Why join?' }] }
          : { slots: [] };
    return { ok: true, json: async () => result };
  });
  for (const [key, value] of Object.entries({
    fetch,
    state,
    views: { home: get('homeView') },
    showView,
    persistCurrentViewState: persist,
    applicationForm: form,
    applicationCustomFields: fieldHost,
    applicationCommitteeInput: committee,
    applicationFeedback: get('applicationFeedback'),
    applicationTitle: get('applicationTitle'),
    applicationClubLogo: get('applicationClubLogo'),
    applicationFormIntro: get('applicationFormIntro'),
    applicantPhotoInput: get('applicantPhotoInput'),
    loadApplicationCommittees: async () => {
      committee.add(new Option('Design', 'Design', true, true));
      committee.disabled = false;
    }
  }))
    vi.stubGlobal(key, value);

  await act(() => window.applicationEditor.open(9));
  expect(showView).toHaveBeenCalledWith('application');
  expect(get('applicationTitle').textContent).toBe('Join Art Club');
  expect(form.elements.namedItem('firstName').value).toBe('Test');
  expect(form.elements.namedItem('universityId').value).toBe(profile.universityId);
  expect(fieldHost.querySelector('label').textContent).toBe('Why join?');
  fireEvent.input(form.elements.namedItem('phone'), { target: { value: '01111111111' } });
  await act(() => vi.advanceTimersByTimeAsync(700));
  expect(payloads).toEqual([{ name: 'Test Student', universityId: '2024/06700', major: '', phone: '01111111111' }]);
  expect(form.elements.namedItem('age')).toBeNull();

  const existing = {
    id: 14,
    application: { clubId: 9, studentName: 'Saved Student', committee: 'Design', answers: [{ key: 'why', value: 'My reason' }] }
  };
  await act(() => window.applicationEditor.startEdit(existing));
  expect(persist).toHaveBeenCalled();
  expect(state.applicationReturnView).toBe('myForms');
  expect(state.editingMyForm).toBe(existing);
  expect(form.elements.namedItem('firstName').value).toBe('Saved');
  expect(form.elements.namedItem('club-answer-why').value).toBe('My reason');
  expect(form.querySelector('[type="submit"]').textContent).toBe('Save changes');
});

test('a student already in the club sees why and the application form does not open', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ApplicationEditor />);
  const get = id => container.querySelector('#' + id);
  const showView = vi.fn();
  const showSavedToast = vi.fn();
  const message = 'You already have a role in this club, so you cannot apply to it.';
  const fetch = vi.fn(async url => ({
    ok: true,
    json: async () => (url === '/api/student/club-membership/9' ? { member: true, reason: 'role', message } : { slots: [] })
  }));
  for (const [key, value] of Object.entries({
    fetch,
    showView,
    showSavedToast,
    state: { clubs: [{ id: 9, name: 'Art Club', status: 'open', image: '/logo.png' }] },
    views: { home: get('homeView') },
    applicationForm: get('applicationForm'),
    applicationTitle: get('applicationTitle')
  }))
    vi.stubGlobal(key, value);

  await act(() => window.applicationEditor.open(9));
  expect(fetch).toHaveBeenCalledWith('/api/student/club-membership/9', { cache: 'no-store' });
  expect(showSavedToast).toHaveBeenCalledWith({ title: message, variant: 'error' });
  expect(showView).not.toHaveBeenCalled();
  expect(get('applicationTitle').textContent).not.toBe('Join Art Club');
});
