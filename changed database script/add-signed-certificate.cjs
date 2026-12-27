// Adds the MIU certificate with Dr. Mohamed EL Sawy's signature (dean-signature.png), so a new database has it ready.
// It is set as active only when no design is active yet. It is added once: a design that staff delete later does not
// come back, because its signature file keeps its own id and is never deleted.
// Where the design is there already, its icon, number and label are put under each other once. Issued certificates keep their own copy.
const fs = require('node:fs');
const path = require('node:path');
const { miuDesign } = require('../services/graduates/miu-certificate-design');
const { pictureRatio, certificatePdf } = require('../services/graduates/certificate-pdf');
const { readFields, SAMPLE } = require('../client/lib/certificate-layout.mjs');

const NAME = 'MIU certificate, signed',
  SIGNATURE_ID = 'dea25167a7043e0000000001';
const PLACE = { x: 210 / 842, y: 482 / 595, width: 110 / 842 }; // on the signature line

// The same fields with the events and rank stacked, or null when there is nothing to change.
function stacked(fields) {
  const old = fields?.layers?.find(layer => layer.type === 'highlights' && !layer.stacked);
  return old ? { ...fields, layers: fields.layers.map(layer => (layer === old ? { ...old, stacked: true } : layer)) } : null;
}

// keep: a design that is there already stays exactly as staff left it.
async function addSignedCertificate({ CertificateFile, CertificateTemplate, session, keep = false }) {
  const none = { fixed: [], ask: [] };
  const designs = await CertificateTemplate.find({}).session(session).lean();
  const there = designs.find(item => item.fileName.trim().toLowerCase() === NAME.toLowerCase());
  if (there) {
    const fields = !keep && stacked(there.fields);
    if (!fields) return none;
    await CertificateTemplate.updateOne(
      { _id: there._id },
      { $set: { fields, original: stacked(there.original) || there.original || fields } },
      { session }
    );
    return { fixed: [`"${there.fileName}": the icon, number and label of the events and rank are under each other`], ask: [] };
  }
  if (await CertificateFile.findOne({ _id: SIGNATURE_ID }).select('_id').session(session).lean()) return none;

  const design = await miuDesign(),
    signature = fs.readFileSync(path.join(__dirname, 'dean-signature.png')),
    printed = new Map(),
    files = {};
  const save = async (bytes, more) => {
    const [file] = await CertificateFile.create([{ ...more, data: bytes.toString('base64') }], { session });
    printed.set(String(file._id), bytes);
    return String(file._id);
  };
  for (const [name, bytes] of Object.entries(design.pictures)) files[name] = await save(bytes);
  files.signature = await save(signature, { _id: SIGNATURE_ID });
  const layers = [
    ...design.layers,
    { type: 'image', picture: 'signature', title: 'Signature', ratio: await pictureRatio(signature), ...PLACE }
  ];
  const fields = readFields({ layers: layers.map(({ picture, ...layer }) => (picture ? { ...layer, fileId: files[picture] } : layer)) });
  if (!fields) throw new Error('The signed certificate has a part that cannot be placed.');
  await certificatePdf(design.bytes, fields, SAMPLE, printed); // saved only when it can be printed

  const active = !designs.some(item => item.active === true);
  await CertificateTemplate.create(
    [{ fileName: NAME, fileId: await save(design.bytes), page: design.page, fields, original: fields, active }],
    { session }
  );
  return {
    fixed: [`"${NAME}" was added${active ? ' and is the active design' : '. Another design is active, so set it as active on the site'}`],
    ask: []
  };
}

module.exports = { addSignedCertificate, NAME };
