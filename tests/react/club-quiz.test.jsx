import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ClubQuiz } from '../../client/components/clubs/club-quiz.jsx';
import { Body } from '../../client/views/index.jsx';
import { COUNT, quizQuestions } from '../../client/lib/quiz-engine.mjs';

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function show() {
    this.open = true;
  };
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
  await act(async () => {
    await vi.advanceTimersByTimeAsync(180);
  });
}

test('preserves questions, progress, Back, recommendations and the submission payload', async () => {
  const club = { id: 4, name: 'Coding & Robotics', status: 'open' };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: true, json: async () => [club] })
    .mockResolvedValueOnce({ ok: true });
  const dialog = mountQuiz(fetch);
  expect(dialog.open).toBe(true);
  expect(dialog.querySelector('.fq-step').textContent).toBe('Question 1 of 10');
  expect(dialog.querySelector('#fqTitle').textContent).toBe('What do you enjoy most?');
  expect(document.documentElement.classList.contains('quiz-scroll-lock')).toBe(true);
  await select(dialog);
  expect(dialog.querySelector('[data-pct]').style.width).toBe('10%');
  fireEvent.click(dialog.querySelector('[data-fq-back]'));
  expect(dialog.querySelector('[data-fq-option].is-picked').dataset.fqOption).toBe('q1-tech');
  for (let index = 0; index < COUNT; index++) await select(dialog);

  expect(dialog.querySelector('#fqTitle').textContent).toBe('Clubs that match you');
  expect(dialog.querySelector('.fq-result strong').textContent).toBe('Coding & Robotics');
  expect(dialog.querySelector('.fq-view').getAttribute('href')).toBe('/?club=4');
  expect(dialog.querySelector('.fq-view').textContent).toBe('View & apply');
  expect(fetch.mock.calls[0]).toEqual(['/api/clubs', { credentials: 'same-origin' }]);
  const [endpoint, options] = fetch.mock.calls[1];
  expect(endpoint).toBe('/api/quiz/submissions');
  expect(options).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } });
  expect(JSON.parse(options.body).answers).toEqual({
    ...Object.fromEntries(quizQuestions([club]).map(question => [question.id, question.options[0].id])),
    q10: 'q10-4'
  });

  fireEvent.click(dialog.querySelector('[data-fq-retake]'));
  expect(dialog.querySelector('.fq-step').textContent).toBe('Question 1 of 10');
  expect(dialog.querySelector('.fq-option.is-picked')).toBeNull();
  // A club added in the meantime is there at the next opening.
  fetch.mockResolvedValueOnce({ ok: true, json: async () => [club, { id: 5, name: 'Bees', category: 'Beekeeping', status: 'open' }] });
  await act(async () => {
    window.MiuQuiz.open();
  });
  expect([...dialog.querySelectorAll('.fq-label')].map(label => label.textContent)).toContain('Beekeeping');
  fireEvent.click(dialog.querySelector('[data-fq-close]'));
  expect(dialog.open).toBe(false);
  expect(document.documentElement.classList.contains('quiz-scroll-lock')).toBe(false);
});

test('preserves the empty recommendation when the club request fails', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ok: false });
  const dialog = mountQuiz(fetch);
  // Without clubs there is no last question to choose one in.
  for (let index = 0; index < COUNT - 1; index++) await select(dialog);
  expect(dialog.querySelector('.fq-empty').textContent).toBe('No open clubs match yet.');
  expect(dialog.querySelector('.fq-results')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});
