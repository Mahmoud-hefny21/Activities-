// The university's system says who graduated, at the moment it closes their student portal. Each one is graduated exactly
// as staff do it on the Graduate Students page, and can be undone there. The news comes in either way:
// - they send it to POST /api/integrations/graduates (works only when GRADUATES_SYNC_KEY is set);
// - this site reads it from them (graduate-source.js, works only with its own settings).
// The contract for the university is docs/graduates-sync.md.
const crypto = require('node:crypto');
const { readRecord, listOf, finder } = require('./graduate-records');
const { startGraduateSource } = require('./graduate-source');

const BY = 'University system',
  MOST = 500,
  KEY_LETTERS = 32;
const hash = value => crypto.createHash('sha256').update(String(value)).digest();
const CHECKED = Symbol('checked'); // thrown to roll a trial back

function registerGraduateSync(
  app,
  {
    graduates,
    Graduate,
    ClubAccount,
    StudentAccount,
    AuditLog,
    databaseReady,
    inTransaction,
    recordClosedStaffAccount,
    afterGraduation,
    syncKey = () => process.env.GRADUATES_SYNC_KEY,
    sourceEnv = process.env
  }
) {
  // One student, in a transaction of their own: a problem with one never stops or undoes another.
  async function one(email, graduationDate, check) {
    const known = await Graduate.findOne({ email }).lean();
    if (known && !known.undoneAt) return 'already_graduated';
    // Staff said this graduation was a mistake. The same news sent again does not overrule them; a later graduation does.
    if (known && !(new Date(graduationDate || NaN) > new Date(known.undoneAt))) return 'undone_by_staff';
    let done;
    try {
      await inTransaction(async session => {
        done = await graduates.graduate({ email, by: BY, session, recordClosedStaffAccount });
        if (check) throw CHECKED;
        await AuditLog.create(
          [
            {
              id: Date.now() * 1000 + crypto.randomInt(1000),
              actorEmail: BY,
              actorRole: 'system',
              action: 'graduated_by_university',
              targetType: 'graduates',
              targetId: done.id,
              targetName: done.name,
              details: JSON.stringify({ student: email }),
              timestamp: new Date()
            }
          ],
          { session }
        );
      });
    } catch (error) {
      if (error === CHECKED) return 'would_graduate';
      if (error.status === 404) return 'not_found';
      if (error.status === 409) return 'already_graduated';
      console.error('University graduation failed:', error.code || error.name);
      return 'failed';
    }
    // Saved already: a stale list in memory must not be reported as a failure.
    await Promise.resolve(afterGraduation(email, done.ended, done.closed)).catch(error =>
      console.error('Refresh after a graduation failed:', error.code || error.name)
    );
    return 'graduated';
  }

  // Everyone this site knows, once: students, club members, applicants, people with a club account, and graduates.
  async function everyone() {
    const { students } = await graduates.eligibleStudents();
    const more = [...(await ClubAccount.find({}).select('email').lean()), ...(await Graduate.find({}).select('email universityId').lean())];
    return [...students, ...more].map(({ email, universityId }) => ({
      email: String(email || '')
        .trim()
        .toLowerCase(),
      universityId
    }));
  }

  async function apply(list, { check = false, onlyGraduates = true, guard = false } = {}) {
    const find = finder(await everyone()),
      records = list.map(readRecord),
      results = [];
    const rows = records.map(record => {
      const { email, universityId, graduated } = record;
      const result =
        !universityId && !/^[^\s@]+@[^\s@]+$/.test(email)
          ? 'invalid'
          : graduated === false || (graduated === null && !onlyGraduates)
            ? 'not_a_graduate'
            : '';
      return { record, result, email: result ? email : find(record) };
    });
    if (guard) {
      // A wrong column or address must never empty the clubs.
      const already = new Set((await Graduate.find({}).select('email').lean()).map(item => item.email));
      const next = new Set(rows.filter(row => !row.result && row.email && !already.has(row.email)).map(row => row.email)).size,
        all = (await StudentAccount.find({}).select('email').lean()).length;
      if (next > Math.max(20, all / 2))
        throw new Error(
          `${next} of ${all} students would graduate at once, so nothing was changed. Send them to /api/integrations/graduates if this is right.`
        );
    }
    for (const { record, result, email } of rows)
      results.push({
        email: email || record.email,
        ...(record.universityId && { universityId: record.universityId }),
        result: result || (email ? await one(email, record.graduationDate, check) : 'not_found')
      });
    return results;
  }

  app.post('/api/integrations/graduates', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const key = String(syncKey() || ''),
      given = String(req.get('authorization') || '').match(/^Bearer (\S+)$/i)?.[1] || req.get('x-api-key') || '';
    if (key.length < KEY_LETTERS)
      return res.status(503).json({ message: `Set GRADUATES_SYNC_KEY (at least ${KEY_LETTERS} letters) on this server first.` });
    if (!crypto.timingSafeEqual(hash(key), hash(given))) return res.status(401).json({ message: 'The key is missing or wrong.' });
    if (!databaseReady()) return res.status(503).json({ message: 'The database is not available. Send this again later.' });
    const list = listOf(req.body);
    if (!list?.length || list.length > MOST)
      return res.status(400).json({ message: `Send { "students": [{ "email": "..." }] } with 1 to ${MOST} students.` });
    try {
      const results = await apply(list, { check: req.body.check === true });
      res.status(results.some(item => item.result === 'failed') ? 207 : 200).json({ results });
    } catch (error) {
      console.error('University graduations stopped:', error.code || error.name);
      res.status(503).json({ message: 'This stopped before the end. Send it again: nobody is graduated twice.' });
    }
  });
  return startGraduateSource({ apply: (list, options) => apply(list, { ...options, guard: true }), databaseReady, env: sourceEnv });
}

module.exports = { registerGraduateSync };
