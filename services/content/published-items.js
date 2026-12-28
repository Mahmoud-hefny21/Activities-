// What a published request looks like on the club's page, and the notices about it.
const ROLE_NAMES = require('../staff/role-names.json');
const { Club, ContentRequest, AuditLog } = require('../../database/app-models');
const { contentSingularLabel } = require('./request-fields');
const collaboration = require('./collaboration');
const { site } = require('../platform/site-state');
const { withoutReturns } = require('../workflow/workflow-returns');

const committeeStage = {
  supervisor: 'pending_supervisor',
  pr: 'pending_pr',
  english: 'pending_english',
  security: 'pending_security',
  dean: 'pending_dean'
};
const committeeRoleLabels = ROLE_NAMES;

// An approved year plan replaces the club's public calendar as a whole.
function publishYearPlan(club, record) {
  club.yearPlan = Array.isArray(record.yearPlanEntries) ? record.yearPlanEntries : [];
  club.yearPlanUpdatedAt = new Date();
}
const contentClubField = { event: 'events', feed: 'posts', sponsor: 'sponsors', booth: 'booths' };
// Club stories are feed requests marked format 'story'; once approved they live in club.stories (shown for 24 hours).
const clubFieldFor = record => (record?.type === 'feed' && record?.format === 'story' ? 'stories' : contentClubField[record?.type]);

function addCommitteeClubImage(record) {
  const { _id, __v, ...item } = typeof record.toObject === 'function' ? record.toObject() : record;
  const club = site.clubs.find(entry => Number(entry.id) === Number(item.clubId));
  return { ...item, clubImage: club?.image || '' };
}

// Remove a published item from the club's content list for a request.
async function takeOffClub(record) {
  const club = await Club.findOne({ id: record.clubId });
  if (!club) return;
  removePublishedItem(club, record);
  await club.save();
}

function removePublishedItem(club, record) {
  const field = clubFieldFor(record);
  if (!club || !field) return;
  const matchesRequest = item =>
    Number(item.requestId) === Number(record.id) ||
    (!item.requestId && item.title === record.title && item.date === record.date && item.description === record.description);
  club[field] = (club[field] || []).filter(item => !matchesRequest(item));
}

// The published item stored on the club document after the Dean approves.
function buildPublishedItem(record, club) {
  const item = {
    requestId: record.id,
    contentType: record.type,
    title: record.title,
    date: record.date,
    time: record.time,
    location: record.location,
    budget: record.budget,
    description: record.description,
    image: record.image || club.image,
    createdAt: record.createdAt,
    // Scheduled content shows (and stories count their 24 hours) from when it went live, not from the request date.
    ...(record.publishAt && record.publishedAt ? { publishedAt: record.publishedAt } : {})
  };
  // Clubs that accepted the invitation share this one item on their View Club pages.
  const collaboratorIds = collaboration.acceptedIds(record);
  if (collaboratorIds.length && collaboration.allowsCollaborators(record.type, record.format)) item.collaboratorIds = collaboratorIds;
  if (record.type === 'event') {
    // An end time staff set in the attendance settings wins over the club's.
    const settings = { ...(record.endTime ? { endTime: record.endTime } : {}), ...record.attendanceSettings };
    if (Object.keys(settings).length) {
      item.attendanceSettings = settings;
      item.capacity = settings.registrationCapacity ?? null;
    }
    item.registrationEnabled = record.registrationEnabled !== false;
    // Attendance does not need registration: without it, any student in the audience can check in.
    item.attendanceEnabled = record.attendanceEnabled === true;
    item.attendanceAudience = record.attendanceAudience === 'members' ? 'members' : 'all_students';
  }
  if (record.type === 'sponsor') {
    Object.assign(item, {
      sponsorName: record.sponsorName,
      sponsorCompany: record.sponsorCompany,
      sponsorContact: record.sponsorContact,
      sponsorEmail: record.sponsorEmail,
      sponsorPhone: record.sponsorPhone,
      sponsorType: record.sponsorType,
      sponsorAmount: record.sponsorAmount,
      sponsorBenefits: record.sponsorBenefits,
      sponsorDescription: record.sponsorDescription,
      sponsorLogo: record.sponsorLogo || '',
      sponsorAttachment: record.sponsorAttachment || '',
      sponsorNotes: record.sponsorNotes
    });
  }
  if (record.type === 'booth') {
    Object.assign(item, {
      boothName: record.boothName,
      boothPurpose: record.boothPurpose,
      boothDescription: record.boothDescription,
      boothLocation: record.boothLocation,
      boothSize: record.boothSize,
      boothEquipment: record.boothEquipment,
      boothSetupDate: record.boothSetupDate,
      boothOpenDate: record.boothOpenDate,
      boothCloseDate: record.boothCloseDate,
      boothContact: record.boothContact,
      boothNotes: record.boothNotes
    });
  }
  if (record.type === 'feed') {
    item.author = club.name;
    item.text = record.description;
    // Extra photos/videos show in the post's swipeable carousel after the first one.
    if (Array.isArray(record.images) && record.images.length) item.images = [...record.images];
    if (record.format === 'story') item.format = 'story';
  }
  return item;
}

// Shared type-aware notice text for club notifications.
function contentNotice(roleLabel, action, type, comment) {
  const label = contentSingularLabel(type);
  if (action === 'request_edit') return `${roleLabel} requested edits: ${comment}`;
  if (action === 'reject') return `${roleLabel} rejected the ${label}.`;
  if (action === 'comment') return `${roleLabel} sent a comment on the ${label}.`;
  if (action === 'delete') return `${roleLabel} deleted this ${label}.`;
  if (action === 'restarted_review') return `${roleLabel} restarted review and sent this note: ${comment}`;
  return `${roleLabel} updated the ${label}.`;
}

function shapeClubContentRecord(record) {
  const { _id, __v, ...rest } = record;
  if (rest.workflow) rest.workflow = withoutReturns(rest.workflow);
  const privateReturnEvents = (rest.workflowHistory || []).filter(
    event => event.role === 'dean' && ['returned_to_pr', 'returned_to_english', 'returned_to_security'].includes(event.action)
  );
  const privateReturnComments = new Set(privateReturnEvents.map(event => event.comment).filter(Boolean));
  rest.workflowHistory = (rest.workflowHistory || []).map(event =>
    privateReturnComments.has(event.comment) && ['returned_to_pr', 'returned_to_english', 'returned_to_security'].includes(event.action)
      ? { ...event, comment: '' }
      : event
  );
  rest.commentHistory = (rest.commentHistory || []).filter(entry => entry.role !== 'dean' || !privateReturnComments.has(entry.text));
  if (rest.comments?.dean) {
    rest.comments = {
      ...rest.comments,
      dean: rest.comments.dean
        .split('\n')
        .filter(line => !privateReturnComments.has(line))
        .join('\n')
    };
  }
  rest.clubNotice = String(rest.clubNotice || '').replace(
    /^(Dean(?: of Student Life)? returned the .*?) with this comment:.*$/,
    '$1 for another review.'
  );
  return rest;
}

function appendCommitteeComment(record, role, text) {
  if (!text || !['pr', 'english', 'security', 'dean'].includes(role)) return;
  record.comments[role] = [record.comments[role], text].filter(Boolean).join('\n').slice(-10000);
  record.commentHistory.push({ role, text, createdAt: new Date() });
  record.hiddenCommentRoles = (record.hiddenCommentRoles || []).filter(hiddenRole => hiddenRole !== role);
}

function appendWorkflowEvent(record, role, action, fromStatus, toStatus, comment = '', actor = {}) {
  if (!Array.isArray(record.workflowHistory)) record.workflowHistory = [];
  record.workflowHistory.push({
    role,
    actorRole: actor.role || role,
    actorEmail: actor.email || '',
    action,
    fromStatus: fromStatus || '',
    toStatus: toStatus || '',
    comment,
    createdAt: new Date()
  });
}

// The highest request number ever used. A deleted request keeps its number, so the registrations and attendance saved
// under it never move to a new request.
async function lastContentId(session = null) {
  const last = await ContentRequest.findOne().sort({ id: -1 }).select('id').session(session).lean();
  const deleted = await AuditLog.find({ action: 'workflow_deleted', targetType: 'content' }).select('targetId').session(session).lean();
  return deleted.reduce((highest, row) => Math.max(highest, Number(row.targetId) || 0), last?.id || 0);
}

// Two submissions in the same moment read the same highest id; the one that loses takes the next number instead of failing.
async function createWithNextContentId(create, attempts = 8) {
  try {
    return await create((await lastContentId()) + 1);
  } catch (error) {
    if (error.code !== 11000 || !error.keyPattern?.id || attempts <= 1) throw error;
    await new Promise(resolve => setTimeout(resolve, Math.random() * 150)); // apart, so they do not collide again
    return createWithNextContentId(create, attempts - 1);
  }
}

module.exports = {
  contentClubField,
  clubFieldFor,
  buildPublishedItem,
  publishYearPlan,
  removePublishedItem,
  committeeRoleLabels,
  createWithNextContentId,
  appendWorkflowEvent,
  shapeClubContentRecord,
  committeeStage,
  addCommitteeClubImage,
  appendCommitteeComment,
  contentNotice,
  takeOffClub,
  lastContentId
};
