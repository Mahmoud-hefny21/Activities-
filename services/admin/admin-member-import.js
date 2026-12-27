// Admin: import club members from the standard members sheet.
// Columns (header names are matched loosely): Full Name, University ID, Major, MIU Email Address,
// Phone Number, Club Name, Role / Position in the club, Board Position (e.g. Head of PR), Member Committee.
// Each row is added to that club, updates the member with the same email when something differs, or is skipped
// when nothing differs. Nothing is deleted.
const crypto = require('node:crypto');
const { resolveMiuId } = require('../../public/assets/js/student-fields');
const { findClub } = require('../../public/assets/js/club-names');
const { isViceBadge, isBoardBadge, isHeadBadge, isHeadTitle, headTitle } = require('../clubs/member-badges');
const { sameCommittee } = require('../clubs/committee-match');
const { headCan } = require('../clubs/head-permissions');
const { graduatedAmong } = require('../graduates/graduate-check');

const { clean } = require('../platform/helpers');
const normalizeName = value => clean(value, 200).toLocaleLowerCase('en-US');
const KNOWN_ALIASES = new Map([
  ['miu theatre', 'theater'],
  ['tuners', 'tunners'],
  ['ieee miu sb', 'ieee'],
  ['miu-munal', 'mun'],
  ['sketching', 'sketch hub']
]);
const aliasKey = name => KNOWN_ALIASES.get(normalizeName(name)) || normalizeName(name);

function validateRow(row, rowNumber) {
  const member = {
    name: clean(row.name, 120),
    phone: clean(row.phone, 40),
    universityId: clean(row.universityId, 40),
    email: clean(row.email, 254).toLowerCase(),
    major: clean(row.faculty, 120),
    clubName: clean(row.clubName, 120),
    role: clean(row.role, 100),
    boardPosition: clean(row.boardPosition, 100),
    committee: clean(row.committee, 100)
  };
  const problems = [];
  // MIU ID in the standard form (2024/06700); the one in the MIU email wins over the typed one.
  const universityId = resolveMiuId(member.universityId, member.email);
  if (universityId === null) problems.push('University ID must look like 2024/06700');
  else member.universityId = universityId;
  if (!member.name) problems.push('Full Name is empty');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email)) problems.push('MIU Email Address is not a valid email');
  if (!member.clubName) problems.push('Club Name is empty');
  return { rowNumber, member, problems };
}

function toRosterEntry(member, existing) {
  // Board position wins as the visible position; otherwise the role (e.g. "Member").
  const position = member.boardPosition || member.role || existing?.position || 'Member';
  return {
    id: existing?.id || crypto.randomBytes(16).toString('hex'),
    name: member.name,
    email: member.email,
    universityId: member.universityId || existing?.universityId || '',
    major: member.major || existing?.major || '',
    phone: member.phone || existing?.phone || '',
    motivation: existing?.motivation || '',
    interviewAnswers: existing?.interviewAnswers || [],
    interviewNotes: existing?.interviewNotes || '',
    interviewRating: existing?.interviewRating || 0,
    committee: member.committee || existing?.committee || 'General',
    position
  };
}

// What changes between the saved member and the sheet: only fields the sheet fills and that differ.
const DIFF_FIELDS = [
  ['name', 'Name'],
  ['universityId', 'University ID'],
  ['major', 'Major'],
  ['phone', 'Phone'],
  ['committee', 'Committee'],
  ['position', 'Badge']
];
function memberChanges(current, next) {
  if (!current) return [];
  return DIFF_FIELDS.filter(([field]) => String(current[field] ?? '').trim() !== String(next[field] ?? '').trim()).map(
    ([field, label]) => `${label}: ${String(current[field] ?? '').trim() || '(empty)'} → ${String(next[field] ?? '').trim() || '(empty)'}`
  );
}
// An accepted application seen as a roster entry, so a sheet row can be compared with it.
const applicationAsEntry = application =>
  application && {
    name: application.studentName,
    email: String(application.email || '').toLowerCase(),
    universityId: application.universityId || '',
    major: application.major || '',
    phone: application.phone || '',
    committee: application.committee || '',
    position: application.memberPosition || 'Member'
  };

// One import for the admin (any club) and for a club's owners (their club only).
// Compares every row with what the website has: new people are added, changed fields are updated (the sheet is the
// newest copy), identical rows are skipped, and members missing from the sheet are listed and kept. Nothing is deleted.
async function runMemberImport({
  Club,
  Application,
  Graduate,
  StudentAccount = null,
  body,
  onlyClubId = null,
  vicePresidents = null,
  heads = null,
  canAddVice = true,
  membersOnly = false
}) {
  let rows = body?.rows;
  const dryRun = body?.dryRun === true,
    grid = body?.grid;
  if (Array.isArray(grid) ? !grid.length || grid.length > 3100 : !Array.isArray(rows) || !rows.length || rows.length > 3000)
    return { status: 400, json: { message: 'Send between 1 and 3,000 member rows.' } };
  const clubs = await Club.find({ archivedAt: null, ...(onlyClubId ? { id: onlyClubId } : {}) })
    .select('id name memberRoster members')
    .lean();
  if (onlyClubId && !clubs.length) return { status: 404, json: { message: 'Club not found.' } };
  // A raw sheet is cleaned first: header found, columns recognised, mistakes and formatting fixed (see excel-autofix).
  let fixes = null;
  if (Array.isArray(grid)) {
    const aliases = new Map(
      clubs.flatMap(club => [...KNOWN_ALIASES].filter(([, key]) => key === aliasKey(club.name)).map(([alias]) => [alias, club.name]))
    );
    const fixed = require('../clubs/excel-autofix').autofixMembers(grid, { clubNames: clubs.map(club => club.name), aliases });
    if (fixed.error) return { status: 400, json: { message: fixed.error } };
    // A club's own sheet may leave out the Club Name column: every row is for that club.
    const missing = onlyClubId ? fixed.missing.filter(column => column !== 'Club Name') : fixed.missing;
    if (missing.length) return { status: 400, json: { message: `The sheet is missing these columns: ${missing.join(', ')}.` } };
    if (!fixed.rows.length) return { status: 400, json: { message: 'The sheet has no member rows under the header.' } };
    rows = fixed.rows;
    fixes = { headerRow: fixed.headerRow, changes: fixed.changes };
  }
  if (onlyClubId) rows = rows.map(row => ({ ...row, clubName: String(row?.clubName || '').trim() || clubs[0].name }));
  const applications = Application
    ? await Application.find({ clubId: { $in: clubs.map(club => club.id) }, status: 'accepted' })
        .select('id clubId studentName email universityId major phone committee memberPosition')
        .lean()
    : [];
  const checked = rows.map((row, index) => validateRow(row || {}, Number.isSafeInteger(row?.rowNumber) ? row.rowNumber : index + 2));
  const graduated = await graduatedAmong(
    Graduate,
    checked.map(({ member }) => member.email)
  );
  const byName = new Map();
  for (const club of clubs) {
    byName.set(normalizeName(club.name), club);
    byName.set(aliasKey(club.name), club);
  }
  const seen = new Set();
  const plan = new Map(); // clubId -> { club, roster: Map(email -> entry), applications: Map(email -> application), touched: Set(email) }
  const report = [];
  for (const { rowNumber, member, problems } of checked) {
    const club = byName.get(normalizeName(member.clubName)) || byName.get(aliasKey(member.clubName)) || findClub(clubs, member.clubName);
    // A club's own import skips rows of other clubs (a shared workbook), counting them instead of listing errors.
    if (!club && onlyClubId) {
      report.push({
        rowNumber,
        name: member.name,
        email: member.email,
        club: member.clubName,
        status: 'other',
        message: 'Row for another club: skipped'
      });
      continue;
    }
    if (!problems.length && !club) problems.push(`No club named "${member.clubName}"`);
    const key = club ? `${club.id}:${member.email}` : '';
    if (!problems.length && seen.has(key)) problems.push('Same email listed twice for this club in the sheet');
    if (!problems.length && graduated.has(member.email)) problems.push('Marked as graduated: cannot be in a club');
    if (problems.length) {
      report.push({
        rowNumber,
        name: member.name,
        email: member.email,
        club: member.clubName,
        status: 'error',
        message: problems.join('; ')
      });
      continue;
    }
    seen.add(key);
    if (!plan.has(club.id))
      plan.set(club.id, {
        club,
        roster: new Map((club.memberRoster || []).map(entry => [String(entry.email || '').toLowerCase(), entry])),
        applications: new Map(
          applications.filter(item => Number(item.clubId) === Number(club.id)).map(item => [String(item.email || '').toLowerCase(), item])
        ),
        updates: new Map(),
        inSheet: new Set(),
        vices: vicePresidents ? await vicePresidents.emails(club.id) : new Set(),
        heads: heads ? await heads.committees(club.id) : new Map()
      });
    const target = plan.get(club.id);
    target.inSheet.add(member.email);
    const rosterEntry = target.roster.get(member.email),
      application = target.applications.get(member.email);
    const current = rosterEntry || applicationAsEntry(application);
    const next = toRosterEntry(member, current);
    // A head given Members imports plain members: the Board and committee heads stay with the president.
    if (
      membersOnly &&
      [current?.position, next.position].some(position => isBoardBadge(position) || isHeadBadge(position)) &&
      (!current || memberChanges(current, next).length)
    ) {
      report.push({
        rowNumber,
        name: member.name,
        email: member.email,
        club: club.name,
        status: 'error',
        message: 'Only the club president or vice president can add or change the Board and committee heads'
      });
      continue;
    }
    // The sheet can make someone vice president, but never takes that access away from the person who has it.
    const isVice = target.vices.has(member.email);
    const keepsVice = isVice && isViceBadge(current?.position) && !isViceBadge(next.position);
    if (keepsVice) Object.assign(next, { position: current.position, committee: current.committee });
    const viceBadge = vicePresidents && !isVice && isViceBadge(next.position) ? { position: next.position, committee: 'Board' } : null;
    if (viceBadge && !canAddVice) {
      report.push({
        rowNumber,
        name: member.name,
        email: member.email,
        club: club.name,
        status: 'error',
        message: 'Only the club president can give the Vice President badge'
      });
      continue;
    }
    // A Head or Co-Head badge gives the committee's dashboard the same way, also when only the dashboard is missing.
    const heldCommittee = target.heads.get(member.email);
    const keepsHead =
      heldCommittee !== undefined && !keepsVice && !viceBadge && isHeadBadge(current?.position) && !isHeadBadge(next.position);
    if (keepsHead) Object.assign(next, { position: current.position, committee: current.committee });
    const headBadge =
      heads &&
      !membersOnly &&
      !keepsVice &&
      isHeadTitle(next.position) &&
      !/^(general|board)$/i.test(next.committee) &&
      (heldCommittee === undefined || !sameCommittee(heldCommittee, next.committee) || headTitle(current) !== headTitle(next))
        ? { position: next.position, committee: next.committee }
        : null;
    const changes = memberChanges(current, next);
    if (keepsHead) changes.push('Stays committee head: the president can change that in the members list');
    if (headBadge) changes.push(`Gets the ${headBadge.committee} committee dashboard`);
    if (keepsVice) changes.push('Stays Vice President: the president can change that in the members list');
    if (viceBadge) changes.push('Gets the Vice President dashboard');
    if (current && !changes.length && rosterEntry) {
      report.push({
        rowNumber,
        name: member.name,
        email: member.email,
        club: club.name,
        status: 'unchanged',
        message: 'Same as the website: skipped'
      });
      continue;
    }
    // Saved with the old badge first; the new badge and the access then come together.
    if (viceBadge) Object.assign(next, { position: current?.position || 'Member', committee: current?.committee || 'General' });
    if (headBadge) Object.assign(next, { position: current?.position || 'Member', committee: current?.committee || next.committee });
    const row = {
      rowNumber,
      name: member.name,
      email: member.email,
      club: club.name,
      status: current ? 'updated' : 'added',
      message: current
        ? changes.length
          ? changes.join(' · ')
          : 'Added to the club roster (already accepted through an application)'
        : ['New member', ...changes].join(' · ')
    };
    report.push(row);
    target.updates.set(member.email, {
      entry: next,
      application,
      isNew: !current,
      viceBadge,
      headBadge,
      headMode: heldCommittee === undefined ? 'add' : 'update',
      row
    });
  }
  // Members the website has for these clubs but the sheet does not list: shown, never removed.
  for (const { club, roster, applications: clubApplications, inSheet } of plan.values()) {
    const missing = new Map(
      [...roster.values(), ...[...clubApplications.values()].map(applicationAsEntry)].map(entry => [
        String(entry.email || '').toLowerCase(),
        entry
      ])
    );
    for (const [email, entry] of missing)
      if (email && !inSheet.has(email))
        report.push({
          rowNumber: null,
          name: entry.name || '',
          email,
          club: club.name,
          status: 'missing',
          message: 'On the website but not in this file: kept as is'
        });
  }
  let saved = 0;
  if (!dryRun) {
    // Same write path as editing a member in the club dashboard: load the club, change its roster, save.
    for (const { club, updates } of plan.values()) {
      if (!updates.size) continue;
      const doc = await Club.findOne({ id: club.id, archivedAt: null }).select('memberRoster members');
      if (!doc) throw Object.assign(new Error(`${club.name} was archived or removed during the import.`), { status: 409 });
      let added = 0;
      for (const { entry, application, isNew } of updates.values()) {
        const current = doc.memberRoster.find(item => String(item.email || '').toLowerCase() === entry.email);
        if (current) Object.assign(current, entry, { id: current.id });
        else doc.memberRoster.push(entry);
        // Only a brand-new person raises the member count (an accepted applicant is already counted).
        if (isNew) added += 1;
        // An accepted application is the live source of that member's badge, so it gets the same committee and badge.
        if (application && Application && (application.committee !== entry.committee || application.memberPosition !== entry.position)) {
          await Application.updateOne(
            { id: application.id, clubId: club.id, status: 'accepted' },
            { $set: { committee: entry.committee, memberPosition: entry.position } }
          );
        }
      }
      doc.members = (Number(doc.members) || 0) + added;
      await doc.save();
      if (StudentAccount) {
        const { syncStudentProfileFromMember } = require('../accounts/student-profile-sync');
        for (const { entry } of updates.values()) {
          await syncStudentProfileFromMember(StudentAccount, entry, { overwrite: false });
        }
      }
      for (const { entry, viceBadge, headBadge, headMode, row } of updates.values()) {
        if (!viceBadge && !headBadge) continue;
        try {
          if (viceBadge) await vicePresidents.add(club.id, entry.email, viceBadge);
          else await heads.save(club.id, entry.email, headBadge, headMode);
        } catch (error) {
          if (!error.status) console.error('Badge access import failed:', error.name);
          Object.assign(row, {
            status: 'error',
            message: `Saved as a member, but not as ${viceBadge ? 'vice president' : headBadge.position}: ${error.status ? error.message : 'please set the badge in the members list'}`
          });
        }
      }
      saved += 1;
    }
  }
  const count = status => report.filter(item => item.status === status).length;
  // A club's own import shows only the fixes and cleaned rows of its own club.
  if (onlyClubId && fixes) {
    const otherRows = new Set(report.filter(item => item.status === 'other').map(item => item.rowNumber));
    fixes.changes = fixes.changes.filter(change => !otherRows.has(change.rowNumber));
    rows = rows.filter(row => !otherRows.has(row.rowNumber));
  }
  return {
    status: 200,
    json: {
      dryRun,
      fixes,
      cleanedRows: fixes ? rows : undefined,
      savedClubs: saved,
      added: count('added'),
      updated: count('updated'),
      unchanged: count('unchanged'),
      missing: count('missing'),
      otherClubs: count('other'),
      errors: count('error'),
      rows: report.filter(item => item.status !== 'other')
    }
  };
}

function registerAdminMemberImport(
  app,
  { Club, Application, Graduate, StudentAccount = null, requireLiveDatabase, isSameOriginRequest, vicePresidents = null, heads = null }
) {
  app.post('/api/admin/members/import', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const result = await runMemberImport({ Club, Application, Graduate, StudentAccount, body: req.body, vicePresidents, heads });
      res.status(result.status).json(result.json);
    } catch (error) {
      console.error('Member import failed:', error.name, error.message);
      res
        .status(error.status || 503)
        .json({
          message: error.status ? error.message : 'Members could not be imported right now. Nothing was changed for clubs not yet saved.'
        });
    }
  });
}

// The club's owners (president and vice presidents) import their own club's members the same way.
function registerClubMemberImport(
  app,
  {
    Club,
    Application,
    Graduate,
    StudentAccount = null,
    requireClubAuth,
    requireClubOwner,
    requireLiveDatabase,
    isSameOriginRequest,
    vicePresidents = null,
    heads = null
  }
) {
  app.post('/api/club/members/import', requireClubAuth, requireClubOwner, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const result = await runMemberImport({
        Club,
        Application,
        Graduate,
        StudentAccount,
        body: req.body,
        onlyClubId: req.clubAccount.clubId,
        vicePresidents,
        heads,
        canAddVice: req.clubAccount.role === 'president',
        membersOnly: headCan(req.clubAccount, 'members')
      });
      res.status(result.status).json(result.json);
    } catch (error) {
      console.error('Club member import failed:', error.name, error.message);
      res
        .status(error.status || 503)
        .json({ message: error.status ? error.message : 'Members could not be imported right now. Nothing was changed.' });
    }
  });
}

module.exports = { registerAdminMemberImport, registerClubMemberImport, runMemberImport, validateRow, toRosterEntry, memberChanges };
