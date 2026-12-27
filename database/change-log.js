// What a request really changed in the database: every write in database/models.js is noted here while the request runs, and the
// activity log (services/security/security-audit.js) saves it as "field, before, after". Outside a request nothing is noted.
const { AsyncLocalStorage } = require('node:async_hooks');
const values = require('./values');
const context = new AsyncLocalStorage();
// The records people edit, in the words of the site. Everything else (visits, tokens, queues) is not an edit.
const KINDS = {
  Club: 'Club',
  Application: 'Application',
  ClubAccount: 'Dashboard access',
  StudentAccount: 'Student account',
  ContentRequest: 'Club request',
  SpeakerRequest: 'Speaker request',
  SpeakerInvite: 'Speaker invitation',
  UniversityContent: 'MIU content',
  SiteSetting: 'Website setting',
  CustomStaffRole: 'Dashboard role',
  WorkflowDefinition: 'Approval steps',
  SupervisorReview: 'Faculty Advisor review',
  AttendanceRecord: 'Attendance',
  AttendanceAssignment: 'Attendance team',
  AttendanceActivityClosure: 'End of attendance',
  EventRegistration: 'Event registration',
  EventReport: 'Event report',
  EventEvaluation: 'Event evaluation',
  StudentFeedback: 'Feedback',
  AccountPhoto: 'Account photo',
  Graduate: 'Graduate',
  GraduateCertificate: 'Certificate',
  CertificateTemplate: 'Certificate template',
  FeedInteraction: 'Comment'
};
const SKIP =
  /^(?:_id|__v|id|key|createdAt|updatedAt|registrationRevision|revision|clubName|resubmitTo|supervisorNextStage|submittedAt|questionHistory|answerHistory|removedMembers|officers|workflow|statusHistory|history|studentClubKey|studentAccountId|accountEventKey|registrationKey|lastLoginAt|passwordChangedAt|yearPlanUpdatedAt|created|created?By\w*|updatedBy\w*)$/;
const SECRET = /hash|salt|token|secret|cookie|credential|google|session(?:version|id|key)|publicId|subscription|device|^ip/i;
// Students were told that these answers are anonymous: named in the log, without the value.
const ANONYMOUS = new Set(['EventEvaluation', 'StudentFeedback']);
const CODE =
  /^(?:role|status|type|memberType|itemType|format|interaction|imageFit|requesterType|hostingType|attendanceAudience|membershipStatus)$/;
const words = field => {
  const text = String(field)
    .replace(/^clubId$/, 'club')
    .replace(/^assignedClubIds$/, 'clubs')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const empty = value => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
const isObject = value =>
  Boolean(value) && typeof value === 'object' && !(value instanceof Date) && !Array.isArray(value) && !value.toHexString;
const nameOf = item =>
  String(
    item?.title ||
      item?.name ||
      item?.studentName ||
      item?.speakerName ||
      item?.boothName ||
      item?.sponsorName ||
      item?.label ||
      item?.question ||
      item?.activity ||
      item?.eventTitle ||
      item?.committee ||
      [item?.date, item?.start].filter(Boolean).join(' ') ||
      ''
  ).slice(0, 120);
const roleName = role => (String(role).startsWith('custom_') ? 'Custom role' : words(role));

const start = () => ({ records: new Map(), logged: [], extra: 0 });
const run = (notes, next) => context.run(notes, next);
// Called after each write. A record that is written twice, or again after a retry, keeps its first "before" and last "after".
function note(model, before, after) {
  const notes = context.getStore();
  if (!notes) return;
  if (model === 'AuditLog') {
    if (after) notes.logged.push({ id: after.id, action: after.action });
    return;
  }
  if (!KINDS[model] || (after || before)?.key === 'view-counts') return;
  const key = `${model}:${(after || before)._id}`,
    known = notes.records.get(key);
  if (known) known.after = after;
  else if (notes.records.size < 200) notes.records.set(key, { model, before, after });
  else notes.extra++;
}

function shown(field, value, clubs) {
  if (empty(value)) return '';
  if (value instanceof Date) return value.toISOString();
  if (/^clubId$/.test(field)) return Number(value) ? clubs.get(Number(value)) || `Club ${value}` : '';
  if (field === 'assignedClubIds') return value.map(id => clubs.get(Number(id)) || `Club ${id}`).join(', ');
  if (Array.isArray(value))
    return value
      .filter(item => !/^data:/.test(item))
      .map(item => (isObject(item) ? nameOf(item) || 'Item' : String(item)))
      .join(', ')
      .slice(0, 300);
  if (typeof value === 'boolean') return value;
  const text = String(value);
  if (/^data:/.test(text)) return undefined;
  if (/^https?:\/\//.test(text) && text.length <= 1000) return text;
  return field === 'role' ? roleName(text) : CODE.test(field) ? words(text) : text.slice(0, 300);
}
const rolesOf = (account, clubs) =>
  (account?.roleAssignments?.length ? account.roleAssignments : account?.role ? [account] : [])
    .map(item => {
      const where = [
        item.committee,
        shown(
          'assignedClubIds',
          item.role === 'supervisor' && item.assignedClubIds?.length ? item.assignedClubIds : [item.clubId].filter(Number),
          clubs
        )
      ]
        .filter(Boolean)
        .join(', ');
      return roleName(item.role) + (where ? ` (${where})` : '');
    })
    .join('; ');

function compare(before, after, path, clubs, out) {
  for (const field of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const from = before?.[field],
      to = after?.[field];
    if (SKIP.test(field) || (SECRET.test(field) && !/password/i.test(field)) || (empty(from) && empty(to)) || values.equal(from, to))
      continue;
    // What nobody typed: a new record starts with many of these.
    if ((!before || !after) && [0, false].includes(before ? from : to)) continue;
    if (/^(?:members|applicants)$/.test(field) && !Array.isArray(to ?? from)) continue;
    const name = [...path, words(field)].join(' › ');
    if (/^password(?:Hash)?$/i.test(field)) {
      out.push({ field: name.replace(/ hash$/, '') });
      continue;
    }
    if (isObject(from) || isObject(to)) {
      compare(isObject(from) ? from : {}, isObject(to) ? to : {}, [...path, words(field)], clubs, out);
      continue;
    }
    const items = [...(Array.isArray(from) ? from : []), ...(Array.isArray(to) ? to : [])];
    if (items.length && items.every(isObject)) {
      compareItems(from || [], to || [], [...path, words(field)], clubs, out);
      continue;
    }
    const change = { field: name, from: shown(field, from, clubs), to: shown(field, to, clubs) };
    out.push(change.from === undefined || change.to === undefined ? { field: name } : change);
  }
}
function compareItems(from, to, path, clubs, out) {
  const unique = key =>
    [from, to].every(list => list.every(item => !empty(item[key])) && new Set(list.map(item => String(item[key]))).size === list.length);
  const key = ['id', '_id', 'memberId', 'email', 'key', 'clubId', 'committee', 'title', 'name'].find(unique),
    field = path.join(' › ');
  const idOf = item => (key ? String(item[key]) : JSON.stringify(item)),
    old = new Map(from.map(item => [idOf(item), item])),
    now = new Map(to.map(item => [idOf(item), item]));
  const label = item => nameOf(item) || clubs.get(Number(item.clubId)) || 'Item';
  for (const [id, item] of old) if (!now.has(id)) out.push({ field, from: label(item), to: '' });
  for (const [id, item] of now) {
    if (!old.has(id)) out.push({ field, from: '', to: label(item) });
    else if (!values.equal(old.get(id), item)) compare(old.get(id), item, [...path, label(item)], clubs, out);
  }
  if (key && from.length === to.length && [...old.keys()].every(id => now.has(id)) && [...old.keys()].join() !== [...now.keys()].join())
    out.push({ field: `${field} order` });
}

const clubIdsOf = record =>
  record
    ? [
        record.clubId,
        ...(record.assignedClubIds || []),
        ...(record.roleAssignments || []).flatMap(item => [item.clubId, ...(item.assignedClubIds || [])])
      ]
    : [];
// The clubs whose names the text needs.
const clubIds = notes => [
  ...new Set(
    [...notes.records.values()]
      .flatMap(({ before, after }) => [...clubIdsOf(before), ...clubIdsOf(after)])
      .map(Number)
      .filter(Boolean)
  )
];
// → [{ kind, name, club, how: 'added' | 'edited' | 'removed', fields: [{ field, from, to }], more }]; a field without from/to has no value to show: a password, a picture saved as data, an anonymous answer.
function describe(notes, clubs = new Map(), room = 8000) {
  const edits = [];
  for (const { model, before, after } of notes.records.values()) {
    if (!before && !after) continue;
    const record = after || before,
      found = [];
    if (model === 'ClubAccount') {
      const from = rolesOf(before, clubs),
        to = rolesOf(after, clubs);
      if (from !== to) found.push({ field: 'Roles', from, to });
      if (before && after && before.passwordHash !== after.passwordHash) found.push({ field: 'Password' });
    } else compare(before, after, [], clubs, found);
    if (ANONYMOUS.has(model))
      for (const change of found) {
        delete change.from;
        delete change.to;
      }
    if (before && after && !found.length) continue;
    const fields = [];
    for (const change of found) {
      room -= JSON.stringify(change).length;
      if (room < 0) break;
      fields.push(change);
    }
    if (room < 0 && !fields.length && edits.length) {
      notes.extra++;
      continue;
    }
    edits.push({
      kind: KINDS[model],
      name: nameOf(record) || (model === 'ClubAccount' ? record.email : ''),
      club: (model !== 'Club' && model !== 'ClubAccount' && clubs.get(Number(record.clubId))) || undefined,
      how: !before ? 'added' : !after ? 'removed' : 'edited',
      fields,
      more: found.length - fields.length || undefined
    });
  }
  return edits;
}
module.exports = { start, run, note, clubIds, describe };
