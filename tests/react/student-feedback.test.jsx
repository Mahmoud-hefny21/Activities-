// client/components/content/student-feedback.jsx: what student-feedback.js did (form markup, saving,
// and the PR / Dean "Club ratings & MIU results" panel).
import { afterEach, beforeEach, expect, test } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Body } from '../../client/views/dashboards/pr-dashboard.jsx';
import { FeedbackReview, StudentFeedbackForm, feedbackFormHtml } from '../../client/components/content/student-feedback.jsx';

let calls, answers;
const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
beforeEach(() => {
  calls = [];
  answers = {};
  window.MiuUI = {
    escapeHtml: value =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
  };
  window.fetch = async (url, options = {}) => {
    calls.push([String(url), options]);
    const answer = answers[url];
    return answer ? reply(answer) : reply({}, 404);
  };
  HTMLDialogElement.prototype.showModal ||= function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ||= function close() {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  document.getElementById('studentFeedbackStyle')?.remove();
  delete window.siteStartup;
});
const settle = () =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 30));
  });
const $ = selector => document.querySelector(selector);

test('the React form has the same markup as the HTML-string form', () => {
  const strip = html =>
    html
      .replace(/>\s+</g, '><')
      .replace(/\s+/g, ' ')
      .replace(/ required=""/g, ' required')
      .trim();
  for (const item of [{ id: 3 }, { id: 4, interaction: 'poll', question: 'Pick <one>', options: ['A', 'B & C'] }]) {
    const react = renderToStaticMarkup(<StudentFeedbackForm kind="university" item={item} />).replace(
      ' maxLength="1000"',
      ' maxlength="1000"'
    );
    const html = feedbackFormHtml('university', item.id, item.interaction, item.question, item.options);
    expect(strip(react)).toBe(strip(html));
  }
  expect(feedbackFormHtml('club', 1, 'other')).toBe('');
});

test('saving a rating PUTs it and shows the server message', async () => {
  answers['/api/feedback/club/7'] = { saved: true, message: 'Thanks, saved.' };
  render(<StudentFeedbackForm kind="club" item={{ id: 7 }} />);
  expect($('#studentFeedbackStyle')).not.toBeNull();
  fireEvent.change($('select'), { target: { value: '4' } });
  fireEvent.change($('textarea'), { target: { value: 'Good' } });
  fireEvent.submit($('form'));
  await settle();
  const [url, options] = calls.at(-1);
  expect(url).toBe('/api/feedback/club/7');
  expect(options.method).toBe('PUT');
  expect(JSON.parse(options.body)).toEqual({ value: 4, comment: 'Good' });
  expect($('[role="status"]').textContent).toBe('Thanks, saved.');
});

test('PR dashboard: ratings and MIU results fill the feedback panel; search, filter and details work', async () => {
  answers['/api/feedback/access'] = { club: true, university: true };
  answers['/api/feedback/results/club'] = [
    {
      id: 1,
      title: 'Chess Club',
      count: 2,
      average: 4.5,
      responses: [
        { email: 'a@x', value: 5, comment: 'Great' },
        { email: 'b@x', value: 4 }
      ]
    },
    { id: 2, title: 'Art Club', count: 0, average: null, responses: [] }
  ];
  answers['/api/feedback/results/university'] = [
    {
      id: 9,
      title: 'Orientation',
      interaction: 'evaluation',
      question: 'How was it?',
      count: 1,
      average: 3,
      counts: [{ option: '3 — Good', count: 1 }],
      responses: [{ value: 3, comment: 'ok' }]
    }
  ];
  const unread = [];
  window.dashboardUnread = { update: (key, keys) => unread.push([key, keys.length]) };
  render(<Body />);
  expect($('#studentFeedbackResults').textContent.trim()).toBe('Loading feedback…');
  render(<FeedbackReview />);
  await settle();
  const results = $('#studentFeedbackResults');
  expect([...results.querySelectorAll('h2')].map(node => node.textContent)).toEqual(['Club ratings', 'MIU polls & evaluations']);
  expect([...results.querySelectorAll('.club-feedback-card h4')].map(node => node.textContent)).toEqual(['Chess Club', 'Art Club']);
  expect(results.querySelectorAll('.feedback-star.is-filled')).toHaveLength(4);
  expect(results.querySelector('.club-feedback-rating > span:last-child').textContent).toBe('4.50 / 5');
  expect(results.querySelector('.miu-feedback-count').textContent).toBe('1 response · Average: 3.00 / 5');
  expect(unread.at(-1)).toEqual(['studentFeedback', 3]);

  fireEvent.change(results.querySelector('.club-feedback-filter'), { target: { value: 'unrated' } });
  expect([...results.querySelectorAll('.club-feedback-card')].map(card => card.hidden)).toEqual([true, false]);
  fireEvent.change(results.querySelector('.club-feedback-filter'), { target: { value: 'all' } });
  fireEvent.change(results.querySelector('.club-feedback-search'), { target: { value: 'ches' } });
  expect([...results.querySelectorAll('.club-feedback-card')].map(card => card.hidden)).toEqual([false, true]);

  fireEvent.click(results.querySelector('.club-feedback-detail-button'));
  await settle();
  const dialog = results.querySelector('.club-feedback-dialog');
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('h3').textContent).toBe('Chess Club details');
  expect([...dialog.querySelectorAll('.club-feedback-response strong')].map(node => node.textContent)).toEqual([
    'a@x · 5 / 5',
    'b@x · 4 / 5'
  ]);
  expect(dialog.querySelectorAll('p')[2].textContent).toBe('No comment left.');
  fireEvent.click(dialog.querySelector('.club-feedback-dialog-close'));
  expect(dialog.open).toBe(false);

  for (let box; (box = results.closest('[hidden], .hidden')); box.classList.remove('hidden')) box.hidden = false; // the open panel
  const before = calls.filter(([url]) => url === '/api/feedback/results/club').length;
  fireEvent(document, new Event('visibilitychange')); // coming back to the page reads it again
  await settle();
  expect(calls.filter(([url]) => url === '/api/feedback/results/club').length).toBe(before + 1);
  delete window.dashboardUnread;
});

test('without feedback access the panel keeps its server text', async () => {
  answers['/api/feedback/access'] = { club: false, university: false };
  render(<Body />);
  render(<FeedbackReview />);
  await settle();
  expect($('#studentFeedbackResults').textContent.trim()).toBe('Loading feedback…');
});
