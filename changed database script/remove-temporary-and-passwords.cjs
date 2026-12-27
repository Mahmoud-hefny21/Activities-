// What the owner asked for on 2026-12-25. Part of fix-club-data.cjs. The passwords and the expired rows are automatic: every
// deployment and the first `npm start` of a version do them too. Wrong details are only printed there, for the university to decide.
const crypto = require('node:crypto');
const { ttlTargets } = require('../scripts/sqlserver-operations.cjs');

const norm = value =>
  String(value || '')
    .trim()
    .toLowerCase();

// Two neighbours in one club's list who have each other's phone number, when every other club of both of them agrees (three lists or
// more: with two clubs nobody can tell which one is wrong); and one club with another major than the account and at least three other clubs. Anything less certain stays as it is.
function wrongDetails(clubs, students) {
  const lists = new Map(),
    accounts = new Map(students.map(student => [norm(student.email), student]));
  for (const club of clubs)
    for (const member of club.memberRoster || []) {
      if (norm(member.email)) lists.set(norm(member.email), [...(lists.get(norm(member.email)) || []), { club: club.id, member }]);
    }
  const elsewhere = (member, club, key) =>
    (lists.get(norm(member.email)) || []).filter(item => item.club !== club).map(item => item.member[key]);
  const agree = (values, value) => values.length > 0 && values.every(item => item === value);
  const changes = [];
  for (const { id, memberRoster = [] } of clubs)
    memberRoster.forEach((member, index) => {
      const next = memberRoster[index + 1];
      if (
        next &&
        member.phone &&
        next.phone &&
        member.phone !== next.phone &&
        norm(member.email) !== norm(next.email) &&
        elsewhere(member, id, 'phone').length + elsewhere(next, id, 'phone').length >= 3 &&
        agree(elsewhere(member, id, 'phone'), next.phone) &&
        agree(elsewhere(next, id, 'phone'), member.phone)
      ) {
        changes.push(
          { club: id, email: norm(member.email), key: 'phone', from: member.phone, to: next.phone },
          { club: id, email: norm(next.email), key: 'phone', from: next.phone, to: member.phone }
        );
      }
      const major = accounts.get(norm(member.email))?.major,
        others = elsewhere(member, id, 'major');
      if (major && member.major && member.major !== major && others.length >= 3 && agree(others, major))
        changes.push({ club: id, email: norm(member.email), key: 'major', from: member.major, to: major });
    });
  return changes;
}

async function fixWrongDetails({ Club, StudentAccount, session }) {
  const clubs = await Club.find({}).select('id memberRoster').session(session).lean();
  const students = await StudentAccount.find({}).select('email major').session(session).lean();
  const changes = wrongDetails(clubs, students),
    fixed = [];
  for (const id of new Set(changes.map(change => change.club))) {
    const club = await Club.findOne({ id }).select('memberRoster').session(session);
    for (const { email, key, from, to } of changes.filter(change => change.club === id)) {
      for (const member of club.memberRoster) if (norm(member.email) === email && member[key] === from) member[key] = to;
      if (key === 'phone')
        await StudentAccount.updateOne({ email, phone: from }, { $set: { phone: to } }, { session, runValidators: true });
      fixed.push(`${email}: the ${key} in club ${id} is the one of their other clubs now`);
    }
    await club.save({ session });
  }
  return { fixed, ask: [] };
}

// Everyone signs in with Google; only the administrator in .env has a password. The accounts and their roles stay: a password
// someone chose becomes a random one nobody knows, as every new account gets.
async function removePasswords({
  ClubAccount,
  AdminAuthState,
  session,
  admin = process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD ? process.env.ADMIN_EMAIL : ''
}) {
  const fixed = [],
    chosen = await ClubAccount.find({ passwordChangedAt: { $ne: null } })
      .select('_id')
      .session(session)
      .lean();
  for (const { _id } of chosen) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = crypto.scryptSync(crypto.randomBytes(48).toString('base64url'), salt, 64).toString('hex');
    await ClubAccount.updateOne(
      { _id },
      { $set: { salt, passwordHash, passwordChangedAt: null }, $inc: { sessionVersion: 1 } },
      { session }
    );
  }
  if (chosen.length) fixed.push(`${chosen.length} staff passwords are removed: those accounts sign in with Google`);
  if (!admin) return { fixed, ask: [] }; // the saved administrator is the only one
  const old = (await AdminAuthState.find({}).select('email').session(session).lean()).filter(item => norm(item.email) !== norm(admin));
  for (const { _id } of old) await AdminAuthState.deleteOne({ _id }, { session });
  if (old.length) fixed.push(`${old.length} old administrator sign-ins are deleted (not the one in .env)`);
  return { fixed, ask: [] };
}

// Rows the site writes for a while and no longer uses after their expiresAt: visits, sign-in attempts, a phone's link to an account.
async function removeExpired({ request, session, targets = ttlTargets() }) {
  const fixed = [];
  for (const { name, table } of targets) {
    const count = (await request(session).query(`DELETE FROM ${table} WHERE [expiresAt] <= SYSUTCDATETIME(); SELECT @@ROWCOUNT AS n;`))
      .recordset[0].n;
    if (count) fixed.push(`${count} expired rows of ${name} are deleted`);
  }
  return { fixed, ask: [] };
}

module.exports = { wrongDetails, fixWrongDetails, removePasswords, removeExpired };
