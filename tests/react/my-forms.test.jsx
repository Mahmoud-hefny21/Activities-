import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { MyForms, loadMyForms, rememberMyForm } from '../../client/components/student/my-forms.jsx';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('My Forms merges device and student forms, opens edits and reports removal results', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<MyForms />);
  const list = container.querySelector('#myFormsList');
  const feedback = container.querySelector('#myFormsFeedback');
  const state = { clubs: [{ id: 9, name: 'Art Club', image: '/art.png' }], myForms: [] };
  const local = { id: 1, application: { clubId: 9, committee: 'Design', status: 'pending', interviewed: true }, canEdit: true };
  const account = { id: 1, application: { ...local.application, committee: 'Studio' }, canEdit: true };
  const locked = { id: 2, application: { clubId: 20, status: 'rejected' } };
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(ok(local))
    .mockResolvedValueOnce(ok({ forms: [account, locked] }))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Removal unavailable.' }) })
    .mockResolvedValueOnce(ok({}))
    .mockResolvedValueOnce(ok({ forms: [] }));
  const edit = vi.fn();
  vi.stubGlobal('startEditingMyForm', edit);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('miuConfirmAction', vi.fn().mockReturnValueOnce(false).mockReturnValue(true));

  await act(() => loadMyForms(state));
  expect(list.textContent).toBe('Your applications will appear here after you submit them.');
  expect(container.querySelector('#studentDashboardApplicationCount').textContent).toBe('0');
  rememberMyForm(1, 'local-token');
  await act(() => loadMyForms(state));
  expect(state.myForms[0]).toMatchObject({ id: 1, token: 'local-token', studentOwned: true });
  expect(container.querySelector('#studentSidebarApplicationCount').textContent).toBe('2');
  expect(list.querySelector('.my-form-logo').getAttribute('src')).toBe('/art.png');
  expect(list.querySelector('.my-form-copy p').textContent).toBe('Studio');
  expect(list.querySelector('.is-processing').textContent).toBe('Processing');
  expect(list.querySelector('.my-form-locked').textContent).toBe('Editing is closed');
  fireEvent.click(list.querySelector('.secondary-btn'));
  expect(edit).toHaveBeenCalledWith(state.myForms[0]);
  fireEvent.click(list.querySelector('.delete-btn'));
  await act(async () => {});
  expect(fetch).toHaveBeenCalledTimes(3);
  fireEvent.click(list.querySelector('.delete-btn'));
  await waitFor(() => expect(feedback.textContent).toBe('Removal unavailable.'));
  expect(feedback.classList.contains('is-error')).toBe(true);
  fireEvent.click(list.querySelector('.delete-btn'));
  await waitFor(() => expect(list.querySelector('.my-forms-empty')).not.toBeNull());
  expect(feedback.textContent).toBe('Your form was removed.');
  expect(feedback.classList.contains('is-error')).toBe(false);
  expect(JSON.parse(localStorage.getItem('miu-my-forms'))).toEqual([]);
  expect(fetch.mock.calls).toEqual([
    ['/api/student/my-forms', { cache: 'no-store' }],
    ['/api/my-forms/1', { headers: { Authorization: 'Bearer local-token' }, cache: 'no-store' }],
    ['/api/student/my-forms', { cache: 'no-store' }],
    ['/api/my-forms/1', { method: 'DELETE', headers: { Authorization: 'Bearer local-token' } }],
    ['/api/my-forms/1', { method: 'DELETE', headers: { Authorization: 'Bearer local-token' } }],
    ['/api/student/my-forms', { cache: 'no-store' }]
  ]);
});
