const documents = require('../../database/document');
const db = require('../../database');

const schema = new documents.Schema(
  {
    passKey: { type: String, required: true, unique: true, maxlength: 160 },
    circleCode: { type: String, required: true, unique: true, maxlength: 12 },
    originalPayload: { type: String, required: true, maxlength: 2500 },
    ownerId: { type: String, default: '', maxlength: 40 },
    eventKey: { type: String, default: '', maxlength: 120 },
    eventDate: { type: String, default: '', maxlength: 16 },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const CirclePass = db.bindModel(documents.models.CirclePass || documents.model('CirclePass', schema));

module.exports = { CirclePass };
