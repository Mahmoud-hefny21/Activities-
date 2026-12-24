import { act, fireEvent } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Requests } from '../../client/components/admin/admin-approvals.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

afterEach(closeAdmin);
const type = async (node, value) => { await act(async () => { fireEvent.change(node, { target: { value } }); }); };

const open = async answers => {
  const page = await openAdmin('blocked-requests', { '/api/admin/workflows/message-greeting': { greeting: 'Dear Sara Ali,' },
    'POST /api/admin/workflows/messages': body => ({ id: 'm1', channel: body.channel, emailStatus: 'pending' }), ...answers }, <Requests />);
  await act(async () => { [...document.querySelectorAll('button')].find(button => text(button) === 'Send a message').click(); }); await settle();
  return { ...page, form: document.querySelector('#messageForm') };
};
const click = async (scope, label) => { await act(async () => { [...scope.querySelectorAll('button')].find(button => text(button) === label || button.getAttribute('aria-label') === label).click(); }); };

it('writes a message inside the email as it arrives, and sends exactly what was typed', async () => {
  const { form, writes } = await open({ '/api/admin/workflows/message-recipients': { recipients: [] } });
  const letter = form.querySelector('.ad-letter'), greeting = () => text(letter.querySelector('.ad-letter-greeting'));
  expect(greeting()).toBe('Dear Sir or Madam,');
  await act(async () => { fireEvent.submit(form); }); await settle();
  expect(writes()).toHaveLength(0);
  await type(form.querySelector('#messageTo'), 'sara@example.test');
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); }); await settle();
  expect(greeting()).toBe('Dear Sara Ali,');
  await type(form.elements.title, 'Meeting'); expect(text(letter)).not.toMatch(/Meeting/);
  await type(form.elements.message, 'Dear all, hello'); expect(letter.querySelector('.ad-letter-greeting')).toBeNull();
  await click(form, 'Website notification'); expect(letter.querySelector('img, .ad-letter-signature')).toBeNull();
  await click(form, 'Both'); expect(text(letter.querySelector('.ad-letter-button'))).toBe('Open MIU Activities');
  await act(async () => { fireEvent.submit(form); }); await settle();
  expect(writes().at(-1).body).toMatchObject({ email: ['sara@example.test'], title: 'Meeting', message: 'Dear all, hello', channel: 'both' });
  expect(document.querySelector('#messageForm')).toBeNull();
});

it('sends to pasted addresses and to a whole role, each person once', async () => {
  const recipients = [{ email: 'p1@example.test', roles: ['president'] }, { email: 'p2@example.test', roles: ['president', 'head'] }, { email: 'h@example.test', roles: ['head'] }];
  const { form, writes } = await open({ '/api/admin/workflows/message-recipients': { recipients } }), to = form.querySelector('#messageTo');
  await type(to, 'Sara <Sara@example.test>; p1@example.test, x@example.test');
  await act(async () => { fireEvent.keyDown(to, { key: 'Enter' }); });
  expect(to.value).toBe(''); expect(form.querySelectorAll('.ad-recipient')).toHaveLength(3);
  await click(form, 'President (2 people)');
  await click(form, 'Remove x@example.test');
  expect(text(form.querySelector('.ad-letter-greeting'))).toBe('Dear [name of each person],');
  expect([...document.querySelectorAll('button')].some(button => text(button) === 'Send to 3 people')).toBe(true);
  await type(form.elements.title, 'Hi'); await type(form.elements.message, 'Text');
  await act(async () => { fireEvent.submit(form); }); await settle();
  expect(writes().at(-1).body.email.sort()).toEqual(['p1@example.test', 'p2@example.test', 'sara@example.test']);
});
