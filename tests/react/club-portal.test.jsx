import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { mountInHost } from '../../client/lib/mount.jsx';
import {
  initializeClubPortal,
  loadClubEventRegistrations,
  openClubPortal,
  openPresidentDashboardSection,
  setPresidentDashboardSection
} from '../../client/components/club-dashboard/club-portal.jsx';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('old speaker link opens the invitation inside the single requests panel', () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  vi.stubGlobal('state', { clubAccount: { role: 'president' } });
  vi.stubGlobal('presidentSidebar', container.querySelector('#presidentSidebar'));
  vi.stubGlobal('toggleInterviewFormBtn', container.querySelector('#toggleInterviewFormBtn'));
  vi.stubGlobal('scrollTo', vi.fn());
  setPresidentDashboardSection('speakerInviteDashboardPanel');
  const requests = container.querySelector('#speakerRequestDashboardPanel');
  expect(requests.classList.contains('hidden')).toBe(false);
  expect(requests.querySelector('#speakerInviteDashboardPanel').open).toBe(true);
  expect(requests.querySelector('#generateSpeakerInvite')).toBeTruthy();
  expect(container.querySelectorAll('[data-dashboard-section^="speaker"]')).toHaveLength(1);
});

test('a card opens its section through the sidebar link, so Back can record it', () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const clicked = vi.fn(event => event.preventDefault());
  container.querySelector('#presidentSidebar').addEventListener('click', clicked);
  openPresidentDashboardSection('presidentApplicantsPanel');
  expect(clicked.mock.calls[0][0].target.dataset.dashboardSection).toBe('presidentApplicantsPanel');
});

test('entry permit presets sit outside the two-column picker and update the time', async () => {
  const { readFileSync } = await import('node:fs');
  const { container } = render(<iframe title="Entry permit" />);
  const frame = container.querySelector('iframe').contentWindow;
  const doc = frame.document;
  doc.body.innerHTML = renderToStaticMarkup(<Body />);
  const shared = readFileSync('public/assets/js/shared.js', 'utf8');
  frame.eval(shared.slice(shared.indexOf('// Easy date & time pickers'), shared.indexOf('// Global custom MIU dropdown')));
  for (const id of ['dashboardPermitDate', 'dashboardPermitTime']) {
    const picker = doc.getElementById(id).parentElement;
    expect(picker.children).toHaveLength(2);
    expect(picker.nextElementSibling.className).toBe('miu-dt-presets');
  }
  const chip = doc.querySelector('#dashboardPermitTime').parentElement.nextElementSibling.querySelector('button');
  chip.click();
  expect(doc.getElementById('dashboardPermitTime').value).toBe('08:00');
  // The field is required there: pressing the chosen time again keeps it, and in an optional field empties it.
  chip.click();
  expect(doc.getElementById('dashboardPermitTime').value).toBe('08:00');
  doc.getElementById('dashboardPermitTime').required = false;
  chip.click();
  expect(doc.getElementById('dashboardPermitTime').value).toBe('');
});

test('club dashboard offers retry and renders registration results and errors', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const authLoading = get('authLoadingView');
  const notice = get('clubRegistrationsMessage');
  const list = get('clubRegistrationsList');
  const ok = value => ({ ok: true, json: async () => value });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(ok([{ title: 'Open day', registrations: [{ name: 'Test Student', email: 'student@example.test' }] }]))
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValue({ ok: false, json: async () => ({ message: 'Unavailable' }) });
  const showView = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('state', {});
  vi.stubGlobal('views', { authLoading });
  vi.stubGlobal('showView', showView);
  await act(() => openClubPortal());
  expect(showView).toHaveBeenCalledWith('authLoading');
  expect(authLoading.textContent).toContain('Club access is temporarily unavailable.');
  await act(async () => {
    fireEvent.click(authLoading.querySelector('button'));
  });
  expect(fetch.mock.calls.slice(0, 2)).toEqual([['/api/club-auth/session'], ['/api/club-auth/session']]);

  await act(() => loadClubEventRegistrations());
  expect(notice.textContent).toBe('1 event \u00b7 1 registration.');
  expect(list.querySelector('h4').textContent).toBe('Open day');
  expect(list.querySelector('a').getAttribute('href')).toBe('mailto:student@example.test');
  await act(() => loadClubEventRegistrations());
  expect(list.textContent).toBe('No club events are available yet.');
  // It reads again by itself: a failure leaves what is on the screen, and shows only when there is nothing yet.
  await act(() => loadClubEventRegistrations());
  expect(notice.textContent).toBe('0 events · 0 registrations.');
  mountInHost(list, null);
  await act(() => loadClubEventRegistrations());
  expect(notice.textContent).toBe('Unavailable');
  expect(notice.classList.contains('is-error')).toBe(true);
  expect(list.childElementCount).toBe(0);
  expect(fetch.mock.calls[2]).toEqual(['/api/club/event-registrations', { credentials: 'same-origin', cache: 'no-store' }]);
});

test('an open dashboard follows a role change, but never interrupts an open window', async () => {
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  document.getElementById('headDashboardView').classList.add('active');
  const reload = vi.fn(),
    loadApplications = vi.fn();
  const head = { id: 2, role: 'head', committee: 'HR' };
  let session = { authenticated: true, club: head };
  vi.stubGlobal('location', { ...window.location, reload });
  vi.stubGlobal('state', { clubAccount: { ...head } });
  vi.stubGlobal('loadApplications', loadApplications);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => session }))
  );
  initializeClubPortal();
  const sync = () =>
    act(async () => {
      window.dispatchEvent(new Event('focus'));
      await new Promise(resolve => setTimeout(resolve));
    });
  await sync();
  expect(reload).not.toHaveBeenCalled();
  expect(loadApplications).toHaveBeenCalledOnce();
  session = { authenticated: false };
  await sync();
  expect(reload).not.toHaveBeenCalled();
  session = { authenticated: true, club: { id: 2, role: 'vice_president', committee: '' } };
  document.getElementById('memberManagerDialog').setAttribute('open', '');
  await sync();
  expect(reload).not.toHaveBeenCalled();
  document.getElementById('memberManagerDialog').removeAttribute('open');
  // A prompt that opened by itself ("Add a photo") is not work in progress.
  document.body.insertAdjacentHTML('beforeend', '<dialog open data-startup-prompt></dialog>');
  await sync();
  expect(reload).toHaveBeenCalledOnce();
  session = { authenticated: false, student: true };
  await sync();
  expect(reload).toHaveBeenCalledTimes(2);
  // A role that changes while the dashboard is still loading opens the right dashboard instead of an error.
  const showView = vi.fn();
  vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
  vi.stubGlobal('showView', showView);
  session = { authenticated: true, club: { id: 2, role: 'vice_president', committee: '' } };
  await act(() => openClubPortal({ authenticated: true, club: head }));
  expect(reload).toHaveBeenCalledTimes(3);
  expect(showView).not.toHaveBeenCalledWith('authLoading');
  session = { authenticated: false, student: true };
  // After the reload, a person with no staff role left opens their student page, not the sign-in page.
  const replace = vi.fn();
  vi.stubGlobal('location', { ...window.location, replace });
  await openClubPortal(session);
  expect(replace).toHaveBeenCalledWith('/?myForms=1');
});

test('a committee head sees only their own tiles: president tools and Content Studio stay hidden until assigned', async () => {
  const { readFileSync } = await import('node:fs');
  const open = async club => {
    document.body.innerHTML = renderToStaticMarkup(<Body />);
    vi.stubGlobal('location', { ...window.location, assign: vi.fn(), replace: vi.fn() });
    vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
    vi.stubGlobal('showView', vi.fn());
    vi.stubGlobal('state', {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
    // The home page's classic scripts define these element constants; the portal reads them as free names.
    for (const id of [
      'clubDashboardName',
      'clubDashboardLogo',
      'presidentHeadManager',
      'presidentFormManager',
      'presidentSidebar',
      'presidentDashboardLayout'
    ]) {
      vi.stubGlobal(id, document.getElementById(id));
    }
    const image = club.image || '/logo.png';
    await act(() =>
      openClubPortal({ authenticated: true, club: { id: 2, name: 'MUNAL', image, status: 'opening-soon', members: 2, ...club } }).catch(
        () => {}
      )
    );
    const hero = document.querySelector('#headDashboardView > .committee-card > .committee-top');
    expect(hero.querySelector('#clubDashboardLogo').getAttribute('src')).toBe(image);
    expect(hero.querySelector('.club-profile-cover')).toBe(null); // the banner shows the campus photo, not the club's logo
    expect(document.getElementById('clubDashboardMembers').textContent).toBe('2 members');
    expect(document.getElementById('clubDashboardStatus').textContent).toBe('Opening soon');
    const tile = text => [...document.querySelectorAll('.president-quick-card')].find(card => card.textContent.includes(text));
    return name => tile(name).classList.contains('hidden');
  };
  let hidden = await open({ role: 'head', committee: 'IT' });
  for (const name of ['Content Studio', 'Post-event reports', 'Club QR code']) expect(hidden(name), name).toBe(true);
  expect(hidden('Review applicants')).toBe(false); // their own committee's applicants
  // Every club names its IT committee differently; its head runs attendance and records their own at events.
  for (const [committee, runs] of [
    ['IT', 'true'],
    ['Technical', 'true'],
    ['Technical Coaches', 'false'],
    ['HR', 'false']
  ]) {
    await open({ role: 'head', committee });
    expect(document.getElementById('attendanceQrDialog').dataset.selfEvents, committee).toBe(runs);
    expect(document.getElementById('attendanceQrDialog').dataset.historyOnly, committee).toBe(String(runs !== 'true'));
  }
  hidden = await open({ role: 'head', committee: 'IT', hasAssignedContent: true });
  expect(hidden('Content Studio')).toBe(false);
  // The Head of Media creates events, works in Content Studio and writes post-event reports like the president; the QR code stays the owners'.
  hidden = await open({ role: 'head', committee: 'Media & Press', canManageContent: true, name: 'Elwarshä', image: '/elwarsha.webp' });
  for (const name of ['Content Studio', 'Post-event reports']) expect(hidden(name), name).toBe(false);
  expect(hidden('Club QR code')).toBe(true);
  expect(document.getElementById('openContentStudioBtn').textContent).toBe('Open Content Studio');
  // A permission opens its tiles for a head of any committee; the owners' tools stay hidden.
  hidden = await open({ role: 'head', committee: 'PR', permissions: ['events'], contentTypes: ['event'] });
  for (const name of ['Content Studio']) expect(hidden(name), name).toBe(false);
  expect(hidden('Club QR code')).toBe(true);
  for (const id of ['presidentHeadManager', 'vicePresidentManager'])
    expect(document.getElementById(id).classList.contains('hidden'), id).toBe(true);
  hidden = await open({ role: 'head', committee: 'PR', permissions: ['members'] });
  expect(hidden('Content Studio')).toBe(true);
  // The president and the vice president get the same tiles and president tools.
  for (const role of ['president', 'vice_president']) {
    hidden = await open({ role, committee: '', canManageContent: true, image: '/' + role + '.webp' });
    for (const name of ['Content Studio', 'Post-event reports', 'Club QR code']) expect(hidden(name), role + ': ' + name).toBe(false);
    expect(document.getElementById('presidentHeadManager').classList.contains('hidden'), role).toBe(false);
  }
  // One design: the same Overview, in the same order, for everyone; only the committee filter is the owners'.
  const overview = [];
  for (const role of ['president', 'vice_president', 'head']) {
    await open({ role, committee: role === 'head' ? 'Media' : '' });
    overview.push([...document.getElementById('presidentOverviewPanel').children].map(item => item.id || item.className).join(' | '));
    expect(document.getElementById('applicantCommitteeFilter').closest('label').classList.contains('hidden'), role).toBe(role === 'head');
  }
  expect(overview[0]).toMatch(/stats-row \| headInterviewOverview \| presidentTodo \| presidentRecentApplicants$/);
  expect(new Set(overview).size).toBe(1);
  expect(document.getElementById('clubDashboardRoleLabel').textContent).toBe('MEDIA COMMITTEE');
  // The phone layout of these tiles uses display:grid !important; hidden tiles must still be hidden there.
  expect(readFileSync('public/assets/css/pages/club-dashboard.css', 'utf8')).toMatch(
    /#headDashboardView \.president-quick-actions \.president-quick-card\.hidden \{ display: none !important; \}/
  );
});

test('a vice president loads the same dashboard tools as the president, but cannot appoint vice presidents', async () => {
  const loaders = [
    'loadApplications',
    'loadInterviewForm',
    'loadPresidentApplicationForm',
    'loadCommitteeHeads',
    'loadVicePresidents',
    'loadClubMembers',
    'loadClubReviewNotifications',
    'startApprovalCheckpointLiveUpdates'
  ];
  const open = async role => {
    document.body.innerHTML = renderToStaticMarkup(<Body />);
    vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
    vi.stubGlobal('state', {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
    for (const name of ['showView', ...loaders])
      vi.stubGlobal(
        name,
        vi.fn(async () => {})
      );
    vi.stubGlobal('siteStartup', { afterStartup: run => run() });
    for (const id of [
      'clubDashboardName',
      'clubDashboardLogo',
      'presidentHeadManager',
      'presidentFormManager',
      'presidentSidebar',
      'presidentDashboardLayout',
      'interviewFormManager',
      'toggleInterviewFormBtn'
    ]) {
      vi.stubGlobal(id, document.getElementById(id));
    }
    vi.stubGlobal('scrollTo', vi.fn());
    await act(() =>
      openClubPortal({ authenticated: true, club: { id: 2, name: 'MUNAL', image: '/logo.png', role, committee: '' } }).catch(() => {})
    );
    return {
      called: loaders.filter(name => window[name].mock.calls.length),
      hidden: document.getElementById('vicePresidentManager').classList.contains('hidden')
    };
  };
  expect(await open('president')).toEqual({ called: loaders, hidden: false });
  expect(await open('vice_president')).toEqual({ called: loaders.filter(name => name !== 'loadVicePresidents'), hidden: true });
});

test("each permission opens exactly its own dashboard tools for a head, and never the owners' tools", async () => {
  const { createRequire } = await import('node:module');
  const { KEYS, CONTENT_PERMISSION } = createRequire(import.meta.url)('../../services/clubs/head-permissions.js');
  const card = text => [...document.querySelectorAll('.president-quick-card')].find(item => item.textContent.includes(text));
  const probes = {
    contentStudio: () => card('Content Studio'),
    reports: () => card('Post-event reports'),
    collaborations: () => card('Collaborations'),
    registrations: () => document.querySelector('[data-dashboard-section="clubRegistrationsPanel"]'),
    permits: () => document.getElementById('openEntryPermitDialogBtn'),
    attendanceSheets: () => document.querySelector('a[href="/pages/report-downloads.html?type=attendance"]'),
    assignAttendance: () => document.getElementById('attendanceDelegationPanel'),
    registrationStatus: () => document.querySelector('[data-dashboard-section="presidentClubStatusPanel"]'),
    everyCommittee: () => document.getElementById('applicantCommitteeFilter').closest('label'),
    speakerLink: () => document.getElementById('speakerInviteDashboardPanel')
  };
  const owners = {
    heads: () => document.getElementById('presidentHeadManager'),
    vicePresidents: () => document.getElementById('vicePresidentManager'),
    qr: () => card('Club QR code')
  };
  const shown = list =>
    Object.keys(list)
      .filter(name => !list[name]().classList.contains('hidden'))
      .sort();
  const open = async permissions => {
    document.body.innerHTML = renderToStaticMarkup(<Body />);
    vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
    vi.stubGlobal('showView', vi.fn());
    vi.stubGlobal('scrollTo', vi.fn());
    vi.stubGlobal('state', {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, json: async () => ({}) }))
    );
    for (const id of [
      'clubDashboardName',
      'clubDashboardLogo',
      'presidentHeadManager',
      'presidentFormManager',
      'presidentSidebar',
      'presidentDashboardLayout',
      'interviewFormManager',
      'toggleInterviewFormBtn'
    ])
      vi.stubGlobal(id, document.getElementById(id));
    const contentTypes = Object.keys(CONTENT_PERMISSION).filter(type => permissions.includes(CONTENT_PERMISSION[type]));
    await act(() =>
      openClubPortal({
        authenticated: true,
        club: { id: 2, name: 'MUNAL', image: '/logo.png', role: 'head', committee: 'PR', permissions, contentTypes }
      }).catch(() => {})
    );
    expect(shown(owners), permissions.join()).toEqual([]);
    return shown(probes);
  };
  const expected = {
    events: ['collaborations', 'contentStudio', 'registrations', 'reports'],
    media: ['collaborations', 'contentStudio'],
    sponsors: ['contentStudio'],
    booths: ['contentStudio'],
    entry_permits: ['permits'],
    attendance: ['assignAttendance', 'attendanceSheets'],
    members: [], // inside the member window: member-roster.test.jsx
    recruitment: ['everyCommittee', 'registrationStatus'],
    speakers: ['speakerLink']
  };
  expect(Object.keys(expected).sort()).toEqual([...KEYS].sort());
  expect(await open([])).toEqual([]);
  for (const key of KEYS) expect(await open([key]), key).toEqual(expected[key]);
  expect(await open(KEYS)).toEqual(Object.keys(probes).sort());

  // Given and taken back while the dashboard is open: the tools appear and go in place. Nothing reloads, the person stays
  // where they are when they still may, and what is left is exactly what a head without permissions has.
  const classes = () =>
    [...document.querySelectorAll('#headDashboardView *')]
      .filter(item => !item.closest('#presidentApplicationFieldList, #clubMemberList, #clubRegistrationsList'))
      .map(item => `${item.id}|${item.getAttribute('class') || ''}`);
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, hash: '', reload });
  vi.stubGlobal('loadApplications', vi.fn());
  await open([]);
  const plain = classes();
  document.getElementById('headDashboardView').classList.add('active');
  initializeClubPortal();
  const change = async permissions => {
    const club = {
      id: 2,
      name: 'MUNAL',
      image: '/logo.png',
      role: 'head',
      committee: 'PR',
      permissions,
      contentTypes: Object.keys(CONTENT_PERMISSION).filter(type => permissions.includes(CONTENT_PERMISSION[type]))
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async url => ({ ok: true, json: async () => (String(url).includes('session') ? { authenticated: true, club } : {}) }))
    );
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await new Promise(resolve => setTimeout(resolve, 20));
    });
  };
  const section = () => document.querySelector('#presidentSidebar .is-active').dataset.dashboardSection;
  await change(KEYS);
  expect(shown(probes)).toEqual(Object.keys(probes).sort());
  expect(shown(owners)).toEqual([]);
  setPresidentDashboardSection('interviewFormManager');
  await change(['events']);
  expect([shown(probes), section()]).toEqual([expected.events, 'interviewFormManager']);
  setPresidentDashboardSection('clubRegistrationsPanel');
  await change([]);
  expect([shown(probes), section()]).toEqual([[], 'presidentOverviewPanel']);
  document.getElementById('headDashboardView').classList.remove('active');
  expect(classes()).toEqual(plain);
  expect(reload).not.toHaveBeenCalled();
});

test('registrations: the next event first, past events in one closed line, and no popup until an event is chosen', async () => {
  document.body.innerHTML = renderToStaticMarkup(<Body />);
  const event = (title, date) => ({ eventKey: title, title, date, registrations: [] });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => [
        event('Later', '2999-02-01'),
        event('Old', '2020-01-01'),
        event('Next', '2999-01-01'),
        event('Older', '2019-01-01')
      ]
    }))
  );
  await act(() => loadClubEventRegistrations());
  const list = document.getElementById('clubRegistrationsList'),
    past = list.querySelector('details');
  expect([...list.querySelectorAll('h4')].map(title => title.textContent)).toEqual(['Next', 'Later', 'Old', 'Older']);
  expect(past.open).toBe(false);
  expect(past.querySelector('summary').textContent).toBe('Past events \u00b7 2');
  expect(past.querySelectorAll('h4')).toHaveLength(2);
  expect(list.querySelector('dialog')).toBeNull();
});
