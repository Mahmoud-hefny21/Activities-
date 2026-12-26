// The one design of every email the site sends. Tables and inline styles, because Outlook and Gmail ignore the rest.
const LOGO = 'https://res.cloudinary.com/dksecydgj/image/upload/f_png,w_320/v1796119897/miu-activities/static/brand/miu-logo.webp';
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

const { greeting: GREETING, signature: SIGNATURE } = require('./email-words.json'); // the administrator's message form shows them too

// heading: the title above the text; without it the title is only the email's subject. greeting: '' when the writer of the message greets in their own words; a line of its own, so an Arabic message still
// starts from the right. message: plain text, its line breaks are kept. button: { label, url }, or nothing. note: small text under the button.
// banner: the address of a picture across the top, in place of the logo.
function emailContent({ title, heading = true, greeting = GREETING, message, button, note = '', banner = '' }) {
  const font = 'font-family:Arial,Helvetica,sans-serif;';
  const link = button && escapeHtml(button.url);
  return {
    text: [heading && title, greeting, message, button && `${button.label}: ${button.url}`, note, SIGNATURE.join('\n')].filter(Boolean).join('\n\n'),
    html: `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5f8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f5f8"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;border-top:4px solid #b3222f;">
${banner ? `<tr><td><img src="${escapeHtml(banner)}" width="560" alt="" style="display:block;border:0;width:100%;height:auto;"></td></tr>` : `<tr><td style="padding:28px 28px 0;"><img src="${LOGO}" width="140" alt="MIU" style="display:block;border:0;width:140px;height:auto;${font}font-size:22px;font-weight:bold;color:#b3222f;"></td></tr>`}
${heading ? `<tr><td dir="auto" style="padding:24px 28px 0;${font}font-size:22px;line-height:1.3;font-weight:bold;color:#1b2340;word-break:break-word;">${escapeHtml(title)}</td></tr>
` : ''}${greeting ? `<tr><td dir="auto" style="padding:12px 28px 0;${font}font-size:16px;line-height:1.6;color:#4a5170;word-break:break-word;">${escapeHtml(greeting)}</td></tr>
` : ''}<tr><td dir="auto" style="padding:12px 28px 28px;${font}font-size:16px;line-height:1.6;color:#4a5170;word-break:break-word;">${escapeHtml(message).replace(/\r?\n/g, '<br>')}</td></tr>
${button ? `<tr><td style="padding:0 28px 28px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#b3222f" style="border-radius:8px;"><a href="${link}" style="display:inline-block;padding:14px 24px;${font}font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;">${escapeHtml(button.label)}</a></td></tr></table></td></tr>
` : ''}${note ? `<tr><td style="padding:0 28px 28px;${font}font-size:14px;line-height:1.5;color:#4a5170;">${escapeHtml(note)}</td></tr>
` : ''}<tr><td style="padding:0 28px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #dfe2ea;padding-top:20px;${font}font-size:15px;line-height:1.6;color:#4a5170;">${SIGNATURE[0]}<br><strong style="color:#1b2340;">${SIGNATURE[1]}</strong><br>${SIGNATURE[2]}</td></tr></table></td></tr>
</table>
</td></tr></table>
</body></html>`
  };
}

module.exports = { emailContent };
