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
