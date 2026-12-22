import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

let counts = null;
const listeners = new Set();
const cleared = new WeakSet();
const getCounts = () => counts;

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function updateHomepageClubStats(clubs) {
  counts = {
    totalClubsStat: clubs.length,
    openClubsStat: clubs.filter(club => club.status === 'open').length,
    fullClubsStat: clubs.filter(club => club.status === 'full').length,
    openingSoonClubsStat: clubs.filter(club => club.status === 'opening-soon').length
  };
  listeners.forEach(listener => listener());
}

export function HomepageClubStats() {
  const stats = useSyncExternalStore(subscribe, getCounts, getCounts);
  if (!stats) return null;

  return Object.entries(stats).map(([id, count]) => {
    const host = document.getElementById(id);
    if (!host) return null;
    if (!cleared.has(host)) {
      host.replaceChildren();
      cleared.add(host);
    }
    return createPortal(String(count), host, id);
  });
}
