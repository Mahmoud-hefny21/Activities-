// On a phone the filters of a list wait behind one button (client/components/shared/filter-button.jsx, 27-shared-page-parts.css).
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { DataList } from '../../client/components/admin/admin-ui.jsx';
import { StudentAttendance } from '../../client/components/attendance/student-attendance.jsx';
import { initializeDashboardApplicants, renderHeadDashboard } from '../../client/components/club-dashboard/applicants-controls.jsx';
import { FilterButton } from '../../client/components/shared/filter-button.jsx';
import { Board } from '../../client/components/staff/requests-board.jsx';
import { Body } from '../../client/views/index.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const css = path => readFileSync(path, 'utf8').replace(/\r/g, '');
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
  });

test('the button opens and closes, and counts the filters that are set', () => {
  const { container, rerender } = render(<FilterButton />);
  const button = container.querySelector('button');
  expect(button.type).toBe('button');
  expect(button.textContent).toBe('Filters');
  expect(button.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  rerender(<FilterButton count={2} />);
  expect(button.querySelector('b').textContent).toBe('2');
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('false');
});

test('approval requests: a filter counts, a status tab does not', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ total: 0, page: 1, items: [], filters: { clubs: [{ id: '1', name: 'Art Club' }], stages: [] }, roleLabels: {} })
    }))
  );
  const { container } = render(<Board context={{ modules: ['requests'], embedNotifications: false }} />);
  await settle();
  const button = container.querySelector('.workflow-toolbar.filter-fold > .filter-fold-btn');
  fireEvent.click(container.querySelector('.workflow-tab[data-state="approved"]'));
  await settle();
  expect(button.querySelector('b')).toBeNull();
  fireEvent.change(container.querySelector('.workflow-toolbar select[name="clubId"]'), { target: { value: '1' } });
  await settle();
  expect(button.querySelector('b').textContent).toBe('1');
});

test('an admin list folds two filters or more; its tabs and a single filter stay', () => {
  const filter = key => ({ key, label: key, options: [['a', 'A']], test: () => true });
  const list = filters =>
    render(
      <DataList
        id={'folded' + filters.length}
        rows={[]}
        columns={[]}
        rowKey={row => row.id}
        filters={filters}
        search={() => ''}
        noun="rows"
      />
    ).container;
  expect(list([{ ...filter('tab'), tabs: true }, filter('one')]).querySelector('.filter-fold')).toBeNull();
  expect(
    list([{ ...filter('tab'), tabs: true }, filter('one'), filter('two')]).querySelector('.ad-toolbar.filter-fold > .filter-fold-btn')
  ).not.toBeNull();
});

test('the applicants of a club and the student attendance have it too', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const applications = [{ id: 1, studentName: 'Ada', committee: 'Design', status: 'pending', slot: '' }];
  for (const [key, value] of Object.entries({
    state: { applications, clubAccount: { role: 'president', name: 'Art Club' } },
    statTotal: get('statTotal'),
    statAccepted: get('statAccepted'),
    statRejected: get('statRejected'),
    applicationsList: get('applicationsList'),
    clubDashboardName: get('clubDashboardName'),
    openReviewModal: vi.fn(),
    deleteApplication: vi.fn(),
    MiuSearch: { matchesSearch: () => true }
  }))
    vi.stubGlobal(key, value);
  initializeDashboardApplicants();
  act(renderHeadDashboard);
  const button = container.querySelector('.applicant-filter-bar.filter-fold #applicantFilterButton .filter-fold-btn');
  expect(button.textContent).toBe('Filters');
  fireEvent.click(button);
  act(() => {
    fireEvent.change(get('applicantStatusFilter'), { target: { value: 'accepted' } });
  });
  const after = get('applicantFilterButton').querySelector('.filter-fold-btn');
  expect(after.querySelector('b').textContent).toBe('1');
  expect(after.getAttribute('aria-expanded')).toBe('true'); // still open for the next filter

  window.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ totals: { students: 0, checkIns: 0, events: 0, average: 0 }, levels: {}, students: [] })
  });
  const attendance = render(<StudentAttendance />).container;
  await settle();
  expect(attendance.querySelector('.sa-filters.filter-fold > .filter-fold-btn')).not.toBeNull();
});

test('the styles: folded on a phone only, and an admin popup is as tall as its text', () => {
  const latest = css('client/styles/site-theme/27-shared-page-parts.css');
  expect(latest).toMatch(/\.filter-fold-btn \{ display: none; \}/);
  expect(latest).toMatch(/@media \(max-width: 720px\) \{\s+html body \.filter-fold:has\(\.filter-fold-btn\[aria-expanded="false"\]\)/);
  // Safari takes a basis of 0 for the height of the popup and cuts its sentence.
  expect(css('public/assets/css/pages/admin.css')).toContain('.ad-dialog-body { flex: 1 1 auto;');
});
