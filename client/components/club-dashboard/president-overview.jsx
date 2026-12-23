// Home page, club dashboard overview: "Needs your attention" lists what the club should act on now
// (React port of president-overview.js). Draws into #presidentTodoList.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';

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
      <div><strong>{title}</strong><span>{detail}</span></div>
      {href
        ? <a className="secondary-btn president-todo-action" href={href}>{action}</a>
        : <button className="secondary-btn president-todo-action" type="button" onClick={onClick}>{action}</button>}
    </li>
  );
}

export function PresidentOverview() {
  const [drawn, setDrawn] = useState(null); // { account, needsReview, remote } at the last draw
  const s = useRef({ lastFetch: 0, remote: { block: null, heads: null }, queued: false, cleared: false }).current;

  useEffect(() => {
    const list = document.getElementById('presidentTodoList');
    if (!list) return undefined;
    const render = () => {
      s.queued = false;
      const account = clubAccount();
      if (!account) return;
      if (!s.cleared) { s.cleared = true; list.replaceChildren(); } // the server-rendered "Checking your club…" line
      setDrawn({ account: { role: account.role, status: account.status }, needsReview: Number(document.getElementById('statNeedsReview')?.textContent) || 0, remote: s.remote });
    };
    const queueRender = () => { if (!s.queued) { s.queued = true; requestAnimationFrame(render); } };
    async function refreshRemote() {
      const account = clubAccount();
      if (!account || Date.now() - s.lastFetch < 60000) return;
      s.lastFetch = Date.now();
      const president = ['president', 'vice_president'].includes(account.role);
      const [block, heads] = await Promise.all([
        president ? fetch('/api/post-event-reports/block-status', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null) : null,
        president ? fetch('/api/club/heads', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null) : null
      ]);
      s.remote = { block, heads: Array.isArray(heads) ? heads : null };
      queueRender();
    }
    const observers = [];
    const watch = (node, options, callback) => { if (!node) return; const observer = new MutationObserver(callback); observer.observe(node, options); observers.push(observer); };
    const form = document.getElementById('presidentClubStatusForm');
    const onSubmit = () => setTimeout(queueRender, 800);
    let live = true;
    whenReady(() => {
      if (!live) return;
      // Re-render when the dashboard updates its numbers or opens the overview.
      watch(document.getElementById('statNeedsReview'), { childList: true, characterData: true, subtree: true }, queueRender);
      const view = document.getElementById('headDashboardView');
      watch(view, { attributes: true, attributeFilter: ['class'] }, () => { if (view.classList.contains('active')) { void refreshRemote(); queueRender(); } });
      const overview = document.getElementById('presidentOverviewPanel');
      watch(overview, { attributes: true, attributeFilter: ['class'] }, () => { if (!overview.classList.contains('hidden')) { void refreshRemote(); queueRender(); } });
      form?.addEventListener('submit', onSubmit);
      if (view?.classList.contains('active')) { void refreshRemote(); queueRender(); }
    });
    return () => { live = false; observers.forEach(observer => observer.disconnect()); form?.removeEventListener('submit', onSubmit); };
  }, []);

  const list = document.getElementById('presidentTodoList');
  if (!drawn || !list) return null;
  const { account, needsReview, remote } = drawn;
  const president = ['president', 'vice_president'].includes(account.role);
  const items = [];
  if (needsReview > 0) items.push(<Item key="review" tone="warning" title={`${needsReview} applicant${needsReview === 1 ? '' : 's'} waiting for review`} detail="Interview, accept or reject new applications." action="Review" onClick={() => openSection('presidentApplicantsPanel')} />);
  if (president && remote.block?.blocked) {
    const count = remote.block.pendingReports.length;
    items.push(<Item key="reports" tone="danger" title={`${count} post-event report${count === 1 ? '' : 's'} needed`} detail="Your new events go live on the website after the Dean approves these reports." action="Open reports" href={remote.block.pendingReports[0]?.link || '/pages/post-event-reports.html'} />);
  }
  if (president && ['closed', 'full'].includes(account.status)) items.push(<Item key="status" tone="info" title={`Applications are ${account.status}`} detail="Students cannot apply to your club right now." action="Change status" onClick={() => openSection('presidentClubStatusPanel')} />);
  if (president && remote.heads && !remote.heads.length) items.push(<Item key="heads" tone="info" title="No committee heads yet" detail="Add a head for each committee so applicants reach the right person." action="Add heads" onClick={() => openSection('presidentHeadManager')} />);
  if (!items.length) items.push(<li key="done" className="president-todo-item is-done"><div><strong>You’re all caught up</strong><span>Nothing needs your attention right now.</span></div></li>);
  return createPortal(items, list);
}
