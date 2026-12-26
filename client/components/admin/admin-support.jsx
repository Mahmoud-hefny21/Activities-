// Help & support: what students wrote, who they are and the answer. Under "Clubs", the clubs'
// conversations: with the administrator to answer, with the other offices to read only.
import { useEffect, useState } from 'react';
import { safeUrl, smallImage, timeAgo } from '../../lib/admin-api.mjs';
import { chatApi, Conversation } from '../shared/chats.jsx';
import { Avatar, Button, DataList, Dialog, Empty, Icon, Loaded, RowTitle, Status, useAddress, useData } from './admin-ui.jsx';

function Talk({ id, onClose, onChange }) {
  const [about, setAbout] = useState(null), size = about?.messages.length;
  useEffect(() => { if (size !== undefined) onChange(); }, [size, about?.waiting]);
  return <Dialog side className="is-chat" title={about?.title || 'Chat'} note={about?.note} onClose={onClose}>
    {about && <div className="ad-chat-who"><Avatar photo name={about.title} src={smallImage(safeUrl(about.photo), 120)} />
      <dl>{about.facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>}
    <Conversation side="admin" id={id} ask="Please check this and answer." onData={setAbout} />
  </Dialog>;
}

function NewChat({ onClose, onPick }) {
  const [query, setQuery] = useState(''), word = query.trim(), found = useData(word.length > 1 ? chatApi('admin', `/contacts?q=${encodeURIComponent(word)}`) : '');
  const list = word.length > 1 && found.data;
  return <Dialog title="New chat" onClose={onClose}>
    <div className="ad-search"><Icon name="search" /><input type="search" autoFocus aria-label="Find a student" placeholder="Name, email or MIU ID" value={query} onChange={event => setQuery(event.target.value)} /></div>
    {list && (list.length ? <ul className="ad-lines ad-chat-found">{list.map(person => <li key={person.id}><RowTitle avatar photo title={person.title} image={smallImage(safeUrl(person.photo), 80)} note={person.email} onClick={() => onPick(person)} /></li>)}</ul>
      : <Empty title="No student matches" />)}
    {found.error && <p className="ad-error" role="alert">{found.error}</p>}
  </Dialog>;
}

export function Support() {
  const chats = useData(chatApi('admin'), 'support'), [address, setAddress] = useAddress({ chat: '' }), [starting, setStarting] = useState(false);
  useEffect(() => { if (!chats.data) return; const mine = chats.data.filter(item => item.waiting && item.canWrite); window.dispatchEvent(new CustomEvent('admin:support', { detail: { fresh: mine.filter(item => item.fresh).length, open: mine.filter(item => !item.fresh).length } })); }, [chats.data]);
  const open = item => { setStarting(false); setAddress({ chat: item.id }); };
  return <Loaded sources={[chats]}>{list => <>
    <DataList rows={list} noun={['chat']} sort="-time" onOpen={open} tools={<Button kind="primary" icon="plus" onClick={() => setStarting(true)}>New chat</Button>}
      search={item => [item.title, item.email, item.club, item.office, item.last.text]} searchLabel="Search a person, club or message"
      filters={[{ key: 'kind', label: 'Kind', tabs: true, options: [{ value: 'students', label: 'Students' }, { value: 'clubs', label: 'Clubs' }], test: (item, value) => Boolean(item.club) === (value === 'clubs') },
        { key: 'state', label: 'State', options: [{ value: 'waiting', label: 'Waiting' }, { value: 'done', label: 'Answered' }], test: (item, value) => (item.waiting > 0) === (value === 'waiting') }]}
      empty={<Empty icon="mail" title="No messages yet" />}
      columns={[
        { key: 'name', label: 'From', sort: item => item.title, cell: item => <RowTitle avatar photo title={item.title} image={smallImage(safeUrl(item.photo), 80)} note={item.note} onClick={() => open(item)} /> },
        { key: 'with', label: 'With', sort: item => item.office, cell: item => item.office },
        { key: 'message', label: 'Last message', cell: item => <span className="ad-clip">{item.last.mine ? `${item.canWrite ? 'You' : item.office}: ` : ''}{item.last.text}</span> },
        { key: 'time', label: 'Time', sort: item => Date.parse(item.last.at), cell: item => timeAgo(item.last.at) },
        { key: 'status', label: 'Status', cell: item => item.fresh ? <Status tone="bad">New</Status> : item.waiting ? <Status tone="warn">Waiting</Status> : <Status tone="good">Answered</Status> }
      ]} />
    {starting && <NewChat onClose={() => setStarting(false)} onPick={open} />}
    {address.chat && <Talk key={address.chat} id={address.chat} onClose={() => setAddress({ chat: '' })} onChange={chats.reload} />}
  </>}</Loaded>;
}
