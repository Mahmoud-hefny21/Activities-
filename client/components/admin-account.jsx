// Access of the admin dashboard: passwords and reset links of other accounts, the administrator's own login and photo.
import { useState } from 'react';
import { confirmAction, peopleNames, mailName, safeUrl, send, toast } from '../lib/admin-api.mjs';
import { Avatar, Button, Details, Field, Loaded, MiuEmail, Notice, Panel, useData, useSave } from './admin-ui.jsx';
import { PasswordInput } from './password-input.jsx';

// The staff list and the person menu link here with ?email=. Staff accounts are offered while typing.
function AccountEmail() {
  const staff = useData('/api/admin/staff-accounts', 'staff'), roster = useData('/api/admin/club-members', 'members'), names = peopleNames(roster.data);
  return <Field label="Account email" hint="Type a name or an email to pick a staff account."><MiuEmail name="email" pattern={undefined} title={undefined} defaultValue={new URLSearchParams(location.search).get('email') || ''}
    list={(staff.data?.accounts || []).map(({ email }) => [email, names.get(email.toLowerCase()) || mailName(email)])} /></Field>;
}
function AccountForm({ title, note, action, onSubmit, children, other }) {
  const [done, setDone] = useState(''), { busy, error, save } = useSave();
  const submit = event => { setDone(''); void save(async form => { setDone(await onSubmit(Object.fromEntries(new FormData(form)), form)); }, event); };
  return <div className="ad-narrow"><Panel title={title} note={note}><form className="ad-form is-single" onSubmit={submit}>
    <AccountEmail />{children}
    {error && <p className="ad-error" role="alert">{error}</p>}{done && <Notice tone="good">{done}</Notice>}
    <div className="ad-form-actions"><Button kind="primary" type="submit" busy={busy}>{action}</Button>{other}</div>
  </form></Panel></div>;
}

export function AccountPassword() {
  const submit = async ({ email, password, confirmPassword }, form) => {
    if (password !== confirmPassword) throw new Error('The passwords do not match.');
    const answer = await send('POST', '/api/admin/accounts/password', { email: email.trim(), password, confirmPassword });
    // Only the passwords are cleared: the email stays to show whose password changed.
    form.reset(); form.elements.email.value = email;
    return answer.message;
  };
  const rules = { required: true, minLength: 12, maxLength: 200, autoComplete: 'new-password' };
  return <AccountForm title="Set a new password" note="The account is signed out on every device." action="Save new password" onSubmit={submit} other={<Button href="/admin/recovery" icon="key">Send a reset link instead</Button>}>
    <Field label="New password" hint="At least 12 characters"><PasswordInput name="password" {...rules} /></Field>
    <Field label="Repeat the password"><PasswordInput name="confirmPassword" {...rules} /></Field>
  </AccountForm>;
}
export function Recovery() {
  return <AccountForm title="Send a reset link" note="The owner gets an email with a secure link and chooses a new password. Students sign in with Google and have no password." action="Send reset link"
    onSubmit={async ({ email }) => (await send('POST', '/api/admin/accounts/password-reset', { email: email.trim() })).message || 'Password reset link sent.'} other={<Button href="/admin/account-passwords" icon="lock">Set a password instead</Button>} />;
}

export function AdminLogin() {
  const settings = useData('/api/admin/login-settings', 'admin-settings');
  return <div className="ad-narrow"><Loaded sources={[settings]}>{({ email, environmentManaged }) => <Panel title="Administrator">
    <Details items={[['Email', email || 'Not set'], ['Login saved in', environmentManaged ? 'Server settings' : 'Database']]} />
    <p className="ad-quiet is-spaced">{environmentManaged ? 'To change this login, set ADMIN_EMAIL and ADMIN_PASSWORD on the server and restart it.' : 'This login cannot be changed from the website. The person who runs the server can change it there.'}</p>
  </Panel>}</Loaded></div>;
}

export function AccountPhoto() {
  const account = useData('/api/site/account-session', 'profile'), photo = useData('/api/site/account-photo', 'profile'), { busy, error, save } = useSave();
  const changed = async message => { window.dispatchEvent(new Event('miu:account-session-changed')); await photo.reload(); toast(message); };
  const upload = event => save(async form => {
    const image = await window.uploadImageToCloudinary(form.elements.photo.files[0], 'applicant');
    await send('PUT', '/api/site/account-photo', { url: image.url, publicId: image.publicId });
    form.reset(); await changed('Account photo saved');
  }, event);
  const remove = async () => {
    if (!await confirmAction({ title: 'Delete your account photo?', message: 'Your initial is shown instead.', confirm: 'Delete', danger: true })) return;
    await save(async () => { await send('DELETE', '/api/site/account-photo'); await changed('Account photo deleted'); });
  };
  return <div className="ad-narrow"><Loaded sources={[account, photo]}>{(person, picture) => { const url = safeUrl(picture?.url), name = person.name || person.email || 'Administrator'; return <Panel title={name} note={person.name && person.email}>
    <form className="ad-form is-single" onSubmit={upload}>
      <div className="ad-picture"><Avatar key={url} name={name} src={url} photo /><Field label={url ? 'New photo' : 'Photo'} hint="PNG, JPG or WebP, up to 10 MB"><input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required /></Field></div>
      {error && <p className="ad-error" role="alert">{error}</p>}
      <div className="ad-form-actions"><Button kind="primary" type="submit" busy={busy}>Save photo</Button>{url && <Button kind="danger" icon="trash" disabled={busy} onClick={remove}>Delete photo</Button>}</div>
    </form></Panel>; }}</Loaded></div>;
}
