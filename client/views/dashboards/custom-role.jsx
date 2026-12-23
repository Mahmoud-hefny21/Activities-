// The page at /dashboards/custom-role.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useState } from 'react';
import { Board, Notifications } from '../../components/staff/workflow.jsx';
import { asset, CoreScripts, CoreStyles, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };
export const bodyProps = { "className": "custom-role-page staff-dashboard" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Staff dashboard · MIU Activities"}</title>
      <SiteFont />
      <CoreScripts />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/approval-dashboard.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/workflow.css')} />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/pages/club-dashboard-ref.css')} />
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
      <link rel="stylesheet" href={asset('/assets/css/staff-dashboard.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/dashboard-hero.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container committee-dashboard-layout" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. The role (?role=key) decides which workflow
// tools (approval requests, notifications) this staff member sees.
const LABELS = { requests: 'Approval requests', notifications: 'Notifications' };
const HELP = { requests: 'Review requests and requested corrections', notifications: 'Open your workflow updates' };

async function api(url) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw Error(data.message || 'Dashboard access could not be confirmed.');
  return data;
}

export function App() {
  const [role, setRole] = useState(null);
  const [total, setTotal] = useState(null);
  const [feedback, setFeedback] = useState('Loading your assigned tools…');
  const [panel, setPanel] = useState('overview');
  const [opened, setOpened] = useState(() => new Set());

  useEffect(() => {
    let live = true;
    (async () => {
      const data = await api('/api/custom-dashboard/' + encodeURIComponent(new URLSearchParams(location.search).get('role')));
      if (!live) return;
      document.title = data.name + ' · MIU Activities';
      setRole(data);
      if (data.modules.includes('requests')) { const listing = await api('/api/workflow/requests'); if (live) setTotal(listing.total); }
      if (live) setFeedback('');
    })().catch(error => { if (live) setFeedback(error.message); });
    return () => { live = false; };
  }, []);

  const modules = role?.modules || [];
  const show = name => {
    if (name !== 'overview' && !modules.includes(name)) return;
    setPanel(name);
    setFeedback('');
    if (name !== 'overview') setOpened(current => new Set(current).add(name));
  };
  const link = name => ({ 'data-role-panel': name, onClick: () => show(name), ...(panel === name ? { 'aria-current': 'page' } : {}) });
  return (
    <>
      <h1 className="visually-hidden">Staff dashboard</h1>
      {' '}
      <aside className="committee-sidebar" aria-label="Staff dashboard navigation">
        <h2>DASHBOARD</h2>
        <button className={'committee-sidebar-link' + (panel === 'overview' ? ' is-active' : '')} type="button" {...link('overview')}>
          Overview
        </button>
        <div id="customRoleNavigation">
          {modules.map(name => <button key={name} type="button" className={'committee-sidebar-link' + (panel === name ? ' is-active' : '')} {...link(name)}>{LABELS[name]}</button>)}
        </div>
        <a className="committee-sidebar-link" href="/">View website</a>
      </aside>
      {' '}
      <section className="committee-card">
        <div className="committee-top miu-ref-hero miu-campus-dashboard-hero">
          <div className="miu-ref-hero-copy">
            <span className="committee-label admin-eyebrow">STAFF DASHBOARD</span>
            <h1 id="customRoleTitle" className="miu-ref-hero-title">{role ? role.name : 'Your dashboard'}</h1>
            <p id="customRoleDescription" className="miu-ref-hero-sub">{role?.description}</p>
          </div>
        </div>
        <p id="customRoleFeedback" role="status">{feedback}</p>
        {' '}
        <section id="customOverviewPanel" hidden={panel !== 'overview'}>
          <h2>Overview</h2>
          <p id="customRoleScope" className="workflow-note">{role && (role.scope === 'global' ? 'Review tools for all clubs, within this role’s permissions.' : 'Review tools for your assigned clubs.')}</p>
          <div id="customRoleStats" className="committee-overview-stats overview-grid-4">
            {total !== null && <article className="overview-stat-card"><span>Accessible requests</span><strong>{total}</strong><small>Open Approval requests to filter and review.</small></article>}
            {total !== null || !modules.includes('requests') ? modules.map(name => <button key={name} type="button" className={'overview-stat-card' + (panel === name ? ' is-active' : '')} {...link(name)}><span>{LABELS[name]}</span><small>{HELP[name]}</small></button>) : null}
          </div>
        </section>
        {' '}
        <section id="customRequestsPanel" hidden={panel !== 'requests'}>{opened.has('requests') && <Board context={{ modules: role.modules, types: role.types, embedNotifications: false }} />}</section>
        <section id="customNotificationsPanel" hidden={panel !== 'notifications'}>{opened.has('notifications') && <Notifications wrap={false} />}</section>
      </section>
    </>
  );
}
