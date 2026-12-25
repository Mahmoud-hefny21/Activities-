// Rows the website itself reads again (undoing an import, a closed account, a deleted request): never shown as noise, never cleared.
const NEEDED = ['club_import_undo_state', 'club_import_undo_done', 'staff_account_closed', 'workflow_deleted'];
// Signing in and out, and what the site sends by itself: recorded for security, but not an edit.
const VISITS = ['attendance_scanned', 'POST /api/club-auth/switch-dashboard', 'POST /api/club-auth/logout', 'POST /api/auth/login', 'POST /api/admin/login', 'POST /api/admin/logout',
  'POST /api/student-auth/google', 'POST /api/student-auth/google/redirect', 'POST /api/student-auth/google/link', 'POST /api/student-auth/logout', 'POST /api/password-reset/request',
  'POST /api/club/attendance-qr-challenge', 'POST /api/member/attendance-qr-challenge', 'POST /api/miu-attendance-task/qr-challenge', 'POST /api/member/attendance-assignments/:id/session', 'POST /api/miu-attendance-task/session',
  'PUT /api/saved', 'PUT /api/feed-interactions/:key/like', 'PUT /api/feed-interactions/:key/comments/:id/like', 'POST /api/workflow/notifications/:id/read'];
const HIDDEN = ['club_import_undo_state', ...VISITS];
const CLEARED = 'DELETE /api/admin/security/audit';
const list = actions => actions.map(action => `N'${action}'`).join(', ');
function registerSecurityCenter(app, { requireAdmin, AuditLog, runtime = require('../../database/runtime') }) {
  app.get('/api/admin/security/audit', requireAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (req.query.actorRole && req.query.actorRole !== 'software_development') return res.status(400).json({ message: 'Unsupported activity filter.' });
    // Newest 400 by default (the full history can be thousands of rows); up to 1,000 on request; skip reads on from there.
    const limit = req.query.limit === undefined ? 400 : Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) return res.status(400).json({ message: 'Choose a valid activity page size.' });
    const skip = Number(req.query.skip || 0);
    if (!Number.isInteger(skip) || skip < 0) return res.status(400).json({ message: 'Choose a valid activity page.' });
    try {
      const filter = { action: { $nin: HIDDEN },
        ...(req.query.actorRole === 'software_development' ? { actorRole: 'software_development' } : {}) };
      // The needed rows from before the last "Clear all" are still saved, but not shown.
      const cleared = (await AuditLog.find({ action: CLEARED }).select('action details timestamp').sort({ timestamp: -1 }).lean()).find(row => row.action === CLEARED && /"outcome":"success"/.test(row.details));
      if (cleared) filter.timestamp = { $gte: cleared.timestamp };
      let query = AuditLog.find(filter).select('id actorEmail actorRole action targetType targetId targetName details timestamp -_id').sort({ timestamp: -1 });
      query = query.limit(limit);
      if (skip) query = query.skip(skip);
      const logs = await query.lean();
      res.json({ googleSignInConfigured: Boolean(process.env.GOOGLE_CLIENT_ID), logs });
    } catch { res.status(503).json({ message: 'Security activity is temporarily unavailable.' }); }
  });
  // "Clear all". The audit middleware records the request itself, so the first row of the new log says who cleared it.
  app.delete('/api/admin/security/audit', requireAdmin, async (req, res) => {
    try {
      const { rowsAffected } = await runtime.request().query(`DELETE FROM [dbo].[AuditLog] WHERE [action] NOT IN (${list(NEEDED)});`);
      res.json({ deleted: rowsAffected[0] });
    } catch { res.status(503).json({ message: 'The activity log could not be cleared. Try again.' }); }
  });
}
module.exports = { registerSecurityCenter, VISITS, list };
