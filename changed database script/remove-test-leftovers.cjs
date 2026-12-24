// The owner asked on 2026-12-24 to delete what testing left behind: two ratings with the comment "TEST", the passes of
// MIU's deleted test events, and the photos of test accounts that no longer exist. fix-club-data.cjs runs this with the rest.
const { MIU_TARGETS } = require('./remove-test-club-events.cjs');
const FEEDBACK = ['6b0440c15445b5bb8d0a4397', '6b0fce8933f2e7d21ed27a31'];
// "claude.test…@miu.local", "claude-test…@miu.local", "qa.test.…" and "qa.pr.…": names no person has.
const isTestEmail = email => /^claude[.-]test[^@]*@miu\.local$|^qa\.(test|pr)\.[^@]*@miuegypt\.edu\.eg$/i.test(email);

async function removeTestLeftovers({ StudentFeedback, CirclePass, UniversityContent, AccountPhoto, StudentAccount, ClubAccount, session }) {
  const fixed = [], done = (count, what) => { if (count) fixed.push(`${count} ${what} deleted`); };
  const remove = async (Model, filter) => {
    const count = await Model.countDocuments(filter).session(session);
    if (count) await Model.deleteMany(filter, { session });
    return count;
  };
  done(await remove(StudentFeedback, { _id: { $in: FEEDBACK }, comment: 'TEST' }), 'test ratings');
  // An event of that number that is still there is a real one: its passes stay.
  const ids = MIU_TARGETS.map(item => item.id), kept = (await UniversityContent.find({ id: { $in: ids } }).select('id').session(session).lean()).map(item => Number(item.id));
  done(await remove(CirclePass, { eventKey: { $in: ids.filter(id => !kept.includes(id)).map(id => `miu:0:${id}`) } }), 'passes of test events');
  const emails = (await AccountPhoto.find({}).select('email').session(session).lean()).map(item => item.email).filter(isTestEmail);
  if (emails.length) {
    const used = new Set();
    // One after the other: a transaction has one connection.
    for (const Model of [StudentAccount, ClubAccount]) for (const item of await Model.find({ email: { $in: emails } }).select('email').session(session).lean()) used.add(item.email);
    done(await remove(AccountPhoto, { email: { $in: emails.filter(email => !used.has(email)) } }), 'photos of test accounts');
  }
  return { fixed, ask: [] };
}

module.exports = { isTestEmail, removeTestLeftovers };
