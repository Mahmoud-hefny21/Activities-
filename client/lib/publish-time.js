// Scheduled publishing helpers shared by the Content Studio and the MIU Events dashboard.
// A Date as the value of a datetime-local input (the viewer's own time zone).
export const localInputValue = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
// A publication time as the reader sees it, e.g. "25 Dec 2026, 10:00".
export const publishTime = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
