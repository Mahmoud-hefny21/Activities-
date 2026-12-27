const crypto = require('crypto');
const { hashAccountPassword } = require('../accounts/account-passwords');
const { staffRoleAssignments } = require('./staff-google-auth');

async function readPersistedAccount(ClubAccount, email) {
  const query = ClubAccount.findOne({ email });
  return typeof query.lean === 'function' ? query.lean() : query;
}

async function verifyAssignments(ClubAccount, email, expected) {
  const account = await readPersistedAccount(ClubAccount, email);
  const actual = account ? staffRoleAssignments(account) : [];
  const normalize = items =>
    items.map(item => ({
      role: item.role,
      clubId: Number(item.clubId) || 0,
      assignedClubIds: Array.isArray(item.assignedClubIds) ? item.assignedClubIds.map(Number) : [],
      committee: item.committee || ''
    }));
  if (!account || JSON.stringify(normalize(actual)) !== JSON.stringify(normalize(expected))) throw new Error('SUPERVISOR_SAVE_UNCONFIRMED');
  return account;
}

// Refuses the write when another change was saved after this account was read.
const unchanged = account => (account.updatedAt ? { updatedAt: account.updatedAt } : {});

function registerSupervisorAdmin(
  app,
  { ClubAccount, StudentAccount, Club, databaseReady, sameOrigin, refreshAccount, removeAccount = () => {}, isAdminEmail = () => false }
) {
  app.delete('/api/admin/supervisors', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload and try again.' });
    if (!databaseReady()) return res.status(503).json({ message: 'Database is temporarily unavailable.' });
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      return res.status(400).json({ message: 'Choose a valid Faculty Advisor account.' });
    if (isAdminEmail(email)) return res.status(403).json({ message: 'The administrator account cannot be deleted here.' });
    let writeAcknowledged = false;
    try {
      const account = await ClubAccount.findOne({ email }).lean();
      if (!account) return res.status(404).json({ message: 'Faculty Advisor account not found. Reload the list.' });
      const assignments = staffRoleAssignments(account);
      if (!assignments.some(item => item.role === 'supervisor'))
        return res.status(404).json({ message: 'Faculty Advisor account not found. Reload the list.' });
      const remaining = assignments.filter(item => item.role !== 'supervisor');
      if (remaining.length) {
        const primary = remaining[0];
        const saved = await ClubAccount.findOneAndUpdate(
          { _id: account._id, sessionVersion: account.sessionVersion || 0, ...unchanged(account) },
          {
            $set: {
              role: primary.role,
              clubId: primary.clubId,
              assignedClubIds: primary.assignedClubIds,
              committee: primary.committee,
              roleAssignments: remaining
            }
          },
          { new: true, runValidators: true }
        ).lean();
        if (!saved) return res.status(409).json({ message: 'This account changed. Reload the list.' });
        writeAcknowledged = true;
        const verified = await verifyAssignments(ClubAccount, email, remaining);
        if (Number(verified.sessionVersion || 0) !== Number(saved.sessionVersion || 0)) throw new Error('SUPERVISOR_SAVE_UNCONFIRMED');
        refreshAccount(verified);
        return res.json({ deleted: true, accountDeleted: false, savedToDatabase: true, email });
      }
      const deleted = await ClubAccount.findOneAndDelete({ _id: account._id, sessionVersion: account.sessionVersion || 0 });
      if (!deleted) return res.status(409).json({ message: 'This account changed. Reload the list.' });
      writeAcknowledged = true;
      if (await readPersistedAccount(ClubAccount, email)) throw new Error('SUPERVISOR_DELETE_UNCONFIRMED');
      removeAccount(email);
      res.json({ deleted: true, accountDeleted: true, savedToDatabase: true, email });
    } catch {
      res
        .status(503)
        .json({
          message: writeAcknowledged
            ? 'The database acknowledged the change, but its final state could not be verified. Reload before retrying.'
            : 'The Faculty Advisor account change was not confirmed. Reload before retrying.'
        });
    }
  });
  app.get('/api/admin/supervisors', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!databaseReady()) return res.status(503).json({ message: 'Database is temporarily unavailable.' });
    try {
      const [accounts, clubs] = await Promise.all([
        ClubAccount.find({ $or: [{ role: 'supervisor' }, { 'roleAssignments.role': 'supervisor' }] })
          .select('email role roleAssignments clubId assignedClubIds')
          .lean(),
        Club.find({}).select('id name').lean()
      ]);
      res.json({
        accounts: accounts.map(account => ({
          email: account.email,
          assignedClubIds: staffRoleAssignments(account).find(item => item.role === 'supervisor')?.assignedClubIds || []
        })),
        clubs
      });
    } catch {
      res.status(503).json({ message: 'Could not load Faculty Advisor assignments.' });
    }
  });
  app.put('/api/admin/supervisors', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload and try again.' });
    if (!databaseReady()) return res.status(503).json({ message: 'Database is temporarily unavailable.' });
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const ids = req.body.assignedClubIds;
    if (Array.isArray(ids) && ids.length === 0)
      return res.status(400).json({ message: 'Select at least one club for this Faculty Advisor.' });
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !Array.isArray(ids) ||
      ids.length > 200 ||
      ids.some(id => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(ids).size !== ids.length
    )
      return res.status(400).json({ message: 'Enter a valid email and unique club assignments.' });
    let writeAcknowledged = false;
    try {
      const account = await ClubAccount.findOne({ email });
      const miuEmail = /^[^\s@]+@miuegypt\.edu\.eg$/i.test(email);
      if (!account && !miuEmail && (await StudentAccount.exists({ email }))) {
        return res.status(409).json({ message: 'This email belongs to another account role.' });
      }
      if ((await Club.countDocuments({ id: { $in: ids } })) !== ids.length) {
        return res.status(400).json({ message: 'One or more selected clubs no longer exist.' });
      }
      let saved;
      if (account) {
        // Assignment changes apply at the next request without signing out.
        const assignments = staffRoleAssignments(account);
        const supervisorAssignment = { role: 'supervisor', assignedClubIds: ids, clubId: ids[0] || 0, committee: '' };
        const updatedAssignments = assignments.some(item => item.role === 'supervisor')
          ? assignments.map(item => (item.role === 'supervisor' ? supervisorAssignment : item))
          : [...assignments, supervisorAssignment];
        const primary = updatedAssignments[0];
        saved = await ClubAccount.findOneAndUpdate(
          { _id: account._id, sessionVersion: account.sessionVersion || 0, ...unchanged(account) },
          {
            $set: {
              role: primary.role,
              clubId: primary.clubId,
              assignedClubIds: primary.assignedClubIds,
              committee: primary.committee,
              roleAssignments: updatedAssignments,
              ...(primary.role === 'supervisor' ? { assignedClubIds: ids, clubId: ids[0] || 0 } : {})
            }
          },
          { new: true, runValidators: true }
        );
        writeAcknowledged = Boolean(saved);
      } else {
        if (!miuEmail) return res.status(400).json({ message: 'Use an MIU email: staff sign in with Google.' });
        // Nobody knows this password: staff sign in with Google.
        const credentials = await hashAccountPassword(crypto.randomBytes(48).toString('base64url'));
        saved = await ClubAccount.create({
          email,
          role: 'supervisor',
          assignedClubIds: ids,
          clubId: ids[0] || 0,
          roleAssignments: [{ role: 'supervisor', assignedClubIds: ids, clubId: ids[0] || 0, committee: '' }],
          ...credentials
        });
        writeAcknowledged = true;
      }
      if (!saved) return res.status(409).json({ message: 'Account changed. Reload and try again.' });
      const expectedAssignments = account
        ? staffRoleAssignments(account).some(item => item.role === 'supervisor')
          ? staffRoleAssignments(account).map(item =>
              item.role === 'supervisor' ? { role: 'supervisor', assignedClubIds: ids, clubId: ids[0] || 0, committee: '' } : item
            )
          : [...staffRoleAssignments(account), { role: 'supervisor', assignedClubIds: ids, clubId: ids[0] || 0, committee: '' }]
        : [{ role: 'supervisor', assignedClubIds: ids, clubId: ids[0] || 0, committee: '' }];
      const verified = await verifyAssignments(ClubAccount, email, expectedAssignments);
      if (Number(verified.sessionVersion || 0) !== Number(saved.sessionVersion || 0)) throw new Error('SUPERVISOR_SAVE_UNCONFIRMED');
      refreshAccount(verified);
      res.json({
        email: verified.email,
        assignedClubIds: verified.assignedClubIds,
        savedToDatabase: true,
        message: account ? 'Assignments saved.' : 'Account saved. Use MIU Google sign-in.'
      });
    } catch (error) {
      res
        .status(error.code === 11000 ? 409 : 503)
        .json({
          message: writeAcknowledged
            ? 'The database acknowledged the assignment write, but the final saved state could not be verified. Reload before retrying.'
            : 'Faculty Advisor assignments were not confirmed as saved. Reload and try again.'
        });
    }
  });
}

module.exports = { registerSupervisorAdmin };
