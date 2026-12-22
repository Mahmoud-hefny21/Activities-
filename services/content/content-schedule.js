// Optional publication time for public content: '' or null = publish on approval. A time that has passed by approval
// publishes at once, so only the format and the one-year limit are checked here.
const SCHEDULABLE_CONTENT = ['event', 'feed', 'sponsor', 'booth'];
function contentPublishAt(type, value) {
  if (value === undefined) return {};
  if (value === null || value === '' || !SCHEDULABLE_CONTENT.includes(type)) return { value: null };
  const at = typeof value === 'string' && value.length <= 40 ? new Date(value) : null;
  if (!at || Number.isNaN(at.getTime())) return { error: 'Choose a valid publication date and time.' };
  if (at.getTime() > Date.now() + 366 * 24 * 60 * 60 * 1000) return { error: 'Choose a publication time within the next year.' };
  return { value: at };
}

module.exports = { SCHEDULABLE_CONTENT, contentPublishAt };
