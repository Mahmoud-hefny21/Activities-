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
  const major = rawMajor ? facultyName(rawMajor) || rawMajor : '';
  const phone = clean(source.phone, 40);
  return { email, name, universityId, major, phone };
}

function isPlaceholderName(name, email) {
  const trimmed = clean(name, 160);
  if (!trimmed) return true;
  const localPart = String(email || '')
    .split('@')[0]
    .toLowerCase();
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
    const existing = await StudentAccount.findOne({ email: fields.email }).select('_id email name universityId major phone').lean();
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
  const missingAny =
    isPlaceholderName(account.name, email) || !clean(account.universityId, 40) || !clean(account.major, 120) || !clean(account.phone, 40);
  if (!missingAny) return account;
  try {
    const clubs = await Club.find({ archivedAt: null, 'memberRoster.email': email }).select('memberRoster').lean();
    const matches = [];
    for (const club of Array.isArray(clubs) ? clubs : []) {
      for (const entry of Array.isArray(club.memberRoster) ? club.memberRoster : []) {
        if (clean(entry?.email, 254).toLowerCase() === email) matches.push(entry);
      }
    }
    // Prefer newest / most recently updated roster record first.
    matches.sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    if (account._id && Application) {
      const submitted = await Application.findOne({ studentAccountId: account._id, email, status: { $ne: 'removed' } })
        .sort({ updatedAt: -1, id: -1 })
        .select('studentName universityId major phone')
        .lean();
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
    return (await saveProfileFields(StudentAccount, account, email, updates)) ? { ...account, ...updates } : account;
  } catch (error) {
    console.error('Student profile hydration from club roster failed:', error?.name || error);
    return account;
  }
}

// The other way round: what a student saves in their profile goes to the members list of every club they are in, and to
// their accepted applications (the members list shows those first). A value the student did not touch only fills a blank.
// So signing in (nothing edited) never replaces what a club or the university wrote.
// The profile is saved already, so a failure here is only logged.
async function syncRostersFromStudent({ Club, Application, persistence, clubs = [], applications = [] }, before, after) {
  const next = normalizeProfileFields(after),
    old = normalizeProfileFields({ ...before, email: next.email });
  const keys = ['name', 'major', 'phone'].filter(key => next[key] && !(key === 'name' && isPlaceholderName(next.name, next.email)));
  const changed = keys.filter(key => next[key] !== old[key]);
  if (!next.email || !keys.length) return;
  // What one record of this person needs. nameKey: "studentName" on an application.
  const changesFor = (record, nameKey = 'name') =>
    Object.fromEntries(
      keys
        .map(key => [key === 'name' ? nameKey : key, next[key], key])
        .filter(([field, value, key]) => {
          const current = clean(record[field], 160);
          if (current === value) return false;
          return !current || (key === 'name' && isPlaceholderName(current, next.email)) || changed.includes(key);
        })
        .map(([field, value]) => [field, value])
    );
  const same = entry => clean(entry?.email, 254).toLowerCase() === next.email;
  try {
    for (const { id, memberRoster } of await Club.find({ 'memberRoster.email': next.email }).select('id memberRoster').lean()) {
      if (memberRoster && !memberRoster.some(member => same(member) && Object.keys(changesFor(member)).length)) continue;
      const session = await persistence.startSession();
      try {
        let roster;
        await session.withTransaction(async () => {
          roster = null;
          const club = await Club.findOne({ id }).select('memberRoster').session(session);
          let touched = false;
          for (const member of (club?.memberRoster || []).filter(same)) {
            const change = changesFor(member);
            if (Object.keys(change).length) {
              Object.assign(member, change);
              touched = true;
            }
          }
          if (touched) {
            await club.save({ session });
            roster = club.memberRoster;
          }
        });
        const cached = roster && clubs.find(club => club.id === id);
        if (cached) cached.memberRoster = roster;
      } finally {
        await session.endSession();
      }
    }
    for (const application of await Application.find({ email: next.email, status: 'accepted' })
      .select('id studentName major phone')
      .lean()) {
      const change = changesFor(application, 'studentName');
      if (!Object.keys(change).length) continue;
      await Application.updateOne({ id: application.id, email: next.email, status: 'accepted' }, { $set: change }, { runValidators: true });
      const cached = applications.find(item => item.id === application.id);
      if (cached) Object.assign(cached, change);
    }
  } catch (error) {
    console.error('Club members lists were not updated from a student profile:', error?.name || error);
  }
}

// A club sometimes spells a member's email wrong, and the import makes a second account for it. The MIU ID is part of the email, so once
// Google proves the right email, lists that have the same ID under another email nobody ever signed in with get the right one.
async function correctMisspelledEmail({ Club, StudentAccount, ClubAccount, persistence, clubs = [] }, provenEmail) {
  const email = clean(provenEmail, 254).toLowerCase(),
    id = miuIdFromEmail(email);
  if (!id) return;
  try {
    const twins = await StudentAccount.find({ universityId: id, email: { $ne: email } })
      .select('email googleSub lastLoginAt')
      .lean();
    for (const twin of twins) {
      if (twin.googleSub || twin.lastLoginAt || miuIdFromEmail(twin.email) !== id || (await ClubAccount.exists({ email: twin.email })))
        continue;
      const wrong = entry => clean(entry.email, 254).toLowerCase() === twin.email && normalizeMiuId(clean(entry.universityId, 40)) === id;
      for (const { id: clubId } of await Club.find({ 'memberRoster.email': twin.email }).select('id').lean()) {
        const session = await persistence.startSession();
        try {
          let roster;
          await session.withTransaction(async () => {
            roster = null;
            const club = await Club.findOne({ id: clubId }).select('memberRoster').session(session);
            const members = club?.memberRoster || [],
              member = members.find(wrong);
            if (!member || members.some(entry => clean(entry.email, 254).toLowerCase() === email)) return;
            member.email = email;
            await club.save({ session });
            roster = club.memberRoster;
          });
          const cached = roster && clubs.find(club => club.id === clubId);
          if (cached) cached.memberRoster = roster;
        } finally {
          await session.endSession();
        }
      }
    }
  } catch (error) {
    console.error('A misspelled email in a club list was not corrected:', error?.name || error);
  }
}

async function saveApplicationProfile(StudentAccount, account, profile, session) {
  if (!Object.keys(profile).length) return;
  const saved = await StudentAccount.findOneAndUpdate(
    { email: account.email, sessionVersion: account.sessionVersion },
    { $set: profile },
    { new: true, runValidators: true, session }
  ).lean();
  if (!saved || !Object.keys(profile).every(key => saved[key] === profile[key])) {
    throw Object.assign(new Error('Your profile could not be verified as saved. Your application was not saved.'), { status: 503 });
  }
}

module.exports = {
  normalizeProfileFields,
  isPlaceholderName,
  syncStudentProfileFromMember,
  hydrateStudentProfileFromRosters,
  syncRostersFromStudent,
  correctMisspelledEmail,
  saveApplicationProfile
};
