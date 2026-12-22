import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import '../../client/entries/homepage-copy.jsx';
import { loadApplicationSlots } from '../../client/components/applications/application-slots.jsx';

afterEach(() => vi.unstubAllGlobals());

test('application time choices keep full, current and unavailable slots consistent', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const select = container.querySelector('#applicationSlot');
  const group = container.querySelector('#applicationSlotGroup');
  const hint = container.querySelector('#applicationSlotHint');
  const slots = [{ id: 'full', label: '9 AM', location: 'Room A', seatsLeft: 0 }];
  const response = () => ({ ok: true, json: async () => ({ slots }) });
  const fetch = vi.fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response())
    .mockResolvedValueOnce(response());
  const state = { selectedClub: { id: 9 } };
  vi.stubGlobal('state', state);
  vi.stubGlobal('fetch', fetch);

  await act(() => loadApplicationSlots(9));
  expect(group.hidden).toBe(true);
  expect(select.required).toBe(false);
  expect(select.options).toHaveLength(1);
  await act(() => loadApplicationSlots(9));
  expect(group.hidden).toBe(false);
  expect(select.required).toBe(true);
  expect(select.options[1].text).toBe('9 AM \u00b7 Room A \u2014 full');
  expect(select.options[1].disabled).toBe(true);
  expect(hint.textContent).toBe('All interview times are full right now. Check back later or contact the club.');

  await act(() => loadApplicationSlots(9, 'removed', '10 AM'));
  expect(select.value).toBe('removed');
  expect(select.options[1].text).toBe('10 AM (your current time)');
  expect(hint.textContent).toBe('Times set by the club president. Full times cannot be chosen.');
  await act(() => loadApplicationSlots(9, 'full', '9 AM'));
  expect(select.value).toBe('full');
  expect(select.options[1].disabled).toBe(false);
  expect(select.options[1].text).toContain('your current time');
  expect(fetch.mock.calls).toEqual(Array.from({ length: 4 }, () => ['/api/clubs/9/interview-slots', { cache: 'no-store' }]));
});
