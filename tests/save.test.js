import test from 'node:test';
import assert from 'node:assert/strict';
import { DraftConflict, keymapBaseline, saveImportedBindings } from '../js/device-save.js';

function layout(first) {
  const key = param1 => ({ rpcBinding: { behaviorId: 7, param1, param2: 0 } });
  return {
    physicalLayout: { name: 'test', sourceKeys: [1, 2] },
    layers: [{ id: 8, index: 0, name: 'Base' }], positionCount: 2,
    binding: { '1:0': key(first), '2:0': key(first + 1) },
    dirty: { '1:0': true, '2:0': true },
  };
}

const session = { current: () => true };
const baseline = keymapBaseline(layout(1));

test('a stale draft cannot write or save', async () => {
  const unexpected = () => assert.fail('unexpected device operation');
  await assert.rejects(saveImportedBindings(session, layout(3), baseline,
    async () => layout(5), unexpected, unexpected), DraftConflict);
});

test('save failure restores changed bindings in reverse order', async () => {
  const calls = [];
  const write = async (_, pos, layer, raw) => calls.push([pos, layer, raw.param1]);
  await assert.rejects(saveImportedBindings(session, layout(3), baseline,
    async () => layout(1), write, async () => { throw new Error('save failed'); }), /save failed/);
  assert.deepEqual(calls, [[1, 8, 3], [2, 8, 4], [2, 8, 2], [1, 8, 1]]);
});

test('unchanged bindings are skipped', async () => {
  let saves = 0;
  await saveImportedBindings(session, layout(1), baseline, async () => layout(1),
    () => assert.fail('unnecessary write'), async () => { saves++; });
  assert.equal(saves, 1);
});
