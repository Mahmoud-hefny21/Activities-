// The database script adds the certificate with the Dean's signature once, and never takes over a design staff chose.
const test = require('node:test');
const assert = require('node:assert/strict');
const { addSignedCertificate, NAME } = require('../changed database script/add-signed-certificate.cjs');
const { createCertificates } = require('../services/graduates/certificates');

let ids = 0;
function store(rows = []) {
  const query = value => {
    const chain = { select: () => chain, session: () => chain, sort: () => chain, lean: async () => structuredClone(value()) };
    return chain;
  };
  const find = filter => rows.filter(row => Object.entries(filter).every(([key, want]) => String(row[key]) === String(want)));
  const add = data => {
    const row = { _id: (++ids).toString(16).padStart(24, '0'), ...data };
    rows.push(row);
    return row;
  };
  return {
    rows,
    find: filter => query(() => find(filter)),
    findOne: filter => query(() => find(filter)[0] || null),
    updateOne: async (filter, { $set }, { session }) => {
      assert.equal(session, 'session');
      Object.assign(find(filter)[0], $set);
    },
    create: async (data, { session }) => {
      assert.equal(session, 'session');
      return data.map(add);
    }
  };
}
const database = designs => ({ CertificateFile: store(), CertificateTemplate: store(designs), session: 'session' });

test('a new database gets the signed certificate, active and ready to print', async () => {
  const models = database();
  assert.match((await addSignedCertificate(models)).fixed[0], /active design/);
  const [design] = models.CertificateTemplate.rows;
  assert.equal(design.fileName, NAME);
  assert.equal(design.active, true);
  assert.equal(design.fields.layers.filter(layer => layer.title === 'Signature').length, 1);
  const bytes = await createCertificates(models).preview({
    name: process.env.SIGNED_CERTIFICATE_NAME || 'Nour Hassan',
    faculty: 'Faculty of Computer Science',
    count: 3,
    organized: 1,
    rank: 1
  });
  assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
  if (process.env.SIGNED_CERTIFICATE_PDF) require('node:fs').writeFileSync(process.env.SIGNED_CERTIFICATE_PDF, bytes);
});

test('it is added once, also after staff deleted it', async () => {
  const models = database();
  await addSignedCertificate(models);
  const files = models.CertificateFile.rows.length;
  assert.deepEqual((await addSignedCertificate(models)).fixed, []);
  models.CertificateTemplate.rows.length = 0;
  assert.deepEqual((await addSignedCertificate(models)).fixed, []);
  assert.equal(models.CertificateFile.rows.length, files);
});

test('a design in use stays in use, and a signed one that is already there is not doubled', async () => {
  const other = database([{ fileName: 'Our own', active: true }]);
  await addSignedCertificate(other);
  assert.deepEqual(
    other.CertificateTemplate.rows.map(row => [row.fileName, row.active]),
    [
      ['Our own', true],
      [NAME, false]
    ]
  );
  const layers = [
      { type: 'name', x: 0.2 },
      { type: 'highlights', x: 0.4, size: 30 }
    ],
    there = database([{ _id: 'd', fileName: NAME, active: true, fields: { layers }, original: { layers } }]);
  assert.match((await addSignedCertificate(there)).fixed[0], /under each other/);
  const wanted = { layers: [layers[0], { ...layers[1], stacked: true }] };
  assert.deepEqual(
    [there.CertificateTemplate.rows[0].fields, there.CertificateTemplate.rows[0].original],
    [wanted, wanted],
    'nothing else moves'
  );
  assert.deepEqual((await addSignedCertificate(there)).fixed, [], 'only once');
  assert.equal(there.CertificateFile.rows.length, 0);
});
