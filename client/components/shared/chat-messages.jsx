// How a conversation looks: the messages, the reactions and the box to write in (styles: 28-chats.css).
// chats.jsx loads and saves it. onSend(message) resolves only when the message is in the database. Until then it waits in
// "outbox": yellow while it is on its way, red with "Try again" when it was not saved. The key makes sending it again safe.
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { clockTime, dateTime, shortDate } from '../../lib/helpers.js';
import { toWebp } from '../../lib/webp.js';

const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏']; // the server accepts only these (services/platform/chats.js)
const PHOTOS = 'image/png,image/jpeg,image/webp',
  PAPERS = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx',
  MAX_BYTES = 3 * 1024 * 1024;
const kept = new Map(); // what was not sent yet, by conversation: closing the popup does not lose it
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);
const sizeText = bytes => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
const isPhoto = file => file.type.startsWith('image/');
const readAs = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
function dayOf(value) {
  const day = shortDate(value),
    before = new Date();
  if (day === shortDate(before)) return 'Today';
  before.setDate(before.getDate() - 1);
  return day === shortDate(before) ? 'Yesterday' : day;
}
const Svg = ({ box = '0 0 24 24', children, ...rest }) => (
  <svg viewBox={box} aria-hidden="true" {...rest}>
    {children}
  </svg>
);
const SMILE = (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01" />
  </Svg>
);
const PAPER = (
  <Svg>
    <path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6" />
  </Svg>
);
const PICTURE = (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10.5" r="1.8" />
    <path d="m21 16-5-5-8 8" />
  </Svg>
);
const CAMERA = (
  <Svg>
    <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
    <circle cx="12" cy="13" r="3.4" />
  </Svg>
);
// One tick: saved. Two: the other side opened it.
const Ticks = ({ read }) => (
  <svg
    className={read ? 'chat-ticks is-read' : 'chat-ticks'}
    viewBox="0 0 18 12"
    role="img"
    aria-label={read ? `Read ${dateTime(read)}` : 'Sent'}
  >
    <title>{read ? `Read ${dateTime(read)}` : 'Sent'}</title>
    <path d={read ? 'M1 6.5l3.2 3.2L11 2.6M8.4 9.7l7.2-7.1' : 'M4 6.5l3.2 3.2L14 2.6'} />
  </svg>
);
const Attached = ({ file, url }) =>
  isPhoto(file) ? (
    <a className="chat-photo" href={url} target="_blank" rel="noopener">
      <img src={url} alt={file.name} />
    </a>
  ) : (
    <a className="chat-file" href={url} download={file.name}>
      {PAPER}
      <span>
        <strong>{file.name}</strong>
        <small>{sizeText(file.size)}</small>
      </span>
    </a>
  );

// note: a line above the messages. closed: shown in place of the box to write in. newFrom: the first message not seen before.
export function Chat({ thread, messages, me, empty, note, closed, newFrom, fileUrl, onSend, onReact }) {
  const list = useRef(null),
    box = useRef(null),
    pick = useRef(null);
  const [text, setText] = useState(''),
    [open, setOpen] = useState(''),
    [file, setFile] = useState(null),
    [problem, setProblem] = useState('');
  const [outbox, setOutbox] = useState(() =>
    (kept.get(thread) || []).map(item => (item.state === 'sending' ? { ...item, state: 'failed', error: 'Not sent' } : item))
  );
  const change = update => {
    kept.set(thread, update(kept.get(thread) || []));
    setOutbox(kept.get(thread));
  };
  const toggle = name => setOpen(value => (value === name ? '' : name));
  useLayoutEffect(() => {
    list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length, outbox.length, Boolean(closed)]);
  // The keyboard of a phone covers the page without resizing it: the popup follows what is left of the screen.
  useLayoutEffect(() => {
    const view = window.visualViewport,
      dialog = list.current.closest('dialog');
    if (!view || !dialog) return undefined;
    const fit = () => {
      dialog.style.setProperty('--chat-top', `${Math.round(view.offsetTop)}px`);
      dialog.style.setProperty('--chat-room', `${Math.round(view.height)}px`);
      list.current.scrollTop = list.current.scrollHeight;
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);
  // The box keeps its size: older lines go up, and the line being written stays in view.
  useLayoutEffect(() => {
    const field = box.current;
    if (field && field.selectionEnd === text.length) field.scrollTop = field.scrollHeight;
  }, [text]);
  // Something is unsaved only while it stands in the box: closing after a message was sent asks nothing.
  useLayoutEffect(() => {
    const form = box.current?.form;
    if (form) form.dataset.miuDirty = String(Boolean(text.trim() || file));
  }, [text, file]);
  useLayoutEffect(() => {
    list.current.querySelector('.chat-reactions')?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  async function deliver(item) {
    change(items => [...items.filter(other => other.key !== item.key), { ...item, state: 'sending' }]);
    try {
      await onSend({ text: item.text, key: item.key, ...(item.file && { file: { name: item.file.name, data: item.file.data } }) });
      drop(item);
    } catch (failure) {
      const error = [400, 403, 409, 413, 429].includes(failure.status) && failure.message ? failure.message : 'Not sent';
      change(items =>
        items.map(other => (other.key === item.key ? { ...other, state: 'failed', error, refused: failure.status === 400 } : other))
      );
    }
  }
  // What the server refused goes back into the box, to be written differently.
  const drop = item => change(items => items.filter(other => other.key !== item.key));
  function edit(item) {
    drop(item);
    setText(item.text);
    setFile(item.file || null);
    box.current?.focus();
  }
  function send(event) {
    event.preventDefault();
    if (!text.trim() && !file) return;
    void deliver({ key: newKey(), text: text.trim(), file });
    setText('');
    setFile(null);
    setOpen('');
  }
  // Enter sends where there is a real keyboard; on a phone it starts a new line.
  const enter = event => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia?.('(pointer: fine)').matches) return;
    event.preventDefault();
    event.currentTarget.form.requestSubmit();
  };
  function insert(symbol) {
    const { selectionStart: from, selectionEnd: to } = box.current;
    if (text.length + symbol.length > 1000) return;
    setText(text.slice(0, from) + symbol + text.slice(to));
    setOpen('');
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(from + symbol.length, from + symbol.length);
    });
  }
  function choose(accept, camera) {
    setOpen('');
    pick.current.accept = accept;
    pick.current.toggleAttribute('capture', Boolean(camera));
    pick.current.click();
  }
  async function chosen(event) {
    const [original] = event.target.files;
    event.target.value = '';
    if (!original) return;
    setProblem('');
    try {
      const small = await toWebp(original, 0.82, 1600);
      if (small.size > MAX_BYTES) return setProblem('Choose a file up to 3 MB.');
      setFile({ name: small.name, type: small.type, size: small.size, data: await readAs(small) });
    } catch {
      setProblem('This file could not be opened.');
    }
  }
  const choices = (onPick, mine) => (
    <div className="chat-reactions" role="group" aria-label="Reactions">
      {REACTIONS.map(symbol => (
        <button key={symbol} type="button" aria-pressed={mine === undefined ? undefined : mine === symbol} onClick={() => onPick(symbol)}>
          {symbol}
        </button>
      ))}
    </div>
  );
  return (
    <div className="chat">
      {note && <div className="chat-note">{note}</div>}
      <ol className="chat-messages" ref={list} aria-live="polite">
        {messages.map((item, index) => {
          const before = messages[index - 1],
            own = item.from === me,
            given = [item.reactions?.person, item.reactions?.office].filter(Boolean);
          return (
            <Fragment key={item.id}>
              {before?.ended && before.ended !== item.ended && <li className="chat-day">New chat</li>}
              {(!before || dayOf(before.at) !== dayOf(item.at)) && <li className="chat-day">{dayOf(item.at)}</li>}
              {item.id === newFrom && <li className="chat-new">New message</li>}
              <li className={own ? 'chat-message is-mine' : 'chat-message'}>
                <div className="chat-line">
                  <div className={given.length ? 'chat-bubble has-reaction' : 'chat-bubble'}>
                    {item.file && <Attached file={item.file} url={fileUrl(item)} />}
                    {item.text && <p>{item.text}</p>}
                    <small>
                      {clockTime(item.at)}
                      {own && <Ticks read={item.read} />}
                    </small>
                    {given.length > 0 && (
                      <span className="chat-given">
                        {[...new Set(given)].join('')}
                        {given.length > 1 && given[0] === given[1] && ' 2'}
                      </span>
                    )}
                  </div>
                  {onReact && (
                    <button
                      type="button"
                      className="chat-react"
                      aria-label="React"
                      aria-expanded={open === item.id}
                      onClick={() => toggle(item.id)}
                    >
                      {SMILE}
                    </button>
                  )}
                </div>
                {open === item.id &&
                  choices(symbol => {
                    setOpen('');
                    void onReact(item, item.reactions[me] === symbol ? '' : symbol);
                  }, item.reactions[me])}
              </li>
              {item.ended && messages[index + 1]?.ended !== item.ended && (
                <li className="chat-day">Chat ended · {clockTime(item.ended)}</li>
              )}
            </Fragment>
          );
        })}
        {outbox.map(item => (
          <li key={item.key} className="chat-message is-mine">
            <div className="chat-bubble">
              {item.file && <Attached file={item.file} url={item.file.data} />}
              {item.text && <p>{item.text}</p>}
            </div>
            <small className={`chat-state is-${item.state}`}>
              <Svg box="0 0 18 18">
                <circle cx="9" cy="9" r="8" />
                <path d={item.state === 'failed' ? 'M6.4 6.4l5.2 5.2M11.6 6.4l-5.2 5.2' : 'M9 5.6V9l2.2 1.4'} />
              </Svg>
              {item.state === 'failed' ? (
                <>
                  {item.error}{' '}
                  <button type="button" onClick={() => (item.refused ? edit(item) : void deliver(item))}>
                    {item.refused ? 'Edit' : 'Try again'}
                  </button>{' '}
                  <button type="button" onClick={() => drop(item)}>
                    Remove
                  </button>
                </>
              ) : (
                'Sending…'
              )}
            </small>
          </li>
        ))}
        {!messages.length && !outbox.length && <li className="chat-empty">{empty}</li>}
      </ol>
      {closed || (
        <form className="chat-form" onSubmit={send} data-no-unsaved="">
          {open === 'emoji' && choices(insert)}
          {open === 'attach' && (
            <div className="chat-attach">
              <button type="button" onClick={() => choose(PAPERS)}>
                {PAPER}Document
              </button>
              <button type="button" onClick={() => choose(PHOTOS)}>
                {PICTURE}Photo
              </button>
              <button type="button" className="chat-camera" onClick={() => choose('image/*', true)}>
                {CAMERA}Camera
              </button>
            </div>
          )}
          {file && (
            <div className="chat-chosen">
              {isPhoto(file) ? <img src={file.data} alt="" /> : PAPER}
              <span>
                <strong>{file.name}</strong>
                <small>{sizeText(file.size)}</small>
              </span>
              <button type="button" aria-label="Remove the file" onClick={() => setFile(null)}>
                ×
              </button>
            </div>
          )}
          {problem && (
            <p className="chat-problem" role="alert">
              {problem}
            </p>
          )}
          <input ref={pick} type="file" hidden onChange={chosen} />
          <button
            type="button"
            className="chat-tool"
            aria-label="Attach a file"
            aria-expanded={open === 'attach'}
            onClick={() => toggle('attach')}
          >
            <Svg>
              <path d="M12 5v14M5 12h14" />
            </Svg>
          </button>
          <div className="chat-write" onClick={event => event.target === event.currentTarget && box.current.focus()}>
            <textarea
              ref={box}
              aria-label="Write a message"
              placeholder="Write a message"
              value={text}
              maxLength="1000"
              rows="1"
              onKeyDown={enter}
              onChange={event => setText(event.target.value)}
            />
            <button type="button" className="chat-tool" aria-label="Emoji" aria-expanded={open === 'emoji'} onClick={() => toggle('emoji')}>
              {SMILE}
            </button>
          </div>
          <button type="submit" className="primary-btn" aria-label="Send" disabled={!text.trim() && !file}>
            <Svg>
              <path d="M4 12 3 4l18 8-18 8 1-8Zm0 0h8" />
            </Svg>
          </button>
        </form>
      )}
    </div>
  );
}
