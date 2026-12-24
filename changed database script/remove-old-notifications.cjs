// The owner asked on 2026-12-24 to delete the old notifications and the emails that were never sent; both are in this one
// table. fix-club-data.cjs runs this with everything else. The date is fixed, so a later run never deletes a new one.
// The requests they were about stay.
const BEFORE = new Date('2026-12-21T00:00:00Z');

async function removeOldNotifications({ WorkflowNotification, session }) {
  const old = { createdAt: { $lt: BEFORE } };
  const count = await WorkflowNotification.countDocuments(old).session(session);
  if (count) await WorkflowNotification.deleteMany(old, { session });
  return { fixed: count ? [`${count} old notifications and unsent emails are deleted`] : [], ask: [] };
}

module.exports = { BEFORE, removeOldNotifications };
