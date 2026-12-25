// The owner asked on 2026-12-25 to delete the numbers that building and testing the website left behind: the page views of
// clubs and events, the ratings, and the quiz results with their points. fix-club-data.cjs runs this by itself, also with --auto.
// The date is fixed: what was counted or saved after it is real and is never deleted. Votes in polls stay.
const BEFORE = new Date('2026-12-26T00:00:00Z');

async function resetTestNumbers({ SiteSetting, StudentFeedback, QuizSubmission, UniversityContent, session }) {
  const fixed = [];
  // All views are in one record. The mark in it says that this was done, so the next run keeps the new views.
  const saved = await SiteSetting.findOne({ key: 'view-counts' }).session(session).lean();
  if (saved && new Date(saved.createdAt) < BEFORE && !saved.views?.reset) {
    await SiteSetting.updateOne({ key: 'view-counts' }, { $set: { views: { clubs: {}, events: {}, reset: true } } }, { session });
    const sum = counts => Object.values(counts || {}).reduce((total, views) => total + Number(views), 0);
    fixed.push(`${sum(saved.views?.clubs)} club and ${sum(saved.views?.events)} event page views are back to 0`);
  }
  const polls = (await UniversityContent.find({ interaction: 'poll' }).select('_id').session(session).lean()).map(item => String(item._id));
  for (const [Model, filter, what] of [[StudentFeedback, { updatedAt: { $lt: BEFORE }, targetKey: { $nin: polls } }, 'ratings'], [QuizSubmission, { updatedAt: { $lt: BEFORE } }, 'quiz results with their points']]) {
    const count = await Model.countDocuments(filter).session(session);
    if (count) await Model.deleteMany(filter, { session });
    if (count) fixed.push(`${count} ${what} deleted`);
  }
  return { fixed, ask: [] };
}

module.exports = { BEFORE, resetTestNumbers };
