const { createHash } = require('node:crypto');

const collections = new Set(['posts', 'events']);
const legacyFields = ['createdAt', 'publishedAt', 'title', 'text', 'description', 'date', 'time', 'location'];
const keyPattern = /^([1-9]\d{0,15})\.(posts|events)\.(r[1-9]\d{0,15}|h[0-9a-f]{32})$/;

function feedEntryKey(clubId, collection, item) {
  if (!Number.isSafeInteger(Number(clubId)) || Number(clubId) < 1 || !collections.has(collection) || !item) return '';
  const requestId = Number(item.requestId);
  if (Number.isSafeInteger(requestId) && requestId > 0) return `${clubId}.${collection}.r${requestId}`;
  // Legacy items have no request ID. Use published fields that survive media rewrites and reordering.
  const values = legacyFields.map(field => (item[field] instanceof Date ? item[field].toISOString() : String(item[field] ?? '')));
  const digest = createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 32);
  return `${clubId}.${collection}.h${digest}`;
}

function parseFeedEntryKey(value) {
  const match = keyPattern.exec(String(value || ''));
  if (!match || !Number.isSafeInteger(Number(match[1]))) return null;
  return { clubId: Number(match[1]), collection: match[2] };
}

module.exports = { feedEntryKey, parseFeedEntryKey };
