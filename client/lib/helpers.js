// Small helpers several components use.
// The attendance scanner, or the student's own QR page, open on this event (club 0: an MIU event).
export const attendancePage = (page, { clubId, eventRequestId }) =>
  `/pages/${page}.html?${new URLSearchParams({ source: Number(clubId) ? 'club' : 'miu', clubId, eventRequestId })}`;
export const el = id => document.getElementById(id);
export const text = value => String(value ?? '');
// "changes_requested" -> "changes requested" (shared.js has the full wording).
export const plainWords = value => (window.MiuUI?.plainWords || (words => String(words || '').replaceAll('_', ' ')))(value);
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
// Every date and time on the site: "26 Dec 2026", "4:14 AM" (12 hours, no seconds).
const parsed = value => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
export const shortDate = value => parsed(value)?.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) || '';
export const clockTime = value => parsed(value)?.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) || '';
export const dateTime = value => (parsed(value) ? `${shortDate(value)}, ${clockTime(value)}` : '');
// The semester so far, to start a report from: autumn from 1 September, spring from 1 February.
export const semesterSoFar = (end = cairoToday()) => {
  const [year, month] = end.split('-').map(Number);
  return { start: month === 1 ? `${year - 1}-09-01` : month < 9 ? `${year}-02-01` : `${year}-09-01`, end };
};
// Today in Cairo: "2026-12-27".
export const cairoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
// "14:30" -> "2:30 PM". layout.js brings formatSiteTime, and the home page may draw before it.
export function eventTime(value) {
  if (!value) return '';
  const formatted = window.formatSiteTime?.(value);
  if (formatted) return formatted;
  const clock = String(value).match(/^(\d{1,2}):(\d{2})/);
  return clock ? `${Number(clock[1]) % 12 || 12}:${clock[2]} ${Number(clock[1]) < 12 ? 'AM' : 'PM'}` : String(value);
}
// "Just now", "26 min ago", "1 hour ago", "3 days ago", then the date.
export function timeAgo(value) {
  if (!parsed(value)) return '';
  const minutes = Math.floor((Date.now() - parsed(value)) / 60000),
    days = Math.floor(minutes / 1440);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (!days) return `${plural(Math.floor(minutes / 60), 'hour')} ago`;
  return days < 7 ? `${plural(days, 'day')} ago` : shortDate(value);
}
// A club's categories are saved in one text: "Software , AI," -> ['Software', 'AI'].
export const splitCategories = value =>
  String(value || '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
// Cloudinary pictures in the width asked for (shared.js).
export const image = (value, width) => (window.miuImage || String)(value, width);

// JSON from the site's own API; throws the server's message (or `failed`) with the answer's status and code.
export async function api(url, options = {}, failed = 'Request failed.') {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.message || failed), { status: response.status, code: data.code });
  return data;
}

// The comment a request was returned with: { role, text }, or null.
export function activeComment(item) {
  if (item.status !== 'changes_requested') return null;
  const all = Array.isArray(item.commentHistory) ? item.commentHistory : [];
  // An old request may not say who returned it: then it is whoever wrote last, or the one who left a comment.
  const role =
    item.editRequestedBy ||
    all.at(-1)?.role ||
    (item.type === 'entry_permit' ? ['security', 'pr', 'english'] : ['english', 'pr']).find(name => item.comments?.[name]);
  const history = all.filter(entry => entry.role === role);
  if (history.length) {
    const latest = [...history].reverse().find(entry => !entry.deletedAt);
    return latest?.text ? { role, text: latest.text } : null;
  }
  if (item.hiddenCommentRoles?.includes(role)) return null;
  const text = String(item.comments?.[role] || '')
    .split('\n')
    .filter(Boolean)
    .at(-1);
  return text ? { role, text } : null;
}

// Teams of a university event: one Faculty Advisor with one usher or more. The server takes one pair for each usher.
export const MAX_USHERS = 20;
export const teamAssignments = teams =>
  teams.flatMap(({ supervisor, ushers }) =>
    ushers.map(usher => ({ supervisorEmail: supervisor.trim(), attendanceTakerEmail: usher.trim() }))
  );
