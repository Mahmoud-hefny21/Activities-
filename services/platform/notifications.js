// Notifications and pushes: to the club, the requester, the reviewers and the followers.
const persistence = require('../../database');
const { emailContent } = require('./email-design');
const { OneSignalApiError, claimOneSignalDispatch, sendOneSignalPush } = require('./onesignal');
const { cleanText } = require('./helpers');
const { Club, ClubAccount, StudentAccount, NotificationDispatch } = require('../../database/app-models');
const { createContentRequestNotifier } = require('../workflow/content-request-notifications');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getMailTransport, getSiteBaseUrl } = require('./mail');

const pushNotice = require('../workflow/content-request-notifications').createWorkflowPusher({
  ClubAccount,
  NotificationDispatch,
  getAdminEmail: getConfiguredAdminEmail
});
const notifyContentRequest = createContentRequestNotifier({ ClubAccount, NotificationDispatch });
const notifyClubOpening = require('../clubs/club-opening-notifications').createClubOpeningNotifier({
  StudentAccount,
  ClubAccount,
  NotificationDispatch,
  getAdminEmail: getConfiguredAdminEmail
});

// Being accepted is one of the few things that are also emailed, to every student.
async function emailAcceptedApplication(application) {
  const transporter = getMailTransport(),
    baseUrl = getSiteBaseUrl();
  if (!transporter || !baseUrl || !application?.email) return;
  const eventKey = `application-accepted:${application.id}:email`;
  try {
    if (!(await claimOneSignalDispatch(eventKey, key => NotificationDispatch.create({ eventKey: key, status: 'sending' })))) return;
    const club = await Club.findOne({ id: application.clubId }).select('name').lean();
    const title = 'Application Accepted',
      name = String(application.studentName || '').trim();
    const sent = await transporter.sendMail({
      from: process.env.EMAIL_FROM,
      to: application.email,
      subject: `MIU Activities: ${title}`,
      ...emailContent({
        title,
        greeting: `Dear ${name || 'Student'},`,
        message: `Congratulations. We are pleased to inform you that your application to join ${club?.name || 'the club'} has been accepted.`,
        button: { label: 'View my application', url: new URL('/?myForms=1', baseUrl).toString() }
      })
    });
    await NotificationDispatch.updateOne({ eventKey }, { $set: { status: 'sent', providerMessageId: sent.messageId || '' } });
  } catch (error) {
    await NotificationDispatch.updateOne({ eventKey }, { $set: { status: 'failed', errorCode: 'EMAIL_FAILED' } }).catch(() => {});
    console.error('Acceptance email failed:', error.name);
  }
}

// The keys and the opened page of a push, or null while pushes are not set up.
function pushTarget(page) {
  const appId = String(process.env.ONESIGNAL_APP_ID || '').trim();
  const apiKey = String(process.env.ONESIGNAL_REST_API_KEY || '').trim();
  const siteUrl = String(process.env.ONESIGNAL_SITE_URL || '').trim();
  if (!appId || !apiKey || !siteUrl) return null;
  try {
    const base = new URL(siteUrl);
    const isLoopback = ['localhost', '127.0.0.1'].includes(base.hostname);
    if (base.protocol !== 'https:' && !(isLoopback && base.protocol === 'http:')) throw new Error('INVALID_ORIGIN');
    return { appId, apiKey, url: new URL(page, base).toString() };
  } catch {
    console.error('Push skipped: INVALID_SITE_URL');
    return null;
  }
}

// Sends one push once (eventKey) and keeps how it went.
async function sendPushOnce(eventKey, push) {
  try {
    const claimed = await claimOneSignalDispatch(eventKey, key => NotificationDispatch.create({ eventKey: key, status: 'sending' }));
    if (!claimed) return;
    const result = await sendOneSignalPush(push);
    await NotificationDispatch.updateOne(
      { eventKey },
      {
        $set: { status: result.messageId ? 'sent' : 'no_recipient', providerMessageId: result.messageId }
      }
    ).catch(error => console.error('Push status update failed:', error.name));
  } catch (error) {
    const errorCode =
      error instanceof OneSignalApiError
        ? `HTTP_${error.status}`
        : error.message === 'ONESIGNAL_INVALID_RECIPIENTS'
          ? 'RECIPIENT_LIMIT'
          : error.name === 'TimeoutError' || error.name === 'AbortError'
            ? 'TIMEOUT'
            : 'NETWORK_ERROR';
    await NotificationDispatch.updateOne({ eventKey }, { $set: { status: 'failed', errorCode } }).catch(() => {});
    console.error('OneSignal push failed:', errorCode);
  }
}

async function dispatchAcceptedApplicationPush(application) {
  void emailAcceptedApplication(application);
  const externalId = application?.studentAccountId ? String(application.studentAccountId) : '';
  const target = externalId && pushTarget('/?myForms=1');
  if (target)
    await sendPushOnce(`application-accepted:${application.id}`, {
      ...target,
      externalId,
      title: 'MIU Activities',
      message: 'Your club application status has been updated. Sign in to view it.'
    });
}

async function notifySpeakerWorkflow(record) {
  await dispatchSpeakerRequestStatusPush(record);
  await notifyContentRequest({
    ...record,
    type: 'speaker',
    id: String(record._id),
    workflowHistory: (record.decisionHistory || []).map(event => ({ ...event, actorEmail: event.email }))
  });
}
async function notifyAttendanceWorkflow(key, status, action, revision = new Date()) {
  await notifyContentRequest({
    ...key,
    _id: 'attendance:' + key.clubId + ':' + key.itemType + ':' + key.eventRequestId,
    id: key.eventRequestId,
    type: 'attendance',
    status,
    workflowHistory: [{ _id: new Date(revision).getTime(), action, role: 'club' }]
  });
}

async function dispatchSpeakerRequestStatusPush(request) {
  const statusMessages = {
    pending_supervisor: 'Your speaker request is waiting for the hosting Faculty Advisor.',
    pending_dean: request =>
      request.hostingType === 'miu'
        ? 'Your MIU official university speaker request is waiting for Dean of Student Life review.'
        : 'The Faculty Advisor approved your speaker request and sent it to the Dean of Student Life for review.',
    approved: 'Your speaker request was approved. Sign in to view the review details.',
    rejected: 'Your speaker request was declined. Sign in to view the review details.',
    changes_requested: 'Changes were requested to your speaker request. Sign in to review the feedback.'
  };
  if (request?.requesterType !== 'student' || !statusMessages[request.status] || !persistence.isValidObjectId(request.requesterId)) return;

  const target = pushTarget('/');
  if (!target) return;
  try {
    const student = await StudentAccount.findById(request.requesterId).select('_id').lean();
    if (!student) return;
    const message = statusMessages[request.status];
    await sendPushOnce(`speaker-request:${request._id}:status:${request.status}:${new Date(request.updatedAt || Date.now()).getTime()}`, {
      ...target,
      externalId: String(student._id),
      title: 'MIU Activities · Speaker request',
      message: typeof message === 'function' ? message(request) : message
    });
  } catch (error) {
    console.error('Speaker request push dispatch failed:', error.name);
  }
}

async function dispatchPublishedContentNotifications({ source, contentId, revision, type, title }) {
  // A year plan updates the club calendar; it is not a feed item to announce.
  if (type === 'year_plan') return;
  const target = pushTarget(source === 'university' ? '/pages/miu-hub.html' : '/pages/feed.html');
  if (!target) return;

  const safeTitle = cleanText(title, 140).replace(/[\r\n\t]+/g, ' ');
  const kindLabels = {
    event: 'event',
    announcement: 'announcement',
    feed: 'club update',
    sponsor: 'sponsor update',
    booth: 'booth update'
  };
  if (!safeTitle || !kindLabels[type]) return;
  const kind = kindLabels[type];
  await sendPushOnce(`published-content:${source}:${contentId}:${revision}:push`, {
    ...target,
    allSubscribers: true,
    title: 'MIU Activities',
    message: `New ${kind} published: ${safeTitle}. Open the club feed for details.`
  });
}

module.exports = {
  dispatchPublishedContentNotifications,
  pushNotice,
  notifySpeakerWorkflow,
  notifyClubOpening,
  notifyAttendanceWorkflow,
  notifyContentRequest,
  dispatchAcceptedApplicationPush
};
