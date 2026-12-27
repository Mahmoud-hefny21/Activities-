const crypto = require('node:crypto');
const P = require('../workflow/workflow-policy');
const { isCustomRole, customDashboardUrl } = require('./staff-role-keys');
const { staffRoleAssignments } = require('./staff-google-auth');
const { hashAccountPassword } = require('../accounts/account-passwords');
const { CustomStaffRole } = require('./custom-staff-role-model');
const { WorkflowDefinition } = require('../workflow/workflow-models');
const modules = ['requests', 'notifications'];
// Throws a workflow error that also carries structured details for the admin form.
function failWith(status, message, details) {
  const error = new P.WorkflowError(status, message);
  error.details = details;
  throw error;
}
// What a stage needs from a role, in words, for the message shown when a role change would break it.
const naturalList = items => (items.length < 3 ? items.join(' and ') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1));
const needText = {
  disabled: () => 'the role to stay active',
  inbox: () => 'the request inbox',
  type: use => `${use.type.replace(/_/g, ' ')} requests`,
  permission: (use, role) =>
    'permission to ' +
    naturalList(use.permissions.filter(action => !role.permissions.includes(action)).map(action => action.replace(/_/g, ' ')))
};
function validateRole(body) {
  if (!body || typeof body !== 'object') P.fail(422, 'Enter the role details.');
  const name = P.clean(body.name, 81),
    description = P.clean(body.description, 301);
  if (!name || name.length > 80 || description.length > 300) P.fail(422, 'Enter a role name up to 80 characters and a short description.');
  if (!['global', 'clubs'].includes(body.scope)) P.fail(422, 'Choose the clubs this role can access.');
  const list = (key, allowed) => {
    if (!Array.isArray(body[key]) || body[key].some(item => !allowed.includes(item))) P.fail(422, `Choose valid ${key}.`);
    return [...new Set(body[key])];
  };
  const value = {
    name,
    description,
    enabled: body.enabled !== false,
    scope: body.scope,
    requestTypes: list('requestTypes', P.types),
    permissions: list('permissions', P.actions),
    modules: list('modules', modules)
  };
  if (!value.modules.length || (value.modules.includes('requests') && !value.requestTypes.length))
    P.fail(422, 'Select dashboard tools and at least one request type for the request inbox.');
  if (value.permissions.length && !value.modules.includes('requests'))
    P.fail(422, 'Enable the request inbox before assigning review permissions.');
  if (!Array.isArray(body.members) || body.members.length > 200) P.fail(422, 'Assign up to 200 staff members.');
  const members = body.members.map(member => {
    const email = P.clean(member?.email, 255).toLowerCase(),
      clubIds = member?.clubIds;
    if (!/^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/.test(email) || email.length > 254) P.fail(422, 'Use each staff member’s MIU Google email.');
    if (!Array.isArray(clubIds) || clubIds.length > 200 || clubIds.some(id => !Number.isSafeInteger(id) || id < 1))
      P.fail(422, 'Choose valid clubs for each staff member.');
    if ((body.scope === 'clubs' && !clubIds.length) || (body.scope === 'global' && clubIds.length))
      P.fail(422, 'Club access must match the selected role scope.');
    return { email, clubIds: [...new Set(clubIds)] };
  });
  if (new Set(members.map(member => member.email)).size !== members.length) P.fail(422, 'Choose each email only once.');
  return { value, members };
}
function createCustomRoleService({
  database,
  ClubAccount,
  Club,
  AuditLog,
  roles = CustomStaffRole,
  definitions = WorkflowDefinition,
  refreshAccount = () => {},
  removeAccount = () => {}
}) {
  async function transaction(fn) {
    const session = await database.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
  // Every approval stage that names a custom role, so a role is never disabled or narrowed underneath a workflow.
  async function stageUses(session) {
    const rows = await definitions.find().session(session).lean();
    return rows.flatMap(row =>
      (row.config?.stages || []).flatMap(stage =>
        (stage.roles || []).filter(isCustomRole).map(role => ({
          roleKey: role,
          type: row.type,
          workflow: row.config.name || row.type,
          stageId: stage.id,
          stage: P.stageName(stage),
          permissions: stage.permissions?.[role] || []
        }))
      )
    );
  }
  const whereText = use => `"${use.stage}" in ${use.workflow}`;
  async function list() {
    const [stored, accounts, clubs, uses] = await Promise.all([
      roles.find().sort({ name: 1 }).lean(),
      ClubAccount.find().select('email role roleAssignments clubId assignedClubIds committee').lean(),
      Club.find({ archivedAt: null }).select('id name').sort({ name: 1 }).lean(),
      stageUses(null)
    ]);
    return {
      roles: stored.map(role => ({
        ...role,
        dashboardUrl: customDashboardUrl(role.key),
        usedBy: uses.filter(use => use.roleKey === role.key).map(({ roleKey, ...use }) => use),
        members: accounts.flatMap(account =>
          staffRoleAssignments(account)
            .filter(item => item.role === role.key)
            .map(item => ({ email: account.email, clubIds: role.scope === 'clubs' ? item.assignedClubIds : [] }))
        )
      })),
      clubs,
      types: P.types,
      permissions: P.actions,
      modules
    };
  }
  async function save(key, body, actor) {
    if (!actor?.admin) P.fail(403, 'Only an administrator can manage roles.');
    if (key && !isCustomRole(key)) P.fail(404, 'Role not found.');
    const { value, members } = validateRole(body),
      changed = [],
      removed = [];
    const result = await transaction(async session => {
      changed.length = 0;
      removed.length = 0;
      const previous = key ? await roles.findOne({ key }).session(session).lean() : null;
      if (key && !previous) P.fail(404, 'Role not found.');
      if (previous && body.version !== previous.version) P.fail(409, 'This role changed. Reload before saving.');
      if (previous) {
        // Only what this save newly takes away counts: a role that was already unusable can still be renamed or fixed.
        const broken = (await stageUses(session))
          .filter(use => use.roleKey === key)
          .map(use => ({
            use,
            codes: P.customRoleProblems(value, use.type, use.permissions).filter(
              code => !P.customRoleProblems(previous, use.type, use.permissions).includes(code)
            )
          }))
          .filter(item => item.codes.length);
        if (broken.length)
          failWith(
            409,
            `${previous.name} is still used in approval stages that need what you are changing: ${broken.map(({ use, codes }) => `${whereText(use)} (needs ${naturalList(codes.map(code => needText[code](use, value)))})`).join('; ')}. Remove the role from those stages in Configure approval stages first.`,
            { usedBy: broken.map(({ use }) => ({ type: use.type, workflow: use.workflow, stageId: use.stageId, stage: use.stage })) }
          );
      }
      const ids = [...new Set(members.flatMap(member => member.clubIds))];
      if (ids.length && (await Club.countDocuments({ id: { $in: ids }, archivedAt: null }).session(session)) !== ids.length)
        P.fail(422, 'Choose existing, active clubs.');
      const roleKey = key || 'custom_' + [...crypto.randomBytes(16)].map(byte => String.fromCharCode(97 + (byte % 26))).join('');
      const version = (previous?.version || 0) + 1;
      let saved;
      if (previous)
        saved = await roles
          .findOneAndUpdate(
            { key, version: previous.version },
            { $set: { ...value, updatedBy: actor.email }, $inc: { version: 1 } },
            { new: true, runValidators: true }
          )
          .session(session)
          .lean();
      else [saved] = await roles.create([{ ...value, key: roleKey, version, updatedBy: actor.email }], { session });
      if (!saved) P.fail(409, 'This role changed. Reload before saving.');
      const accounts = await ClubAccount.find().session(session).lean();
      const candidates = new Set([
        ...members.map(member => member.email),
        ...accounts.filter(account => staffRoleAssignments(account).some(item => item.role === roleKey)).map(account => account.email)
      ]);
      for (const email of candidates) {
        const account = accounts.find(item => item.email === email),
          member = members.find(item => item.email === email);
        const accountMatch = account
          ? {
              _id: account._id,
              ...(account.sessionVersion == null
                ? { $or: [{ sessionVersion: 0 }, { sessionVersion: null }, { sessionVersion: { $exists: false } }] }
                : { sessionVersion: account.sessionVersion })
            }
          : null;
        const assignments = staffRoleAssignments(account).filter(item => item.role !== roleKey);
        if (member) assignments.push({ role: roleKey, clubId: member.clubIds[0] || 0, assignedClubIds: member.clubIds, committee: '' });
        if (!assignments.length) {
          // Keep credentials and Google binding, but invalidate the removed dashboard session.
          if (account) {
            const revoked = await ClubAccount.findOneAndUpdate(
              accountMatch,
              { $set: { roleAssignments: [], assignedClubIds: [] }, $inc: { sessionVersion: 1 } },
              { new: true, runValidators: true }
            )
              .session(session)
              .lean();
            if (!revoked) P.fail(409, 'A staff account changed. Reload before removing its role.');
            removed.push(account);
          }
          continue;
        }
        const primary = assignments.find(item => item.role === account?.role) || assignments[0];
        const { permissions, ...primaryFields } = primary;
        const accountFields = { ...primaryFields, roleAssignments: assignments };
        if (account && JSON.stringify(staffRoleAssignments(account)) === JSON.stringify(assignments)) continue;
        if (account) {
          const savedAccount = await ClubAccount.findOneAndUpdate(accountMatch, { $set: accountFields }, { new: true, runValidators: true })
            .session(session)
            .lean();
          if (!savedAccount) P.fail(409, 'A staff account changed. Reload before saving.');
          changed.push(savedAccount);
        } else {
          const credentials = await hashAccountPassword(crypto.randomBytes(48).toString('base64url'));
          const [savedAccount] = await ClubAccount.create([{ email, ...accountFields, ...credentials, sessionVersion: 0 }], { session });
          changed.push(savedAccount.toObject());
        }
      }
      await AuditLog.create(
        [
          {
            id: Date.now() * 1000 + crypto.randomInt(1000),
            actorEmail: actor.email,
            actorRole: 'admin',
            action: 'custom_staff_role_saved',
            targetType: 'CustomStaffRole',
            targetId: roleKey,
            targetName: value.name,
            details: JSON.stringify({
              before: previous,
              after: value,
              assignedEmails: members.map(member => member.email),
              removedEmails: removed.map(account => account.email),
              version
            })
          }
        ],
        { session }
      );
      return { key: roleKey, version, dashboardUrl: customDashboardUrl(roleKey) };
    });
    changed.forEach(refreshAccount);
    removed.forEach(removeAccount);
    return result;
  }
  // Deletes one role's configuration row, only when nobody holds it and no approval stage names it.
  async function remove(key, body, actor) {
    if (!actor?.admin) P.fail(403, 'Only an administrator can manage roles.');
    if (!isCustomRole(key)) P.fail(404, 'Role not found.');
    return transaction(async session => {
      const previous = await roles.findOne({ key }).session(session).lean();
      if (!previous) P.fail(404, 'Role not found.');
      if (body?.version !== undefined && body.version !== previous.version) P.fail(409, 'This role changed. Reload before deleting.');
      const accounts = await ClubAccount.find().session(session).lean();
      const members = accounts.filter(account => staffRoleAssignments(account).some(item => item.role === key));
      const uses = (await stageUses(session)).filter(use => use.roleKey === key);
      if (members.length || uses.length) {
        const reasons = [];
        if (members.length) reasons.push(`${members.length} staff member${members.length === 1 ? ' is' : 's are'} still assigned`);
        if (uses.length) reasons.push(`it is still used in approval stages (${uses.map(whereText).join(', ')})`);
        failWith(
          409,
          `${previous.name} cannot be deleted yet: ${reasons.join(' and ')}. Remove ${members.length && uses.length ? 'the staff and the stage uses' : members.length ? 'the staff' : 'the stage uses'} first.`,
          { members: members.map(account => account.email), usedBy: uses.map(({ roleKey, ...use }) => use) }
        );
      }
      const deleted = await roles.deleteOne({ key, version: previous.version }, { session });
      if (deleted.deletedCount !== 1) P.fail(409, 'This role changed. Reload before deleting.');
      await AuditLog.create(
        [
          {
            id: Date.now() * 1000 + crypto.randomInt(1000),
            actorEmail: actor.email,
            actorRole: 'admin',
            action: 'custom_staff_role_deleted',
            targetType: 'CustomStaffRole',
            targetId: key,
            targetName: previous.name,
            details: JSON.stringify({ before: previous })
          }
        ],
        { session }
      );
      return { key, deleted: true };
    });
  }
  const stagesOf = async key => (await stageUses(null)).filter(use => use.roleKey === key).map(({ type, stage }) => ({ type, stage }));
  return { list, save, remove, stagesOf, roles };
}
module.exports = { validateRole, createCustomRoleService, modules };
