// Small helpers several services use.
const norm = value => String(value || '').trim().toLowerCase();
// One line of text from a sheet or a form: no double spaces, at most max characters.
const clean = (value, max) => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, max);
// An error the request answers with: throw fail(404, 'Not found.').
const fail = (status, message) => Object.assign(new Error(message), { status });
// Today (or another moment) in Cairo: "2026-12-27".
const cairoDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);

module.exports = { norm, clean, fail, cairoDay };
