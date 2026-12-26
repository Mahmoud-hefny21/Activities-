// The conversations of the site (server: services/platform/chats.js). Conversation loads, sends and ends one, for every
// side; Chats is the popup of the club, and approval team dashboards. "Help & support" is
// student/support-chat.jsx and its other side admin/admin-support.jsx.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, timeAgo } from '../../lib/helpers.js';
import { Chat } from './chat.jsx';
import { SiteDialog, confirmAction } from './site-dialog.jsx';

export const chatApi = (side, path = '') => `/api/chats/${side}${path}`;
// Saved only when the server says so.
async function write(method, url, body, failed) {
  const result = await api(url, { method, headers: { 'Content-Type': 'application/json', 'X-Miu-Silent': '1' }, body: JSON.stringify(body) }, failed);
  if (result.saved !== true) throw Object.assign(new Error(failed), { status: 503 });
  return result;
}
const problem = () => window.showSavedToast?.({ title: 'Not saved. Try again.', variant: 'error' });

// whole: always the full history (the offices and the administrator). Otherwise a new chat starts empty and the old ones stay
// behind "Old chats". extra: more in the line above the messages. onData: what was loaded, for the page around it.
export function Conversation({ side, id, whole = true, empty = 'No messages yet', ask, extra, onData }) {
  const [data, setData] = useState(null), [error, setError] = useState(''), [fresh, setFresh] = useState(false), [old, setOld] = useState(false), [newFrom, setNewFrom] = useState(null);
  const run = useRef(0), version = useRef(''), soon = useRef(() => {}), url = chatApi(side, `/${id}`);
  // Answers true when something was new.
  const load = useCallback(async () => {
    const current = ++run.current;
    try {
      const next = await api(`${url}?seen=${version.current}`, { cache: 'no-store' }, 'Could not load the chat. Try again.');
      if (current !== run.current || next.same) return false;
      version.current = next.version;
      setData(next); setError(''); onData?.(next);
      const unread = next.messages.filter(item => item.from !== next.me && !item.read);
      if (!unread.length || !next.canWrite) return true;
      setNewFrom(value => value || unread[0].id);
      if (!document.hidden) write('PUT', `${url}/read`, { until: unread.at(-1).at }, '').then(() => { setData(value => value && { ...value, messages: value.messages.map(item => unread.some(seen => seen.id === item.id) ? { ...item, read: new Date().toISOString() } : item) }); }).catch(() => { version.current = ''; }); // asked again at the next look
      return true;
    } catch (failure) { if (current === run.current) setError(failure.message); return false; }
  }, [url]);
  useEffect(() => {
    // Every three seconds while people write; slower and slower, up to twenty, while nothing happens.
    let timer, pause = 3000, live = true;
    const look = async () => {
      clearTimeout(timer);
      const news = !document.hidden && await load();
      if (!live) return;
      pause = news ? 3000 : Math.min(pause * 1.5, 20000); clearTimeout(timer); timer = setTimeout(look, pause);
    };
    soon.current = () => { pause = 3000; clearTimeout(timer); timer = setTimeout(look, pause); };
    const back = () => { if (!document.hidden) { pause = 3000; void look(); } };
    void look(); document.addEventListener('visibilitychange', back);
    return () => { live = false; clearTimeout(timer); run.current++; document.removeEventListener('visibilitychange', back); };
  }, [load]);

  const all = data?.messages || [], current = all.filter(item => !item.ended), last = all.at(-1), ended = !current.length && last?.ended && !fresh;
  const shown = whole || old ? all : ended ? all.filter(item => item.ended === last.ended) : current;
  const send = async message => {
    const { message: saved } = await write('POST', url, message, 'Not sent');
    run.current++; setNewFrom(null); setOld(false); // an older answer of the server must not hide the new message
    setData(value => value && { ...value, messages: [...value.messages.filter(item => item.id !== saved.id), saved] });
    soon.current();
  };
  const react = async (message, reaction) => {
    try {
      await write('PUT', `${url}/react`, { message: message.id, reaction }, '');
      run.current++; setData(value => ({ ...value, messages: value.messages.map(item => item.id === message.id ? { ...item, reactions: { ...item.reactions, [value.me]: reaction } } : item) }));
    } catch { problem(); }
  };
  const end = async () => {
    if (!await confirmAction({ title: 'End this chat?', message: 'It stays saved, and a new chat can be started.', confirm: 'End chat' })) return;
    try { await write('PUT', `${url}/end`, { until: last.at }, ''); setFresh(false); setOld(false); await load(); } catch { problem(); }
  };
  const canWrite = data?.canWrite, before = !whole && all.length > (ended ? shown.length : current.length);
  const status = !data || !canWrite ? '' : current.length ? current.at(-1).from === data.me ? 'Waiting for an answer' : data.me === 'office' ? ask : 'Answered' : '';
  const note = (extra || status || before || canWrite && current.length > 0) && <>{extra}<span>{status}</span>
    {before && <button type="button" className="chat-end" onClick={() => setOld(value => !value)}>{old ? 'Hide old chats' : 'Old chats'}</button>}
    {canWrite && current.length > 0 && <button type="button" className="chat-end" onClick={() => void end()}>End chat</button>}</>;
  return <Chat thread={`${side}:${id}`} messages={shown} me={data?.me} newFrom={newFrom} note={note} onSend={send} onReact={canWrite ? react : undefined}
    fileUrl={item => `${url}/files/${item.id}`} empty={error || (data ? empty : 'Loading…')}
    closed={data && !canWrite ? <p className="chat-closed">You can read this chat only.</p> : ended && <div className="chat-closed"><button type="button" className="primary-btn" onClick={() => { setFresh(true); setOld(false); }}>Start new chat</button></div>} />;
}

// Conversations of this side ("student" or "club"), asked by layout.js. fresh: a message nobody has seen (red number). open: seen, still
// without an answer (yellow). Paints every [data-chat-badge="<side>"]; a card's <strong> shows 0 too.
export function useInbox(side) {
  const [inbox, setInbox] = useState(() => window.miuInbox?.[side] || { fresh: 0, open: 0 });
  useEffect(() => {
    const show = () => {
      const now = window.miuInbox?.[side]; if (!now) return;
      const number = now.fresh || now.open; setInbox(now);
      document.querySelectorAll(`[data-chat-badge="${side}"]`).forEach(badge => {
        badge.textContent = number > 99 ? '99+' : String(number); badge.dataset.badgeState = now.fresh ? 'unread' : number ? 'pending' : '';
        if (!badge.matches('strong')) badge.hidden = !number;
      });
    };
    show(); window.addEventListener('miu:inbox', show);
    return () => window.removeEventListener('miu:inbox', show);
  }, [side]);
  return inbox;
}

const Row = ({ item, onOpen }) => <li><button type="button" className="chat-row" onClick={() => onOpen(item)}>
  <span className="chat-avatar" aria-hidden="true">{item.photo ? <img src={item.photo} alt="" /> : item.title.charAt(0)}</span>
  <span className="chat-who"><strong>{item.title}</strong><small>{item.last ? `${item.last.mine ? 'You: ' : ''}${item.last.text}` : item.note}</small></span>
  <span className="chat-when">{item.last && timeAgo(item.last.at)}{item.waiting > 0 && <b className="sidebar-unread-badge" data-badge-state={item.fresh ? 'unread' : 'pending'}>{item.waiting}</b>}</span></button></li>;

function List({ onOpen }) {
  const [list, setList] = useState(null), [query, setQuery] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let contacts; // asked once: only the conversations change
    const load = () => Promise.all([api(chatApi('club')), contacts ||= api(chatApi('club', '/contacts'))]).then(([threads, people]) => {
      if (live) { setError(''); setList([...threads, ...people.filter(item => !threads.some(thread => thread.id === item.id))]); }
    }).catch(failure => { contacts = null; if (live) setError(failure.message); });
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 20000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (list || []).filter(item => words.every(word => `${item.title} ${item.note} ${item.email}`.toLowerCase().includes(word)));
  return <div className="chat">
    {(list || []).length > 9 && <div className="chat-note"><input type="search" aria-label="Search a person or a club" placeholder="Search a person or a club" value={query} onChange={event => setQuery(event.target.value)} /></div>}
    <ul className="chat-list">{found.map(item => <Row key={item.id} item={item} onOpen={onOpen} />)}
      {!found.length && <li className="chat-empty">{error || (list ? 'Nobody to write to' : 'Loading…')}</li>}</ul>
  </div>;
}

// Opened by any [data-open-chats] (the sidebar, a card) by a link with ?chat= (a notification).
export function Chats() {
  const [open, setOpen] = useState(false), [chosen, setChosen] = useState(null);
  useInbox('club');
  useEffect(() => {
    const show = event => {
      if (!event.target.closest?.('[data-open-chats]')) return;
      event.preventDefault(); event.stopPropagation(); // the sidebar would take it for a panel
      document.querySelector('.dashboard-drawer-close')?.click(); setOpen(true);
    };
    document.addEventListener('click', show, true);
    const url = new URL(location.href), id = url.searchParams.get('chat');
    if (id) { url.searchParams.delete('chat'); history.replaceState(history.state, '', url); setChosen({ id }); setOpen(true); }
    return () => document.removeEventListener('click', show, true);
  }, []);
  if (!open) return null;
  const leave = () => { setChosen(null); void window.loadInbox?.(); };
  return createPortal(<SiteDialog key={chosen?.id || 'list'} eyebrow="OFFICIAL MESSAGES" title={chosen ? chosen.title || 'Messages' : 'Messages'} note={chosen?.note} onClose={() => { leave(); setOpen(false); }}>
    <div className="site-dialog-form"><div className="site-dialog-body">
      {chosen ? <Conversation side="club" id={chosen.id} ask="Please check this and answer." onData={data => { if (!chosen.title) setChosen(data); }}
        extra={<button type="button" className="chat-end" onClick={leave}><span aria-hidden="true">‹</span> All messages</button>} /> : <List onOpen={setChosen} />}
    </div></div>
  </SiteDialog>, document.body);
}
