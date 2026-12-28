// The page at /dashboards/custom-role.html, served by Express (services/platform/react-pages.js) from this file:
// the dashboard of a role the administrator made, in the approval team's design. ?role=key says which one.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api as requestJson, el } from '../../lib/helpers.js';
import { Board, Notifications } from '../../components/staff/requests-board.jsx';
import {
  ApprovalHead,
  approvalBodyProps,
  ApprovalPage,
  ChatsCard,
  MenuItem,
  MenuStart,
  NumberCard,
  OverviewPanel,
  ReviewCard
} from '../../components/shared/staff-dashboard.jsx';
export const htmlProps = { lang: 'en' };
export const bodyProps = approvalBodyProps;

export const Head = () => <ApprovalHead title="Staff Dashboard" styles={['pages/workflow']} />;

export function Body() {
  return (
    <ApprovalPage
      heading="Staff dashboard"
      scope="custom"
      label="Staff dashboard"
      brand="MIU Staff"
      brandNote="Staff Dashboard"
      menu={
        <>
          <MenuStart />
          <MenuItem id="customRequestsLink" panel="customRequestsPanel" badge="requests" hidden>
            Approval requests
          </MenuItem>
          <MenuItem id="customNotificationsLink" panel="customNotificationsPanel" badge="notifications" hidden>
            Notifications
          </MenuItem>
        </>
      }
    >
      <ReviewCard title="Your dashboard" note="Loading…">
        <OverviewPanel columns="2" chats={false}>
          <NumberCard label="Pending requests" note="Awaiting your review" count="requests" panel="customRequestsPanel" hidden />
          <NumberCard
            label="All requests"
            note="Every request you can view"
            count={{ id: 'customRequestsTotal' }}
            panel="customRequestsPanel"
            hidden
          />
          <ChatsCard hidden />
        </OverviewPanel>
        <section id="customRequestsPanel" className="committee-inline-panel" hidden></section>
        <section id="customNotificationsPanel" className="committee-inline-panel" hidden></section>
      </ReviewCard>
    </ApprovalPage>
  );
}

const api = url => requestJson(url, {}, 'Dashboard access could not be confirmed.');
const PANELS = {
  requests: ['customRequestsLink', 'customRequestsPanel'],
  notifications: ['customNotificationsLink', 'customNotificationsPanel']
};

export function App() {
  const [role, setRole] = useState(null);

  useEffect(() => {
    let live = true;
    const say = text => {
      const line = el('sessionMessage');
      if (line) line.textContent = text;
    };
    (async () => {
      const data = await api('/api/custom-dashboard/' + encodeURIComponent(new URLSearchParams(location.search).get('role')));
      if (!live) return;
      document.title = data.name + ' · MIU Activities';
      el('committeeTitle').textContent = data.name;
      document.querySelector('.club-dashboard-subtitle').textContent = data.description || 'Staff dashboard';
      document.querySelector('.president-sidebar-brand strong').textContent = data.name;
      for (const [name, [link, panel]] of Object.entries(PANELS)) {
        const shown = data.modules.includes(name);
        el(link).hidden = !shown;
        document.querySelectorAll(`.overview-stat-card[data-dashboard-panel="${panel}"]`).forEach(card => {
          card.hidden = !shown;
        });
        // A refresh opens the panel that was open, which may belong to a role with other tools.
        if (!shown && !el(panel).hidden) window.dashboardPanels?.showOverview();
      }
      setRole(data);
      if (!data.modules.includes('requests')) return;
      document.querySelectorAll('[data-open-chats]').forEach(item => {
        item.hidden = false;
      }); // a role that reviews requests talks to the clubs
      if (!data.stages.length) say('No approval stage uses this role yet, so no requests arrive.');
      const [waiting, all] = await Promise.all([api('/api/workflow/requests?state=review'), api('/api/workflow/requests')]);
      if (!live) return;
      // shortcut: counts the first 50 requests under review; a count from the server is needed past that.
      window.dashboardUnread?.update(
        'requests',
        waiting.items.filter(item => item.roles.includes(data.key)).map(item => item.kind + item.id)
      );
      el('customRequestsTotal').textContent = all.total;
    })().catch(error => {
      if (live) say(error.message);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!role) return null;
  return (
    <>
      {role.modules.includes('requests') &&
        createPortal(
          <Board context={{ modules: role.modules, types: role.types, embedNotifications: false }} />,
          el('customRequestsPanel')
        )}
      {role.modules.includes('notifications') && createPortal(<Notifications open />, el('customNotificationsPanel'))}
    </>
  );
}
