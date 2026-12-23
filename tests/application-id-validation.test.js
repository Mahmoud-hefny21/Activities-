// A malformed application or form number is a wrong address (404), never "the data store is unavailable" (503).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const express = require('express');

const source = fs.readFileSync(require.resolve('../server'), 'utf8').replace(/\r/g, '');

test('malformed application ids answer 404 before any database lookup; real ids and the code form pass', async t => {
  const app = express();
  const start = source.indexOf("app.use(['/api/my-forms/:id'"), end = source.indexOf('\n\n', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end), { app, Number });
  app.use((req, res) => res.sendStatus(200));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const status = async path => (await fetch(`http://127.0.0.1:${server.address().port}${path}`)).status;
  for (const id of ['undefined', 'abc', '1e30', '9'.repeat(30), "1'--"]) {
    for (const path of [`/api/my-forms/${id}`, `/api/applications/${id}/status`, `/api/admin/applications/${id}/status`]) assert.equal(await status(path), 404, path);
  }
  for (const path of ['/api/my-forms/access', '/api/my-forms/12', '/api/applications/12/status', '/api/admin/applications/12', '/api/applications']) assert.equal(await status(path), 200, path);
});
