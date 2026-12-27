// The owner asked on 2026-12-24 to delete what testing left behind: two ratings with the comment "TEST", the passes of
// MIU's deleted test events, the photo records of test accounts and two old club logins that no longer exist, the sample
// hackathon of IEEE (an event and a post), and a speaker link made by a test account. fix-club-data.cjs runs this with the rest.
const { MIU_TARGETS } = require('./remove-test-club-events.cjs');
const FEEDBACK = ['6b0440c15445b5bb8d0a4397', '6b0fce8933f2e7d21ed27a31'];
const SAMPLES = [
  { _id: '6b2332c3c02db965aad504dc', title: 'AI & Cloud Hackathon 2026' },
  { _id: '6b2332c3c02db965aad504dd', title: 'Hackathon registration is open' }
];
const SPEAKER_LINK = { _id: '6afe9bbac409c52a0ccb5117', createdByEmail: 'claude.test.supervisor@miu.local' };
const OLD_LOGINS = ['mun@clubs.miu.local', 'utopia@clubs.miu.local'];
// "claude.test…@miu.local", "claude-test…@miu.local", "qa.test.…" and "qa.pr.…": names no person has.
const isTestEmail = email => /^claude[.-]test[^@]*@miu\.local$|^qa\.(test|pr)\.[^@]*@miuegypt\.edu\.eg$/i.test(email);

async function removeTestLeftovers({
  StudentFeedback,
  CirclePass,
  UniversityContent,
  AccountPhoto,
  StudentAccount,
  ClubAccount,
  ContentRequest,
  SpeakerInvite,
  EventRegistration,
  AttendanceRecord,
  session
}) {
  const fixed = [],
    ask = [],
    done = (count, what) => {
      if (count) fixed.push(`${count} ${what} deleted`);
    };
  const remove = async (Model, filter) => {
    const count = await Model.countDocuments(filter).session(session);
    if (count) await Model.deleteMany(filter, { session });
    return count;
  };
  done(await remove(StudentFeedback, { _id: { $in: FEEDBACK }, comment: 'TEST' }), 'test ratings');
  // An event of that number that is still there is a real one: its passes stay.
  const ids = MIU_TARGETS.map(item => item.id),
    kept = (
      await UniversityContent.find({ id: { $in: ids } })
        .select('id')
        .session(session)
        .lean()
    ).map(item => Number(item.id));
  done(
    await remove(CirclePass, { eventKey: { $in: ids.filter(id => !kept.includes(id)).map(id => `miu:0:${id}`) } }),
    'passes of test events'
  );
  const emails = (await AccountPhoto.find({}).select('email').session(session).lean())
    .map(item => item.email)
    .filter(email => isTestEmail(email) || OLD_LOGINS.includes(email));
  if (emails.length) {
    const used = new Set();
    // One after the other: a transaction has one connection.
    for (const Model of [StudentAccount, ClubAccount])
      for (const item of await Model.find({ email: { $in: emails } })
        .select('email')
        .session(session)
        .lean())
        used.add(item.email);
    done(await remove(AccountPhoto, { email: { $in: emails.filter(email => !used.has(email)) } }), 'photos of test accounts');
  }
  for (const sample of SAMPLES) {
    const row = await ContentRequest.findOne(sample).select('id clubId').session(session).lean();
    if (!row) continue;
    const people = { clubId: row.clubId, eventRequestId: row.id };
    if (
      (await EventRegistration.countDocuments(people).session(session)) ||
      (await AttendanceRecord.countDocuments(people).session(session))
    )
      ask.push(`"${sample.title}" was not deleted: people registered or attended`);
    else done(await remove(ContentRequest, sample), `sample request "${sample.title}"`);
  }
  done(await remove(SpeakerInvite, SPEAKER_LINK), 'speaker link of a test account');
  return { fixed, ask };
}

module.exports = { isTestEmail, removeTestLeftovers };
