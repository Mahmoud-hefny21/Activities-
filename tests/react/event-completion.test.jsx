import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/pages/event.jsx';
import { EventCompletion } from '../../client/components/content/event-completion.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('the evaluation stays editable until the server confirms the save', async () => {
  const reply = data => Response.json(data);
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      reply({
        completed: true,
        photos: [],
        participation: { status: 'attended' },
        evaluation: { signedIn: true, eligible: true, open: true, closesOn: '2030-01-20', survey: [] }
      })
    )
    .mockResolvedValueOnce(reply({ message: 'OK' }))
    .mockResolvedValueOnce(reply({ saved: true, message: 'Thank you. Your evaluation was saved.' }));
  vi.stubGlobal('fetch', fetch);
  render(<Body />);
  render(<EventCompletion clubId={4} eventIndex={0} />);

  const button = await screen.findByRole('button', { name: 'Submit evaluation' });
  fireEvent.click(screen.getByRole('radio', { name: /^5/ }));
  const comment = screen.getByRole('textbox', { name: /anything else/i });
  fireEvent.change(comment, { target: { value: 'Good discussion' } });
  fireEvent.submit(button.form);
  await screen.findByText('Your evaluation could not be saved.');
  expect(comment.value).toBe('Good discussion');
  expect(screen.queryByText('Evaluation submitted')).toBeNull();
  expect(button.disabled).toBe(false);

  fireEvent.submit(button.form);
  await screen.findByText('Evaluation submitted');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Update my evaluation' }).disabled).toBe(false));
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({ rating: 5, comment: 'Good discussion', answers: {} });
});
