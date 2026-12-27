import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import '../../client/entries/home-page.jsx';
import {
  loadPublicApplicationQuestions,
  renderApplicationFields,
  submission
} from '../../client/components/applications/application-editor.jsx';

afterEach(() => vi.unstubAllGlobals());

test('public application questions render for the selected committee and preserve answers on reload', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const form = container.querySelector('#applicationForm');
  const fieldHost = container.querySelector('#applicationCustomFields');
  const feedback = container.querySelector('#applicationFeedback');
  const committee = container.querySelector('#applicationCommitteeInput');
  const submit = form.querySelector('[type=submit]');
  committee.add(new Option('Design', 'Design', true, true));
  const club = { id: 8, applicationFields: [] };
  const required = { key: 'why', label: 'Why join?', required: true, type: 'textarea', committee: 'design' };
  const common = { key: 'team', label: 'Which team?', type: 'select', options: ['A & B', 'C'] };
  const hidden = { key: 'other', label: 'Other committee', type: 'text', committee: 'Media' };
  const state = { selectedClub: club };
  const ok = fields => ({ ok: true, json: async () => ({ applicationFields: fields }) });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable' }) })
    .mockResolvedValueOnce(ok([required, common, hidden]))
    .mockResolvedValueOnce(ok([required, common, hidden]))
    .mockResolvedValueOnce(ok([]));
  for (const [key, value] of Object.entries({
    fetch,
    state,
    applicationForm: form,
    applicationCustomFields: fieldHost,
    applicationFeedback: feedback,
    applicationCommitteeInput: committee,
    applicationFormIntro: container.querySelector('#applicationFormIntro')
  }))
    vi.stubGlobal(key, value);
  submission.version = 1;

  act(() => renderApplicationFields(club));
  expect(fieldHost.classList.contains('hidden')).toBe(true);
  await act(() => loadPublicApplicationQuestions(8));
  expect(submit.disabled).toBe(true);
  expect(feedback.textContent).toBe('Unavailable Retry loading questions');
  expect(feedback.classList.contains('is-error')).toBe(true);
  await act(() => {
    feedback.querySelector('button').click();
  });
  const why = form.elements.namedItem('club-answer-why');
  const team = form.elements.namedItem('club-answer-team');
  expect(why.required).toBe(true);
  expect(why.maxLength).toBe(2000);
  expect(why.labels[0].textContent).toBe('Why join? *');
  expect(team.options[1].value).toBe('A & B');
  expect(form.elements.namedItem('club-answer-other')).toBeNull();
  expect(fieldHost.classList.contains('hidden')).toBe(false);
  expect(submit.disabled).toBe(false);
  expect(feedback.textContent).toBe('');

  why.value = 'My answer';
  team.value = 'C';
  await act(() => loadPublicApplicationQuestions(8));
  expect(form.elements.namedItem('club-answer-why').value).toBe('My answer');
  expect(form.elements.namedItem('club-answer-team').value).toBe('C');
  await act(() => loadPublicApplicationQuestions(8));
  expect(fieldHost.childElementCount).toBe(0);
  expect(fieldHost.classList.contains('hidden')).toBe(true);
  expect(fetch.mock.calls).toEqual(Array.from({ length: 4 }, () => ['/api/clubs/8/application-form', { cache: 'no-store' }]));
});
