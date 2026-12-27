// Posts that go live at their time, waiting notifications and automatic check-out: on a timer, and with the first page opened after the time.
const persistence = require('../../database');
const { Club, UniversityContent, AttendanceActivityClosure, AttendanceRecord } = require('../../database/app-models');
const { databaseErrorReason, recoverSqlConnection, isTransientDatabaseConnectivityError } = require('../platform/live-database');
const { site } = require('../platform/site-state');
const { dynamicWorkflowEngine, universityPublishingDeps } = require('./site-workflow');

// Scheduled content goes live on the first read after its time (timers do not run on an idle serverless instance).
let scheduledPublishCheckAt = 0;
// Club content approved for a later time, and MIU posts scheduled by MIU Events, go live here when due.
// Attendance: everyone still checked in two hours after an event's end is checked out.
async function publishDueScheduledContent() {
  try {
    await dynamicWorkflowEngine.publishDue();
    await scheduledUniversityPublisher().publishDue();
  } finally {
    // a post that cannot be published must not hold back attendance
    await require('../attendance/event-attendance-context').autoCheckOut({
      AttendanceRecord,
      Club,
      UniversityContent,
      AttendanceActivityClosure
    });
  }
}
let universityPublisherForSchedule;
const scheduledUniversityPublisher = () =>
  (universityPublisherForSchedule ||= require('../content/university-content-admin').createUniversityPublisher(universityPublishingDeps));
let workflowMaintenanceRetryAt = 0;
let workflowMaintenanceRetryDelay = 30000;
let workflowConnectivityFailureLogged = false;
let workflowMaintenanceRunning = false;
const workflowDeliveryTimer = setInterval(async () => {
  // A SQL pool may still report ready while requests time out. Back off the
  // background jobs during connectivity failures and log once per outage.
  if (Date.now() < workflowMaintenanceRetryAt || workflowMaintenanceRunning) return;
  if (Date.now() - site.lastHttpActivityAt > 10 * 60 * 1000) return;
  if (!site.dbReady || persistence.connection.readyState !== 1) {
    workflowMaintenanceRunning = true;
    try {
      if (!(await recoverSqlConnection())) throw Object.assign(new Error('SQL Server is unavailable.'), { code: 'DATABASE_UNAVAILABLE' });
      workflowMaintenanceRetryAt = 0;
      workflowMaintenanceRetryDelay = 30000;
      workflowConnectivityFailureLogged = false;
    } catch (error) {
      workflowMaintenanceRetryAt = Date.now() + workflowMaintenanceRetryDelay;
      workflowMaintenanceRetryDelay = Math.min(workflowMaintenanceRetryDelay * 2, 5 * 60 * 1000);
      if (!workflowConnectivityFailureLogged) console.error('Workflow database recovery failed:', databaseErrorReason(error));
      workflowConnectivityFailureLogged = true;
    } finally {
      workflowMaintenanceRunning = false;
    }
    return;
  }
  if (workflowMaintenanceRunning) return;
  workflowMaintenanceRunning = true;
  try {
    await publishDueScheduledContent().catch(error => console.error('Scheduled publication check failed:', databaseErrorReason(error)));
    const outcomes = await Promise.allSettled([dynamicWorkflowEngine.deliver(), dynamicWorkflowEngine.reconcile()]);
    const failure = outcomes.find(result => result.status === 'rejected');
    if (!failure) {
      workflowMaintenanceRetryAt = 0;
      workflowMaintenanceRetryDelay = 30000;
      workflowConnectivityFailureLogged = false;
      return;
    }
    const error = failure.reason;
    const label =
      outcomes[0].status === 'rejected' ? 'Workflow notification delivery failed:' : 'Workflow reviewer availability check failed:';
    if (isTransientDatabaseConnectivityError(error)) {
      workflowMaintenanceRetryAt = Date.now() + workflowMaintenanceRetryDelay;
      workflowMaintenanceRetryDelay = Math.min(workflowMaintenanceRetryDelay * 2, 5 * 60 * 1000);
      if (!workflowConnectivityFailureLogged) console.error(label, databaseErrorReason(error));
      workflowConnectivityFailureLogged = true;
      void recoverSqlConnection();
      return;
    }
    console.error(label, databaseErrorReason(error));
  } finally {
    workflowMaintenanceRunning = false;
  }
}, 30000);
workflowDeliveryTimer.unref();

function registerScheduledPosts(app) {
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/assets/') || !site.dbReady || Date.now() - scheduledPublishCheckAt < 30000)
      return next();
    scheduledPublishCheckAt = Date.now();
    publishDueScheduledContent()
      .catch(error => console.error('Scheduled publication check failed:', databaseErrorReason(error)))
      .finally(() => next());
  });
}

module.exports = { registerScheduledPosts };
