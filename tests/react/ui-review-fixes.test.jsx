import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeMemberRoster, loadClubMembers } from '../../client/components/club-dashboard/member-roster-controls.jsx';
import { initializeDashboardApplicants, renderHeadDashboard } from '../../client/components/club-dashboard/applicants-controls.jsx';
import { RegistrationCards } from '../../client/components/content/registration-sheet-list.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.refreshClubApplicantFilters;
});

test('badge combobox shows all database club badges even when pre-filled, and applicant committee filter loads DB committees with 0 applicants', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const member = {
    id: 11,
    name: 'Test Member',
    email: 'student@miuegypt.edu.eg',
    committee: 'Board',
    position: 'Secretariat',
    memberType: 'senior'
  };
  const fetch = vi.fn().mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      members: [member],
      committees: ['Board', 'General', 'Operations', 'PR'],
      badges: ['Director General', 'Head of Operations', 'Member', 'Secretariat'],
      totalCount: 1,
      canManage: true
    })
  });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('state', { clubAccount: { role: 'president', name: 'Test Club' }, applications: [] });
  vi.stubGlobal('statTotal', get('statTotal'));
  vi.stubGlobal('statAccepted', get('statAccepted'));
  vi.stubGlobal('statRejected', get('statRejected'));
  vi.stubGlobal('clubDashboardName', get('clubDashboardName'));
  vi.stubGlobal('applicationsList', get('applicationsList'));
  vi.stubGlobal('openReviewModal', vi.fn());
  vi.stubGlobal('deleteApplication', vi.fn());
  window.MiuSearch = { matchesSearch: () => true };

  initializeDashboardApplicants();
  initializeMemberRoster();
  await act(() => loadClubMembers(true));
  renderHeadDashboard();

  // Committee filter populates real DB committees even when there are 0 applicants.
  const filterOptions = [...get('applicantCommitteeFilter').options].map(o => o.textContent);
  expect(filterOptions).toEqual(['All committees', 'Board', 'Operations', 'PR']);

  // Opening Edit badge shows ALL club badges from DB, not only "Secretariat".
  fireEvent.click(get('clubMemberList').querySelector('.member-role-edit-btn'));
  fireEvent.click(get('clubMemberList').querySelector('.badge-combobox-toggle'));
  const badgeButtons = [...get('clubMemberList').querySelectorAll('.badge-combobox-option')].map(b => b.textContent);
  expect(badgeButtons).toContain('Secretariat');
  expect(badgeButtons).toContain('Director General');
  expect(badgeButtons).toContain('Head of Operations');
  expect(badgeButtons).toContain('Member');
});

test('registration event card opens unified MIU Hub popup with attendees and sheet download buttons', () => {
  const { container } = render(
    <RegistrationCards
      events={[
        {
          clubId: 0,
          eventKey: 'request:42',
          attendanceAudience: 'all_students',
          canDownloadSheets: true,
          title: 'AI Summit',
          date: '2026-12-07',
          time: '14:00',
          location: 'Main hall',
          registrations: [{ name: 'Student One', email: 'student1@miuegypt.edu.eg', registeredAt: '2026-12-06T23:59:29.340Z' }]
        }
      ]}
    />
  );

  const card = container.querySelector('.registration-event-card');
  expect(card.textContent).toContain('AI Summit');
  expect(card.textContent).toContain('1 signup');

  fireEvent.click(card);
  const dialog = container.querySelector('dialog.registration-detail-modal');
  expect(dialog.textContent).toContain('AI Summit');
  expect(dialog.textContent).toContain('Student One');
  expect(dialog.textContent).toContain('student1@miuegypt.edu.eg');
  expect(dialog.textContent).toContain('Download attendance sheet');
  expect(dialog.textContent).toContain('Download registration sheet');
});

test('the roster returns to All if the selected committee loses its last member', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const committees = ['Board', 'Operations', 'PR'];
  const members = committees.map((committee, index) => ({ id: index + 1, name: committee, committee, position: 'Member' }));
  const result = rows => ({ ok: true, json: async () => ({ committees, members: rows, totalCount: rows.length, canManage: true }) });
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(result(members))
      .mockResolvedValueOnce(result([members[0], members[2]]))
  );
  vi.stubGlobal('state', { clubAccount: { role: 'president', name: 'Test Club' }, applications: [] });
  initializeMemberRoster();
  await act(() => loadClubMembers(true));

  const filter = container.querySelector('#memberCommitteeFilter');
  fireEvent.click([...filter.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === 'Operations, 1 member'));
  expect(container.querySelectorAll('.member-roster-card:not([hidden])')).toHaveLength(1);
  await act(() => loadClubMembers(true));

  expect(filter.querySelector('[aria-selected="true"]').getAttribute('aria-label')).toBe('All, 2 members');
  expect(filter.querySelector('[aria-selected="true"] .member-committee-chip-count').textContent).toBe('2');
  expect(container.querySelectorAll('.member-roster-card:not([hidden])')).toHaveLength(2);
});
