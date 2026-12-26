// Scheduled publishing helpers shared by the Content Studio and the MIU Events dashboard.
export { dateTime as publishTime } from './helpers.js';
// A Date as the value of a datetime-local input (the viewer's own time zone).
export const localInputValue = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

