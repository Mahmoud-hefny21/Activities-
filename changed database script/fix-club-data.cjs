// Makes the saved data of every active club agree with itself: badges, dashboard roles, committees and member numbers.
// Trial run (saves nothing):  node "changed database script/fix-club-data.cjs"
// Save:                       node "changed database script/fix-club-data.cjs" --apply --database <name>
// Uses the site's own .env database settings. Nobody is removed and nobody loses a role. A second run finds nothing to do.
// The trial run makes the same changes in a transaction and rolls them back, so what it prints is what --apply saves.
const fs = require('node:fs');
const path = require('node:path');
const { committeeKey, sameCommittee } = require('../services/clubs/committee-match');
const badgeRules = require('../services/clubs/member-badges');
const committeeHeads = require('../services/clubs/committee-heads');
const { staffRoleAssignments } = require('../services/staff/staff-google-auth');

const norm = value => String(value || '').trim().toLowerCase();
const MIU_EMAIL = /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/;
const noCommittee = name => ['', 'general', 'board'].includes(norm(name));

// "A.C" and "AC" are one committee; "DI" and "Drug info" may not be, so those are only listed.
// counts: Map(name -> people). used: names that a head or the club's settings already have.
function planSpellings(counts, used) {
  const names = [...counts.keys()].filter(name => !noCommittee(name)), rename = new Map(), ask = [];
  const best = (a, b) => used.has(b) - used.has(a) || counts.get(b) - counts.get(a) || a.length - b.length || a.localeCompare(b);
  for (const name of names) {
    const [target] = names.filter(other => committeeKey(other) && committeeKey(other) === committeeKey(name)).sort(best);
    if (!target || target === name) continue;
    if (used.has(name)) ask.push([name, target]); else rename.set(name, target);
  }
  names.forEach((a, i) => names.slice(i + 1).forEach(b => { if (committeeKey(a) !== committeeKey(b) && sameCommittee(a, b)) ask.push([a, b]); }));
  return { rename, ask };
}

async function fixClub({ Club, ClubAccount, Application, session, clubId, isAdmin }) {
  const fixed = [], ask = [];
  const club = await Club.findOne({ id: clubId }).session(session);
  const accepted = await Application.find({ clubId, status: { $in: ['accepted', 'pending'] } }).select('id email status committee').session(session).lean();
  const accounts = async () => (await ClubAccount.find({ $or: [{ clubId }, { roleAssignments: { $elemMatch: { clubId } } }] }).session(session).lean())
    .map(account => ({ email: norm(account.email), all: staffRoleAssignments(account), here: staffRoleAssignments(account).filter(item => item.clubId === clubId) }));

  // 1. One spelling for each committee.
  const counts = new Map();
  for (const person of [...club.memberRoster, ...accepted]) counts.set(person.committee, (counts.get(person.committee) || 0) + 1);
  const used = new Set([...(await accounts()).flatMap(account => account.here.filter(item => item.role === 'head').map(item => item.committee)),
    ...[...(club.committeeAvailability || []), ...(club.applicationFields || [])].map(item => item.committee), ...(club.interviewForms || []).map(item => item.scope)]);
  const spellings = planSpellings(counts, used);
  for (const [from, to] of spellings.rename) {
    for (const member of club.memberRoster) if (member.committee === from) member.committee = to;
    for (const item of accepted) if (item.committee === from) await Application.updateOne({ id: item.id, clubId }, { $set: { committee: to } }, { session, runValidators: true });
    fixed.push(`committee "${from}" is written "${to}" (${counts.get(from)} people)`);
  }
  if (spellings.rename.size) await club.save({ session });
  for (const [a, b] of spellings.ask) ask.push(`"${a}" and "${b}" may be the same committee`);

  // 2. An accepted application is the live record of its member: the member list says the same.
  const badges = await badgeRules.openBadges({ Club, Application, clubId, session });
  for (const member of badges.roster) {
    const live = badges.get(member.email);
    if (norm(live?.position) === norm(member.position || 'Member') && norm(live?.committee) === norm(member.committee)) continue;
    await badges.set(member.email, live.position, live.committee);
    fixed.push(`${member.email}: the member list now says ${live.position}, ${live.committee}`);
  }

  // 3. A Vice President or Head badge opens its dashboard.
  const people = new Set([...badges.roster.map(member => norm(member.email)), ...accepted.filter(item => item.status === 'accepted').map(item => norm(item.email))].filter(Boolean));
  const before = new Map((await accounts()).map(account => [account.email, account.here]));
  for (const email of people) {
    const { position, committee } = badges.get(email), roles = (before.get(email) || []).map(item => item.role);
    const vice = badgeRules.isViceBadge(position) && !roles.includes('vice_president');
    const head = badgeRules.isHeadTitle(position) && !roles.includes('head');
    if (/^\s*(co[\s-]*)?president\s*$/i.test(position) && !roles.includes('president')) ask.push(`${email} has the President badge without the president's dashboard`);
    if (!vice && !head) continue;
    if (!MIU_EMAIL.test(email) || head && noCommittee(committee)) { ask.push(`${email}: ${position} in ${committee || 'no committee'} cannot get a dashboard`); continue; }
    const change = { ClubAccount, session, email, clubId, blockedEmail: isAdmin };
    try {
      await (vice ? committeeHeads.addVicePresident(change) : committeeHeads.addHead({ ...change, committee }));
      fixed.push(`${email}: ${position} now opens ${vice ? 'the vice president dashboard' : `the ${committee} dashboard`}`);
    } catch (error) {
      if (!error.status) throw error;
      ask.push(`${email}: ${position}: ${error.message}`);
    }
  }

  // 4. Someone who has a role but a plain badge gets the badge. Developer accounts hold roles for testing: left alone.
  for (const { email, all, here } of await accounts()) {
    const current = badges.get(email), head = here.find(item => item.role === 'head');
    if (!current || !here.some(item => ['president', 'vice_president', 'head'].includes(item.role))) continue;
    if (head && badgeRules.isHeadBadge(current.position) && !sameCommittee(head.committee, current.committee)) ask.push(`${email} heads ${head.committee} but is a member of ${current.committee}`);
    if (badgeRules.isBoardBadge(current.position) || badgeRules.isHeadBadge(current.position) || all.some(item => item.role === 'software_development')) continue;
    await badgeRules.followRoles(badges, email, [], here);
    const now = badges.get(email);
    if (now.position !== current.position) fixed.push(`${email}: the badge is now ${now.position} (was ${current.position})`);
  }

  // 5. The saved number of members.
  const last = await Club.findOne({ id: clubId }).select('members memberRoster').session(session);
  const total = last.memberRoster.filter(member => !norm(member.email)).length + accepted.filter(item => item.status === 'accepted' && !norm(item.email)).length + people.size;
  if (last.members !== total) {
    fixed.push(`number of members: ${total} (was ${last.members})`);
    last.members = total;
    await last.save({ session });
  }
  return { fixed, ask };
}

async function main() {
  process.chdir(path.resolve(__dirname, '..'));
  require('dotenv').config({ quiet: true });
  const apply = process.argv.includes('--apply'), named = process.argv[process.argv.indexOf('--database') + 1], database = process.env.SQLSERVER_DATABASE;
  if (apply && (!process.argv.includes('--database') || named !== database)) throw new Error(`Add --database ${database} to confirm the database to change.`);
  const persistence = require('../database');
  await persistence.connect();
  const { Club, ClubAccount, Application } = require('../models');
  const adminEmail = norm(process.env.ADMIN_EMAIL);
  const clubs = await Club.find({ archivedAt: null }).select('id name members memberRoster').sort({ name: 1 }).lean();
  if (apply) {
    // What the script can change, as it was. This folder is never committed.
    const file = path.join('database-backup', `before-fix-club-data-${database}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.mkdirSync('database-backup', { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ clubs, accounts: await ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean(),
      applications: await Application.find({ status: { $in: ['accepted', 'pending'] } }).select('id clubId committee memberPosition memberType').lean() }));
    console.log(`Old values saved in ${file}`);
  }
  let fixes = 0, questions = 0, failures = 0;
  for (const { id, name } of clubs) {
    const session = await persistence.startSession();
    try {
      session.startTransaction();
      await session.pending;
      const { fixed, ask } = await fixClub({ Club, ClubAccount, Application, session, clubId: id, isAdmin: email => norm(email) === adminEmail });
      await (apply ? session.commitTransaction() : session.abortTransaction());
      for (const line of fixed) console.log(`${name}: ${line}`);
      for (const line of ask) console.log(`${name}: PLEASE CHECK: ${line}`);
      fixes += fixed.length; questions += ask.length;
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      failures += 1;
      console.log(`${name}: NOT CHANGED: ${error.message}`);
    } finally { await session.endSession(); }
  }
  console.log(`\n${database}: ${fixes} ${apply ? 'fixed' : 'to fix (trial run, nothing saved)'}, ${questions} for you to check, ${failures} clubs failed`);
  process.exit(failures ? 1 : 0);
}

module.exports = { planSpellings, fixClub };
if (require.main === module) main().catch(error => { console.error(error.message); process.exit(1); });
