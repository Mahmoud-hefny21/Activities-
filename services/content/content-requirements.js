// What a club's request must have before it goes to review. A draft may still miss any of it.
// A date that has passed is fine: clubs also enter their old events.
// The forms check the same list (client/components/content/content-studio.jsx). Titles and images are checked where they are read.
const REQUIRED = require('./required-fields.json');

const DATES = { date: 'date', boothSetupDate: 'setup date', boothOpenDate: 'opening date', boothCloseDate: 'closing date' };
const isDay = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const blank = value => !String(value ?? '').trim();

// Dates and times that cannot be right together. Empty ones are left alone.
function scheduleProblem(type, item) {
  if (type === 'event' && item.time && item.endTime && item.endTime <= item.time) return 'End time must be after the start time.';
  if (type === 'booth' && item.boothOpenDate && item.boothCloseDate && item.boothCloseDate < item.boothOpenDate) return 'Closing date must be on or after the opening date.';
  if (type === 'booth' && item.boothSetupDate && item.boothOpenDate && item.boothOpenDate < item.boothSetupDate) return 'Opening date must be on or after the setup date.';
  return '';
}

// Why this request cannot be sent for review, or ''.
function reviewProblem(type, item) {
  if (!REQUIRED[type]) return '';
  const missing = REQUIRED[type].find(([key]) => blank(item[key]));
  if (missing) return `${missing[1]} is required.`;
  for (const [key, label] of Object.entries(DATES)) if (!blank(item[key]) && !isDay(item[key])) return `Choose a valid ${label}.`;
  if (['time', 'endTime'].some(key => !blank(item[key]) && !isTime(item[key]))) return 'Choose a valid time.';
  if (type === 'sponsor' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.sponsorEmail)) return 'Please enter a valid email address.';
  if (type === 'sponsor' && !/^\d{7,15}$/.test(item.sponsorPhone.replace(/\D/g, ''))) return 'Please enter a valid phone number.';
  return scheduleProblem(type, item);
}

// Corrections a reviewer asked for: what is sent back may not be emptied or contradict the rest. A request sent before
// a field became required stays correctable without it.
function correctionProblem(record, patch) {
  const emptied = (REQUIRED[record.type] || []).find(([key]) => Object.hasOwn(patch, key) && blank(patch[key]));
  return emptied ? `${emptied[1]} is required.` : scheduleProblem(record.type, { ...record, ...patch });
}

module.exports = { reviewProblem, correctionProblem };
