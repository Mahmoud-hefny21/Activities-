// What every admin page shares: the command palette (Ctrl K), "Open as", the sidebar's counts,
// the account menu, refresh and unsaved-work protection. The markup is client/templates/admin-dashboard.jsx.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import tools from '../../lib/admin-dashboard-tools.mjs';
import { confirmAction, isStaff, matches, openDashboard, request, roleLabel, send, smallImage, toastError } from '../../lib/admin-api.mjs';
import { Avatar, Button, ConfirmHost, Dialog, Icon, isEdited } from './admin-ui.jsx';

const $ = id => document.getElementById(id);
const byId = new Map(tools.map(tool => [tool.id, tool]));
const stored = (key, storage = localStorage) => {
  try {
    const value = JSON.parse(storage.getItem(key) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};
const store = (key, value, storage = localStorage) => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* Browser storage is optional. */
  }
};
const RECENT = 'miu:admin-recent-tools';
const REFRESH = 'dashboard:refresh';

async function signOut() {
  localStorage.removeItem('miu:header-session');
  await request('/api/admin/logout', { method: 'POST' });
  window.__miuAccountSession = null;
  for (const key of Object.keys(sessionStorage))
    if (key.startsWith('miu:admin-dashboard:') || key === 'miu:swipe-pages') sessionStorage.removeItem(key);
  location.assign('/admin/login');
}

// A search box over a list of choices: type, move with the arrow keys, Enter opens.
function Chooser({ placeholder, groups, onClose, children, label, query, onQuery }) {
  const [active, setActive] = useState(0),
    list = useRef(null);
  const choices = groups.flatMap(group => group.items);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, query]);
  const choose = item => {
    onClose();
    item.run();
  };
  const keys = event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && choices.length) {
      event.preventDefault();
      setActive(index => (index + step + choices.length) % choices.length);
    }
    if (event.key === 'Enter' && choices[active]) {
      event.preventDefault();
      choose(choices[active]);
    }
  };
  let index = -1;
  return (
    <Dialog label={label} className="ad-palette" onClose={onClose}>
      <div className="ad-palette-search">
        <Icon name="search" />
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls="adminChoices"
          aria-activedescendant={choices[active] ? `adminChoice${active}` : undefined}
          aria-label={placeholder}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck="false"
          value={query}
          onChange={event => {
            onQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={keys}
        />
        <Button kind="quiet" icon="close" onClick={onClose} aria-label="Close search" title="Close (Esc)" />
      </div>
      <div id="adminChoices" ref={list} role="listbox" aria-label={label} className="ad-choices">
        {groups.map(
          group =>
            group.items.length > 0 && (
              <div key={group.title} role="group" aria-label={group.title}>
                <h3>{group.title}</h3>
                {group.items.map(item => {
                  index += 1;
                  const own = index;
                  return (
                    <div
                      key={item.key}
                      id={`adminChoice${own}`}
                      role="option"
                      aria-selected={own === active}
                      onPointerMove={() => own !== active && setActive(own)}
                      onClick={() => choose(item)}
                    >
                      {item.image !== undefined ? <Avatar name={item.title} src={item.image} /> : <Icon name={item.icon} />}
                      <span>
                        <strong>{item.title}</strong>
                        {item.note && <small>{item.note}</small>}
                      </span>
                    </div>
                  );
                })}
              </div>
            )
        )}
        {!choices.length && <p className="ad-choices-empty">{children}</p>}
      </div>
    </Dialog>
  );
}

const go = href => () => location.assign(href);
function Palette({ onClose, openAs }) {
  const [query, setQuery] = useState(''),
    [found, setFound] = useState({ clubs: [], accounts: [], members: [] });
  useEffect(() => {
    // Clubs and people arrive while you type; the tools never wait for them.
    const add = (url, read) =>
      request(url)
        .then(data => setFound(current => ({ ...current, ...read(data) })))
        .catch(() => {});
    void add('/api/clubs?media=links', clubs => ({ clubs }));
    void add('/api/admin/staff-accounts', data => ({ accounts: data.accounts || [] }));
    void add('/api/admin/club-members', clubs => ({
      members: clubs.flatMap(club => (club.members || []).map(member => ({ ...member, club: club.name })))
    }));
  }, []);
  const groups = useMemo(() => {
    const tool = id => {
      const item = byId.get(id);
      return {
        key: 'tool-' + id,
        icon: item.symbol,
        title: item.title,
        note: item.title === item.pageTitle ? '' : item.pageTitle,
        run: go('/admin/' + id)
      };
    };
    const actions = [
      ['add-club', 'plus', 'Add a club', 'Create a new club page', go('/admin/clubs?club=new')],
      ['add-head', 'crown', 'Add a committee head', 'Give an account a committee', go('/admin/heads?email=new')],
      ['add-staff', 'userPlus', 'Give someone dashboard access', 'Staff or a club leader', go('/admin/staff?email=new')],
      [
        'open-as',
        'switch',
        'Open a dashboard as another role',
        'President, Dean of Student Life, Public Relations, any club or committee',
        openAs
      ],
      ['members-excel', 'download', 'Download all club members', 'Excel, one sheet per club', go('/api/admin/club-members.xlsx')],
      ['theme', 'eye', 'Switch light or dark mode', '', () => document.querySelector('.site-theme-toggle')?.click()],
      ['website', 'external', 'View the website', '', go('/')],
      ['sign-out', 'logout', 'Sign out', '', () => void signOut().catch(toastError)]
    ].map(([key, icon, title, note, run]) => ({ key, icon, title, note, run }));
    if (!query.trim()) {
      const recent = stored(RECENT)
        .filter(id => byId.has(id) && id !== document.body.dataset.tool)
        .slice(0, 5);
      return [
        { title: 'Recent', items: recent.map(tool) },
        { title: 'Actions', items: actions }
      ];
    }
    const people = new Map();
    for (const member of found.members) {
      const email = String(member.email || '').toLowerCase(),
        key = email || `${member.name}-${member.club}`;
      const person = people.get(key) || { name: member.name || member.studentName || email, email, places: [] };
      person.places.push(member.club);
      people.set(key, person);
    }
    for (const account of found.accounts) {
      const person = people.get(account.email) || { name: account.email.split('@')[0], email: account.email, places: [] };
      person.places.unshift(...new Set((account.assignments?.length ? account.assignments : [account]).map(item => roleLabel(item.role))));
      person.page = isStaff(account) ? 'staff' : 'club-leaders';
      people.set(account.email, person);
    }
    return [
      {
        title: 'Tools',
        items: tools
          .filter(item => matches(query, item.title, item.pageTitle, item.words))
          .slice(0, 8)
          .map(item => tool(item.id))
      },
      { title: 'Actions', items: actions.filter(item => matches(query, item.title, item.note)).slice(0, 4) },
      {
        title: 'Clubs',
        items: found.clubs
          .filter(club => matches(query, club.name, club.category))
          .slice(0, 6)
          .map(club => ({
            key: 'club-' + club.id,
            title: club.name,
            note: club.category,
            image: club.image ? smallImage(club.image, 96) : '',
            run: go('/admin/clubs?club=' + club.id)
          }))
      },
      {
        title: 'People',
        items: [...people.values()]
          .filter(person => matches(query, person.name, person.email))
          .slice(0, 8)
          .map(person => ({
            key: 'person-' + (person.email || person.name),
            title: person.name,
            image: '',
            note: [person.email, ...new Set(person.places)].filter(Boolean).slice(0, 4).join(', '),
            run: go(
              person.page
                ? `/admin/${person.page}?email=` + encodeURIComponent(person.email)
                : '/admin/members?q=' + encodeURIComponent(person.email || person.name)
            )
          }))
      }
    ];
  }, [query, found]);
  return (
    <Chooser
      label="Find anything"
      placeholder="Find a tool, club or person"
      groups={groups}
      query={query}
      onQuery={setQuery}
      onClose={onClose}
    >
      Nothing matches “{query}”. Try part of a name or an email.
    </Chooser>
  );
}

function OpenAs({ onClose, dashboards }) {
  const [query, setQuery] = useState('');
  const groups = useMemo(() => {
    const all = (dashboards || [])
      .filter(item => !['admin', 'software_development'].includes(item.role))
      .map(item => {
        const role = item.role === 'head' ? `${item.committee} head` : item.role.startsWith('custom_') ? item.label : roleLabel(item.role);
        return {
          ...item,
          key: [item.role, item.clubId, item.committee].join('-'),
          icon: item.clubName ? 'clubs' : 'shield',
          title: item.clubName ? `${item.clubName}, ${role}` : role,
          run: () => void openDashboard(item).catch(toastError)
        };
      })
      .filter(item => matches(query, item.title));
    // Without a search the list stays short: university roles, then every club's President.
    return [
      { title: 'University', items: all.filter(item => !item.clubName) },
      { title: 'Clubs', items: all.filter(item => item.clubName && (query || item.role === 'president')).slice(0, 60) }
    ];
  }, [query, dashboards]);
  return (
    <Chooser
      label="Open a dashboard as"
      placeholder="Role, club or committee"
      groups={groups}
      query={query}
      onQuery={setQuery}
      onClose={onClose}
    >
      {dashboards ? `No dashboard matches “${query}”.` : 'Loading the dashboards…'}
    </Chooser>
  );
}

// Blocked approvals: how many, and whether new ones arrived since this browser last opened the list.
function connectBlockedCount() {
  let snapshot = { total: 0, keys: [] },
    seen = new Set(),
    key,
    run = 0,
    opened = false;
  const ready = window.adminDashboardData.ready.then(state => {
    key = 'miu:admin-blocked-seen:' + state.cacheKey;
    seen = new Set(stored(key));
  });
  const paint = () => {
    const fresh = snapshot.keys.some(item => !seen.has(item));
    paintCount(
      'blocked-requests',
      snapshot.total,
      `${snapshot.total} blocked requests${fresh ? ', new requests available' : ', viewed and awaiting review'}`,
      fresh
    );
    window.dispatchEvent(new CustomEvent('admin:blocked', { detail: snapshot.total }));
  };
  const refresh = async () => {
    const current = ++run;
    try {
      await ready;
      const data = await request('/api/admin/workflows/blocked?summary=1', { siteStartupNonBlocking: true });
      if (current !== run || !Array.isArray(data.keys) || !Number.isSafeInteger(data.total) || data.total < 0) return;
      snapshot = data;
      paint();
    } catch {
      /* Keep the last confirmed count during a connection failure. */
    }
  };
  const loaded = async event => {
    if (document.body.dataset.tool !== 'blocked-requests' || !Array.isArray(event.detail?.keys)) return;
    try {
      await ready;
      if (!opened || event.detail.markSeen) {
        opened = true;
        seen = new Set(event.detail.keys.filter(item => typeof item === 'string'));
        store(key, [...seen]);
      }
      snapshot = { total: event.detail.total, keys: event.detail.keys };
      paint();
      void refresh();
    } catch {
      /* The session must be verified before the seen state is stored. */
    }
  };
  const elsewhere = event => {
    if (event.key === key) {
      seen = new Set(stored(key));
      paint();
    }
  };
  document.addEventListener('miu:blocked-inbox-loaded', loaded);
  window.addEventListener('storage', elsewhere);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  const stop = window.adminDashboardData.watch(({ keys, local }) => {
    if (local || keys.includes('blocked-requests')) void refresh();
  });
  void refresh();
  return () => {
    stop();
    document.removeEventListener('miu:blocked-inbox-loaded', loaded);
    window.removeEventListener('storage', elsewhere);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('online', refresh);
  };
}
function paintCount(tool, total, label, fresh = false) {
  for (const badge of document.querySelectorAll(`[data-nav-count="${tool}"]`)) {
    badge.hidden = !total;
    badge.textContent = total > 99 ? '99+' : String(total);
    badge.title = label;
    badge.setAttribute('aria-label', label);
    badge.classList.toggle('is-new', fresh);
  }
}

export function AdminShell({ tool, native }) {
  const [open, setOpen] = useState(null),
    [session, setSession] = useState(null);
  useEffect(() => {
    const listeners = new AbortController(),
      { signal } = listeners;
    const stops = [connectBlockedCount()];
    if (tool) store(RECENT, [tool, ...stored(RECENT).filter(id => id !== tool && byId.has(id))].slice(0, 8));
    // On a phone the tabs scroll sideways: the open one is in view.
    const tabs = document.querySelector('.ad-tabs'),
      current = tabs?.querySelector('[aria-current]');
    if (current) tabs.scrollLeft = current.offsetLeft - tabs.clientWidth / 3;
    // Reload what is shown. Tools of other dashboards redraw as a page, so edits in them are asked about first.
    const unsaved = () =>
      isEdited(document) ||
      Boolean(tool === 'excel-review' && ($('excelReviewFile')?.files?.length || $('excelImportConfirm')?.disabled)) ||
      Boolean($('memberImportFile')?.files?.length);
    const refresh = async () => {
      if (
        !native &&
        unsaved() &&
        !(await confirmAction({
          title: 'Load the latest data?',
          message: 'Your unsaved changes on this page will be lost.',
          confirm: 'Load data',
          cancel: 'Keep editing',
          danger: true
        }))
      )
        return false;
      window.adminDashboardData.invalidate();
      if (native) window.dispatchEvent(new Event('admin:reload'));
      else location.reload();
      return true;
    };
    window.miuRefreshPage = refresh;
    window.miuDashboardGoBack = () => {
      if (!tool) return false;
      if (history.length > 1) history.back();
      else location.assign('/admin');
      return true;
    };
    window.addEventListener(REFRESH, () => void refresh(), { signal });
    $('adminNavRefresh').addEventListener(
      'click',
      event => {
        const button = event.currentTarget;
        button.classList.add('is-turning');
        setTimeout(() => button.classList.remove('is-turning'), 700);
        void refresh();
      },
      { signal }
    );
    $('applyUpdates').addEventListener('click', () => void refresh(), { signal });
    // A tool of another dashboard cannot merge new data into a form that is being edited, so it only says so.
    if (!native)
      stops.push(
        window.adminDashboardData.watch(({ keys, local }) => {
          if (!local && keys.includes(tool)) {
            if (unsaved()) $('pendingUpdates').hidden = false;
            else window.dispatchEvent(new Event('admin:embedded-reload'));
          }
        })
      );
    $('adminFind').addEventListener('click', () => setOpen('find'), { signal });
    $('adminOpenAs').addEventListener('click', () => setOpen('as'), { signal });
    $('adminNavSignout').addEventListener('click', () => void signOut().catch(toastError), { signal });
    window.addEventListener('admin:find', () => setOpen('find'), { signal });
    document.addEventListener(
      'keydown',
      event => {
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          setOpen(current => (current === 'find' ? null : 'find'));
        }
      },
      { signal }
    );
    const identify = async () => {
      const [account, photo] = await Promise.all([
        request('/api/site/account-session', { siteStartupNonBlocking: true }).catch(() => null),
        request('/api/site/account-photo', { siteStartupNonBlocking: true }).catch(() => null)
      ]);
      if (signal.aborted) return;
      setSession(account);
      if (account) window.__miuAccountSession = account; // Read by the swipe back.
      const name = account?.name || 'Administrator',
        image = photo?.url && /^(https?:\/\/|\/(?!\/)|data:image\/)/i.test(photo.url) ? document.createElement('img') : null;
      $('accountName').textContent = name;
      $('accountEmail').textContent = account?.email || '';
      $('accountInitial').textContent = (account?.email || name).charAt(0).toUpperCase();
      if (image) {
        image.alt = '';
        image.src = photo.url;
        image.addEventListener('load', () => $('accountInitial').replaceChildren(image));
      }
    };
    window.addEventListener('miu:account-session-changed', identify, { signal });
    const later = window.siteStartup?.afterStartup || (work => void work());
    later(identify);
    later(
      () =>
        void request('/api/admin/applications')
          .then(list => {
            const total = list.filter(item => item.status === 'pending').length;
            paintCount('applications', total, `${total} applications waiting for review`);
          })
          .catch(() => {})
    );
    const support = ({ fresh, open }) => {
      paintCount('support', fresh || open, `${fresh || open} chats waiting for an answer`, fresh + open > 0);
      document.querySelectorAll('[data-nav-count="support"]').forEach(badge => {
        badge.dataset.badgeState = fresh ? 'unread' : 'pending';
      });
    };
    const countSupport = () =>
      void request('/api/chats/admin?count=1', { siteStartupNonBlocking: true })
        .then(support)
        .catch(() => {});
    later(countSupport);
    stops.push(
      window.adminDashboardData.watch(({ keys, local }) => {
        if (local || keys.includes('support')) countSupport();
      })
    );
    window.addEventListener('admin:support', event => support(event.detail), { signal });
    window.addEventListener(
      'admin:pending',
      event => paintCount('applications', event.detail, `${event.detail} applications waiting for review`),
      { signal }
    );
    return () => {
      listeners.abort();
      stops.forEach(stop => stop?.());
    };
  }, []);
  const acting =
    session &&
    !['admin', 'software_development', 'student'].includes(session.role) &&
    session.dashboards?.find(
      item =>
        item.role === session.role &&
        (session.clubId === undefined || Number(item.clubId || 0) === Number(session.clubId || 0)) &&
        (item.committee || '') === (session.committee || '')
    );
  return (
    <>
      <ConfirmHost />
      {open === 'find' && <Palette onClose={() => setOpen(null)} openAs={() => setOpen('as')} />}
      {open === 'as' && <OpenAs onClose={() => setOpen(null)} dashboards={session?.dashboards} />}
      {acting &&
        createPortal(
          <div className="ad-notice is-warn" role="status">
            <Icon name="switch" />
            <div>
              Other dashboards open as{' '}
              <strong>
                {roleLabel(acting.role)}
                {acting.committee ? `, ${acting.committee}` : ''}
                {acting.clubName ? ` of ${acting.clubName}` : ''}
              </strong>
              .
            </div>
            <Button
              small
              onClick={() =>
                void send('POST', '/api/club-auth/switch-dashboard', { role: 'admin' })
                  .then(() => {
                    setSession(current => ({ ...current, role: 'admin' }));
                  })
                  .catch(toastError)
              }
            >
              Stop acting
            </Button>
          </div>,
          $('adminActing')
        )}
    </>
  );
}
