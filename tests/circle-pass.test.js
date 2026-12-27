const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { PNG } = require('pngjs');
const { attendanceStore } = require('./helpers/attendance-store.cjs');
const { createReverseAttendance } = require('../services/attendance/qr-attendance');
const { registerReverseAttendance } = require('../services/attendance/qr-attendance-routes');
const { localInstant } = require('../services/attendance/event-attendance-context');
const { createCirclePassStore, renderCirclePassPng } = require('../services/attendance/circle-pass');

async function decodePng(buffer) {
  const { decodeMiuCircleCode } = await import('../circle-code/circle-decoder.js');
  const png = PNG.sync.read(buffer);
  return decodeMiuCircleCode(png.data, png.width, png.height);
}

test('circular QR renderer and decoder round-trip 5-ring and 6-ring passes and ignore non-circular images', async () => {
  const fiveRing = await renderCirclePassPng('0123456789ab');
  assert.equal(await decodePng(fiveRing), '0123456789ab');

  const sixRing = await renderCirclePassPng('fedcba987654', '2026-12-06');
  const decodedSix = await decodePng(sixRing);
  assert.match(decodedSix, /^fedcba987654\.[0-9a-f]{10}$/);

  // A square black-and-white pattern (like a standard square QR) must return null.
  const square = new PNG({ width: 320, height: 320 });
  for (let y = 0; y < 320; y++) {
    for (let x = 0; x < 320; x++) {
      const idx = (320 * y + x) << 2;
      const dark = x >= 40 && x < 280 && y >= 40 && y < 280 && (((x >> 4) + (y >> 4)) & 1) === 0;
      const v = dark ? 0 : 255;
      square.data[idx] = v;
      square.data[idx + 1] = v;
      square.data[idx + 2] = v;
      square.data[idx + 3] = 255;
    }
  }
  const { decodeMiuCircleCode } = await import('../circle-code/circle-decoder.js');
  assert.equal(decodeMiuCircleCode(square.data, square.width, square.height), null);

  // Custom club logo (data:image/png;base64) renders inside the center circle without affecting decoding.
  const clubLogo = new PNG({ width: 64, height: 64 });
  for (let i = 0; i < clubLogo.data.length; i += 4) {
    clubLogo.data[i] = 20;
    clubLogo.data[i + 1] = 90;
    clubLogo.data[i + 2] = 220;
    clubLogo.data[i + 3] = 255;
  }
  const clubDataUrl = 'data:image/png;base64,' + PNG.sync.write(clubLogo).toString('base64');
  const clubPass = await renderCirclePassPng('abcdef123456', '2026-12-07', clubDataUrl);
  const clubPng = PNG.sync.read(clubPass);
  const centerIdx = (clubPng.width * 320 + 320) << 2;
  assert.ok(clubPng.data[centerIdx + 2] > 180 && clubPng.data[centerIdx] < 60, 'center pixel should come from club logo');
  assert.match(await decodePng(clubPass), /^abcdef123456\.[0-9a-f]{10}$/);
});

test('circle pass store enforces unique 12-hex codes and single payload per pass key', async () => {
  const store = attendanceStore();
  const circleStore = createCirclePassStore({ CirclePass: store.models.CirclePass, clock: () => 1000 });
  const code = await circleStore.getOrCreateCirclePass('pass:v1', 'https://example.test/p?a=1&b=2', { expiresAt: 5000 });
  assert.match(code, /^[0-9a-f]{12}$/);
  assert.equal(await circleStore.getOrCreateCirclePass('pass:v1', 'https://example.test/p?a=1&b=2', { expiresAt: 5000 }), code);
  await assert.rejects(
    () => circleStore.getOrCreateCirclePass('pass:v1', 'different-payload', { expiresAt: 5000 }),
    /single payload version/
  );

  const found = await circleStore.findByCode(code);
  assert.equal(found.originalPayload, 'https://example.test/p?a=1&b=2');

  const expiredStore = createCirclePassStore({ CirclePass: store.models.CirclePass, clock: () => 6000 });
  assert.equal(await expiredStore.findByCode(code), null);
});

test('full circular pass flow: issue -> authorized PNG -> decode -> resolve -> existing scan handler', async t => {
  const students = ['a', 'b'].map((name, i) => ({
    _id: String(i + 1).repeat(24),
    name,
    email: name + '@example.test',
    universityId: '000' + i
  }));
  const event = {
    requestId: 99,
    title: 'Circular QR Event',
    date: '2099-10-19',
    time: '12:00',
    attendanceEnabled: true,
    registrationEnabled: false
  };
  const store = attendanceStore({
    StudentAccount: students,
    Club: [{ id: 1, name: 'Test Club', image: '/club.png', archivedAt: null, events: [event], memberRoster: [] }]
  });
  let now = localInstant(event.date, '11:50');
  const app = express();
  app.use(express.json());
  const requireStudentAuth = (req, res, next) => {
    const s = students.find(item => item.name === req.headers['x-account']);
    if (!s) return res.status(401).json({ message: 'Sign in' });
    req.studentAccount = s;
    next();
  };
  const service = createReverseAttendance({
    ...store.models,
    database: store.database,
    secret: 'circle-pass-test-secret-with-more-than-thirty-two-chars',
    clock: () => now,
    deviceHash: req => req.headers['x-device'] || req.headers['x-account']
  });
  registerReverseAttendance(app, {
    ...store.models,
    service,
    requireStudentAuth,
    ready: () => true,
    sameOrigin: () => true,
    actorFor: async req =>
      req.headers['x-admin'] === 'true'
        ? { admin: true, email: 'admin@example.test' }
        : students.find(item => item.name === req.headers['x-account'])
  });
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;

  // 1. Issue pass for student 'a'
  const qrRes = await fetch(base + '/api/reverse-attendance/club/1/0/qr', { headers: { 'x-account': 'a' } });
  assert.equal(qrRes.status, 200);
  const qr = await qrRes.json();
  assert.match(qr.circleCode, /^[0-9a-f]{12}$/);
  assert.ok(qr.qrImageUrl.startsWith('/api/reverse-attendance/club/1/0/qr/image?'));

  // 2. Pass-view authorization on PNG endpoint
  assert.equal((await fetch(base + qr.qrImageUrl)).status, 401);
  assert.equal((await fetch(base + qr.qrImageUrl, { headers: { 'x-account': 'b' } })).status, 404);
  const imgRes = await fetch(base + qr.qrImageUrl, { headers: { 'x-account': 'a' } });
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.headers.get('content-type'), 'image/png');
  assert.equal(imgRes.headers.get('cache-control'), 'no-store');
  const pngBuffer = Buffer.from(await imgRes.arrayBuffer());

  // 3. Decode circular PNG
  const decoded = await decodePng(pngBuffer);
  assert.ok(decoded && decoded.startsWith(qr.circleCode));

  // 4. Resolve circle code via POST /api/qr/resolve-circle
  assert.equal(
    (
      await fetch(base + '/api/qr/resolve-circle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin': 'true' },
        body: JSON.stringify({ code: 'not-a-circle-code' })
      })
    ).status,
    400
  );
  assert.equal(
    (
      await fetch(base + '/api/qr/resolve-circle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-account': 'b' },
        body: JSON.stringify({ code: decoded })
      })
    ).status,
    404
  );
  assert.equal(
    (
      await fetch(base + '/api/qr/resolve-circle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin': 'true' },
        body: JSON.stringify({ code: '000000000000' })
      })
    ).status,
    404
  );

  const resolveRes = await fetch(base + '/api/qr/resolve-circle', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin': 'true' },
    body: JSON.stringify({ code: decoded })
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.headers.get('cache-control'), 'no-store');
  const { payload } = await resolveRes.json();
  assert.equal(payload, qr.token);

  // 5. Existing scan handler receives exact original payload and records attendance
  const scanRes = await fetch(base + '/api/reverse-attendance/club/1/0/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin': 'true' },
    body: JSON.stringify({ token: payload })
  });
  assert.equal(scanRes.status, 200);
  const scan = await scanRes.json();
  assert.equal(scan.result, 'recorded');
  assert.equal(scan.savedToDatabase, true);

  // 6. Expired circular pass is rejected by resolver
  now += 20000;
  assert.equal(
    (
      await fetch(base + '/api/qr/resolve-circle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin': 'true' },
        body: JSON.stringify({ code: decoded })
      })
    ).status,
    404
  );
});
