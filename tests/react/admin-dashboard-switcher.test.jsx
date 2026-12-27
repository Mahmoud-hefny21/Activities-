import { readFileSync } from 'node:fs';
import { act } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body as SiteHeader } from '../../client/views/components/site-header.jsx';
import { Body } from '../../client/views/index.jsx';
import { openClubPortal } from '../../client/components/club-dashboard/club-portal.jsx';
import acting from '../../services/admin/admin-acting.js';

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-spa');
});

const flush = () =>
  act(async () => {
    for (let index = 0; index < 20; index++) await new Promise(resolve => setTimeout(resolve, 0));
  });

test('the account menu lists every dashboard the administrator can open, with the existing classes', async () => {
  history.replaceState(null, '', '/club-dashboard');
  const dashboards = acting.adminDashboardOptions({
    clubs: [
      { id: 1, name: 'Alpha' },
      { id: 2, name: 'Beta' }
    ],
    committeesByClub: new Map([[1, ['IT']]]),
    customRoles: [{ key: 'custom_activities', name: 'Activities team' }]
  });
  const session = {
    authenticated: true,
    type: 'club',
    role: 'president',
    clubId: 2,
    committee: '',
    name: 'Beta',
    email: 'admin@example.test',
    dashboards
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({ ok: String(url).includes('account-session'), status: 200, json: async () => session }))
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  }));
  vi.stubGlobal('MiuUI', new Proxy({}, { get: () => () => {} }));
  // React app pages (<html data-spa>) start the header from the markup already on the page.
  document.documentElement.setAttribute('data-spa', '');
  document.body.innerHTML = renderToStaticMarkup(<SiteHeader />);
  new Function(readFileSync('public/assets/js/layout.js', 'utf8'))();
  await act(async () => {
    document.dispatchEvent(new Event('DOMContentLoaded'));
  });
  await flush();
  // The long administrator list is grouped: other dashboards first, then one collapsible row per club.
  const list = document.getElementById('headerDashboardChoiceList');
  const rows = [...list.children].map(row =>
    row.tagName === 'DETAILS'
      ? {
          club: row.querySelector('summary').textContent,
          open: row.open,
          items: [...row.querySelectorAll('button')].map(button => button.textContent)
        }
      : row.textContent
  );
  expect(rows).toEqual([
    'Admin Dashboard',
    'Faculty Advisor',
    'Dean of Student Life',
    'Public Relations',
    'Student Support Office',
    'Security Office',
    'English Department',
    'University Events',
    'Activities team',
    { club: 'Alpha', open: false, items: ['President', 'Vice President', 'Committee Head · IT'] },
    { club: 'Beta', open: true, items: ['President', 'Vice President'] }
  ]);
  const current = list.querySelector('[aria-current="page"]');
  expect(current.textContent).toBe('President');
  expect(current.closest('details').querySelector('summary').textContent).toBe('Beta');
  expect(list.querySelectorAll('button.nav-profile-item.nav-profile-dashboard-option')).toHaveLength(14);
  // On the home page no dashboard is the current one.
  history.replaceState(null, '', '/');
  await act(async () => document.getElementById('headerStudentProfileTrigger').click());
  expect(list.querySelector('[aria-current]')).toBeNull();
});

test('a short dashboard list stays flat', async () => {
  const dashboards = [
    { role: 'president', clubId: 1, committee: '', label: 'President', clubName: 'Alpha' },
    { role: 'head', clubId: 1, committee: 'IT', label: 'Committee Head', clubName: 'Alpha' }
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async url => ({
      ok: String(url).includes('account-session'),
      status: 200,
      json: async () => ({
        authenticated: true,
        type: 'club',
        role: 'president',
        clubId: 1,
        committee: '',
        name: 'A',
        email: 'a@example.test',
        dashboards
      })
    }))
  );
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  }));
  vi.stubGlobal('MiuUI', new Proxy({}, { get: () => () => {} }));
  document.documentElement.setAttribute('data-spa', '');
  document.body.innerHTML = renderToStaticMarkup(<SiteHeader />);
  new Function(readFileSync('public/assets/js/layout.js', 'utf8'))();
  await act(async () => {
    document.dispatchEvent(new Event('DOMContentLoaded'));
  });
  await flush();
  const list = document.getElementById('headerDashboardChoiceList');
  expect(list.querySelector('details')).toBeNull();
  expect([...list.children].map(row => row.textContent)).toEqual(['President · Alpha', 'Committee Head · Alpha · IT']);
});

test('the club dashboard opens for the administrator acting as a president instead of redirecting', async () => {
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  const assign = vi.fn();
  const replace = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign, replace });
  vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
  vi.stubGlobal('showView', vi.fn());
  vi.stubGlobal('state', {});
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({}) }))
  );
  await act(() =>
    openClubPortal({ authenticated: true, club: { id: 1, name: 'Alpha', image: '/logo.png', role: 'president', committee: '' } }).catch(
      () => {}
    )
  );
  expect(assign).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();
});
