// The administrator's own login and photo.
import { confirmAction, safeUrl, send, toast } from '../../lib/admin-api.mjs';
import { Avatar, Button, Details, Field, Loaded, Panel, useData, useSave } from './admin-ui.jsx';

export const MyAccount = () => (
  <div className="ad-columns is-even">
    <AccountPhoto />
    <AdminLogin />
  </div>
);
function AdminLogin() {
  const settings = useData('/api/admin/login-settings', 'admin-settings');
  return (
    <Loaded sources={[settings]}>
      {({ email, environmentManaged }) => (
        <Panel title="Administrator sign-in">
          <Details
            items={[
              ['Email', email || 'Not set'],
              ['Saved in', environmentManaged ? 'Server settings' : 'Database']
            ]}
          />
          <p className="ad-quiet is-spaced">
            {environmentManaged
              ? 'To change it, set ADMIN_EMAIL and ADMIN_PASSWORD on the server and restart it.'
              : 'It can only be changed on the server.'}
          </p>
        </Panel>
      )}
    </Loaded>
  );
}

function AccountPhoto() {
  const account = useData('/api/site/account-session', 'admin-settings'),
    photo = useData('/api/site/account-photo', 'admin-settings'),
    { busy, error, save } = useSave();
  const changed = async message => {
    window.dispatchEvent(new Event('miu:account-session-changed'));
    await photo.reload();
    toast(message);
  };
  const upload = event =>
    save(async form => {
      const image = await window.uploadImageToCloudinary(form.elements.photo.files[0], 'applicant');
      await send('PUT', '/api/site/account-photo', { url: image.url, publicId: image.publicId });
      form.reset();
      await changed('Account photo saved');
    }, event);
  const remove = async () => {
    if (
      !(await confirmAction({
        title: 'Delete your account photo?',
        message: 'Your initial shows instead.',
        confirm: 'Delete',
        danger: true
      }))
    )
      return;
    await save(async () => {
      await send('DELETE', '/api/site/account-photo');
      await changed('Account photo deleted');
    });
  };
  return (
    <Loaded sources={[account, photo]}>
      {(person, picture) => {
        const url = safeUrl(picture?.url),
          name = person.name || person.email || 'Administrator';
        return (
          <Panel title={name} note={person.name && person.email}>
            <form className="ad-form is-single" onSubmit={upload}>
              <div className="ad-picture">
                <Avatar key={url} name={name} src={url} photo />
                <Field label={url ? 'New photo' : 'Photo'} hint="PNG, JPG or WebP, up to 10 MB">
                  <input name="photo" type="file" accept="image/png,image/jpeg,image/webp" required />
                </Field>
              </div>
              {error && (
                <p className="ad-error" role="alert">
                  {error}
                </p>
              )}
              <div className="ad-form-actions">
                <Button kind="primary" type="submit" busy={busy}>
                  Save photo
                </Button>
                {url && (
                  <Button kind="danger" icon="trash" disabled={busy} onClick={remove}>
                    Delete photo
                  </Button>
                )}
              </div>
            </form>
          </Panel>
        );
      }}
    </Loaded>
  );
}
