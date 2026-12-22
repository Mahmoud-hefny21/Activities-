import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MyAccount, Passwords } from '../../client/components/admin/admin-account.jsx';
import { closeAdmin, openAdmin, settle, text } from './admin-page.jsx';

const staff = { '/api/admin/staff-accounts': { accounts: [{ email: 'hana.ali@miuegypt.edu.eg' }] }, '/api/admin/club-members': [] };
const type = (label, value) => fireEvent.change(screen.getByLabelText(new RegExp('^' + label)), { target: { value } });
const submit = async () => { await act(async () => fireEvent.submit(document.querySelector('#toolContent form'))); await settle(); };
afterEach(closeAdmin);

it('sets the password of the account in the address, only when both match', async () => {
  history.replaceState(null, '', '/admin/account-passwords?way=set&email=hana.ali%40miuegypt.edu.eg');
  const { host, writes } = await openAdmin('account-passwords', { ...staff, 'POST /api/admin/accounts/password': { message: 'New password saved.' } }, <Passwords />);
  expect(host.querySelector('datalist').textContent).toBe('Hana Ali');
  type('New password', 'a long password'); type('Repeat', 'another password');
  await submit();
  expect(text(screen.getByRole('alert'))).toBe('The passwords do not match.');
  expect(writes()).toHaveLength(0);
  type('Repeat', 'a long password');
  await submit();
  expect(writes()[0].body).toEqual({ email: 'hana.ali@miuegypt.edu.eg', password: 'a long password', confirmPassword: 'a long password' });
  expect(text(host)).toContain('New password saved.');
  expect([...host.querySelectorAll('form input')].map(input => input.value)).toEqual(['hana.ali@miuegypt.edu.eg', '', '']);
});

it('sends a reset link and keeps the server\'s reason when it cannot', async () => {
  const { host, writes } = await openAdmin('account-passwords', { ...staff, 'POST /api/admin/accounts/password-reset': body => body.email === 'x@y.eg' ? new Error('No account was found.') : { message: 'Link sent.' } }, <Passwords />);
  type('Account email', 'x@y.eg'); await submit();
  expect(text(host)).toContain('No account was found.');
  type('Account email', ' hana.ali@miuegypt.edu.eg '); await submit();
  expect(writes()[1].body).toEqual({ email: 'hana.ali@miuegypt.edu.eg' });
  expect(text(host)).toContain('Link sent.');
});

it('offers no login form the server would refuse', async () => {
  const { host } = await openAdmin('admin-settings', { '/api/admin/login-settings': { email: 'boss@miuegypt.edu.eg', environmentManaged: false } }, <MyAccount />);
  expect(text(host)).toContain('boss@miuegypt.edu.eg');
  expect(host.querySelector('input[type="password"], input[type="email"]')).toBeNull();
});

it('changes and deletes the account photo and tells the header', async () => {
  const answers = { '/api/site/account-session': { email: 'boss@miuegypt.edu.eg' }, '/api/site/account-photo': null, 'PUT /api/site/account-photo': body => (answers['/api/site/account-photo'] = body), 'DELETE /api/site/account-photo': () => (answers['/api/site/account-photo'] = null) };
  vi.stubGlobal('uploadImageToCloudinary', vi.fn(async () => ({ url: 'https://res.cloudinary.com/x/p.png', publicId: 'p' })));
  const heard = vi.fn(); window.addEventListener('miu:account-session-changed', heard);
  const { host, writes } = await openAdmin('admin-settings', answers, <MyAccount />);
  await submit();
  expect(writes()[0].body).toEqual({ url: 'https://res.cloudinary.com/x/p.png', publicId: 'p' });
  expect(host.querySelector('img').src).toBe('https://res.cloudinary.com/x/p.png');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Delete photo' }))); await settle();
  expect(writes()[1].method).toBe('DELETE');
  expect(host.querySelector('img')).toBeNull();
  expect(heard).toHaveBeenCalledTimes(2);
  window.removeEventListener('miu:account-session-changed', heard);
});
