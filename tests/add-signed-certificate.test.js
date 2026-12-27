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
    deleteOne: async (filter, { session }) => {
      assert.equal(session, 'session');
      for (const row of find(filter)) rows.splice(rows.indexOf(row), 1);
    },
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
const database = designs => ({
  CertificateFile: store(),
  CertificateTemplate: store(designs),
  GraduateCertificate: store(),
  session: 'session'
});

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

test("the Dean's new signature replaces the first one in the designs, and never on issued certificates", async () => {
  const FIRST = 'dea25167a7043e0000000001',
    signature = { type: 'image', title: 'Signature', fileId: FIRST, x: 0.3, y: 482 / 595, width: 0.2, ratio: 0.58 },
    fields = { layers: [{ type: 'name', x: 0.2 }, signature] };
  for (const issued of [false, true]) {
    const models = database([{ _id: 'd', fileName: NAME, active: true, fields, original: fields }]);
    models.CertificateFile.rows.push({ _id: FIRST, data: 'first' });
    if (issued) models.GraduateCertificate.rows.push({ _id: 'c', fields });
    assert.match((await addSignedCertificate({ ...models, keep: true })).fixed[0], /new signature/);
    const [design] = models.CertificateTemplate.rows,
      [name, changed] = design.fields.layers;
    assert.deepEqual(design.original, design.fields);
    assert.deepEqual(name, fields.layers[0], 'nothing else moves');
    assert.ok(Math.abs(changed.x - (0.3 - 5 / 842)) < 1e-9, 'it stays where staff had moved it');
    assert.ok(models.CertificateFile.rows.some(row => row._id === changed.fileId && row.data !== 'first'));
    assert.equal(
      models.CertificateFile.rows.some(row => row._id === FIRST),
      issued,
      'the first one stays only for issued certificates'
    );
    assert.deepEqual(models.GraduateCertificate.rows, issued ? [{ _id: 'c', fields }] : []);
    assert.deepEqual((await addSignedCertificate({ ...models, keep: true })).fixed, [], 'only once');
  }
});
