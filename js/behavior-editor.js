// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import { completeParameters, matchesParameter, parameterOptions } from './behavior-parameters.js';

export function parameterSlots(draft, layers) {
  return [0, 1].map(index => {
    const options = parameterOptions(draft.sets, index, draft.values, layers);
    return { index, options, valid: options.some(option => matchesParameter(option, draft.values[index], layers)) };
  }).filter(slot => slot.options.length);
}

export function updatedParameters(draft, index, value, layers) {
  const values = draft.values.slice();
  values[index] = value;
  if (index === 0) {
    // A new command can change the meaning of its second argument.
    const options = args => JSON.stringify(parameterOptions(draft.sets, 1, args, layers));
    if (options(draft.values) !== options(values)) values[1] = undefined;
  }
  return completeParameters(draft.sets, values, layers);
}

export function isHidValue(slot, value) {
  return slot.options.some(option => option.valueType === 'hidUsage' && matchesParameter(option, value, []));
}

export function withHidModifiers(value, modifiers) {
  return ((modifiers << 24) | (value & 0xffffff)) >>> 0;
}
