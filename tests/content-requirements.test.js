const test = require('node:test');
const assert = require('node:assert/strict');
const { reviewProblem, correctionProblem } = require('../services/content/content-requirements');
const P = require('../services/workflow/workflow-policy');

const today = '2026-12-26';
const event = { date: today, time: '10:00', endTime: '12:00', location: 'Hall', attendanceAudience: 'members', description: 'Text' };
const booth = { boothPurpose: 'Games', boothLocation: 'Hall', boothSetupDate: '2026-12-27', boothOpenDate: '2026-12-28', boothCloseDate: '2026-12-29', boothContact: 'Sara', date: '2026-12-28' };
const sponsor = { sponsorCompany: 'Co', sponsorContact: 'Sara', sponsorEmail: 's@co.test', sponsorPhone: '0100 000 0000', sponsorAmount: '5000', sponsorDescription: 'Text' };

test('a request goes to review only when it is complete and its dates make sense', () => {
  const event_ = change => reviewProblem('event', { ...event, ...change }, today);
  assert.equal(event_({}), '');
  assert.equal(event_({ endTime: '' }), 'End time is required.');
  assert.equal(event_({ endTime: '10:00' }), 'End time must be after the start time.');
  assert.equal(event_({ time: '99:00' }), 'Choose a valid time.');
  assert.equal(event_({ date: '2026-02-30' }), 'Choose a valid date.');
  assert.equal(event_({ date: '2026-12-25' }), 'Choose a date that has not passed.');
  assert.equal(event_({ publishAt: new Date('2026-12-28T10:00:00Z') }), 'Choose a publication time before the event.');
  assert.equal(reviewProblem('booth', booth, today), '');
  assert.equal(reviewProblem('booth', { ...booth, boothCloseDate: '2026-12-27' }, today), 'Closing date must be on or after the opening date.');
  assert.equal(reviewProblem('booth', { ...booth, boothSetupDate: '2026-12-29' }, today), 'Opening date must be on or after the setup date.');
  assert.equal(reviewProblem('sponsor', sponsor, today), '');
  assert.equal(reviewProblem('sponsor', { ...sponsor, sponsorEmail: 'x' }, today), 'Please enter a valid email address.');
  assert.equal(reviewProblem('sponsor', { ...sponsor, sponsorPhone: '12' }, today), 'Please enter a valid phone number.');
  assert.equal(reviewProblem('feed', {}, today), '');
});

test('a correction cannot empty or contradict the request; one sent before end times existed is not stuck', () => {
  const old = { type: 'event', ...event, endTime: undefined };
  assert.equal(correctionProblem(old, { location: 'Gate' }), '');
  assert.equal(correctionProblem(old, { location: ' ' }), 'Location is required.');
  assert.equal(correctionProblem({ type: 'event', ...event }, { time: '13:00' }), 'End time must be after the start time.');
  // Correcting the start time opens the end time too, also with approval steps saved before it existed.
  const record = { type: 'event', ...event, workflow: { revisionFields: ['time'] } };
  assert.deepEqual(P.revisionPatch(record, { time: '13:00', endTime: '14:00' }), { time: '13:00', endTime: '14:00' });
  assert.throws(() => P.revisionPatch({ ...record, workflow: { revisionFields: ['location'] } }, { endTime: '14:00' }), /locked/);
  assert.deepEqual(P.withEndTime('booth', ['time']), ['time']);
});

test('the published event carries the end time where attendance and the event page read it; one set by staff wins', () => {
  const source = require('node:fs').readFileSync(require.resolve('../server'), 'utf8').replaceAll('\r', '');
  const code = source.slice(source.indexOf('function buildPublishedItem('), source.indexOf('// Shared type-aware notice text'));
  const build = new Function('collaboration', `${code}\nreturn buildPublishedItem;`)(require('../services/content/collaboration'));
  const record = { id: 1, type: 'event', title: 'Expo', ...event };
  assert.deepEqual(build(record, {}).attendanceSettings, { endTime: '12:00' });
  assert.equal(build(record, {}).capacity, null);
  assert.equal(build({ ...record, attendanceSettings: { endTime: '13:00', registrationCapacity: 5 } }, {}).attendanceSettings.endTime, '13:00');
  assert.equal(build({ ...record, endTime: undefined }, {}).attendanceSettings, undefined);
});
