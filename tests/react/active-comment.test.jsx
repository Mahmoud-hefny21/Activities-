// Whose comment is shown on a returned request (client/lib/helpers.js).
import { expect, test } from 'vitest';
import { activeComment } from '../../client/lib/helpers.js';

const permit = { type: 'entry_permit', status: 'changes_requested' };

test('the reviewer who returned the request is shown', () => {
  const commentHistory = [
    { role: 'pr', text: 'Add names' },
    { role: 'security', text: 'Add IDs' }
  ];
  expect(activeComment({ ...permit, editRequestedBy: 'pr', commentHistory })).toEqual({ role: 'pr', text: 'Add names' });
});

test('an old request without that name shows whoever really wrote the comment', () => {
  expect(
    activeComment({
      ...permit,
      commentHistory: [
        { role: 'security', text: 'Add IDs' },
        { role: 'english', text: 'Fix the title' }
      ]
    })
  ).toEqual({ role: 'english', text: 'Fix the title' });
  expect(activeComment({ ...permit, comments: { english: 'Fix the title' } })).toEqual({ role: 'english', text: 'Fix the title' });
  expect(activeComment({ ...permit, comments: { security: 'Add IDs' } })).toEqual({ role: 'security', text: 'Add IDs' });
  expect(activeComment({ type: 'event', status: 'changes_requested', comments: { pr: 'New photo' } })).toEqual({
    role: 'pr',
    text: 'New photo'
  });
});

test('nothing is shown for a deleted comment, no comment, or a request that was not returned', () => {
  expect(activeComment({ ...permit, commentHistory: [{ role: 'pr', text: 'Old', deletedAt: '2026-01-01' }] })).toBeNull();
  expect(activeComment(permit)).toBeNull();
  expect(activeComment({ ...permit, status: 'draft', comments: { security: 'Add IDs' } })).toBeNull();
});
