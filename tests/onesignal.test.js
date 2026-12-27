const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { ONESIGNAL_API_URL, OneSignalApiError, claimOneSignalDispatch, sendOneSignalPush } = require('../services/platform/onesignal');

const baseMessage = {
  appId: '123e4567-e89b-42d3-a456-426614174000',
  apiKey: 'server-only-secret',
  externalId: 'student-object-id',
  title: 'MIU Activities',
  message: 'Your club application status has been updated.',
  url: 'https://clubs.example/?myForms=1'
};

test('sends only to the authenticated external ID and keeps the REST key out of the body', async () => {
  let request;
  const result = await sendOneSignalPush({
    ...baseMessage,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200, json: async () => ({ id: 'message-id' }) };
    }
  });

  assert.equal(request.url, ONESIGNAL_API_URL);
  assert.equal(request.options.headers.Authorization, 'Key server-only-secret');
  const body = JSON.parse(request.options.body);
  assert.deepEqual(body.include_aliases, { external_id: ['student-object-id'] });
  assert.equal(body.target_channel, 'push');
  assert.equal(body.url, baseMessage.url);
  assert.equal(JSON.stringify(body).includes(baseMessage.apiKey), false);
  assert.deepEqual(result, { messageId: 'message-id' });
});

test('supports a bounded broadcast to an explicit external-ID audience', async () => {
  let requestBody;
  await sendOneSignalPush({
    ...baseMessage,
    externalIds: ['student-1', 'student-2'],
    fetchImpl: async (_url, options) => {
      requestBody = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ id: 'broadcast-id' }) };
    }
  });
  assert.deepEqual(requestBody.include_aliases, { external_id: ['student-1', 'student-2'] });
  await assert.rejects(
    sendOneSignalPush({
      ...baseMessage,
      externalIds: Array.from({ length: 20001 }, (_, index) => `student-${index}`),
      fetchImpl: async () => {
        throw new Error('should not send');
      }
    }),
    /ONESIGNAL_INVALID_RECIPIENTS/
  );
});

test('records that a dispatch event can be claimed only once', async () => {
  const claimedKeys = new Set();
  const insert = async key => {
    if (claimedKeys.has(key)) throw Object.assign(new Error('duplicate'), { code: 11000 });
    claimedKeys.add(key);
  };
  assert.equal(await claimOneSignalDispatch('application-accepted:45', insert), true);
  assert.equal(await claimOneSignalDispatch('application-accepted:45', insert), false);
  assert.equal(claimedKeys.size, 1);
});

test('surfaces provider rate limits without leaking response details', async () => {
  await assert.rejects(
    sendOneSignalPush({
      ...baseMessage,
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ errors: ['Too many requests'] }) })
    }),
    error => error instanceof OneSignalApiError && error.status === 429 && !error.message.includes('Too many requests')
  );
});

test('does not make a provider request when configuration is missing', async () => {
  let called = false;
  await assert.rejects(
    sendOneSignalPush({
      ...baseMessage,
      apiKey: '',
      fetchImpl: async () => {
        called = true;
      }
    }),
    /ONESIGNAL_NOT_CONFIGURED/
  );
  assert.equal(called, false);
});

test('keeps identity lookup behind account authentication and exposes no client-callable push dispatch route', () => {
  const serverSource = require('./helpers/server-source').serverSource();
  assert.match(serverSource, /const club = await getClubAccountFromRequest\(req(?:, res)?\)/);
  assert.match(serverSource, /if \(!student\) return res.status\(401\)/);
  assert.match(serverSource, /dispatchPublishedContentNotifications\(\{/);
  assert.match(fs.readFileSync(require.resolve('../services/content/university-content-admin'), 'utf8'), /source: 'university'/);
  assert.match(serverSource, /app\.patch\('\/api\/applications\/:id\/status',\s*requireClubAuth/);
  assert.match(serverSource, /async function dispatchSpeakerRequestStatusPush\(request\)/);
  assert.match(serverSource, /request\?\.requesterType !== 'student'/);
  assert.match(serverSource, /Changes were requested to your speaker request/);
  assert.equal([...serverSource.matchAll(/await dispatchSpeakerRequestStatusPush\(record\)/g)].length, 1);
  assert.match(serverSource, /app\.use\('\/api\/admin',\s*requireAdmin\)/);
  assert.doesNotMatch(serverSource, /app\.(?:post|put|patch|delete)\('\/api\/notifications\/(?:dispatch|send)/);
});

test('published content push can target every subscribed device', async () => {
  let body;
  const fetchImpl = async (_url, options) => {
    body = JSON.parse(options.body);
    return { ok: true, json: async () => ({ id: 'all-1' }) };
  };
  const { externalId, ...message } = baseMessage;
  const result = await sendOneSignalPush({ ...message, allSubscribers: true, fetchImpl });
  assert.equal(result.messageId, 'all-1');
  assert.deepEqual(body.included_segments, ['Total Subscriptions']);
  assert.equal(body.include_aliases, undefined);
});

test('the push of a request goes to staff accounts and the administrator, once', async () => {
  const { createWorkflowPusher } = require('../services/workflow/content-request-notifications');
  const claimed = new Set(),
    sent = [];
  const push = createWorkflowPusher({
    getAdminEmail: () => 'Admin@miuegypt.edu.eg',
    env: { ONESIGNAL_APP_ID: 'a', ONESIGNAL_REST_API_KEY: 'k', ONESIGNAL_SITE_URL: 'https://clubs.example' },
    ClubAccount: {
      find: filter => ({
        select: () => ({ lean: async () => filter.email.$in.filter(email => email.startsWith('pr')).map(email => ({ _id: email })) })
      })
    },
    NotificationDispatch: {
      create: async ({ eventKey }) => {
        if (claimed.has(eventKey)) throw Object.assign(new Error('duplicate'), { code: 11000 });
        claimed.add(eventKey);
      },
      updateOne: async () => {}
    },
    send: async message => {
      sent.push(message);
      return { messageId: 'id' };
    }
  });
  const notice = {
    eventKey: 'content:1:1',
    title: 'Rawi: Walk',
    message: 'Approved. Waiting for PR.',
    link: '/pages/workflow.html?kind=content&id=1',
    emails: ['pr@miuegypt.edu.eg', 'admin@miuegypt.edu.eg', 'guest@example.test']
  };
  await push(notice);
  await push(notice);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://clubs.example/pages/workflow.html?kind=content&id=1');
  assert.equal(sent[0].externalIds.length, 2);
  assert.equal(sent[0].externalIds[0], 'club-account:pr@miuegypt.edu.eg');
  assert.match(sent[0].externalIds[1], /^admin-account:[a-f0-9]{64}$/);
});
