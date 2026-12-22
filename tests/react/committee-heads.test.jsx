import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeCommitteeHeads, loadCommitteeHeads, loadVicePresidents } from '../../client/components/club-dashboard/committee-head-controls.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('committee head editing and availability preserve requests, feedback and empty states', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const list = get('committeeHeadList');
  const heads = [{ committee: 'Design', email: 'head@example.test', title: 'Co-Head' }];
  const available = [{ committee: 'Design', status: 'full' }];
  const ok = data => ({ ok: true, json: async () => data });
  const empty = () => ({ ok: true, status: 204 });
  const update = vi.fn();
  const fetch = vi.fn()
    .mockResolvedValueOnce(ok(heads)).mockResolvedValueOnce(ok(available))
    .mockResolvedValueOnce(ok({}))
    .mockResolvedValueOnce(empty())
    .mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([]));
  vi.stubGlobal('committeeHeadList', list);
  vi.stubGlobal('committeeHeadFeedback', get('committeeHeadFeedback'));
  vi.stubGlobal('dashboardUnread', { update });
  vi.stubGlobal('fetch', fetch);
  initializeCommitteeHeads();

  await act(() => loadCommitteeHeads());
  expect(list.querySelector('strong').textContent).toBe('Design Co-Head');
  expect(get('committeeHeadCount').textContent).toBe('1 head');
  expect(update).toHaveBeenCalledWith('committeeHeads', ['Design:head@example.test']);
  const select = get('presidentCommitteeAvailability').querySelector('select');
  expect(select.value).toBe('full');
  fireEvent.change(select, { target: { value: 'closed' } });
  await act(async () => { fireEvent.click(get('saveCommitteeAvailabilityBtn')); });
  expect(get('committeeAvailabilityFeedback').textContent).toBe('Committee availability saved.');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ committees: [{ committee: 'Design', status: 'closed' }] });

  fireEvent.click(list.querySelector('.secondary-btn'));
  const edit = list.querySelector('form');
  expect(edit.elements.email.value).toBe('head@example.test');
  fireEvent.input(edit.elements.committee, { target: { value: 'Studio' } });
  await act(async () => { fireEvent.submit(edit); });
  expect(fetch.mock.calls[3][0]).toBe('/api/club/heads/head%40example.test');
  expect(fetch.mock.calls[3][1].method).toBe('PATCH');
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ committee: 'Studio', email: 'head@example.test', title: 'co_head' });
  expect(get('committeeHeadFeedback').textContent).toContain('existing applications moved');
  expect(list.textContent).toBe('No committee heads have been added yet.');
  expect(get('presidentCommitteeAvailability').textContent).toBe('Create a committee head to add a committee to the application form.');
});

test('the president adds and removes a vice president, and sees a refusal', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const reply = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
  const email = 'vice@miuegypt.edu.eg';
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply([]))
    .mockResolvedValueOnce(reply({ message: 'Already the vice president of another club.' }, 409))
    .mockResolvedValueOnce(reply({ email }, 201)).mockResolvedValueOnce(reply([{ email }]))
    .mockResolvedValueOnce(reply(null, 204)).mockResolvedValueOnce(reply([]));
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('confirm', () => true);
  initializeCommitteeHeads();
  await act(() => loadVicePresidents());
  const list = get('vicePresidentList'), form = get('createVicePresidentForm');
  expect(list.textContent).toBe('No vice presidents have been added yet.');

  form.elements.email.value = email;
  await act(async () => { fireEvent.submit(form); });
  expect(get('vicePresidentFeedback').textContent).toBe('Already the vice president of another club.');
  expect(form.elements.email.value).toBe(email);
  await act(async () => { fireEvent.submit(form); });
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ email });
  expect(list.textContent).toContain(email);
  expect(get('vicePresidentFeedback').classList.contains('is-error')).toBe(false);

  await act(async () => { fireEvent.click(list.querySelector('.delete-btn')); });
  expect(fetch.mock.calls[4]).toEqual(['/api/club/vice-presidents/vice%40miuegypt.edu.eg', { method: 'DELETE' }]);
  expect(list.textContent).toBe('No vice presidents have been added yet.');
});
