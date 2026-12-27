import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Chats, Conversation, Row } from '../../client/components/shared/chats.jsx';

const message = (id, from, text, more = {}) => ({
  id,
  from,
  text,
  at: new Date(2026, 11, 26, 10, Number(id)).toISOString(),
  read: null,
  ended: null,
  file: null,
  reactions: { person: '', office: '' },
  ...more
});
let chat, calls, answer;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ||= function showModal() {
    this.open = true;
  };
  Element.prototype.scrollIntoView ||= () => {};
  calls = [];
  answer = null;
  chat = { id: 'one', me: 'person', title: 'Admin', canWrite: true, waiting: 0, messages: [] };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options = {}) => {
      const body = options.body && JSON.parse(options.body);
      calls.push([options.method || 'GET', String(url), body]);
      if (options.method === 'POST') {
        if (answer) return answer();
        chat.messages.push(message(String(chat.messages.length + 1), 'person', body.text));
        return new Response(JSON.stringify({ saved: true, message: chat.messages.at(-1) }), { status: 201 });
      }
      return new Response(JSON.stringify(options.method ? { saved: true } : chat), { status: 200 });
    })
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const show = (id, props) => {
  chat.id = id;
  return render(<Conversation side="student" id={id} whole={false} empty="How can we help?" {...props} />);
};
const write = text => {
  fireEvent.change(screen.getByLabelText('Write a message'), { target: { value: text } });
  fireEvent.submit(document.querySelector('.chat-form'));
};

test('a message is sent only when the server says so; Try again uses the same key', async () => {
  show('send');
  await screen.findByText('How can we help?');
  answer = () => new Response('{}', { status: 200 });
  write('Hello');
  await screen.findByText('Try again');
  expect(document.querySelector('.chat-form').dataset.miuDirty).toBe('false');
  expect(document.querySelector('.chat-ticks')).toBeNull();
  answer = null;
  fireEvent.click(screen.getByText('Try again'));
  await waitFor(() => expect(document.querySelector('.chat-ticks')).not.toBeNull());
  const sent = calls.filter(([method]) => method === 'POST').map(([, , body]) => body.key);
  expect(sent).toHaveLength(2);
  expect(sent[0]).toBe(sent[1]);
  expect(document.querySelectorAll('.chat-bubble')).toHaveLength(1);
});

test('a refused message says why, and is edited or removed', async () => {
  show('refused');
  await screen.findByText('How can we help?');
  answer = () => new Response(JSON.stringify({ message: 'Not sent. Please use respectful language.' }), { status: 400 });
  write('bad');
  await screen.findByText(/respectful language/);
  fireEvent.click(screen.getByText('Edit'));
  expect(screen.getByLabelText('Write a message').value).toBe('bad');
  expect(document.querySelector('.chat-state')).toBeNull();
  write('bad');
  fireEvent.click(await screen.findByText('Remove'));
  expect(screen.queryByText('bad')).toBeNull();
});

test('a new answer stands under "New message", is marked as read, and two ticks show what the other side read', async () => {
  chat.messages = [message('1', 'person', 'Question', { read: '2026-12-26T08:30:00Z' }), message('2', 'office', 'Answer')];
  show('read');
  await screen.findByText('New message');
  expect(document.querySelector('.chat-ticks.is-read')).not.toBeNull();
  await waitFor(() =>
    expect(calls.some(([method, url, body]) => method === 'PUT' && url.endsWith('/read') && body.until === chat.messages[1].at)).toBe(true)
  );
});

test('an ended chat is only read; the old one is hidden in the new one, and an office sees both', async () => {
  chat.messages = [message('1', 'person', 'Old question', { ended: '2026-12-26T09:00:00Z' })];
  const view = show('ended');
  fireEvent.click(await screen.findByText('Start new chat'));
  expect(screen.queryByText('Old question')).toBeNull();
  fireEvent.click(screen.getByText('Old chats'));
  expect(screen.getByText('Old question')).toBeTruthy();
  view.unmount();
  chat.me = 'office';
  chat.messages.push(message('2', 'person', 'New question', { read: '2026-12-26T09:10:00Z' }));
  show('office', { side: 'admin', whole: true });
  await screen.findByText('Old question');
  expect(screen.getByText('New question')).toBeTruthy();
  expect(screen.getByText('New chat')).toBeTruthy();
});

test('looking on: no box to write in, nothing is marked as read', async () => {
  chat.me = 'office';
  chat.canWrite = false;
  chat.messages = [message('1', 'person', 'For the advisor')];
  show('look', { side: 'admin', whole: true });
  await screen.findByText('You can read this chat only.');
  expect(document.querySelector('.chat-form, .chat-react, .chat-end')).toBeNull();
  expect(calls.every(([method]) => method === 'GET')).toBe(true);
});

test('a chat that did not load says so, and Try again loads it', async () => {
  const works = fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 503 }))
  );
  show('down');
  await screen.findByText(/Could not load the chat/);
  vi.stubGlobal('fetch', works);
  fireEvent.click(screen.getByText('Try again'));
  await screen.findByText('How can we help?');
  expect(screen.queryByText(/Could not load/)).toBeNull();
});

test('Start chat: the list shows the conversations, and the button everyone who can be written to', async () => {
  const person = (id, title, more) => ({
    id,
    title,
    note: `Club ${id}`,
    email: `${id}@x`,
    photo: '',
    canWrite: true,
    waiting: 0,
    fresh: false,
    last: null,
    ...more
  });
  const people = [person('a', 'Mona'), person('b', 'Omar')];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async url =>
        new Response(
          JSON.stringify(
            /contacts/.test(url)
              ? people
              : /club$/.test(url)
                ? [person('a', 'Mona', { last: { mine: false, text: 'Hi', at: new Date() } })]
                : { ...chat, title: 'Omar' }
          ),
          { status: 200 }
        )
    )
  );
  render(
    <>
      <button type="button" data-open-chats="">
        Open
      </button>
      <Chats />
    </>
  );
  fireEvent.click(screen.getByText('Open'));
  fireEvent.click(await screen.findByText('Start chat'));
  expect(screen.getByText('Omar')).toBeTruthy();
  expect(screen.getByText('Mona')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('All messages'));
  expect(screen.queryByText('Omar')).toBeNull();
  fireEvent.click(screen.getByText('Start chat'));
  fireEvent.click(screen.getByText('Omar'));
  expect(await screen.findByLabelText('Write a message')).toBeTruthy();
});

test('looking at a list where nobody can be written to: "View only", and no Start chat', async () => {
  const person = {
    id: 'a',
    title: 'Public Relations',
    note: '',
    email: '',
    photo: '',
    canWrite: false,
    waiting: 0,
    fresh: false,
    last: null
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => new Response(JSON.stringify(/contacts/.test(url) ? [person] : []), { status: 200 }))
  );
  render(
    <>
      <button type="button" data-open-chats="">
        Open
      </button>
      <Chats />
    </>
  );
  fireEvent.click(screen.getByText('Open'));
  expect(await screen.findByText('View only')).toBeTruthy();
  expect(screen.queryByText('Start chat')).toBeNull();
});

test('"min ago" in the list counts on by itself', () => {
  vi.useFakeTimers({ now: new Date('2026-12-27T10:00:00Z') });
  try {
    render(
      <ul>
        <Row
          item={{ id: 'a', title: 'Mona', waiting: 0, last: { mine: false, text: 'Hi', at: '2026-12-27T09:59:00Z' } }}
          onOpen={() => {}}
        />
      </ul>
    );
    expect(document.querySelector('.chat-when').textContent).toBe('1 min ago');
    act(() => {
      vi.advanceTimersByTime(120000);
    });
    expect(document.querySelector('.chat-when').textContent).toBe('3 min ago');
  } finally {
    vi.useRealTimers();
  }
});

test('a conversation in the list is marked as read, and deleted after a question; a failure says "Not saved"', async () => {
  const at = '2026-12-26T08:00:00.000Z',
    sent = [];
  let threads = [
      {
        id: 'a',
        title: 'Mona',
        note: 'Club',
        email: 'a@x',
        photo: '',
        canWrite: true,
        owns: true,
        waiting: 1,
        fresh: true,
        last: { mine: false, text: 'Hi', at }
      }
    ],
    works = false;
  const toast = (window.showSavedToast = vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (options?.method === 'PUT') {
        if (!works) return new Response('{}', { status: 503 });
        sent.push([url, JSON.parse(options.body)]);
        threads = url.endsWith('delete') ? [] : [{ ...threads[0], fresh: false }];
        return new Response('{"saved":true}', { status: 200 });
      }
      return new Response(JSON.stringify(/contacts/.test(url) ? [] : threads), { status: 200 });
    })
  );
  render(
    <>
      <button type="button" data-open-chats="">
        Open
      </button>
      <Chats />
    </>
  );
  fireEvent.click(screen.getByText('Open'));
  fireEvent.click(await screen.findByLabelText('Mark as read: Mona'));
  await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' })));
  works = true;
  fireEvent.click(screen.getByLabelText('Mark as read: Mona'));
  await waitFor(() => expect(screen.queryByLabelText('Mark as read: Mona')).toBeNull());
  fireEvent.click(screen.getByLabelText('Delete: Mona'));
  fireEvent.click(await screen.findByText('Delete', { selector: '.primary-btn' }));
  await screen.findByText('No messages yet');
  expect(sent).toEqual([
    ['/api/chats/club/a/read', { until: at }],
    ['/api/chats/club/a/delete', { until: at }]
  ]);
});

test('several conversations are chosen and deleted together; when one is not saved it says so and stays', async () => {
  const at = '2026-12-26T08:00:00.000Z',
    row = (id, fresh) => ({
      id,
      title: `Person ${id}`,
      note: '',
      email: '',
      photo: '',
      canWrite: true,
      owns: true,
      waiting: 0,
      fresh,
      last: { mine: false, text: 'Hi', at }
    });
  let threads = [row('a', true), row('b', false), row('c', false)];
  const toast = (window.showSavedToast = vi.fn());
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      if (options?.method === 'PUT') {
        const id = url.split('/').at(-2);
        if (id === 'c') return new Response('{}', { status: 503 });
        threads = threads.filter(item => item.id !== id);
        return new Response('{"saved":true}', { status: 200 });
      }
      return new Response(JSON.stringify(/contacts/.test(url) ? [] : threads), { status: 200 });
    })
  );
  render(
    <>
      <button type="button" data-open-chats="">
        Open
      </button>
      <Chats />
    </>
  );
  fireEvent.click(screen.getByText('Open'));
  fireEvent.click(await screen.findByLabelText('Select: Person a'));
  expect(screen.getByText('1 selected')).toBeTruthy();
  fireEvent.click(screen.getByText('Select all'));
  expect(screen.getByText('3 selected')).toBeTruthy();
  expect(screen.queryByText('Select all')).toBeNull();
  fireEvent.click(document.querySelector('.chat-picked [title="Delete"]'));
  await screen.findByText('Delete 3 chats?');
  fireEvent.click(screen.getByText('Delete', { selector: '.primary-btn' }));
  await waitFor(() => expect(screen.queryByText('Person a')).toBeNull());
  expect(screen.getByText('Person c')).toBeTruthy();
  expect(screen.getByText('1 selected')).toBeTruthy();
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'error' }));
});
