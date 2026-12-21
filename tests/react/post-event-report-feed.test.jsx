import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../../client/views/pages/post-event-reports.jsx';

const photos = [1, 2].map(n => ({ url: `https://res.cloudinary.com/demo/image/upload/p${n}.jpg`, publicId: `p${n}` }));
const video = { url: 'https://res.cloudinary.com/demo/video/upload/v.mp4', publicId: 'v' };
let detail, sent;
const answer = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

beforeEach(() => {
  sent = [];
  detail = { club: { id: 1, name: 'Debate' }, canEdit: true, canDecide: false, stages: [], evaluation: { count: 0 },
    event: { key: 'request:10', title: 'Finished event', clubName: 'Debate', date: '2026-12-01', status: 'draft', statusLabel: 'Draft',
      report: { status: 'draft', revision: 1, totalParticipants: 5, externalBeneficiaries: 0, photos, history: [] } } };
  history.replaceState({}, '', '/pages/post-event-reports.html?club=1&event=request:10');
  window.scrollTo = () => {};
  window.uploadFeedVideo = vi.fn(async () => video);
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (options.method === 'PUT') { const body = JSON.parse(options.body); sent.push(body); return answer({ message: 'Sent.', report: { revision: 2, status: body.submit ? 'pending_supervisor' : 'draft' } }); }
    return answer(url.endsWith('/overview') ? { role: 'president', club: detail.club, events: [], block: { blocked: true, message: 'They go live later.' }, requiredFrom: '2026-11-19' } : detail);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete window.uploadFeedVideo; });

it('asks whether to share the event and sends the chosen text, photos and videos', async () => {
  const { container } = render(<App />);
  const submit = await screen.findByRole('button', { name: 'Submit report' });
  fireEvent.click(submit);
  await screen.findByText('Choose whether to share this event on the Feed.');
  expect(sent).toHaveLength(0);
  expect(screen.queryByLabelText(/Post title/)).toBeNull();

  fireEvent.click(screen.getByRole('radio', { name: /Yes, post it/ }));
  expect(screen.getByLabelText(/Post title/).value).toBe('Finished event');
  fireEvent.click(submit);
  await screen.findByText('Write a title and text for the Feed post.');
  fireEvent.change(screen.getByLabelText(/Post text/), { target: { value: 'Thank you' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Include photo 2 in the post' }));
  fireEvent.change(container.querySelector('#perVideoInput'), { target: { files: [new File(['x'], 'v.mp4', { type: 'video/mp4' })] } });
  await screen.findByLabelText('Event video 1');
  fireEvent.click(submit);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].photos).toEqual(photos);
  expect(sent[0].feed).toEqual({ choice: 'post', title: 'Finished event', text: 'Thank you', media: [photos[0], video] });
});

it('"report only" sends no post, and a saved answer comes back when the draft is reopened', async () => {
  detail.event.report.feedPost = { choice: 'post', title: 'Saved', text: 'Saved text', media: [photos[1], video] };
  render(<App />);
  expect((await screen.findByLabelText(/Post title/)).value).toBe('Saved');
  expect(screen.getByRole('checkbox', { name: 'Include photo 1 in the post' }).checked).toBe(false);
  expect(screen.getByLabelText('Event video 1')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: /No, report only/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].feed).toEqual({ choice: 'none' });
});

it('reviewers see the post before approving it', async () => {
  Object.assign(detail, { canEdit: false });
  detail.event.report.feedPost = { choice: 'post', title: 'Our night', text: 'Thank you all', media: [photos[0], video] };
  render(<App />);
  expect(await screen.findByText('Our night')).toBeTruthy();
  expect(screen.getByText('Thank you all')).toBeTruthy();
  expect(screen.getByLabelText('Post video 1').getAttribute('src')).toBe(video.url);
  expect(screen.queryByRole('radio')).toBeNull();
});
