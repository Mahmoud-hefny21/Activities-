import { act, fireEvent } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Requests } from '../../client/components/admin/admin-approvals.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

afterEach(closeAdmin);
const type = async (node, value) => { await act(async () => { fireEvent.change(node, { target: { value } }); }); };

it('writes a message inside the email as it arrives, and sends exactly what was typed', async () => {
  const { container, writes } = await openAdmin('requests', { '/api/admin/workflows/message-recipients': { recipients: [] },
    '/api/admin/workflows/message-greeting': { greeting: 'Dear Sara Ali,' }, 'POST /api/admin/workflows/messages': body => ({ id: 'm1', channel: body.channel, emailStatus: 'pending' }) }, <Requests />);
  await act(async () => { [...container.ownerDocument.querySelectorAll('button')].find(button => text(button) === 'Send a message').click(); }); await settle();
  const form = document.querySelector('#messageForm'), letter = form.querySelector('.ad-letter'), greeting = () => text(letter.querySelector('.ad-letter-greeting'));
  expect(greeting()).toBe('Dear Sir or Madam,');
  expect(text(letter.querySelector('.ad-letter-signature'))).toMatch(/MIU Activities Team/);
  await type(form.elements.email, 'sara@example.test');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); }); await settle();
  expect(greeting()).toBe('Dear Sara Ali,');
  await type(form.elements.title, 'Meeting'); expect(text(letter.querySelector('strong'))).toBe('Meeting');
  await type(form.elements.message, 'Dear all, hello'); expect(letter.querySelector('.ad-letter-greeting')).toBeNull();
  const choose = async label => { await act(async () => { [...form.querySelectorAll('.ad-segmented button')].find(button => text(button) === label).click(); }); };
  await choose('Website notification'); expect(letter.querySelector('img, .ad-letter-signature')).toBeNull();
  await choose('Both'); expect(text(letter.querySelector('.ad-letter-button'))).toBe('Open MIU Activities');
  await act(async () => { fireEvent.submit(form); }); await settle();
  expect(writes().at(-1).body).toMatchObject({ email: 'sara@example.test', title: 'Meeting', message: 'Dear all, hello', channel: 'both' });
  expect(document.querySelector('#messageForm')).toBeNull();
});
