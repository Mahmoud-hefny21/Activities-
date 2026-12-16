import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { App, Body } from '../../client/views/dashboards/miu-events-dashboard.jsx';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const saved = { id: 42, type: 'event', title: 'Campus event', date: '2099-12-07', time: '10:00', updatedAt: '2026-12-07T09:00:00.000Z' };
const json = (value, status = 200) => Response.json(value, { status });

function setup(loadPublic, record = saved) {
  const fetch = vi.fn((path, options) => {
    if (path === '/api/miu-events/faculties') return Promise.resolve(json([]));
    if (path === '/api/miu-events/content') return Promise.resolve(options?.method === 'POST' ? json(record, 201) : json([]));
    if (path === '/api/university-content/42') return loadPublic();
    throw new Error('Unexpected request ' + path);
  });
  vi.stubGlobal('fetch', fetch);
  render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<App standalone={false} />);
  const get = id => document.getElementById(id);
  fireEvent.change(get('universityPostTitle'), { target: { value: 'Campus event' } });
  fireEvent.change(get('universityPostDescription'), { target: { value: 'Event details' } });
  return { get, fetch, submit: () => fireEvent.submit(get('universityPostForm')) };
}

test('does not show success until the public API returns the same saved event, and a retry reads without another write', async () => {
  const loadPublic = vi.fn().mockResolvedValueOnce(json({ ...saved, title: 'Older version' })).mockResolvedValueOnce(json(saved));
  const { get, fetch, submit } = setup(loadPublic);
  await act(async () => { submit(); });
  expect(get('universityPostMessage').textContent).toContain('public visibility could not be confirmed');
  expect(get('universityPostTitle').value).toBe('Campus event');
  await act(async () => { submit(); });
  await waitFor(() => expect(get('universityPostMessage').textContent).toBe('Published. The update is now visible on the public website.'));
  expect(fetch.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
  expect(fetch.mock.calls.find(([, options]) => options?.method === 'POST')[1].headers['X-Miu-Silent']).toBe('1');
  expect(loadPublic).toHaveBeenCalledTimes(2);
});

test('a 2xx without a saved event ID never shows publication success', async () => {
  const loadPublic = vi.fn();
  const { get, submit } = setup(loadPublic, { message: 'OK' });
  await act(async () => { submit(); });
  expect(get('universityPostMessage').textContent).toContain('Could not confirm this update was saved');
  expect(get('universityPostTitle').value).toBe('Campus event');
  expect(loadPublic).not.toHaveBeenCalled();
});

test('a post scheduled for later sends its time, skips the public check and says when it goes live', async () => {
  const loadPublic = vi.fn();
  const { get, fetch, submit } = setup(loadPublic, { ...saved, publishAt: '2030-01-05T08:00:00.000Z' });
  expect(get('universityPublishAt')).toBeNull();
  fireEvent.click(document.querySelector('input[name="publishTiming"][value="later"]'));
  expect(get('publishUniversityPostBtn').textContent).toBe('Schedule update');
  fireEvent.change(get('universityPublishAt'), { target: { value: '2001-01-01T10:00' } });
  await act(async () => { submit(); });
  expect(get('universityPostMessage').textContent).toBe('Choose a publication time in the future.');
  fireEvent.change(get('universityPublishAt'), { target: { value: '2030-01-05T10:00' } });
  await act(async () => { submit(); });
  const post = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(post[1].body).publishAt).toBe(new Date('2030-01-05T10:00').toISOString());
  await waitFor(() => expect(get('universityPostMessage').textContent).toMatch(/^Scheduled\. It goes live on the public website on /));
  expect(loadPublic).not.toHaveBeenCalled();
});
