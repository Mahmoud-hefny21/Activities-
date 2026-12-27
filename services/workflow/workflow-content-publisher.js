const { WorkflowError } = require('./workflow-policy');

async function publishApprovedContent(
  record,
  session,
  { Club, contentClubField, clubFieldFor = item => contentClubField[item.type], buildPublishedItem, publishYearPlan }
) {
  if (record.type === 'entry_permit') return;

  // Archived clubs stay hidden from public queries, but an in-flight request
  // must still be reviewable and publishable so it is present if the club is restored.
  const club = await Club.findOne({ id: record.clubId }).session(session);
  if (!club) throw new WorkflowError(409, 'The club record was removed. Restore or recreate it before final approval.');

  if (record.type === 'year_plan') {
    publishYearPlan(club, record);
    await club.save({ session });
    return;
  }

  const field = clubFieldFor(record);
  const previous = (club[field] || []).find(item => Number(item.requestId) === Number(record.id));
  const published = buildPublishedItem({ ...record, publishedAt: new Date() }, club);
  if (record.type === 'event' && previous) {
    published.capacity = previous.capacity;
    published.attendanceSettings = previous.attendanceSettings;
  }
  club[field] = (club[field] || []).filter(item => Number(item.requestId) !== Number(record.id));
  club[field].push(published);
  await club.save({ session });
  return { public: !club.archivedAt };
}

async function publishLegacyEvent(record, previousStatus, { database, ContentRequest, ...publication }) {
  const session = await database.startSession();
  let publicationResult;
  try {
    await session.withTransaction(async () => {
      const pending = await ContentRequest.findOne({ id: record.id, status: previousStatus }).session(session).lean();
      if (!pending) throw new WorkflowError(409, 'The event request changed. Refresh the review list before approving it.');
      publicationResult = await publishApprovedContent(record.toObject(), session, publication);
      if (!publicationResult.public) {
        record.clubNotice = 'The event was approved. It will appear on the website when the club is restored.';
      }
      await record.save({ session });
    });
    return publicationResult;
  } finally {
    await session.endSession();
  }
}

module.exports = { publishApprovedContent, publishLegacyEvent };
