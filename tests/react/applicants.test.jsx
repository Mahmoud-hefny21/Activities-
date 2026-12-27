import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeDashboardApplicants, renderHeadDashboard } from '../../client/components/club-dashboard/applicants-controls.jsx';

afterEach(() => vi.unstubAllGlobals());

const datedSlot = days =>
  new Date(Date.now() + days * 864e5).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) +
  ' \u00b7 1:00 PM \u2013 1:15 PM';

test('dashboard applicant filters and review buttons work the same for the president and a committee head', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const list = get('applicationsList');
  const review = vi.fn();
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  const applications = Array.from({ length: 6 }, (_, index) => ({
    id: index + 1,
    studentName: 'Applicant ' + (index + 1),
    committee: index === 0 ? 'Events' : 'Design',
    status: index === 4 ? 'accepted' : 'pending',
    interviewed: index === 1,
    slot: index === 5 ? datedSlot(3) : index === 3 ? datedSlot(-3) : 'Saturday 1:00 PM - 1:10 PM'
  }));
  const state = { applications, clubAccount: { role: 'president', name: 'Art Club' } };
  for (const [key, value] of Object.entries({
    state,
    fetch,
    openReviewModal: review,
    deleteApplication: id => fetch('/api/applications/' + id, { method: 'DELETE' }),
    statTotal: get('statTotal'),
    statAccepted: get('statAccepted'),
    statRejected: get('statRejected'),
    applicationsList: list,
    clubDashboardName: get('clubDashboardName'),
    MiuSearch: { matchesSearch: (search, name) => name.toLowerCase().includes(search) }
  }))
    vi.stubGlobal(key, value);
  initializeDashboardApplicants();
  act(renderHeadDashboard);
  expect(list.querySelectorAll('.head-applicant-card')).toHaveLength(6);
  expect(get('statTotal').textContent).toBe('6');
  expect(get('statNeedsReview').textContent).toBe('4');
  expect(get('presidentRecentApplicantsList').querySelectorAll('article')).toHaveLength(3);
  fireEvent.click(list.querySelector('[data-action=preview]'));
  expect(review).toHaveBeenCalledWith(1);
  fireEvent.click(list.querySelector('[data-action=delete]'));
  expect(fetch).toHaveBeenCalledWith('/api/applications/1', { method: 'DELETE' });

  fireEvent.change(get('applicantStatusFilter'), { target: { value: 'processing' } });
  expect(list.querySelectorAll('.head-applicant-card')).toHaveLength(1);
  expect(list.querySelector('.badge').textContent).toBe('Interviewed \u00b7 pending');
  fireEvent.input(get('applicantSearchFilter'), { target: { value: 'missing' } });
  expect(list.textContent).toBe('No applicants match these filters.');
  expect(get('applicantResultsCount').textContent).toBe('0 of 6 applicants');

  state.clubAccount.role = 'head';
  get('applicantSearchFilter').value = '';
  get('applicantStatusFilter').value = 'all';
  act(renderHeadDashboard);
  expect(list.querySelectorAll('.head-applicant-card')).toHaveLength(6);
  // Waiting: 1 and 3 on Saturdays, 6 on a dated slot in three days; 4's dated slot has passed.
  const next = [...get('headNextInterviewsList').querySelectorAll('.head-next-item')];
  expect(next.map(item => item.dataset.headInterview).sort()).toEqual(['1', '3', '6']);
  const dated = next.find(item => item.dataset.headInterview === '6');
  expect(dated.querySelector('.head-next-time').textContent).toBe('1:00 PM');
  expect(dated.textContent).toContain(datedSlot(3).split(' 20')[0]);
  fireEvent.click(dated);
  expect(review).toHaveBeenLastCalledWith(6);
});
