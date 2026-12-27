'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../client/lib/home-data.js'), 'utf8');
const start = source.indexOf('function getClubCardImageUrl(');
const end = source.indexOf('\nasync function loadApplications()', start);
const sandbox = {
  window: {
    location: { origin: 'https://miu.example' },
    MIU_LEGACY_IMAGES: {
      '/assets/img/pics/tedx.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119913/miu-activities/static/pics/tedx.jpg'
    }
  },
  URL
};
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end), sandbox);

test('resizes Cloudinary club-card images with automatic format and quality', () => {
  const result = sandbox.getClubCardImageUrl('https://res.cloudinary.com/demo/image/upload/v123/clubs/example.jpg');
  assert.equal(result, 'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_480,c_limit/v123/clubs/example.jpg');
});

test('leaves local, non-Cloudinary and non-versioned images unchanged', () => {
  for (const value of [
    '/assets/clubs/example.jpg',
    '/assets/img/pics/unknown.jpg',
    'https://images.example/clubs/example.jpg',
    'https://res.cloudinary.com/demo/image/upload/clubs/example.jpg'
  ]) {
    assert.equal(sandbox.getClubCardImageUrl(value), value);
  }
});

test('old local club photos resolve to their resized Cloudinary copy', () => {
  assert.equal(
    sandbox.getClubCardImageUrl('/assets/img/pics/tedx.jpg'),
    'https://res.cloudinary.com/dksecydgj/image/upload/f_auto,q_auto,w_480,c_limit/v1796119913/miu-activities/static/pics/tedx.jpg'
  );
});

test('leaves invalid values unchanged', () => {
  assert.equal(sandbox.getClubCardImageUrl(''), '');
  assert.equal(sandbox.getClubCardImageUrl('not a url'), 'not a url');
  assert.equal(sandbox.getClubCardImageUrl(null), null);
});
