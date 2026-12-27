const crypto = require('node:crypto');
const changeLog = require('../../database/change-log');
const sensitiveField =
  /password|token|secret|cookie|credential|email|phone|address|cv|file|attachment|answer|comment|note|bio|student|member|image|photo|upload|google|identity/i;
const valueFields = new Set([
  'clubId',
  'committee',
  'role',
  'status',
  'title',
  'subtitle',
  'category',
  'tagline',
  'description',
  'requirements',
  'applicationIntro',
  'date',
  'time',
  'location',
  'venue',
  'seats',
  'capacity',
  'enabled',
  'open',
  'archived',
  'registrationEnabled',
  'attendanceEnabled',
  'imageFit',
  'sortOrder',
  'type',
  'position',
  'required',
  'active',
  'clubName'
]);
function summarizeChanges(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.entries(body)
    .filter(([field]) => !sensitiveField.test(field))
    .slice(0, 40)
    .map(([field, value]) => {
      const change = { field: String(field).slice(0, 80) };
      if (!valueFields.has(field)) return change;
      if (typeof value === 'string') change.value = value.slice(0, 240);
      else if (typeof value === 'number' || typeof value === 'boolean' || value === null) change.value = value;
      return change;
    });
}
// Coming in and going out. A sign-in counts once: signing in again in a browser where the person is still in is kept under its
// route, which the list does not show. After a sign-out, or in another browser, it counts again.
const SIGN_IN = /^\/api\/(?:auth\/login|admin\/login|student-auth\/google(?:\/redirect)?)$/,
  SIGN_OUT = /^\/api\/(?:club-auth|student-auth|admin)\/logout$/;
// signedInAs(req) → { email, role } of the browser's session, or null.
// clubNames(ids) → Map of id → name, for the clubs an edit mentions.
function auditMiddleware({
  model,
  ready,
  ip,
  adminEmail,
  clubNames = async () => new Map(),
  signedInAs = async () => null,
  onError = error => console.error('Security audit write failed:', error.code || error.name)
}) {
  return (req, res, next) => {
    const path = req.originalUrl.split('?')[0];
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !path.startsWith('/api/')) return next();
    // Opening a dashboard changes nothing.
    if (path === '/api/club-auth/switch-dashboard') return next();
    // Listed areas are always recorded; any other change is recorded when the administrator acts as a role.
    const listed =
      /^\/api\/(?:admin|club|applications|committee|dean|supervisor|miu-events|speaker-requests|graduates|auth|student-auth)(?:\/|-|$)/.test(
        path
      );
    const background = /^\/api\/site\/|\/view$|visitor|presence|ping/.test(path);
    const end = res.end;
    let notes,
      person = null;
    let finishing = false;
    res.end = function (...args) {
      if (finishing) return res;
      finishing = true;
      res.end = end;
      if (!listed && (background || !req.adminActing)) return end.apply(res, args);
      const leaving = SIGN_OUT.test(path);
      if (leaving && !person) return end.apply(res, args);
      const actor = leaving ? person : req.securityActor || req.clubAccount || req.studentAccount;
      const role = actor?.role || (actor ? 'student' : 'anonymous');
      const email = actor?.email || (role === 'admin' ? adminEmail() : '') || 'anonymous';
      const route = typeof req.route?.path === 'string' ? req.route.path : path.replace(/[a-f0-9]{24,}|[A-Za-z0-9_-]{32,}/g, ':token');
      const id = String(req.params?.id || req.params?.clubId || '');
      const details = {
        status: res.statusCode,
        outcome: res.statusCode < 400 ? 'success' : 'denied-or-failed',
        changes: summarizeChanges(req.body),
        ...(req.adminActing ? { adminActing: true } : {})
      };
      const entry = {
        actorEmail: String(email).slice(0, 254),
        actorRole: String(role).slice(0, 40),
        action: `${req.method} ${route}`.slice(0, 240),
        targetType: path.split('/')[2].slice(0, 60),
        targetId: /^(?:\d{1,16}|[a-f0-9]{24})$/.test(id) ? id : '',
        targetName: '',
        ip: ip(req),
        timestamp: new Date()
      };
      if (res.statusCode < 400 && leaving) entry.action = 'signed_out';
      else if (res.statusCode < 400 && SIGN_IN.test(path) && email !== 'anonymous' && email.toLowerCase() !== person?.email?.toLowerCase())
        entry.action = 'signed_in';
      // Finish only after the write settles, so serverless execution cannot
      // freeze an unawaited post-response audit operation. Never record bodies.
      const write = async () => {
        if (!ready()) throw Object.assign(new Error('Audit database unavailable'), { code: 'AUDIT_UNAVAILABLE' });
        // Before and after of what was saved. A failed request saved nothing.
        if (res.statusCode < 400)
          try {
            const ids = changeLog.clubIds(notes),
              edits = changeLog.describe(notes, ids.length ? await clubNames(ids) : undefined);
            // The service wrote its own row for the same action ("Approved a request"): the list shows the two as one.
            const own = notes.logged.find(row => /^(?:workflow_|custom_staff_|graduation_)/.test(row.action));
            Object.assign(details, { edits, more: notes.extra || undefined, own });
            entry.targetName = String(edits[0]?.name || '').slice(0, 300);
          } catch (error) {
            onError(error);
          }
        entry.details = JSON.stringify(details);
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            await model.create({ ...entry, id: crypto.randomBytes(6).readUIntBE(0, 6) });
            return;
          } catch (error) {
            if (error.code !== 11000 || attempt === 2) throw error;
          }
        }
      };
      write()
        .catch(onError)
        .finally(() => end.apply(res, args));
      return res;
    };
    const start = () => {
      notes = changeLog.start();
      changeLog.run(notes, next);
    };
    if (!SIGN_IN.test(path) && !SIGN_OUT.test(path)) return start();
    signedInAs(req)
      .then(found => {
        person = found;
      }, onError)
      .then(start);
  };
}
module.exports = { auditMiddleware, summarizeChanges };
