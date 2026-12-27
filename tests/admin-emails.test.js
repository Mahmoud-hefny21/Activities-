const test = require('node:test');
const assert = require('node:assert/strict');
const { createEmailTemplates, emailInTemplate } = require('../services/platform/admin-emails');

function store() {
  let rows = [{ key: 'homepage', title: 'x', subtitle: 'y' }];
  const lean = value => ({ lean: async () => structuredClone(value) });
  return {
    find: filter => lean(rows.filter(row => row.subtitle === filter.subtitle)),
    findOne: filter => lean(rows.find(row => row.key === filter.key) || null),
    create: async row => {
      rows.push(row);
    },
    deleteOne: async ({ key }) => {
      const before = rows.length;
      rows = rows.filter(row => row.key !== key);
      return { deletedCount: before - rows.length };
    }
  };
}
const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a00', 'hex').toString('base64');

test('templates are saved, listed without their content, and deleted', async () => {
  const templates = createEmailTemplates({ SiteSetting: store() });
  const saved = await templates.save({ name: ' My  design ', kind: 'image', content: png });
  assert.deepEqual(await templates.list(), [{ id: saved.id, name: 'My design', kind: 'image' }]);
  assert.equal((await templates.get(saved.id)).content, png);
  assert.equal(await templates.remove(saved.id), true);
  assert.equal(await templates.remove(saved.id), false);
  assert.equal(await templates.get(saved.id), null);
});
test('a file that is not a safe email design is refused', async () => {
  const templates = createEmailTemplates({ SiteSetting: store() });
  for (const [kind, content, why] of [
    ['html', '<p>No place</p>', /\{\{message\}\}/],
    ['html', '{{message}}<script>1</script>', /scripts/],
    ['html', '{{message}}<img src=x onerror=alert(1)>', /scripts/],
    ['html', '{{message}}' + 'a'.repeat(100 * 1024), /too large/],
    ['image', 'data:image/png;base64,' + Buffer.from('<svg>').toString('base64'), /PNG or JPG/],
    ['image', 'data:image/svg+xml;base64,AAAA', /PNG or JPG/],
    ['zip', 'x', /picture or an HTML/]
  ]) {
    await assert.rejects(templates.save({ name: 'a', kind, content }), error => error.status === 422 && why.test(error.message));
  }
  for (let i = 0; i < 20; i++) await templates.save({ name: 'n' + i, kind: 'image', content: png });
  await assert.rejects(templates.save({ name: 'x', kind: 'image', content: png }), /20 is the most/);
});
test('a picture template travels inside the email, in place of the logo', async () => {
  const email = await emailInTemplate({ kind: 'image', content: png }, { title: 'T', greeting: 'Dear Sara,', message: 'Text' });
  assert.match(email.html, /src="cid:template"/);
  assert.doesNotMatch(email.html, /miu-logo/);
  assert.match(email.html, /Dear Sara,/);
  assert.equal(email.attachments[0].cid, 'template');
  assert.equal(email.attachments[0].content.subarray(1, 4).toString(), 'PNG');
  assert.match((await emailInTemplate(null, { title: 'T', message: 'Text' })).html, /miu-logo/);
});
