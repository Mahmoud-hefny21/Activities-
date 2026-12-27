import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import '../../client/entries/home-page.jsx';

afterEach(() => vi.unstubAllGlobals());

test('opening a club mounts the same content sections and preserves the original carousel and calendar hooks', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const host = container.querySelector('#clubDetail');
  const club = {
    id: 9,
    name: 'Arts & Design',
    image: '/logo.png',
    status: 'open',
    socialLinks: ['https://instagram.com/arts'],
    events: [
      { title: 'Later', date: '2035-06-05' },
      { title: 'Sooner', date: '2035-06-04', location: 'Room 1' }
    ],
    posts: [{ title: 'News', text: 'News copy', image: '/news.png' }],
    sponsors: [{ title: 'Sponsor title', sponsorCompany: 'Sponsor name', sponsorLogo: '/sponsor.png' }],
    booths: [{ title: 'Booth title' }]
  };
  const empty = { id: 10, name: 'New club', image: '/logo.png', status: 'closed' };
  const yearPlan = [{ title: 'Workshop' }];
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ entries: yearPlan }) })
    .mockResolvedValueOnce({ ok: true });
  const calendar = vi.fn();
  vi.stubGlobal('miuEventPictures', () => [{ src: '/event.png' }]);
  vi.stubGlobal('formatSiteTime', () => '');
  vi.stubGlobal('FeedMedia', { isVideo: () => false });
  vi.stubGlobal('getClubStatusLabel', status => (status === 'open' ? 'Open' : 'Closed'));
  vi.stubGlobal('getClubActionLabel', () => 'Applications closed');
  vi.stubGlobal('openClubCalendar', calendar);

  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('clubDetail', host);
  vi.stubGlobal('state', { clubs: [club, empty] });
  const clubView = container.querySelector('#clubView');
  vi.stubGlobal('views', { club: clubView, home: container.querySelector('#homeView') });
  vi.stubGlobal('resetPageScroll', vi.fn());

  act(() => window.openClubDetail(9));
  expect(clubView.classList.contains('active')).toBe(true);
  expect(host.querySelector('.detail-title').textContent).toBe('Arts & Design');
  expect(host.querySelector('.club-social-link').getAttribute('href')).toBe('https://instagram.com/arts');
  expect(host.querySelector('.club-rating-dialog form').dataset.feedbackId).toBe('9');
  const sections = [...host.querySelectorAll('[data-club-content-type]')];
  expect(sections.map(section => section.dataset.clubContentType)).toEqual(['event', 'feed', 'sponsor', 'booth']);
  const eventButtons = [...sections[0].querySelectorAll('.event-info-btn')];
  expect(eventButtons.map(button => button.dataset.eventIndex)).toEqual(['1', '0']);
  expect(eventButtons[0].getAttribute('aria-label')).toBe('View details for Sooner');
  expect(sections[1].querySelector('.portal-club-post-copy').textContent).toBe('News copy');
  expect(sections[1].querySelector('img.club-image').getAttribute('src')).toBe('/news.png');
  expect(sections[2].querySelector('.is-sponsor').textContent).toBe('Sponsor name');
  expect(sections[3].querySelector('.is-scheduled').textContent).toBe('Booth');

  const track = sections[0].querySelector('.detail-club-cards');
  Object.defineProperties(track, { clientWidth: { value: 100 }, scrollWidth: { value: 300 } });
  track.scrollBy = vi.fn();
  fireEvent.scroll(track);
  fireEvent.click(sections[0].querySelector('[data-carousel-direction="1"]'));
  expect(track.scrollBy).toHaveBeenCalledWith({ left: 85, behavior: 'smooth' });
  await act(async () => {
    fireEvent.click(host.querySelector('[data-action="show-year-plan"]'));
  });
  expect(calendar).toHaveBeenCalledWith(club, yearPlan);

  act(() => window.openClubDetail(10));
  expect(host.querySelector('.detail-content-empty').textContent).toBe('No events or posts published yet.');
  expect(host.querySelectorAll('[data-club-tab]').length).toBe(2);
  expect(fetch.mock.calls).toEqual([
    ['/api/clubs/9/view', { method: 'POST', cache: 'no-store' }],
    ['/api/clubs/9/year-plan', { cache: 'no-store' }],
    ['/api/clubs/10/view', { method: 'POST', cache: 'no-store' }]
  ]);
});
