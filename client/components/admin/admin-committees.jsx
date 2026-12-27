// Committee registration of the admin dashboard: one card for each club, every committee changed in place.
import { confirmAction, count, matches, request, runAll, send, smallImage } from '../../lib/admin-api.mjs';
import { Avatar, Button, Empty, Icon, Loaded, Menu, Notice, Segmented, STATUS_LABELS, useAddress, useData } from './admin-ui.jsx';

export const committeesUrl = clubId => `/api/admin/clubs/${encodeURIComponent(clubId)}/committee-availability`;
// A club that is not open takes no applications, whatever its committees say: they count and show as closed.
const shownStatus = row => (row.status === 'open' && row.club.status !== 'open' ? 'closed' : row.status);
const options = ['open', 'full', 'closed'].map(value => ({ value, label: STATUS_LABELS[value] }));
async function loadCommittees() {
  const clubs = await request('/api/clubs?media=links');
  const lists = await Promise.all(clubs.map(club => request(committeesUrl(club.id))));
  return {
    clubs: clubs.map((club, index) => ({ ...club, total: lists[index].length })).sort((a, b) => a.name.localeCompare(b.name)),
    rows: clubs.flatMap((club, index) =>
      lists[index].map(({ committee, status }) => ({ id: `${club.id}|${committee}`, club, committee, status }))
    )
  };
}
// One request per club, with only the committees that change.
const save = rows =>
  runAll(
    [...new Set(rows.map(row => row.club.id))],
    id =>
      send('PUT', committeesUrl(id), {
        committees: rows.filter(row => row.club.id === id).map(({ committee, status }) => ({ committee, status }))
      }),
    null
  );

export function Committees() {
  const source = useData(loadCommittees, ['committees', 'clubs', 'heads']);
  return <Loaded sources={[source]}>{({ clubs, rows }) => <CommitteeCards clubs={clubs} rows={rows} source={source} />}</Loaded>;
}
function CommitteeCards({ clubs, rows, source }) {
  const [view, setView] = useAddress({ q: '', status: '', club: '' });
  const empty = clubs.filter(club => !club.total);
  const show = changed => {
    const next = new Map(changed.map(row => [row.id, row]));
    source.setData(data => ({ ...data, rows: data.rows.map(row => next.get(row.id) || row) }));
  };
  const change = async (chosen, status) => {
    const before = chosen.filter(row => row.status !== status),
      after = before.map(row => ({ ...row, status }));
    if (!before.length) return;
    show(after);
    const name = before.length === 1 ? `${before[0].committee} in ${before[0].club.name}` : `${before.length} committees`,
      label = STATUS_LABELS[status].toLowerCase();
    if ((await save(after)).length) {
      await source.reload();
      return;
    }
    window.showSavedToast?.({
      title: `${name}: ${label}`,
      variant: 'success',
      undoLabel: 'Undo',
      undoneTitle: `${name}: changed back`,
      onUndo: async () => {
        show(before);
        if ((await save(before)).length) await source.reload();
      }
    });
  };
  const found = rows.filter(
    row => (!view.club || String(row.club.id) === view.club) && (!view.q || matches(view.q, row.committee, row.club.name))
  );
  const shown = found.filter(row => !view.status || shownStatus(row) === view.status);
  const changeAll = async status => {
    if (
      await confirmAction({
        title: `Set ${count(shown.length, 'committee')} to ${STATUS_LABELS[status].toLowerCase()}?`,
        message: 'Every committee on this page changes.',
        confirm: 'Change all',
        danger: status !== 'open'
      })
    )
      await change(shown, status);
  };
  const menu = onPick =>
    options.map(({ value, label }) => ({ label: `Set all to ${label.toLowerCase()}`, onClick: () => void onPick(value) }));
  if (!rows.length)
    return (
      <Empty icon="door" title="No committees yet" action={<Button href="/admin/heads?email=new">Add a committee head</Button>}>
        Add a head first.
      </Empty>
    );
  return (
    <>
      {empty.length > 0 && (
        <Notice
          tone="warn"
          action={
            <Button small href={`/admin/heads?email=new&club=${empty[0].id}`}>
              Add a head
            </Button>
          }
        >
          {empty.map(club => club.name).join(', ')} {empty.length === 1 ? 'has' : 'have'} no committees yet.
        </Notice>
      )}
      <div className="ad-toolbar">
        <div className="ad-search">
          <Icon name="search" />
          <input
            type="search"
            aria-label="Search committees or clubs"
            placeholder="Search committees or clubs"
            value={view.q}
            onChange={event => setView({ q: event.target.value })}
          />
        </div>
        <Segmented
          label="Registration"
          value={view.status}
          onChange={status => setView({ status })}
          options={[
            { value: '', label: 'All', count: found.length },
            ...options.map(option => ({ ...option, count: found.filter(row => shownStatus(row) === option.value).length }))
          ]}
        />
        <select aria-label="Club" value={view.club} onChange={event => setView({ club: event.target.value })}>
          <option value="">All clubs</option>
          {clubs
            .filter(club => club.total)
            .map(club => (
              <option key={club.id} value={String(club.id)}>
                {club.name}
              </option>
            ))}
        </select>
        {shown.length > 1 && (
          <Menu kind="" icon="door" label="Change all" items={menu(changeAll)}>
            Change all
          </Menu>
        )}
      </div>
      {!shown.length && (
        <Empty
          title="No committees match"
          action={<Button onClick={() => setView({ q: '', status: '', club: '' })}>Clear filters</Button>}
        />
      )}
      <div className="ad-cards">
        {clubs
          .map(club => ({ club, own: shown.filter(row => row.club.id === club.id) }))
          .filter(card => card.own.length)
          .map(({ club, own }) => (
            <section key={club.id} className="ad-card">
              <header>
                <Avatar name={club.name} src={club.image && smallImage(club.image, 96)} />
                <h2>
                  <a href={`/admin/clubs?club=${club.id}`}>{club.name}</a>
                  {club.status !== 'open' && <small>Club is {STATUS_LABELS[club.status]?.toLowerCase()}</small>}
                </h2>
                <Menu label={`More for ${club.name}`} items={menu(status => change(own, status))} />
              </header>
              <ul>
                {own.map(row => (
                  <li key={row.id}>
                    <span>{row.committee}</span>
                    <select
                      className="ad-state"
                      data-native-select="true"
                      data-status={shownStatus(row)}
                      aria-label={`Registration of ${row.committee} in ${club.name}`}
                      value={row.status}
                      onChange={event => void change([row], event.target.value)}
                    >
                      {options.map(({ value, label }) => (
                        <option key={value} value={value}>
                          {value === 'open' && club.status !== 'open' ? 'Opens with club' : label}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </>
  );
}
