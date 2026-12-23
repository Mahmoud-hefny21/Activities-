// Certificate designs and issued certificates. A certificate keeps its own copy of the printed name, number and
// field positions and points at its design file, which never changes: a new design or a new position never alters it.
const { readFields, defaultFields } = require('../../client/lib/certificate-layout.mjs');
const { designFromUpload, certificatePdf } = require('./certificate-pdf');

const fail = (status, message) => Object.assign(new Error(message), { status });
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

  return {
    templates: async () => (await CertificateTemplate.find({}).sort({ createdAt: -1 }).lean()).map(templateView),
    // A new design waits until its fields are placed and saved; the active one stays in use meanwhile.
    async upload(bytes, fileName, by) {
      const design = await designFromUpload(bytes);
      return inTransaction(async session => {
        const [file] = await CertificateFile.create([{ data: design.bytes.toString('base64') }], { session });
        const [created] = await CertificateTemplate.create([{ fileName, fileId: file._id, page: design.page, fields: defaultFields(design.page), uploadedBy: by }], { session });
        return templateView(created.toObject());
      });
    },
    async activate(id, input) {
      const fields = readFields(input), { _id } = await byId(id);
      if (!fields) throw fail(400, 'Check the position, size and colour of both fields.');
      await inTransaction(async session => {
        await CertificateTemplate.updateMany({ active: true }, { $set: { active: false } }, { session });
        await CertificateTemplate.updateOne({ _id }, { $set: { active: true, fields } }, { session, runValidators: true });
      });
      return templateView(await byId(id));
    },
    designFile: async id => fileBytes((await byId(id)).fileId),
    async preview(facts) {
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      return certificatePdf(await fileBytes(active.fileId), active.fields, facts);
    },
    async issue(graduate, facts, by) {
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      await certificatePdf(await fileBytes(active.fileId), active.fields, facts); // saved only when it can be printed
      const created = await GraduateCertificate.create({ graduateId: graduate._id, fileId: active.fileId, templateName: active.fileName, studentName: facts.name,
        activityCount: facts.count, issuedAt: new Date(), issuedBy: by, fields: active.fields });
      return certificateView(created.toObject());
    },
    issued: async graduate => (await GraduateCertificate.find({ graduateId: String(graduate._id) }).sort({ issuedAt: -1 }).lean()).map(certificateView),
    async certificateFile(id) {
      const certificate = validId(id) && await GraduateCertificate.findOne({ _id: id }).lean();
      if (!certificate) throw fail(404, 'This certificate was not found.');
      return { name: certificate.studentName, bytes: await certificatePdf(await fileBytes(certificate.fileId), certificate.fields, { name: certificate.studentName, count: certificate.activityCount }) };
    }
  };
}

module.exports = { createCertificates };
