const { facultyName, normalizeMiuId, miuIdFromEmail } = require('../../public/assets/js/student-fields');
const { personNameCase } = require('../clubs/excel-autofix');

function clean(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeProfileFields(source = {}, fallbackEmail = '') {
  const email = clean(source.email || fallbackEmail, 254).toLowerCase();
  const rawName = clean(source.name, 160);
  const name = rawName ? personNameCase(rawName) : '';
  const rawId = normalizeMiuId(clean(source.universityId, 40));
  const universityId = miuIdFromEmail(email) || rawId || '';
  const rawMajor = clean(source.major, 120);
  const major = rawMajor ? (facultyName(rawMajor) || rawMajor) : '';
  const phone = clean(source.phone, 40);
  return { email, name, universityId, major, phone };
}

function isPlaceholderName(name, email) {
  const trimmed = clean(name, 160);
  if (!trimmed) return true;
  const localPart = String(email || '').split('@')[0].toLowerCase();
  return Boolean(localPart && trimmed.toLowerCase() === localPart);
}

async function saveProfileFields(StudentAccount, account, email, updates) {
  const filter = account._id ? { _id: account._id } : { email };
  for (const key of Object.keys(updates)) filter[key] = account[key] ?? null;
  const result = await StudentAccount.updateOne(filter, { $set: updates });
  return result.matchedCount !== undefined ? result.matchedCount > 0 : result.modifiedCount > 0;
}

// Syncs a club member's personal details onto an EXISTING StudentAccount.
// Never inserts a passwordless StudentAccount row (so Google sign-in linking stays intact).
async function syncStudentProfileFromMember(StudentAccount, member, { overwrite = false } = {}) {
  if (!StudentAccount || !member) return { synced: false, updates: null };
  const fields = normalizeProfileFields(member);
  if (!fields.email) return { synced: false, updates: null };
  try {
    const existing = await StudentAccount.findOne({ email: fields.email })
      .select('_id email name universityId major phone')
      .lean();
    if (!existing) return { synced: false, updates: null };
    const updates = {};
    if (fields.name && (overwrite || isPlaceholderName(existing.name, fields.email)) && existing.name !== fields.name) {
      updates.name = fields.name;
    }
    for (const key of ['universityId', 'major', 'phone']) {
      if (!fields[key]) continue;
      const current = clean(existing[key], 160);
      if ((overwrite || !current) && current !== fields[key]) {
        updates[key] = fields[key];
      }
    }
    if (!Object.keys(updates).length) return { synced: false, updates: null };
    const synced = await saveProfileFields(StudentAccount, existing, fields.email, updates);
    return synced ? { synced, updates } : { synced, updates: null };
  } catch (error) {
    console.error('Student profile sync from member failed:', error?.name || error);
    return { synced: false, updates: null };
  }
}

// When a student signs in with Google or loads their profile, fill any missing personal details
// from their club memberRoster record(s) and persist them onto StudentAccount.
async function hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application) {
  if (!account || !account.email || !Club || !StudentAccount) return account;
  const email = clean(account.email, 254).toLowerCase();
  const missingAny = isPlaceholderName(account.name, email)
    || !clean(account.universityId, 40)
    || !clean(account.major, 120)
    || !clean(account.phone, 40);
  if (!missingAny) return account;
  try {
    const clubs = await Club.find({ archivedAt: null, 'memberRoster.email': email })
      .select('memberRoster')
      .lean();
    const matches = [];
    for (const club of (Array.isArray(clubs) ? clubs : [])) {
      for (const entry of (Array.isArray(club.memberRoster) ? club.memberRoster : [])) {
        if (clean(entry?.email, 254).toLowerCase() === email) matches.push(entry);
      }
    }
    // Prefer newest / most recently updated roster record first.
    matches.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    if (account._id && Application) {
      const submitted = await Application.findOne({ studentAccountId: account._id, email, status: { $ne: 'removed' } })
        .sort({ updatedAt: -1, id: -1 }).select('studentName universityId major phone').lean();
      if (submitted) matches.unshift({ ...submitted, name: submitted.studentName, email });
    }
    const merged = {
      name: clean(account.name, 160),
      universityId: clean(account.universityId, 40),
      major: clean(account.major, 120),
      phone: clean(account.phone, 40)
    };
    const updates = {};
    for (const entry of matches) {
      const normalized = normalizeProfileFields(entry, email);
      if (isPlaceholderName(merged.name, email) && normalized.name) {
        merged.name = normalized.name;
        updates.name = normalized.name;
      }
      for (const key of ['universityId', 'major', 'phone']) {
        if (!merged[key] && normalized[key]) {
          merged[key] = normalized[key];
          updates[key] = normalized[key];
        }
      }
    }
    if (!merged.universityId) {
      const derivedId = miuIdFromEmail(email);
      if (derivedId) {
        merged.universityId = derivedId;
        updates.universityId = derivedId;
      }
    }
    if (!Object.keys(updates).length) return account;
    return await saveProfileFields(StudentAccount, account, email, updates) ? { ...account, ...updates } : account;
  } catch (error) {
    console.error('Student profile hydration from club roster failed:', error?.name || error);
    return account;
  }
}

async function saveApplicationProfile(StudentAccount, account, profile, session) {
  if (!Object.keys(profile).length) return;
  const saved = await StudentAccount.findOneAndUpdate(
    { email: account.email, sessionVersion: account.sessionVersion },
    { $set: profile }, { new: true, runValidators: true, session }
  ).lean();
  if (!saved || !Object.keys(profile).every(key => saved[key] === profile[key])) {
    throw Object.assign(new Error('Your profile could not be verified as saved. Your application was not saved.'), { status: 503 });
  }
}

module.exports = {
  normalizeProfileFields,
  syncStudentProfileFromMember,
  hydrateStudentProfileFromRosters,
  saveApplicationProfile
};
