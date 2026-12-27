// Home page, club dashboard overview: "Needs your attention" lists what the club should act on now
// (React port of president-overview.js). Draws into #presidentTodoList.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { clubCan, isClubOwner } from '../../lib/club-access.js';
import { useInbox } from '../shared/chats.jsx';

// the home data module keeps the signed-in club in its top-level `state` (exposed by the home entry).
/* global state */
const clubAccount = () => (typeof state !== 'undefined' ? state.clubAccount : null);
const openSection = id => {
  if (typeof window.setPresidentDashboardSection === 'function') window.setPresidentDashboardSection(id);
  else document.querySelector(`[data-dashboard-section="${id}"]`)?.click();
};

function Item({ tone, title, detail, action, href, onClick }) {
  return (
    <li className={`president-todo-item is-${tone}`}>
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
      {href ? (
        <a className="secondary-btn president-todo-action" href={href}>
          {action}
        </a>
      ) : (
        <button className="secondary-btn president-todo-action" type="button" onClick={onClick}>
          {action}
        </button>
      )}
    </li>
  );
}

export function PresidentOverview() {
  const [drawn, setDrawn] = useState(null); // { account, needsReview, remote } at the last draw
  const s = useRef({ lastFetch: 0, remote: { block: null, club: null }, queued: false, cleared: false }).current;

  useEffect(() => {
    const list = document.getElementById('presidentTodoList');
    if (!list) return undefined;
    const render = () => {
      s.queued = false;
      const account = clubAccount();
      if (!account) return;
      if (!s.cleared) {
        s.cleared = true;
        list.replaceChildren();
      } // the server-rendered "Checking your club…" line
      setDrawn({
        account: { role: account.role, status: account.status, permissions: account.permissions },
        needsReview: Number(document.getElementById('statNeedsReview')?.textContent) || 0,
        remote: s.remote
      });
    };
    const queueRender = () => {
      if (!s.queued) {
        s.queued = true;
        requestAnimationFrame(render);
      }
    };
    async function refreshRemote() {
      const account = clubAccount();
      if (!account || Date.now() - s.lastFetch < 60000) return;
      s.lastFetch = Date.now();
      const [block, club] = await Promise.all([
        clubCan(account, 'events')
          ? fetch('/api/post-event-reports/block-status', { cache: 'no-store' })
              .then(r => (r.ok ? r.json() : null))
              .catch(() => null)
          : null,
        isClubOwner(account)
          ? fetch('/api/club/committees', { cache: 'no-store' })
              .then(r => (r.ok ? r.json() : null))
              .catch(() => null)
          : null
      ]);
      s.remote = { block, club };
      queueRender();
    }
    const observers = [];
    const watch = (node, options, callback) => {
      if (!node) return;
      const observer = new MutationObserver(callback);
      observer.observe(node, options);
      observers.push(observer);
    };
    const form = document.getElementById('presidentClubStatusForm');
    const onSubmit = () => setTimeout(queueRender, 800);
    const onCommittees = () => {
      s.lastFetch = 0;
      void refreshRemote();
    };
    let live = true;
    whenReady(() => {
      if (!live) return;
      // Re-render when the dashboard updates its numbers or opens the overview.
      watch(document.getElementById('statNeedsReview'), { childList: true, characterData: true, subtree: true }, queueRender);
      const view = document.getElementById('headDashboardView');
      watch(view, { attributes: true, attributeFilter: ['class'] }, () => {
        if (view.classList.contains('active')) {
          void refreshRemote();
          queueRender();
        }
      });
      const overview = document.getElementById('presidentOverviewPanel');
      watch(overview, { attributes: true, attributeFilter: ['class'] }, () => {
        if (!overview.classList.contains('hidden')) {
          void refreshRemote();
          queueRender();
        }
      });
      form?.addEventListener('submit', onSubmit);
      for (const change of ['miu:committees-changed', 'miu:members-changed']) window.addEventListener(change, onCommittees);
      if (view?.classList.contains('active')) {
        void refreshRemote();
        queueRender();
      }
    });
    return () => {
      live = false;
      observers.forEach(observer => observer.disconnect());
      form?.removeEventListener('submit', onSubmit);
      for (const change of ['miu:committees-changed', 'miu:members-changed']) window.removeEventListener(change, onCommittees);
    };
  }, []);

  const list = document.getElementById('presidentTodoList');
  const { fresh: chats } = useInbox('club');
  if (!drawn || !list) return null;
  const { account, needsReview, remote } = drawn;
  const items = [];
  if (chats > 0)
    items.push(
      <Item
        key="chats"
        tone="warning"
        title={`${chats} new message${chats === 1 ? '' : 's'}`}
        detail="From the MIU offices."
        action="Open"
        onClick={() => document.querySelector('.president-sidebar-action[data-open-chats]').click()}
      />
    );
  if (needsReview > 0)
    items.push(
      <Item
        key="review"
        tone="warning"
        title={`${needsReview} applicant${needsReview === 1 ? '' : 's'} waiting for review`}
        detail="Review new applications."
        action="Review"
        onClick={() => openSection('presidentApplicantsPanel')}
      />
    );
  if (clubCan(account, 'events') && remote.block?.blocked) {
    const count = remote.block.pendingReports.length;
    items.push(
      <Item
        key="reports"
        tone="danger"
        title={`${count} post-event report${count === 1 ? '' : 's'} needed`}
        detail="New events wait for these reports."
        action="Open reports"
        href={remote.block.pendingReports[0]?.link || '/pages/post-event-reports.html'}
      />
    );
  }
  if (clubCan(account, 'recruitment') && ['closed', 'full'].includes(account.status))
    items.push(
      <Item
        key="status"
        tone="info"
        title={`Applications are ${account.status}`}
        detail="Students cannot apply."
        action="Change status"
        onClick={() => openSection('presidentClubStatusPanel')}
      />
    );
  if (isClubOwner(account) && remote.club?.needCommittee) {
    const count = remote.club.needCommittee;
    items.push(
      <Item
        key="committee"
        tone="warning"
        title={`${count} member${count === 1 ? ' needs' : 's need'} a committee`}
        detail="Choose a new committee."
        action="Assign"
        onClick={() => document.getElementById('openMemberManagerBtn')?.click()}
      />
    );
  }
  if (isClubOwner(account) && remote.club?.committees && !remote.club.committees.some(item => item.heads.length))
    items.push(
      <Item
        key="heads"
        tone="info"
        title="No committee heads yet"
        detail="Add the missing heads."
        action="Add heads"
        onClick={() => openSection('presidentHeadManager')}
      />
    );
  if (!items.length)
    items.push(
      <li key="done" className="president-todo-item is-done">
        <div>
          <strong>You’re all caught up</strong>
          <span>Nothing needs your attention right now.</span>
        </div>
      </li>
    );
  return createPortal(items, list);
}
