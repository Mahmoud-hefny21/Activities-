const test = require('node:test');
const { serverSource } = require('./helpers/server-source');
const assert = require('node:assert/strict');
const express = require('express');
const { trustProxySetting, trustedClientIp, sameOrigin } = require('../services/security/http-security');

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections();
        server.close(resolve);
      })
  );
  return `http://127.0.0.1:${server.address().port}`;
}

function probeApp(env) {
  const app = express();
  const setting = trustProxySetting(env);
  if (setting !== false) app.set('trust proxy', setting);
  app.get('/probe', (req, res) =>
    res.json({
      ip: trustedClientIp(req, env),
      secure: req.secure,
      host: req.hostname,
      sameOrigin: sameOrigin(req, env)
    })
  );
  return app;
}

test('TRUST_PROXY is off unless configured', () => {
  for (const value of [undefined, '', ' ', 'false', '0']) assert.equal(trustProxySetting({ TRUST_PROXY: value }), false);
  assert.equal(trustProxySetting({}), false);
});

test('TRUST_PROXY accepts a hop count or subnets and rejects anything else', () => {
  assert.equal(trustProxySetting({ TRUST_PROXY: '1' }), 1);
  assert.equal(trustProxySetting({ TRUST_PROXY: '2' }), 2);
  assert.deepEqual(trustProxySetting({ TRUST_PROXY: '10.0.0.0/8, loopback' }), ['10.0.0.0/8', 'loopback']);
  assert.deepEqual(trustProxySetting({ TRUST_PROXY: 'fd00::/8' }), ['fd00::/8']);
  assert.throws(() => trustProxySetting({ TRUST_PROXY: 'true' }), /TRUST_PROXY/);
  assert.throws(() => trustProxySetting({ TRUST_PROXY: 'everyone' }), /TRUST_PROXY/);
});

test('without TRUST_PROXY forwarded headers are ignored (unchanged behaviour)', async t => {
  const base = await listen(t, probeApp({}));
  const body = await (await fetch(`${base}/probe`, { headers: { 'X-Forwarded-For': '203.0.113.9', 'X-Forwarded-Proto': 'https' } })).json();
  assert.equal(body.ip, '127.0.0.1');
  assert.equal(body.secure, false);
});

test('behind one proxy the client address and https come from the forwarded headers', async t => {
  const env = { TRUST_PROXY: '1', NODE_ENV: 'production' };
  const base = await listen(t, probeApp(env));
  const response = await fetch(`${base}/probe`, {
    headers: {
      'X-Forwarded-For': '198.51.100.1, 203.0.113.9',
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-Host': 'activities.example.edu',
      Origin: 'https://activities.example.edu'
    }
  });
  const body = await response.json();
  // Only the hop the ingress added is trusted; a client-supplied first entry is not.
  assert.equal(body.ip, '203.0.113.9');
  assert.equal(body.secure, true);
  assert.equal(body.host, 'activities.example.edu');
});

test('server.js applies the TRUST_PROXY setting to the Express app', () => {
  const source = serverSource();
  assert.match(
    source,
    /const trustProxy = httpSecurity\.trustProxySetting\(\);\nif \(trustProxy !== false\) app\.set\('trust proxy', trustProxy\);/
  );
});

test('a self-hosted production opts into search indexing with SITE_INDEXING=allow', async t => {
  const { stageIndexing } = require('../services/security/http-security');
  async function probe(env) {
    const app = express();
    app.use(stageIndexing(env));
    app.get('*', (req, res) => res.send('page'));
    const base = await listen(t, app);
    const robots = await fetch(base + '/robots.txt'),
      page = await fetch(base + '/');
    return { robots: await robots.text(), tag: page.headers.get('x-robots-tag') };
  }
  assert.deepEqual(await probe({ SITE_INDEXING: 'allow' }), { robots: 'page', tag: null });
  for (const SITE_INDEXING of [undefined, '', 'true', 'yes']) {
    const result = await probe({ SITE_INDEXING });
    assert.equal(result.tag, 'noindex, nofollow');
    assert.match(result.robots, /^User-agent: \*\nDisallow: \/\n$/);
  }
});

test('APP_VERSION is the deployment marker for installed apps when it is set', () => {
  const source = serverSource();
  const route = source.slice(
    source.indexOf("app.get('/api/pwa/version'"),
    source.indexOf('});', source.indexOf("app.get('/api/pwa/version'"))
  );
  assert.match(route, /if \(!process\.env\.APP_VERSION && !process\.env\.VERCEL_DEPLOYMENT_ID/, 'no file walk when APP_VERSION is set');
  assert.match(route, /res\.json\(\{\s+version:\s+process\.env\.APP_VERSION \|\|\s+process\.env\.VERCEL_DEPLOYMENT_ID/);
});
