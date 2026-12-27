// How the details of a request read on every approval page: dates in words, and one line for what the club left empty.
export const isEmpty = value => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);

// "2026-12-30" -> "Wed, 30 Dec 2026". Anything else stays as it was written.
export function readableDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function NotFilledIn({ labels }) {
  if (!labels.length) return null;
  return <p className="request-not-filled">{`Not filled in: ${labels.join(', ')}`}</p>;
}
