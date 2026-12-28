const P = require('./workflow-policy');
const { answeringRole, question, returnsFor, withoutReturns } = require('./workflow-returns');
const { isCustomRole } = require('../staff/staff-role-keys');
const displayStages = (stages, type) =>
  stages.map(stage => ({
    ...stage,
    name: P.stageName(stage),
    reviewFields: P.withEndTime(type, stage.reviewFields),
    editableFields: P.withEndTime(type, stage.editableFields)
  }));
// A request's workflow carries the stages directly; a saved definition row keeps them in `config`.
const displayDefinition = definition =>
  definition.config
    ? { ...definition, config: { ...definition.config, stages: displayStages(definition.config.stages, definition.config.type) } }
    : { ...definition, stages: displayStages(definition.stages, definition.type) };
function registerWorkflowRoutes(
  app,
  { engine, actorFor, requireAdmin, ready, sameOrigin, uploadAttachment, attachmentUrl, emailTemplates }
) {
  const attempts = new Map();
  const safe = fn => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!(await ready())) return res.status(503).json({ message: 'Workflow storage is temporarily unavailable.' });
      const actor = await actorFor(req, res);
      if (!actor) return res.status(401).json({ message: 'Sign in with an authorized account.' });
      if (
        req.path.startsWith('/api/workflow/requests') &&
        actor.role?.startsWith('custom_') &&
        !actor.customRoles?.some(role => role.key === actor.role && role.enabled && role.modules.includes('requests'))
      )
        P.fail(403, 'The request inbox is not enabled for this role.');
      if (!['GET', 'HEAD'].includes(req.method) && !sameOrigin(req))
        return res.status(403).json({ message: 'Reload the page and try again.' });
      if (!['GET', 'HEAD'].includes(req.method)) {
        const now = Date.now(),
          recent = (attempts.get(actor.email) || []).filter(time => now - time < 60000);
        if (recent.length >= 60) return res.status(429).json({ message: 'Too many workflow actions. Please wait a minute.' });
        recent.push(now);
        attempts.set(actor.email, recent);
        if (attempts.size > 2000) for (const [email, times] of attempts) if (now - times[times.length - 1] > 60000) attempts.delete(email);
      }
      await fn(req, res, actor);
    } catch (error) {
      if (error.name === 'ValidationError')
        return res.status(422).json({ message: 'One or more fields are invalid or too long. Check the requested corrections.' });
      if (!error.status) console.error('Workflow operation failed:', error.code || error.name);
      res
        .status(error.status || 503)
        .json({ message: error.status ? error.message : 'The workflow operation could not be confirmed. Refresh before retrying.' });
    }
  };
  function validRef(req) {
    if (
      !['content', 'speaker'].includes(req.params.kind) ||
      (req.params.kind === 'content' ? !/^[1-9]\d{0,12}$/.test(req.params.id) : !/^[a-f0-9]{24}$/i.test(req.params.id))
    )
      P.fail(404, 'Request not found.');
  }
  async function notificationVisible(item, actor) {
    if (item.recipientEmail !== actor.email) return false;
    if (item.kind === 'message') return item.delivery?.channel !== 'email';
    if (item.kind === 'configuration')
      return (
        actor.admin ||
        P.assignments(actor).some(
          assignment =>
            P.roles.includes(assignment.role) ||
            actor.customRoles?.some(role => role.key === assignment.role && role.enabled && role.requestTypes.includes(item.requestRef))
        )
      );
    const record = await engine.modelFor(item.kind).findOne(engine.filterFor(item.kind, item.requestRef)).lean();
    return !!record && P.mayView(actor, record);
  }
  // Names for the custom roles a response mentions, so people never see an internal key. A disabled role keeps its
  // name with a note; a role that no longer exists reads as "Removed role".
  async function roleLabels(keys) {
    const wanted = [...new Set(keys.filter(isCustomRole))];
    if (!wanted.length || !engine.customRoles) return {};
    const rows = await engine.customRoles
      .find({ key: { $in: wanted } })
      .select('key name enabled')
      .lean();
    return Object.fromEntries(
      wanted.map(key => {
        const row = rows.find(item => item.key === key);
        return [key, !row ? 'Removed role' : row.enabled ? row.name : row.name + ' (disabled)'];
      })
    );
  }
  function requireNotifications(actor) {
    if (
      actor.role?.startsWith('custom_') &&
      !actor.customRoles?.some(role => role.key === actor.role && role.enabled && role.modules.includes('notifications'))
    )
      P.fail(403, 'Notifications are not enabled for this role.');
  }
  // A club following its own request sees where it stands and the comments sent to it, but not who reviews it:
  // reviewer emails and assignments stay with the reviewers (and the admin) of that request.
  const reviewsRecord = (actor, record) =>
    actor.admin || record.workflow.definition.stages.some(stage => stage.roles.some(role => P.scoped(actor, role, record)));
  function hideReviewers(flow, actor) {
    const { blocked, ...rest } = withoutReturns(flow);
    return {
      ...rest,
      ...(blocked ? { blocked: { ...blocked, assignedEmails: [] } } : {}),
      assignedEmails: [],
      approvals: (flow.approvals || []).map(({ email, ...approval }) => approval),
      history: rest.history.map(({ assignedEmails, ...event }) =>
        event.actorEmail && event.actorEmail !== actor.email ? { ...event, actorEmail: '' } : event
      )
    };
  }
  async function shape(kind, record, actor) {
    const flow = record.workflow,
      stage = flow.definition.stages.find(item => item.id === flow.stageId);
    const allowed =
      stage && flow.state === 'review'
        ? actor.admin
          ? stage.roles.flatMap(role => stage.permissions[role] || [])
          : P.eligibleRoles(actor, record, stage).flatMap(role =>
              (stage.permissions[role] || []).filter(action => P.permitted(actor, role, action))
            )
        : [];
    const viewerStage = flow.definition.stages.find(item =>
      item.roles.some(
        role =>
          P.scoped(actor, role, record) &&
          (item.id === flow.stageId || (item.permissions[role]?.includes('view_all') && P.permitted(actor, role, 'view_all')))
      )
    );
    const baseFields =
      actor.admin || P.owner(actor, record) ? Object.keys(P.fields[record.type || 'speaker']) : viewerStage?.reviewFields || [];
    // Reviewers who see a post's cover also see its other photos/videos (older workflow setups predate them).
    const viewFields =
      baseFields.includes('image') && record.type === 'feed' && !baseFields.includes('images')
        ? [...baseFields, 'images']
        : P.withEndTime(record.type, baseFields);
    const filterValues = values =>
      values ? Object.fromEntries(Object.entries(values).filter(([key]) => viewFields.includes(key))) : values;
    const canReadHistory =
      actor.admin ||
      P.owner(actor, record) ||
      viewerStage?.roles.some(
        role => P.scoped(actor, role, record) && viewerStage.permissions[role]?.includes('history') && P.permitted(actor, role, 'history')
      );
    const history = canReadHistory
      ? flow.history.map(event => ({
          ...event,
          before: filterValues(event.before),
          after: filterValues(event.after),
          values: filterValues(event.values)
        }))
      : [];
    return {
      kind,
      id: String(kind === 'content' ? record.id : record._id),
      title: (record.format === 'story' ? 'Story · ' : '') + (record.title || record.proposedTopic || record.speakerName),
      type: record.type || 'speaker',
      clubId: record.clubId,
      clubName: record.clubName,
      updatedAt: record.updatedAt,
      // Requested publication time: only the requester and reviewers (who can open this request) see it.
      publishAt: record.publishAt || null,
      status: record.status,
      collaborators: (record.collaborators || []).map(item => ({ clubId: item.clubId, clubName: item.clubName, status: item.status })),
      values: filterValues(P.visibleFields(record)),
      fields: P.descriptors(record.type || 'speaker').filter(field => viewFields.includes(field.id)),
      workflow: (flow => (reviewsRecord(actor, record) ? flow : hideReviewers(flow, actor)))({
        ...flow,
        revisionFields: P.withEndTime(record.type, flow.revisionFields),
        definition: displayDefinition(flow.definition),
        history
      }),
      actions: [
        ...new Set([
          ...allowed,
          ...(allowed.includes('approve') && record.type === 'feed' ? ['remove_media'] : []),
          ...(actor.admin && flow.state === 'review' ? ['assign', ...(stage?.escalationTargets.length ? ['forward'] : [])] : [])
        ])
      ],
      canDelete: P.mayDelete(actor, record),
      returns: reviewsRecord(actor, record) ? returnsFor(actor, record) : null,
      canResubmit: !actor.admin && P.owner(actor, record) && flow.state === 'changes_requested',
      adminReviewRoles:
        actor.admin && stage && flow.state === 'review'
          ? stage.roles.map(role => ({
              id: role,
              actions: [...new Set([...(stage.permissions[role] || []), 'assign', ...(stage.escalationTargets.length ? ['forward'] : [])])]
            }))
          : [],
      eligibleReviewers:
        stage && (actor.admin || allowed.includes('assign'))
          ? (await engine.eligible({ ...record, workflow: { ...flow, assignedEmails: [] } }, stage)).map(account => account.email)
          : [],
      roleLabels: await roleLabels([
        ...flow.definition.stages.flatMap(item => item.roles),
        ...(flow.approvals || []).map(item => item.role),
        ...flow.history.map(event => event.onBehalfOfRole)
      ])
    };
  }
  app.get(
    '/api/workflow/context',
    safe(async (req, res, actor) =>
      res.json({
        admin: !!actor.admin,
        role: actor.role || '',
        committee: (actor.assignments || []).find(item => item.role === actor.role)?.committee || '',
        roles: P.roles,
        types: P.types,
        ...(actor.role?.startsWith('custom_')
          ? {
              dashboardUrl: require('../staff/staff-role-keys').customDashboardUrl(actor.role),
              modules: actor.customRoles?.find(role => role.key === actor.role)?.modules || [],
              types: actor.customRoles?.find(role => role.key === actor.role)?.requestTypes || []
            }
          : {}),
        fields: Object.fromEntries(P.types.map(type => [type, P.descriptors(type)]))
      })
    )
  );
  app.get(
    '/api/admin/workflows',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      const definitions = await engine.transaction(async session => {
        const result = [];
        for (const type of P.types) result.push(await engine.definition(type, session));
        return result;
      });
      // Disabled roles are included for their name and limits, so a stage that still uses one can show and remove it.
      const custom = engine.customRoles ? await engine.customRoles.find().lean() : [];
      const usable = custom.filter(role => role.enabled && role.modules.includes('requests'));
      const labels = await roleLabels(definitions.flatMap(definition => definition.config.stages.flatMap(stage => stage.roles)));
      res.json({
        definitions: definitions.map(displayDefinition),
        roles: [...P.roles, ...usable.map(role => role.key)],
        roleLabels: {
          ...labels,
          ...Object.fromEntries(custom.map(role => [role.key, role.enabled ? role.name : role.name + ' (disabled)']))
        },
        rolePermissions: Object.fromEntries(custom.map(role => [role.key, role.permissions])),
        roleTypes: Object.fromEntries(custom.map(role => [role.key, role.requestTypes])),
        actions: P.actions,
        fields: Object.fromEntries(P.types.map(type => [type, P.descriptors(type)]))
      });
    })
  );
  app.put(
    '/api/admin/workflows/:type',
    requireAdmin,
    safe(async (req, res, actor) => res.json(displayDefinition(await engine.saveDefinition(req.params.type, actor, req.body))))
  );
  app.get(
    '/api/admin/workflows/blocked',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      const summary = req.query.summary === '1';
      if (!summary) await engine.reconcile();
      const page = Number(req.query.page || 1),
        limit = 50;
      if (!Number.isSafeInteger(page) || page < 1 || page > 10000) P.fail(422, 'Choose a valid page.');
      const items = [];
      for (const kind of ['content', 'speaker']) {
        const rows = await engine
          .modelFor(kind)
          .find({ 'workflow.state': 'review', 'workflow.blocked': { $exists: true } })
          .sort({ updatedAt: -1 })
          .lean();
        for (const row of rows) {
          const stage = row.workflow.definition.stages.find(item => item.id === row.workflow.stageId);
          const id = String(kind === 'content' ? row.id : row._id);
          items.push({
            key: `${kind}:${id}:${row.workflow.stageId}:${row.workflow.blocked.since || ''}`,
            kind,
            id,
            title: row.title || row.proposedTopic || row.speakerName,
            clubName: row.clubName,
            type: row.workflow.definition.type || row.type || 'speaker',
            stage: P.stageName(stage) || row.workflow.stageId,
            blocked: row.workflow.blocked,
            updatedAt: row.updatedAt
          });
        }
      }
      items.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      const keys = items.map(item => item.key);
      if (summary) return res.json({ total: items.length, keys });
      const shown = items.slice((page - 1) * limit, page * limit);
      res.json({
        total: items.length,
        keys,
        page,
        items: shown,
        roleLabels: await roleLabels(shown.flatMap(item => item.blocked.missingRoles || []))
      });
    })
  );
  app.get(
    '/api/workflow/requests',
    safe(async (req, res, actor) => {
      const all = [];
      const clubs = new Map(),
        stages = new Map();
      const page = Number(req.query.page || 1),
        limit = 50;
      if (!Number.isInteger(page) || page < 1 || page > 10000) P.fail(422, 'Choose a valid page.');
      // Query by established club scope first; never return unrelated private requests.
      const global =
        actor.admin ||
        P.assignments(actor).some(item =>
          item.role.startsWith('custom_')
            ? actor.customRoles?.some(role => role.key === item.role && role.enabled && role.scope === 'global')
            : !['president', 'vice_president', 'head', 'supervisor'].includes(item.role)
        );
      const clubIds = [
        ...new Set(
          P.assignments(actor)
            .flatMap(item => (item.role === 'supervisor' || item.role.startsWith('custom_') ? item.assignedClubIds || [] : [item.clubId]))
            .map(Number)
            .filter(id => id > 0)
        )
      ];
      const filter = {
        workflow: { $exists: true },
        ...(!global ? { $or: [{ clubId: { $in: clubIds } }, { requesterEmail: actor.email }] } : {})
      };
      for (const kind of ['content', 'speaker']) {
        const rows = await engine.modelFor(kind).find(filter).sort({ updatedAt: -1 }).lean();
        for (const row of rows) {
          if (!P.mayView(actor, row)) continue;
          clubs.set(String(row.clubId), row.clubName || 'Unnamed club');
          for (const stage of row.workflow.definition.stages) if (!stages.has(stage.id)) stages.set(stage.id, P.stageName(stage));
          if (
            (!req.query.state ||
              (req.query.state === 'new'
                ? row.workflow.history.length === 1
                : req.query.state === 'resubmitted'
                  ? row.workflow.state === 'review' && row.workflow.history.some(event => event.action === 'resubmitted')
                  : row.workflow.state === req.query.state)) &&
            (!req.query.type || (row.workflow.definition.type || row.type || 'speaker') === req.query.type) &&
            (!req.query.clubId || Number(row.clubId) === Number(req.query.clubId)) &&
            (!req.query.stage || row.workflow.stageId === req.query.stage) &&
            (!req.query.reviewer || (reviewsRecord(actor, row) && row.workflow.assignedEmails?.includes(req.query.reviewer)))
          ) {
            const stage = row.workflow.definition.stages.find(item => item.id === row.workflow.stageId);
            all.push({
              kind,
              id: String(kind === 'content' ? row.id : row._id),
              title: (row.format === 'story' ? 'Story · ' : '') + (row.title || row.proposedTopic),
              type: row.type || 'speaker',
              clubName: row.clubName,
              state: row.workflow.state,
              stage: P.stageName(stage) || 'Completed',
              roles: stage?.roles || [],
              assignedEmails: reviewsRecord(actor, row) ? row.workflow.assignedEmails || [] : [],
              updatedAt: row.updatedAt,
              resubmitted: row.workflow.history.some(event => event.action === 'resubmitted'),
              revision: row.workflow.revision,
              canDelete: P.mayDelete(actor, row)
            });
          }
        }
      }
      all.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      const named = map => [...map].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
      const shown = all.slice((page - 1) * limit, page * limit);
      res.json({
        total: all.length,
        page,
        items: shown,
        filters: { clubs: named(clubs), stages: named(stages) },
        roleLabels: await roleLabels(shown.flatMap(item => item.roles))
      });
    })
  );
  app.get(
    '/api/workflow/requests/:kind/:id',
    safe(async (req, res, actor) => {
      validRef(req);
      res.json(await shape(req.params.kind, await engine.request(req.params.kind, req.params.id, actor), actor));
    })
  );
  app.post(
    '/api/workflow/requests/:kind/:id/decision',
    safe(async (req, res, actor) => {
      validRef(req);
      res.json(await shape(req.params.kind, await engine.decide(req.params.kind, req.params.id, actor, req.body), actor));
    })
  );
  app.delete(
    '/api/workflow/requests/:kind/:id',
    safe(async (req, res, actor) => {
      validRef(req);
      await engine.remove(req.params.kind, req.params.id, actor, Number(req.query.revision));
      res.json({ deleted: true });
    })
  );
  app.post(
    '/api/workflow/requests/:kind/:id/resubmit',
    safe(async (req, res, actor) => {
      validRef(req);
      res.json(await shape(req.params.kind, await engine.resubmit(req.params.kind, req.params.id, actor, req.body), actor));
    })
  );
  // Restart review or send back (`target`), and the answer of the office that has to agree.
  for (const [path, action] of [
    ['return', 'ask'],
    ['return/answer', 'answer']
  ])
    app.post(
      `/api/workflow/requests/content/:id/${path}`,
      safe(async (req, res, actor) => {
        validRef({ params: { kind: 'content', id: req.params.id } });
        const saved = await engine.returns[action](req.params.id, actor, req.body || {});
        res.json({ id: String(saved.id), status: saved.status, waiting: Boolean(saved.workflow.returnRequest) });
      })
    );
  app.post(
    '/api/workflow/requests/:kind/:id/upload',
    safe(async (req, res, actor) => {
      validRef(req);
      const record = await engine.request(req.params.kind, req.params.id, actor);
      if (
        req.params.kind !== 'speaker' ||
        !P.owner(actor, record) ||
        actor.admin ||
        record.workflow.state !== 'changes_requested' ||
        !record.workflow.revisionFields.includes('speakerAttachments')
      )
        P.fail(403, 'Attachments are locked for this request.');
      res.json(await uploadAttachment(record, actor, req.body));
    })
  );
  app.get(
    '/api/workflow/requests/:kind/:id/attachments/:index',
    safe(async (req, res, actor) => {
      validRef(req);
      const record = await engine.request(req.params.kind, req.params.id, actor);
      const index = Number(req.params.index);
      const mayInspect =
        actor.admin ||
        P.owner(actor, record) ||
        record.workflow.definition.stages.some(
          stage =>
            stage.reviewFields.includes('speakerAttachments') &&
            stage.roles.some(
              role =>
                P.scoped(actor, role, record) &&
                (stage.id === record.workflow.stageId ||
                  (stage.permissions[role]?.includes('view_all') && P.permitted(actor, role, 'view_all')))
            )
        );
      if (!mayInspect || req.params.kind !== 'speaker' || !Number.isSafeInteger(index) || index < 0 || !record.speakerAttachments?.[index])
        P.fail(404, 'Attachment not found.');
      res.json({ url: await attachmentUrl(record.speakerAttachments[index]) });
    })
  );
  app.get(
    '/api/admin/workflows/message-recipients',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      const recipients = await engine.messageRecipients();
      res.json({ recipients, roleLabels: await roleLabels(recipients.flatMap(item => item.roles)) });
    })
  );
  app.get(
    '/api/admin/workflows/message-greeting',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      res.json({ greeting: (await engine.greetingFor(String(req.query.email || '').slice(0, 254))) || '' });
    })
  );
  const adminOnly = fn => [
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      await fn(req, res);
    })
  ];
  app.get('/api/admin/email-templates', ...adminOnly(async (req, res) => res.json(await emailTemplates.list())));
  app.post('/api/admin/email-templates', ...adminOnly(async (req, res) => res.status(201).json(await emailTemplates.save(req.body))));
  app.get(
    '/api/admin/email-templates/:id',
    ...adminOnly(async (req, res) => res.json((await emailTemplates.get(req.params.id)) || P.fail(404, 'Template not found.')))
  );
  app.delete(
    '/api/admin/email-templates/:id',
    ...adminOnly(async (req, res) => {
      if (!(await emailTemplates.remove(req.params.id))) P.fail(404, 'Template not found.');
      res.json({ deleted: true });
    })
  );
  app.post(
    '/api/admin/workflows/messages',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      res.status(202).json(await engine.sendMessage(actor, req.body));
    })
  );
  app.get(
    '/api/admin/workflows/notifications',
    requireAdmin,
    safe(async (req, res, actor) => {
      if (!actor.admin) P.fail(403, 'Administrator access is required.');
      void engine.deliver();
      res.json(await engine.notifications.find().select('-leaseId').sort({ createdAt: -1 }).limit(100).lean());
    })
  );
  app.get(
    '/api/workflow/notifications',
    safe(async (req, res, actor) => {
      requireNotifications(actor);
      void engine.deliver();
      const items = await engine.notifications
        .find({ recipientEmail: actor.email, 'delivery.channel': { $ne: 'email' } })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      const visible = [];
      for (const item of items)
        if (await notificationVisible(item, actor)) {
          const { eventKey, leaseId, ...publicItem } = item;
          visible.push(publicItem);
        }
      res.json(visible);
    })
  );
  // "Needs your attention" on the dashboards: the returns that wait for this person's answer, and the refusals not opened yet.
  app.get(
    '/api/workflow/returns',
    safe(async (req, res, actor) => {
      const asked = await engine
        .modelFor('content')
        .find({ 'workflow.returnRequest': { $exists: true } })
        .sort({ updatedAt: -1 })
        .lean();
      const waiting = asked
        .filter(record => answeringRole(actor, record))
        .map(record => ({
          label: question(record.workflow.returnRequest),
          title: `${record.clubName || 'MIU'}: ${record.title}`,
          link: `/pages/workflow.html?kind=content&id=${record.id}`
        }));
      const refused = await engine.notifications
        .find({ recipientEmail: actor.email, readAt: null, 'delivery.declinedBy': { $exists: true } })
        .sort({ createdAt: -1 })
        .lean();
      for (const item of refused)
        if (await notificationVisible(item, actor))
          waiting.push({
            id: String(item._id),
            label: `${item.delivery.declinedBy} declined your request`,
            title: item.title,
            link: item.link
          });
      res.json(waiting);
    })
  );
  app.post(
    '/api/workflow/notifications/:id/read',
    safe(async (req, res, actor) => {
      requireNotifications(actor);
      if (!/^[a-f0-9]{24}$/i.test(req.params.id)) P.fail(404, 'Notification not found.');
      const item = await engine.notifications.findOne({ _id: req.params.id, recipientEmail: actor.email }).lean();
      if (!item || !(await notificationVisible(item, actor))) P.fail(404, 'Notification not found.');
      const row = await engine.notifications
        .findOneAndUpdate({ _id: req.params.id, recipientEmail: actor.email }, { $set: { readAt: new Date() } }, { new: true })
        .lean();
      if (!row) P.fail(404, 'Notification not found.');
      res.json({ read: true });
    })
  );
  app.post(
    '/api/workflow/notifications/:id/retry',
    safe(async (req, res, actor) => {
      if (!actor.admin) requireNotifications(actor);
      if (!/^[a-f0-9]{24}$/i.test(req.params.id)) P.fail(404, 'Notification not found.');
      const item = await engine.notifications.findOne({ _id: req.params.id }).lean();
      if (!item || item.delivery?.channel === 'notification' || (!actor.admin && !(await notificationVisible(item, actor))))
        P.fail(404, 'Notification not found.');
      const row = await engine.notifications
        .findOneAndUpdate(
          { _id: req.params.id, ...(actor.admin ? {} : { recipientEmail: actor.email }), emailStatus: { $in: ['failed', 'unconfigured'] } },
          { $set: { attempts: 0, nextAttemptAt: new Date(), leaseUntil: null, emailStatus: 'pending' } },
          { new: true }
        )
        .lean();
      if (!row) P.fail(404, 'No failed notification is available to retry.');
      void engine.deliver();
      res.json({ queued: true });
    })
  );
  // A managed request can never be changed by an older, less restrictive action.
  app.use(async (req, res, next) => {
    // Old CV links must pass the same inspectable-field checks as the new page.
    const privateCv = /^\/api\/speaker-requests\/([a-f0-9]{24})\/cv$/i.exec(req.path);
    if (req.method === 'GET' && privateCv) {
      if (!(await ready())) return next();
      try {
        const row = await engine.modelFor('speaker').findOne(engine.filterFor('speaker', privateCv[1])).lean();
        if (!row?.workflow) return next();
        return res.redirect(
          307,
          `/api/workflow/requests/speaker/${privateCv[1]}/attachments/${encodeURIComponent(req.query.attachmentIndex || 0)}`
        );
      } catch {
        return res.status(503).json({ message: 'Attachment access could not be verified.' });
      }
    }
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const content = /^\/api\/(?:club\/content|committee\/requests)\/(\d+)(?:\/|$)/.exec(req.path);
    const speaker = /^\/api\/(?:club\/|dean\/)?speaker-requests\/([a-f0-9]{24})\/(?:decision|resubmit)/i.exec(req.path);
    const supervisor = /^\/api\/supervisor\/clubs\/\d+\/decisions\/(content|speaker)\/([a-f0-9]+)$/i.exec(req.path);
    if (!content && !speaker && !supervisor) return next();
    // Without storage the route's own handler answers immediately; querying here would stall.
    if (!(await ready())) return next();
    try {
      const kind = content ? 'content' : speaker ? 'speaker' : supervisor[1],
        id = content?.[1] || speaker?.[1] || supervisor[2];
      const row = await engine
        .modelFor(kind)
        .findOne(engine.filterFor(kind, id))
        .select('id clubId assignedHeadEmail requesterEmail workflow type status')
        .lean();
      if (!row?.workflow) return next();
      // After final approval the Primary Organizer may still delete its event or post, or give a held one a new time
      // (the club routes check that the account belongs to the owning club).
      if (
        content &&
        ['event', 'feed'].includes(row.type) &&
        ['published', 'scheduled', 'approved'].includes(row.status) &&
        ((req.method === 'DELETE' && req.path === `/api/club/content/${id}`) ||
          (req.method === 'POST' && req.path === `/api/club/content/${id}/reschedule`))
      )
        return next();
      const actor = await actorFor(req, res);
      if (!P.mayView(actor, row)) return res.status(404).json({ message: 'Request not found.' });
      res.status(409).json({
        message: 'Open the workflow request to review or edit only the authorized fields.',
        workflowUrl: `/pages/workflow.html?kind=${kind}&id=${id}`
      });
    } catch {
      res.status(503).json({ message: 'Request access could not be verified.' });
    }
  });
}
module.exports = { registerWorkflowRoutes, displayDefinition };
