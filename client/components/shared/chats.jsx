// The conversations of the site (server: services/platform/chats.js). Conversation loads, sends and ends one, for every
// side; Chats is the popup of the club, and approval team dashboards. "Help & support" is
// student/support-chat.jsx and its other side admin/admin-support.jsx.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, dateTime, timeAgo } from '../../lib/helpers.js';
import { Chat } from './chat-messages.jsx';
import { SiteDialog, confirmAction } from './site-dialog.jsx';

export const chatApi = (side, path = '') => `/api/chats/${side}${path}`;
// Saved only when the server says so.
async function write(method, url, body, failed) {
  const result = await api(
    url,
    { method, headers: { 'Content-Type': 'application/json', 'X-Miu-Silent': '1' }, body: JSON.stringify(body) },
    failed
  );
  if (result.saved !== true) throw Object.assign(new Error(failed), { status: 503 });
  return result;
}
// Loading did not work: the reason, and a button to ask again at once (it is also asked again by itself).
const Problem = ({ text, retry }) => (
  <>
    {text.replace(/ Try again\.$/, '')}
    <button type="button" className="primary-btn" onClick={retry}>
      Try again
    </button>
  </>
);
export const Back = ({ onClick }) => (
  <button type="button" className="chat-end is-back" aria-label="All messages" title="All messages" onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m14.5 6-6 6 6 6" />
    </svg>
  </button>
);
const problem = () => window.showSavedToast?.({ title: 'Not saved. Try again.', variant: 'error' });

const Face = ({ title, photo }) => (
  <span className="chat-avatar" aria-hidden="true">
    {photo ? <img src={photo} alt="" /> : title.trim().charAt(0).toUpperCase()}
  </span>
);

// whole: always the full history (the offices and the administrator). Otherwise a new chat starts empty and the old ones stay
// behind "Old chats". extra: more in the line above the messages. onData: what was loaded, for the page around it.
export function Conversation({ side, id, whole = true, empty = 'No messages yet', ask, extra, onData }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [fresh, setFresh] = useState(false),
    [old, setOld] = useState(false),
    [newFrom, setNewFrom] = useState(null);
  const run = useRef(0),
    version = useRef(''),
    soon = useRef(() => {}),
    now = useRef(() => {}),
    url = chatApi(side, `/${id}`);
  // Answers true when something was new.
  const load = useCallback(async () => {
    const current = ++run.current;
    try {
      const next = await api(`${url}?seen=${version.current}`, { cache: 'no-store' }, 'Could not load the chat. Try again.');
      if (current !== run.current) return false;
      setError('');
      if (next.same) return false;
      version.current = next.version;
      setData(next);
      onData?.(next);
      // Looking on: only the administrator's own list knows it was seen.
      if (!next.canWrite) {
        if (next.owns && next.fresh)
          write('PUT', `${url}/read`, { until: next.messages.at(-1).at }, '').catch(() => {
            version.current = '';
          });
        return true;
      }
      const unread = next.messages.filter(item => item.from !== next.me && !item.read);
      if (!unread.length) return true;
      setNewFrom(value => value || unread[0].id);
      if (!document.hidden)
        write('PUT', `${url}/read`, { until: unread.at(-1).at }, '')
          .then(() => {
            setData(
              value =>
                value && {
                  ...value,
                  messages: value.messages.map(item =>
                    unread.some(seen => seen.id === item.id) ? { ...item, read: new Date().toISOString() } : item
                  )
                }
            );
          })
          .catch(() => {
            version.current = '';
          }); // asked again at the next look
      return true;
    } catch (failure) {
      if (current === run.current) setError(failure.message);
      return false;
    }
  }, [url]);
  useEffect(() => {
    // Every three seconds while people write; slower and slower, up to twenty, while nothing happens.
    let timer,
      pause = 3000,
      live = true;
    const look = async () => {
      clearTimeout(timer);
      const news = !document.hidden && (await load());
      if (!live) return;
      pause = news ? 3000 : Math.min(pause * 1.5, 20000);
      clearTimeout(timer);
      timer = setTimeout(look, pause);
    };
    soon.current = () => {
      pause = 3000;
      clearTimeout(timer);
      timer = setTimeout(look, pause);
    };
    now.current = () => {
      pause = 3000;
      setError('');
      void look();
    };
    const back = () => {
      if (!document.hidden) {
        pause = 3000;
        void look();
      }
    };
    void look();
    document.addEventListener('visibilitychange', back);
    return () => {
      live = false;
      clearTimeout(timer);
      run.current++;
      document.removeEventListener('visibilitychange', back);
    };
  }, [load]);

  const all = data?.messages || [],
    current = all.filter(item => !item.ended),
    last = all.at(-1),
    ended = !current.length && last?.ended && !fresh;
  const shown = whole || old ? all : ended ? all.filter(item => item.ended === last.ended) : current;
  const send = async message => {
    const { message: saved } = await write('POST', url, message, 'Not sent');
    run.current++;
    setNewFrom(null);
    setOld(false); // an older answer of the server must not hide the new message
    setData(value => value && { ...value, messages: [...value.messages.filter(item => item.id !== saved.id), saved] });
    soon.current();
  };
  const react = async (message, reaction) => {
    try {
      await write('PUT', `${url}/react`, { message: message.id, reaction }, '');
      run.current++;
      setData(value => ({
        ...value,
        messages: value.messages.map(item =>
          item.id === message.id ? { ...item, reactions: { ...item.reactions, [value.me]: reaction } } : item
        )
      }));
    } catch {
      problem();
    }
  };
  const end = async () => {
    if (!(await confirmAction({ title: 'End this chat?', message: 'It stays saved, and a new chat can be started.', confirm: 'End chat' })))
      return;
    try {
      await write('PUT', `${url}/end`, { until: last.at }, '');
      setFresh(false);
      setOld(false);
      await load();
    } catch {
      problem();
    }
  };
  const canWrite = data?.canWrite,
    before = !whole && all.length > (ended ? shown.length : current.length);
  const status =
    !data || !canWrite
      ? ''
      : current.length
        ? current.at(-1).from === data.me
          ? 'Waiting for an answer'
          : data.me === 'office'
            ? ask
            : 'Answered'
        : '';
  // One line over every conversation: who it is with, where it stands and, for the administrator, who the person is.
  const facts = (data?.facts || []).filter(([, value]) => value);
  const note = (extra || data?.title) && (
    <>
      {extra}
      {data?.title && <Face {...data} />}
      <div className="chat-with">
        <strong>{status || data?.title}</strong>
        {facts.length > 0 && (
          <dl>
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      {before && (
        <button type="button" className="chat-end" onClick={() => setOld(value => !value)}>
          {old ? 'Hide old chats' : 'Old chats'}
        </button>
      )}
      {canWrite && current.length > 0 && (
        <button type="button" className="chat-end" onClick={() => void end()}>
          End chat
        </button>
      )}
    </>
  );
  return (
    <Chat
      thread={`${side}:${id}`}
      messages={shown}
      me={data?.me}
      newFrom={newFrom}
      note={note}
      onSend={send}
      onReact={canWrite ? react : undefined}
      fileUrl={item => `${url}/files/${item.id}`}
      empty={error ? <Problem text={error} retry={() => now.current()} /> : data ? empty : 'Loading…'}
      closed={
        data && !canWrite ? (
          <p className="chat-closed">You can read this chat only.</p>
        ) : (
          ended && (
            <div className="chat-closed">
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  setFresh(true);
                  setOld(false);
                }}
              >
                Start new chat
              </button>
            </div>
          )
        )
      }
    />
  );
}

// Conversations of this side ("student" or "club"), asked by layout.js. fresh: a message nobody has seen (red number). open: seen, still
// without an answer (yellow). Paints every [data-chat-badge="<side>"]; a card's <strong> shows 0 too.
export function useInbox(side) {
  const [inbox, setInbox] = useState(() => window.miuInbox?.[side] || { fresh: 0, open: 0 });
  useEffect(() => {
    const show = () => {
      const now = window.miuInbox?.[side];
      if (!now) return;
      const number = now.fresh || now.open;
      setInbox(now);
      document.querySelectorAll(`[data-chat-badge="${side}"]`).forEach(badge => {
        badge.textContent = number > 99 ? '99+' : String(number);
        badge.dataset.badgeState = now.fresh ? 'unread' : number ? 'pending' : '';
        if (!badge.matches('strong')) badge.hidden = !number;
      });
    };
    show();
    window.addEventListener('miu:inbox', show);
    return () => window.removeEventListener('miu:inbox', show);
  }, [side]);
  return inbox;
}

const ICONS = {
  read: <path d="M3 10v9a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 19v-9l-9-6.5L3 10Zm.5.5L12 15l8.5-4.5" />,
  delete: <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5" />
};
// "Mark as read" and "Delete" of the conversations "items" in a list. onChange: load the list again.
function Tidy({ side, items, onChange, words }) {
  const save = async (what, chosen, question) => {
    if (question && !(await confirmAction(question))) return;
    const results = await Promise.allSettled(
      chosen.map(item => write('PUT', chatApi(side, `/${item.id}/${what}`), { until: item.last.at }, ''))
    );
    if (results.some(result => result.status === 'rejected')) problem();
    await onChange();
    void window.loadInbox?.();
  };
  const unread = items.filter(item => item.fresh),
    many = items.length > 1;
  const button = (what, label, chosen, question) => (
    <button
      type="button"
      aria-label={many ? label : `${label}: ${items[0].title}`}
      title={label}
      onClick={() => void save(what, chosen, question)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICONS[what]}
      </svg>
      {words && label}
    </button>
  );
  return (
    <span className="chat-tidy">
      {unread.length > 0 && button('read', 'Mark as read', unread)}
      {button('delete', 'Delete', items, {
        title: many ? `Delete ${items.length} chats?` : 'Delete this chat?',
        message: 'Only from your list. A new message brings it back.',
        confirm: 'Delete',
        danger: true
      })}
    </span>
  );
}
// The conversations chosen in a list, as in Gmail: a press on the round picture chooses one.
export function usePicked(side, list, onChange) {
  const [ids, setIds] = useState([]),
    own = list.filter(item => item.owns && item.last),
    items = own.filter(item => ids.includes(item.id));
  return {
    pick: item =>
      own.includes(item) && {
        side,
        onChange,
        on: items.includes(item),
        toggle: () => setIds(ids => (ids.includes(item.id) ? ids.filter(id => id !== item.id) : [...ids, item.id]))
      },
    bar: items.length > 0 && (
      <div className="chat-picked" role="region" aria-label="Selected chats">
        <strong aria-live="polite">{items.length} selected</strong>
        {items.length < own.length && (
          <button type="button" className="chat-end" onClick={() => setIds(own.map(item => item.id))}>
            Select all
          </button>
        )}
        <Tidy words side={side} items={items} onChange={onChange} />
        <button type="button" className="chat-end" onClick={() => setIds([])}>
          Cancel
        </button>
      </div>
    )
  };
}
// "5 min ago", counting on by itself while the list stays open.
function Ago({ at }) {
  const [, again] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => again(count => count + 1), 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <time dateTime={at} title={dateTime(at)}>
      {timeAgo(at)}
    </time>
  );
}
// One conversation or person in a list. about: one more line under the name (the administrator sees everyone's).
// picked: what usePicked answers for it.
export const Row = ({ item, about, onOpen, picked }) => (
  <li className="chat-item">
    <button type="button" className="chat-row" onClick={() => onOpen(item)}>
      <Face {...item} />
      <span className="chat-who">
        <strong>{item.title}</strong>
        {about && <small className="chat-about">{about}</small>}
        <small>{item.last ? `${item.last.mine ? (item.canWrite ? 'You: ' : `${item.office}: `) : ''}${item.last.text}` : item.note}</small>
      </span>
      <span className="chat-when">
        {item.last && <Ago at={item.last.at} />}
        {item.waiting > 0 && (
          <b className="sidebar-unread-badge" data-badge-state={item.fresh ? 'unread' : 'pending'}>
            {item.waiting}
          </b>
        )}
      </span>
    </button>
    {picked && (
      <>
        <button
          type="button"
          className="chat-pick"
          aria-pressed={picked.on}
          aria-label={`Select: ${item.title}`}
          title="Select"
          onClick={picked.toggle}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 12.5 4 4 8-9" />
          </svg>
        </button>
        <Tidy side={picked.side} items={[item]} onChange={picked.onChange} />
      </>
    )}
  </li>
);

function List({ onOpen }) {
  const [data, setData] = useState(null),
    [starting, setStarting] = useState(false),
    [query, setQuery] = useState(''),
    [error, setError] = useState(''),
    again = useRef(() => {});
  useEffect(() => {
    let live = true;
    let contacts; // asked once: only the conversations change
    const load = () =>
      Promise.all([api(chatApi('club')), (contacts ||= api(chatApi('club', '/contacts')))])
        .then(([threads, people]) => {
          if (live) {
            setError('');
            setData({ threads, people });
          }
        })
        .catch(failure => {
          contacts = null;
          if (live) setError(failure.message);
        });
    again.current = () => {
      setError('');
      return load();
    };
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const list = (starting ? data?.people : data?.threads) || [],
    words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = list.filter(item => words.every(word => `${item.title} ${item.note} ${item.email}`.toLowerCase().includes(word)));
  const turn = value => {
    setStarting(value);
    setQuery('');
  };
  const picks = usePicked('club', starting ? [] : found, () => again.current());
  return (
    <div className="chat">
      {data && (
        <div className="chat-note">
          {starting && <Back onClick={() => turn(false)} />}
          {list.length > 9 ? (
            <input
              type="search"
              aria-label="Search a person or a club"
              placeholder="Search"
              value={query}
              onChange={event => setQuery(event.target.value)}
            />
          ) : (
            <span>
              {starting ? 'Choose who to write to' : data.people.length && !data.people.some(item => item.canWrite) ? 'View only' : ''}
            </span>
          )}
          {!starting && data.people.some(item => item.canWrite) && (
            <button type="button" className="chat-end is-start" onClick={() => turn(true)}>
              Start chat
            </button>
          )}
        </div>
      )}
      <ul className="chat-list">
        {found.map(item => (
          <Row
            key={item.id}
            item={starting ? { ...item, last: null, waiting: 0 } : item}
            picked={!starting && picks.pick(item)}
            onOpen={onOpen}
          />
        ))}
        {!found.length && (
          <li className="chat-empty">
            {error ? (
              <Problem text={error} retry={() => again.current()} />
            ) : !data ? (
              'Loading…'
            ) : query ? (
              'Nobody matches'
            ) : starting ? (
              'Nobody to write to'
            ) : (
              'No messages yet'
            )}
          </li>
        )}
      </ul>
      {picks.bar}
    </div>
  );
}

// Opened by any [data-open-chats] (the sidebar, a card) by a link with ?chat= (a notification).
export function Chats() {
  const [open, setOpen] = useState(false),
    [chosen, setChosen] = useState(null);
  useInbox('club');
  useEffect(() => {
    const show = event => {
      if (!event.target.closest?.('[data-open-chats]')) return;
      event.preventDefault();
      event.stopPropagation(); // the sidebar would take it for a panel
      document.querySelector('.dashboard-drawer-close')?.click();
      setOpen(true);
    };
    document.addEventListener('click', show, true);
    const url = new URL(location.href),
      id = url.searchParams.get('chat');
    if (id) {
      url.searchParams.delete('chat');
      history.replaceState(history.state, '', url);
      setChosen({ id });
      setOpen(true);
    }
    return () => document.removeEventListener('click', show, true);
  }, []);
  if (!open) return null;
  const leave = () => {
    setChosen(null);
    void window.loadInbox?.();
  };
  return createPortal(
    <SiteDialog
      key={chosen?.id || 'list'}
      eyebrow="OFFICIAL MESSAGES"
      title={chosen ? chosen.title || 'Messages' : 'Messages'}
      note={chosen?.note}
      onClose={() => {
        leave();
        setOpen(false);
      }}
    >
      <div className="site-dialog-form">
        <div className="site-dialog-body">
          {chosen ? (
            <Conversation
              side="club"
              id={chosen.id}
              ask="Needs your answer"
              onData={data => {
                if (!chosen.title) setChosen(data);
              }}
              extra={<Back onClick={leave} />}
            />
          ) : (
            <List onOpen={setChosen} />
          )}
        </div>
      </div>
    </SiteDialog>,
    document.body
  );
}
