const test = require('node:test');
const assert = require('node:assert/strict');

test('the activity log names what happened in plain words', async () => {
  const { actionName, isChange, readLog } = await import('../client/lib/admin-api.mjs');
  const role = [
    { field: 'role', value: 'dean' },
    { field: 'clubId', value: 0 }
  ];
  for (const [action, changes, expected] of [
    ['POST /api/club-auth/switch-dashboard', role, 'Opened the Dean of Student Life dashboard'],
    ['POST /api/admin/login', [], 'Signed in'],
    ['POST /api/student-auth/google/redirect', [], 'Signed in'],
    [
      'PUT /api/saved',
      [
        { field: 'id', value: 1 },
        { field: 'saved', value: false }
      ],
      'Removed a saved post'
    ],
    ['workflow_approve', [], 'Approved a request'],
    ['event_capacity_updated', [], 'Edited event capacity'],
    ['PATCH /api/admin/clubs/:id', [], 'Edited club information'],
    ['POST /api/admin/clubs/:id/archive', [], 'Archived a club'],
    ['PUT /api/admin/clubs/order', [], 'Changed club display order'],
    ['POST /clubs/:clubId/attendance/:itemType/:eventRequestId/decision', [], 'Edited event attendance'],
    ['PATCH /api/admin/applications/:id/status', [], 'Decided an application'],
    ['DELETE /api/admin/published-content/:clubId/:kind/:index', [{ field: 'expectedTitle', value: 'x' }], 'Removed published club content']
  ])
    assert.equal(actionName(action, changes), expected, action);
  assert.equal(isChange({ action: 'PUT /api/feed-interactions/:key/like' }), false);
  assert.equal(isChange({ action: 'PATCH /api/admin/clubs/:id' }), true);
  assert.equal(
    readLog({ action: 'PATCH /api/admin/clubs/:id', details: '{"status":403,"outcome":"rejected"}' }).result,
    'Not saved: no permission'
  );
  assert.equal(readLog({ action: 'PATCH /api/admin/clubs/:id', details: 'old text' }).result, 'Not recorded');
});
test('roles never show their code', async () => {
  const { roleLabel } = await import('../client/lib/admin-api.mjs');
  assert.equal(roleLabel('admin:dean'), 'MIU Administrator acting as Dean of Student Life');
  assert.equal(roleLabel('custom_abc', { custom_abc: 'Media team' }), 'Media team');
  assert.equal(roleLabel('custom_abc'), 'Custom role');
});
test('club gaps read every assignment of an account', async () => {
  const { clubGaps } = await import('../client/lib/admin-api.mjs');
  const gaps = clubGaps([
    {
      assignments: [
        { role: 'president', clubId: 1 },
        { role: 'supervisor', clubId: 1, assignedClubIds: [1, '2'] }
      ]
    }
  ]);
  assert.deepEqual(
    [1, 2, 3].map(id => gaps.president({ id })),
    [false, true, true]
  );
  assert.deepEqual(
    [1, 2, 3].map(id => gaps.advisor({ id })),
    [false, false, true]
  );
  assert.equal(gaps.members({ members: 0 }), true);
});
