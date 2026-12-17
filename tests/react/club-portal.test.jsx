import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { Body } from '../../client/views/index.jsx';
import { loadClubEventRegistrations, openClubPortal, setPresidentDashboardSection } from '../../client/components/club-portal.jsx';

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
  doc.querySelector('#dashboardPermitTime').parentElement.nextElementSibling.querySelector('button').click();
  expect(doc.getElementById('dashboardPermitTime').value).toBe('10:00');
});

test('club dashboard offers retry and renders registration results and errors', async () => {
  const { container } = render(<div dangerouslySetInnerHTML={{ __html: renderToStaticMarkup(<Body />) }} />);
  const get = id => container.querySelector('#' + id);
  const authLoading = get('authLoadingView');
  const notice = get('clubRegistrationsMessage');
  const list = get('clubRegistrationsList');
  const ok = value => ({ ok: true, json: async () => value });
  const fetch = vi.fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce(ok([{ title: 'Open day', registrations: [{ name: 'Test Student', email: 'student@example.test' }] }]))
    .mockResolvedValueOnce(ok([]))
    .mockResolvedValueOnce({ ok: false, json: async () => ({ message: 'Unavailable' }) });
  const showView = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('views', { authLoading });
  vi.stubGlobal('showView', showView);
  await act(() => openClubPortal());
  expect(showView).toHaveBeenCalledWith('authLoading');
  expect(authLoading.textContent).toContain('Club access is temporarily unavailable.');
  await act(async () => { fireEvent.click(authLoading.querySelector('button')); });
  expect(fetch.mock.calls.slice(0, 2)).toEqual([['/api/club-auth/session'], ['/api/club-auth/session']]);

  await act(() => loadClubEventRegistrations());
  expect(notice.textContent).toBe('1 event \u00b7 1 registration.');
  expect(list.querySelector('h4').textContent).toBe('Open day');
  expect(list.querySelector('a').getAttribute('href')).toBe('mailto:student@example.test');
  await act(() => loadClubEventRegistrations());
  expect(list.textContent).toBe('No club events are available yet.');
  await act(() => loadClubEventRegistrations());
  expect(notice.textContent).toBe('Unavailable');
  expect(notice.classList.contains('is-error')).toBe(true);
  expect(list.childElementCount).toBe(0);
  expect(fetch.mock.calls[2]).toEqual(['/api/club/event-registrations', { credentials: 'same-origin', cache: 'no-store' }]);
});

test('a committee head sees only their own tiles: president tools and Content Studio stay hidden until assigned', async () => {
  const { readFileSync } = await import('node:fs');
  const open = async club => {
    document.body.innerHTML = renderToStaticMarkup(<Body />);
    vi.stubGlobal('location', { ...window.location, assign: vi.fn(), replace: vi.fn() });
    vi.stubGlobal('views', { authLoading: document.getElementById('authLoadingView') });
    vi.stubGlobal('showView', vi.fn());
    vi.stubGlobal('state', {});
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({}) })));
    // The home page's classic scripts define these element constants; the portal reads them as free names.
    for (const id of ['clubDashboardName', 'clubDashboardLogo', 'presidentHeadManager', 'presidentFormManager', 'presidentSidebar', 'presidentDashboardLayout']) {
      vi.stubGlobal(id, document.getElementById(id));
    }
    const image = club.image || '/logo.png';
    await act(() => openClubPortal({ authenticated: true, club: { id: 2, name: 'MUNAL', image, ...club } }).catch(() => {}));
    const hero = document.querySelector('#headDashboardView > .committee-card > .committee-top');
    expect(hero.style.getPropertyValue('--club-flag')).toContain(new URL(image, location.href).href);
    expect(hero.querySelector('#clubDashboardLogo').getAttribute('src')).toBe(image);
    const tile = text => [...document.querySelectorAll('.president-quick-card')].find(card => card.textContent.includes(text));
    return name => tile(name).classList.contains('hidden');
  };
  let hidden = await open({ role: 'head', committee: 'IT' });
  for (const name of ['Create an event', 'Content Studio', 'Post-event reports', 'Club QR code']) expect(hidden(name), name).toBe(true);
  expect(hidden('Review applicants')).toBe(false); // their own committee's applicants
  hidden = await open({ role: 'head', committee: 'IT', hasAssignedContent: true });
  expect(hidden('Content Studio')).toBe(false);
  // The Head of Media creates events, works in Content Studio and writes post-event reports like the president; the QR code stays the owners'.
  hidden = await open({ role: 'head', committee: 'Media & Press', canManageContent: true, name: 'Elwarshä', image: '/elwarsha.webp' });
  for (const name of ['Create an event', 'Content Studio', 'Post-event reports']) expect(hidden(name), name).toBe(false);
  expect(hidden('Club QR code')).toBe(true);
  expect(document.getElementById('openContentStudioBtn').textContent).toBe('Open Content Studio');
  // The president and the vice president get the same tiles and president tools.
  for (const role of ['president', 'vice_president']) {
    hidden = await open({ role, committee: '', canManageContent: true, image: '/' + role + '.webp' });
    for (const name of ['Create an event', 'Content Studio', 'Post-event reports', 'Club QR code']) expect(hidden(name), role + ': ' + name).toBe(false);
    expect(document.getElementById('presidentHeadManager').classList.contains('hidden'), role).toBe(false);
  }
  // The phone layout of these tiles uses display:grid !important; hidden tiles must still be hidden there.
  expect(readFileSync('public/assets/css/pages/club-dashboard-ref.css', 'utf8')).toMatch(/#headDashboardView \.president-quick-actions \.president-quick-card\.hidden \{ display: none !important; \}/);
});
