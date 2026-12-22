import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export function StaffOverviewCard() {
  const [card, setCard] = useState(null);

  useEffect(() => {
    let active = true;
    let observer;
    let timeout;

    async function load(host) {
      try {
        const response = await fetch('/api/post-event-reports/overview', { cache: 'no-store', siteStartupNonBlocking: true });
        if (!response.ok) return;
        const data = await response.json();
        const waiting = (data.reports || []).filter(report => report.awaitingYou).length;
        if (active) setCard({ host, waiting });
      } catch { /* The overview still works when the reports queue is unavailable. */ }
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
    <a className={`overview-stat-card${waiting ? ' has-items' : ''}`} href="/pages/post-event-reports.html" data-post-event-card="">
      <span>Post-event reports</span>
      <strong>{waiting}</strong>
      <small>{waiting ? 'Waiting for your decision' : 'Nothing waiting for you'}</small>
    </a>,
    host
  );
}
