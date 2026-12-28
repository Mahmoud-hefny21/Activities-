const crypto = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const P = require('./workflow-policy');
const { answeringRole, createReturns, declinedBy, isPrivate, returnMessage } = require('./workflow-returns');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const { WorkflowDefinition, WorkflowNotification } = require('./workflow-models');
const { emailInTemplate } = require('../platform/admin-emails');
const { greetsAlready } = require('../platform/email-greeting');
const ROLE_NAMES = require('../staff/role-names.json');
// An email nobody could send for three days is old news. Without this limit, a site that gets its mail server later
// would send every notice since its first day at once. "Retry" sets nextAttemptAt again, so that still works.
const EMAIL_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const ACTION_WORDS = {
  approve: 'Approved',
  reject: 'Rejected',
  request_changes: 'Changes requested',
  comment: 'New comment',
  forward: 'Forwarded',
  assign: 'Reviewers assigned',
  remove_media: 'Photo or video removed',
  resubmitted: 'Sent again with corrections',
  restarted_review: 'Review restarted',
  sent_back: 'Sent back to an earlier office',
  reviewer_availability_updated: 'Reviewers updated'
};
// The formal words of a request's email; the site and the push keep the short ones.
function requestEmail(record, comment, selected) {
  const name = `“${record.title || record.speakerName}”`;
  const [title, message] = {
    rejected: ['Request Not Approved', `We regret to inform you that your request ${name} has not been approved.`],
    approved: [
      'Request Approved',
      `We are pleased to inform you that your request ${name} has been approved.${
        record.status === 'published'
          ? ' It is now published on the website.'
          : record.status === 'scheduled' && !record.publishAt
            ? ' It will be published once the report of the previous event is approved.'
            : ''
      }`
    ],
    changes_requested: [
      'Changes Required',
      `Your request ${name} requires changes before it can be approved.${selected ? `\n\nPlease correct: ${selected}.` : ''}`
    ]
  }[record.workflow.state];
  return { title, message: message + (comment ? `\n\nReviewer’s comment:\n${comment}` : '') };
}
const pending = role =>
  ({
    supervisor: 'pending_supervisor',
    english: 'pending_english',
    security: 'pending_security',
    dean: 'pending_dean',
    president: 'pending_club',
    head: 'pending_club'
  })[role] || 'pending_pr';
function createWorkflowEngine({
  database,
  ContentRequest,
  SpeakerRequest,
  ClubAccount,
  AuditLog,
  publish,
  validatePatch,
  transport,
  afterCommit = async () => {},
  unpublish = async () => {},
  afterRemove = async () => {},
  owesEventReport = async () => false,
  env = process.env,
  definitions = WorkflowDefinition,
  notifications = WorkflowNotification,
  customRoles = null,
  push = async () => {},
  greetingFor = async () => undefined,
  emailTemplate = async () => null,
  adminEmail = () => env.ADMIN_EMAIL || ''
}) {
  // Approved content with a future publishAt waits as 'scheduled'. Content that was live before (publishedAt set) never
  // goes back to waiting, so approval does not hide live content.
  const waitsForSchedule = record =>
    !['entry_permit', 'year_plan'].includes(record.type) &&
    !record.publishedAt &&
    record.publishAt &&
    new Date(record.publishAt).getTime() > Date.now();
  // Events and feed posts whose chosen time passed before the final approval stay unpublished ('approved') until the
  // club picks a new time (reschedule below). Other content types still publish at once.
  const scheduleMissed = record =>
    ['event', 'feed'].includes(record.type) &&
    !record.publishedAt &&
    record.publishAt &&
    new Date(record.publishAt).getTime() <= Date.now();
  // A club's new event is approved as usual, but waits as 'scheduled' while an earlier event still owes its report.
  // Content that was live before is never hidden again.
  const waitsForReport = async record => record?.type === 'event' && !record.publishedAt && (await owesEventReport(record.clubId));
  const modelFor = kind => (kind === 'content' ? ContentRequest : kind === 'speaker' ? SpeakerRequest : P.fail(404, 'Request not found.'));
  const filterFor = (kind, id) => (kind === 'content' ? { id: Number(id) } : { _id: id });
  async function transaction(fn) {
    const session = await database.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        session.pushes = [];
        result = await fn(session);
      });
      for (const notice of session.pushes) void push(notice).catch(error => console.error('Workflow push failed:', error.name));
      return result;
    } finally {
      await session.endSession();
    }
  }
  async function definition(type, session) {
    let row = await definitions.findOne({ type }).session(session).lean();
    if (!row) {
      const config = P.defaults(type);
      const saved = await definitions
        .findOneAndUpdate(
          { type },
          { $setOnInsert: { type, version: 1, config, updatedBy: 'system' } },
          { upsert: true, new: true, runValidators: true }
        )
        .session(session)
        .lean();
      row = saved;
    }
    return row;
  }
  async function actors(session) {
    const accounts = await ClubAccount.find().select('email role clubId assignedClubIds roleAssignments').session(session).lean();
    const roleDefinitions = customRoles ? await customRoles.find({ enabled: true }).session(session).lean() : [];
    const result = accounts.map(account => ({
      email: account.email.toLowerCase(),
      assignments: staffRoleAssignments(account),
      customRoles: roleDefinitions
    }));
    if (adminEmail()) result.push({ email: adminEmail().toLowerCase(), admin: true, assignments: [{ role: 'admin' }] });
    const merged = new Map();
    for (const actor of result) {
      const previous = merged.get(actor.email);
      merged.set(
        actor.email,
        previous
          ? { ...previous, admin: !!(previous.admin || actor.admin), assignments: [...previous.assignments, ...actor.assignments] }
          : actor
      );
    }
    return [...merged.values()];
  }
  async function eligible(record, stage, session) {
    return (await actors(session)).filter(actor => P.eligibleRoles(actor, record, stage).length);
  }
  async function messageRecipients(session) {
    const accounts = await actors(session);
    return [
      ...new Map(
        accounts
          .filter(account => account.admin || account.assignments.length)
          .map(account => [
            account.email,
            {
              email: account.email,
              roles: account.assignments.map(item => item.role),
              canNotify:
                !!account.admin ||
                account.assignments.some(
                  item =>
                    !item.role.startsWith('custom_') ||
                    account.customRoles.some(role => role.key === item.role && role.enabled && role.modules.includes('notifications'))
                )
            }
          ])
      ).values()
    ].sort((a, b) => a.email.localeCompare(b.email));
  }
  // email: one address, or several. Each person gets a separate copy, so nobody sees who else got it and each is greeted by name.
  async function sendMessage(actor, payload = {}) {
    if (!actor.admin) P.fail(403, 'Administrator access is required.');
    if (!payload || typeof payload !== 'object' || Array.isArray(payload))
      P.fail(422, 'Enter a recipient, subject, message and delivery channel.');
    const { channel, requestId } = payload;
    const emails = [...new Set([payload.email].flat().map(email => (typeof email === 'string' ? email.trim().toLowerCase() : '')))];
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    const message = typeof payload.message === 'string' ? payload.message.trim() : '';
    if (!['email', 'notification', 'both'].includes(channel)) P.fail(422, 'Choose email, in-app notification, or both.');
    if (!emails.length || emails.length > 500) P.fail(422, 'Send to between 1 and 500 people at a time.');
    if (emails.some(email => email.length > 254 || !/^[^\s@<>(),;:\\"]+@[^\s@<>(),;:\\"]+\.[^\s@<>(),;:\\"]+$/.test(email)))
      P.fail(422, 'Enter a valid recipient email.');
    if (!title || title.length > 160 || /[\r\n\u0000-\u001f\u007f]/.test(title))
      P.fail(422, 'Enter a title of up to 160 characters on one line.');
    if (!message || message.length > 5000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message))
      P.fail(422, 'Enter a message of up to 5,000 characters.');
    const template = channel === 'notification' || !payload.template ? '' : String(payload.template);
    if (template && !(await emailTemplate(template))) P.fail(422, 'This template was deleted. Choose another one.');
    if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId))
      P.fail(422, 'Reload the page before sending.');
    let result;
    await transaction(async session => {
      const saved = await notifications.find({ kind: 'message', requestRef: requestId }).session(session).lean();
      if (saved.length) {
        if (
          saved.length !== emails.length ||
          saved.some(
            row =>
              !emails.includes(row.recipientEmail) ||
              row.title !== title ||
              row.message !== message ||
              row.delivery?.channel !== channel ||
              row.delivery?.senderEmail !== actor.email ||
              (row.delivery?.template || '') !== template
          )
        )
          P.fail(409, 'This message was already submitted. Start a new message.');
        [result] = saved;
        return;
      }
      if (channel !== 'email') {
        const staff = new Set((await messageRecipients(session)).filter(account => account.canNotify).map(account => account.email)),
          others = emails.filter(email => !staff.has(email));
        if (others.length)
          P.fail(
            422,
            `In-app notifications require a registered staff account with notification access. Choose email for: ${others.slice(0, 5).join(', ')}${others.length > 5 ? ` and ${others.length - 5} more` : ''}.`
          );
      }
      const emailConfigured = transport() && env.EMAIL_FROM && (env.SITE_URL || env.ONESIGNAL_SITE_URL || env.APP_BASE_URL);
      [result] = await notifications.create(
        emails.map(email => ({
          eventKey: crypto.createHash('sha256').update(`message:${actor.email}:${requestId}:${email}`).digest('hex'),
          recipientEmail: email,
          kind: 'message',
          requestRef: requestId,
          title,
          message,
          link: '/pages/workflow.html',
          delivery: { channel, senderEmail: actor.email, ...(template ? { template } : {}) },
          emailStatus: channel === 'notification' ? null : emailConfigured ? 'pending' : 'unconfigured'
        })),
        { session }
      );
      await audit(actor, 'message_queued', 'notification', result, { recipient: emails.join(', '), channel }, session);
    });
    void deliver();
    return { id: String(result._id), channel, emailStatus: result.emailStatus, recipients: emails.length };
  }
  function distinctReviewers(stage, available, record) {
    available = available.filter(actor =>
      stage.roles.some(
        role =>
          stage.permissions[role]?.includes('approve') &&
          P.permitted(actor, role, 'approve') &&
          (record
            ? P.eligibleRoles(actor, record, stage).includes(role)
            : actor.assignments.some(item => item.role === role) || (actor.admin && role === 'admin'))
      )
    );
    if (stage.approvalRule !== 'all_roles') return available.length > 0;
    const approved = record?.workflow?.approvals || [],
      used = new Set(approved.map(item => item.email));
    function match(index) {
      if (index === stage.roles.length) return true;
      const role = stage.roles[index];
      if (approved.some(item => item.role === role)) return match(index + 1);
      for (const actor of available)
        if (
          !used.has(actor.email) &&
          P.permitted(actor, role, 'approve') &&
          (record
            ? P.eligibleRoles(actor, record, stage).includes(role)
            : actor.assignments.some(item => item.role === role) || (actor.admin && role === 'admin'))
        ) {
          used.add(actor.email);
          if (match(index + 1)) return true;
          used.delete(actor.email);
        }
      return false;
    }
    return match(0);
  }
  async function requireReviewers(record, stage, session) {
    const active = stage,
      available = await eligible(record, active, session);
    if (!active.roles.length || !distinctReviewers(active, available, record)) {
      record.workflow.blocked = {
        stageId: stage.id,
        reason: !available.length ? 'no_reviewers' : 'insufficient_eligible_reviewers',
        since:
          record.workflow.blocked?.stageId === stage.id && record.workflow.blocked.since
            ? record.workflow.blocked.since
            : new Date().toISOString(),
        missingRoles: !active.roles.length
          ? stage.roles
          : active.roles.filter(
              role =>
                !record.workflow.approvals.some(item => item.role === role) &&
                !available.some(actor => P.eligibleRoles(actor, record, active).includes(role) && P.permitted(actor, role, 'approve'))
            ),
        assignedEmails: record.workflow.assignedEmails || []
      };
    } else delete record.workflow.blocked;
  }
  async function audit(actor, action, kind, record, details, session) {
    await AuditLog.create(
      [
        {
          id: Date.now() * 1000 + crypto.randomInt(1000),
          actorEmail: actor.email,
          actorRole: actor.admin ? 'admin' : actor.assignments?.[0]?.role || actor.role || 'club',
          action: 'workflow_' + action,
          targetType: kind,
          targetId: String(record.id || record._id || record.type),
          targetName: record.title || record.name || record.type || '',
          details: JSON.stringify(details).slice(0, 12000)
        }
      ],
      { session }
    );
  }
  // Everyone gets a notification on the site and a push. Email is only for what matters most: the request was rejected.
  // Someone without a staff account (a speaker, a student) sees no notifications here, so they get every final answer by email.
  async function enqueue(record, kind, event, session, by = '') {
    const accounts = new Set((await actors(session)).map(actor => actor.email));
    const byEmail = email =>
      email === record.workflow.ownerEmail &&
      (record.workflow.state === 'rejected' || (!accounts.has(email) && ['approved', 'changes_requested'].includes(record.workflow.state)));
    const stage = record.workflow.definition.stages.find(item => item.id === record.workflow.stageId);
    const recipients = new Set(event.askedBy ? [event.askedBy] : []);
    if (event.action === 'return_asked') {
      const answering = (await actors(session)).filter(actor => answeringRole(actor, record));
      const office = answering.filter(actor => !actor.admin);
      for (const actor of office.length ? office : answering) recipients.add(actor.email);
    } else if (event.action !== 'return_declined') {
      recipients.add(record.workflow.ownerEmail);
      if (record.workflow.state === 'review' && stage)
        for (const actor of await eligible(record, stage, session)) recipients.add(actor.email);
    }
    const ref = String(kind === 'content' ? record.id : record._id);
    const selected = record.workflow.revisionFields?.map(id => P.fields[record.type || 'speaker'][id]?.[0] || id).join(', ');
    const title = `${record.clubName || 'MIU'}: ${record.title || record.speakerName}`,
      link = `/pages/workflow.html?kind=${kind}&id=${encodeURIComponent(ref)}`;
    const summary = isPrivate(event)
      ? returnMessage(record, event)
      : `${ACTION_WORDS[event.action] || event.action}.${record.workflow.state === 'review' && stage ? ` Waiting for ${P.stageName(stage)}.` : record.status === 'published' ? ' It is live on the website.' : ''}${record.status === 'scheduled' && !record.publishAt ? ' It goes live on the website after the report of the previous event is approved.' : ''}${selected ? ' Please correct: ' + selected + '.' : ''}${event.takenOffWebsite ? ' It is off the website until it is approved again.' : ''}`;
    const pushTo = [...recipients].filter(email => email && email !== by);
    // Without the reviewer's comment: that is private, and a push shows on a locked phone.
    if (pushTo.length)
      session.pushes.push({
        eventKey: `${kind}:${ref}:${record.createdAt ? new Date(record.createdAt).getTime() : ''}:${record.workflow.revision}`,
        title,
        message: summary,
        link,
        emails: pushTo
      });
    for (const email of recipients)
      if (email) {
        // createdAt keeps keys unique if a request number is ever reused after a deletion.
        const created = record.createdAt ? new Date(record.createdAt).getTime() : '';
        const eventKey = crypto.createHash('sha256').update(`${kind}:${ref}:${created}:${record.workflow.revision}:${email}`).digest('hex');
        await notifications.create(
          [
            {
              eventKey,
              recipientEmail: email,
              kind,
              requestRef: ref,
              title,
              link,
              message: summary + (event.comment ? '\n' + event.comment : ''),
              delivery: byEmail(email)
                ? { email: requestEmail(record, event.comment, selected) }
                : { channel: 'notification', ...(event.action === 'return_declined' ? { declinedBy: declinedBy(event) } : {}) },
              emailStatus: !byEmail(email)
                ? null
                : transport() && env.EMAIL_FROM && (env.SITE_URL || env.ONESIGNAL_SITE_URL || env.APP_BASE_URL)
                  ? 'pending'
                  : 'unconfigured'
            }
          ],
          { session }
        );
      }
  }
  async function advance(record, start, session, preserve = false) {
    const flow = record.workflow;
    let stage = flow.definition.stages.find(item => item.id === start);
    const previousStage = flow.stageId;
    delete flow.skippedReviewerRoles;
    const visited = new Set();
    while (stage) {
      if (visited.has(stage.id)) P.fail(422, 'Invalid automatic workflow routing.');
      visited.add(stage.id);
      if (stage.enabled && !stage.automatic) break;
      flow.history.push({
        action: 'automatic_forward',
        stageId: stage.id,
        at: new Date().toISOString(),
        actorEmail: 'system',
        comment: ''
      });
      stage = flow.definition.stages.find(item => item.id === stage.next);
    }
    flow.stageId = stage?.id || '';
    flow.state = stage ? 'review' : 'approved';
    if (!preserve || previousStage !== flow.stageId) {
      flow.approvals = [];
      flow.assignedEmails = [];
    }
    if (!preserve || previousStage !== flow.stageId) delete flow.blocked;
    if (!stage)
      record.status =
        record.type === 'entry_permit' || !record.type || scheduleMissed(record)
          ? 'approved'
          : waitsForSchedule(record) || (await waitsForReport(record))
            ? 'scheduled'
            : 'published';
    else
      record.status = record.type
        ? ['president', 'vice_president', 'head'].includes(stage.roles[0])
          ? 'pending_pr'
          : pending(stage.roles[0])
        : ['president', 'vice_president', 'head'].includes(stage.roles[0])
          ? 'pending_club'
          : stage.roles[0] === 'supervisor'
            ? 'pending_supervisor'
            : 'pending_dean';
    if (stage) await requireReviewers(record, stage, session);
    return stage;
  }
  async function initialize(record, actor, session) {
    const type =
        record.type || (record.hostingType === 'miu' ? 'speaker_miu' : record.requesterType === 'club' ? 'speaker' : 'speaker_public'),
      row = await definition(type, session);
    if (!row.config.enabled) P.fail(409, 'New submissions for this request type are temporarily paused by the administrator.');
    record.workflow = {
      definition: P.clone(row.config),
      definitionVersion: row.version,
      ownerEmail: actor.email.toLowerCase(),
      revision: 1,
      stageId: row.config.start,
      state: 'review',
      approvals: [],
      assignedEmails: [],
      revisionFields: [],
      fieldComments: {},
      history: []
    };
    const stage = await advance(record, row.config.start, session);
    if (!stage) P.fail(422, 'A workflow must contain an explicit review stage.');
    record.workflow.history.push({
      action: 'submitted',
      at: new Date().toISOString(),
      actorEmail: actor.email,
      actorRole: actor.role || actor.assignments?.[0]?.role,
      stageId: stage.id,
      values: P.visibleFields(record)
    });
  }
  async function submit(record, kind, actor, session) {
    await initialize(record, actor, session);
    await record.save({ session });
    await audit(actor, 'submitted', kind, record, { stage: record.workflow.stageId, revision: 1 }, session);
    await enqueue(record, kind, { action: 'Submitted' }, session, actor.email);
  }
  async function submitNew(record, actor) {
    const kind = record.type ? 'content' : 'speaker';
    await transaction(async session => {
      await submit(record, kind, actor, session);
    });
    void deliver();
    return record;
  }
  async function createNew(kind, values, actor) {
    let record;
    await transaction(async session => {
      [record] = await modelFor(kind).create([values], { session });
      await submit(record, kind, actor, session);
    });
    void deliver();
    return record;
  }
  async function request(kind, id, actor, session, allowed = P.mayView) {
    if (customRoles && actor?.role?.startsWith('custom_')) {
      const currentAccount = await ClubAccount.findOne({ email: actor.email }).session(session).lean();
      actor.assignments = staffRoleAssignments(currentAccount).filter(item => item.role === actor.role);
      actor.customRoles = await customRoles.find({ key: actor.role, enabled: true }).session(session).lean();
      if (!actor.assignments.length || !actor.customRoles.length) P.fail(403, 'This role assignment is no longer active.');
    }
    const record = await modelFor(kind).findOne(filterFor(kind, id)).session(session).lean();
    if (!record || !allowed(actor, record)) P.fail(404, 'Request not found.');
    return record;
  }
  async function commit(kind, record, revision, actor, event, session, patch = {}) {
    record.workflow.revision = revision + 1;
    record.workflow.lastActivityAt = new Date().toISOString();
    record.workflow.history.push({ ...event, actorEmail: actor.email, at: record.workflow.lastActivityAt });
    const update = { ...patch, workflow: record.workflow, status: record.status };
    // Asking for an approved request back, or refusing, leaves it as it is on the website.
    const goesLive =
      kind === 'content' && record.workflow.state === 'approved' && !['scheduled', 'approved'].includes(record.status) && !isPrivate(event);
    if (goesLive && record.type !== 'entry_permit') update.publishedAt = new Date();
    if (kind === 'speaker' && ['approved', 'rejected'].includes(record.workflow.state))
      Object.assign(update, {
        decidedAt: new Date(),
        reviewerEmail: actor.email,
        reviewerRole: event.actorRole || 'admin',
        reviewerComment: event.comment || ''
      });
    if (kind === 'speaker' && ['approved', 'rejected'].includes(record.workflow.state)) update.activeRequesterKey = undefined;
    const saved = await modelFor(kind)
      .findOneAndUpdate(
        { ...filterFor(kind, kind === 'content' ? record.id : record._id), 'workflow.revision': revision },
        {
          $set: Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined)),
          ...(kind === 'speaker' && ['approved', 'rejected'].includes(record.workflow.state) ? { $unset: { activeRequesterKey: 1 } } : {})
        },
        { new: true, runValidators: true }
      )
      .session(session)
      .lean();
    if (!saved) P.fail(409, 'The request changed. Refresh before deciding or resubmitting.');
    if (goesLive) await publish(saved, session);
    await audit(actor, event.action, kind, record, { ...event, revision: revision + 1 }, session);
    await enqueue(record, kind, event, session, actor.email);
    return saved;
  }
  async function decide(kind, id, actor, body) {
    const saved = await transaction(async session => {
      const record = await request(kind, id, actor, session),
        flow = record.workflow;
      if (!Number.isSafeInteger(body.revision) || body.revision !== flow.revision)
        P.fail(409, 'This request has changed. Refresh to see the latest version.');
      const action = body.action,
        comment = P.clean(body.comment);
      if (!['approve', 'reject', 'request_changes', 'comment', 'forward', 'assign', 'remove_media'].includes(action))
        P.fail(422, 'Choose a valid action.');
      // Removing a photo/video from a post is allowed to whoever may approve the current stage.
      const permission = action === 'remove_media' ? 'approve' : action;
      let stage, role;
      if (actor.admin) {
        stage = flow.definition.stages.find(item => item.id === flow.stageId);
        if (flow.state !== 'review' || !stage) P.fail(409, 'This request is not awaiting a review decision.');
        role = body.reviewRole || (stage.roles.length === 1 ? stage.roles[0] : '');
        if (!stage.roles.includes(role)) P.fail(422, 'Choose a review role from the current stage.');
        if (!['assign', 'forward'].includes(action) && !stage.permissions[role]?.includes(permission))
          P.fail(403, 'This action is not enabled for the selected review role.');
      } else ({ stage, role } = P.authorize(actor, record, permission));
      if (flow.returnRequest && ['approve', 'reject', 'request_changes', 'forward'].includes(action)) {
        if (flow.returnRequest.kind === 'restart') P.fail(409, 'Accept or decline the office that wants this request back first.');
        delete flow.returnRequest; // the reviewer decided after all, so nothing goes back
      }
      if (
        (['reject', 'request_changes', 'forward', 'assign'].includes(action) && !comment) ||
        (action === 'approve' && stage.commentOnApprove && !comment) ||
        (action === 'comment' && !comment)
      )
        P.fail(422, 'Provide instructions or a reason for this action.');
      const event = {
        action,
        comment,
        stageId: stage.id,
        actorRole: actor.admin ? 'admin' : role,
        ...(actor.admin ? { onBehalfOfRole: role } : {}),
        fromState: flow.state
      };
      if (action === 'remove_media') {
        if (record.type !== 'feed') P.fail(422, 'Only feed posts have photos and videos to remove.');
        const media = [record.image, ...(Array.isArray(record.images) ? record.images : [])].filter(Boolean);
        const url = typeof body.mediaUrl === 'string' ? body.mediaUrl : '';
        if (!media.includes(url)) P.fail(404, 'That photo or video is no longer on this request. Refresh to see the latest version.');
        if (media.length < 2) P.fail(422, 'Keep at least one photo or video. Request changes instead if it must be replaced.');
        const rest = media.filter(item => item !== url);
        record.image = rest[0];
        record.images = rest.slice(1);
        event.removedMedia = url;
      } else if (action === 'request_changes') {
        if (
          !Array.isArray(body.fields) ||
          !body.fields.length ||
          body.fields.some(field => !P.withEndTime(record.type, stage.editableFields).includes(field))
        )
          P.fail(422, 'Select eligible fields for correction.');
        flow.revisionFields = [...new Set(body.fields)];
        flow.fieldComments = {};
        for (const field of flow.revisionFields) flow.fieldComments[field] = P.clean(body.fieldComments?.[field]) || comment;
        flow.state = 'changes_requested';
        record.status = 'changes_requested';
        flow.approvals = [];
        event.fields = flow.revisionFields;
        event.fieldComments = flow.fieldComments;
        event.values = P.visibleFields(record);
      } else if (action === 'reject') {
        flow.state = 'rejected';
        record.status = 'rejected';
        flow.revisionFields = [];
      } else if (action === 'assign') {
        const available = await eligible({ ...record, workflow: { ...flow, assignedEmails: [] } }, stage, session);
        if (
          !Array.isArray(body.emails) ||
          !body.emails.length ||
          body.emails.some(email => !available.some(actor => actor.email === email))
        )
          P.fail(422, 'Choose reviewers eligible for the current stage and club.');
        flow.assignedEmails = [...new Set(body.emails)];
        flow.approvals = [];
        event.assignedEmails = flow.assignedEmails;
      } else if (action === 'forward') {
        if (!stage.escalationTargets.includes(body.target)) P.fail(403, 'This stage cannot forward to that destination.');
        await advance(record, body.target, session);
        event.target = body.target;
      } else if (action === 'approve') {
        if (!actor.admin && flow.approvals.some(approval => approval.email === actor.email))
          P.fail(409, 'You already approved this stage.');
        const required = stage;
        const approvingRole = actor.admin
          ? flow.approvals.some(approval => approval.role === role)
            ? null
            : role
          : stage.approvalRule === 'all_roles'
            ? P.eligibleRoles(actor, record, required).find(
                candidate =>
                  stage.permissions[candidate]?.includes('approve') &&
                  P.permitted(actor, candidate, 'approve') &&
                  !flow.approvals.some(approval => approval.role === candidate)
              )
            : role;
        if (!approvingRole) P.fail(409, 'This role already approved the stage.');
        flow.approvals.push({
          email: actor.email,
          role: approvingRole,
          ...(actor.admin ? { administratorOverride: true } : {}),
          at: new Date().toISOString()
        });
        if (stage.approvalRule === 'any' || required.roles.every(required => flow.approvals.some(approval => approval.role === required)))
          await advance(record, stage.next, session);
      }
      if (flow.state === 'review') {
        const next = flow.definition.stages.find(item => item.id === flow.stageId);
        await requireReviewers(record, next, session);
      }
      event.toState = flow.state;
      event.nextStageId = flow.stageId;
      return commit(kind, record, body.revision, actor, event, session);
    });
    void deliver();
    void afterCommit(saved).catch(error => console.error('Workflow post-approval notification failed:', error.name));
    return saved;
  }
  async function resubmit(kind, id, actor, body) {
    const saved = await transaction(async session => {
      const record = await request(kind, id, actor, session),
        flow = record.workflow;
      if (!P.owner(actor, record) || actor.admin) P.fail(403, 'Only an authorized club requester can resubmit corrections.');
      if (flow.state !== 'changes_requested' || body.revision !== flow.revision)
        P.fail(409, 'This revision is no longer open. Refresh the request.');
      const stage = flow.definition.stages.find(item => item.id === flow.stageId);
      // The publication time is not a reviewed field: the club may change it with any resubmission.
      const { publishAt, ...changes } = body.changes || {};
      const patch = P.revisionPatch(record, changes);
      if (kind === 'content' && Object.hasOwn(body.changes || {}, 'publishAt')) patch.publishAt = publishAt;
      if (
        stage.requireAllRevisions !== false &&
        flow.revisionFields.some(
          field => !Object.hasOwn(body.changes || {}, field) || JSON.stringify(body.changes[field]) === JSON.stringify(record[field])
        )
      )
        P.fail(422, 'Complete corrections to every requested field before resubmitting.');
      await validatePatch(record, patch, actor, session);
      const before = P.visibleFields(record);
      Object.assign(record, patch);
      await advance(record, stage.resubmit, session);
      const next = flow.definition.stages.find(item => item.id === flow.stageId);
      if (next) await requireReviewers(record, next, session);
      const event = {
        action: 'resubmitted',
        stageId: stage.id,
        fields: flow.revisionFields,
        fieldComments: flow.fieldComments,
        before,
        after: P.visibleFields(record),
        comment: P.clean(body.comment),
        nextStageId: flow.stageId
      };
      flow.revisionFields = [];
      flow.fieldComments = {};
      return commit(kind, record, body.revision, actor, event, session, patch);
    });
    void deliver();
    return saved;
  }
  // Deletes a request completely: the request, its notifications and what it published. The activity log keeps who did it.
  async function remove(kind, id, actor, revision) {
    const record = await transaction(async session => {
      // The Head of Media may take back a request they do not otherwise open.
      const row = await request(kind, id, actor, session, (who, item) => P.mayView(who, item) || P.clubMayTakeBack(who, item));
      if (!P.mayDelete(actor, row))
        P.fail(403, 'The club can delete a request only before its first approval. Ask the approval team to delete it.');
      if (row.workflow.revision !== revision) P.fail(409, 'This request has changed. Refresh to see the latest version.');
      const result = await modelFor(kind).deleteOne({ ...filterFor(kind, id), 'workflow.revision': revision }, { session });
      if (!result.deletedCount) P.fail(409, 'This request has changed. Refresh to see the latest version.');
      const requestRef = String(kind === 'content' ? row.id : row._id);
      await notifications.deleteMany({ kind, requestRef }, { session });
      if (kind === 'content') await unpublish(row, session);
      await audit(
        actor,
        'deleted',
        kind,
        row,
        { type: row.type || 'speaker', clubId: row.clubId, clubName: row.clubName, status: row.status },
        session
      );
      // The club is told, because its request disappears from every list.
      if (row.workflow.ownerEmail && row.workflow.ownerEmail !== actor.email)
        await notifications.create(
          [
            {
              recipientEmail: row.workflow.ownerEmail,
              kind: 'message',
              requestRef,
              eventKey: crypto.createHash('sha256').update(`deleted:${kind}:${requestRef}:${row.workflow.ownerEmail}`).digest('hex'),
              title: `${row.clubName || 'MIU'}: request deleted`,
              message: `“${row.title || row.speakerName}” was deleted by ${!actor.admin && P.clubMayTakeBack(actor, row) ? 'your club' : 'the approval team'}.`,
              link: '/pages/workflow.html',
              delivery: { channel: 'notification' },
              emailStatus: null
            }
          ],
          { session }
        );
      return row;
    });
    void afterRemove(record).catch(error => console.error('Deleted request files could not be removed:', error.name));
  }
  async function saveDefinition(type, actor, body) {
    if (!actor.admin) P.fail(403, 'Administrator workflow access is required.');
    const result = await transaction(async session => {
      // Disabled roles stay in the list so a stage that still uses one is rejected with the reason, not as an unknown role.
      const roleDefinitions = customRoles ? await customRoles.find().session(session).lean() : [];
      const config = P.validateDefinition(body.config, type, roleDefinitions);
      const previous = await definition(type, session);
      if (body.version !== previous.version) P.fail(409, 'Workflow configuration changed. Reload before saving.');
      const available = await actors(session);
      // Empty roles are handled when routing each request; shortages remain visible to administrators.
      const saved = await definitions
        .findOneAndUpdate(
          { type, version: body.version },
          {
            $set: { config, updatedBy: actor.email },
            $inc: { version: 1 },
            $push: { history: { version: previous.version, config: previous.config, updatedBy: previous.updatedBy, at: new Date() } }
          },
          { new: true, runValidators: true }
        )
        .session(session)
        .lean();
      if (!saved) P.fail(409, 'Workflow configuration changed.');
      await audit(
        actor,
        'configuration_changed',
        'definition',
        { type },
        { before: previous.config, after: config, version: saved.version },
        session
      );
      const notified = new Set();
      for (const recipient of available)
        if (
          !notified.has(recipient.email) &&
          config.stages.some(stage => stage.roles.some(role => recipient.assignments.some(item => item.role === role)))
        ) {
          notified.add(recipient.email);
          await notifications.create(
            [
              {
                eventKey: crypto.createHash('sha256').update(`config:${type}:${saved.version}:${recipient.email}`).digest('hex'),
                recipientEmail: recipient.email,
                kind: 'configuration',
                requestRef: type,
                title: 'Workflow configuration updated',
                message: `${config.name} was updated. New submissions use version ${saved.version}; existing requests keep their assigned workflow.`,
                link: '/pages/workflow.html',
                delivery: { channel: 'notification' },
                emailStatus: null
              }
            ],
            { session }
          );
        }
      return saved;
    });
    return result;
  }
  const returns = createReturns({ transaction, request, advance, commit, unpublish, deliver });
  let reconciling;
  async function reconcile() {
    if (reconciling) return reconciling;
    reconciling = (async () => {
      let changed = 0;
      for (const kind of ['content', 'speaker']) {
        const rows = await modelFor(kind).find({ 'workflow.state': 'review' }).select('_id id').lean();
        for (const row of rows) {
          try {
            const saved = await transaction(async session => {
              const record = await modelFor(kind)
                .findOne(filterFor(kind, kind === 'content' ? row.id : row._id))
                .session(session)
                .lean();
              if (!record?.workflow || record.workflow.state !== 'review') return;
              const before = P.clone(record.workflow),
                revision = record.workflow.revision;
              await advance(record, record.workflow.stageId, session, true);
              if (isDeepStrictEqual(before, P.clone(record.workflow))) return;
              return commit(
                kind,
                record,
                revision,
                { email: 'system', role: 'workflow_router' },
                {
                  action: 'reviewer_availability_updated',
                  actorRole: 'workflow_router',
                  comment: record.workflow.blocked ? 'Waiting for eligible reviewers.' : 'Reviewer availability checked.',
                  nextStageId: record.workflow.stageId
                },
                session
              );
            });
            if (saved) {
              changed++;
              await afterCommit(saved);
            }
          } catch (error) {
            if (error.status !== 409) throw error;
          }
        }
      }
      if (changed) void deliver();
      return { changed };
    })();
    try {
      return await reconciling;
    } finally {
      reconciling = null;
    }
  }
  // Publishes scheduled content whose time has come, and events that waited for a report that is now approved. Each row is claimed with a conditional update inside its own
  // transaction, so two servers (or the timer and a request) never publish the same row twice.
  let publishingDue = null;
  async function publishDue() {
    if (publishingDue) return publishingDue;
    publishingDue = (async () => {
      const rows = await ContentRequest.find({ status: 'scheduled', $or: [{ publishAt: { $lte: new Date() } }, { publishAt: null }] })
        .select('id type clubId publishAt')
        .lean();
      let published = 0;
      for (const row of rows) {
        try {
          if (await waitsForReport(row)) continue;
          const saved = await transaction(async session => {
            const record = await ContentRequest.findOneAndUpdate(
              { id: row.id, status: 'scheduled' },
              { $set: { status: 'published', publishAt: row.publishAt || new Date(), publishedAt: new Date() } },
              { new: true }
            )
              .session(session)
              .lean();
            if (record) await publish(record, session);
            return record;
          });
          if (saved) {
            published++;
            await afterCommit(saved).catch(error => console.error('Scheduled publication notification failed:', error.name));
          }
        } catch (error) {
          console.error(`Scheduled publication ${row.id} failed; it is retried later:`, error.status || error.name);
        }
      }
      return { published };
    })();
    try {
      return await publishingDue;
    } finally {
      publishingDue = null;
    }
  }
  // The club's answer to an approved event or post whose time passed: a new future time (it waits as 'scheduled'), or
  // none (it goes live now, or once the club's owed report is approved). Only the approved-but-held status can be rescheduled.
  async function reschedule(id, clubId, publishAt) {
    const future = publishAt && publishAt.getTime() > Date.now();
    const wanted = { id: Number(id), clubId: Number(clubId) };
    const held = !future && (await waitsForReport(await ContentRequest.findOne(wanted).select('type clubId publishedAt').lean()));
    const saved = await transaction(async session => {
      const patch = future
        ? { publishAt, status: 'scheduled' }
        : held
          ? { publishAt: null, status: 'scheduled' }
          : { publishAt: null, status: 'published', publishedAt: new Date() };
      const record = await ContentRequest.findOneAndUpdate(
        { ...wanted, type: { $in: ['event', 'feed'] }, status: 'approved', 'workflow.state': 'approved' },
        { $set: patch },
        { new: true }
      )
        .session(session)
        .lean();
      if (!record) P.fail(409, 'This request is not waiting for a new publication time.');
      if (record.status === 'published') await publish(record, session);
      return record;
    });
    if (saved.status === 'published')
      await afterCommit(saved).catch(error => console.error('Publication notification failed:', error.name));
    return saved;
  }
  let delivering = false;
  async function deliver() {
    if (delivering) return;
    delivering = true;
    try {
      const sender = transport(),
        base = env.SITE_URL || env.ONESIGNAL_SITE_URL || env.APP_BASE_URL;
      if (!sender || !env.EMAIL_FROM || !base) return;
      const origin = new URL(base);
      if (!['http:', 'https:'].includes(origin.protocol)) return;
      const templates = new Map(); // read once for all the people of a message; a deleted one: MIU's own design
      for (let jobs = null; !jobs || jobs.length === 10;) {
        // a message to many people goes out in one go, ten at a time
        const now = new Date();
        jobs = await notifications
          .find({
            'delivery.channel': { $ne: 'notification' },
            emailStatus: { $in: ['pending', 'failed', 'unconfigured', 'sending'] },
            attempts: { $lt: 5 },
            nextAttemptAt: { $lte: now, $gte: new Date(now - EMAIL_MAX_AGE_MS) },
            $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }]
          })
          .sort({ createdAt: 1 })
          .limit(10)
          .lean();
        for (const job of jobs) {
          const leaseId = crypto.randomUUID();
          const claimed = await notifications
            .findOneAndUpdate(
              { _id: job._id, attempts: job.attempts, $or: [{ leaseUntil: null }, { leaseUntil: { $lt: now } }] },
              { $set: { leaseId, leaseUntil: new Date(Date.now() + 120000), emailStatus: 'sending' }, $inc: { attempts: 1 } },
              { new: true }
            )
            .lean();
          if (!claimed) continue;
          const currentRecipients = (await actors()).filter(actor => actor.email === job.recipientEmail);
          let recipientAllowed;
          if (job.kind === 'message') {
            // Administrators explicitly address these messages, including external email recipients.
            recipientAllowed = true;
          } else if (job.kind === 'configuration') {
            const currentDefinition = await definitions.findOne({ type: job.requestRef }).lean();
            recipientAllowed = currentRecipients.some(
              actor =>
                actor.admin ||
                currentDefinition?.config.stages.some(stage => stage.roles.some(role => actor.assignments.some(item => item.role === role)))
            );
          } else {
            const currentRequest = await modelFor(job.kind).findOne(filterFor(job.kind, job.requestRef)).lean();
            recipientAllowed =
              !!currentRequest &&
              [...currentRecipients, { email: job.recipientEmail, assignments: [] }].some(actor => P.mayView(actor, currentRequest));
          }
          if (!recipientAllowed) {
            await transaction(async session => {
              await notifications
                .updateOne(
                  { _id: job._id, leaseId },
                  { $set: { emailStatus: 'failed', leaseUntil: null, attempts: 5, errorCode: 'RECIPIENT_ACCESS_REVOKED' } }
                )
                .session(session);
              await audit(
                { email: 'system', role: 'email_worker' },
                'email_cancelled',
                'notification',
                job,
                { recipient: job.recipientEmail, reason: 'RECIPIENT_ACCESS_REVOKED' },
                session
              );
            });
            continue;
          }
          try {
            const content = job.delivery?.email || { title: job.title, message: job.message };
            const greeting = job.kind === 'message' && greetsAlready(job.message) ? '' : await greetingFor(job.recipientEmail);
            const template = job.delivery?.template;
            if (template && !templates.has(template)) templates.set(template, await emailTemplate(template));
            // What the administrator writes comes from "MIU Administrator", at the site's own address.
            const from = job.delivery?.senderEmail
              ? { name: ROLE_NAMES.admin, address: env.EMAIL_FROM.match(/<([^>]+)>/)?.[1] || env.EMAIL_FROM }
              : env.EMAIL_FROM;
            const delivery = await sender.sendMail({
              from,
              to: job.recipientEmail,
              subject: (job.kind === 'message' ? '' : 'MIU Activities: ') + content.title,
              ...(await emailInTemplate(templates.get(template), {
                ...content,
                greeting,
                heading: job.kind !== 'message',
                button:
                  job.kind === 'message' && job.delivery?.channel === 'email'
                    ? null
                    : {
                        label: ['message', 'configuration'].includes(job.kind) ? 'Open MIU Activities' : 'Open the request',
                        url: new URL(job.link, origin).toString()
                      }
              })),
              messageId: `<workflow-${job.eventKey}@miu-clubs.local>`
            });
            if (delivery.rejected?.length || (Array.isArray(delivery.accepted) && !delivery.accepted.length))
              throw new Error('EMAIL_REJECTED');
            await transaction(async session => {
              await notifications
                .updateOne(
                  { _id: job._id, leaseId },
                  { $set: { emailStatus: 'sent', leaseUntil: null, errorCode: '', providerMessageId: delivery.messageId || '' } }
                )
                .session(session);
              await audit(
                { email: 'system', role: 'email_worker' },
                'email_sent',
                'notification',
                job,
                { recipient: job.recipientEmail, requestRef: job.requestRef, attempt: claimed.attempts },
                session
              );
            });
          } catch {
            await transaction(async session => {
              await notifications
                .updateOne(
                  { _id: job._id, leaseId },
                  {
                    $set: {
                      emailStatus: 'failed',
                      leaseUntil: null,
                      errorCode: 'EMAIL_DELIVERY_FAILED',
                      nextAttemptAt: new Date(Date.now() + 60000 * 2 ** claimed.attempts)
                    }
                  }
                )
                .session(session);
              await audit(
                { email: 'system', role: 'email_worker' },
                'email_failed',
                'notification',
                job,
                {
                  recipient: job.recipientEmail,
                  requestRef: job.requestRef,
                  attempt: claimed.attempts,
                  errorCode: 'EMAIL_DELIVERY_FAILED'
                },
                session
              );
            });
          }
        }
      }
    } catch (error) {
      console.error('Workflow email queue unavailable:', error.name);
    } finally {
      delivering = false;
    }
  }
  return {
    modelFor,
    filterFor,
    definition,
    actors,
    eligible,
    request,
    transaction,
    submitNew,
    createNew,
    decide,
    resubmit,
    returns,
    remove,
    saveDefinition,
    deliver,
    greetingFor,
    notifications,
    definitions,
    customRoles,
    messageRecipients,
    sendMessage,
    reconcile,
    publishDue,
    reschedule
  };
}
module.exports = { createWorkflowEngine };
