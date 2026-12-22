import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { ClubProfile } from '../../client/components/clubs/club-profile.jsx';

afterEach(() => vi.unstubAllGlobals());

test('the club profile shows the club in numbers but no committees list', () => {
  const club = { id: 2, name: 'MUNAL', description: 'Model UN', members: 40, seats: 0, applicants: 3,
    committees: [{ name: 'Board', count: 1 }, { name: 'HR', count: 25 }] };
  // Home-page classic-script globals the profile reads as free names.
  vi.stubGlobal('getClubStatusLabel', status => status);
  vi.stubGlobal('getClubActionLabel', () => 'Apply');
  const html = renderToStaticMarkup(<ClubProfile club={club} host={null} applyForClub={() => {}} />);
  expect(html).toContain('About the Club');
  expect(html).toContain('Applications');
  expect(html).not.toContain('Committees');
  expect(html).not.toContain('club-committee-chip');
});
