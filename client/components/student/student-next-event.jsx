import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

let snapshot = null;
const listeners = new Set();
const subscribe = listener => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => snapshot;

export function updateStudentNextEvent(clubs) {
  if (!document.getElementById('studentNextEvent') || !document.getElementById('studentNextEventButton')) return;

  // These helpers remain in the home data module while it owns the directory's events.
  const membership = new Set(clubs.map(club => Number(club.id)));
  const today = startOfLocalDay(new Date());
  const next = getAllEvents()
    .filter(event => membership.has(Number(event.clubId)) && parseEventDate(event.date) >= today && !eventIsOver(event))
    .sort((left, right) => left.date.localeCompare(right.date) || String(left.time || '').localeCompare(String(right.time || '')))[0];

  let card = snapshot?.card;
  if (next) {
    const date = parseEventDate(next.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const details = [date, next.time && (window.formatSiteTime?.(next.time) || next.time), next.location].filter(Boolean).join(' \u00b7 ');
    card = { event: next, image: next.image || next.clubImage, title: next.title || 'Event', clubName: next.clubName, details };
  }
  snapshot = { hidden: !next, card };
  listeners.forEach(listener => listener());
}

export function StudentNextEvent() {
  const preview = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const section = document.getElementById('studentNextEvent');
  const button = document.getElementById('studentNextEventButton');

  useLayoutEffect(() => {
    if (section && preview) section.hidden = preview.hidden;
  }, [section, preview]);

  const card = preview?.card;
  useLayoutEffect(() => {
    if (!button || !card) return;
    const open = () => window.openEventModal(card.event);
    button.onclick = open;
    return () => { if (button.onclick === open) button.onclick = null; };
  }, [button, card]);

  if (!button || !card) return null;
  return createPortal(<>
    {card.image ? <img src={String(card.image)} alt="" loading="lazy" decoding="async" /> : ''}
    {'\n    '}
    <span className="miu-featured-copy"><strong>{String(card.title)}</strong><span>{String(card.clubName ?? '')}</span><span>{card.details}</span></span>
    {'\n    '}
    <span className="miu-featured-arrow" aria-hidden="true">{'\u203a'}</span>
  </>, button);
}
