// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
import { legacyCommand, matchesParameter } from './behavior-parameters.js';

const currentSchema = 3;
const maxLines = 500;

function canonicalBinding(item, behaviors) {
  const { behaviorId, behavior, param1, param2 } = item ?? {};
  const legacy = legacyCommand(behavior, param1, param2);
  if (!legacy) return { behaviorId, behavior, param1, param2 };
  const source = behaviors.get(behaviorId);
  const sourceName = behavior === 'EA3 Bluetooth' ? 'Bluetooth Hosts' : behavior;
  if (!Number.isInteger(behaviorId) || behaviorId < 0 || behaviorId > 0x7fffffff ||
      (source && source.name !== sourceName && source.name !== behavior))
    throw new Error('旧版行为 ID 与设备不匹配');
  const targets = Array.from(behaviors.values()).filter(detail => detail.code === legacy.code);
  if (targets.length !== 1) throw new Error(`无法确定 ${behavior} 的替代行为，请升级固件`);
  const [target] = targets;
  return { behaviorId: target.id, behavior: target.name, param1: legacy.command, param2: 0 };
}

function supportsCommand(detail, param1, param2, sets, layers) {
  return sets.some(set => set.param1.some(option => {
    if (!matchesParameter(option, param1, layers)) return false;
    // A different firmware may use the same number for another Bluetooth action.
    return detail.code !== 'bt' || param1 !== 6 ||
      (option.valueType === 'constant' && option.name === 'Clear All Profiles (Hold 2s)');
  }) && set.param2.some(option => matchesParameter(option, param2, layers)));
}

// Preserve RPC indices, including gaps left by invisible physical positions.
function layoutOf({ physicalLayout, positionCount }, unit) {
  if (unit === 'u') {
    const keys = physicalLayout.sourceKeys.map(({ pos, x, y, w, h, rot, rx, ry }) => {
      const tuple = [pos, x / 100, y / 100];
      if (w !== 100 || h !== 100 || rot) tuple.push(w / 100);
      if (h !== 100 || rot) tuple.push(h / 100);
      if (rot) tuple.push(rot, (rx - x) / 100, (ry - y) / 100);
      return tuple;
    });
    return { name: physicalLayout.name, unit, positionCount, keys };
  }
  // v1, v2 and early v3 files stored the scaled canvas geometry.
  const keys = physicalLayout.keys.map(({ pos, x, y, w, h, rot, pivotX, pivotY }) =>
    [pos, x, y, w, h, rot, pivotX, pivotY]);
  return { name: physicalLayout.name, positionCount, keys };
}

// EA3 numbers the halves separately. Keep the RPC position in each geometry
// tuple so a visual row can span both halves without renumbering any key.
function physicalRows(layout) {
  const rows = new Map();
  const visible = new Set();
  for (const key of layout.keys) {
    const [pos, , y] = key;
    visible.add(pos);
    if (!rows.has(y)) rows.set(y, []);
    rows.get(y).push(key);
  }
  const result = [...rows.keys()].sort((a, b) => a - b)
    .map(y => rows.get(y).sort((a, b) => a[1] - b[1] || a[0] - b[0]));
  const hidden = [];
  for (let pos = 1; pos <= layout.positionCount; pos++) {
    if (!visible.has(pos)) hidden.push([pos]);
  }
  if (hidden.length) result.push(hidden);
  return result;
}

export function exportKeymap(state, behaviors) {
  const layout = layoutOf(state, 'u');
  const rows = physicalRows(layout);
  const names = {};
  const layers = state.layers.map(({ id, index, name }) => ({
    id, name,
    bindings: rows.map(row => row.map(([pos]) => {
      const raw = state.binding[`${pos}:${index}`].rpcBinding;
      const item = canonicalBinding({ ...raw, behavior: behaviors.get(raw.behaviorId)?.name ?? null }, behaviors);
      names[item.behaviorId] = item.behavior;
      const tuple = [item.behaviorId];
      if (item.param1 || item.param2) tuple.push(item.param1);
      if (item.param2) tuple.push(item.param2);
      return tuple;
    }))
  }));
  return {
    format: 'zmk-studio-keymap', schema: currentSchema, device: state.device,
    version: state.firmwareVersion || null,
    layout: { ...layout, keys: rows }, behaviors: names, layers
  };
}

// Only insert whitespace between complete JSON values. For unusually tall
// layouts, pack consecutive rows onto a line while retaining their boundaries.
export function serializeKeymap(data) {
  const { layout, layers, ...header } = data;
  const json = JSON.stringify;
  const rowLines = (rows, indent) => rows.map((row, i) =>
    indent + json(row) + (i + 1 < rows.length ? ',' : ''));
  const lines = [
    '{',
    ...Object.entries(header).map(([key, value]) => `  ${json(key)}: ${json(value)},`),
    `  "layout": { "name": ${json(layout.name)}, "unit": ${json(layout.unit)}, "positionCount": ${layout.positionCount}, "keys": [`,
    ...rowLines(layout.keys, '    '),
    '  ] },',
    '  "layers": ['
  ];
  layers.forEach(({ id, name, bindings }, i) => {
    lines.push(`    { "id": ${json(id)}, "name": ${json(name)}, "bindings": [`);
    lines.push(...rowLines(bindings, '      '));
    lines.push(`    ] }${i + 1 < layers.length ? ',' : ''}`);
  });
  lines.push('  ]', '}');
  if (lines.length <= maxLines) return lines.join('\n');
  const stride = Math.ceil(lines.length / maxLines);
  const packed = [];
  for (let i = 0; i < lines.length; i += stride) {
    packed.push(lines.slice(i, i + stride).join(' '));
  }
  return packed.join('\n');
}

function unpackRows(data, layer, rows) {
  if (!Array.isArray(layer.bindings) || layer.bindings.length !== rows.length ||
      !data.behaviors || typeof data.behaviors !== 'object' || Array.isArray(data.behaviors))
    throw new Error('键位行或行为字典无效');
  const result = [];
  rows.forEach((row, i) => {
    const values = layer.bindings[i];
    if (!Array.isArray(values) || values.length !== row.length) throw new Error(`第 ${i + 1} 行键位数量不匹配`);
    row.forEach(([pos], j) => {
      const tuple = values[j];
      if (!Array.isArray(tuple) || tuple.length < 1 || tuple.length > 3 ||
          !Number.isInteger(tuple[0]) || !Object.hasOwn(data.behaviors, tuple[0]))
        throw new Error(`第 ${pos} 键的行为数据无效`);
      const [behaviorId, param1 = 0, param2 = 0] = tuple;
      result[pos - 1] = { behaviorId, behavior: data.behaviors[behaviorId], param1, param2 };
    });
  });
  return result;
}

export function sameBinding(a, b) {
  return a.behaviorId === b.behaviorId && a.param1 === b.param1 && a.param2 === b.param2;
}

export function importChanges(data, state, behaviors, allowedSets) {
  // Older exports used a numeric version for the schema. Firmware is informational.
  const schema = data?.schema === undefined ? data?.version : data.schema;
  if (data?.format !== 'zmk-studio-keymap' || ![1, 2, currentSchema].includes(schema))
    throw new Error('不支持的键位文件格式或版本');
  const unit = data.layout?.unit;
  if (unit !== undefined && (unit !== 'u' || schema !== currentSchema))
    throw new Error('不支持的物理布局单位');
  const layout = layoutOf(state, unit);
  const rows = schema === currentSchema ? physicalRows(layout) : null;
  if (data.device !== state.device || data.layout?.name !== layout.name ||
      data.layout.positionCount !== layout.positionCount ||
      JSON.stringify(data.layout.keys) !== JSON.stringify(rows ?? layout.keys))
    throw new Error('设备型号或物理布局不匹配');
  if (!Array.isArray(data.layers) || data.layers.length !== state.layers.length)
    throw new Error('图层数量不匹配');

  const changes = [];
  for (const { id, index, name } of state.layers) {
    const layer = data.layers[index];
    if (layer?.id !== id || layer.name !== name) throw new Error(`图层 ${index} 与设备不匹配`);
    const bindings = rows ? unpackRows(data, layer, rows) : layer.bindings;
    if (!Array.isArray(bindings) || bindings.length !== state.positionCount)
      throw new Error(`图层 ${index} 与设备不匹配`);
    bindings.forEach((item, i) => {
      const key = `${i + 1}:${index}`;
      const { behaviorId, param1, param2, behavior } = canonicalBinding(item, behaviors);
      const detail = behaviors.get(behaviorId);
      const raw = { behaviorId, param1, param2 };
      const unchanged = sameBinding(raw, state.binding[key].rpcBinding);
      const migrated = item?.behavior !== behavior;
      const needsExtension = migrated || (behavior === 'Bluetooth' && param1 === 6) ||
        (behavior === 'Output Selection' && [128, 129, 130, 132].includes(param1));
      const compatible = (unchanged && !needsExtension) || (detail && supportsCommand(
        detail, param1, param2, allowedSets(detail, [param1, param2]), state.layers));
      if (behavior !== (detail?.name ?? null) || !compatible) {
        if (needsExtension) {
          throw new Error(`图层 ${index} 第 ${i + 1} 键需要新版 ${behavior} 命令，请升级固件`);
        }
        throw new Error(`图层 ${index} 第 ${i + 1} 键的行为或参数不兼容`);
      }
      if (!unchanged) changes.push({ key, raw });
    });
  }
  return changes;
}
