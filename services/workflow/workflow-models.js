const documents = require('../../database/document');
const db = require('../../database');
const definitionSchema = new documents.Schema(
  {
    type: { type: String, required: true, unique: true },
    version: { type: Number, required: true, default: 1 },
    config: { type: documents.Schema.Types.Mixed, required: true },
    updatedBy: { type: String, required: true },
    history: { type: [documents.Schema.Types.Mixed], default: [] }
  },
  { timestamps: true }
);
const notificationSchema = new documents.Schema(
  {
    eventKey: { type: String, required: true, unique: true },
    recipientEmail: { type: String, required: true, index: true },
    kind: { type: String, required: true },
    requestRef: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, required: true },
    readAt: { type: Date, default: null },
    // Stored in the JSON payload on SQL Server; older workflow notices use both channels.
    delivery: { type: documents.Schema.Types.Mixed },
    emailStatus: { type: String, enum: ['pending', 'sending', 'sent', 'failed', 'unconfigured'], default: 'pending', index: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    leaseUntil: { type: Date, default: null },
    leaseId: { type: String, default: '' },
    providerMessageId: { type: String, default: '' },
    errorCode: { type: String, default: '' }
  },
  { timestamps: true }
);
const WorkflowDefinition = db.bindModel(documents.models.WorkflowDefinition || documents.model('WorkflowDefinition', definitionSchema));
const WorkflowNotification = db.bindModel(
  documents.models.WorkflowNotification || documents.model('WorkflowNotification', notificationSchema)
);
module.exports = { WorkflowDefinition, WorkflowNotification };
