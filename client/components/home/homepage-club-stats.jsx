import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';

const store = createStore(null);
const cleared = new WeakSet();

export function updateHomepageClubStats(clubs) {
  store.set({
    totalClubsStat: clubs.length,
    openClubsStat: clubs.filter(club => club.status === 'open').length,
    fullClubsStat: clubs.filter(club => club.status === 'full').length,
    openingSoonClubsStat: clubs.filter(club => club.status === 'opening-soon').length
  });
}

export function HomepageClubStats() {
  const stats = useStore(store);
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
