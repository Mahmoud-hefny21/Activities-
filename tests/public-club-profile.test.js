const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizePublicClub } = require('../services/clubs/public-club-media');

test('club page gets only the social links from the Excel profile; mission, vision, advisor and officers stay internal', () => {
  const club = sanitizePublicClub({
    id: 9,
    name: 'MSP',
    profile: {
      mission: 'Build skills',
      vision: 'Lead in tech',
      facultyAdvisor: 'Dr. X',
      socialLinks: ['https://instagram.com/msp', 'javascript:alert(1)']
    },
    officers: { president: { phone: '0100' } }
  });
  assert.deepEqual(club.socialLinks, ['https://instagram.com/msp']);
  assert.equal(club.profile, undefined);
  assert.equal(club.officers, undefined);
  assert.doesNotMatch(JSON.stringify(club), /Build skills|Lead in tech|Dr\. X|0100/);
});
