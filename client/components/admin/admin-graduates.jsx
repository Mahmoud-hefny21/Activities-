// Graduate Students on the Admin dashboard: the shared page with this dashboard's own parts.
import { number, shortDate } from '../../lib/admin-api.mjs';
import { EMPTY_TEXT, GraduateStudents, optionsOf, searchable, yearOf } from '../graduates/graduate-students.jsx';
import { Button, DataList, Details, Dialog, Empty, Field, PageActions, Panel, RowTitle, Stats, Status } from './admin-ui.jsx';

const choices = values => values.map(value => ({ value, label: value }));
const GraduateList = ({ graduates, onOpen }) => <DataList rows={graduates} noun={['graduate']} searchLabel="Search graduates, IDs or majors" search={searchable} sort="-graduated" onOpen={onOpen}
  columns={[{ key: 'name', label: 'Student', sort: graduate => graduate.name, cell: graduate => <RowTitle avatar title={graduate.name} note={graduate.universityId || graduate.email} onClick={() => onOpen(graduate)} /> },
    { key: 'major', label: 'Major', sort: graduate => graduate.major, cell: graduate => graduate.major },
    { key: 'graduated', label: 'Graduated', sort: graduate => new Date(graduate.graduatedAt).getTime(), cell: graduate => shortDate(graduate.graduatedAt) },
    { key: 'activities', label: 'Activities', align: 'right', sort: graduate => graduate.activities, cell: graduate => number(graduate.activities) },
    { key: 'certificates', label: 'Certificates', align: 'right', sort: graduate => graduate.certificates, cell: graduate => number(graduate.certificates) }]}
  filters={[{ key: 'major', label: 'Major', all: 'All majors', options: choices(optionsOf(graduates, graduate => graduate.major)), test: (graduate, value) => graduate.major === value },
    { key: 'year', label: 'Graduated in', all: 'All years', options: choices(optionsOf(graduates, yearOf).reverse()), test: (graduate, value) => yearOf(graduate) === value }]}
  empty={<Empty icon="cap" title="No graduates yet">{EMPTY_TEXT}</Empty>} />;

const ui = {
  canUndo: true, // the server lets only the Admin undo a graduation
  Button, Details, Field, Panel, Stats, GraduateList, Actions: PageActions,
  Heading: ({ children }) => <div className="ad-section-head is-spaced"><h2>{children}</h2></div>,
  Lines: ({ items }) => <ul className="ad-lines">{items.map(({ key, title, note, status, good, action }) => <li key={key}><div><strong>{title}</strong><span>{note}</span></div>{status && <Status tone={good ? 'good' : 'warn'}>{status}</Status>}{action}</li>)}</ul>,
  Dialog: props => <Dialog side wide {...props} />
};

export const Graduates = () => <GraduateStudents ui={ui} />;
