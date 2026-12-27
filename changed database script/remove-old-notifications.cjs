// The owner asked on 2026-12-24 to delete the old notifications, the emails that were never sent (both are in
// WorkflowNotification) and the records of old pushes (NotificationDispatch). fix-club-data.cjs runs this with everything else. The date is fixed, so a later run never deletes a new one.
// The requests they were about stay.
const BEFORE = new Date('2026-12-21T00:00:00Z');

async function removeOldNotifications({ WorkflowNotification, NotificationDispatch, session }) {
  const old = { createdAt: { $lt: BEFORE } };
  const fixed = [];
  for (const [Model, what] of [
    [WorkflowNotification, 'old notifications and unsent emails'],
    [NotificationDispatch, 'records of old pushes']
  ]) {
    const count = await Model.countDocuments(old).session(session);
    if (count) await Model.deleteMany(old, { session });
    if (count) fixed.push(`${count} ${what} are deleted`);
  }
  return { fixed, ask: [] };
}

module.exports = { BEFORE, removeOldNotifications };
