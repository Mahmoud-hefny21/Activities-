import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeInterviewReview, openReviewModal } from '../../client/components/club-dashboard/interview-review-controls.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each([
  ['acceptReviewBtn', 'accepted'],
  ['rejectReviewBtn', 'rejected']
])('interview review preserves validation and saves %s', async (button, status) => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const question = { key: 'q1', label: 'Decision', type: 'select', options: ['One', 'Two'], required: true };
  const saved = { key: 'q1', label: 'Decision', value: 'Two' };
  const app = {
    id: 17,
    studentName: 'Applicant',
    email: 'fixture@example.test',
    interviewed: true,
    universityId: '2024/06700',
    phone: '01000000000',
    major: 'Computer Science',
    committee: 'Design',
    slot: 'Saturday 1:00 PM - 1:10 PM',
    answers: [{ label: 'Why apply?', value: 'To learn & help' }],
    interviewEvaluations: [{ scope: 'Design', answers: [saved], history: [{ answers: [{ ...saved, value: '' }] }] }]
  };
  const section = { title: 'Decisions', questions: [question] };
  const state = { applications: [app], clubAccount: { role: 'head', committee: 'Design' } };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable.' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ sections: [section] }) })
    .mockResolvedValueOnce({ ok: true });
  const reload = vi.fn().mockResolvedValue(undefined);
  for (const name of [
    'reviewModal',
    'modalName',
    'modalEmail',
    'modalAge',
    'modalMotivation',
    'modalNotes',
    'modalRating',
    'photoName',
    'modalApplicantPhoto',
    'modalApplicantAvatar',
    'modalCustomAnswers'
  ])
    vi.stubGlobal(name, get(name));
  vi.stubGlobal('state', state);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('loadApplications', reload);
  if (!window.CSS?.escape) vi.stubGlobal('CSS', { escape: String });
  initializeInterviewReview();

  await act(() => openReviewModal(17));
  expect(get('saveReviewBtn').disabled).toBe(true);
  expect(get('modalInterviewFeedback').textContent).toContain('Close and reopen this interview to retry.');
  await act(() => openReviewModal(17));
  expect([...get('modalApplicantDetails').children].map(row => row.textContent)).toEqual([
    'MIU ID2024/06700',
    'Phone01000000000',
    'FacultyComputer Science',
    'CommitteeDesign',
    'Interview slotSaturday 1:00 PM - 1:10 PM'
  ]);
  const questions = get('modalInterviewQuestions');
  const answer = questions.querySelector('[data-interview-answer="q1"]');
  expect(questions.querySelector('h4').textContent).toBe('Decisions');
  expect(answer.value).toBe('Two');
  expect(questions.querySelector('details details p').textContent).toBe('No answer');
  expect(get('modalCustomAnswers').querySelector('p').textContent).toBe('To learn & help');

  answer.value = '';
  fireEvent.click(get('saveReviewBtn'));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(get('modalInterviewFeedback').textContent).toContain('before saving.');
  expect(document.activeElement).toBe(answer);
  answer.value = 'One';
  await act(async () => {
    fireEvent.click(get(button));
  });
  expect(get('reviewModal').classList.contains('hidden')).toBe(true);
  expect(reload).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[2][0]).toBe('/api/applications/17/status');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toMatchObject({
    status,
    interviewAnswers: [{ ...saved, value: 'One' }]
  });
});
