// A small in-memory limit: true while `key` has fewer than `max` attempts in the last `windowMs`, and counts this one.
// Keys with no recent attempt are dropped when the list grows, so it never fills the memory.
function allowAttempt(attempts, key, max, windowMs) {
  const now = Date.now();
  if (attempts.size > 2000) for (const [other, times] of attempts) if (now - times.at(-1) >= windowMs) attempts.delete(other);
  const recent = (attempts.get(key) || []).filter(time => now - time < windowMs);
  if (recent.length >= max) return false;
  attempts.set(key, [...recent, now]);
  return true;
}

module.exports = { allowAttempt };
