const test = require('node:test');
const assert = require('node:assert/strict');
const {
  verifyGoogleStudentCredential,
  decideGoogleAccount,
  decideGoogleLink,
  googleCsrfMatches,
  safeReturnPath
} = require('../services/accounts/google-auth');

const baseClaims = {
  sub: 'google-subject-123',
  email: 'student@miuegypt.edu.eg',
  email_verified: true,
  hd: 'miuegypt.edu.eg',
  name: 'MIU Student',
  nonce: 'nonce-value',
  iat: Math.floor(Date.now() / 1000)
};

function verifierFor(claims) {
  return {
    verifyIdToken: async ({ idToken, audience }) => {
      assert.equal(idToken, 'signed-google-token');
      assert.equal(audience, 'web-client-id');
      return { getPayload: () => claims };
    }
  };
}

test('verified MIU identity is returned using the stable Google subject', async () => {
  const identity = await verifyGoogleStudentCredential({
    credential: 'signed-google-token',
    expectedNonce: 'nonce-value',
    clientId: 'web-client-id',
    client: verifierFor(baseClaims)
  });
  assert.deepEqual(identity, { googleSub: 'google-subject-123', email: 'student@miuegypt.edu.eg', name: 'MIU Student' });
});

test('invalid Google credentials, wrong nonce, unverified email and non-MIU identities are rejected', async () => {
  const rejects = async (claims, expectedNonce = 'nonce-value') =>
    assert.rejects(
      verifyGoogleStudentCredential({
        credential: 'signed-google-token',
        expectedNonce,
        clientId: 'web-client-id',
        client: verifierFor(claims)
      })
    );
  await assert.rejects(
    verifyGoogleStudentCredential({
      credential: 'bad',
      expectedNonce: 'nonce-value',
      clientId: 'web-client-id',
      client: {
        verifyIdToken: async () => {
          throw new Error('bad token');
        }
      }
    }),
    /GOOGLE_CREDENTIAL_INVALID/
  );
  await rejects({ ...baseClaims, nonce: 'attacker-nonce' });
  await rejects({ ...baseClaims, email_verified: false });
  await rejects({ ...baseClaims, hd: 'gmail.com', email: 'student@gmail.com' });
  await rejects({ ...baseClaims, email: 'student@miuegypt.edu.eg', hd: undefined });
  await rejects({ ...baseClaims, sub: '' });
});

test('Google verification identifies safe failure categories for actionable sign-in feedback', async () => {
  const verify = claims =>
    verifyGoogleStudentCredential({
      credential: 'signed-google-token',
      expectedNonce: 'nonce-value',
      clientId: 'web-client-id',
      client: verifierFor(claims)
    });
  await assert.rejects(
    verify({ ...baseClaims, nonce: 'old-nonce' }),
    error => error.message === 'GOOGLE_ACCOUNT_NOT_ALLOWED' && error.reason === 'nonce_mismatch'
  );
  await assert.rejects(
    verify({ ...baseClaims, hd: 'gmail.com', email: 'student@gmail.com' }),
    error => error.reason === 'miu_domain_mismatch'
  );
  await assert.rejects(verify({ ...baseClaims, email_verified: false }), error => error.reason === 'email_unverified');
  await assert.rejects(
    verifyGoogleStudentCredential({
      credential: 'signed-google-token',
      expectedNonce: 'nonce-value',
      clientId: 'web-client-id',
      client: {
        verifyIdToken: async () => {
          throw new Error('audience mismatch');
        }
      }
    }),
    error => error.message === 'GOOGLE_CREDENTIAL_INVALID' && error.reason === 'token_rejected'
  );
});

test('existing Google subjects sign in; an account with a password needs an explicit link, one nobody owns yet is claimed', () => {
  const linked = { email: 'student@miuegypt.edu.eg', googleSub: 'google-subject-123' };
  assert.deepEqual(decideGoogleAccount({ accountBySubject: linked, accountByEmail: null }), { action: 'sign_in', account: linked });
  for (const owned of [
    { email: linked.email, passwordHash: 'hash' },
    { email: linked.email, googleSub: 'someone-else' }
  ]) {
    assert.deepEqual(decideGoogleAccount({ accountBySubject: null, accountByEmail: owned }), {
      action: 'explicit_link_required',
      account: owned
    });
  }
  const listed = { email: linked.email, passwordHash: '' };
  assert.deepEqual(decideGoogleAccount({ accountBySubject: null, accountByEmail: listed }), { action: 'claim', account: listed });
  assert.deepEqual(decideGoogleAccount({ accountBySubject: null, accountByEmail: null }), { action: 'create' });
});

test('linking requires a signed-in matching email and rejects subject collisions or replacing a link', () => {
  const base = { accountEmail: 'student@miuegypt.edu.eg', googleEmail: 'student@miuegypt.edu.eg', requestedGoogleSub: 'subject-a' };
  assert.equal(decideGoogleLink(base), 'link');
  assert.equal(decideGoogleLink({ ...base, googleEmail: 'someone@miuegypt.edu.eg' }), 'email_mismatch');
  assert.equal(decideGoogleLink({ ...base, subjectOwnerEmail: 'other@miuegypt.edu.eg' }), 'subject_in_use');
  assert.equal(decideGoogleLink({ ...base, currentGoogleSub: 'subject-b' }), 'different_google_account_linked');
  assert.equal(decideGoogleLink({ ...base, currentGoogleSub: 'subject-a', subjectOwnerEmail: base.accountEmail }), 'link');
});

test('full-page Google sign-in needs the g_csrf_token cookie and field to match', () => {
  assert.equal(googleCsrfMatches('abc123', 'abc123'), true);
  for (const [cookie, body] of [
    ['abc123', 'abc124'],
    ['', ''],
    ['abc123', ''],
    ['', 'abc123'],
    [undefined, 'abc123'],
    ['abc123', ['abc123']],
    ['x'.repeat(600), 'x'.repeat(600)]
  ]) {
    assert.equal(googleCsrfMatches(cookie, body), false);
  }
});

test('the return target after Google sign-in stays on this site', () => {
  assert.equal(safeReturnPath('/pages/events.html?id=4#top'), '/pages/events.html?id=4#top');
  assert.equal(safeReturnPath('/'), '/');
  for (const target of [
    'https://attacker.example/',
    '//attacker.example/x',
    '/\\attacker.example',
    '/.//attacker.example/x',
    '/x/..//attacker.example',
    'javascript:alert(1)',
    'pages/events.html',
    '/a\nb',
    '',
    undefined,
    '/' + 'a'.repeat(600)
  ]) {
    assert.equal(safeReturnPath(target), '/', String(target));
  }
});
