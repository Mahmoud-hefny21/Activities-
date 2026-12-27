// Certificate designs and issued certificates. A certificate keeps its own copy of everything printed on it and of the
// layout and points at its design and picture files, which never change: a new design or a new position never alters it.
const { AUTOMATIC, readFields, defaultFields, layersOf, SAMPLE, SIZE } = require('../../client/lib/certificate-layout.mjs');
const { designFromUpload, pictureRatio, isPicture, certificatePdf } = require('./certificate-pdf');
const miu = require('./miu-certificate-design');

const { fail } = require('../platform/helpers');
const dayOf = date =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date));
const isAutomatic = layer => Object.hasOwn(AUTOMATIC, layer.type);
const validId = id => /^[a-f0-9]{24}$/.test(String(id));

function createCertificates({ CertificateFile, CertificateTemplate, GraduateCertificate, inTransaction }) {
  const templateView = ({ _id, fileName, page, fields, original = fields, active, uploadedBy, createdAt }) => ({
    id: String(_id),
    fileName,
    page,
    fields,
    original,
    active: active === true,
    uploadedBy,
    createdAt
  });
  const certificateView = ({ _id, studentName, activityCount, templateName, issuedAt, issuedBy }) => ({
    id: String(_id),
    studentName,
    activityCount,
    templateName,
    issuedAt,
    issuedBy
  });
  async function template(filter) {
    const found = await CertificateTemplate.findOne(filter).lean();
    if (!found) throw fail(404, 'This certificate design was not found.');
    return found;
  }
  const byId = id => {
    if (!validId(id)) throw fail(404, 'This certificate design was not found.');
    return template({ _id: id });
  };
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
    for (const image of layersOf(fields))
      if (image.type === 'image' && !pictures.has(image.fileId)) pictures.set(image.fileId, await pictureBytes(image.fileId));
    return certificatePdf(await fileBytes(fileId), fields, facts, pictures);
  }

  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // Two designs with one name could not be told apart in the list, so the second gets a number.
  async function freeName(name) {
    const taken = await CertificateTemplate.find({}).select('fileName').lean();
    let free = name;
    for (let number = 2; taken.some(item => sameName(item.fileName, free)); number++) free = `${name.slice(0, 190)} (${number})`;
    return free;
  }
  // A new design waits until its fields are placed and saved; the active one stays in use meanwhile.
  const addDesign = ({ bytes, page, fields }, fileName, by) =>
    inTransaction(async session => {
      const name = await freeName(fileName);
      const [file] = await CertificateFile.create([{ data: bytes.toString('base64') }], { session });
      const [created] = await CertificateTemplate.create(
        [{ fileName: name, fileId: file._id, page, fields, original: fields, uploadedBy: by }],
        { session }
      );
      return templateView(created.toObject());
    });

  return {
    templates: async () => (await CertificateTemplate.find({}).sort({ createdAt: -1 }).lean()).map(templateView),
    // from: the template this file is the signed copy of. The student's own facts are printed on it where they were.
    async upload(bytes, fileName, by, from) {
      if (!from) {
        const design = await designFromUpload(bytes);
        return addDesign({ ...design, fields: defaultFields(design.page) }, fileName, by);
      }
      const original = await byId(from),
        design = await designFromUpload(bytes, original.page.width),
        scale = design.page.width / original.page.width;
      if (design.page.width > design.page.height !== original.page.width > original.page.height)
        throw fail(422, 'The signed copy is turned to its side. Rotate it and upload it again.');
      const layers = layersOf(original.fields)
        .filter(isAutomatic)
        .map(layer => ({ ...layer, size: Math.min(SIZE.max, Math.max(SIZE.min, layer.size * scale)) }));
      return addDesign({ ...design, fields: { layers } }, fileName, by);
    },
    // The template without the student's facts, to print or sign it.
    async blank(id) {
      const { fileId, fileName, fields } = await byId(id);
      return { name: fileName, bytes: await print(fileId, { layers: layersOf(fields).filter(layer => !isAutomatic(layer)) }, SAMPLE) };
    },
    // The pictures of the MIU design become files of their own, so each one is a layer like an uploaded picture.
    async addMiuDesign(by) {
      const { pictures, bytes, page, layers } = await miu.miuDesign(),
        files = {};
      for (const [name, data] of Object.entries(pictures))
        files[name] = String((await CertificateFile.create({ data: data.toString('base64') }))._id);
      return addDesign(
        {
          bytes,
          page,
          fields: readFields({ layers: layers.map(({ picture, ...layer }) => (picture ? { ...layer, fileId: files[picture] } : layer)) })
        },
        miu.NAME,
        by
      );
    },
    async activate(id, input) {
      const fields = readFields(input),
        { _id, fileId } = await byId(id);
      if (!fields) throw fail(400, 'Check the text, position, size and color of everything on the certificate.');
      await print(fileId, fields, SAMPLE);
      await inTransaction(async session => {
        await CertificateTemplate.updateMany({ active: true }, { $set: { active: false } }, { session });
        await CertificateTemplate.updateOne({ _id }, { $set: { active: true, fields } }, { session, runValidators: true });
      });
      return templateView(await byId(id));
    },
    async rename(id, input) {
      const { _id } = await byId(id),
        fileName = String(input || '')
          .replace(/[\u0000-\u001f]/g, ' ')
          .trim()
          .slice(0, 200);
      if (!fileName) throw fail(400, 'Write a name for this design.');
      if (
        (await CertificateTemplate.find({}).select('fileName').lean()).some(
          item => String(item._id) !== String(_id) && sameName(item.fileName, fileName)
        )
      )
        throw fail(409, 'Another design already has this name.');
      await CertificateTemplate.updateOne({ _id }, { $set: { fileName } }, { runValidators: true });
      return templateView(await byId(id));
    },
    // Takes the design off the list. Its files stay: certificates issued with it still open.
    async remove(id) {
      const { _id } = await byId(id);
      if (!(await CertificateTemplate.deleteOne({ _id, active: false })).deletedCount)
        throw fail(409, 'This design is in use. Set another design as active first.');
      return { id: String(_id) };
    },
    // A picture for a template. It stays a separate file, so replacing or deleting it never changes the design or an issued certificate.
    async uploadPicture(bytes) {
      const ratio = await pictureRatio(bytes),
        file = await CertificateFile.create({ data: bytes.toString('base64') });
      return { fileId: String(file._id), ratio };
    },
    async pictureFile(id) {
      if (!validId(id)) throw fail(404, 'This picture was not found.');
      return pictureBytes(id);
    },
    designFile: async id => fileBytes((await byId(id)).fileId),
    async preview(facts) {
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      return print(active.fileId, active.fields, { ...facts, date: dayOf(new Date()) });
    },
    // A graduate gets one certificate. again: someone chose to give this graduate another one.
    async issue(graduate, facts, by, again) {
      if (
        !again &&
        (await GraduateCertificate.findOne({ graduateId: String(graduate._id) })
          .select('_id')
          .lean())
      )
        throw fail(409, `${facts.name} already received a certificate. Open the profile again to see it or to issue a new one.`);
      const active = await CertificateTemplate.findOne({ active: true }).lean();
      if (!active) throw fail(409, 'Upload a certificate design and set it as active first.');
      const { name, count, ...more } = facts,
        issuedAt = new Date();
      await print(active.fileId, active.fields, { ...facts, date: dayOf(issuedAt) }); // saved only when it can be printed
      const created = await GraduateCertificate.create({
        graduateId: graduate._id,
        fileId: active.fileId,
        templateName: active.fileName,
        studentName: name,
        activityCount: count,
        facts: more,
        issuedAt,
        issuedBy: by,
        fields: active.fields
      });
      return certificateView(created.toObject());
    },
    issued: async graduate =>
      (
        await GraduateCertificate.find({ graduateId: String(graduate._id) })
          .sort({ issuedAt: -1 })
          .lean()
      ).map(certificateView),
    async certificateFile(id) {
      const certificate = validId(id) && (await GraduateCertificate.findOne({ _id: id }).lean());
      if (!certificate) throw fail(404, 'This certificate was not found.');
      return {
        name: certificate.studentName,
        graduateId: String(certificate.graduateId),
        bytes: await print(certificate.fileId, certificate.fields, {
          ...certificate.facts,
          name: certificate.studentName,
          count: certificate.activityCount,
          date: dayOf(certificate.issuedAt)
        })
      };
    }
  };
}

module.exports = { createCertificates };
