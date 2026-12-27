const documents = require('../../database/document');
const db = require('../../database');
const schema = new documents.Schema(
  {
    deviceHash: { type: String, required: true, unique: true },
    state: { type: documents.Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const AttendanceDeviceBinding = db.bindModel(
  documents.models.AttendanceDeviceBinding || documents.model('AttendanceDeviceBinding', schema)
);
module.exports = { AttendanceDeviceBinding };
