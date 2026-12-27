// Puts a message into an uploaded HTML template. The server sends with it and the administrator's preview shows with it.
// {{message}} is required (admin-emails.js); {{subject}}, {{greeting}} and {{signature}} are optional.
const escape = value =>
  String(value ?? '')
    .replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
    .replace(/\r?\n/g, '<br>');

export function fillTemplate(html, { subject = '', greeting = '', message = '', signature = '' }) {
  const values = {
    subject,
    greeting,
    signature,
    message: /\{\{\s*greeting\s*\}\}/i.test(html) || !greeting ? message : `${greeting}\n\n${message}`
  };
  // One pass, so a message that contains {{subject}} is not filled in again.
  return html.replace(/\{\{\s*(subject|greeting|message|signature)\s*\}\}/gi, (_, name) => escape(values[name.toLowerCase()]));
}
