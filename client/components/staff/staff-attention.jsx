import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useInbox } from '../shared/chats.jsx';

export function StaffAttention() {
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    let section, tilesObserver, waitForStats, timeout;
    const mount = () => {
      const stats = document.querySelector('.committee-overview-stats');
      if (!stats || document.getElementById('staffTodoTitle')) return Boolean(stats);
      section = document.createElement('section');
      section.className = 'president-todo staff-todo';
      section.setAttribute('aria-labelledby', 'staffTodoTitle');
      stats.after(section);

      function update() {
        const tiles = [...stats.querySelectorAll('.overview-stat-card')]
          .map(card => ({
            card,
            label: card.querySelector('span')?.textContent.trim() || '',
            value: card.querySelector('strong')?.textContent.trim() || '',
            note: card.querySelector('small')?.textContent.trim() || ''
          }))
          .filter(tile => /pending|awaiting|to review|reviews|post-event/i.test(tile.label));
        const loaded = tiles.every(tile => /^\d/.test(tile.value));
        const waiting = tiles.filter(tile => Number(tile.value.replace(/[^0-9]/g, '')) > 0);
        section.hidden = !tiles.length;
        setOverview({ section, loaded, waiting });
      }

      tilesObserver = new MutationObserver(update);
      tilesObserver.observe(stats, { subtree: true, childList: true, characterData: true });
      update();
      return true;
    };

    if (!mount()) {
      waitForStats = new MutationObserver(() => {
        if (!mount()) return;
        waitForStats.disconnect();
        clearTimeout(timeout);
      });
      waitForStats.observe(document.body, { childList: true, subtree: true });
      timeout = setTimeout(() => waitForStats.disconnect(), 15000);
    }

    return () => {
      tilesObserver?.disconnect();
      waitForStats?.disconnect();
      clearTimeout(timeout);
      section?.remove();
    };
  }, []);

  if (!overview) return null;
  const { section, loaded, waiting } = overview;
  return createPortal(
    <AttentionList loaded={loaded} waiting={waiting.map(({ card, ...item }) => ({ ...item, open: () => card.click() }))} />,
    section
  );
}

// Requests another office wants back, and refusals this person has not opened yet (GET /api/workflow/returns).
function useReturns() {
  const [returns, setReturns] = useState([]);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const response = await fetch('/api/workflow/returns', { cache: 'no-store', siteStartupNonBlocking: true }).catch(() => null);
      const items = response?.ok ? await response.json() : null;
      if (live && Array.isArray(items)) setReturns(items);
    };
    void load();
    // The site asks for new messages every minute and when the tab is opened again; the overview may also be opened again.
    const events = ['miu:inbox', 'dashboard:panel-change'];
    events.forEach(name => window.addEventListener(name, load));
    return () => {
      live = false;
      events.forEach(name => window.removeEventListener(name, load));
    };
  }, []);
  return returns.map(({ id, label, title, link }) => ({
    label,
    text: title,
    open: async () => {
      if (id) await fetch(`/api/workflow/notifications/${id}/read`, { method: 'POST' }).catch(() => {});
      location.assign(link);
    }
  }));
}

// waiting: [{ label, value, note, open }]
// On a phone the list waits behind one number card; on a wide screen the first three show, the rest behind "See more".
export function AttentionList({ waiting: tools, loaded }) {
  const [shown, setShown] = useState(false);
  const returns = useReturns(),
    { fresh, open } = useInbox('club'),
    waiting = [
      ...returns,
      ...(fresh + open
        ? [
            {
              label: fresh ? 'New messages' : 'Messages without an answer',
              value: String(fresh || open),
              note: '',
              open: () => document.querySelector('.committee-sidebar [data-open-chats]').click()
            }
          ]
        : []),
      ...tools
    ];
  return (
    <>
      <h3 id="staffTodoTitle" className="president-quick-title">
        Needs your attention
      </h3>
      <div className="staff-todo-card">
        <button type="button" className="overview-stat-card" aria-expanded={shown} onClick={() => setShown(!shown)}>
          <span>Needs your attention</span>
          <strong data-badge-state={waiting.length ? 'new' : undefined}>{waiting.length || (loaded ? 0 : '—')}</strong>
          <small>{shown ? 'Hide' : 'Show'}</small>
        </button>
      </div>
      <ul className={'president-todo-list' + (shown ? ' is-shown' : '')} aria-live="polite">
        {waiting.length
          ? waiting.map(({ label, value, note, text, open }, index) => (
              <li key={index} className="president-todo-item is-warning">
                <div>
                  <strong>{label}</strong>
                  <span>{text || `${value} waiting${note ? ' \u00b7 ' + note : ''}`}</span>
                </div>
                <button type="button" className="secondary-btn president-todo-action" onClick={open}>
                  Open
                </button>
              </li>
            ))
          : loaded && (
              <li className="president-todo-item is-done">
                <div>
                  <strong>All caught up</strong>
                  <span>Nothing waiting.</span>
                </div>
              </li>
            )}
      </ul>
      {waiting.length > 3 && (
        <button type="button" className="secondary-btn staff-todo-more" aria-expanded={shown} onClick={() => setShown(!shown)}>
          {shown ? 'See less' : `See more (${waiting.length - 3})`}
        </button>
      )}
    </>
  );
}
