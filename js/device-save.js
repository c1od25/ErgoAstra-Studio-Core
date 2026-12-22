// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
import { sameBinding } from './keymap-json.js';

// Compare wire values only. Display labels and protobuf default properties may differ.
export function keymapBaseline({ layers, binding, physicalLayout, positionCount }) {
  return JSON.stringify([physicalLayout.name, physicalLayout.sourceKeys, positionCount,
    layers.map(layer => [layer.id, layer.name, Array.from({ length: positionCount }, (_, i) => {
      const raw = binding[`${i + 1}:${layer.index}`].rpcBinding;
      return [raw.behaviorId, raw.param1, raw.param2];
    })])]);
}

export class DraftConflict extends Error {}

export async function saveImportedBindings(session, state, baseline, readDevice, write, save) {
  let device;
  try {
    device = await readDevice(session);
  } catch (error) {
    if (!session.current()) throw error;
    throw new DraftConflict('未能核对设备键图：' + error.message, { cause: error });
  }
  if (keymapBaseline(device) !== baseline) throw new DraftConflict('设备键图已改变');

  const applied = [];
  try {
    for (const layer of state.layers) {
      for (let pos = 1; pos <= state.positionCount; pos++) {
        const key = `${pos}:${layer.index}`;
        if (!state.dirty[key]) continue;
        const raw = device.binding[key].rpcBinding;
        const target = state.binding[key].rpcBinding;
        if (sameBinding(raw, target)) continue;
        await write(session, pos, layer.id, target);
        applied.push({ pos, id: layer.id, raw });
      }
    }
    await save(session);
  } catch (error) {
    const failed = [];
    for (const { pos, id, raw } of applied.reverse()) {
      if (!session.current()) throw error;
      try {
        await write(session, pos, id, raw);
      } catch (rollbackError) {
        console.warn('Studio rollback failed', id, pos, rollbackError);
        failed.push(`${id}:${pos}`);
      }
    }
    if (failed.length) throw new DraftConflict(`未能回退（层 ID:键位）${failed.join('、')}`);
    throw error;
  }
}
