// PR dashboard "Club member directory" (React port of member-directory.js, PR mode: the only mode a
// page opens). The panel frame (title, club select, Excel link) stays server-rendered; React draws the
// rosters into #memberDirectoryList. Also keeps the sidebar's "Members" unread badge in step.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { committeePill } from '../club-dashboard/member-roster.jsx';
import { whenReady } from '../../lib/when-ready.js';
import { el } from '../../lib/helpers.js';

const FRESH = 25_000;

function updateUnread(clubs) {
  const keys = [];
  (Array.isArray(clubs) ? clubs : []).forEach(club => {
    (Array.isArray(club.members) ? club.members : []).forEach(member => {
      keys.push(`${club.id}:${member.createdAt || `${member.name || ''}:${member.committee || ''}:${member.position || ''}`}`);
    });
  });
  window.dashboardUnread?.update('clubMembers', keys);
}

const Empty = ({ text, error = false }) => <p className={`member-directory-empty${error ? ' is-error' : ''}`}>{text}</p>;

function Club({ club }) {
  const members = Array.isArray(club.members) ? club.members : [];
  const total = Number(club.totalCount) || 0;
  return (
    <section className="member-directory-club">
      <header>
        <h3>{club.name}</h3>
        <span>{`${members.length} named · ${total} total`}</span>
      </header>
      {!members.length ? (
        <Empty text="No members yet." />
      ) : (
        <div className="member-directory-people">
          {members.map((member, index) => (
            <article className="member-directory-person" key={index}>
              <div>
                <strong>{member.name || 'Unnamed member'}</strong>
                <p>{member.position || 'Member'}</p>
              </div>
              <span className="member-directory-level">{committeePill(member.committee)}</span>
            </article>
          ))}
        </div>
      )}
      {members.length < total && (
        <p className="member-directory-note">{`${Number(club.totalCount) - members.length} members are included in the club total but do not have named profiles yet.`}</p>
      )}
    </section>
  );
}

export function MemberDirectory() {
  // view: null (nothing drawn yet) | { message, error } | { clubs, selected, draw }
  const [view, setView] = useState(null);
  const s = useRef({ clubs: [], cache: null, request: null, draws: 0 }).current;

  async function loadData(force = false) {
    if (!force && s.cache && Date.now() - s.cache.loadedAt < FRESH) return s.cache.clubs;
    if (!force && s.request) return s.request;
    const request = (async () => {
      const [publicResponse, rosterResponse] = await Promise.all([
        fetch('/api/clubs?media=links', { cache: 'no-store' }),
        fetch('/api/committee/club-members', { cache: 'no-store', credentials: 'same-origin' })
      ]);
      const publicClubs = await publicResponse.json();
      const rosterResult = await rosterResponse.json();
      if (!publicResponse.ok) throw new Error(publicClubs.message || 'Could not load the clubs list.');
      if (!rosterResponse.ok) throw new Error(rosterResult.message || 'Could not load club members.');
      const rosterClubs = Array.isArray(rosterResult) ? rosterResult : Array.isArray(rosterResult.clubs) ? rosterResult.clubs : [];
      const rosterById = new Map(rosterClubs.map(club => [Number(club.id), club]));
      const clubs = (Array.isArray(publicClubs) ? publicClubs : []).map(club => {
        const roster = rosterById.get(Number(club.id));
        return {
          ...club,
          totalCount: Number.isFinite(Number(roster?.totalCount)) ? Number(roster.totalCount) : Number(club.members) || 0,
          members: Array.isArray(roster?.members) ? roster.members : []
        };
      });
      s.cache = { clubs, loadedAt: Date.now() };
      updateUnread(clubs);
      window.dashboardSync?.report('clubMembers', 'success');
      return clubs;
    })();
    s.request = request;
    try {
      return await request;
    } finally {
      if (s.request === request) s.request = null;
    }
  }

  const draw = () => setView({ clubs: s.clubs, selected: el('memberDirectoryClubSelect').value, draw: ++s.draws });

  async function open() {
    const dialog = el('memberDirectoryDialog'),
      select = el('memberDirectoryClubSelect');
    el('memberDirectoryDescription').textContent = '';
    const filter = select.closest('.member-directory-filter');
    if (filter) {
      filter.hidden = false;
      filter.classList.remove('hidden');
    }
    if (dialog.classList.contains('committee-inline-panel') && window.dashboardPanels) window.dashboardPanels.show('memberDirectoryDialog');
    else {
      dialog.hidden = false;
      if (!dialog.open) dialog.showModal();
    }
    if (!(s.cache && Date.now() - s.cache.loadedAt < FRESH)) setView({ message: 'Loading club members…' });
    try {
      s.clubs = await loadData();
      updateUnread(s.clubs);
      select.replaceChildren(new Option('Choose a club', ''), ...s.clubs.map(club => new Option(club.name, String(club.id))));
      select.value = '';
      draw();
    } catch (error) {
      setView({ message: error.message, error: true });
    }
  }

  async function refreshUnread() {
    window.dashboardSync?.report('clubMembers', 'loading');
    try {
      const response = await fetch('/api/committee/club-members', { cache: 'no-store' });
      const clubs = await response.json();
      if (!response.ok) throw new Error(clubs.message || 'Could not load club members.');
      if (!Array.isArray(clubs)) throw new Error('Unexpected club members response.');
      updateUnread(clubs);
      window.dashboardSync?.report('clubMembers', 'success');
    } catch (error) {
      window.dashboardSync?.report('clubMembers', 'error', error.message);
    }
  }

  useEffect(() => {
    const openers = [...document.querySelectorAll('[data-open-member-directory]')];
    const closers = [...document.querySelectorAll('[data-close-member-directory]')];
    const select = el('memberDirectoryClubSelect');
    const onClose = () => {
      const dialog = el('memberDirectoryDialog');
      if (dialog.classList.contains('committee-inline-panel') && window.dashboardPanels) window.dashboardPanels.showOverview();
      else dialog.close();
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshUnread();
    };
    let timer = 0,
      live = true;
    whenReady(() => {
      if (!live) return;
      openers.forEach(button => button.addEventListener('click', open));
      closers.forEach(button => button.addEventListener('click', onClose));
      select.addEventListener('change', draw);
      const preload = () => loadData().catch(error => window.dashboardSync?.report('clubMembers', 'error', error.message));
      if (window.siteStartup?.afterStartup) window.siteStartup.afterStartup(preload);
      else preload();
      window.addEventListener('dashboard:refresh', refreshUnread);
      timer = window.setInterval(onVisible, 30000);
      document.addEventListener('visibilitychange', onVisible);
    });
    return () => {
      live = false;
      openers.forEach(button => button.removeEventListener('click', open));
      closers.forEach(button => button.removeEventListener('click', onClose));
      select.removeEventListener('change', draw);
      window.removeEventListener('dashboard:refresh', refreshUnread);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  if (!view) return null;
  let content;
  if ('message' in view) content = <Empty text={view.message} error={view.error} />;
  else if (!view.clubs.length) content = <Empty text="No clubs were returned by the member directory." />;
  else if (!view.selected) content = <Empty text="Choose a club to see its members." />;
  else {
    const clubs = view.selected === 'all' ? view.clubs : view.clubs.filter(club => String(club.id) === view.selected);
    content = clubs.length ? (
      clubs.map(club => <Club key={`${view.draw}:${club.id}`} club={club} />)
    ) : (
      <Empty text="No clubs are available." />
    );
  }
  return createPortal(content, el('memberDirectoryList'));
}
