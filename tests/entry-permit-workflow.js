// Pure workflow and visibility checks; no database, server startup, or credentials are used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const serverSource = require('./helpers/server-source').serverSource();
const modelsSource = fs.readFileSync(path.join(root, 'database/app-models.js'), 'utf8').replace(/\r\n/g, '\n');
const transitionMatch = serverSource.match(/function committeeNextStage\(role, action, record\) \{[\s\S]*?\n\}/);
const prSkipMatch = serverSource.match(/function shouldSendPrApprovalToDean\(record\) \{[\s\S]*?\n\}/);
const { canCommitteeAccess: canAccess } = require('../services/workflow/committee-workflow');
const { pageHtml } = require('./page-html');
assert.ok(transitionMatch, 'Committee transition policy exists.');
assert.ok(prSkipMatch, 'PR resubmission routing policy exists.');
const policy = `${prSkipMatch[0]}\n${transitionMatch[0]}`;
const sandbox = {};
vm.runInNewContext(`${policy}\nglobalThis.policy = { committeeNextStage };`, sandbox);
const { committeeNextStage: next } = sandbox.policy;

const permit = { type: 'entry_permit', status: 'pending_pr' };
assert.equal(next('pr', 'approve', permit), 'pending_security');
assert.equal(next('security', 'approve', { ...permit, status: 'pending_security' }), 'pending_pr');
assert.equal(
  next('pr', 'approve', { ...permit, status: 'pending_pr', workflowHistory: [{ role: 'security', action: 'approve' }] }),
  'approved'
);
assert.equal(next('dean', 'approve', { ...permit, status: 'approved' }), null);
assert.equal(next('security', 'request_edit', { ...permit, status: 'pending_security' }), 'changes_requested');
assert.equal(next('dean', 'approve', { type: 'event', status: 'pending_dean' }), 'published');
for (const type of ['feed', 'sponsor', 'booth']) {
  assert.equal(next('pr', 'approve', { type, status: 'pending_pr' }), 'pending_english');
  assert.equal(next('dean', 'approve', { type, status: 'pending_dean' }), 'published');
}
assert.equal(next('pr', 'approve', { type: 'event', status: 'pending_pr' }), 'pending_english');

for (const role of ['pr', 'dean']) assert.equal(canAccess(role, 'entry_permit'), true);
assert.equal(canAccess('security', 'entry_permit'), true);
assert.equal(canAccess('security', 'event'), false);
assert.equal(canAccess('english', 'entry_permit'), false);
assert.equal(canAccess('english', 'event'), true);
assert.equal(canAccess('security', 'sponsor'), false);
assert.equal(canAccess('pr', 'entry_permit'), true);
assert.equal(canAccess('sso', 'entry_permit'), false, 'SSO does not review Entry Permits.');
for (const type of ['feed', 'sponsor', 'booth']) assert.equal(canAccess('english', type), true);
assert.equal(canAccess('english', 'event'), true);
for (const type of ['application', 'attendance', 'entry_permit']) assert.equal(canAccess('english', type), false);

assert.match(serverSource, /const attendanceApprovalStages = \{ pr: 'pending_pr', sso: 'pending_sso', dean: 'pending_dean' \}/);
assert.match(
  serverSource,
  /if \(!stage\)\s+return res\s+\.status\(403\)\s+\.json\(\{\s+message: 'Attendance review is available to Public Relations, Student Support Office, and Dean of Student Life accounts\.'/
);
assert.match(
  serverSource,
  /\/\/ Attendance history stays inside the leader's own club[^\n]*\n[^\n]*\n\s+const shared = await collaboration\.sharedEvents\(Club, \[req\.clubAccount\.clubId\]\);\n\s+const filter = \{\s+\$or: \[\s+\{ clubId: req\.clubAccount\.clubId \},/
);

const clubPublishingFields = serverSource.match(/const contentClubField = \{[^}]+\}/)?.[0] || '';
for (const field of ["event: 'events'", "feed: 'posts'", "sponsor: 'sponsors'", "booth: 'booths'"])
  assert.ok(clubPublishingFields.includes(field));
assert.ok(!clubPublishingFields.includes('entry_permit'), 'Entry Permits are never copied to public club content.');
assert.match(
  serverSource,
  /function toPublicClubRecord\(record\)\s*\{\s*const club = sanitizePublicClub\(toApiRecord\(record\)\)/,
  'Published content remains available in the public club data.'
);
const { sanitizePublicClub } = require('../services/clubs/public-club-media');
const publicShape = sanitizePublicClub({
  id: 1,
  events: [{ title: 'Public event' }],
  posts: [{ text: 'Internal feed' }],
  sponsors: [{}],
  booths: [{}],
  memberRoster: [{}]
});
assert.equal(publicShape.memberRoster, undefined, 'The member roster never leaves the server.');
for (const [field, count] of [
  ['events', 1],
  ['posts', 1],
  ['sponsors', 1],
  ['booths', 1]
])
  assert.equal(publicShape[field]?.length, count, 'Existing published public content remains available.');
assert.equal(publicShape.events[0].title, 'Public event');
assert.ok(!clubPublishingFields.includes('attendance'), 'Attendance review records are never copied into public club content.');
const deanHandler = serverSource.match(/app\.post\('\/api\/committee\/requests\/:id\/action'[\s\S]*?\n\}\);/)?.[0] || '';
assert.match(
  deanHandler,
  /nextStatus === 'published' && record.type !== 'entry_permit'/,
  'Public content types still publish after Dean approval.'
);
assert.match(
  deanHandler,
  /if \(publishesEvent\) \{[\s\S]*?await [^;]+publishLegacyEvent\(/,
  'Legacy event approval uses transactional publication.'
);
assert.ok(
  deanHandler.includes("record.type === 'entry_permit' && req.clubAccount.role === 'dean'"),
  'The Dean cannot take action on Entry Permits.'
);
assert.ok(
  serverSource.includes("const wasPublished = record.status === 'published'"),
  'Returning an internal permit must not treat it as public content.'
);
const { validEntryPermitItems } = require('../services/content/request-fields');
assert.ok(serverSource.includes('!validEntryPermitItems('), 'Entry Permit submissions validate the structured request rows.');
assert.equal(validEntryPermitItems([{ quantity: 2, number: 'A1', details: 'Speakers' }]), true);
for (const row of [
  { quantity: 0, number: 'A1', details: 'x' },
  { quantity: 1, number: ' ', details: 'x' },
  { quantity: 1, number: 'A1', details: '' }
])
  assert.equal(validEntryPermitItems([row]), false);
assert.equal(validEntryPermitItems([]), false);
assert.ok(
  /permitItems: \[\s+\{/.test(modelsSource) && modelsSource.includes('details: { type: String, trim: true, maxlength: 1000 }'),
  'Structured permit quantities, numbers, and details are persisted.'
);
const dashboardForm = fs.readFileSync(path.join(root, 'client/components/club-dashboard/entry-permit-dialog.jsx'), 'utf8');
assert.ok(
  dashboardForm.includes("fetch('/api/club/content/entry_permit'") && dashboardForm.includes('permitItems'),
  'Club dashboard form submits structured Entry Permit requests.'
);
const reviewDialog = fs.readFileSync(path.join(root, 'client/components/staff/committee-review-parts.jsx'), 'utf8');
assert.ok(reviewDialog.includes('<h3>People and items requested</h3>'), 'Reviewers see permit rows in the request details.');

const securityPage = pageHtml('/dashboards/security-dashboard.html');
assert.ok(securityPage.includes('Security Office'));
assert.ok(securityPage.includes('Approve &amp; send back to Public Relations'));
const attendanceDashboard = fs.readFileSync(path.join(root, 'client/components/attendance/attendance-manager.jsx'), 'utf8');
assert.ok(attendanceDashboard.includes('Student Support Office approved · Internal'));
// Attendance: PR -> SSO, and SSO's approval is final.
assert.ok(serverSource.includes("update.$set = { approvalStatus: role === 'pr' ? 'pending_sso' : 'approved' }"));
assert.match(
  serverSource,
  /if \(role === 'dean'\)\s+return res\s+\.status\(403\)\s+\.json\(\{\s+message:\s+'Attendance approval ends with Student Support Office\./,
  'The Dean edits attendance lists but never approves them.'
);
console.log(
  'Workflow checks passed: public content retains PR → English → Dean; Entry Permits follow PR → Security Office → PR final approval and remain read-only for the Dean; attendance approvals remain internal.'
);
