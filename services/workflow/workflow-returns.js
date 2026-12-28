// A request going back to an office that approved it already: who may ask, who has to agree, and the return itself.
// "restart": an office takes back what it approved; whoever has the request now agrees.
// "send_back": whoever has the request sends it to an earlier office; that office agrees.
const P = require('./workflow-policy');
const ROLE_NAMES = require('../staff/role-names.json');

const OFFICES = ['supervisor', 'pr', 'english', 'security', 'dean'];
const roleOf = event => event.onBehalfOfRole || event.actorRole;
const nameOf = role => ROLE_NAMES[role] || 'The reviewer';
const isOpen = record =>
  Boolean(record.workflow && record.type && record.status !== 'deleted' && ['review', 'approved'].includes(record.workflow.state));
const currentStage = flow => (flow.state === 'review' ? flow.definition.stages.find(stage => stage.id === flow.stageId) : null);
const holds = (actor, role, record) =>
  actor.admin || (P.scoped(actor, role, record) && String(actor.email).toLowerCase() !== record.workflow.ownerEmail);

// The stages before today's that `role` approved itself, in order.
function approvedStages(flow, role) {
  const byId = id => flow.definition.stages.find(stage => stage.id === id);
  const now = currentStage(flow)?.id;
  const found = [];
  for (let stage = byId(flow.definition.start); stage && stage.id !== now; stage = byId(stage.next))
    if (
      stage.enabled &&
      stage.roles.includes(role) &&
      flow.history.some(event => event.action === 'approve' && event.stageId === stage.id && roleOf(event) === role)
    )
      found.push(stage);
  return found;
}

// Where a restart by this office takes the request, or null when it may not.
function restartStage(actor, record, role) {
  const flow = record.workflow;
  if (!isOpen(record) || flow.returnRequest || !OFFICES.includes(role) || !holds(actor, role, record)) return null;
  if (currentStage(flow)?.roles.includes(role)) return null;
  return approvedStages(flow, role).at(-1) || null;
}

const reviewingRole = (actor, record) => {
  const stage = currentStage(record.workflow);
  if (!stage) return null;
  const roles = actor.admin ? stage.roles : P.eligibleRoles(actor, record, stage);
  return roles.find(role => stage.permissions[role]?.includes('approve') && (actor.admin || P.permitted(actor, role, 'approve'))) || null;
};

// The earlier offices the reviewer who has the request now may send it back to: [{ role, stageId }].
function sendBackTargets(actor, record) {
  const flow = record.workflow;
  if (!isOpen(record) || flow.returnRequest || !reviewingRole(actor, record)) return [];
  return OFFICES.filter(role => !currentStage(flow).roles.includes(role)).flatMap(role => {
    const stage = approvedStages(flow, role).at(-1);
    return stage ? [{ role, stageId: stage.id }] : [];
  });
}

// The offices that have to agree. An approved request is with the office that gave the last approval.
function answeringRoles(flow) {
  if (flow.returnRequest.kind === 'send_back') return [flow.returnRequest.role];
  const stage = currentStage(flow);
  return stage ? stage.roles : [roleOf(flow.history.findLast(event => event.action === 'approve'))];
}
function answeringRole(actor, record) {
  const flow = record.workflow;
  if (!isOpen(record) || !flow.returnRequest) return null;
  const roles = answeringRoles(flow);
  if (actor.admin) return roles[0];
  if (flow.returnRequest.kind === 'restart' && currentStage(flow)) return reviewingRole(actor, record);
  return roles.find(role => holds(actor, role, record)) || null;
}

// What a page needs to show for this person. `role`: the office whose dashboard is open.
function returnsFor(actor, record, role) {
  const pending = isOpen(record) && record.workflow.returnRequest;
  return {
    restartAs: (role ? [role] : actor.admin ? [] : OFFICES).find(office => restartStage(actor, record, office)) || '',
    sendBackTo: sendBackTargets(actor, record),
    pending: pending
      ? {
          kind: pending.kind,
          by: pending.by,
          role: pending.role,
          comment: pending.comment,
          waitingFor: answeringRoles(record.workflow),
          canAnswer: Boolean(answeringRole(actor, record))
        }
      : null
  };
}

// The offices settle this between them: the club sees the request move, never the question or the refusal.
const isPrivate = event => ['return_asked', 'return_declined'].includes(event.action);
function withoutReturns({ returnRequest, ...flow }) {
  return { ...flow, history: (flow.history || []).filter(event => !isPrivate(event)).map(({ askedBy, ...event }) => event) };
}

const question = ({ kind, by, role }) =>
  `${nameOf(by)} asks to ${kind === 'restart' ? 'take this request back' : `send this request back to ${nameOf(role)}`}`;
const declinedBy = event => nameOf(roleOf(event));
function returnMessage(record, event) {
  if (event.action === 'return_declined') return `${declinedBy(event)} declined. The request stays where it is.`;
  return `${question(record.workflow.returnRequest)}. Accept or decline.`;
}

// The two actions, on the engine's own steps.
function createReturns({ transaction, request, advance, commit, unpublish, deliver }) {
  const actorOf = (actor, role) => ({ actorRole: actor.admin ? 'admin' : role, ...(actor.admin ? { onBehalfOfRole: role } : {}) });
  const checkRevision = (record, body) => {
    if (!Number.isSafeInteger(body.revision) || body.revision !== record.workflow.revision)
      P.fail(409, 'This request has changed. Refresh to see the latest version.');
  };
  async function goBack(record, actor, role, pending, revision, session) {
    const flow = record.workflow;
    const mayBeLive = ['published', 'scheduled'].includes(record.status);
    const event = {
      action: pending.kind === 'restart' ? 'restarted_review' : 'sent_back',
      comment: pending.comment,
      stageId: flow.stageId,
      ...actorOf(actor, role),
      requestedBy: pending.by,
      askedBy: pending.askedBy,
      fromState: flow.state,
      takenOffWebsite: record.status === 'published'
    };
    delete flow.returnRequest;
    await advance(record, pending.stageId, session);
    event.toState = flow.state;
    event.nextStageId = flow.stageId;
    const saved = await commit('content', record, revision, actor, event, session);
    // After the request is saved: a scheduled one may have gone live in the same moment.
    if (mayBeLive) await unpublish(saved, session);
    return saved;
  }
  async function ask(id, actor, body) {
    const saved = await transaction(async session => {
      const record = await request('content', id, actor, session),
        flow = record.workflow,
        comment = P.clean(body.comment);
      checkRevision(record, body);
      if (flow.returnRequest) P.fail(409, 'This request already waits for an answer.');
      let pending;
      if (body.target) {
        const target = sendBackTargets(actor, record).find(item => item.role === body.target);
        if (!target) P.fail(403, 'This request cannot be sent back to that office.');
        pending = { kind: 'send_back', ...target, by: reviewingRole(actor, record) };
      } else {
        const stage = restartStage(actor, record, body.role);
        if (!stage) P.fail(403, 'Only an office that approved this request can restart its review.');
        pending = { kind: 'restart', role: body.role, stageId: stage.id, by: body.role };
      }
      if (!comment) P.fail(422, 'Add a comment that says why the request goes back.');
      Object.assign(pending, { comment, askedBy: actor.email, at: new Date().toISOString() });
      flow.returnRequest = pending;
      // The office that gave the last approval has nobody else to ask.
      if (answeringRoles(flow).includes(pending.by)) return goBack(record, actor, pending.by, pending, body.revision, session);
      const event = { action: 'return_asked', comment, stageId: flow.stageId, ...actorOf(actor, pending.by) };
      return commit('content', record, body.revision, actor, event, session);
    });
    void deliver();
    return saved;
  }
  async function answer(id, actor, body) {
    const saved = await transaction(async session => {
      const allowed = (who, record) => P.mayView(who, record) || Boolean(answeringRole(who, record));
      const record = await request('content', id, actor, session, allowed),
        flow = record.workflow,
        role = answeringRole(actor, record);
      checkRevision(record, body);
      if (!role) P.fail(403, 'This request does not wait for your answer.');
      if (typeof body.accept !== 'boolean') P.fail(422, 'Accept or decline.');
      const pending = flow.returnRequest;
      if (body.accept) return goBack(record, actor, role, pending, body.revision, session);
      delete flow.returnRequest;
      const event = {
        action: 'return_declined',
        comment: P.clean(body.comment),
        stageId: flow.stageId,
        ...actorOf(actor, role),
        askedBy: pending.askedBy
      };
      return commit('content', record, body.revision, actor, event, session);
    });
    void deliver();
    return saved;
  }
  return { ask, answer };
}

module.exports = {
  restartStage,
  sendBackTargets,
  answeringRole,
  returnsFor,
  isPrivate,
  withoutReturns,
  question,
  declinedBy,
  returnMessage,
  createReturns
};
