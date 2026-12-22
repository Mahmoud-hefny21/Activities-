import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ClubQuiz } from '../../client/components/clubs/club-quiz.jsx';
import { Body } from '../../client/views/index.jsx';
import { QUESTIONS } from '../../client/lib/quiz-engine.mjs';

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function show() { this.open = true; };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

afterEach(() => {
  cleanup();
  delete HTMLDialogElement.prototype.showModal;
  delete HTMLDialogElement.prototype.close;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function mountQuiz(fetch) {
  vi.stubGlobal('fetch', fetch);
  render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ClubQuiz />);
  act(() => window.MiuQuiz.open());
  return document.querySelector('body > .fq-dialog');
}

async function select(dialog, index = 0) {
  const option = dialog.querySelectorAll('[data-fq-option]')[index];
  fireEvent.click(option);
  expect(option.classList.contains('is-picked')).toBe(true);
  await act(async () => { await vi.advanceTimersByTimeAsync(180); });
}

test('preserves questions, progress, Back, recommendations and the submission payload', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => [{ id: 4, name: 'Coding & Robotics', status: 'open' }] })
    .mockResolvedValueOnce({ ok: true });
  const dialog = mountQuiz(fetch);
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('.fq-step').textContent).toBe('Question 1 of 10');
  expect(dialog.querySelector('#fqTitle').textContent).toBe(QUESTIONS[0].text);
  expect(document.documentElement.classList.contains('quiz-scroll-lock')).toBe(true);
  await select(dialog);
  expect(dialog.querySelector('[data-pct]').style.width).toBe('10%');
  fireEvent.click(dialog.querySelector('[data-fq-back]'));
  expect(dialog.querySelector('[data-fq-option].is-picked').dataset.fqOption).toBe('q1a');
  for (let index = 0; index < QUESTIONS.length; index++) await select(dialog);

  expect(dialog.querySelector('#fqTitle').textContent).toBe('Clubs that match you');
  expect(dialog.querySelector('.fq-result strong').textContent).toBe('Coding & Robotics');
  expect(dialog.querySelector('.fq-view').getAttribute('href')).toBe('/?club=4');
  expect(dialog.querySelector('.fq-view').textContent).toBe('View & apply');
  expect(fetch.mock.calls[0]).toEqual(['/api/clubs', { credentials: 'same-origin' }]);
  const [endpoint, options] = fetch.mock.calls[1];
  expect(endpoint).toBe('/api/quiz/submissions');
  expect(options).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
  expect(JSON.parse(options.body).answers).toEqual(Object.fromEntries(QUESTIONS.map(question => [question.id, question.options[0].id])));

  fireEvent.click(dialog.querySelector('[data-fq-retake]'));
  expect(dialog.querySelector('.fq-step').textContent).toBe('Question 1 of 10');
  expect(dialog.querySelector('.fq-option.is-picked')).toBeNull();
  fireEvent.click(dialog.querySelector('[data-fq-close]'));
  expect(dialog.open).toBe(false);
  expect(document.documentElement.classList.contains('quiz-scroll-lock')).toBe(false);
});

test('preserves the empty recommendation when the club request fails', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: false });
  const dialog = mountQuiz(fetch);
  for (let index = 0; index < QUESTIONS.length; index++) await select(dialog);
  expect(dialog.querySelector('.fq-empty').textContent).toBe('No open clubs match yet. Browse all clubs on the home page.');
  expect(dialog.querySelector('.fq-results')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});
