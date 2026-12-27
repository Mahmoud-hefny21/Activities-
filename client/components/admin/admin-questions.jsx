// Application questions of the admin dashboard: what each club asks its applicants.
import { useMemo, useRef, useState } from 'react';
import { count, request, saveClub, smallImage, toast } from '../../lib/admin-api.mjs';
import { committeesUrl } from './admin-committees.jsx';
import { Button, DataList, Dialog, Empty, Field, Loaded, RowTitle, useAddress, useData, useSave } from './admin-ui.jsx';

const TYPES = { text: 'Short answer', textarea: 'Long answer', select: 'One choice from a list' };
const LIMIT = 12,
  sameCommittee = (a, b) =>
    String(a || '')
      .trim()
      .toLowerCase() ===
    String(b || '')
      .trim()
      .toLowerCase();

export function Questions() {
  const clubs = useData('/api/clubs?media=links', ['application-forms', 'clubs']);
  const [address, setAddress] = useAddress({ club: '' });
  const open = club => setAddress({ club: String(club.id) });
  return (
    <Loaded sources={[clubs]}>
      {list => {
        const chosen = list.find(club => String(club.id) === address.club);
        return (
          <>
            <DataList
              rows={list}
              noun={['club']}
              searchLabel="Search clubs or questions"
              search={club => [club.name, club.category, ...(club.applicationFields || []).map(field => field.label)]}
              sort="name"
              onOpen={open}
              columns={[
                {
                  key: 'name',
                  label: 'Club',
                  sort: club => club.name,
                  text: club => club.name,
                  cell: club => (
                    <RowTitle
                      avatar
                      title={club.name}
                      image={club.image && smallImage(club.image, 96)}
                      note={club.category}
                      onClick={() => open(club)}
                    />
                  )
                },
                {
                  key: 'questions',
                  label: 'Own questions',
                  sort: club => (club.applicationFields || []).length,
                  cell: club =>
                    (club.applicationFields || []).length ? (
                      <span title={club.applicationFields.map(field => field.label).join('\n')}>
                        {count(club.applicationFields.length, 'question')}
                      </span>
                    ) : (
                      <span className="ad-quiet">Standard form only</span>
                    )
                }
              ]}
              filters={[
                {
                  key: 'has',
                  label: 'Questions',
                  tabs: true,
                  options: [
                    { value: 'own', label: 'With own questions' },
                    { value: 'none', label: 'Standard form' }
                  ],
                  test: (club, value) => Boolean(club.applicationFields?.length) === (value === 'own')
                }
              ]}
              actions={club => (
                <Button small icon="edit" onClick={() => open(club)}>
                  Edit questions
                </Button>
              )}
            />
            {chosen && (
              <QuestionEditor key={chosen.id} club={chosen} clubs={list} onClose={() => setAddress({ club: '' })} onSaved={clubs.reload} />
            )}
          </>
        );
      }}
    </Loaded>
  );
}

function QuestionEditor({ club, clubs, onClose, onSaved }) {
  const load = useMemo(
    () => async () => {
      const [details, committees] = await Promise.all([request(`/api/admin/dashboard-clubs/${club.id}`), request(committeesUrl(club.id))]);
      return { details, committees: committees.map(item => item.committee) };
    },
    [club.id]
  );
  const source = useData(load),
    { busy, error, save } = useSave();
  return (
    <Dialog
      side
      wide
      title={`Questions of ${club.name}`}
      note="Asked after the standard fields."
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <Button href={`/?club=${club.id}`} icon="external" className="is-start">
            View the club page
          </Button>
          <Button kind="primary" type="submit" form="questionsForm" busy={busy} disabled={!source.data}>
            Save questions
          </Button>
        </>
      }
    >
      <Loaded sources={[source]}>
        {({ details, committees }) => (
          <QuestionForm
            club={club}
            clubs={clubs}
            details={details}
            committees={committees}
            save={save}
            onDone={() => {
              onClose();
              void onSaved();
            }}
          />
        )}
      </Loaded>
    </Dialog>
  );
}

let lastKey = 0;
const withId = field => ({
  type: 'text',
  required: false,
  committee: '',
  label: '',
  ...field,
  options: (field.options || []).join('\n'),
  id: ++lastKey
});
const newKey = () => `question_${Date.now()}_${++lastKey}`;
function QuestionForm({ club, clubs, details, committees, save, onDone }) {
  const [rows, setRows] = useState(() => (details.applicationFields || []).map(withId));
  const form = useRef(null);
  const scopes = [...new Set([...committees, ...rows.map(row => row.committee).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const sources = clubs.filter(item => item.id !== club.id && item.applicationFields?.length);
  const change = next => {
    form.current.dataset.miuDirty = 'true';
    setRows(next);
  };
  const edit = (id, patch) => change(rows.map(row => (row.id === id ? { ...row, ...patch } : row)));
  const shift = (index, by) => {
    const next = [...rows];
    next.splice(index + by, 0, ...next.splice(index, 1));
    change(next);
  };
  const add = fields => change([...rows, ...fields.map(field => withId({ ...field, key: newKey() }))]);
  const submit = event =>
    save(async element => {
      const applicationFields = rows.map(({ key, label, type, required, options, committee }, index) => {
        const choices =
          type === 'select'
            ? options
                .split('\n')
                .map(option => option.trim())
                .filter(Boolean)
            : [];
        if (!label.trim()) throw new Error(`Write the text of question ${index + 1}.`);
        if (type === 'select' && (choices.length < 2 || choices.length > 20))
          throw new Error(`Question ${index + 1} needs 2 to 20 choices, one on each line.`);
        if (new Set(choices.map(option => option.toLowerCase())).size !== choices.length)
          throw new Error(`Question ${index + 1} has the same choice twice.`);
        if (choices.some(option => option.length > 100))
          throw new Error(`Keep every choice of question ${index + 1} within 100 characters.`);
        return { key, label: label.trim(), type, required, options: choices, committee: committee || '' };
      });
      for (const scope of ['', ...scopes])
        if (applicationFields.filter(field => sameCommittee(field.committee, scope)).length > LIMIT)
          throw new Error(`Keep up to ${LIMIT} questions for ${scope || 'every applicant'}.`);
      await saveClub(club.id, { applicationIntro: element.elements.applicationIntro.value.trim(), applicationFields });
      element.dataset.miuDirty = 'false';
      onDone();
      toast(`Questions of ${club.name} saved`);
    }, event);
  return (
    <form id="questionsForm" ref={form} className="ad-form" onSubmit={submit}>
      <Field wide optional label="Introduction" hint="Shown above the form">
        <textarea name="applicationIntro" defaultValue={details.applicationIntro} maxLength="240" rows="2" />
      </Field>
      {rows.length === 0 && (
        <div className="is-wide">
          <Empty icon="form" title="Only the standard form">
            Standard fields are already asked.
          </Empty>
        </div>
      )}
      <ol className="ad-questions is-wide">
        {rows.map((row, index) => (
          <li key={row.id}>
            <header>
              <strong>Question {index + 1}</strong>
              <Button
                kind="quiet"
                small
                icon="up"
                aria-label={`Move question ${index + 1} up`}
                title="Move up"
                disabled={index === 0}
                onClick={() => shift(index, -1)}
              />
              <Button
                kind="quiet"
                small
                icon="down"
                aria-label={`Move question ${index + 1} down`}
                title="Move down"
                disabled={index === rows.length - 1}
                onClick={() => shift(index, 1)}
              />
              <Button
                kind="quiet"
                small
                icon="copy"
                aria-label={`Copy question ${index + 1}`}
                title="Copy"
                onClick={() => add([{ ...row, options: row.options.split('\n') }])}
              />
              <Button
                kind="quiet"
                small
                icon="trash"
                aria-label={`Remove question ${index + 1}`}
                title="Remove"
                onClick={() => change(rows.filter(item => item !== row))}
              />
            </header>
            <Field wide label="Question">
              <input
                value={row.label}
                maxLength="100"
                required
                autoFocus={!row.label}
                onChange={event => edit(row.id, { label: event.target.value })}
              />
            </Field>
            <Field label="Answer">
              <select value={row.type} onChange={event => edit(row.id, { type: event.target.value })}>
                {Object.entries(TYPES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Asked to">
              <select value={row.committee || ''} onChange={event => edit(row.id, { committee: event.target.value })}>
                <option value="">Every applicant</option>
                {scopes.map(scope => (
                  <option key={scope} value={scope}>
                    {scope} applicants
                  </option>
                ))}
              </select>
            </Field>
            {row.type === 'select' && (
              <Field wide label="Choices" hint="One on each line, 2 to 20">
                <textarea value={row.options} rows="4" onChange={event => edit(row.id, { options: event.target.value })} />
              </Field>
            )}
            <label className="ad-switch">
              <input type="checkbox" checked={row.required} onChange={event => edit(row.id, { required: event.target.checked })} />
              <span>
                <strong>Must be answered</strong>
              </span>
            </label>
          </li>
        ))}
      </ol>
      <div className="ad-form-actions">
        <Button icon="plus" onClick={() => add([{}])}>
          Add question
        </Button>
        {sources.length > 0 && (
          <select
            className="ad-input"
            aria-label="Copy the questions of another club"
            value=""
            onChange={event => {
              const from = sources.find(item => String(item.id) === event.target.value);
              if (from)
                add(
                  from.applicationFields.map(field => ({
                    ...field,
                    committee: scopes.find(scope => sameCommittee(scope, field.committee)) || ''
                  }))
                );
            }}
          >
            <option value="">Copy from another club…</option>
            {sources.map(item => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.applicationFields.length})
              </option>
            ))}
          </select>
        )}
      </div>
    </form>
  );
}
