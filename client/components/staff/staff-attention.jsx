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
          .filter(tile => /pending|awaiting|to review|reviews|restart|post-event/i.test(tile.label));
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

// waiting: [{ label, value, note, open }]
export function AttentionList({ waiting: tools, loaded }) {
  const { fresh, open } = useInbox('club'),
    waiting =
      fresh + open
        ? [
            {
              label: fresh ? 'New messages' : 'Messages without an answer',
              value: String(fresh || open),
              note: '',
              open: () => document.querySelector('.committee-sidebar [data-open-chats]').click()
            },
            ...tools
          ]
        : tools;
  return (
    <>
      <h3 id="staffTodoTitle" className="president-quick-title">
        Needs your attention
      </h3>
      <ul className="president-todo-list" aria-live="polite">
        {waiting.length
          ? waiting.map(({ label, value, note, open }, index) => (
              <li key={index} className="president-todo-item is-warning">
                <div>
                  <strong>{label}</strong>
                  <span>
                    {value} waiting{note ? ' \u00b7 ' + note : ''}
                  </span>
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
    </>
  );
}
