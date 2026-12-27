// Approvals of the admin dashboard: every request (the stuck ones first), and the stages a request goes through.
import { useEffect, useRef, useState } from 'react';
import { confirmAction, count, send, toast, toastError } from '../../lib/admin-api.mjs';
import { MIU_LOGO } from '../../lib/brand.js';
import EMAIL from '../../../services/platform/email-words.json';
import { fillTemplate } from '../../../services/platform/email-fill.mjs';
import { Button, Dialog, Field, Loaded, Menu, Notice, PageActions, Panel, Segmented, Status, useData, useSave } from './admin-ui.jsx';
import { actionLabels, Board, Notifications, request, roleName, typeLabels } from '../staff/requests-board.jsx';

/* ---------- Requests ---------- */
export function Requests() {
  const [writing, setWriting] = useState(false),
    reload = useRef(null);
  return (
    <>
      <PageActions>
        <Button icon="mail" onClick={() => setWriting(true)}>
          Send a message
        </Button>
      </PageActions>
      <Stuck />
      <Board context={{ embedNotifications: false }} />
      <Notifications admin reloadRef={reload} />
      {writing && <Message onClose={() => setWriting(false)} onSent={() => reload.current?.()} />}
    </>
  );
}

const PAGE = 50;
// Requests nobody can review. The sidebar's count listens to miu:blocked-inbox-loaded (admin-shell.jsx).
function Stuck() {
  const [data, setData] = useState(null),
    [page, setPage] = useState(1),
    [error, setError] = useState('');
  const load = async (target, markSeen = false) => {
    setError('');
    try {
      let result = await request('/api/admin/workflows/blocked?page=' + target);
      if (!result.items.length && target > 1) {
        target = Math.max(1, Math.ceil(result.total / PAGE));
        result = await request('/api/admin/workflows/blocked?page=' + target);
      }
      setPage(target);
      setData(result);
      document.dispatchEvent(
        new CustomEvent('miu:blocked-inbox-loaded', {
          detail: { keys: result.keys || result.items.map(item => item.key), total: result.total, markSeen }
        })
      );
    } catch (failure) {
      setError(failure.message);
    }
  };
  useEffect(() => {
    void load(1);
  }, []);
  if (error)
    return (
      <Notice
        tone="bad"
        action={
          <Button small icon="refresh" onClick={() => void load(page)}>
            Try again
          </Button>
        }
      >
        {error}
      </Notice>
    );
  if (!data) return null;
  if (!data.total) return <Notice tone="good">No request is stuck.</Notice>;
  return (
    <Panel title={`${count(data.total, 'request')} nobody can review`}>
      <ul className="ad-lines">
        {data.items.map(item => {
          const roles = item.blocked.missingRoles || [],
            emails = item.blocked.assignedEmails || [],
            custom = String(roles[0]).startsWith('custom_');
          return (
            <li key={item.kind + item.id}>
              <div>
                <strong>{item.title}</strong>
                <span>{[item.clubName || 'MIU', typeLabels[item.type] || item.type, item.stage].join(' · ')}</span>
                <span className="ad-missing-note">
                  {[
                    roles.length > 0 && `Needs: ${roles.map(roleName).join(', ')}`,
                    emails.length > 0 && `Can no longer review: ${emails.join(', ')}`
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Needs more reviewers'}
                </span>
              </div>
              <Button
                small
                icon="userPlus"
                href={custom ? '/admin/custom-roles' : `/admin/staff?email=new${roles[0] ? `&role=${encodeURIComponent(roles[0])}` : ''}`}
              >
                Add reviewer
              </Button>
              <Button
                small
                kind="primary"
                href={`/pages/workflow.html?kind=${encodeURIComponent(item.kind)}&id=${encodeURIComponent(item.id)}`}
              >
                Review
              </Button>
            </li>
          );
        })}
      </ul>
      {data.total > PAGE && (
        <nav className="ad-pages" aria-label="Pages">
          <span>
            Page {page} of {Math.ceil(data.total / PAGE)}
          </span>
          <Button small disabled={page <= 1} onClick={() => void load(page - 1, true)}>
            Previous
          </Button>
          <Button small disabled={page * PAGE >= data.total} onClick={() => void load(page + 1, true)}>
            Next
          </Button>
        </nav>
      )}
    </Panel>
  );
}

const CHANNELS = [
  { value: 'email', label: 'Email' },
  { value: 'notification', label: 'Website notification' },
  { value: 'both', label: 'Both' }
];
const greetsAlready = new RegExp(EMAIL.greetsAlready, 'i');
const addresses = text => text.toLowerCase().match(/[^\s@<>(),;:\\"]+@[^\s@<>(),;:\\"]+\.[^\s@<>(),;:\\"]+/g) || [];
// Who gets it: typed or pasted addresses, and whole staff roles. Everyone gets a separate copy.
function Recipients({ people, roles, staff, text, onText, onPeople, onRoles }) {
  const add = () => {
    if (addresses(text).length) {
      onPeople([...new Set([...people, ...addresses(text)])]);
      onText('');
    }
  };
  const groups = [...new Set(staff.flatMap(item => item.roles))].map(role => ({
    role,
    label: `${roleName(role)} (${count(staff.filter(item => item.roles.includes(role)).length, 'person', 'people')})`
  }));
  const chip = (key, label, remove) => (
    <span key={key} className="ad-tag ad-recipient">
      {label}
      <button type="button" aria-label={`Remove ${label}`} onClick={remove}>
        ×
      </button>
    </span>
  );
  return (
    <div className="ad-field">
      <div className="ad-field-head">
        <label className="ad-label" htmlFor="messageTo">
          To
        </label>
        <Menu
          label="Add a group"
          icon="userPlus"
          items={groups
            .filter(group => !roles.includes(group.role))
            .map(group => ({ label: group.label, onClick: () => onRoles([...roles, group.role]) }))}
        >
          Add a group
        </Menu>
      </div>
      <div
        className="ad-recipients"
        onClick={event => event.target === event.currentTarget && event.currentTarget.querySelector('input').focus()}
      >
        {groups
          .filter(group => roles.includes(group.role))
          .map(group => chip(group.role, group.label, () => onRoles(roles.filter(role => role !== group.role))))}
        {people.map(email => chip(email, email, () => onPeople(people.filter(item => item !== email))))}
        <input
          id="messageTo"
          inputMode="email"
          list="messageRecipients"
          placeholder={people.length || roles.length ? 'Add another' : 'name@example.com'}
          autoCapitalize="none"
          spellCheck="false"
          autoFocus
          value={text}
          onChange={event => onText(event.target.value)}
          onBlur={add}
          onKeyDown={event => {
            if (['Enter', ',', ';'].includes(event.key)) {
              event.preventDefault();
              add();
            }
          }}
        />
      </div>
      <datalist id="messageRecipients">
        {staff.map(item => (
          <option key={item.email} value={item.email}>
            {item.roles.map(roleName).join(', ')}
          </option>
        ))}
      </datalist>
    </div>
  );
}
// A picture for the top of the email as JPG, no wider than an email needs (sharp on a phone too). WebP does not show in Outlook.
async function headerPicture(file) {
  const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('Choose a PNG or JPG picture.');
    }),
    canvas = document.createElement('canvas');
  canvas.width = Math.min(1120, bitmap.width);
  canvas.height = Math.round((bitmap.height * canvas.width) / bitmap.width);
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, canvas.width, canvas.height);
  draw.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}
// Which design the email uses: MIU's own, or an uploaded one. value: { id, kind, content }, or null for MIU's.
function Templates({ value, onChange }) {
  const [items, setItems] = useState([]),
    [busy, setBusy] = useState(false),
    file = useRef(null),
    wanted = useRef('');
  useEffect(() => {
    request('/api/admin/email-templates').then(setItems).catch(toastError);
  }, []);
  const work = async job => {
    setBusy(true);
    try {
      await job();
    } catch (error) {
      toastError(error);
    }
    setBusy(false);
  };
  const pick = id => {
    wanted.current = id;
    return work(async () => {
      const template = id ? await request('/api/admin/email-templates/' + encodeURIComponent(id)) : null;
      if (wanted.current === id) onChange(template);
    });
  };
  const upload = event => {
    const chosen = event.target.files[0];
    event.target.value = '';
    if (chosen)
      void work(async () => {
        const html = /\.html?$/i.test(chosen.name),
          content = html ? await chosen.text() : await headerPicture(chosen);
        const saved = await send('POST', '/api/admin/email-templates', {
          name: chosen.name.replace(/\.[^.]+$/, ''),
          kind: html ? 'html' : 'image',
          content
        });
        wanted.current = saved.id;
        setItems(current => [...current, saved]);
        onChange({ ...saved, content });
        toast('Template saved');
      });
  };
  const remove = async () => {
    if (
      await confirmAction({
        title: `Delete “${value.name}”?`,
        message: 'Messages already sent keep their design.',
        confirm: 'Delete',
        danger: true
      })
    )
      void work(async () => {
        await send('DELETE', '/api/admin/email-templates/' + encodeURIComponent(value.id));
        setItems(current => current.filter(item => item.id !== value.id));
        onChange(null);
      });
  };
  return (
    <div className="ad-field">
      <div className="ad-field-head">
        <span className="ad-label">Template</span>
        <span>
          {value && (
            <Button
              kind="quiet"
              icon="trash"
              disabled={busy}
              aria-label="Delete this template"
              title="Delete this template"
              onClick={remove}
            />
          )}
          <Button kind="quiet" icon="upload" busy={busy} onClick={() => file.current.click()}>
            Upload
          </Button>
        </span>
      </div>
      <Segmented
        label="Template"
        value={value?.id || ''}
        options={[{ value: '', label: 'MIU' }, ...items.map(item => ({ value: item.id, label: item.name }))]}
        onChange={pick}
        disabled={busy}
      />
      <input ref={file} type="file" hidden data-template-file="" accept=".html,.htm,image/png,image/jpeg,image/webp" onChange={upload} />
      <small>{'Upload a picture for the top, or an HTML file with {{message}} where the text goes.'}</small>
    </div>
  );
}
// The message is written inside the email as it arrives: logo, greeting, signature (services/platform/email-design.js).
function Message({ onClose, onSent }) {
  const [staff, setStaff] = useState([]),
    [channel, setChannel] = useState('email'),
    { busy, error, save } = useSave();
  const [people, setPeople] = useState([]),
    [roles, setRoles] = useState([]),
    [text, setText] = useState(''),
    [message, setMessage] = useState(''),
    [greeting, setGreeting] = useState('');
  const [title, setTitle] = useState(''),
    [template, setTemplate] = useState(null);
  const requestId = useRef(crypto.randomUUID()),
    byEmail = channel !== 'notification'; // a second try of the same message is not sent twice
  const everyone = [
      ...new Set([
        ...staff.filter(item => item.roles.some(role => roles.includes(role))).map(item => item.email),
        ...people,
        ...addresses(text)
      ])
    ],
    only = everyone.length === 1 ? everyone[0] : '';
  useEffect(() => {
    request('/api/admin/workflows/message-recipients')
      .then(data => setStaff(data.recipients))
      .catch(() => {
        /* Any address can still be typed. */
      });
  }, []);
  useEffect(() => {
    let current = true;
    setGreeting('');
    const timer =
      only &&
      setTimeout(
        () =>
          request('/api/admin/workflows/message-greeting?email=' + encodeURIComponent(only))
            .then(data => current && setGreeting(data.greeting))
            .catch(() => {
              /* The server greets by itself when it sends. */
            }),
        300
      );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [only]);
  // Choosing people is an edit too: closing asks first.
  const choose = set => value => {
    document.getElementById('messageForm').dataset.miuDirty = 'true';
    set(value);
  };
  const submit = event =>
    save(async form => {
      if (!everyone.length || (text.trim() && !addresses(text).length)) throw new Error('Enter a valid email address.');
      const result = await send('POST', '/api/admin/workflows/messages', {
        ...Object.fromEntries(new FormData(form)),
        email: everyone,
        channel,
        requestId: requestId.current,
        ...(byEmail && template ? { template: template.id } : {})
      });
      if (typeof result?.id !== 'string' || !result.id || result.channel !== channel)
        throw new Error('Could not confirm the message was saved for delivery.');
      form.dataset.miuDirty = 'false';
      onClose();
      void Promise.resolve(onSent()).catch(() => {});
      toast(
        result.channel !== 'notification' && result.emailStatus === 'unconfigured'
          ? 'Message saved. It is sent once email is set up on the server.'
          : everyone.length > 1
            ? `Message sent to ${everyone.length} people`
            : 'Message sent'
      );
    }, event);
  const hello = greetsAlready.test(message) ? '' : everyone.length > 1 ? 'Dear [name of each person],' : greeting || EMAIL.greeting,
    own = byEmail && template?.kind === 'html';
  const writing = (
    <textarea
      name="message"
      aria-label="Message"
      placeholder="Write your message"
      required
      maxLength="5000"
      rows="7"
      dir="auto"
      value={message}
      onChange={event => setMessage(event.target.value)}
    />
  );
  return (
    <Dialog
      side
      wide
      title="Send a message"
      onClose={onClose}
      footer={
        <>
          {error && (
            <p className="ad-error" role="alert">
              {error}
            </p>
          )}
          <Button data-close>Cancel</Button>
          <Button kind="primary" icon="mail" type="submit" form="messageForm" busy={busy}>
            {everyone.length > 1 ? `Send to ${everyone.length} people` : 'Send'}
          </Button>
        </>
      }
    >
      <form id="messageForm" className="ad-form is-single" autoComplete="off" onSubmit={submit}>
        <Recipients
          people={people}
          roles={roles}
          staff={staff}
          text={text}
          onText={setText}
          onPeople={choose(setPeople)}
          onRoles={choose(setRoles)}
        />
        {everyone.length > 1 && <p className="ad-private">Each person gets a separate copy and cannot see the others.</p>}
        <div className="ad-field">
          <span className="ad-label" aria-hidden="true">
            Send by
          </span>
          <Segmented label="Send by" value={channel} options={CHANNELS} onChange={setChannel} />
        </div>
        <Field label="Subject">
          <input name="title" required maxLength="160" dir="auto" value={title} onChange={event => setTitle(event.target.value)} />
        </Field>
        {byEmail && <Templates value={template} onChange={setTemplate} />}
        {own ? (
          <>
            <Field label="Message">{writing}</Field>
            <iframe
              className="ad-letter-preview"
              title="How the email looks"
              sandbox=""
              srcDoc={fillTemplate(template.content, {
                subject: title,
                greeting: hello,
                message: message || 'Your message',
                signature: EMAIL.signature.join('\n')
              })}
            />
          </>
        ) : (
          <div className="ad-letter">
            {byEmail &&
              (template ? (
                <img key={template.id} className="ad-letter-banner" src={template.content} alt="" />
              ) : (
                <img key="miu" src={MIU_LOGO} alt="MIU" width="140" />
              ))}
            {byEmail && hello && <p className="ad-letter-greeting">{hello}</p>}
            {writing}
            {channel === 'both' && <span className="ad-letter-button">Open MIU Activities</span>}
            {byEmail && (
              <p className="ad-letter-signature">
                {EMAIL.signature[0]}
                <br />
                <b>{EMAIL.signature[1]}</b>
                <br />
                {EMAIL.signature[2]}
              </p>
            )}
          </div>
        )}
      </form>
    </Dialog>
  );
}

/* ---------- Approval stages ---------- */
const DEFAULT_PERMISSIONS = ['approve', 'reject', 'request_changes', 'comment', 'history', 'view_all'];
const Checks = ({ items, selected, onChange, name, label }) => (
  <fieldset className="ad-checks is-fit">
    <legend className="ad-label">{label}</legend>
    {items.map(({ id, label: text }) => (
      <label key={id}>
        <input
          type="checkbox"
          name={name}
          value={id}
          checked={selected.includes(id)}
          onChange={event => onChange(event.target.checked ? [...selected, id] : selected.filter(item => item !== id))}
        />
        <span>{text}</span>
      </label>
    ))}
  </fieldset>
);
const Toggle = ({ label, ...props }) => (
  <label className="ad-toggle">
    <input type="checkbox" {...props} />
    <span>{label}</span>
  </label>
);

// Moving, turning off or removing a stage leaves no link that the server would refuse.
export function tidyStages(stages) {
  const byId = new Map(stages.map(stage => [stage.id, stage]));
  return stages.map(stage => {
    const later = laterStages(stage, byId).map(item => item.id);
    return {
      ...stage,
      resubmit: !byId.has(stage.resubmit) || (stage.enabled && !byId.get(stage.resubmit).enabled) ? stage.id : stage.resubmit,
      escalationTargets: (stage.escalationTargets || []).filter(id => later.includes(id)),
      editableFields: stage.editableFields.filter(id => !stage.reviewFields || stage.reviewFields.includes(id))
    };
  });
}
function laterStages(stage, byId) {
  const later = [];
  for (let next = byId.get(stage.next); next && next !== stage && !later.includes(next); next = byId.get(next.next)) later.push(next);
  return later.filter(item => item.enabled);
}

const loadStages = () => request('/api/admin/workflows'); // this request also learns the names of custom roles
export function Stages() {
  const source = useData(loadStages, 'workflows');
  return (
    <Loaded sources={[source]}>
      {data => (
        <StagesEditor
          data={data}
          onSaved={next =>
            source.setData(current => ({
              ...current,
              definitions: current.definitions.map(item => (item.type === next.type ? next : item))
            }))
          }
        />
      )}
    </Loaded>
  );
}

function StagesEditor({ data, onSaved }) {
  const [type, setType] = useState(data.definitions[0].type);
  const [draft, setDraft] = useState(null); // only while something is changed: live updates keep it
  const [open, setOpen] = useState(''),
    form = useRef(null),
    { busy, error, save } = useSave();
  const saved = data.definitions.find(item => item.type === type),
    row = draft || saved,
    { config } = row;
  const change = patch => {
    form.current.dataset.miuDirty = 'true';
    setDraft({ ...row, config: { ...config, ...patch, ...(patch.stages && { stages: tidyStages(patch.stages) }) } });
  };
  const discard = () => {
    form.current.dataset.miuDirty = 'false';
    setDraft(null);
  };
  const editStage = (id, patch) => change({ stages: config.stages.map(stage => (stage.id === id ? { ...stage, ...patch } : stage)) });
  // A new order makes every stage hand over to the one below it.
  const arrange = stages =>
    change({ stages: stages.map((stage, index) => ({ ...stage, next: stages[index + 1]?.id || '' })), start: stages[0]?.id || '' });
  const shift = (index, by) => {
    const stages = [...config.stages];
    stages.splice(index + by, 0, ...stages.splice(index, 1));
    arrange(stages);
  };
  const remove = ({ id }) => arrange(config.stages.filter(stage => stage.id !== id));
  const add = () => {
    const id = 'stage_' + Date.now().toString(36),
      last = config.stages.at(-1);
    change({
      stages: [
        ...config.stages.map(stage => (stage === last && !stage.next ? { ...stage, next: id } : stage)),
        {
          id,
          name: 'New review stage',
          roles: ['pr'],
          enabled: true,
          next: '',
          resubmit: id,
          approvalRule: 'any',
          permissions: { pr: [...DEFAULT_PERMISSIONS] },
          editableFields: data.fields[type].map(field => field.id),
          escalationTargets: []
        }
      ]
    });
    setOpen(id);
  };
  const submit = event =>
    save(async () => {
      const next = await send('PUT', '/api/admin/workflows/' + type, { version: row.version, config });
      if (next?.type !== type || next.version !== row.version + 1 || !Array.isArray(next.config?.stages))
        throw new Error('Could not confirm the approval stages were saved.');
      onSaved(next);
      setDraft(null);
      toast('Approval stages saved. New requests follow them.');
    }, event);
  return (
    <form ref={form} className="ad-stages" noValidate onSubmit={submit}>
      <div className="ad-toolbar">
        <select
          aria-label="Request type"
          data-workflow-type=""
          value={type}
          disabled={Boolean(draft)}
          title={draft ? 'Save or discard your changes first' : undefined}
          onChange={event => {
            setType(event.target.value);
            setOpen('');
          }}
        >
          {data.definitions.map(item => (
            <option key={item.type} value={item.type}>
              {typeLabels[item.type] || item.config.name}
            </option>
          ))}
        </select>
        <Toggle
          label="Accept new requests"
          name="workflowEnabled"
          checked={Boolean(config.enabled)}
          onChange={event => change({ enabled: event.target.checked })}
        />
      </div>
      <ol>
        {config.stages.map((stage, index) => (
          <Stage
            key={stage.id}
            stage={stage}
            index={index}
            config={config}
            data={data}
            type={type}
            saved={saved.config.stages.find(item => item.id === stage.id)}
            open={open === stage.id}
            onOpen={() => setOpen(open === stage.id ? '' : stage.id)}
            onChange={patch => editStage(stage.id, patch)}
            onShift={by => shift(index, by)}
            onRemove={() => remove(stage)}
          />
        ))}
      </ol>
      <div className="ad-form-actions">
        <Button icon="plus" onClick={add}>
          Add stage
        </Button>
      </div>
      <details className="ad-more">
        <summary>Workflow options</summary>
        <div className="ad-form">
          <Field label="Workflow name">
            <input
              name="workflowName"
              required
              maxLength="120"
              value={config.name}
              onChange={event => change({ name: event.target.value })}
            />
          </Field>
          <Field label="First stage">
            <select name="start" value={config.start} onChange={event => change({ start: event.target.value })}>
              {config.stages.map(stage => (
                <option key={stage.id} value={stage.id}>
                  {stage.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </details>
      {(draft || error) && (
        <div className="ad-savebar">
          {error ? (
            <p className="ad-error" role="alert">
              {error}
            </p>
          ) : (
            <strong>Changes not saved yet</strong>
          )}
          <Button onClick={discard} disabled={busy}>
            Discard
          </Button>
          <Button kind="primary" type="submit" busy={busy}>
            Save stages
          </Button>
        </div>
      )}
    </form>
  );
}

function Stage({ stage, index, config, data, type, saved, open, onOpen, onChange, onShift, onRemove }) {
  // A role the stage already uses stays listed even when it can no longer be chosen (disabled or limited), so it can be removed.
  const roles = [...new Set([...data.roles, ...stage.roles])]
    .filter(id => stage.roles.includes(id) || !data.roleTypes?.[id] || data.roleTypes[id].includes(type))
    .map(id => ({ id, label: roleName(id) }));
  const permissions = data.actions.map(id => ({ id, label: actionLabels[id] || id })),
    fields = data.fields[type],
    others = config.stages.filter(item => item.id !== stage.id);
  const next = others.find(item => item.id === stage.next)?.name,
    body = 'stage-' + stage.id;
  const reviewers = stage.roles.map(roleName).join(', ') || 'No reviewers yet';
  const setRoles = chosen => {
    const added = chosen.find(role => !stage.roles.includes(role));
    // A role newly added to this stage starts with that role's default permissions.
    onChange({
      roles: chosen,
      ...(added &&
        !saved?.roles.includes(added) && {
          permissions: {
            ...stage.permissions,
            [added]: data.rolePermissions?.[added]
              ? permissions.filter(item => data.rolePermissions[added].includes(item.id)).map(item => item.id)
              : [...DEFAULT_PERMISSIONS]
          }
        })
    });
  };
  // A stage that moves on by itself has nobody to send a request back; turning that off gives the corrections back.
  const setAutomatic = automatic =>
    onChange({
      automatic,
      editableFields: automatic ? [] : stage.reviewFields || fields.map(field => field.id),
      permissions: Object.fromEntries(
        Object.entries(stage.permissions).map(([role, list]) => [
          role,
          automatic
            ? list.filter(id => id !== 'request_changes')
            : !data.rolePermissions?.[role] || data.rolePermissions[role].includes('request_changes')
              ? [...new Set([...list, 'request_changes'])]
              : list
        ])
      )
    });
  const later = laterStages(stage, new Map(config.stages.map(item => [item.id, item])));
  return (
    <li data-stage={stage.id} data-open={open || undefined}>
      <header>
        <b>{index + 1}</b>
        <button type="button" className="ad-stage-name" aria-expanded={open} aria-controls={body} onClick={onOpen}>
          <strong>{stage.name || 'Untitled stage'}</strong>
          <small data-reviewer-summary="" hidden={reviewers === stage.name}>
            {reviewers}
          </small>
        </button>
        {!stage.enabled && <Status tone="off">Off</Status>}
        <span className="ad-stage-next">{next ? `Then ${next}` : 'Then approved'}</span>
        <Button small icon={open ? 'up' : 'edit'} onClick={onOpen}>
          {open ? 'Close' : 'Edit'}
        </Button>
        <Menu
          label={`More for ${stage.name}`}
          items={[
            { label: 'Move up', icon: 'up', disabled: index === 0, onClick: () => onShift(-1) },
            { label: 'Move down', icon: 'down', disabled: index === config.stages.length - 1, onClick: () => onShift(1) },
            {
              label: stage.enabled ? 'Turn off' : 'Turn on',
              icon: stage.enabled ? 'close' : 'check',
              onClick: () => onChange({ enabled: !stage.enabled })
            },
            config.stages.length > 1 && { label: 'Remove', icon: 'trash', danger: true, onClick: onRemove }
          ]}
        />
      </header>
      <div id={body} className="ad-form" hidden={!open}>
        <Field label="Stage name">
          <input name="name" required maxLength="100" value={stage.name} onChange={event => onChange({ name: event.target.value })} />
        </Field>
        <Field label="Approvals needed">
          <select name="approvalRule" value={stage.approvalRule} onChange={event => onChange({ approvalRule: event.target.value })}>
            <option value="any">One reviewer</option>
            <option value="all_roles">One reviewer from each role</option>
          </select>
        </Field>
        <Checks label="Who reviews" items={roles} selected={stage.roles} name="roles" onChange={setRoles} />
        <Field label="After approval">
          <select name="next" value={stage.next} onChange={event => onChange({ next: event.target.value })}>
            <option value="">Approved, nothing more to do</option>
            {others.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="After corrections">
          <select name="resubmit" value={stage.resubmit} onChange={event => onChange({ resubmit: event.target.value })}>
            {config.stages.map(item => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <details className="ad-more is-wide">
          <summary>More options</summary>
          <div className="ad-form is-single">
            <div className="ad-toggles">
              <Toggle
                label="Approval needs a comment"
                name="commentOnApprove"
                checked={Boolean(stage.commentOnApprove)}
                onChange={event => onChange({ commentOnApprove: event.target.checked })}
              />
              <Toggle
                label="Forward automatically"
                name="automatic"
                checked={Boolean(stage.automatic)}
                disabled={!stage.next && !stage.automatic}
                title={stage.next ? undefined : 'Only a stage with another one after it'}
                onChange={event => setAutomatic(event.target.checked)}
              />
              <Toggle
                label="Every correction must be made"
                name="requireAllRevisions"
                checked={stage.requireAllRevisions !== false}
                onChange={event => onChange({ requireAllRevisions: event.target.checked })}
              />
            </div>
            {stage.roles.map(role => (
              <div key={role} data-permission-role={role}>
                <Checks
                  label={`${roleName(role)} can`}
                  items={permissions.filter(item => !data.rolePermissions?.[role] || data.rolePermissions[role].includes(item.id))}
                  selected={stage.permissions[role] || []}
                  name={'permissions-' + role}
                  onChange={list => onChange({ permissions: { ...stage.permissions, [role]: list } })}
                />
              </div>
            ))}
            <Checks
              label="Reviewers see"
              items={fields}
              selected={stage.reviewFields || fields.map(field => field.id)}
              name="reviewFields"
              onChange={reviewFields => onChange({ reviewFields })}
            />
            <Checks
              label="Can be sent back for corrections"
              items={fields}
              selected={stage.editableFields}
              name="editableFields"
              onChange={editableFields => onChange({ editableFields })}
            />
            {later.length > 0 && (
              <Checks
                label="Can escalate to"
                items={later.map(item => ({ id: item.id, label: item.name }))}
                selected={stage.escalationTargets || []}
                name="escalationTargets"
                onChange={escalationTargets => onChange({ escalationTargets })}
              />
            )}
          </div>
        </details>
      </div>
    </li>
  );
}
