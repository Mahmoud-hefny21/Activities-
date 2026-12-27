const crypto = require('crypto');

async function hashAccountPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = await new Promise((resolve, reject) =>
    crypto.scrypt(password, salt, 64, (error, hash) => (error ? reject(error) : resolve(hash.toString('hex'))))
  );
  return { salt, passwordHash, passwordChangedAt: new Date() };
}
function matchesAccountPassword(password, account) {
  if (typeof password !== 'string' || !account?.salt || !/^[a-f\d]{128}$/i.test(account.passwordHash || '')) return false;
  return crypto.timingSafeEqual(Buffer.from(account.passwordHash, 'hex'), crypto.scryptSync(password, account.salt, 64));
}
module.exports = { hashAccountPassword, matchesAccountPassword };
