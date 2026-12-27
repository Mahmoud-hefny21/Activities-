const test = require('node:test');
const assert = require('node:assert');
const { displayDefinition } = require('../services/workflow/workflow-routes');

test('displayDefinition gives the first version’s stages today’s names in a request workflow', () => {
  const shown = displayDefinition({
    stages: [
      { id: 'supervisor', name: 'Supervisor' },
      { id: 'pr', name: 'PR' }
    ]
  });
  assert.deepStrictEqual(
    shown.stages.map(stage => stage.name),
    ['Faculty Advisor', 'Public Relations']
  );
});

test('displayDefinition accepts a saved definition row (stages under config)', () => {
  const row = {
    type: 'event',
    version: 3,
    config: { name: 'event approval', start: 'supervisor', stages: [{ id: 'supervisor', name: 'Club supervisor' }] }
  };
  const shown = displayDefinition(row);
  assert.strictEqual(shown.version, 3);
  assert.strictEqual(shown.config.name, 'event approval');
  assert.strictEqual(shown.config.stages[0].name, 'Faculty Advisor');
  assert.strictEqual(row.config.stages[0].name, 'Club supervisor', 'the stored row is not changed');
});
