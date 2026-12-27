import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { ClubProfile } from '../../client/components/clubs/club-profile.jsx';

afterEach(() => vi.unstubAllGlobals());

test('the club profile shows the club in numbers but no committees list', () => {
  const club = {
    id: 2,
    name: 'MUNAL',
    category: 'Software , AI,Leadership,',
    committee: 'Model UN',
    image: '/logo.png',
    description: 'Model UN',
    members: 40,
    seats: 0,
    applicants: 3,
    committees: [
      { name: 'Board', count: 1 },
      { name: 'HR', count: 25 }
    ]
  };
  // Home-page classic-script globals the profile reads as free names.
  vi.stubGlobal('getClubStatusLabel', status => status);
  vi.stubGlobal('getClubActionLabel', () => 'Apply');
  const html = renderToStaticMarkup(<ClubProfile club={club} host={null} applyForClub={() => {}} />);
  expect(html).toContain('About the club');
  expect(html).toContain(
    '<span class="detail-meta-names"><span>Software,</span> <span>AI,</span> <span>Leadership</span> <span class="detail-meta-club"><i>\u00b7</i>Model UN</span></span>'
  );
  expect(html).toContain('class="club-profile-cover is-logo"');
  expect(html).toContain('Applications');
  expect(html).not.toContain('Committees');
  expect(html).not.toContain('club-committee-chip');
});
