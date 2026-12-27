// The poll / evaluation form on the MIU event page and MIU Hub must render without the
// window.studentFeedbackForm bridge (only the home page's entry bundle defines it).
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { App as EventApp } from '../../client/views/pages/event.jsx';
import { App as HubApp } from '../../client/views/pages/miu-hub.jsx';

const event = {
  id: 42,
  title: 'MIU Poll Day',
  date: '2030-10-20',
  description: 'Details',
  interaction: 'poll',
  question: 'Pick a day?',
  options: ['Mon', 'Tue'],
  organization: { name: 'MIU' }
};
let urls;

beforeEach(() => {
  delete window.studentFeedbackForm;
  urls = [];
  Object.assign(window, {
    FeedMedia: { isVideo: () => false, poster: src => src },
    miuEventPictures: e => [{ src: e.image || '', isLogo: true }].filter(p => p.src),
    isMiuEventLogo: () => false,
    miuImage: u => u,
    MiuSaved: { load: async () => {}, has: () => false, set: async () => {} },
    siteStartup: { watch: () => () => {} }
  });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.fetch = async url => {
    url = String(url);
    urls.push(url);
    const json = url.startsWith('/api/university-content/42')
      ? event
      : url.startsWith('/api/miu-hub')
        ? {
            items: [
              {
                id: 7,
                type: 'announcement',
                title: 'Vote now',
                interaction: 'evaluation',
                question: 'Rate us',
                createdAt: '2026-10-18T10:00:00Z'
              },
              { id: 8, type: 'announcement', title: 'Plain', createdAt: '2026-10-18T10:00:00Z' }
            ],
            pagination: { page: 1, totalPages: 1 }
          }
        : {};
    return { ok: url.startsWith('/api/university-content/42') || url.startsWith('/api/miu-hub'), status: 200, json: async () => json };
  };
});
afterEach(cleanup);
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });

test('university event page renders the feedback form without the window bridge', async () => {
  history.replaceState(null, '', '/pages/event.html?university=42');
  const { container } = render(<EventApp />);
  await settle();
  const form = container.querySelector('form.student-feedback[data-feedback-kind="university"]');
  expect(form).not.toBeNull();
  expect(form.dataset.feedbackId).toBe('42');
  expect(form.querySelector('h3').textContent).toBe('Pick a day?');
  expect([...form.querySelectorAll('option')].map(o => o.textContent)).toEqual(['Choose an option', 'Mon', 'Tue']);
  expect(form.querySelector('button.primary-btn').textContent).toBe('Save response');
  expect(container.querySelector('#eventPageTitle').textContent).toBe('MIU Poll Day');
});

test('MIU Hub announcements with an interaction offer the response form', async () => {
  history.replaceState(null, '', '/pages/miu-hub.html');
  const { container } = render(<HubApp />);
  await settle();
  const details = container.querySelectorAll('details.miu-hub-respond');
  expect(details).toHaveLength(1);
  expect(details[0].querySelector('summary').textContent).toBe('Give your evaluation');
  const form = details[0].querySelector('form.student-feedback[data-feedback-kind="university"]');
  expect(form.dataset.feedbackId).toBe('7');
  expect(form.querySelector('textarea[name="comment"]')).not.toBeNull();
});
