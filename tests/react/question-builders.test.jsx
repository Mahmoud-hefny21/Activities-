import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { initializeQuestionBuilders } from '../../client/components/club-dashboard/question-builders-controls.jsx';

afterEach(() => vi.unstubAllGlobals());

test('both question builders render controls that preserve edits and save the same field data', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const appList = get('presidentApplicationFieldList');
  const interviewList = get('interviewSectionList');
  const q = { key: 'q_why', label: 'Choose a team', type: 'select', required: true, options: ['A', 'B'] };
  const appData = { version: 10, committee: 'Design', committees: ['Design'], applicationFields: [q] };
  const interviewData = {
    version: 20,
    committee: 'Design',
    committees: ['Design'],
    sections: [{ key: 's_1', title: 'Intro', questions: [q] }]
  };
  const emptyData = { ...interviewData, sections: [] };
  const ok = data => ({ ok: true, json: async () => data });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(ok(appData))
    .mockResolvedValueOnce(ok(interviewData))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Not saved. Try again.' }) })
    .mockResolvedValueOnce(ok({ ...interviewData, version: 21, sections: [{ ...interviewData.sections[0], title: 'New title' }] }))
    .mockResolvedValueOnce(ok(emptyData))
    .mockResolvedValueOnce(
      ok({
        applicationFields: [
          { ...q, committee: '' },
          { ...q, key: 'q_2', committee: 'Design' }
        ]
      })
    );
  const state = { clubAccount: { id: 12, role: 'head', committee: 'Design' }, clubs: [] };
  vi.stubGlobal('state', state);
  vi.stubGlobal('fetch', fetch);
  const { loadPresidentApplicationForm, loadInterviewForm } = initializeQuestionBuilders();
  await act(() => loadPresidentApplicationForm());
  await act(() => loadInterviewForm());
  expect(get('presidentQuestionCount').textContent).toBe('1 of 12 questions');
  expect(appList.querySelector('[data-qp="type"]').value).toBe('select');
  expect(appList.querySelector('[role="switch"]').checked).toBe(true);
  expect(appList.querySelector('[data-qb="up"]').disabled).toBe(true);
  expect(interviewList.querySelector('[data-sp="title"]').value).toBe('Intro');

  fireEvent.input(appList.querySelector('[data-qp="label"]'), { target: { value: 'Choose a team & role' } });
  fireEvent.click(appList.querySelector('[data-qb="add-option"]'));
  expect(appList.querySelectorAll('[data-qo]')).toHaveLength(3);
  expect(document.activeElement.dataset.qo).toBe('2');
  fireEvent.input(document.activeElement, { target: { value: 'C' } });
  await act(async () => {
    fireEvent.submit(get('presidentFormEditor'));
  });
  expect(get('presidentFormFeedback').textContent).toBe('Not saved. Try again.');
  expect(appList.querySelector('[data-qp="label"]').value).toBe('Choose a team & role');
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({
    applicationIntro: '',
    committee: 'Design',
    version: 10,
    applicationFields: [{ ...q, label: 'Choose a team & role', options: ['A', 'B', 'C'] }]
  });
  fireEvent.input(interviewList.querySelector('[data-sp="title"]'), { target: { value: 'New title' } });
  await act(async () => {
    fireEvent.click(get('saveInterviewFormBtn'));
  });
  expect(get('interviewFormFeedback').textContent).toBe('Interview form saved.');
  expect(state.interviewQuestionVersion).toBe(21);
  expect(state.applicationQuestionVersion).toBe(10);
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({
    committee: 'Design',
    version: 20,
    sections: [{ ...interviewData.sections[0], title: 'New title' }]
  });
  await act(() => loadInterviewForm());
  expect(interviewList.textContent).toBe('No interview questions yet.');
  const ready = (id, label) => [...get(id).querySelectorAll('li > button')].find(item => item.textContent.startsWith(label));
  fireEvent.click(ready('applicationReadyQuestions', 'Which year are you in?'));
  expect(state.presidentApplicationFields.at(-1)).toMatchObject({ label: 'Which year are you in?', type: 'select', required: true });
  expect(ready('applicationReadyQuestions', 'Which year are you in?').disabled).toBe(true);
  fireEvent.click(ready('interviewReadyQuestions', 'Teamwork'));
  fireEvent.click(ready('interviewReadyQuestions', 'Hours per week'));
  expect(state.interviewSections.map(section => [section.title, section.questions.length])).toEqual([['Motivation and commitment', 2]]);
  fireEvent.click([...get('interviewReadyQuestions').querySelectorAll('header button')][0]);
  expect(state.interviewSections.map(section => section.questions.length)).toEqual([2, 3]);
  await act(async () => fireEvent.click(get('showApplicationFormBtn')));
  const form = document.querySelector('dialog.site-dialog');
  expect([...form.querySelectorAll('h5')].map(item => item.textContent)).toEqual(['On every form', 'Whole club', 'Design']);
  expect(form.textContent).toContain('A / B');
  expect(form.textContent).toContain('one of the available timesRequired');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/club/application-form?committee=Design',
    '/api/club/interview-form?committee=Design',
    '/api/club/application-form',
    '/api/club/interview-form',
    '/api/club/interview-form?committee=Design',
    '/api/clubs/12/application-form'
  ]);
});
