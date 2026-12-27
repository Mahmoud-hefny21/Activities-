// Adds the MIU certificate with Dr. Mohamed EL Sawy's signature (dean-signature.png), so a new database has it ready.
// It is set as active only when no design is active yet. It is added once: a design that staff delete later does not
// come back, because its signature file keeps its own id and is never deleted.
// A design with the Dean's first signature gets the new one, also on a deployment (asked by the owner on 2026-12-27). The first one is
// deleted when no issued certificate prints it.
// Where the design is there already, its icon, number and label are put under each other once. Issued certificates keep their own copy.
const fs = require('node:fs');
const path = require('node:path');
const { miuDesign } = require('../services/graduates/miu-certificate-design');
const { pictureRatio, certificatePdf } = require('../services/graduates/certificate-pdf');
const { readFields, SAMPLE } = require('../client/lib/certificate-layout.mjs');

const NAME = 'MIU certificate, signed',
  FIRST_ID = 'dea25167a7043e0000000001',
  SIGNATURE_ID = 'dea25167a7043e0000000002';
const FIRST_PLACE = { x: 210 / 842, y: 482 / 595, width: 110 / 842 },
  PLACE = { x: 205 / 842, y: 477.5 / 595, width: 87 / 842 }; // on the signature line

// The same fields with the events and rank stacked, or null when there is nothing to change.
function stacked(fields) {
  const old = fields?.layers?.find(layer => layer.type === 'highlights' && !layer.stacked);
  return old ? { ...fields, layers: fields.layers.map(layer => (layer === old ? { ...old, stacked: true } : layer)) } : null;
}

// The same fields with the new signature, moved as much as staff had moved the first one.
const resigned = (fields, ratio) =>
  fields?.layers && {
    ...fields,
    layers: fields.layers.map(layer =>
      layer.fileId === FIRST_ID
        ? {
            ...layer,
            fileId: SIGNATURE_ID,
            ratio,
            x: layer.x + PLACE.x - FIRST_PLACE.x,
            y: layer.y + PLACE.y - FIRST_PLACE.y,
            width: (layer.width * PLACE.width) / FIRST_PLACE.width
          }
        : layer
    )
  };

async function replaceFirstSignature({ CertificateFile, CertificateTemplate, GraduateCertificate, session }) {
  const file = id => CertificateFile.findOne({ _id: id }).select('_id').session(session).lean();
  if (!(await file(FIRST_ID))) return [];
  const signature = fs.readFileSync(path.join(__dirname, 'dean-signature.png')),
    ratio = await pictureRatio(signature),
    prints = ({ fields, original }) => JSON.stringify([fields, original]).includes(FIRST_ID),
    fixed = [];
  if (!(await file(SIGNATURE_ID))) await CertificateFile.create([{ _id: SIGNATURE_ID, data: signature.toString('base64') }], { session });
  for (const design of (await CertificateTemplate.find({}).session(session).lean()).filter(prints)) {
    const { _id, fileName, fields, original } = design;
    await CertificateTemplate.updateOne(
      { _id },
      { $set: { fields: resigned(fields, ratio), original: resigned(original || fields, ratio) } },
      { session }
    );
    fixed.push(`"${fileName}" has the Dean's new signature`);
  }
  if (!(await GraduateCertificate.find({}).select('fields').session(session).lean()).some(prints)) {
    await CertificateFile.deleteOne({ _id: FIRST_ID }, { session });
    fixed.push("the Dean's first signature was deleted: no issued certificate prints it");
  }
  return fixed;
}

// keep: a design that is there already stays exactly as staff left it.
async function addSignedCertificate({ CertificateFile, CertificateTemplate, GraduateCertificate, session, keep = false }) {
  const signed = { fixed: await replaceFirstSignature({ CertificateFile, CertificateTemplate, GraduateCertificate, session }), ask: [] };
  const designs = await CertificateTemplate.find({}).session(session).lean();
  const there = designs.find(item => item.fileName.trim().toLowerCase() === NAME.toLowerCase());
  if (there) {
    const fields = !keep && stacked(there.fields);
    if (!fields) return signed;
    await CertificateTemplate.updateOne(
      { _id: there._id },
      { $set: { fields, original: stacked(there.original) || there.original || fields } },
      { session }
    );
    return {
      fixed: [...signed.fixed, `"${there.fileName}": the icon, number and label of the events and rank are under each other`],
      ask: []
    };
  }
  if (await CertificateFile.findOne({ _id: SIGNATURE_ID }).select('_id').session(session).lean()) return signed;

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
