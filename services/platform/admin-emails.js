// The administrator's own email designs, next to MIU's (email-design.js): a picture for the top of the email, or a
// whole HTML file with {{message}} in it. Each one is a SiteSetting record 'email-template:<id>'.
const crypto = require('crypto');
const { emailContent } = require('./email-design');
const { signature: SIGNATURE } = require('./email-words.json');
const { fail } = require('../workflow/workflow-policy');
const SUBTITLE = 'Email template',
  MAX = 20,
  MAX_HTML = 100 * 1024,
  MAX_IMAGE = 1024 * 1024;
const key = id => `email-template:${id}`;

function imageOf(content) {
  const [, type, data] = /^data:image\/(png|jpeg);base64,([a-z0-9+/]+=*)$/i.exec(content) || [];
  const bytes = data && Buffer.from(data, 'base64');
  const real =
    bytes && (type === 'png' ? bytes.subarray(0, 4).toString('hex') === '89504e47' : bytes.subarray(0, 3).toString('hex') === 'ffd8ff');
  return real ? { type, bytes } : null;
}
function check({ name, kind, content } = {}) {
  const title = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!title || typeof content !== 'string') fail(422, 'Choose a template file.');
  if (kind === 'image') {
    const image = imageOf(content);
    if (!image) fail(422, 'Choose a PNG or JPG picture.');
    if (image.bytes.length > MAX_IMAGE) fail(422, 'The picture is too large. Use one up to 1 MB.');
  } else if (kind === 'html') {
    if (Buffer.byteLength(content) > MAX_HTML) fail(422, 'The HTML file is too large. Use one up to 100 KB, with pictures as links.');
    if (!/\{\{\s*message\s*\}\}/i.test(content)) fail(422, 'Write {{message}} in the HTML file where your text goes.');
    if (/<\s*(script|iframe|object|embed|form|base|meta[^>]+refresh)\b|javascript:|\son[a-z]+\s*=/i.test(content))
      fail(422, 'An email cannot contain scripts, forms or frames. Remove them from the HTML file.');
  } else fail(422, 'Choose a picture or an HTML file.');
  return { title, kind, content };
}

function createEmailTemplates({ SiteSetting }) {
  const shown = row => ({ id: row.key.slice(key('').length), name: row.title, kind: row.email?.kind });
  const list = async () =>
    (await SiteSetting.find({ subtitle: SUBTITLE }).lean())
      .filter(row => row.key.startsWith(key('')))
      .sort((a, b) => a.title.localeCompare(b.title))
      .map(shown);
  const get = async id => {
    const row = await SiteSetting.findOne({ key: key(id) }).lean();
    return row?.email ? { ...shown(row), content: row.email.content } : null;
  };
  return {
    list,
    get,
    async save(values) {
      const { title, kind, content } = check(values);
      if ((await list()).length >= MAX) fail(422, `Delete a template first: ${MAX} is the most.`);
      const id = crypto.randomUUID();
      await SiteSetting.create({ key: key(id), title, subtitle: SUBTITLE, email: { kind, content } });
      return { id, name: title, kind };
    },
    remove: async id => (await SiteSetting.deleteOne({ key: key(id) })).deletedCount > 0
  };
}

// The text, html and pictures of an email in a template from get(); without one, in MIU's own design.
async function emailInTemplate(template, content) {
  if (template?.kind === 'image') {
    const { type, bytes } = imageOf(template.content);
    return {
      ...emailContent({ ...content, banner: 'cid:template' }),
      attachments: [{ filename: `header.${type === 'png' ? 'png' : 'jpg'}`, content: bytes, cid: 'template', contentDisposition: 'inline' }]
    };
  }
  const own = emailContent(content);
  if (template?.kind !== 'html') return own;
  const { fillTemplate } = await import('./email-fill.mjs');
  return {
    text: own.text,
    html: fillTemplate(template.content, {
      subject: content.title,
      greeting: content.greeting ?? require('./email-words.json').greeting,
      signature: SIGNATURE.join('\n'),
      message: content.message + (content.button ? `\n\n${content.button.label}: ${content.button.url}` : '')
    })
  };
}

module.exports = { createEmailTemplates, emailInTemplate };
