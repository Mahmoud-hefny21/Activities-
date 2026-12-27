function parseClubContentDate(value) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function compareClubUpcoming(left, right) {
  const leftDate = parseClubContentDate(left.date);
  const rightDate = parseClubContentDate(right.date);
  if (leftDate && rightDate && leftDate.getTime() !== rightDate.getTime()) return leftDate - rightDate;
  if (leftDate && !rightDate) return -1;
  if (!leftDate && rightDate) return 1;
  const leftCreated = new Date(left.createdAt || 0).getTime();
  const rightCreated = new Date(right.createdAt || 0).getTime();
  if (leftCreated !== rightCreated) return rightCreated - leftCreated;
  return (Number(right.requestId) || 0) - (Number(left.requestId) || 0);
}

export function compareClubNewest(left, right) {
  const leftCreated = new Date(left.createdAt || 0).getTime();
  const rightCreated = new Date(right.createdAt || 0).getTime();
  if (leftCreated !== rightCreated) return rightCreated - leftCreated;
  return (Number(right.requestId) || 0) - (Number(left.requestId) || 0);
}

export const CLUB_CONTENT_SECTIONS = [
  { key: 'events', label: 'Event', type: 'event', order: 'upcoming' },
  { key: 'posts', label: 'Feed', type: 'feed', order: 'newest' },
  { key: 'sponsors', label: 'Sponsor', type: 'sponsor', order: 'newest' },
  { key: 'booths', label: 'Booth', type: 'booth', order: 'upcoming' }
];

// Readable date like "Thu, 8 Oct 2026"; anything that is not YYYY-MM-DD is shown as written.
export function formatClubCardDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  if (!match) return String(value || '').trim();
  return new Date(+match[1], +match[2] - 1, +match[3]).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export function clubBoothLiveStatus(item) {
  const parseDay = val => {
    if (!val) return null;
    const d = /^\d{4}-\d{2}-\d{2}$/.test(val) ? new Date(`${val}T00:00:00`) : new Date(val);
    if (Number.isNaN(d.getTime())) return null;
    d.setHours(0, 0, 0, 0);
    return d;
  };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parseDay(item.boothOpenDate || item.date);
  const end = parseDay(item.boothCloseDate) || start;
  if (start && today >= start && (!end || today <= end)) return { key: 'open', label: 'Open now' };
  if (start && start > today) return { key: 'upcoming', label: 'Upcoming' };
  return { key: 'scheduled', label: 'Booth' };
}
