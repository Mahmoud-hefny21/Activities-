// A sign-in counts once while the person is in, and again after they went out.
const test = require('node:test');
const assert = require('node:assert/strict');
const { auditMiddleware } = require('../services/security/security-audit');

test('signing in counts once until the person signs out', async () => {
  const rows = [];
  let session = null;
  const audit = auditMiddleware({
    model: { create: async row => rows.push(row.action) },
    ready: () => true,
    ip: () => '',
    adminEmail: () => '',
    signedInAs: async () => session
  });
  const send = (path, status, actor) =>
    new Promise(done => {
      const req = { method: 'POST', originalUrl: path, body: {} },
        res = { statusCode: 200, end: done };
      audit(req, res, () => {
        res.statusCode = status;
        if (actor) req.securityActor = { email: actor, role: 'head' };
        if (status < 400) session = /logout/.test(path) ? null : { email: actor, role: 'head' };
        res.end();
      });
    });
  await send('/api/auth/login', 401);
  await send('/api/auth/login', 200, 'a@x');
  await send('/api/student-auth/google', 200, 'A@x');
  await send('/api/club-auth/logout', 204);
  await send('/api/student-auth/logout', 204);
  await send('/api/auth/login', 200, 'a@x');
  await send('/api/auth/login', 200, 'b@x');
  assert.deepEqual(rows, ['POST /api/auth/login', 'signed_in', 'POST /api/student-auth/google', 'signed_out', 'signed_in', 'signed_in']);
});
