// Home page, student dashboard: attendance check-in opens by itself (React port of student-checkin-auto.js).
// For every event the student registered for, check-in opens 30 minutes before the start (the server
// decides the window). When it opens, a banner appears at the top of the dashboard and the personal
// attendance QR opens once for that event.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';

const seenKey = item => `miu-checkin-opened:${item.source}:${item.clubId}:${item.eventRequestId || item.eventIndex}`;
const qrUrl = item => '/pages/attendance-qr.html?' + new URLSearchParams({ source: item.source, clubId: String(item.clubId), eventIndex: String(item.eventIndex), ...(item.eventRequestId ? { eventRequestId: String(item.eventRequestId) } : {}) });
const remember = key => { try { localStorage.setItem(key, '1'); } catch { /* storage blocked: the banner still shows */ } };
const opened = key => { try { return localStorage.getItem(key) === '1'; } catch { return false; } };

export function StudentCheckinAuto() {
  const [items, setItems] = useState([]);
  const [banner, setBanner] = useState(null);
  const s = useRef({ timer: 0, loading: false }).current;

  // The banner is the dashboard's first child while any check-in is open, and gone otherwise.
  useEffect(() => {
    const main = document.querySelector('.student-dashboard-main');
    if (!main) return;
    if (!items.length) { banner?.remove(); if (banner) setBanner(null); return; }
    if (!banner) {
      const section = document.createElement('section');
      section.className = 'student-checkin-banner';
      section.setAttribute('role', 'status');
      main.prepend(section);
      setBanner(section);
    }
  }, [items, banner]);

  useEffect(() => {
    const main = document.querySelector('.student-dashboard-main');
    if (!main) return undefined;
    const visible = () => main.offsetParent !== null && document.visibilityState === 'visible';
    async function check() {
      if (s.loading || !visible()) return;
      s.loading = true;
      try {
        const response = await fetch('/api/reverse-attendance/my-events', { cache: 'no-store' });
        if (!response.ok) { setItems([]); return; }
        const { items: all = [] } = await response.json();
        const open = all.filter(item => item.checkIn?.state === 'open');
        setItems(open);
        // Open the QR by itself the first time an event's check-in opens.
        const first = open.find(item => !opened(seenKey(item)));
        if (first) { remember(seenKey(first)); window.location.href = qrUrl(first); return; }
        // Wake up exactly when the next check-in opens (server clock), otherwise look again in a minute.
        const offset = all.find(item => item.checkIn)?.checkIn.serverNow - Date.now() || 0;
        const nextOpen = Math.min(...all.filter(item => item.checkIn?.state === 'waiting').map(item => item.checkIn.opensAt - offset - Date.now()));
        clearTimeout(s.timer);
        s.timer = setTimeout(check, Math.max(5000, Math.min(60000, Number.isFinite(nextOpen) ? nextOpen + 500 : 60000)));
      } catch { clearTimeout(s.timer); s.timer = setTimeout(check, 60000); }
      finally { s.loading = false; }
    }
    const onChange = () => { if (visible()) check(); };
    // The dashboard view is shown and hidden in place; check whenever it becomes visible.
    const observer = new MutationObserver(onChange);
    let live = true;
    whenReady(() => {
      if (!live) return;
      observer.observe(main.closest('.view, section, main') || document.body, { attributes: true, attributeFilter: ['class', 'hidden'] });
      document.addEventListener('visibilitychange', onChange);
      check();
    });
    return () => { live = false; observer.disconnect(); document.removeEventListener('visibilitychange', onChange); clearTimeout(s.timer); };
  }, []);

  if (!banner || !items.length) return null;
  return createPortal(items.map((item, index) => (
    <div className="student-checkin-row" key={index}>
      <div>
        <span className="admin-eyebrow">CHECK-IN IS OPEN</span>
        <strong>{item.title}</strong>
        <span>{[item.date, item.time ? (window.formatSiteTime?.(item.time) || item.time) : ''].filter(Boolean).join(' · ')}</span>
      </div>
      <a className="primary-btn" href={qrUrl(item)}>Show my attendance QR</a>
    </div>
  )), banner);
}
