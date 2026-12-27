const test = require('node:test');
const assert = require('node:assert/strict');
const { createEmailGreeting, greetsAlready } = require('../services/platform/email-greeting');
const { emailContent } = require('../services/platform/email-design');

const query = value => {
  const chain = { select: () => chain, lean: async () => value };
  return chain;
};
test('an email greets its recipient by name, from the student account or the club officers', async () => {
  const greeting = createEmailGreeting({
    StudentAccount: { findOne: ({ email }) => query(email === 'sara@example.test' ? { name: ' Sara  Ali ' } : null) },
    Club: {
      find: () =>
        query([
          {},
          {
            officers: {
              president: { name: '', email: 'nobody@example.test' },
              supervisor: { name: 'Dr. Mona', email: 'Mona@example.test' }
            }
          }
        ])
    }
  });
  assert.equal(await greeting('Sara@example.test'), 'Dear Sara Ali,');
  assert.equal(await greeting('mona@example.test'), 'Dear Dr. Mona,');
  assert.equal(await greeting('nobody@example.test'), undefined);
  const broken = createEmailGreeting({
    StudentAccount: {
      findOne: () => {
        throw new Error('down');
      }
    },
    Club: {}
  });
  assert.equal(await broken('sara@example.test'), undefined);
});
test('a message that greets by itself is not greeted twice, and the greeting is a line of its own', () => {
  for (const message of ['Dear all,\nHi', 'Hello Sara', 'السلام عليكم', 'أهلا بيكم']) assert.equal(greetsAlready(message), true, message);
  for (const message of ['The meeting is at 10.', 'History club meets today', 'الاجتماع الساعة ١٠'])
    assert.equal(greetsAlready(message), false, message);
  const { html } = emailContent({ title: 'x', greeting: 'Dear <b>,', message: 'الاجتماع' });
  assert.match(html, /<td dir="auto"[^>]*>Dear &lt;b&gt;,<\/td>/);
  assert.match(html, /<td dir="auto"[^>]*>الاجتماع<\/td>/);
});
