import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { StudentClubs } from '../../client/components/student/student-clubs.jsx';
import { StudentNextEvent } from '../../client/components/student/student-next-event.jsx';
import '../../client/entries/home-page.jsx';

afterEach(() => vi.unstubAllGlobals());

test('the student club loader shows the next eligible event and opens its existing modal', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(
    <>
      <StudentNextEvent />
      <StudentClubs />
    </>
  );
  const list = container.querySelector('#studentClubsList');
  const clubPreview = container.querySelector('#studentClubsPreview');
  const count = container.querySelector('#studentDashboardClubCount');
  const preview = container.querySelector('#studentNextEvent');
  const button = container.querySelector('#studentNextEventButton');
  const event = {
    clubId: '6',
    date: '2035-06-04',
    time: '09:00',
    location: 'Main Hall',
    title: 'Arts & Crafts',
    clubName: 'Arts Club',
    clubImage: '/arts.png'
  };
  vi.stubGlobal('startOfLocalDay', () => new Date(2035, 5, 3));
  vi.stubGlobal('parseEventDate', value => new Date(value + 'T00:00:00'));
  vi.stubGlobal('eventIsOver', candidate => candidate.over === true);
  vi.stubGlobal('getAllEvents', () => [
    { ...event, date: '2035-06-03', over: true },
    { ...event, date: '2035-06-03', clubId: 10 },
    { ...event, time: '10:00' },
    event
  ]);
  const openEventModal = vi.fn();
  const openClubDetail = vi.fn();
  vi.stubGlobal('openClubDetail', openClubDetail);
  vi.stubGlobal('openEventModal', openEventModal);
  vi.stubGlobal('formatSiteTime', () => '9:00 AM');
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ clubs: [] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ clubs: [{ id: 6, name: 'Arts Club' }] }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ clubs: [] }) });

  vi.stubGlobal('fetch', fetch);
  await act(() => window.loadStudentClubs());
  expect(list.textContent).toContain('Unavailable');
  expect(preview.hidden).toBe(true);
  expect(button.innerHTML).toBe('');
  await act(() => window.loadStudentClubs());
  expect(list.textContent).toContain('You are not in a club yet.');
  expect(count.textContent).toBe('0');
  expect(preview.hidden).toBe(true);
  expect(button.innerHTML).toBe('');
  await act(() => window.loadStudentClubs(true));

  expect(preview.hidden).toBe(false);
  expect(clubPreview.hidden).toBe(false);
  expect(count.textContent).toBe('1');
  fireEvent.click(clubPreview.querySelector('.student-club-card'));
  expect(openClubDetail).toHaveBeenCalledWith(6);
  expect(button.querySelector('img').getAttribute('src')).toBe('/arts.png');
  expect([...button.querySelector('.miu-featured-copy').children].map(node => node.textContent)).toEqual([
    'Arts & Crafts',
    'Arts Club',
    'Jun 4 \u00b7 9:00 AM \u00b7 Main Hall'
  ]);
  expect(button.querySelector('.miu-featured-arrow').getAttribute('aria-hidden')).toBe('true');
  fireEvent.click(button);
  expect(openEventModal).toHaveBeenCalledWith(event);

  await act(() => window.loadStudentClubs(true));
  expect(preview.hidden).toBe(true);
  expect(button.querySelector('strong').textContent).toBe('Arts & Crafts');
  expect(count.textContent).toBe('0');
  expect(clubPreview.hidden).toBe(true);
  expect(fetch.mock.calls).toEqual(Array.from({ length: 4 }, () => ['/api/student/my-clubs', { cache: 'no-store' }]));
});
