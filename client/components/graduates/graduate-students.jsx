// Graduate Students, the same page on the Admin, PR and Dean dashboards. `ui` holds the dashboard's own buttons, list,
// popup and lines (staff-ui.jsx here, admin/admin-graduates.jsx), so it looks like the rest of each dashboard.
import { useCallback, useEffect, useRef, useState } from 'react';
import { count, number, shortDate } from '../../lib/admin-api.mjs';
import { api } from '../../lib/helpers.js';
import { confirmAction } from '../shared/site-dialog.jsx';
import { CertificateTemplates } from './certificate-template.jsx';
import { PdfPage } from './pdf-page.jsx';

const API = '/api/graduates';
const post = (url, body = {}) => api(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Miu-Silent': '1' }, body: JSON.stringify(body) });
const words = (...parts) => parts.filter(Boolean).join(' · ');
const toast = title => window.showSavedToast?.({ title });

function download(url) {
  const link = Object.assign(document.createElement('a'), { href: url, download: '' });
  document.body.append(link); link.click(); link.remove();
}

function MarkGraduated({ ui, onClose, onDone }) {
  const [query, setQuery] = useState(''), [found, setFound] = useState(null), [state, setState] = useState({ busy: '', error: '' });
  useEffect(() => {
    setFound(null);
    if (query.trim().length < 2) return undefined;
    let stopped = false;
    const timer = setTimeout(async () => {
      try { const { students } = await api(`${API}/students?q=${encodeURIComponent(query.trim())}`); if (!stopped) { setFound(students); setState({ busy: '', error: '' }); } }
      catch (error) { if (!stopped) setState({ busy: '', error: error.message }); }
    }, 300);
    return () => { stopped = true; clearTimeout(timer); };
  }, [query]);
  async function mark(student) {
    const ends = [...student.roles, ...student.clubs.map(club => `Member of ${club}`), ...student.applications.map(club => `Application to ${club}`)];
    if (!await confirmAction({ title: `Mark ${student.name} as graduated?`, danger: true, confirm: 'Mark as graduated', list: ends,
      message: `${ends.length ? 'These club roles, memberships and applications end now. ' : ''}The account, events and attendance stay saved.` })) return;
    setState({ busy: student.email, error: '' });
    try { const graduate = await post(API, { email: student.email }); toast(`${graduate.name} is now a graduate`); onDone(graduate.id); }
    catch (error) { setState({ busy: '', error: error.message }); }
  }
  return <ui.Dialog title="Mark a student as graduated" note="Find the student by name, MIU ID or email." onClose={onClose}>
    <ui.Field label="Student"><input type="search" autoFocus autoComplete="off" placeholder="Name, MIU ID or email" value={query} onChange={event => setQuery(event.target.value)} /></ui.Field>
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    <p className="sa-note" role="status">{query.trim().length < 2 ? 'Type at least two letters.' : !found ? 'Searching…' : found.length ? '' : 'No student matches. Graduates are not listed here.'}</p>
    {found?.length > 0 && <ui.Lines items={found.map(student => ({ key: student.email, title: student.name, note: words(student.universityId, student.major, student.clubs.join(', ') || 'No club'),
      action: <ui.Button small busy={state.busy === student.email} disabled={Boolean(state.busy)} aria-label={`Mark ${student.name} as graduated`} onClick={() => mark(student)}>Mark as graduated</ui.Button> }))} />}
  </ui.Dialog>;
}

const period = ({ from, to, current }) => current ? words(from && `Since ${shortDate(from)}`, 'Member now') : from && to ? `${shortDate(from)} to ${shortDate(to)}` : to ? `Until ${shortDate(to)}` : from ? `Since ${shortDate(from)}` : 'Dates not recorded';

function Profile({ ui, id, onClose, onIssued, onUndone }) {
  const [person, setPerson] = useState(null), [error, setError] = useState(''), [view, setView] = useState(null), [ready, setReady] = useState(false), [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { setPerson(await api(`${API}/${id}`)); } catch (failure) { setError(failure.message); } }, [id]);
  useEffect(() => { void load(); }, [load]);
  const show = next => { setError(''); setReady(false); setView(next); };
  async function issue() {
    setBusy(true); setError('');
    try {
      const { certificate } = await post(`${API}/${id}/certificates`);
      download(`${API}/certificates/${certificate.id}/file`);
      toast('Certificate generated and saved in the history');
      await load(); show(null); onIssued();
    } catch (failure) { setError(failure.message); }
    setBusy(false);
  }
  async function undo() {
    const issued = person.certificates.length;
    if (!await confirmAction({ title: `Undo the graduation of ${person.name}?`, confirm: 'Restore student', list: person.returns,
      message: `They become an active student again${person.returns.length ? ' and get back what is listed here, as it was that day' : ''}.${issued ? ` ${count(issued, 'certificate')} stay${issued === 1 ? 's' : ''} saved and will be listed again if they graduate later.` : ''}${person.complete ? '' : ' This graduation is from before full copies were kept: check their contact details, notes and extra head permissions afterwards.'}` })) return;
    setBusy(true); setError('');
    try { const { notes } = await api(`${API}/${id}`, { method: 'DELETE', headers: { 'X-Miu-Silent': '1' } }); toast(`${person.name} is an active student again`); onUndone(notes.length ? [`${person.name} is an active student again.`, ...notes].join(' ') : ''); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  const problem = error && <p className="certificate-error" role="alert">{error}</p>;
  if (!person) return <ui.Dialog title="Graduate" onClose={onClose}>{problem || <p className="sa-note" role="status">Loading the graduate…</p>}</ui.Dialog>;
  if (view) {
    const url = view === 'new' ? `${API}/${id}/certificate-preview` : `${API}/certificates/${view.id}/file`;
    return <ui.Dialog key="certificate" title={view === 'new' ? 'Certificate preview' : `Certificate of ${shortDate(view.issuedAt)}`} note={person.name} onClose={onClose} footer={<>
      <ui.Button onClick={() => show(null)}>Student profile</ui.Button>
      {view === 'new' ? <ui.Button kind="primary" icon="download" busy={busy} disabled={!ready} onClick={issue}>Generate and download PDF</ui.Button>
        : <ui.Button kind="primary" icon="download" onClick={() => download(url)}>Download PDF</ui.Button>}
    </>}>{problem}<PdfPage url={url} label={`Certificate of ${person.name}`} onReady={() => setReady(true)} /></ui.Dialog>;
  }
  const clubs = new Set(person.memberships.map(item => item.club));
  return <ui.Dialog key="profile" title={person.name} note={words('Graduate', `since ${shortDate(person.graduatedAt)}`)} onClose={onClose} footer={<>
    {ui.canUndo && <ui.Button kind="danger" className="is-start" busy={busy} onClick={undo}>Undo graduation</ui.Button>}
    <ui.Button kind="primary" icon="badgeCheck" onClick={() => show('new')}>Generate Certificate</ui.Button></>}>
    {problem}
    <ui.Stats items={[{ icon: 'calendarCheck', label: 'Activities', value: number(person.activities) }, { icon: 'users', label: 'Clubs', value: number(clubs.size) }, { icon: 'badgeCheck', label: 'Certificates', value: number(person.certificates.length) }]} />
    <ui.Details items={[['MIU ID', person.universityId], ['Email', person.email], ['Major', person.major], ['Phone', person.phone], ['Marked as graduated by', person.graduatedBy]]} />
    <ui.Heading>Roles held at graduation</ui.Heading>
    {person.roles.length ? <ui.Lines items={person.roles.map((item, index) => ({ key: index, title: words(item.role, item.committee), note: words(item.club, `Until ${shortDate(person.graduatedAt)}`) }))} /> : <p className="sa-note">No club role at graduation.</p>}
    <ui.Heading>Clubs and committees</ui.Heading>
    {person.memberships.length ? <ui.Lines items={person.memberships.map((item, index) => ({ key: index, title: item.club, note: words(item.position, item.committee, period(item)) }))} /> : <p className="sa-note">No club membership is recorded.</p>}
    <ui.Heading>{`Activities and attendance (${number(person.activities)})`}</ui.Heading>
    {person.events.length ? <ui.Lines items={person.events.map((event, index) => ({ key: index, title: event.title, note: words(event.club, event.type, event.date || 'No date', event.role, event.stayed && `Time stayed: ${event.stayed}`), status: event.status, good: event.status === 'Approved' }))} />
      : <p className="sa-note">No attendance is recorded.</p>}
    <ui.Heading>Certificate history</ui.Heading>
    {person.certificates.length ? <ui.Lines items={person.certificates.map(item => ({ key: item.id, title: shortDate(item.issuedAt), note: words(count(item.activityCount, 'activity', 'activities'), `Generated by ${item.issuedBy}`),
      action: <ui.Button small icon="eye" aria-label={`Open the certificate of ${shortDate(item.issuedAt)}`} onClick={() => show(item)}>Open</ui.Button> }))} /> : <p className="sa-note">No certificate was generated yet.</p>}
  </ui.Dialog>;
}

// Majors, then the years students of that major entered the university, then the graduates of both.
const NO_MAJOR = 'No major recorded', NO_BATCH = 'No MIU ID';
const majorOf = graduate => graduate.major || NO_MAJOR, batchOf = graduate => graduate.batch || NO_BATCH;
const Choices = ({ label, items, onChoose }) => <div className="sa-stats graduate-choices" role="group" aria-label={label}>
  {items.map(({ name, graduates }) => <button key={name} type="button" className="sa-stat" onClick={() => onChoose(name)}><strong>{name}</strong><span>{graduates ? count(graduates, 'graduate') : 'No graduates yet'}</span></button>)}
</div>;
function Browse({ ui, graduates, majors, onOpen }) {
  const [major, setMajor] = useState(''), [batch, setBatch] = useState('');
  const go = (nextMajor = '', nextBatch = '') => { ui.clearList?.(); setMajor(nextMajor); setBatch(nextBatch); };
  const inMajor = graduates.filter(graduate => majorOf(graduate) === major), choices = (names, rows, read) => [...new Set([...names, ...rows.map(read)])].sort().map(name => ({ name, graduates: rows.filter(row => read(row) === name).length }));
  return <>
    {major && <nav className="graduate-path" aria-label="Major and batch">
      <ui.Button small onClick={() => go()}>All majors</ui.Button>
      {batch && <ui.Button small onClick={() => go(major)}>{`Batches of ${major}`}</ui.Button>}
    </nav>}
    <ui.Heading>{!major ? 'Choose a major' : !batch ? `${major}: choose a batch` : `${major}, ${batch === NO_BATCH ? batch : `batch ${batch}`}`}</ui.Heading>
    {!major ? <Choices label="Majors" items={choices(majors.map(item => item.name), graduates, majorOf)} onChoose={name => go(name)} />
      : !batch ? <><p className="sa-note">The batch is the year students entered the university, from their MIU ID.</p>
        <Choices label="Batches" items={choices(majors.find(item => item.name === major)?.batches || [], inMajor, batchOf).sort((a, b) => (a.name === NO_BATCH) - (b.name === NO_BATCH) || b.name.localeCompare(a.name))} onChoose={name => go(major, name)} /></>
      : <ui.GraduateList graduates={inMajor.filter(graduate => batchOf(graduate) === batch)} onOpen={onOpen} />}
  </>;
}

export function GraduateStudents({ ui }) {
  const [data, setData] = useState(null), [notice, setNotice] = useState(''), [error, setError] = useState(''), [section, setSection] = useState('students'), [adding, setAdding] = useState(false), [openId, setOpenId] = useState('');
  const run = useRef(0);
  const load = useCallback(async () => {
    const current = ++run.current;
    try { const loaded = await api(API); if (current === run.current) { setData(loaded); setError(''); } }
    catch (failure) { if (current === run.current) setError(failure.message); }
  }, []);
  // The refresh buttons of both kinds of dashboard, and new data on the Admin dashboard.
  useEffect(() => {
    const again = () => void load(), names = ['admin:reload', 'dashboard:refresh'];
    again();
    names.forEach(name => window.addEventListener(name, again));
    const stop = window.adminDashboardData?.watch(({ keys, local }) => { if (!local && keys.includes('graduates')) again(); }); // local: this page's own saves, without keys
    return () => { run.current++; names.forEach(name => window.removeEventListener(name, again)); stop?.(); };
  }, [load]);
  const template = section === 'template';
  return <div className="sa-panel">
    <ui.Actions>
      <ui.Button icon={template ? 'back' : 'badgeCheck'} onClick={() => setSection(template ? 'students' : 'template')}>{template ? 'All graduates' : 'Manage Certificate Template'}</ui.Button>
      {!template && <ui.Button kind="primary" icon="cap" onClick={() => setAdding(true)}>Mark a student as graduated</ui.Button>}
    </ui.Actions>
    {template ? <ui.Panel title="Manage Certificate Template"><CertificateTemplates ui={ui} /></ui.Panel> : <>
      {error && <p className="certificate-error" role="alert">{error}</p>}
      {notice && <p className="certificate-notice" role="status">{notice}</p>}
      {!data ? !error && <p className="sa-note" role="status">Loading graduates…</p> : <Browse ui={ui} {...data} onOpen={graduate => { setNotice(''); setOpenId(graduate.id); }} />}
    </>}
    {adding && <MarkGraduated ui={ui} onClose={() => setAdding(false)} onDone={id => { setAdding(false); setOpenId(id); void load(); }} />}
    {openId && <Profile key={openId} ui={ui} id={openId} onClose={() => setOpenId('')} onIssued={load} onUndone={message => { setOpenId(''); setNotice(message); void load(); }} />}
  </div>;
}

export const EMPTY_TEXT = 'Students of this major and batch appear here after they are marked as graduated.';
export const searchable = graduate => [graduate.name, graduate.universityId];
// value: "name" for A to Z, "-name" for Z to A.
export const NameOrder = ({ value, onChange }) => <select aria-label="Sort by name" value={value} onChange={event => onChange(event.target.value)}>
  {!/^-?name$/.test(value) && <option value={value}>Sorted by a column</option>}<option value="name">Name: A to Z</option><option value="-name">Name: Z to A</option></select>;
