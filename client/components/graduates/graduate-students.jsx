// Graduate Students, the same page on the Admin, PR and Dean dashboards. `ui` holds the dashboard's own buttons, list,
// popup and lines (staff-ui.jsx here, admin/admin-graduates.jsx), so it looks like the rest of each dashboard.
import { useCallback, useEffect, useRef, useState } from 'react';
import { count, number, shortDate } from '../../lib/admin-api.mjs';
import { api } from '../../lib/helpers.js';
import { save } from '../../views/pages/report-downloads.jsx';
import { confirmAction } from '../shared/site-dialog.jsx';
import { CertificateTemplates } from './certificate-template.jsx';
import { download, PdfPage } from './pdf-page.jsx';

const API = '/api/graduates';
const post = (url, body = {}) =>
  api(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Miu-Silent': '1' }, body: JSON.stringify(body) });
const words = (...parts) => parts.filter(Boolean).join(' · ');
const toast = title => window.showSavedToast?.({ title });

const Check = ({ some = false, ...props }) => (
  <input
    type="checkbox"
    className="graduate-check"
    ref={input => {
      if (input) input.indeterminate = some;
    }}
    {...props}
  />
);

function MarkGraduated({ ui, onClose, onDone }) {
  const [data, setData] = useState(null),
    [chosen, setChosen] = useState(() => new Set()),
    [state, setState] = useState({ busy: '', progress: '', error: '' });
  useEffect(() => {
    api(`${API}/students`).then(setData, error => setState({ busy: '', error: error.message }));
  }, []);
  const picked = data?.students.filter(student => chosen.has(student.email)) || [];
  const choose = (students, on) =>
    setChosen(current => {
      const next = new Set(current);
      for (const { email } of students)
        if (on) next.add(email);
        else next.delete(email);
      return next;
    });
  // One student, or all the chosen ones: each is saved by itself, so one that is refused does not stop the others.
  async function mark(students) {
    const [first] = students,
      one = students.length === 1,
      who = one ? first.name : count(students.length, 'student');
    const ends = one
      ? [...first.roles, ...first.clubs.map(club => `Member of ${club}`), ...first.applications.map(club => `Application to ${club}`)]
      : students.filter(student => student.roles.length).map(student => `${student.name}: ${student.roles.join('; ')}`);
    const ending = !one
      ? `Their club memberships and applications end now${ends.length ? ', and the club roles listed here' : ''}. `
      : ends.length
        ? 'These club roles, memberships and applications end now. '
        : '';
    if (
      !(await confirmAction({
        title: `Mark ${who} as graduated?`,
        danger: true,
        confirm: 'Mark as graduated',
        list: ends,
        message: `${ending}The ${one ? 'account' : 'accounts'}, events and attendance stay saved.`
      }))
    )
      return;
    const done = [],
      failed = [];
    for (const [index, student] of students.entries()) {
      setState({ busy: student.email, progress: one ? '' : `Marking ${index + 1} of ${students.length}…`, error: '' });
      try {
        done.push(await post(API, { email: student.email }));
      } catch (error) {
        failed.push({ name: student.name, message: error.message });
      }
    }
    if (!done.length) return setState({ busy: '', error: failed[0].message });
    toast(one ? `${done[0].name} is now a graduate` : `${count(done.length, 'student')} marked as graduated`);
    if (one) onDone(done[0].id);
    else
      onDone(
        '',
        [
          `${count(done.length, 'student')} marked as graduated.`,
          ...failed.map(({ name, message }) => `${name} was not marked: ${message}`)
        ].join(' ')
      );
  }
  const busy = Boolean(state.busy);
  return (
    <ui.Dialog
      title="Mark a student as graduated"
      onClose={onClose}
      footer={
        (picked.length > 0 || state.progress) && (
          <ui.Button kind="primary" icon="cap" busy={busy} onClick={() => mark(picked)}>
            {state.progress || `Mark ${count(picked.length, 'student')} as graduated`}
          </ui.Button>
        )
      }
    >
      {state.error && (
        <p className="certificate-error" role="alert">
          {state.error}
        </p>
      )}
      {!data ? (
        !state.error && (
          <p className="sa-note" role="status">
            Loading students…
          </p>
        )
      ) : (
        <ByMajorAndBatch
          ui={ui}
          goBack
          people={data.students}
          majors={data.majors}
          describe={total => (total ? count(total, 'student') : 'No students')}
          empty="No students to mark as graduated in this major."
          onMove={() => setChosen(new Set())}
        >
          {students => (
            <>
              <label className="graduate-all">
                <Check
                  checked={picked.length === students.length}
                  some={picked.length > 0 && picked.length < students.length}
                  disabled={busy}
                  onChange={event => choose(students, event.target.checked)}
                />
                {`Select all (${number(students.length)})`}
              </label>
              <ui.Lines
                items={students.map(student => ({
                  key: student.email,
                  title: student.name,
                  note: words(student.universityId, student.typedMajor, student.clubs.join(', ') || 'No club'),
                  check: (
                    <Check
                      aria-label={`Select ${student.name}`}
                      checked={chosen.has(student.email)}
                      disabled={busy}
                      onChange={event => choose([student], event.target.checked)}
                    />
                  ),
                  action: (
                    <ui.Button
                      small
                      busy={state.busy === student.email}
                      disabled={busy}
                      aria-label={`Mark ${student.name} as graduated`}
                      onClick={() => mark([student])}
                    >
                      Mark as graduated
                    </ui.Button>
                  )
                }))}
              />
            </>
          )}
        </ByMajorAndBatch>
      )}
    </ui.Dialog>
  );
}

function DownloadEvents({ ui, onClose, onDone }) {
  const [all, setAll] = useState(true),
    [days, setDays] = useState({ start: '', end: '' }),
    [state, setState] = useState({ busy: false, error: '' });
  async function download() {
    if (!all && !(days.start && days.end)) return setState({ busy: false, error: 'Choose the first and the last day.' });
    setState({ busy: true, error: '' });
    try {
      onDone(
        (await save(`/all-events.xlsx${all ? '' : `?${new URLSearchParams(days)}`}`))
          ? 'The Excel file was downloaded. Nobody has checked in at these events yet.'
          : 'The Excel file was downloaded.'
      );
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  const day = (name, limits) => (
    <input
      type="date"
      data-no-presets="true"
      {...limits}
      value={days[name]}
      onChange={event => setDays({ ...days, [name]: event.target.value })}
    />
  );
  return (
    <ui.Dialog
      side={false}
      wide={false}
      title="Download events (Excel)"
      onClose={onClose}
      footer={
        <ui.Button kind="primary" icon="download" busy={state.busy} onClick={download}>
          {state.busy ? 'Preparing Excel…' : 'Download Excel'}
        </ui.Button>
      }
    >
      {state.error && (
        <p className="certificate-error" role="alert">
          {state.error}
        </p>
      )}
      <div className="graduate-days">
        <ui.Field label="Events">
          <select
            value={all ? 'all' : 'days'}
            onChange={event => {
              setAll(event.target.value === 'all');
              setState({ busy: false, error: '' });
            }}
          >
            <option value="all">All events</option>
            <option value="days">Choose days</option>
          </select>
        </ui.Field>
        {!all && (
          <>
            <ui.Field label="From">{day('start', { max: days.end || undefined })}</ui.Field>
            <ui.Field label="To">{day('end', { min: days.start || undefined })}</ui.Field>
          </>
        )}
      </div>
    </ui.Dialog>
  );
}

export const RECEIVED = 'Certificate received';
export const NO_ACTIVITIES = 'No activities';
const PLAIN = 'The certificate is printed without events, organized events or rank.';
const period = ({ from, to, current }) =>
  current
    ? words(from && `Since ${shortDate(from)}`, 'Member now')
    : from && to
      ? `${shortDate(from)} to ${shortDate(to)}`
      : to
        ? `Until ${shortDate(to)}`
        : from
          ? `Since ${shortDate(from)}`
          : 'Dates not recorded';

function Profile({ ui, id, onClose, onIssued, onUndone }) {
  const [person, setPerson] = useState(null),
    [error, setError] = useState(''),
    [view, setView] = useState(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [sentTo, setSentTo] = useState('');
  const load = useCallback(async () => {
    try {
      setPerson(await api(`${API}/${id}`));
    } catch (failure) {
      setError(failure.message);
    }
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  const show = next => {
    setError('');
    setSentTo('');
    setReady(false);
    setView(next);
  };
  const latest = person?.certificates[0]; // newest first
  async function issueAgain() {
    if (
      await confirmAction({
        title: `Issue a new certificate for ${person.name}?`,
        confirm: 'Continue to preview',
        message: `They already received a certificate on ${shortDate(latest.issuedAt)}. The new one uses their information and the active design as they are now. The earlier one stays in the history.`
      })
    )
      show('new');
  }
  // A graduate without any activity: whoever gives them the certificate is asked first.
  const knowsItIsEmpty = (activities, confirm) =>
    activities > 0 || confirmAction({ title: `${person.name} has no activities`, confirm, message: PLAIN });
  async function issue() {
    if (!(await knowsItIsEmpty(person.activities, 'Generate anyway'))) return;
    setBusy(true);
    setError('');
    try {
      const { certificate } = await post(`${API}/${id}/certificates`, { again: Boolean(latest) });
      download(`${API}/certificates/${certificate.id}/file`);
      toast('Certificate generated and saved in the history');
      await load();
      show(null);
      onIssued();
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  }
  // The certificate goes to the graduate's own email, as a PDF. The answer is written in the popup.
  async function email(certificate) {
    const empty = !certificate.activityCount;
    if (
      !(await confirmAction({
        title: empty ? `${person.name} has no activities` : `Email the certificate to ${person.name}?`,
        confirm: empty ? 'Send anyway' : 'Send email',
        message: `${empty ? `${PLAIN} ` : ''}It is sent as a PDF to ${person.email}.`
      }))
    )
      return;
    setBusy(true);
    setError('');
    setSentTo('');
    try {
      const { email: to } = await post(`${API}/certificates/${certificate.id}/email`);
      setSentTo(to);
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  }
  async function undo() {
    const issued = person.certificates.length;
    if (
      !(await confirmAction({
        title: `Undo the graduation of ${person.name}?`,
        confirm: 'Restore student',
        list: person.returns,
        message: `They become an active student again${person.returns.length ? ' and get back what is listed here, as it was that day' : ''}.${issued ? ` ${count(issued, 'certificate')} stay${issued === 1 ? 's' : ''} saved and will be listed again if they graduate later.` : ''}${person.complete ? '' : ' This graduation is from before full copies were kept: check their contact details, notes and extra head permissions afterwards.'}`
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { notes } = await api(`${API}/${id}`, { method: 'DELETE', headers: { 'X-Miu-Silent': '1' } });
      toast(`${person.name} is an active student again`);
      onUndone(notes.length ? [`${person.name} is an active student again.`, ...notes].join(' ') : '');
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }
  const problem = error && (
    <p className="certificate-error" role="alert">
      {error}
    </p>
  );
  if (!person)
    return (
      <ui.Dialog title="Graduate" onClose={onClose}>
        {problem || (
          <p className="sa-note" role="status">
            Loading the graduate…
          </p>
        )}
      </ui.Dialog>
    );
  if (view) {
    const url = view === 'new' ? `${API}/${id}/certificate-preview` : `${API}/certificates/${view.id}/file`;
    return (
      <ui.Dialog
        key="certificate"
        title={view === 'new' ? 'Certificate preview' : `Certificate of ${shortDate(view.issuedAt)}`}
        note={person.name}
        onClose={onClose}
        footer={
          <>
            <ui.Button onClick={() => show(null)}>Student profile</ui.Button>
            {view === 'new' ? (
              <ui.Button kind="primary" icon="download" busy={busy} disabled={!ready} onClick={issue}>
                Generate and download PDF
              </ui.Button>
            ) : (
              <>
                <ui.Button icon="mail" busy={busy} onClick={() => email(view)}>
                  Send by email
                </ui.Button>
                <ui.Button
                  kind="primary"
                  icon="download"
                  onClick={async () => {
                    if (await knowsItIsEmpty(view.activityCount, 'Download anyway')) download(url);
                  }}
                >
                  Download PDF
                </ui.Button>
              </>
            )}
          </>
        }
      >
        {problem}
        {sentTo && <p className="certificate-notice" role="status">{`Certificate sent to ${sentTo}`}</p>}
        <PdfPage url={url} label={`Certificate of ${person.name}`} onReady={() => setReady(true)} />
      </ui.Dialog>
    );
  }
  const clubs = new Set(person.memberships.map(item => item.club));
  return (
    <ui.Dialog
      key="profile"
      title={person.name}
      note={latest ? words('Alumni', RECEIVED, shortDate(latest.issuedAt)) : words('Graduate', `since ${shortDate(person.graduatedAt)}`)}
      onClose={onClose}
      footer={
        <>
          <ui.Button kind="danger" className="is-start" busy={busy} onClick={undo}>
            Undo graduation
          </ui.Button>
          {latest ? (
            <>
              <ui.Button busy={busy} onClick={issueAgain}>
                Issue a new certificate
              </ui.Button>
              <ui.Button kind="primary" icon="badgeCheck" onClick={() => show(latest)}>
                Open certificate
              </ui.Button>
            </>
          ) : (
            <ui.Button kind="primary" icon="badgeCheck" onClick={() => show('new')}>
              Generate certificate
            </ui.Button>
          )}
        </>
      }
    >
      {problem}
      {!person.activities && <p className="certificate-notice">{`${NO_ACTIVITIES}. ${PLAIN}`}</p>}
      <ui.Stats
        items={[
          { icon: 'calendarCheck', label: 'Activities', value: number(person.activities) },
          { icon: 'users', label: 'Clubs', value: number(clubs.size) },
          { icon: 'badgeCheck', label: 'Certificates', value: number(person.certificates.length) }
        ]}
      />
      <ui.Details
        items={[
          ['MIU ID', person.universityId],
          ['Email', person.email],
          ['Major', person.major],
          ['Phone', person.phone],
          ['Marked as graduated by', person.graduatedBy]
        ]}
      />
      <ui.Heading>Roles held at graduation</ui.Heading>
      {person.roles.length ? (
        <ui.Lines
          items={person.roles.map((item, index) => ({
            key: index,
            title: words(item.role, item.committee),
            note: words(item.club, `Until ${shortDate(person.graduatedAt)}`)
          }))}
        />
      ) : (
        <p className="sa-note">No club role at graduation.</p>
      )}
      <ui.Heading>Clubs and committees</ui.Heading>
      {person.memberships.length ? (
        <ui.Lines
          items={person.memberships.map((item, index) => ({
            key: index,
            title: item.club,
            note: words(item.position, item.committee, period(item))
          }))}
        />
      ) : (
        <p className="sa-note">No club membership is recorded.</p>
      )}
      <ui.Heading>{`Activities and attendance (${number(person.activities)})`}</ui.Heading>
      {person.events.length ? (
        <ui.Lines
          items={person.events.map((event, index) => ({
            key: index,
            title: event.title,
            note: words(event.club, event.type, event.date || 'No date', event.role, event.stayed && `Time stayed: ${event.stayed}`),
            status: event.status,
            good: event.status === 'Approved'
          }))}
        />
      ) : (
        <p className="sa-note">No attendance is recorded.</p>
      )}
      <ui.Heading>Certificate history</ui.Heading>
      {person.certificates.length ? (
        <ui.Lines
          items={person.certificates.map(item => ({
            key: item.id,
            title: shortDate(item.issuedAt),
            note: words(count(item.activityCount, 'activity', 'activities'), `Generated by ${item.issuedBy}`),
            action: (
              <ui.Button small icon="eye" aria-label={`Open the certificate of ${shortDate(item.issuedAt)}`} onClick={() => show(item)}>
                Open
              </ui.Button>
            )
          }))}
        />
      ) : (
        <p className="sa-note">No certificate was generated yet.</p>
      )}
    </ui.Dialog>
  );
}

// Majors, then the years students of that major entered the university, then `children` with the people of both.
const NO_MAJOR = 'No major recorded',
  NO_BATCH = 'No MIU ID';
const majorOf = person => person.major || NO_MAJOR,
  batchOf = person => person.batch || NO_BATCH;
const Choices = ({ label, items, describe, onChoose }) => (
  <div className="sa-stats graduate-choices" role="group" aria-label={label}>
    {items.map(({ name, total }) => (
      <button key={name} type="button" className="sa-stat" onClick={() => onChoose(name)}>
        <strong>{name}</strong>
        <span>{describe(total)}</span>
      </button>
    ))}
  </div>
);
function ByMajorAndBatch({ ui, people, majors, describe, empty, goBack, onMove, children }) {
  const [major, setMajor] = useState(''),
    [batch, setBatch] = useState('');
  const go = (nextMajor = '', nextBatch = '') => {
    onMove?.();
    setMajor(nextMajor);
    setBatch(nextBatch);
  };
  const inMajor = people.filter(person => majorOf(person) === major),
    choices = (names, rows, read) =>
      [...new Set([...names, ...rows.map(read)])].sort().map(name => ({ name, total: rows.filter(row => read(row) === name).length }));
  const batches = choices(majors.find(item => item.name === major)?.batches || [], inMajor, batchOf).sort(
    (a, b) => (a.name === NO_BATCH) - (b.name === NO_BATCH) || b.name.localeCompare(a.name)
  );
  return (
    <>
      {major && (
        <nav className="graduate-path" aria-label="Major and batch">
          {/* Not "Back": layout.js sends every button that starts with it to the previous page. */}
          {goBack && (
            <ui.Button small icon="back" onClick={() => go(batch && major)}>
              Go back
            </ui.Button>
          )}
          <button type="button" className="graduate-crumb" onClick={() => go()}>
            All majors
          </button>
          {batch && (
            <button type="button" className="graduate-crumb" aria-label={`Batches of ${major}`} onClick={() => go(major)}>
              {major}
            </button>
          )}
        </nav>
      )}
      <ui.Heading>
        {!major ? 'Choose a major' : !batch ? `${major}: choose a batch` : batch === NO_BATCH ? batch : `Batch ${batch}`}
      </ui.Heading>
      {!major ? (
        <Choices
          label="Majors"
          items={choices(
            majors.map(item => item.name),
            people,
            majorOf
          )}
          describe={describe}
          onChoose={name => go(name)}
        />
      ) : !batch ? (
        !batches.length && empty ? (
          <p className="sa-note">{empty}</p>
        ) : (
          <>
            <p className="sa-note">The batch is the year students entered the university, from their MIU ID.</p>
            <Choices label="Batches" items={batches} describe={describe} onChoose={name => go(major, name)} />
          </>
        )
      ) : (
        children(inMajor.filter(person => batchOf(person) === batch))
      )}
    </>
  );
}

export function GraduateStudents({ ui }) {
  const [data, setData] = useState(null),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [section, setSection] = useState('students'),
    [adding, setAdding] = useState(false),
    [exporting, setExporting] = useState(false),
    [openId, setOpenId] = useState('');
  const run = useRef(0);
  const load = useCallback(async () => {
    const current = ++run.current;
    try {
      const loaded = await api(API);
      if (current === run.current) {
        setData(loaded);
        setError('');
      }
    } catch (failure) {
      if (current === run.current) setError(failure.message);
    }
  }, []);
  // The refresh buttons of both kinds of dashboard, and new data on the Admin dashboard.
  useEffect(() => {
    const again = () => void load(),
      names = ['admin:reload', 'dashboard:refresh'];
    again();
    names.forEach(name => window.addEventListener(name, again));
    const stop = window.adminDashboardData?.watch(({ keys, local }) => {
      if (!local && keys.includes('graduates')) again();
    }); // local: this page's own saves, without keys
    return () => {
      run.current++;
      names.forEach(name => window.removeEventListener(name, again));
      stop?.();
    };
  }, [load]);
  const template = section === 'template';
  return (
    <div className="sa-panel">
      <ui.Actions>
        <ui.Button icon={template ? 'back' : 'badgeCheck'} onClick={() => setSection(template ? 'students' : 'template')}>
          {template ? 'All graduates' : 'Manage certificate template'}
        </ui.Button>
        {!template && (
          <ui.Button icon="download" onClick={() => setExporting(true)}>
            Download events (Excel)
          </ui.Button>
        )}
        {!template && (
          <ui.Button kind="primary" icon="cap" onClick={() => setAdding(true)}>
            Mark a student as graduated
          </ui.Button>
        )}
      </ui.Actions>
      {template ? (
        <ui.Panel title="Manage certificate template">
          <CertificateTemplates ui={ui} />
        </ui.Panel>
      ) : (
        <>
          {error && (
            <p className="certificate-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="certificate-notice" role="status">
              {notice}
            </p>
          )}
          {!data ? (
            !error && (
              <p className="sa-note" role="status">
                Loading graduates…
              </p>
            )
          ) : (
            <ByMajorAndBatch
              ui={ui}
              people={data.graduates}
              majors={data.majors}
              describe={total => (total ? count(total, 'graduate') : 'No graduates yet')}
              onMove={ui.clearList}
            >
              {graduates => (
                <ui.GraduateList
                  graduates={graduates}
                  onOpen={graduate => {
                    setNotice('');
                    setOpenId(graduate.id);
                  }}
                />
              )}
            </ByMajorAndBatch>
          )}
        </>
      )}
      {exporting && (
        <DownloadEvents
          ui={ui}
          onClose={() => setExporting(false)}
          onDone={message => {
            setExporting(false);
            setNotice(message);
          }}
        />
      )}
      {adding && (
        <MarkGraduated
          ui={ui}
          onClose={() => setAdding(false)}
          onDone={(id, message = '') => {
            setAdding(false);
            setNotice(message);
            setOpenId(id);
            void load();
          }}
        />
      )}
      {openId && (
        <Profile
          key={openId}
          ui={ui}
          id={openId}
          onClose={() => setOpenId('')}
          onIssued={load}
          onUndone={message => {
            setOpenId('');
            setNotice(message);
            void load();
          }}
        />
      )}
    </div>
  );
}

export const EMPTY_TEXT = 'Students of this major and batch appear here after they are marked as graduated.';
export const searchable = graduate => [graduate.name, graduate.universityId];
// value: "name" for A to Z, "-name" for Z to A.
export const NameOrder = ({ value, onChange }) => (
  <select aria-label="Sort by name" value={value} onChange={event => onChange(event.target.value)}>
    {!/^-?name$/.test(value) && <option value={value}>Sorted by a column</option>}
    <option value="name">Name: A to Z</option>
    <option value="-name">Name: Z to A</option>
  </select>
);
