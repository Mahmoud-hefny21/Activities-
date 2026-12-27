// The owner asked on 2026-12-26 to delete the test staff role "mahmoud" and its dashboard. fix-club-data.cjs runs this by
// itself, also with --auto. Only this one role goes: the people who have it keep all their other roles.
const KEY = 'custom_ctekxmlepzvdhdfa',
  NAME = 'mahmoud';

async function removeTestRole({ CustomStaffRole, WorkflowDefinition, ClubAccount, session }) {
  const role = await CustomStaffRole.findOne({ key: KEY, name: NAME }).session(session).lean();
  if (!role) return { fixed: [], ask: [] };
  const stages = (await WorkflowDefinition.find({}).session(session).lean()).flatMap(row => row.config?.stages || []);
  if (stages.some(stage => stage.roles?.includes(KEY)))
    return { fixed: [], ask: [`the role "${NAME}" was not deleted: an approval stage uses it`] };
  const fixed = [];
  const holders = (await ClubAccount.find({}).select('email role roleAssignments').session(session).lean()).filter(
    account => account.role === KEY || account.roleAssignments?.some(item => item.role === KEY)
  );
  if (holders.some(account => account.role === KEY))
    return { fixed, ask: [`the role "${NAME}" was not deleted: it is somebody's main role`] };
  for (const account of holders) {
    await ClubAccount.updateOne(
      { _id: account._id },
      { $set: { roleAssignments: account.roleAssignments.filter(item => item.role !== KEY) } },
      { session }
    );
    fixed.push(`${account.email} no longer has the test role "${NAME}"`);
  }
  await CustomStaffRole.deleteOne({ key: KEY, name: NAME }, { session });
  return { fixed: [...fixed, `the test role "${NAME}" is deleted`], ask: [] };
}

module.exports = { KEY, removeTestRole };
