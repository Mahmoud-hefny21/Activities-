// Certificate designs and issued certificates. A certificate keeps its own copy of everything printed on it and of the
// layout and points at its design and picture files, which never change: a new design or a new position never alters it.
const { readFields, defaultFields, layersOf, SAMPLE } = require('../../client/lib/certificate-layout.mjs');
const { designFromUpload, pictureRatio, isPicture, certificatePdf } = require('./certificate-pdf');
const miu = require('./miu-certificate-design');

const fail = (status, message) => Object.assign(new Error(message), { status });
const dayOf = date => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date));
const validId = id => /^[a-f0-9]{24}$/.test(String(id));

function createCertificates({ CertificateFile, CertificateTemplate, GraduateCertificate, inTransaction }) {
  const templateView = ({ _id, fileName, page, fields, active, uploadedBy, createdAt }) => ({ id: String(_id), fileName, page, fields, active: active === true, uploadedBy, createdAt });
  const certificateView = ({ _id, studentName, activityCount, templateName, issuedAt, issuedBy }) => ({ id: String(_id), studentName, activityCount, templateName, issuedAt, issuedBy });
  async function template(filter) {
    const found = await CertificateTemplate.findOne(filter).lean();
    if (!found) throw fail(404, 'This certificate design was not found.');
    return found;
  }
  const byId = id => { if (!validId(id)) throw fail(404, 'This certificate design was not found.'); return template({ _id: id }); };
  async function fileBytes(fileId) {
    const file = await CertificateFile.findOne({ _id: String(fileId) }).lean();
    if (!file) throw fail(404, 'The file of this certificate design is missing.');
    return Buffer.from(file.data, 'base64');
  }
  async function pictureBytes(fileId) {
    const bytes = await fileBytes(fileId);
    if (!isPicture(bytes)) throw fail(404, 'This picture was not found.');
    return bytes;
  }
  // Prints one certificate; it also proves that a layout can be printed.
  async function print(fileId, fields, facts) {
    const pictures = new Map();
    for (const image of layersOf(fields)) if (image.type === 'image' && !pictures.has(image.fileId)) pictures.set(image.fileId, await pictureBytes(image.fileId));
    return certificatePdf(await fileBytes(fileId), fields, facts, pictures);
  }

  // A new design waits until its fields are placed and saved; the active one stays in use meanwhile.
  const addDesign = ({ bytes, page, fields }, fileName, by) => inTransaction(async session => {
    const [file] = await CertificateFile.create([{ data: bytes.toString('base64') }], { session });
    const [created] = await CertificateTemplate.create([{ fileName, fileId: file._id, page, fields, uploadedBy: by }], { session });
    return templateView(created.toObject());
  });

  return {
    templates: async () => (await CertificateTemplate.find({}).sort({ createdAt: -1 }).lean()).map(templateView),
    async upload(bytes, fileName, by) {
      const design = await designFromUpload(bytes);
      return addDesign({ ...design, fields: defaultFields(design.page) }, fileName, by);
    },
    // The pictures of the MIU design become files of their own, so each one is a layer like an uploaded picture.
    async addMiuDesign(by) {
      const { pictures, bytes, page, layers } = await miu.miuDesign(), files = {};
      for (const [name, data] of Object.entries(pictures)) files[name] = String((await CertificateFile.create({ data: data.toString('base64') }))._id);
      return addDesign({ bytes, page, fields: readFields({ layers: layers.map(({ picture, ...layer }) => picture ? { ...layer, fileId: files[picture] } : layer) }) }, miu.NAME, by);
    },
    async activate(id, input) {
      const fields = readFields(input), { _id, fileId } = await byId(id);
      if (!fields) throw fail(400, 'Check the text, position, size and colour of everything on the certificate.');
      await print(fileId, fields, SAMPLE);
      await inTransaction(async session => {
        await CertificateTemplate.updateMany({ active: true }, { $set: { active: false } }, { session });
        await CertificateTemplate.updateOne({ _id }, { $set: { active: true, fields } }, { session, runValidators: true });
      });
      return templateView(await byId(id));
    },
    // A picture for a template. It stays a separate file, so replacing or deleting it never changes the design or an issued certificate.
    async uploadPicture(bytes) {
      const ratio = await pictureRatio(bytes), file = await CertificateFile.create({ data: bytes.toString('base64') });
      return { fileId: String(file._id), ratio };
    },
    async pictureFile(id) { if (!validId(id)) throw fail(404, 'This picture was not found.'); return pictureBytes(id); },
    designFile: async id => fileBytes((await byId(id)).fileId),
    async preview(facts) {
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      return print(active.fileId, active.fields, { ...facts, date: dayOf(new Date()) });
    },
    async issue(graduate, facts, by) {
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      const { name, count, ...more } = facts, issuedAt = new Date();
      await print(active.fileId, active.fields, { ...facts, date: dayOf(issuedAt) }); // saved only when it can be printed
      const created = await GraduateCertificate.create({ graduateId: graduate._id, fileId: active.fileId, templateName: active.fileName, studentName: name,
        activityCount: count, facts: more, issuedAt, issuedBy: by, fields: active.fields });
      return certificateView(created.toObject());
    },
    issued: async graduate => (await GraduateCertificate.find({ graduateId: String(graduate._id) }).sort({ issuedAt: -1 }).lean()).map(certificateView),
    async certificateFile(id) {
      const certificate = validId(id) && await GraduateCertificate.findOne({ _id: id }).lean();
      if (!certificate) throw fail(404, 'This certificate was not found.');
      return { name: certificate.studentName, bytes: await print(certificate.fileId, certificate.fields, { ...certificate.facts, name: certificate.studentName, count: certificate.activityCount, date: dayOf(certificate.issuedAt) }) };
    }
  };
}

module.exports = { createCertificates };
