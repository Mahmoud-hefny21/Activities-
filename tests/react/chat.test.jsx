import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Conversation } from '../../client/components/shared/chats.jsx';

const message = (id, from, text, more = {}) => ({ id, from, text, at: new Date(2026, 11, 26, 10, Number(id)).toISOString(), read: null, ended: null, file: null, reactions: { person: '', office: '' }, ...more });
let chat, calls, answer;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ||= function showModal() { this.open = true; };
  Element.prototype.scrollIntoView ||= () => {};
  calls = []; answer = null;
  chat = { id: 'one', me: 'person', title: 'Admin', canWrite: true, waiting: 0, messages: [] };
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    const body = options.body && JSON.parse(options.body); calls.push([options.method || 'GET', String(url), body]);
    if (options.method === 'POST') {
      if (answer) return answer();
      chat.messages.push(message(String(chat.messages.length + 1), 'person', body.text));
      return new Response(JSON.stringify({ saved: true, message: chat.messages.at(-1) }), { status: 201 });
    }
    return new Response(JSON.stringify(options.method ? { saved: true } : chat), { status: 200 });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const show = (id, props) => { chat.id = id; return render(<Conversation side="student" id={id} whole={false} empty="How can we help?" {...props} />); };
const write = text => { fireEvent.change(screen.getByLabelText('Write a message'), { target: { value: text } }); fireEvent.submit(document.querySelector('.chat-form')); };

test('a message is sent only when the server says so; Try again uses the same key', async () => {
  show('send'); await screen.findByText('How can we help?');
  answer = () => new Response('{}', { status: 200 });
  write('Hello'); await screen.findByText('Try again');
  expect(document.querySelector('.chat-ticks')).toBeNull();
  answer = null; fireEvent.click(screen.getByText('Try again'));
  await waitFor(() => expect(document.querySelector('.chat-ticks')).not.toBeNull());
  const sent = calls.filter(([method]) => method === 'POST').map(([, , body]) => body.key);
  expect(sent).toHaveLength(2); expect(sent[0]).toBe(sent[1]); expect(document.querySelectorAll('.chat-bubble')).toHaveLength(1);
});

test('a refused message says why, and is edited or removed', async () => {
  show('refused'); await screen.findByText('How can we help?');
  answer = () => new Response(JSON.stringify({ message: 'Not sent. Please use respectful language.' }), { status: 400 });
  write('bad'); await screen.findByText(/respectful language/); fireEvent.click(screen.getByText('Edit'));
  expect(screen.getByLabelText('Write a message').value).toBe('bad'); expect(document.querySelector('.chat-state')).toBeNull();
  write('bad'); fireEvent.click(await screen.findByText('Remove')); expect(screen.queryByText('bad')).toBeNull();
});

test('a new answer stands under "New message", is marked as read, and two ticks show what the other side read', async () => {
  chat.messages = [message('1', 'person', 'Question', { read: '2026-12-26T08:30:00Z' }), message('2', 'office', 'Answer')];
  show('read'); await screen.findByText('New message');
  expect(document.querySelector('.chat-ticks.is-read')).not.toBeNull();
  await waitFor(() => expect(calls.some(([method, url, body]) => method === 'PUT' && url.endsWith('/read') && body.until === chat.messages[1].at)).toBe(true));
});

test('an ended chat is only read; the old one is hidden in the new one, and an office sees both', async () => {
  chat.messages = [message('1', 'person', 'Old question', { ended: '2026-12-26T09:00:00Z' })];
  const view = show('ended'); fireEvent.click(await screen.findByText('Start new chat'));
  expect(screen.queryByText('Old question')).toBeNull(); fireEvent.click(screen.getByText('Old chats')); expect(screen.getByText('Old question')).toBeTruthy();
  view.unmount(); chat.me = 'office'; chat.messages.push(message('2', 'person', 'New question', { read: '2026-12-26T09:10:00Z' }));
  show('office', { side: 'admin', whole: true }); await screen.findByText('Old question'); expect(screen.getByText('New question')).toBeTruthy(); expect(screen.getByText('New chat')).toBeTruthy();
});

test('looking on: no box to write in, nothing is marked as read', async () => {
  chat.me = 'office'; chat.canWrite = false; chat.messages = [message('1', 'person', 'For the advisor')];
  show('look', { side: 'admin', whole: true }); await screen.findByText('You can read this chat only.');
  expect(document.querySelector('.chat-form, .chat-react, .chat-end')).toBeNull(); expect(calls.every(([method]) => method === 'GET')).toBe(true);
});
