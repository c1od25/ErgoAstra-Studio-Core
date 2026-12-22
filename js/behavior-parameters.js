// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
const noParameter = { valueType: 'nil' };
const knownParameterlessBehaviors = new Set([
  'None', 'Transparent', 'Reset', 'Bootloader', 'Studio Unlock', 'Caps Word', 'Key Repeat', 'Soft Off'
]);

// Commands, not RPC behavior IDs. Legacy mode numbering is different from &out.
const legacyCommands = new Map([
  ['Mode (Source Half)', ['out', [0, 4, 2, 1]]],
  ['Mode (Connected Halves)', ['out', [128, 132, 130, 129]]],
  ['Clear Current BLE Pairing', ['bt', [0]]],
  ['Bluetooth Hosts', ['bt', [undefined, 1, 6]]]
]);

// File migration checks just the command being used, even if the firmware no
// longer advertises the old node. Never interpret a missing command as zero.
export function legacyCommand(name, param1, param2) {
  const mapping = legacyCommands.get(name === 'EA3 Bluetooth' ? 'Bluetooth Hosts' : name);
  if (!mapping) return null;
  const [code, commands] = mapping;
  if (!Number.isInteger(param1) || commands[param1] === undefined || param2 !== 0)
    throw new Error(`${name} 的旧版行为参数无效`);
  return { code, command: commands[param1] };
}

// Keep every original detail for RPC and history. Only project the editor
// onto an unambiguous replacement that can represent the complete legacy menu.
export function behaviorAliases(behaviors, setsFor) {
  const aliases = new Map();
  const all = Array.from(behaviors.values());
  for (const detail of all) {
    const mapping = legacyCommands.get(detail.name);
    if (!mapping) continue;
    const [code, commands] = mapping;
    const targets = all.filter(item => item.code === code);
    if (targets.length !== 1) continue;
    const target = targets[0];
    const options = setsFor(target).filter(set => set.param2.some(p => p.valueType === 'nil'))
      .flatMap(set => set.param1).filter(p => p.valueType === 'constant');
    if (!commands.every(cmd => cmd === undefined || options.some(p => p.constant === cmd))) continue;
    if (code === 'bt' && commands.includes(6) &&
        !options.some(p => p.constant === 6 && p.name === 'Clear All Profiles (Hold 2s)')) continue;
    if (setsFor(detail).some(set => set.param1.some(p => p.valueType !== 'nil' &&
        (p.valueType !== 'constant' || commands[p.constant] === undefined)))) continue;
    aliases.set(detail.id, { behaviorId: target.id, commands });
  }
  return aliases;
}

export function editorBinding(raw, aliases) {
  const alias = raw && aliases.get(raw.behaviorId);
  const param1 = alias?.commands[raw.param1];
  if (param1 === undefined || raw.param2 !== 0) return raw;
  return { behaviorId: alias.behaviorId, param1, param2: 0 };
}

export function behaviorParameterSets(detail, code) {
  if (detail.metadata?.length) return detail.metadata;
  const key = { name: 'Key', valueType: 'hidUsage', hidUsage: {} };
  const layer = { name: 'Layer', valueType: 'layerId' };
  switch (code) {
    case 'kp': return [{ param1: [key] }];
    case 'mo':
    case 'tog':
    case 'to': return [{ param1: [layer] }];
    case 'lt': return [{ param1: [layer], param2: [{ ...key, name: 'Tap' }] }];
    case 'mt': return [{ param1: [{ ...key, name: 'Hold' }], param2: [{ ...key, name: 'Tap' }] }];
    // A failed firmware metadata lookup looks the same as an empty response on the wire.
    default: return knownParameterlessBehaviors.has(detail.displayName) ? [{}] : [];
  }
}

export function editableParameterSets(sets, layers, rejected) {
  function usable(options) {
    return options.filter(option => {
      switch (option.valueType) {
        case 'nil':
        case 'constant':
        case 'hidUsage': return true;
        case 'layerId': return layers.length > 0;
        case 'range': return (option.range.min >>> 0) <= (option.range.max >>> 0);
        default: return false;
      }
    });
  }

  return sets.flatMap(set => {
    const param1 = usable(set.param1?.length ? set.param1 : [noParameter]);
    const param2 = usable(set.param2?.length ? set.param2 : [noParameter]);
    if (!param1.length || !param2.length) return [];
    if (rejected?.size) {
      const first = enumerableValues(param1, layers, rejected.size);
      const second = enumerableValues(param2, layers, rejected.size);
      if (first && second && first.length * second.length <= rejected.size &&
          first.every(p1 => second.every(p2 => rejected.has(parameterKey([p1, p2]))))) return [];
    }
    return [{ param1, param2 }];
  });
}

// Only enumerate domains small enough for the recorded rejections to exhaust them.
function enumerableValues(options, layers, limit) {
  const values = new Set();
  for (const option of options) {
    if (option.valueType === 'nil') values.add(0);
    else if (option.valueType === 'constant') values.add(option.constant);
    else if (option.valueType === 'layerId') layers.forEach(layer => values.add(layer.id));
    else if (option.valueType === 'range') {
      const min = option.range.min >>> 0;
      const max = option.range.max >>> 0;
      if (max - min + 1 > limit) return null;
      for (let value = min; value <= max; value++) values.add(value);
    } else return null;
    if (values.size > limit) return null;
  }
  return [...values];
}

export function parameterKey([param1, param2]) {
  return param1 + ':' + param2;
}

export function parametersRejected(sets, values, layers, rejected) {
  if (!rejected?.size) return false;
  if (values[0] != null && values[1] != null) return rejected.has(parameterKey(values));
  if (values[0] == null) return false;
  const remaining = enumerableValues(parameterOptions(sets, 1, values, layers), layers, rejected.size);
  return Boolean(remaining?.length && remaining.every(value => rejected.has(parameterKey([values[0], value]))));
}

export function matchesParameter(option, value, layers) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) return false;
  switch (option.valueType) {
    case 'nil': return value === 0;
    case 'constant': return value === option.constant;
    case 'layerId': return layers.some(layer => layer.id === value);
    case 'range': return value >= (option.range.min >>> 0) && value <= (option.range.max >>> 0);
    case 'hidUsage': {
      const page = (value >>> 16) & 0xff;
      const usage = value & 0xffff;
      const { keyboardMax, consumerMax } = option.hidUsage;
      if (page === 7) return (usage >= 4 && usage <= (keyboardMax || 0xffff)) || (usage >= 0xe0 && usage <= 0xe7);
      return page === 12 && usage > 0 && usage <= (consumerMax || 0xffff);
    }
    default: return false;
  }
}

export function parameterOptions(sets, index, values, layers) {
  const field = index === 0 ? 'param1' : 'param2';
  return sets.filter(set => index === 0 || (set.param1?.length ? set.param1 : [noParameter])
    .some(option => matchesParameter(option, values[0], layers)))
    .flatMap(set => set[field]?.length ? set[field] : [noParameter])
    .filter((option, index, options) => options.findIndex(other => JSON.stringify(other) === JSON.stringify(option)) === index);
}

export function completeParameters(sets, values, layers) {
  const params = values.slice();
  for (let index = 0; index < 2; index++) {
    const options = parameterOptions(sets, index, params, layers);
    if (options.length && options.every(option => option.valueType === 'nil')) params[index] = 0;
  }
  return params;
}
