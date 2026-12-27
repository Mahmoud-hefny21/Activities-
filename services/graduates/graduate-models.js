// Graduates and their certificates. What a graduate did stays where it always was (clubs, applications, attendance);
// a Graduate row marks the student as graduated and keeps the club roles that ended that day.
const documents = require('../../database/document');
const db = require('../../database');
const Mixed = documents.Schema.Types.Mixed;

const graduateSchema = new documents.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    studentAccountId: { type: documents.Schema.Types.ObjectId, ref: 'StudentAccount', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    universityId: { type: String, default: '', trim: true, maxlength: 40 },
    major: { type: String, default: '', trim: true, maxlength: 120 },
    graduatedAt: { type: Date, required: true },
    graduatedBy: { type: String, default: '', maxlength: 254 },
    // [{ clubId, club, role, committee }]: removing a role from an account leaves no other trace of it.
    roles: { type: [Mixed], default: [] },
    // Ids of the applications that still waited for an answer that day: they closed without a membership.
    closedApplications: { type: Mixed, default: () => [] },
    // Everything that ended that day, as it was (graduation-undo.js). Never sent to the browser.
    snapshot: { type: Mixed, default: undefined },
    // Set when the graduation was undone. The row stays, so the certificates are listed again after a later graduation.
    undoneAt: { type: Mixed, default: undefined }
  },
  { timestamps: true }
);

// The uploaded design, always kept as a one-page PDF, and the pictures placed on it. Rows are never changed or deleted, so a certificate that was
// issued with a design can be opened again after the design was replaced.
const certificateFileSchema = new documents.Schema(
  {
    data: { type: Mixed, required: true } // base64 of a design (PDF) or of a picture placed on one (PNG, JPG). Mixed: kept in the JSON record only, not a second time in a column
  },
  { timestamps: true }
);

const certificateTemplateSchema = new documents.Schema(
  {
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    fileId: { type: documents.Schema.Types.ObjectId, ref: 'CertificateFile', required: true },
    active: { type: Boolean, default: false },
    uploadedBy: { type: String, default: '', maxlength: 254 },
    page: { type: Mixed, default: {} }, // { width, height } in points
    fields: { type: Mixed, default: {} }, // { layers }, see client/lib/certificate-layout.mjs
    original: { type: Mixed, default: undefined } // the fields on the day the design was added, for Reset
  },
  { timestamps: true }
);

// Everything printed on one certificate, as it was on the day it was issued.
const graduateCertificateSchema = new documents.Schema(
  {
    graduateId: { type: documents.Schema.Types.ObjectId, ref: 'Graduate', required: true, index: true },
    fileId: { type: documents.Schema.Types.ObjectId, ref: 'CertificateFile', required: true },
    templateName: { type: String, default: '', maxlength: 200 },
    studentName: { type: String, required: true, maxlength: 160 },
    activityCount: { type: Number, required: true },
    facts: { type: Mixed, default: () => ({}) }, // { faculty, organized, rank }
    issuedAt: { type: Date, required: true },
    issuedBy: { type: String, default: '', maxlength: 254 },
    fields: { type: Mixed, required: true }
  },
  { timestamps: true }
);

const model = (name, schema) => db.bindModel(documents.models[name] || documents.model(name, schema));

module.exports = {
  Graduate: model('Graduate', graduateSchema),
  CertificateFile: model('CertificateFile', certificateFileSchema),
  CertificateTemplate: model('CertificateTemplate', certificateTemplateSchema),
  GraduateCertificate: model('GraduateCertificate', graduateCertificateSchema)
};
