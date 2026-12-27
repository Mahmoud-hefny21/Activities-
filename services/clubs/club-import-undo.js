const crypto = require('crypto');

function keyFor(secret) {
  return crypto
    .createHash('sha256')
    .update(`clubs-import-undo:${String(secret || '')}`)
    .digest();
}

function seal(payload, secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFor(secret), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

function open(value, secret) {
  const [iv, tag, ciphertext] = String(value || '')
    .split('.')
    .map(part => Buffer.from(part, 'base64url'));
  if (!iv || iv.length !== 12 || !tag || tag.length !== 16 || !ciphertext?.length) throw new Error('Invalid undo record.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFor(secret), iv);
  decipher.setAuthTag(tag);
  let text;
  // A copied database holds records another server sealed with its own secret.
  try {
    text = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw Object.assign(new Error('This undo record was saved by another server.'), { code: 'UNDO_UNREADABLE' });
  }
  return JSON.parse(text);
}

function fingerprint(value) {
  const canonical = item => {
    if (item instanceof Date) return { $date: item.toISOString() };
    if (item && typeof item === 'object' && item._bsontype === 'ObjectId') return { $oid: item.toString() };
    if (Buffer.isBuffer(item)) return { $buffer: item.toString('base64') };
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map(key => [key, canonical(item[key])])
      );
    return item;
  };
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(canonical(value)))
    .digest('hex');
}

function importSource(value) {
  const clean = text => (typeof text === 'string' ? text.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '');
  const fileName = clean(clean(value?.fileName).split(/[/\\]/).pop()).slice(0, 180);
  const sheetNames = Array.isArray(value?.sheetNames)
    ? [
        ...new Set(
          value.sheetNames
            .slice(0, 30)
            .map(name => clean(name).slice(0, 31))
            .filter(Boolean)
        )
      ]
    : [];
  return fileName || sheetNames.length ? { fileName, sheetNames } : null;
}

module.exports = { seal, open, fingerprint, importSource };
