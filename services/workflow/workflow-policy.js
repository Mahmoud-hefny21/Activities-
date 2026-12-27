const { isDeepStrictEqual } = require('node:util');
const ROLE_NAMES = require('../staff/role-names.json');
const roles = [
  'admin',
  'software_development',
  'president',
  'vice_president',
  'head',
  'supervisor',
  'pr',
  'english',
  'security',
  'sso',
  'dean',
  'miu_events'
];
const types = ['event', 'feed', 'sponsor', 'booth', 'entry_permit', 'year_plan', 'speaker', 'speaker_miu', 'speaker_public'];
const actions = ['approve', 'reject', 'request_changes', 'comment', 'forward', 'assign', 'history', 'view_all'];
const common = {
  title: ['Title', 'text', 140, true],
  description: ['Description', 'textarea', 2000],
  date: ['Date', 'date', 40],
  time: ['Time', 'time', 40],
  location: ['Location', 'text', 140],
  image: ['Image', 'image', 4194304]
};
const fields = {
  event: {
    ...common,
    endTime: ['End time', 'time', 40],
    budget: ['Budget', 'text', 80],
    registrationEnabled: ['Registration enabled', 'boolean'],
    attendanceEnabled: ['Record attendance', 'boolean'],
    attendanceAudience: ['Audience', 'audience']
  },
  feed: {
    title: common.title,
    description: common.description,
    image: ['Cover photo or video', 'image', 4194304],
    images: ['More photos and videos', 'media']
  },
  sponsor: Object.fromEntries(
    [
      'sponsorName',
      'sponsorCompany',
      'sponsorContact',
      'sponsorEmail',
      'sponsorPhone',
      'sponsorType',
      'sponsorAmount',
      'sponsorBenefits',
      'sponsorDescription',
      'sponsorLogo',
      'sponsorAttachment',
      'sponsorNotes'
    ].map(key => [
      key,
      [
        key
          .replace(/^sponsor/, '')
          .replace(/([A-Z])/g, ' $1')
          .trim(),
        key === 'sponsorLogo'
          ? 'image'
          : key === 'sponsorAttachment'
            ? 'file'
            : key.includes('Description') || key.includes('Notes') || key.includes('Benefits')
              ? 'textarea'
              : 'text',
        ['sponsorLogo', 'sponsorAttachment'].includes(key) ? 4194304 : 2000,
        key === 'sponsorName'
      ]
    ])
  ),
  booth: {
    ...common,
    ...Object.fromEntries(
      [
        'boothName',
        'boothPurpose',
        'boothDescription',
        'boothLocation',
        'boothSize',
        'boothEquipment',
        'boothSetupDate',
        'boothOpenDate',
        'boothCloseDate',
        'boothContact',
        'boothNotes'
      ].map(key => [
        key,
        [
          key
            .replace(/^booth/, '')
            .replace(/([A-Z])/g, ' $1')
            .trim(),
          key.includes('Date') ? 'date' : key.includes('Description') || key.includes('Notes') ? 'textarea' : 'text',
          2000,
          key === 'boothName'
        ]
      ])
    )
  },
  entry_permit: {
    title: common.title,
    description: common.description,
    date: common.date,
    time: common.time,
    location: common.location,
    permitItems: ['Permit items', 'permit', 0, true]
  },
  // The activities come from the uploaded Excel sheet; reviewers read them in the description and request changes to replace the file.
  year_plan: { title: common.title, description: ['Plan activities', 'textarea', 20000] },
  speaker: Object.fromEntries(
    [
      'speakerName',
      'jobTitleCompany',
      'linkedinProfile',
      'proposedTopic',
      'speakerSelectionReason',
      'expectedStudentBenefit',
      'shortBio',
      'sessionFormat',
      'availability',
      'specialRequirements',
      'speakerAttachments'
    ].map(key => [
      key,
      [
        key
          .replace(/([A-Z])/g, letter => ' ' + letter.toLowerCase())
          .replace(/^./, letter => letter.toUpperCase())
          .replace('Linkedin', 'LinkedIn'),
        key === 'speakerAttachments'
          ? 'speaker_files'
          : ['speakerSelectionReason', 'expectedStudentBenefit', 'shortBio', 'specialRequirements'].includes(key)
            ? 'textarea'
            : 'text',
        ['speakerName'].includes(key)
          ? 160
          : ['linkedinProfile', 'availability'].includes(key)
            ? 500
            : ['jobTitleCompany', 'proposedTopic'].includes(key)
              ? 300
              : 2000,
        ['speakerName', 'jobTitleCompany', 'proposedTopic'].includes(key)
      ]
    ])
  )
};
fields.speaker_miu = fields.speaker;
fields.speaker_public = fields.speaker;
class WorkflowError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new WorkflowError(status, message);
};
const clone = value => JSON.parse(JSON.stringify(value));
const clean = (value, max = 2000) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// Approval steps saved before events had an end time name only 'time': whoever sees or corrects it has the end time too.
const withEndTime = (type, ids) => (type === 'event' && ids?.includes('time') && !ids.includes('endTime') ? [...ids, 'endTime'] : ids);
const descriptors = type =>
  Object.entries(fields[type] || {}).map(([id, [label, kind, maxLength, required]]) => ({
    id,
    label,
    kind,
    maxLength,
    required: !!required
  }));
// Why a custom role cannot review `type` requests with the permissions a stage grants it. Codes: 'disabled',
// 'inbox' (request inbox off), 'type' (request type not selected), 'permission' (an action the role does not allow).
function customRoleProblems(custom, type, granted = []) {
  const found = [];
  if (!custom.enabled) found.push('disabled');
  if (!custom.modules?.includes('requests')) found.push('inbox');
  if (!custom.requestTypes?.includes(type)) found.push('type');
  if (granted.some(action => !custom.permissions?.includes(action))) found.push('permission');
  return found;
}
const problemText = {
  disabled: () => 'is disabled',
  inbox: () => 'does not have the request inbox turned on',
  type: type => `is not set up for ${type.replace(/_/g, ' ')} requests`
};
function validateDefinition(input, type, customRoles = []) {
  if (!types.includes(type)) fail(400, 'Unknown request type.');
  if (!input || !Array.isArray(input.stages) || !input.stages.length || input.stages.length > 20) fail(422, 'Add between 1 and 20 stages.');
  const stages = input.stages.map((raw, index) => {
    const id = clean(raw.id, 40);
    if (!/^[a-z][a-z0-9_-]{0,39}$/.test(id)) fail(422, 'Stage IDs must be stable lowercase identifiers.');
    const name = clean(raw.name, 100);
    if (!name || !Array.isArray(raw.roles) || !raw.roles.length) fail(422, `Stage ${index + 1} needs a name and at least one reviewer.`);
    for (const role of raw.roles) {
      if (roles.includes(role)) continue;
      const custom = customRoles.find(item => item.key === role);
      if (!custom)
        fail(
          422,
          `Choose who reviews "${name}".${require('../staff/staff-role-keys').isCustomRole(role) ? ' A custom role used in this stage no longer exists.' : ''}`
        );
      const [problem] = customRoleProblems(custom, type);
      if (problem)
        fail(
          422,
          `${custom.name} ${problemText[problem](type)}, so it cannot review "${name}". Remove it from this stage, or update the role first.`
        );
    }
    if (!['any', 'all_roles'].includes(raw.approvalRule)) fail(422, 'Choose one reviewer or all assigned roles.');
    const permissions = {};
    for (const role of raw.roles) {
      const allowed = raw.permissions?.[role] || [];
      if (!Array.isArray(allowed) || allowed.some(action => !actions.includes(action))) fail(422, 'Unknown workflow permission.');
      const custom = customRoles.find(item => item.key === role),
        beyond = custom ? allowed.filter(action => !custom.permissions.includes(action)) : [];
      if (beyond.length)
        fail(
          422,
          `${custom.name} cannot receive ${beyond.map(action => action.replace(/_/g, ' ')).join(', ')} in "${name}" because the role does not allow it. Remove it from the stage, or add it to the role.`
        );
      permissions[role] = [...new Set(allowed)];
      if (raw.approvalRule === 'all_roles' && !allowed.includes('approve'))
        fail(422, `${custom?.name || ROLE_NAMES[role]} must be allowed to approve in ${name}, because every role has to approve there.`);
    }
    if (!raw.automatic && !Object.values(permissions).some(allowed => allowed.includes('approve')))
      fail(422, `Assign approval permission to at least one role in ${name}.`);
    const editableFields = raw.editableFields;
    const reviewFields = raw.reviewFields || Object.keys(fields[type]);
    if (!Array.isArray(reviewFields) || !reviewFields.length || reviewFields.some(field => !Object.hasOwn(fields[type], field)))
      fail(422, `Choose valid inspectable fields for ${name}.`);
    if (!Array.isArray(editableFields) || editableFields.some(field => !Object.hasOwn(fields[type], field)))
      fail(422, `Choose valid revision fields for ${name}.`);
    if (editableFields.some(field => !reviewFields.includes(field)))
      fail(422, `Reviewers in ${name} must see the fields they can send back for corrections.`);
    if (Object.values(permissions).some(list => list.includes('request_changes')) && !editableFields.length)
      fail(422, `${name} can request corrections, so choose at least one field that can be corrected.`);
    return {
      id,
      name,
      roles: [...new Set(raw.roles)],
      reviewFields: [...new Set(reviewFields)],
      enabled: raw.enabled !== false,
      next: clean(raw.next, 40),
      resubmit: clean(raw.resubmit || id, 40),
      approvalRule: raw.approvalRule,
      permissions,
      editableFields: [...new Set(editableFields)],
      commentOnApprove: raw.commentOnApprove === true,
      automatic: raw.automatic === true,
      requireAllRevisions: raw.requireAllRevisions !== false,
      escalationTargets: Array.isArray(raw.escalationTargets) ? [...new Set(raw.escalationTargets.map(value => clean(value, 40)))] : []
    };
  });
  const byId = new Map(stages.map(stage => [stage.id, stage]));
  if (byId.size !== stages.length) fail(422, 'Stage IDs must be unique.');
  const start = clean(input.start, 40);
  if (!byId.has(start)) fail(422, 'Choose a valid starting stage.');
  for (const stage of stages) {
    if ((stage.next && !byId.has(stage.next)) || !byId.has(stage.resubmit) || (stage.enabled && !byId.get(stage.resubmit).enabled))
      fail(422, `Invalid next or revision stage for ${stage.name}.`);
    if (stage.automatic && stage.enabled && (stage.editableFields.length || !stage.next))
      fail(422, `${stage.name} moves on by itself, so it needs a stage after it and no fields to correct.`);
    for (const target of stage.escalationTargets)
      if (!byId.has(target) || !byId.get(target).enabled || target === stage.id) fail(422, 'Escalation must target another enabled stage.');
    const seen = new Set();
    let next = stage;
    while (next) {
      if (seen.has(next.id)) fail(422, `${stage.name} leads back to itself. Choose a later stage after it.`);
      seen.add(next.id);
      next = byId.get(next.next);
    }
  }
  const reachable = new Set();
  let cursor = byId.get(start);
  while (cursor) {
    reachable.add(cursor.id);
    cursor = byId.get(cursor.next);
  }
  for (const stage of stages)
    if (stage.enabled && !reachable.has(stage.id))
      fail(422, `No stage leads to ${stage.name}. Choose it after another stage, turn it off or remove it.`);
  if (!stages.some(stage => stage.enabled && !stage.automatic)) fail(422, 'Keep at least one stage on where somebody approves.');
  for (const stage of stages)
    for (const target of stage.escalationTargets) {
      let next = byId.get(stage.next),
        found = false;
      while (next) {
        if (next.id === target) found = true;
        next = byId.get(next.next);
      }
      if (!found) fail(422, 'Escalation may only move forward along the configured path.');
    }
  return { type, name: clean(input.name, 120) || type, start, enabled: input.enabled !== false, stages };
}
function defaults(type) {
  const order =
    type === 'entry_permit'
      ? [
          ['supervisor', 'Faculty Advisor'],
          ['pr', 'Public Relations review'],
          ['security', 'Security Office'],
          ['pr_final', 'Public Relations final approval']
        ]
      : type === 'speaker_miu'
        ? [['dean', 'Dean of Student Life']]
        : type === 'speaker_public'
          ? [
              ['president', 'Club review'],
              ['supervisor', 'Faculty Advisor'],
              ['dean', 'Dean of Student Life']
            ]
          : type === 'speaker'
            ? [
                ['supervisor', 'Faculty Advisor'],
                ['dean', 'Dean of Student Life']
              ]
            : [
                ['supervisor', 'Faculty Advisor'],
                ['pr', 'Public Relations'],
                ['english', 'English Department'],
                ['dean', 'Dean of Student Life']
              ];
  return validateDefinition(
    {
      name: `${type.replace('_', ' ')} approval`,
      enabled: true,
      start: order[0][0],
      stages: order.map(([id, name], index) => {
        const role = id === 'pr_final' ? 'pr' : id;
        return {
          id,
          name,
          enabled: true,
          roles: [role],
          next: order[index + 1]?.[0] || '',
          resubmit: id,
          approvalRule: 'any',
          permissions: { [role]: ['approve', 'reject', 'request_changes', 'comment', 'forward', 'assign', 'history', 'view_all'] },
          editableFields: Object.keys(fields[type])
        };
      })
    },
    type
  );
}
// The names the first version gave its own stages; a name the administrator typed stays.
const OLD_STAGE_NAMES = { supervisor: /^(?:club )?supervisor$/i, pr: /^PR$/, english: /^English$/, security: /^Security$/, dean: /^Dean$/ };
function stageName(stage) {
  if (OLD_STAGE_NAMES[stage?.id]?.test(stage.name)) return ROLE_NAMES[stage.id];
  return stage?.name?.replace(/^PR (review|final approval)$/, `${ROLE_NAMES.pr} $1`);
}
function assignments(actor) {
  return actor?.assignments?.length ? actor.assignments : actor ? [actor] : [];
}
function sameEmail(left, right) {
  return (
    String(left || '')
      .trim()
      .toLowerCase() ===
    String(right || '')
      .trim()
      .toLowerCase()
  );
}
function permitted(actor, role, action) {
  if (!require('../staff/staff-role-keys').isCustomRole(role)) return true;
  return !!actor?.customRoles?.some(
    custom => custom.key === role && custom.enabled && custom.modules.includes('requests') && custom.permissions.includes(action)
  );
}
function scoped(actor, role, record) {
  if (require('../staff/staff-role-keys').isCustomRole(role)) {
    const custom = actor?.customRoles?.find(item => item.key === role && item.enabled && item.modules.includes('requests'));
    const type =
      record.workflow?.definition.type ||
      record.type ||
      (record.hostingType === 'miu' ? 'speaker_miu' : record.requesterType === 'club' ? 'speaker' : 'speaker_public');
    if (!custom || !custom.requestTypes.includes(type)) return false;
    return assignments(actor).some(
      assignment =>
        assignment.role === role &&
        (custom.scope === 'global' || (assignment.assignedClubIds || []).map(Number).includes(Number(record.clubId)))
    );
  }
  return assignments(actor).some(
    assignment =>
      assignment.role === role &&
      (['president', 'vice_president', 'head'].includes(role)
        ? Number(assignment.clubId) === Number(record.clubId) &&
          (role !== 'head' || actor.email === record.assignedHeadEmail || actor.email === record.workflow?.ownerEmail)
        : role === 'supervisor'
          ? (assignment.assignedClubIds || []).map(Number).includes(Number(record.clubId))
          : true)
  );
}
// A head given this kind of content in this club follows and corrects its requests like the president (never as a reviewer).
function grantedContent(actor, record) {
  const { CONTENT_PERMISSION } = require('../clubs/head-permissions');
  return assignments(actor).some(
    item =>
      item.role === 'head' && Number(item.clubId) === Number(record.clubId) && item.permissions?.includes(CONTENT_PERMISSION[record.type])
  );
}
function owner(actor, record) {
  return (
    !!actor &&
    (actor.admin ||
      actor.email === record.requesterEmail ||
      ['president', 'vice_president', 'head'].some(role => scoped(actor, role, record)) ||
      grantedContent(actor, record))
  );
}
function eligibleRoles(actor, record, stage) {
  if (!actor || actor.email === record.workflow?.ownerEmail) return [];
  return stage.roles.filter(
    role =>
      ((actor.admin && role === 'admin') || scoped(actor, role, record)) &&
      (!record.workflow.assignedEmails?.length || record.workflow.assignedEmails.some(email => sameEmail(email, actor.email)))
  );
}
function mayView(actor, record) {
  if (!record.workflow) return false;
  if (owner(actor, record)) return true;
  return record.workflow.definition.stages.some(stage =>
    stage.roles.some(
      role =>
        scoped(actor, role, record) &&
        ((stage.id === record.workflow.stageId &&
          (!record.workflow.assignedEmails?.length || record.workflow.assignedEmails.some(email => sameEmail(email, actor.email)))) ||
          (stage.permissions[role]?.includes('view_all') && permitted(actor, role, 'view_all')))
    )
  );
}
// Before the first approval, the president, a vice president and the heads who manage this kind of content (Media, or the
// permission) may delete what their club sent. Never a speaker request, which has no content type.
function clubMayTakeBack(actor, record) {
  const flow = record.workflow;
  if (
    !record.type ||
    !['review', 'changes_requested'].includes(flow.state) ||
    flow.history.some(event => ['approve', 'forward'].includes(event.action))
  )
    return false;
  return (
    grantedContent(actor, record) ||
    assignments(actor).some(
      item =>
        Number(item.clubId) === Number(record.clubId) &&
        (['president', 'vice_president'].includes(item.role) ||
          (item.role === 'head' && record.type !== 'entry_permit' && /\bmedia\b/i.test(item.committee || '')))
    )
  );
}
// The administrator and the approval team that reviews this request may delete it for good, whatever its state.
// Custom roles never may: deleting is not in their permissions. The club may only take back its own content (below).
function mayDelete(actor, record) {
  return (
    !!actor?.admin ||
    clubMayTakeBack(actor, record) ||
    record.workflow.definition.stages.some(stage =>
      stage.roles.some(
        role => ['supervisor', 'pr', 'english', 'security', 'sso', 'dean', 'miu_events'].includes(role) && scoped(actor, role, record)
      )
    )
  );
}
function authorize(actor, record, action) {
  if (!mayView(actor, record)) fail(404, 'Request not found.');
  const flow = record.workflow,
    stage = flow.definition.stages.find(item => item.id === flow.stageId);
  if (flow.state !== 'review' || !stage) fail(409, 'This request is not awaiting a review decision.');
  const allowed = eligibleRoles(actor, record, stage).filter(
    role => stage.permissions[role]?.includes(action) && permitted(actor, role, action)
  );
  if (!allowed.length) fail(403, 'This action is not permitted at the current stage.');
  return { stage, role: allowed[0] };
}
function visibleFields(record) {
  return Object.fromEntries(
    Object.keys(fields[record.type || 'speaker']).map(key => {
      const kind = fields[record.type || 'speaker'][key][1];
      return [key, record[key] ?? (kind === 'boolean' ? false : kind === 'media' ? [] : '')];
    })
  );
}
function revisionPatch(record, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch) || !Object.keys(patch).length)
    fail(422, 'Enter the requested corrections.');
  const allowed = withEndTime(record.type, record.workflow.revisionFields || []),
    result = {};
  for (const [key, value] of Object.entries(patch)) {
    if (!allowed.includes(key) || !Object.hasOwn(fields[record.type || 'speaker'], key))
      fail(403, `Field ${key} is locked for this revision.`);
    const [label, kind, maxLength, required] = fields[record.type || 'speaker'][key];
    if (kind === 'boolean') {
      if (typeof value !== 'boolean') fail(422, `${label} must be true or false.`);
      result[key] = value;
    } else if (kind === 'media') {
      // Feed post extras: a list of uploaded links (checked against Cloudinary by the server before saving).
      const link = item =>
        typeof item === 'string'
          ? item
          : item &&
              typeof item === 'object' &&
              !Array.isArray(item) &&
              Object.keys(item).every(field => ['url', 'publicId'].includes(field)) &&
              typeof item.url === 'string' &&
              (item.publicId === undefined || typeof item.publicId === 'string')
            ? item.url
            : '';
      if (!Array.isArray(value) || value.length > 9 || value.some(item => !link(item) || link(item).length > 2000))
        fail(422, `Provide valid ${label}.`);
      result[key] = value.map(item =>
        typeof item === 'string' ? item : { url: item.url, ...(item.publicId ? { publicId: item.publicId.slice(0, 300) } : {}) }
      );
    } else if (['permit', 'speaker_files'].includes(kind)) {
      if (!Array.isArray(value) || !value.length || value.length > 100) fail(422, `Provide valid ${label}.`);
      if (kind === 'permit')
        result[key] = value.map(row => {
          if (
            !row ||
            Object.keys(row).some(field => !['quantity', 'number', 'details', '_id'].includes(field)) ||
            !Number.isSafeInteger(Number(row.quantity)) ||
            Number(row.quantity) < 1 ||
            Number(row.quantity) > 10000 ||
            !clean(row.number, 80) ||
            !clean(row.details, 1000)
          )
            fail(422, 'Complete every permit row.');
          return { quantity: Number(row.quantity), number: clean(row.number, 80), details: clean(row.details, 1000) };
        });
      else result[key] = clone(value); // Attachment ownership is verified by the existing upload service before saving.
    } else {
      if (typeof value !== 'string' || value.length > maxLength || (required && !value.trim()))
        fail(422, `Provide a valid ${label} (${maxLength} characters maximum).`);
      if (
        kind === 'date' &&
        value &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)
      )
        fail(422, `Choose a valid ${label}.`);
      if (kind === 'time' && value && !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) fail(422, 'Choose a valid time.');
      if (kind === 'audience' && !['members', 'all_students'].includes(value)) fail(422, 'Choose a valid audience.');
      if (key === 'sponsorEmail' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) fail(422, 'Enter a valid sponsor email address.');
      result[key] = value.trim();
    }
  }
  if (!Object.entries(result).some(([key, value]) => !isDeepStrictEqual(value, record[key])))
    fail(422, 'Change at least one requested field before resubmitting.');
  return result;
}
module.exports = {
  roles,
  types,
  actions,
  fields,
  descriptors,
  withEndTime,
  validateDefinition,
  customRoleProblems,
  defaults,
  assignments,
  scoped,
  permitted,
  owner,
  eligibleRoles,
  mayView,
  mayDelete,
  clubMayTakeBack,
  authorize,
  visibleFields,
  revisionPatch,
  stageName,
  WorkflowError,
  fail,
  clone,
  clean
};
