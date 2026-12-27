// Help & support: what students wrote, who they are and the answer. Under "Approval team", the administrator's own chats with the offices. Under "Clubs", the clubs'
// conversations: with the administrator to answer, with the other offices to read only.
import { useEffect, useState } from 'react';
import { safeUrl, smallImage } from '../../lib/admin-api.mjs';
import { Back, chatApi, Conversation, Row, usePicked } from '../shared/chats.jsx';
import { Button, DataList, Dialog, Empty, Icon, Loaded, useAddress, useData } from './admin-ui.jsx';

// The same line as in every chat list of the site.
const Line = ({ item, ...rest }) => <Row item={{ ...item, photo: item.photo && smallImage(safeUrl(item.photo), 120) }} {...rest} />;

function Talk({ id, onClose, onChange }) {
  const [about, setAbout] = useState(null),
    size = about?.messages.length;
  useEffect(() => {
    if (size !== undefined) onChange();
  }, [size, about?.waiting]);
  return (
    <Dialog className="is-chat" title={about?.title || 'Chat'} note={about?.note} onClose={onClose}>
      <Conversation side="admin" id={id} ask="Needs your answer" onData={setAbout} extra={<Back onClick={onClose} />} />
    </Dialog>
  );
}

function NewChat({ onClose, onPick }) {
  const [query, setQuery] = useState(''),
    found = useData(chatApi('admin', `/contacts?q=${encodeURIComponent(query.trim())}`)),
    list = found.data;
  return (
    <Dialog className="is-chat is-finding" title="Start chat" onClose={onClose}>
      <div className="chat-note">
        <Back onClick={onClose} />
        <div className="ad-search">
          <Icon name="search" />
          <input
            className="ad-input"
            type="search"
            autoFocus
            aria-label="Find an office, a club or a student"
            placeholder="Office, club, name, email or MIU ID"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </div>
      </div>
      {list &&
        (list.length ? (
          <ul className="ad-list-lines ad-chat-found">
            {list.map(person => (
              <Line key={person.id} item={person} onOpen={onPick} />
            ))}
          </ul>
        ) : (
          <Empty title="Nobody matches" />
        ))}
      {found.error && (
        <p className="ad-error" role="alert">
          {found.error}
        </p>
      )}
    </Dialog>
  );
}

export function Support() {
  const chats = useData(chatApi('admin'), 'support'),
    [address, setAddress] = useAddress({ chat: '' }),
    [starting, setStarting] = useState(false);
  useEffect(() => {
    if (!chats.data) return;
    const mine = chats.data.filter(item => item.waiting && item.canWrite);
    window.dispatchEvent(
      new CustomEvent('admin:support', {
        detail: { fresh: mine.filter(item => item.fresh).length, open: mine.filter(item => !item.fresh).length }
      })
    );
  }, [chats.data]);
  const open = item => {
    setStarting(false);
    setAddress({ chat: item.id });
  };
  const picks = usePicked('admin', chats.data || [], chats.reload);
  return (
    <Loaded sources={[chats]}>
      {list => (
        <>
          <DataList
            rows={list}
            noun={['chat']}
            sort="-time"
            onOpen={open}
            tools={
              <Button kind="primary" icon="plus" onClick={() => setStarting(true)}>
                Start chat
              </Button>
            }
            search={item => [item.title, item.email, item.club, item.office, item.last.text]}
            searchLabel="Search a person, club or message"
            filters={[
              {
                key: 'kind',
                label: 'Kind',
                tabs: true,
                options: [
                  { value: 'students', label: 'Students' },
                  { value: 'clubs', label: 'Clubs' },
                  { value: 'team', label: 'Approval team' }
                ],
                test: (item, value) => (item.team ? 'team' : item.club ? 'clubs' : 'students') === value
              },
              {
                key: 'state',
                label: 'State',
                options: [
                  { value: 'waiting', label: 'Waiting' },
                  { value: 'done', label: 'Answered' }
                ],
                test: (item, value) => item.waiting > 0 === (value === 'waiting')
              }
            ]}
            empty={<Empty icon="mail" title="No messages yet" />}
            columns={[{ key: 'time', sort: item => Date.parse(item.last.at) }]}
            line={item => (
              <Line
                key={item.id}
                item={item}
                about={[item.note, item.club && `with ${item.office}`].filter(Boolean).join(' · ')}
                picked={picks.pick(item)}
                onOpen={open}
              />
            )}
          />
          {picks.bar}
          {starting && <NewChat onClose={() => setStarting(false)} onPick={open} />}
          {address.chat && <Talk key={address.chat} id={address.chat} onClose={() => setAddress({ chat: '' })} onChange={chats.reload} />}
        </>
      )}
    </Loaded>
  );
}
