// Gives members the dashboard their badge already names but which they do not have: Vice President, or Head and
// Co-Head of a committee. Badges written before the site linked the two (and by older Excel imports) were only a title.
// Dry run (changes nothing):  node "changed database script/give-badge-access.cjs"
// Save:                       node "changed database script/give-badge-access.cjs" --apply --database <name>
// Uses the site's own .env database settings. Running it again does nothing. Nobody loses access.
const path = require('node:path');
process.chdir(path.resolve(__dirname, '..'));
require('dotenv').config({ quiet: true });
const apply = process.argv.includes('--apply'), named = process.argv[process.argv.indexOf('--database') + 1];

(async () => {
  const database = process.env.SQLSERVER_DATABASE;
  if (apply && (!process.argv.includes('--database') || named !== database)) throw new Error(`Add --database ${database} to confirm the database to change.`);
  const persistence = require('../database');
  await persistence.connect();
  const { Club, ClubAccount, Application } = require('../models');
  const { isViceBadge, isHeadTitle } = require('../services/clubs/member-badges');
  const { addVicePresident, listVicePresidents, addHead, listHeads } = require('../services/clubs/committee-heads');
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  let found = 0, saved = 0;
  for (const club of await Club.find({ archivedAt: null }).select('id name memberRoster').lean()) {
    const badges = new Map((club.memberRoster || []).map(member => [String(member.email || '').toLowerCase(), { position: member.position, committee: member.committee }]));
    // An accepted application is the live source of its member's badge.
    for (const item of await Application.find({ clubId: club.id, status: 'accepted' }).select('email memberPosition committee').lean()) badges.set(String(item.email || '').toLowerCase(), { position: item.memberPosition, committee: item.committee });
    const current = new Set((await listVicePresidents(ClubAccount, club.id)).map(person => person.email.toLowerCase()));
    const heads = new Set((await listHeads(ClubAccount, club.id)).map(person => person.email.toLowerCase()));
    for (const [email, { position, committee }] of badges) {
      const vice = isViceBadge(position), head = !vice && isHeadTitle(position) && !/^\s*(general|board)?\s*$/i.test(committee || '');
      if (!(vice && !current.has(email)) && !(head && !heads.has(email))) continue;
      const access = vice ? 'vice president access' : `the ${committee} committee dashboard (badge: ${position})`;
      found += 1;
      if (!/^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/.test(email)) { console.log(`${club.name}: ${email} skipped, not an MIU email`); continue; }
      if (!apply) { console.log(`${club.name}: ${email} would get ${access}`); continue; }
      const session = await persistence.startSession();
      try {
        session.startTransaction();
        await session.pending;
        const change = { ClubAccount, session, email, clubId: club.id, blockedEmail: value => value === adminEmail };
        await (vice ? addVicePresident(change) : addHead({ ...change, committee }));
        await session.commitTransaction();
        saved += 1;
        console.log(`${club.name}: ${email} now has ${access}`);
      } catch (error) {
        await session.abortTransaction().catch(() => {});
        console.log(`${club.name}: ${email} skipped, ${error.status ? error.message : error.name}`);
      } finally { await session.endSession(); }
    }
  }
  console.log(`${database}: ${found} without access, ${saved} fixed${apply ? '' : ' (dry run, nothing changed)'}`);
  process.exit(0);
})().catch(error => { console.error(error.message); process.exit(1); });
