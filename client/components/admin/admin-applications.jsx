// Applications of the admin dashboard: decide from the list, or read them one after another in the side panel.
import { useEffect, useRef, useState } from 'react';
import { confirmAction, dateTime, plain, runAll, safeUrl, send, smallImage, timeAgo, toast, valueText } from '../../lib/admin-api.mjs';
import {
  Avatar,
  Button,
  DataList,
  Details,
  Dialog,
  Empty,
  Field,
  Icon,
  Loaded,
  Menu,
  RowTitle,
  Status,
  STATUS_LABELS,
  isEdited,
  mayLeave,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';

const url = item => `/api/admin/applications/${encodeURIComponent(item.id)}`;
const nameOf = item => item.studentName || item.email || 'Applicant';
const DECISIONS = ['pending', 'accepted', 'rejected'];
const decided = status => status !== 'pending';
// Accepting cannot be taken back quietly (the student gets a message), so both decisions ask first.
function mayDecide(items, status) {
  if (!decided(status)) return true;
  const accept = status === 'accepted',
    one = items.length === 1,
    verb = accept ? 'Accept' : 'Reject';
  return confirmAction({
    title: one ? `${verb} ${nameOf(items[0])}?` : `${verb} ${items.length} applications?`,
    list: one ? undefined : items.map(nameOf),
    confirm: verb,
    danger: !accept,
    message: accept
      ? `${one ? 'The student joins' : 'These students join'} the club’s members and ${one ? 'gets' : 'get'} a notification.`
      : `${one ? 'The student sees' : 'The students see'} the decision in their forms.`
  });
}

export function Applications() {
  const applications = useData('/api/admin/applications', 'applications'),
    clubs = useData('/api/clubs?media=links', 'clubs');
  const [address, setAddress] = useAddress({ application: '' });
  const open = item => setAddress({ application: String(item.id) }),
    waiting = applications.data?.filter(item => item.status === 'pending').length;
  useEffect(() => {
    if (waiting !== undefined) window.dispatchEvent(new CustomEvent('admin:pending', { detail: waiting }));
  }, [waiting]);
  const show = (items, change) => {
    const ids = new Set(items.map(item => item.id));
    applications.setData(list => list.flatMap(item => (!ids.has(item.id) ? [item] : change ? [{ ...item, ...change }] : [])));
  };
  // Answers true when every change was saved.
  const decide = async (items, status, review = {}) => {
    const changing = items.filter(item => item.status !== status);
    if (!changing.length || !(await mayDecide(changing, status))) return false;
    const failed = await runAll(
      changing,
      item => send('PATCH', url(item) + '/status', { status, ...review }),
      `${changing.length === 1 ? nameOf(changing[0]) : `${changing.length} applications`}: ${STATUS_LABELS[status].toLowerCase()}`
    );
    show(
      changing.filter(item => !failed.includes(item)),
      { status, ...review, ...(decided(status) && { interviewed: true }) }
    );
    return !failed.length;
  };
  const remove = async items => {
    const one = items.length === 1;
    if (
      !(await confirmAction({
        title: one ? `Delete the application of ${nameOf(items[0])}?` : `Delete ${items.length} applications?`,
        message: `${one ? 'The application and its photo are' : 'They and their photos are'} deleted for good.`,
        list: one ? undefined : items.map(nameOf),
        confirm: 'Delete',
        danger: true
      }))
    )
      return false;
    const failed = await runAll(
      items,
      item => send('DELETE', url(item)),
      one ? `Application of ${nameOf(items[0])} deleted` : `${items.length} applications deleted`
    );
    show(items.filter(item => !failed.includes(item)));
    return !failed.length;
  };
  return (
    <Loaded sources={[applications, clubs]}>
      {(list, allClubs) => {
        const clubNames = new Map(allClubs.map(club => [Number(club.id), club.name])),
          clubOf = item => clubNames.get(Number(item.clubId)) || `Archived club ${item.clubId}`;
        const place = item => [clubOf(item), item.committee].filter(Boolean).join(', ');
        const chosen = address.application && list.find(item => String(item.id) === address.application),
          statuses = [...new Set([...DECISIONS, ...list.map(item => item.status)])];
        return (
          <>
            <DataList
              rows={list}
              noun={['application']}
              searchLabel="Search applicants"
              search={item => [item.studentName, item.email, item.universityId, item.phone, place(item)]}
              onOpen={open}
              columns={[
                {
                  key: 'name',
                  label: 'Applicant',
                  sort: nameOf,
                  text: nameOf,
                  cell: item => (
                    <RowTitle
                      avatar
                      photo
                      title={nameOf(item)}
                      image={safeUrl(item.photo) && smallImage(item.photo, 96)}
                      note={item.studentName && item.email}
                      onClick={() => open(item)}
                    />
                  )
                },
                { key: 'club', label: 'Club and committee', sort: place, cell: place },
                {
                  key: 'date',
                  label: 'Applied',
                  sort: item => Date.parse(item.createdAt) || 0,
                  cell: item => (
                    <time dateTime={item.createdAt} title={dateTime(item.createdAt)}>
                      {timeAgo(item.createdAt)}
                    </time>
                  )
                },
                {
                  key: 'rating',
                  label: 'Rating',
                  sort: item => Number(item.rating || 0),
                  cell: item => (item.rating ? `${item.rating} of 5` : '')
                },
                {
                  key: 'status',
                  label: 'Decision',
                  sort: item => statuses.indexOf(item.status),
                  cell: item =>
                    item.status !== 'pending' ? (
                      <Status value={item.status} />
                    ) : (
                      <span className="ad-decide">
                        <Button small icon="check" onClick={() => void decide([item], 'accepted')}>
                          Accept
                        </Button>
                        <Button small kind="quiet" onClick={() => void decide([item], 'rejected')}>
                          Reject
                        </Button>
                      </span>
                    )
                }
              ]}
              filters={[
                {
                  key: 'status',
                  label: 'Decision',
                  tabs: true,
                  options: statuses.map(value => ({
                    value,
                    label: STATUS_LABELS[value] || plain(value).replace(/^./, letter => letter.toUpperCase())
                  })),
                  test: (item, value) => item.status === value
                },
                {
                  key: 'club',
                  label: 'Club',
                  options: [
                    ...new Map([
                      ...allClubs.map(club => [String(club.id), club.name]),
                      ...list.map(item => [String(item.clubId), clubOf(item)])
                    ])
                  ]
                    .map(([value, label]) => ({ value, label }))
                    .sort((a, b) => a.label.localeCompare(b.label)),
                  test: (item, value) => String(item.clubId) === value
                }
              ]}
              actions={item => (
                <Menu
                  label={`More for ${nameOf(item)}`}
                  items={[
                    { label: 'Read the application', icon: 'eye', onClick: () => open(item) },
                    ...DECISIONS.filter(status => status !== item.status).map(status => ({
                      label: { pending: 'Set back to pending', accepted: 'Accept', rejected: 'Reject' }[status],
                      icon: { pending: 'refresh', accepted: 'check', rejected: 'close' }[status],
                      onClick: () => void decide([item], status)
                    })),
                    { label: 'Delete', icon: 'trash', danger: true, onClick: () => void remove([item]) }
                  ]}
                />
              )}
              bulk={(items, clear) => (
                <>
                  <Button small icon="check" onClick={() => void decide(items, 'accepted').then(done => done && clear())}>
                    Accept
                  </Button>
                  <Button small icon="close" onClick={() => void decide(items, 'rejected').then(done => done && clear())}>
                    Reject
                  </Button>
                  <Button small icon="trash" onClick={() => void remove(items).then(done => done && clear())}>
                    Delete
                  </Button>
                </>
              )}
              empty={
                <Empty icon="clipboard" title="No applications yet" action={<Button href="/admin/clubs">See which clubs are open</Button>}>
                  New applications appear here.
                </Empty>
              }
            />
            {address.application &&
              (chosen ? (
                <Review
                  key={chosen.id}
                  item={chosen}
                  place={place(chosen)}
                  queue={list.filter(item => item.status === chosen.status)}
                  onOpen={open}
                  onClose={() => setAddress({ application: '' })}
                  onDecide={decide}
                  onRemove={remove}
                  onSaved={review => show([chosen], { ...review, interviewed: true })}
                />
              ) : (
                <Dialog title="Application not found" onClose={() => setAddress({ application: '' })}>
                  <p>It may have been deleted.</p>
                </Dialog>
              ))}
          </>
        );
      }}
    </Loaded>
  );
}

const link = value =>
  typeof value === 'string' && /^https:\/\/\S+$/.test(value) ? (
    <a href={value} target="_blank" rel="noreferrer">
      Open the file or link
    </a>
  ) : (
    valueText(value)
  );
const answerItems = answers =>
  Array.isArray(answers)
    ? answers.map(answer => [answer.label || plain(answer.key) || 'Question', link(answer.value ?? answer.answer)])
    : Object.entries(answers || {}).map(([key, value]) => [plain(key), link(value)]);
function Rating({ value, onChange }) {
  return (
    <div className="ad-rating" role="group" aria-label="Rating">
      {[1, 2, 3, 4, 5].map(star => (
        <button
          key={star}
          type="button"
          aria-label={`${star} of 5`}
          aria-pressed={value >= star}
          onClick={() => onChange(value === star ? 0 : star)}
        >
          <Icon name="star" />
        </button>
      ))}
      <span>{value ? `${value} of 5` : 'Not rated'}</span>
    </div>
  );
}

function Review({ item, place, queue, onOpen, onClose, onDecide, onRemove, onSaved }) {
  const form = useRef(null),
    [rating, setRating] = useState(Number(item.rating) || 0),
    { busy, error, save } = useSave();
  const name = nameOf(item),
    photo = safeUrl(item.photo),
    at = queue.indexOf(item),
    next = queue[at + 1],
    previous = queue[at - 1],
    answers = answerItems(item.answers);
  const review = () => ({ rating, notes: form.current.elements.notes.value.trim() });
  const go = async to => {
    if (await mayLeave(form.current.closest('dialog'))) onOpen(to);
  };
  // A decision keeps the notes typed so far, then the next application of the same list opens.
  const decide = async status => {
    if (!(await onDecide([item], status, isEdited(form.current.closest('dialog')) ? review() : {}))) return;
    form.current.dataset.miuDirty = 'false';
    if (next || previous) onOpen(next || previous);
    else onClose();
  };
  const remove = async () => {
    if (!(await onRemove([item]))) return;
    if (next || previous) onOpen(next || previous);
    else onClose();
  };
  const submit = event =>
    save(async () => {
      const saved = review();
      await send('PATCH', url(item) + '/status', saved);
      onSaved(saved);
      toast(`Notes about ${name} saved`);
    }, event);
  return (
    <Dialog
      side
      wide
      title={name}
      note={place}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <Button
            kind="quiet"
            icon="trash"
            aria-label={`Delete the application of ${name}`}
            title="Delete"
            className="is-start"
            onClick={remove}
          />
          {queue.length > 1 && (
            <>
              <Button
                kind="quiet"
                icon="back"
                aria-label="Previous application"
                title="Previous"
                disabled={!previous}
                onClick={() => go(previous)}
              />
              <span className="ad-quiet">
                {at + 1} of {queue.length}
              </span>
              <Button kind="quiet" icon="chevron" aria-label="Next application" title="Next" disabled={!next} onClick={() => go(next)} />
            </>
          )}
          {decided(item.status) && <Button onClick={() => decide('pending')}>Set back to pending</Button>}
          {item.status !== 'rejected' && (
            <Button kind="danger" onClick={() => decide('rejected')}>
              Reject
            </Button>
          )}
          {item.status !== 'accepted' && (
            <Button kind="primary" icon="check" onClick={() => decide('accepted')}>
              Accept
            </Button>
          )}
        </>
      }
    >
      <div className="ad-person">
        {photo ? (
          <a href={photo} target="_blank" rel="noreferrer" title="Open the photo">
            <Avatar photo name={name} src={smallImage(photo, 240)} />
          </a>
        ) : (
          <Avatar name={name} />
        )}
        <div>
          <Status value={item.status} />
          {item.interviewed === true && <span className="ad-tag">Interviewed</span>}
          <p>Applied {timeAgo(item.createdAt).toLowerCase()}</p>
          {item.email && (
            <a className="ad-link" href={`mailto:${item.email}`}>
              {item.email}
            </a>
          )}
        </div>
      </div>
      <form ref={form} className="ad-review" onSubmit={submit}>
        <section>
          <h3>Student</h3>
          <Details
            items={[
              ['MIU ID', window.MiuStudentFields?.displayMiuId(item.universityId, item.email) ?? item.universityId],
              ['Major', item.major],
              ['Phone', item.phone]
            ]}
          />
        </section>
        <section>
          <h3>Application</h3>
          <Details
            items={[
              ['Committee', item.committee || 'General'],
              ['Position', item.memberPosition],
              ['Member', window.MiuStudentFields?.isSenior(item) ? 'Senior member' : 'New member'],
              ['Interview time', item.slot],
              ['Applied', dateTime(item.createdAt)],
              ['Last change', dateTime(item.updatedAt)]
            ]}
          />
        </section>
        {item.motivation && (
          <section>
            <h3>Motivation</h3>
            <p className="ad-text">{item.motivation}</p>
          </section>
        )}
        {answers.length > 0 && (
          <section>
            <h3>Answers</h3>
            <Details items={answers} />
          </section>
        )}
        {(item.interviewEvaluations || [])
          .filter(evaluation => evaluation?.answers?.length)
          .map((evaluation, index) => (
            <section key={index}>
              <h3>
                Interview by{' '}
                {evaluation.scope === '__president__' || !evaluation.scope ? 'the club’s board' : `the ${evaluation.scope} head`}
              </h3>
              <Details items={answerItems(evaluation.answers)} />
            </section>
          ))}
        <section>
          <h3>Your notes</h3>
          <Rating
            value={rating}
            onChange={value => {
              setRating(value);
              form.current.dataset.miuDirty = 'true';
            }}
          />
          <Field label="Interview notes" hint="Staff only">
            <textarea name="notes" defaultValue={item.notes} maxLength="2000" rows="3" placeholder="What stood out in the interview?" />
          </Field>
          <Button type="submit" busy={busy}>
            Save notes
          </Button>
        </section>
      </form>
    </Dialog>
  );
}
