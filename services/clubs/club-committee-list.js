// The committees of a club and which of them accept applications.
const { cleanText } = require('../platform/helpers');
const { Club, ClubAccount } = require('../../database/app-models');
const committeeHeads = require('./committee-heads');
const { isItCommitteeHead } = require('./club-access');
const { withoutHeadTitle, isMediaHead } = require('./committee-match');
const { requireLiveDatabase } = require('../platform/live-database');
const { site, writePrivateClubAccountsFile } = require('../platform/site-state');

// Heads and committee statuses may have been changed on another server instance: read them again before offering committees.
async function refreshClubCommittees(clubId) {
  if (!site.dbReady || !Number.isSafeInteger(clubId)) return;
  const [heads, club] = await Promise.all([
    committeeHeads.listHeads(ClubAccount, clubId),
    Club.findOne({ id: clubId }).select('committeeAvailability').lean()
  ]);
  const { staffRoleAssignments } = require('../staff/staff-google-auth');
  const cached = site.clubAccounts.filter(account =>
    staffRoleAssignments(account).some(item => item.role === 'head' && item.clubId === clubId)
  );
  const key = (email, committee) => `${email}|${committee}`;
  const stored = new Set(heads.map(head => key(head.email, head.committee)));
  const known = new Set(committeeHeads.headsOf(cached, clubId).map(head => key(head.email, head.committee)));
  const changed = [...stored].filter(item => !known.has(item)).concat([...known].filter(item => !stored.has(item)));
  if (changed.length) await refreshCachedClubAccounts(changed.map(item => item.slice(0, item.indexOf('|'))));
  const cachedClub = site.clubs.find(item => item.id === clubId);
  if (cachedClub && club) cachedClub.committeeAvailability = club.committeeAvailability || [];
}

function getManagedCommittees(clubId) {
  const names = new Map();
  const add = value => {
    // Students join committees: "Head of HR" is the HR committee, and Vice President or Board is not a committee.
    const name = withoutHeadTitle(value);
    if (!name || require('./member-badges').isBoardBadge(name)) return;
    if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  };
  site.clubAccounts
    .flatMap(account => (account.roleAssignments?.length ? account.roleAssignments : [account]))
    .filter(account => account.clubId === clubId && account.role === 'head' && account.committee)
    .forEach(account => add(account.committee));
  // Committees the president or vice president added stay offered while they have no head.
  (site.clubs.find(item => item.id === clubId)?.committeeAvailability || [])
    .filter(item => item.created)
    .forEach(item => add(item.committee));
  return [...names.values()].sort((left, right) => left.localeCompare(right));
}

// A club's committees: those with a committee head plus the ones its members or availability settings already use,
// so the club's owners can place a member or filter applicants across every real committee in the database.
function clubCommitteeNames(clubId, roster = [], applications = [], clubRecord = site.clubs.find(item => item.id === clubId)) {
  // "General" is always offered (the import's default too), so a club with no committees yet can still add members.
  const names = new Map([['general', 'General']]);
  for (const value of [
    ...getManagedCommittees(clubId),
    ...(clubRecord?.committeeAvailability || []).map(item => item?.committee),
    ...(clubRecord?.applicationFields || []).map(item => item?.committee),
    ...roster.map(member => member?.committee),
    ...applications.map(application => application?.committee)
  ]) {
    const name = String(value || '').trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((left, right) => left.localeCompare(right));
}

// Badge names already used in the club ("Member", "Head of PR", "Co-Head of Media"…), offered when the
// club's owners give a member a badge, so every badge in the club reads the same way.
function clubBadgeNames(roster = [], applications = []) {
  const names = new Map([['member', 'Member']]);
  for (const value of [...roster.map(member => member?.position), ...applications.map(application => application?.memberPosition)]) {
    const name = String(value || '').trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()].sort((left, right) => (left === 'Member' ? -1 : right === 'Member' ? 1 : left.localeCompare(right)));
}

// What a committee's name already gives its head, whatever permissions they hold (shown where permissions are given).
const committeeAlready = committee => ({
  content: isMediaHead({ role: 'head', committee }),
  attendance: isItCommitteeHead({ role: 'head', committee })
});

const committeeStatusKey = committee => withoutHeadTitle(committee).toLowerCase();

function getCommitteeAvailability(clubId) {
  const club = site.clubs.find(item => item.id === clubId);
  if (!club) return null;
  const saved = new Map((club.committeeAvailability || []).map(item => [committeeStatusKey(item.committee), item.status]));
  return getManagedCommittees(clubId).map(committee => ({
    committee,
    status: ['open', 'full', 'closed'].includes(saved.get(committee.toLowerCase())) ? saved.get(committee.toLowerCase()) : 'open'
  }));
}

function getCommitteeApplicationStatus(club, committee) {
  const setting = (club?.committeeAvailability || []).find(item => committeeStatusKey(item.committee) === committeeStatusKey(committee));
  return ['open', 'full', 'closed'].includes(setting?.status) ? setting.status : 'open';
}

function normalizeCommitteeAvailability(clubId, entries) {
  if (!Array.isArray(entries)) return null;
  const allowedCommittees = getManagedCommittees(clubId);
  const allowed = new Map(allowedCommittees.map(committee => [committee.toLowerCase(), committee]));
  const requested = new Map();
  for (const entry of entries) {
    const key = cleanText(entry?.committee, 100).toLowerCase();
    if (!allowed.has(key) || requested.has(key) || !['open', 'full', 'closed'].includes(entry?.status)) return null;
    requested.set(key, entry.status);
  }
  const saved = site.clubs.find(item => item.id === clubId)?.committeeAvailability || [];
  const current = new Map(saved.map(item => [committeeStatusKey(item.committee), item.status]));
  const created = new Set(saved.filter(item => item.created).map(item => committeeStatusKey(item.committee)));
  return allowedCommittees.map(committee => ({
    committee,
    status: requested.get(committee.toLowerCase()) || current.get(committee.toLowerCase()) || 'open',
    ...(created.has(committee.toLowerCase()) ? { created: true } : {})
  }));
}

// Reads the committees again first; if the database is briefly unavailable the last known list is used.
async function withFreshCommittees(req, res, next) {
  await refreshClubCommittees(Number(req.params.id || req.clubAccount?.clubId)).catch(error =>
    console.error('Committee refresh failed:', error.name)
  );
  next();
}

async function updateCommitteeAvailability(clubId, entries, res) {
  const availability = normalizeCommitteeAvailability(clubId, entries);
  if (!availability) {
    res.status(400).json({ message: 'Choose a valid status for each committee.' });
    return false;
  }
  if (!requireLiveDatabase(res)) return false;
  try {
    const savedClub = await Club.findOneAndUpdate(
      { id: clubId },
      { $set: { committeeAvailability: availability } },
      { new: true, runValidators: true }
    ).lean();
    if (!savedClub) {
      res.status(404).json({ message: 'Club not found.' });
      return false;
    }
    const club = site.clubs.find(item => item.id === clubId);
    if (club) club.committeeAvailability = availability;
    res.json({ committees: availability });
    return true;
  } catch (error) {
    console.error('Committee availability update failed:', error.name);
    res.status(503).json({ message: 'Could not update committee availability right now.' });
    return false;
  }
}

async function refreshCachedClubAccounts(emails) {
  for (const changedEmail of new Set(emails.filter(Boolean))) {
    const account = await ClubAccount.findOne({ email: changedEmail })
      .lean()
      .catch(() => undefined);
    if (account === undefined) continue;
    const index = site.clubAccounts.findIndex(item => item.email === changedEmail);
    if (account) {
      if (index >= 0) site.clubAccounts[index] = account;
      else site.clubAccounts.push(account);
    } else if (index >= 0) site.clubAccounts.splice(index, 1);
  }
  try {
    writePrivateClubAccountsFile();
  } catch (error) {
    console.error('Club credential cache update failed:', error.name);
  }
}

module.exports = {
  getManagedCommittees,
  withFreshCommittees,
  getCommitteeAvailability,
  updateCommitteeAvailability,
  committeeAlready,
  clubCommitteeNames,
  clubBadgeNames,
  refreshCachedClubAccounts,
  refreshClubCommittees,
  getCommitteeApplicationStatus
};
