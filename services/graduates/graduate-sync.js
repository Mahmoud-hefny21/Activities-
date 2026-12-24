// POST /api/integrations/graduates: the university's system says who graduated, at the moment it closes their student
// portal. Each one is graduated exactly as staff do it on the Graduate Students page, and can be undone there.
// It works only when GRADUATES_SYNC_KEY is set. The contract for the university is docs/graduates-sync.md.
const crypto = require('node:crypto');

const BY = 'University system', MOST = 500, KEY_LETTERS = 32;
const hash = value => crypto.createHash('sha256').update(String(value)).digest();
const norm = value => String(value || '').trim().toLowerCase();
const CHECKED = Symbol('checked'); // thrown to roll a trial back

function registerGraduateSync(app, { graduates, Graduate, AuditLog, databaseReady, inTransaction, recordClosedStaffAccount, afterGraduation, syncKey = () => process.env.GRADUATES_SYNC_KEY }) {
  // One student, in a transaction of their own: a problem with one never stops or undoes another.
  async function one({ email: input, graduationDate }, check) {
    const email = norm(input);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) return { email, result: 'invalid' };
    const known = await Graduate.findOne({ email }).lean();
    if (known && !known.undoneAt) return { email, result: 'already_graduated' };
    // Staff said this graduation was a mistake. The same news sent again does not overrule them; a later graduation does.
    if (known && !(new Date(graduationDate) > new Date(known.undoneAt))) return { email, result: 'undone_by_staff' };
    let done;
    try {
      await inTransaction(async session => {
        done = await graduates.graduate({ email, by: BY, session, recordClosedStaffAccount });
        if (check) throw CHECKED;
        await AuditLog.create([{ id: Date.now() * 1000 + crypto.randomInt(1000), actorEmail: BY, actorRole: 'system', action: 'graduated_by_university', targetType: 'graduates', targetId: done.id, targetName: done.name,
          details: JSON.stringify({ student: email }), timestamp: new Date() }], { session });
      });
    } catch (error) {
      if (error === CHECKED) return { email, result: 'would_graduate' };
      if (error.status === 404) return { email, result: 'not_found' };
      if (error.status === 409) return { email, result: 'already_graduated' };
      console.error('University graduation failed:', error.code || error.name);
      return { email, result: 'failed' };
    }
    // Saved already: a stale list in memory must not be reported as a failure.
    await Promise.resolve(afterGraduation(email, done.ended, done.closed)).catch(error => console.error('Refresh after a graduation failed:', error.code || error.name));
    return { email, result: 'graduated' };
  }

  app.post('/api/integrations/graduates', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const key = String(syncKey() || ''), given = String(req.get('authorization') || '').match(/^Bearer (\S+)$/i)?.[1] || '';
    if (key.length < KEY_LETTERS) return res.status(503).json({ message: `Set GRADUATES_SYNC_KEY (at least ${KEY_LETTERS} letters) on this server first.` });
    if (!crypto.timingSafeEqual(hash(key), hash(given))) return res.status(401).json({ message: 'The key is missing or wrong.' });
    if (!databaseReady()) return res.status(503).json({ message: 'The database is not available. Send this again later.' });
    const { students, check } = req.body || {};
    if (!Array.isArray(students) || !students.length || students.length > MOST) return res.status(400).json({ message: `Send { "students": [{ "email": "..." }] } with 1 to ${MOST} students.` });
    const results = [];
    try { for (const student of students) results.push(await one(student || {}, check === true)); }
    catch (error) {
      console.error('University graduations stopped:', error.code || error.name);
      return res.status(503).json({ message: 'This stopped before the end. Send it again: nobody is graduated twice.', results });
    }
    res.status(results.some(item => item.result === 'failed') ? 207 : 200).json({ results });
  });
}

module.exports = { registerGraduateSync };
