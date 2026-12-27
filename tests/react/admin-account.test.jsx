import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MyAccount } from '../../client/components/admin/admin-account.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const submit = async () => {
  await act(async () => fireEvent.submit(document.querySelector('#toolContent form')));
  await settle();
};
afterEach(closeAdmin);

it('offers no login form the server would refuse', async () => {
  const { host } = await openAdmin(
    'admin-settings',
    { '/api/admin/login-settings': { email: 'boss@miuegypt.edu.eg', environmentManaged: false } },
    <MyAccount />
  );
  expect(text(host)).toContain('boss@miuegypt.edu.eg');
  expect(host.querySelector('input[type="password"], input[type="email"]')).toBeNull();
});

it('changes and deletes the account photo and tells the header', async () => {
  const answers = {
    '/api/site/account-session': { email: 'boss@miuegypt.edu.eg' },
    '/api/site/account-photo': null,
    'PUT /api/site/account-photo': body => (answers['/api/site/account-photo'] = body),
    'DELETE /api/site/account-photo': () => (answers['/api/site/account-photo'] = null)
  };
  vi.stubGlobal(
    'uploadImageToCloudinary',
    vi.fn(async () => ({ url: 'https://res.cloudinary.com/x/p.png', publicId: 'p' }))
  );
  const heard = vi.fn();
  window.addEventListener('miu:account-session-changed', heard);
  const { host, writes } = await openAdmin('admin-settings', answers, <MyAccount />);
  await submit();
  expect(writes()[0].body).toEqual({ url: 'https://res.cloudinary.com/x/p.png', publicId: 'p' });
  expect(host.querySelector('img').src).toBe('https://res.cloudinary.com/x/p.png');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete photo' })));
  await settle();
  expect(writes()[1].method).toBe('DELETE');
  expect(host.querySelector('img')).toBeNull();
  expect(heard).toHaveBeenCalledTimes(2);
  window.removeEventListener('miu:account-session-changed', heard);
});
