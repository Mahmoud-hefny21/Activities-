import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export function StaffOverviewCard() {
  const [card, setCard] = useState(null);

  useEffect(() => {
    let active = true;
    let observer;
    let timeout;

    async function load(host) {
      // Shown at once like the other cards, so the count arriving never pushes the page down.
      setCard({ host });
      let waiting;
      try {
        const response = await fetch('/api/post-event-reports/overview', { cache: 'no-store', siteStartupNonBlocking: true });
        if (response.ok) waiting = ((await response.json()).reports || []).filter(report => report.awaitingYou).length;
      } catch {
        /* The overview still works when the reports queue is unavailable. */
      }
      if (active) setCard(waiting === undefined ? null : { host, waiting });
    }

    const host = document.querySelector('.committee-overview-stats');
    if (host) void load(host);
    else {
      observer = new MutationObserver(() => {
        const host = document.querySelector('.committee-overview-stats');
        if (!host) return;
        observer.disconnect();
        clearTimeout(timeout);
        void load(host);
      });
      observer.observe(document.body, { childList: true, subtree: true });
      timeout = setTimeout(() => observer.disconnect(), 15000);
    }

    return () => {
      active = false;
      observer?.disconnect();
      clearTimeout(timeout);
    };
  }, []);

  if (!card) return null;
  const { host, waiting } = card;
  return createPortal(
    <a className="overview-stat-card" href="/pages/post-event-reports.html" data-post-event-card="">
      <span>Post-event reports</span>
      <strong data-badge-state={waiting ? 'pending' : undefined}>{waiting ?? '—'}</strong>
      <small>{waiting === undefined ? 'Open the reports' : waiting ? 'Waiting for your decision' : 'Nothing waiting for you'}</small>
    </a>,
    host
  );
}
