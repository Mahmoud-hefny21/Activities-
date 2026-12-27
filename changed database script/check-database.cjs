// Updates the database in .env (the same work as `npm start`), then checks that everything in it is linked. The check only reads.
// npm run db:check          update, then check
// npm run db:check -- --look    only check
const path = require('node:path');

// [what, rows that are wrong, a problem (true) or something for a person to look at (false)]
const count = (from, where) => `SELECT COUNT(*) AS n FROM ${from} WHERE ${where}`;
const missing = (table, column, other, key, extra = '') =>
  count(
    `dbo.[${table}] t`,
    `t.[${column}] IS NOT NULL ${extra} AND NOT EXISTS (SELECT 1 FROM dbo.[${other}] o WHERE o.[${key}] = t.[${column}])`
  );
const MEMBER = 'clubId, email, studentAccountId, applicationId, memberId, committee, position, memberType, addedAt';
const CHECKS = [
  [
    'Members: the table and the clubs’ lists are the same',
    `SELECT COUNT(*) AS n FROM (
    (SELECT ${MEMBER} FROM dbo.ClubMemberSource EXCEPT SELECT ${MEMBER} FROM dbo.ClubMember) UNION ALL
    (SELECT ${MEMBER} FROM dbo.ClubMember EXCEPT SELECT ${MEMBER} FROM dbo.ClubMemberSource)) d`,
    true
  ],
  ['Links between tables that the database no longer checks', count('sys.foreign_keys', 'is_disabled = 1 OR is_not_trusted = 1'), true],
  ['Applications of a club that does not exist', missing('Application', 'clubId', 'Club', 'id'), true],
  ['Staff of a club that does not exist', missing('ClubAccount', 'clubId', 'Club', 'id', 'AND t.[clubId] <> 0'), true],
  ['Requests of a club that does not exist', missing('ContentRequest', 'clubId', 'Club', 'id', 'AND t.[clubId] <> 0'), true],
  ['Speaker requests of a club that does not exist', missing('SpeakerRequest', 'clubId', 'Club', 'id', 'AND t.[clubId] <> 0'), true],
  ['Check-ins whose student account does not exist', missing('AttendanceRecord', 'studentAccountId', 'StudentAccount', '_id'), true],
  [
    'Student accounts with the same email',
    'SELECT COUNT(*) AS n FROM (SELECT LOWER(email) AS e FROM dbo.StudentAccount GROUP BY LOWER(email) HAVING COUNT(*) > 1) d',
    true
  ],
  ['Members without a student account yet', count('dbo.ClubMember', 'studentAccountId IS NULL'), false],
  ['Members a club wrote differently from their account', count('dbo.ClubMemberSource', 'differs IS NOT NULL'), false],
  [
    'University IDs used by more than one account',
    "SELECT COUNT(*) AS n FROM (SELECT universityId FROM dbo.StudentAccount WHERE universityId <> N'' GROUP BY universityId HAVING COUNT(*) > 1) d",
    false
  ]
];

async function check(query, print = console.log) {
  let problems = 0;
  for (const [name, sql, problem] of CHECKS) {
    let n;
    try {
      n = (await query(sql)).recordset[0].n;
    } catch (error) {
      problems += 1;
      print(`NOT CHECKED  ${name}: ${error.message}`);
      continue;
    }
    if (n && problem) problems += 1;
    print(`${!n ? 'OK    ' : problem ? 'WRONG ' : 'LOOK  '} ${name}${n ? `: ${n}` : ''}`);
  }
  return problems;
}

async function main() {
  const { loadEnvironment } = require('../database/config');
  loadEnvironment();
  if (!process.argv.includes('--look')) {
    const { status } = require('node:child_process').spawnSync(process.execPath, [path.join(__dirname, 'fix-club-data.cjs'), '--auto'], {
      stdio: 'inherit'
    });
    if (status !== 0) {
      console.error('\nThe update did not finish. Nothing was checked.');
      process.exit(1);
    }
  }
  const { connect, request } = require('../database/runtime');
  await connect();
  console.log(`\nChecking ${(await request().query('SELECT DB_NAME() AS name')).recordset[0].name}`);
  const problems = await check(sql => request().query(sql));
  console.log(problems ? `\n${problems} to correct` : '\nEverything is linked');
  process.exit(problems ? 1 : 0);
}

if (require.main === module)
  main().catch(error => {
    console.error(`The database was not checked: ${error.message}`);
    process.exit(1);
  });
module.exports = { check, CHECKS };
