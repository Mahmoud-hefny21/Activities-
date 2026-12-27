import { act, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { ApplicationSubmission, submission } from '../../client/components/applications/application-submission.jsx';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('the React application submission listener reports failure and closes after a confirmed save', async () => {
  vi.useFakeTimers();
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  render(<ApplicationSubmission />);
  const form = container.querySelector('#applicationForm');
  const feedback = container.querySelector('#applicationFeedback');
  const close = vi.fn();
  container.querySelector('#applicationBackHomeBtn').addEventListener('click', close);
  form.elements.namedItem('firstName').value = 'Test';
  form.elements.namedItem('lastName').value = 'Student';
  const remember = vi.fn();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({ message: 'Try again.' }) })
    .mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ application: { id: 17, clubId: 3 }, managementToken: 'fixture' })
    });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('applicationForm', form);
  vi.stubGlobal('applicantPhotoInput', container.querySelector('#applicantPhotoInput'));
  vi.stubGlobal('applicationFeedback', feedback);
  vi.stubGlobal('state', { selectedClub: { id: 3, name: 'Art Club' }, defaultApplicantPhoto: { url: '/photo.png' } });
  vi.stubGlobal('views', { application: { classList: { contains: () => true } } });
  vi.stubGlobal('rememberMyForm', remember);
  submission.version = 1;

  await act(async () => {
    fireEvent.submit(form);
  });
  expect(feedback.textContent).toBe('Try again.');
  expect(feedback.classList.contains('is-error')).toBe(true);
  expect(form.elements.namedItem('firstName').value).toBe('Test');
  expect(remember).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.submit(form);
  });
  expect(feedback.textContent).toBe('Your application to Art Club was submitted.');
  expect(form.elements.namedItem('firstName').value).toBe('');
  expect(remember).toHaveBeenCalledWith(17, 'fixture');
  expect(close).not.toHaveBeenCalled();
  expect(fetch).toHaveBeenCalledTimes(2);
  const [url, request] = fetch.mock.calls[1];
  expect(url).toBe('/api/applications');
  expect(request.method).toBe('POST');
  expect(JSON.parse(request.body)).toMatchObject({ clubId: 3, studentName: 'Test Student', photo: '/photo.png' });
  await act(() => vi.advanceTimersByTimeAsync(1200));
  expect(close).toHaveBeenCalledOnce();
});
