// Graduate Students on the Admin dashboard: the shared page with this dashboard's own parts.
import { number, shortDate } from '../../lib/admin-api.mjs';
import { EMPTY_TEXT, GraduateStudents, NameOrder, NO_ACTIVITIES, RECEIVED, searchable } from '../graduates/graduate-students.jsx';
import { Button, DataList, Details, Dialog, Empty, Field, PageActions, Panel, RowTitle, Stats, Status } from './admin-ui.jsx';

const GraduateList = ({ graduates, onOpen }) => (
  <DataList
    rows={graduates}
    noun={['graduate']}
    searchLabel="Search by name or MIU ID"
    search={searchable}
    sort="name"
    tools={(view, change) => <NameOrder value={view.sort} onChange={sort => change({ sort })} />}
    onOpen={onOpen}
    columns={[
      {
        key: 'name',
        label: 'Student',
        sort: graduate => graduate.name,
        cell: graduate => (
          <RowTitle avatar title={graduate.name} note={graduate.universityId || graduate.email} onClick={() => onOpen(graduate)} />
        )
      },
      {
        key: 'graduated',
        label: 'Graduated',
        sort: graduate => new Date(graduate.graduatedAt).getTime(),
        cell: graduate => shortDate(graduate.graduatedAt)
      },
      {
        key: 'activities',
        label: 'Activities',
        align: 'right',
        sort: graduate => graduate.activities,
        cell: graduate => (graduate.activities ? number(graduate.activities) : <Status tone="warn">{NO_ACTIVITIES}</Status>)
      },
      {
        key: 'certificates',
        label: 'Certificate',
        sort: graduate => graduate.certificates,
        cell: graduate => (graduate.certificates > 0 ? <Status tone="good">{RECEIVED}</Status> : 'Not yet')
      }
    ]}
    empty={
      <Empty icon="cap" title="No graduates yet">
        {EMPTY_TEXT}
      </Empty>
    }
  />
);

// The list keeps its search, order and page in the address; another batch starts without them.
function clearList() {
  const url = new URL(location.href);
  for (const key of ['q', 'sort', 'page']) url.searchParams.delete(key);
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}

const ui = {
  clearList,
  Button,
  Details,
  Field,
  Panel,
  Stats,
  GraduateList,
  Actions: PageActions,
  Heading: ({ children }) => (
    <div className="ad-section-head is-spaced">
      <h2>{children}</h2>
    </div>
  ),
  Lines: ({ items }) => (
    <ul className="ad-lines">
      {items.map(({ key, title, note, status, good, check, action }) => (
        <li key={key}>
          {check}
          <div>
            <strong>{title}</strong>
            <span>{note}</span>
          </div>
          {status && <Status tone={good ? 'good' : 'warn'}>{status}</Status>}
          {action}
        </li>
      ))}
    </ul>
  ),
  Dialog: props => <Dialog side wide {...props} />
};

export const Graduates = () => <GraduateStudents ui={ui} />;
