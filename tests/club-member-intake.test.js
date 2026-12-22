const test = require('node:test');
const assert = require('node:assert/strict');
const { validateDirectMember } = require('../services/clubs/club-member-intake');
const { validateAnswers } = require('../services/clubs/club-questions');

const committees = ['IT', 'Media'];
const questions = [{ key: 'why', label: 'Why do you want to join?', type: 'textarea', required: true, options: [] }];
const valid = {
  name: 'Demo Student', email: 'DEMO@MIUEGYPT.EDU.EG', universityId: '26-12345', major: 'Computer Science',
  phone: '01000000000', age: '20', motivation: 'I want to learn.', committee: 'it', position: 'Member',
  memberType: 'new', interviewAnswers: [{ key: 'why', value: 'I enjoy building projects.' }],
  interviewNotes: 'Good fit', interviewRating: '4'
};

test('validates and normalizes direct member intake including interview answers', () => {
  const member = validateDirectMember(valid, committees, questions, validateAnswers);
  assert.equal(member.email, 'demo@miuegypt.edu.eg');
  assert.equal(member.committee, 'IT');
  assert.equal(member.interviewAnswers[0].value, 'I enjoy building projects.');
  assert.equal(member.interviewRating, 4);
});

test('a member is added with their MIU email, so the club shows on their own dashboard', () => {
  assert.equal(validateDirectMember({ ...valid, email: ' Demo@miuegpyt.edu.eg ' }, committees, questions, validateAnswers).email, 'demo@miuegypt.edu.eg');
  assert.throws(() => validateDirectMember({ ...valid, email: 'demo@gmail.com' }, committees, questions, validateAnswers), /MIU email/);
});

test('requires the same required interview answers and core student details', () => {
  assert.throws(() => validateDirectMember({ ...valid, universityId: '' }, committees, questions, validateAnswers), /MIU ID like 2024\/06700/);
  assert.throws(() => validateDirectMember({ ...valid, interviewAnswers: [] }, committees, questions, validateAnswers), /Why do you want to join\? is required/);
  assert.throws(() => validateDirectMember({ ...valid, committee: 'Unknown' }, committees, questions, validateAnswers), /Choose a committee/);
});

test('ignores legacy age data and accepts optional motivation but rejects an invalid rating', () => {
  const member = validateDirectMember({ ...valid, age: '', motivation: '' }, committees, questions, validateAnswers);
  assert.equal(member.age, undefined);
  assert.equal(member.motivation, '');
  assert.equal(validateDirectMember({ ...valid, age: '12' }, committees, questions, validateAnswers).age, undefined);
  assert.throws(() => validateDirectMember({ ...valid, interviewRating: '8' }, committees, questions, validateAnswers), /valid interview rating/);
});

test('new or senior member follows the position; nobody picks a member level', () => {
  const { memberTypeFor } = require('../services/clubs/club-member-intake');
  assert.equal(memberTypeFor('Head of PR'), 'senior');
  assert.equal(memberTypeFor('Vice President'), 'senior');
  assert.equal(memberTypeFor('Secretariat'), 'senior');
  assert.equal(memberTypeFor('Member'), 'new');
  assert.equal(memberTypeFor('Overhead crew'), 'new');
});
