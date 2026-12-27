import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { loadApplicationCommittees, setStudentDashboardSection, startHomePage } from '../../client/components/home/home-navigation.jsx';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState({}, '', '/');
});

test('React home startup restores calendar deep links and keeps student navigation URLs', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const view = { home: get('homeView'), authLoading: get('authLoadingView') };
  const calendar = vi.fn();
  const startup = { track: vi.fn(), afterStartup: vi.fn() };
  const studentClubs = vi.fn();
  for (const [key, value] of Object.entries({
    views: view,
    state: { clubs: [] },
    loadClubs: vi.fn().mockResolvedValue(undefined),
    openCalendarAt: calendar,
    siteStartup: startup,
    resetPageScroll: vi.fn(),
    loadStudentClubs: studentClubs
  }))
    vi.stubGlobal(key, value);
  window.history.replaceState({}, '', '/?calendarYear=2035&calendarMonth=5&calendarDay=10');

  await act(() => startHomePage());
  expect(startup.track).toHaveBeenCalledOnce();
  expect(calendar).toHaveBeenCalledWith(2035, 5, 10);
  expect(view.home.classList.contains('active')).toBe(true);

  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  act(() => setStudentDashboardSection('applications'));
  expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
  expect(document.querySelector('[data-student-panel=applications]').hidden).toBe(false);
  expect(document.querySelector('[data-student-panel=profile]').hidden).toBe(true);
  expect(new URL(location.href).searchParams.get('section')).toBe('forms');
  expect(studentClubs).toHaveBeenCalledWith(false);
});

test('application committee options retain disabled choices and the same error feedback', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const select = get('applicationCommitteeInput');
  const form = get('applicationForm');
  const feedback = get('applicationFeedback');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [
        { committee: 'Design', label: 'Design team', selectable: true },
        { committee: 'Media', selectable: false }
      ]
    })
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable' }) });
  vi.stubGlobal('applicationCommitteeInput', select);
  vi.stubGlobal('applicationForm', form);
  vi.stubGlobal('applicationFeedback', feedback);
  vi.stubGlobal('fetch', fetch);

  await act(() => loadApplicationCommittees(5));
  expect(select.options[1].textContent).toBe('Design team');
  expect(select.options[2].disabled).toBe(true);
  expect(form.querySelector('[type=submit]').disabled).toBe(false);
  await act(() => loadApplicationCommittees(5));
  expect(select.options[0].textContent).toBe('Committees could not be loaded');
  expect(feedback.textContent).toBe('Unavailable');
  expect(feedback.classList.contains('is-error')).toBe(true);
  expect(fetch.mock.calls).toEqual(Array.from({ length: 2 }, () => ['/api/clubs/5/application-committees', { cache: 'no-store' }]));
});
