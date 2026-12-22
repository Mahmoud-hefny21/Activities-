// Committee registration of the admin dashboard: every committee of every club in one list, changed in one click.
import { useMemo } from 'react';
import { request, runAll, send } from '../lib/admin-api.mjs';
import { Button, DataList, Empty, Loaded, Menu, Notice, RowTitle, Segmented, STATUS_LABELS, useData } from './admin-ui.jsx';

export const committeesUrl = clubId => `/api/admin/clubs/${encodeURIComponent(clubId)}/committee-availability`;
const statusOptions = ['open', 'full', 'closed'].map(value => ({ value, label: STATUS_LABELS[value] }));
async function loadCommittees() {
  const clubs = await request('/api/clubs?media=links');
  const lists = await Promise.all(clubs.map(club => request(committeesUrl(club.id))));
  return { clubs: clubs.map((club, index) => ({ club, total: lists[index].length })),
    rows: clubs.flatMap((club, index) => lists[index].map(({ committee, status }) => ({ id: `${club.id}|${committee}`, club, committee, status }))) };
}
// One request per club, with only the committees that change.
const save = rows => runAll([...new Set(rows.map(row => row.club.id))], id => send('PUT', committeesUrl(id), { committees: rows.filter(row => row.club.id === id).map(({ committee, status }) => ({ committee, status })) }), null);

export function Committees() {
  const source = useData(loadCommittees, ['committees', 'clubs', 'heads']);
  return <Loaded sources={[source]}>{({ clubs, rows }) => <CommitteeList clubs={clubs} rows={rows} source={source} />}</Loaded>;
}
function CommitteeList({ clubs, rows, source }) {
  const empty = clubs.filter(item => !item.total).map(item => item.club);
  const show = changed => { const next = new Map(changed.map(row => [row.id, row])); source.setData(data => ({ ...data, rows: data.rows.map(row => next.get(row.id) || row) })); };
  const change = async (chosen, status) => {
    const before = chosen.filter(row => row.status !== status), after = before.map(row => ({ ...row, status }));
    if (!before.length) return;
    show(after);
    const name = before.length === 1 ? `${before[0].committee} in ${before[0].club.name}` : `${before.length} committees`, label = STATUS_LABELS[status].toLowerCase();
    if ((await save(after)).length) { await source.reload(); return; }
    window.showSavedToast?.({ title: `${name}: ${label}`, variant: 'success', undoLabel: 'Undo', undoneTitle: `${name}: changed back`, onUndo: async () => { show(before); if ((await save(before)).length) await source.reload(); } });
  };
  const columns = useMemo(() => [
    { key: 'committee', label: 'Committee', sort: row => row.committee, text: row => `${row.committee} in ${row.club.name}`, cell: row => <RowTitle title={row.committee} /> },
    { key: 'club', label: 'Club', sort: row => row.club.name, cell: row => <a className="ad-quiet-link" href={`/admin/clubs?club=${row.club.id}`}>{row.club.name}{row.club.status !== 'open' && ` (club is ${STATUS_LABELS[row.club.status]?.toLowerCase()})`}</a> },
    { key: 'status', label: 'Registration', align: 'right', sort: row => row.status, cell: row => <Segmented label={`Registration of ${row.committee} in ${row.club.name}`} value={row.status} options={statusOptions} onChange={status => void change([row], status)} /> }
  ], [source.setData]);
  return <>
    {empty.length > 0 && <Notice tone="warn" action={<Button small href={`/admin/heads?email=new&club=${empty[0].id}`}>Add a head</Button>}>{empty.map(club => club.name).join(', ')} {empty.length === 1 ? 'has' : 'have'} no committees yet. A committee appears here once it has a head.</Notice>}
    <DataList rows={rows} columns={columns} noun={['committee']} searchLabel="Search committees or clubs" search={row => [row.committee, row.club.name]}
      filters={[{ key: 'status', label: 'Registration', tabs: true, options: statusOptions, test: (row, value) => row.status === value },
        { key: 'club', label: 'Club', options: clubs.map(({ club }) => ({ value: String(club.id), label: club.name })).sort((a, b) => a.label.localeCompare(b.label)), test: (row, value) => String(row.club.id) === value }]}
      bulk={(chosen, clear) => <Menu kind="" icon="door" label="Set registration" items={statusOptions.map(({ value, label }) => ({ label, onClick: () => void change(chosen, value).then(clear) }))}>Set registration</Menu>}
      empty={<Empty icon="door" title="No committees yet" action={<Button href="/admin/heads?email=new">Add a committee head</Button>}>A committee appears here once it has a head.</Empty>} />
  </>;
}
