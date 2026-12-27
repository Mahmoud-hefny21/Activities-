// What visitors see, edited from the admin dashboard: the welcome text and everything that is published.
import { useEffect, useRef, useState } from 'react';
import {
  confirmAction,
  dateTime,
  eventDay,
  plain,
  request,
  runAll,
  safeDocument,
  safeUrl,
  send,
  shortDate,
  smallImage,
  toast,
  valueText
} from '../../lib/admin-api.mjs';
import { DefaultHomepageTitle, defaultSubtitle, defaultTitle, legacySubtitle } from '../home/welcome-text.jsx';
import {
  Button,
  DataList,
  Details,
  Dialog,
  Empty,
  Field,
  Icon,
  Loaded,
  Menu,
  PageActions,
  Panel,
  RowTitle,
  Status,
  useAddress,
  useData,
  useSave
} from './admin-ui.jsx';

export function Homepage() {
  const home = useData('/api/admin/homepage', 'homepage');
  return <Loaded sources={[home]}>{saved => <HomepageForm saved={saved} />}</Loaded>;
}
function HomepageForm({ saved }) {
  const [title, setTitle] = useState(saved.title),
    [subtitle, setSubtitle] = useState(saved.subtitle),
    { busy, error, save } = useSave();
  const submit = event =>
    save(async () => {
      const answer = await send('PUT', '/api/admin/homepage', { title: title.trim(), subtitle: subtitle.trim() });
      if (answer?.saved !== true) throw new Error('Could not confirm the home page was saved.');
      toast('Home page text saved');
    }, event);
  return (
    <div className="ad-columns is-even">
      <Panel title="Welcome text">
        <form className="ad-form is-single" onSubmit={submit}>
          <Field label="Title" hint={`${title.length} of 100 letters`}>
            <input name="title" value={title} maxLength="100" required onChange={event => setTitle(event.target.value)} />
          </Field>
          <Field label="Introduction" hint={`${subtitle.length} of 240 letters`}>
            <textarea
              name="subtitle"
              value={subtitle}
              maxLength="240"
              required
              rows="4"
              onChange={event => setSubtitle(event.target.value)}
            />
          </Field>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <div className="ad-form-actions">
            <Button kind="primary" type="submit" busy={busy}>
              Save text
            </Button>
          </div>
          {title.trim() === defaultTitle && (
            <p className="ad-quiet">While the title is “{defaultTitle}”, visitors see the website’s own headline.</p>
          )}
        </form>
      </Panel>
      <Panel title="Preview">
        <div className="ad-hero is-preview">
          <h3>{title.trim() === defaultTitle ? <DefaultHomepageTitle /> : title || 'Title'}</h3>
          <p>{subtitle.trim() === legacySubtitle ? defaultSubtitle : subtitle || 'Introduction'}</p>
        </div>
      </Panel>
    </div>
  );
}

/* ---------- Everything published ---------- */
const TYPES = {
  events: ['Event', 'Events'],
  posts: ['Feed post', 'Feed posts'],
  booths: ['Booth', 'Booths'],
  sponsors: ['Sponsor', 'Sponsors'],
  university: ['MIU update', 'MIU updates']
};
const LABELS = {
  title: 'Title',
  sponsorCompany: 'Company',
  sponsorName: 'Sponsor name',
  boothName: 'Booth name',
  date: 'Date',
  time: 'Time',
  location: 'Place',
  boothLocation: 'Place',
  description: 'Description',
  sponsorDescription: 'About the sponsor',
  boothDescription: 'About the booth',
  registrationEnabled: 'Registration',
  attendanceEnabled: 'Attendance',
  attendanceAudience: 'Who can attend'
};
const EDITABLE = [
  'title',
  'sponsorCompany',
  'sponsorName',
  'boothName',
  'date',
  'time',
  'location',
  'boothLocation',
  'description',
  'sponsorDescription',
  'boothDescription'
];
const DETAILS = [
  'registrationEnabled',
  'attendanceEnabled',
  'attendanceAudience',
  'budget',
  'sponsorContact',
  'sponsorEmail',
  'sponsorPhone',
  'sponsorType',
  'sponsorAmount',
  'sponsorBenefits',
  'sponsorNotes',
  'boothPurpose',
  'boothSize',
  'boothEquipment',
  'boothOpenDate',
  'boothSetupDate',
  'boothCloseDate',
  'boothContact',
  'boothNotes'
];
const AUDIENCES = { all_students: 'All students', members: 'Club members only', club_members: 'Club members only' };
const shownTitle = item => item.title || item.sponsorCompany || item.boothName || '',
  titleOf = ({ item }) => shownTitle(item) || 'Published item';
const dayOf = ({ item }) =>
  eventDay(item.date || item.boothOpenDate) || (item.publishedAt || item.createdAt ? new Date(item.publishedAt || item.createdAt) : null);
const mediaOf = ({ item }) => safeUrl(item.image || item.sponsorLogo),
  picture = row => mediaOf(row) && smallImage(window.FeedMedia?.poster(mediaOf(row)) || mediaOf(row), 96);
const publicPage = row =>
  row.kind === 'university'
    ? row.item.type === 'event' && !row.item.publishAt && `/pages/event.html?university=${row.item.id}`
    : row.kind === 'events'
      ? `/pages/event.html?club=${row.club.id}&event=${row.index}`
      : `/?club=${row.club.id}`;
const itemUrl = row =>
  row.kind === 'university'
    ? `/api/admin/university-content/${encodeURIComponent(row.item.id)}`
    : `/api/admin/published-content/${encodeURIComponent(row.club.id)}/${row.kind}/${row.index}`;
// The server refuses the change when another item took this place in the list since.
const deleteUrl = row => itemUrl(row) + (row.kind === 'university' ? '' : `?expectedTitle=${encodeURIComponent(shownTitle(row.item))}`);
async function loadContent() {
  const [clubs, university] = await Promise.all([request('/api/admin/dashboard-content-clubs'), request('/api/admin/university-content')]);
  return [
    ...clubs.flatMap(club =>
      ['events', 'posts', 'booths', 'sponsors'].flatMap(kind =>
        (club[kind] || []).map((item, index) => ({ id: `${kind}-${club.id}-${index}`, kind, club, owner: club.name, index, item }))
      )
    ),
    ...university.map(item => ({ id: `university-${item.id}`, kind: 'university', owner: 'MIU', item }))
  ];
}

export function WebsiteContent() {
  const content = useData(loadContent, 'website-content');
  const [address, setAddress] = useAddress({ item: '' });
  // The open item stays the one that was opened: a live update can put another item in its place.
  const opened = useRef(null);
  const open = row => setAddress({ item: row.id }),
    close = () => setAddress({ item: '' });
  const remove = async rows => {
    const one = rows.length === 1;
    if (
      !(await confirmAction({
        title: one ? `Delete “${titleOf(rows[0])}”?` : `Delete ${rows.length} items?`,
        message: `${one ? 'It is' : 'They are'} removed from the website for good.`,
        list: one ? undefined : rows.map(row => `${titleOf(row)}, ${row.owner}`),
        confirm: 'Delete',
        danger: true
      }))
    )
      return false;
    // A club item is found by its place in the list, so the last one goes first and the others keep their place.
    await runAll(
      [...rows].sort((a, b) => (b.index || 0) - (a.index || 0)),
      row => send('DELETE', deleteUrl(row)),
      one ? `“${titleOf(rows[0])}” deleted` : `${rows.length} items deleted`
    );
    close();
    await content.reload();
    return true;
  };
  return (
    <>
      <PageActions>
        <Button kind="primary" icon="megaphone" href="/admin/publishing">
          Publish something
        </Button>
      </PageActions>
      <Loaded sources={[content]}>
        {rows => {
          if (opened.current?.id !== address.item) opened.current = rows.find(row => row.id === address.item);
          const chosen = opened.current;
          return (
            <>
              <DataList
                rows={rows}
                noun={['published item']}
                searchLabel="Search titles, clubs or text"
                search={row => [titleOf(row), row.owner, row.item.description]}
                sort="-date"
                onOpen={open}
                columns={[
                  {
                    key: 'title',
                    label: 'Item',
                    sort: titleOf,
                    text: titleOf,
                    cell: row => (
                      <RowTitle avatar photo title={titleOf(row)} image={picture(row)} note={row.owner} onClick={() => open(row)} />
                    )
                  },
                  {
                    key: 'kind',
                    label: 'Type',
                    sort: row => TYPES[row.kind][0],
                    cell: row => (
                      <span className="ad-tag">
                        {row.kind === 'university'
                          ? plain(row.item.type || 'update').replace(/^./, letter => letter.toUpperCase())
                          : TYPES[row.kind][0]}
                      </span>
                    )
                  },
                  { key: 'date', label: 'Date', sort: row => dayOf(row)?.getTime() || 0, cell: row => shortDate(dayOf(row)) },
                  {
                    key: 'status',
                    label: 'Status',
                    sort: row => row.item.publishAt || '',
                    cell: row =>
                      row.item.publishAt ? (
                        <Status tone="warn">Scheduled for {dateTime(row.item.publishAt)}</Status>
                      ) : (
                        <Status tone="good">Published</Status>
                      )
                  }
                ]}
                filters={[
                  {
                    key: 'type',
                    label: 'Type',
                    tabs: true,
                    options: Object.entries(TYPES).map(([value, [, label]]) => ({ value, label })),
                    test: (row, value) => row.kind === value
                  },
                  {
                    key: 'from',
                    label: 'Published by',
                    all: 'All clubs and MIU',
                    options: [...new Set(rows.map(row => row.owner))]
                      .sort((a, b) => a.localeCompare(b))
                      .map(value => ({ value, label: value })),
                    test: (row, value) => row.owner === value
                  }
                ]}
                actions={row => (
                  <Menu
                    label={`More for ${titleOf(row)}`}
                    items={[
                      row.kind === 'university'
                        ? { label: 'Edit in Publish', icon: 'edit', href: '/admin/publishing' }
                        : { label: 'Edit', icon: 'edit', onClick: () => open(row) },
                      publicPage(row) && { label: 'View on the website', icon: 'external', href: publicPage(row) },
                      { label: 'Delete', icon: 'trash', danger: true, onClick: () => void remove([row]) }
                    ]}
                  />
                )}
                bulk={(chosenRows, clear) => (
                  <Button small icon="trash" onClick={() => void remove(chosenRows).then(done => done && clear())}>
                    Delete
                  </Button>
                )}
                empty={
                  <Empty
                    icon="globe"
                    title="Nothing published yet"
                    action={
                      <Button kind="primary" icon="megaphone" href="/admin/publishing">
                        Publish something
                      </Button>
                    }
                  >
                    Published content appears here.
                  </Empty>
                }
              />
              {chosen && <ContentEditor key={chosen.id} row={chosen} onRemove={remove} onClose={close} onSaved={content.reload} />}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
function ContentEditor({ row, onRemove, onClose, onSaved }) {
  const { item, kind } = row,
    { busy, error, save } = useSave(),
    media = mediaOf(row),
    title = titleOf(row),
    file = safeDocument(item.sponsorAttachment);
  const fields = kind === 'university' ? [] : EDITABLE.filter(key => item[key] != null);
  // Only what was typed is sent: a date the date box cannot show reads as empty and must not be erased.
  const form = useRef(null),
    before = useRef({}),
    typed = () => Object.fromEntries(new FormData(form.current));
  useEffect(() => {
    if (form.current) before.current = typed();
  }, []);
  const submit = event =>
    save(async () => {
      const changes = Object.fromEntries(Object.entries(typed()).filter(([key, value]) => value !== before.current[key]));
      if (!Object.keys(changes).length) {
        onClose();
        return;
      }
      await send('PUT', itemUrl(row), { ...changes, expectedTitle: shownTitle(item) });
      onClose();
      void onSaved();
      toast(`“${title}” saved`);
    }, event);
  return (
    <Dialog
      side
      title={title}
      note={`${TYPES[kind][0]}, ${row.owner}`}
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <Button kind="danger" icon="trash" className="is-start" onClick={() => void onRemove([row])}>
            Delete
          </Button>
          {publicPage(row) && (
            <Button icon="external" href={publicPage(row)}>
              View
            </Button>
          )}
          {kind === 'university' ? (
            <Button kind="primary" icon="edit" href="/admin/publishing">
              Edit in Publish
            </Button>
          ) : (
            <Button kind="primary" type="submit" form="contentForm" busy={busy}>
              Save changes
            </Button>
          )}
        </>
      }
    >
      {media &&
        (window.FeedMedia?.isVideo(media) ? (
          <button type="button" className="ad-media" data-feed-video={media} aria-label={`Play the video of ${title}`}>
            <img src={window.FeedMedia.poster(media)} alt="" />
            <Icon name="play" />
          </button>
        ) : (
          <a className="ad-media" href={media} target="_blank" rel="noreferrer" title="Open the picture">
            <img src={smallImage(media, 900)} alt={`Picture of ${title}`} />
          </a>
        ))}
      {fields.length > 0 && (
        <form id="contentForm" ref={form} className="ad-form" onSubmit={submit}>
          {fields.map(key =>
            /description/i.test(key) ? (
              <Field key={key} wide label={LABELS[key]}>
                <textarea name={key} defaultValue={item[key]} maxLength="2000" rows="5" />
              </Field>
            ) : (
              <Field
                key={key}
                wide={!['date', 'time'].includes(key)}
                label={LABELS[key]}
                hint={
                  item[key] && ((key === 'date' && !eventDay(item[key])) || (key === 'time' && !/^\d\d:\d\d$/.test(item[key])))
                    ? `Saved as “${item[key]}”`
                    : undefined
                }
              >
                <input name={key} type={['date', 'time'].includes(key) ? key : 'text'} defaultValue={item[key]} maxLength="140" />
              </Field>
            )
          )}
        </form>
      )}
      {kind === 'university' && item.description && <p className="ad-text">{item.description}</p>}
      <Details
        items={[
          ...(kind === 'university' ? ['date', 'time', 'location'] : []).map(key => [LABELS[key], valueText(item[key])]),
          ...DETAILS.map(key => [
            LABELS[key] || plain(key),
            key === 'attendanceAudience' ? AUDIENCES[item[key]] || plain(item[key]) : valueText(item[key])
          ]),
          [
            'Sponsor file',
            file && (
              <a href={file} target="_blank" rel="noopener noreferrer">
                Open the file
              </a>
            )
          ]
        ]}
      />
    </Dialog>
  );
}
