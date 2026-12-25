// Small helpers several components use.
export const el = id => document.getElementById(id);
export const text = value => String(value ?? '');
// "changes_requested" -> "changes requested" (shared.js has the full wording).
export const plainWords = value => (window.MiuUI?.plainWords || (words => String(words || '').replaceAll('_', ' ')))(value);
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
// A club's categories are saved in one text: "Software , AI," -> ['Software', 'AI'].
export const splitCategories = value => String(value || '').split(',').map(part => part.trim()).filter(Boolean);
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
  const role = item.editRequestedBy || (item.type === 'entry_permit' ? 'security' : 'english');
  const history = Array.isArray(item.commentHistory) ? item.commentHistory.filter(entry => entry.role === role) : [];
  if (history.length) {
    const latest = [...history].reverse().find(entry => !entry.deletedAt);
    return latest?.text ? { role, text: latest.text } : null;
  }
  if (item.hiddenCommentRoles?.includes(role)) return null;
  const text = String(item.comments?.[role] || '').split('\n').filter(Boolean).at(-1);
  return text ? { role, text } : null;
}
