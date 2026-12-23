// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import Store from './store.js';

/*  EA3 · ZMK Studio prototype — behaviour + key catalogues.
 *
 *  Mirrors what the firmware exposes over Studio RPC (`behaviors.list_all` and
 *  the HID usage map). The real app fills these from the device; the prototype
 *  keeps them static so the picker can be reviewed without hardware.
 */
const Catalog = (function () {
  'use strict';

  /* ---------------- keys ---------------- */

  /* [label on the keycap, HID usage code, group] */
  var KEYS = [
    ['A', '0x04'], ['B', '0x05'], ['C', '0x06'], ['D', '0x07'], ['E', '0x08'],
    ['F', '0x09'], ['G', '0x0A'], ['H', '0x0B'], ['I', '0x0C'], ['J', '0x0D'],
    ['K', '0x0E'], ['L', '0x0F'], ['M', '0x10'], ['N', '0x11'], ['O', '0x12'],
    ['P', '0x13'], ['Q', '0x14'], ['R', '0x15'], ['S', '0x16'], ['T', '0x17'],
    ['U', '0x18'], ['V', '0x19'], ['W', '0x1A'], ['X', '0x1B'], ['Y', '0x1C'],
    ['Z', '0x1D'],
    ['1', '0x1E'], ['2', '0x1F'], ['3', '0x20'], ['4', '0x21'], ['5', '0x22'],
    ['6', '0x23'], ['7', '0x24'], ['8', '0x25'], ['9', '0x26'], ['0', '0x27'],
    ['Enter', '0x28'], ['Esc', '0x29'], ['Bspc', '0x2A'], ['Tab', '0x2B'],
    ['Spc', '0x2C'], ['-', '0x2D'], ['=', '0x2E'], ['[', '0x2F'], [']', '0x30'],
    ['\\', '0x31'], [';', '0x33'], ["'", '0x34'], ['`', '0x35'], [',', '0x36'],
    ['.', '0x37'], ['/', '0x38'], ['Caps', '0x39'],
    ['F1', '0x3A'], ['F2', '0x3B'], ['F3', '0x3C'], ['F4', '0x3D'], ['F5', '0x3E'],
    ['F6', '0x3F'], ['F7', '0x40'], ['F8', '0x41'], ['F9', '0x42'], ['F10', '0x43'],
    ['F11', '0x44'], ['F12', '0x45'],
    ['Ins', '0x49'], ['Home', '0x4A'], ['PgUp', '0x4B'], ['Del', '0x4C'],
    ['End', '0x4D'], ['PgDn', '0x4E'], ['→', '0x4F'], ['←', '0x50'],
    ['↓', '0x51'], ['↑', '0x52'],
    ['PrtSc', '0x46'], ['Scroll', '0x47'], ['Pause', '0x48'],
    ['Num Lock', '0x53'], ['KP /', '0x54'], ['KP *', '0x55'], ['KP -', '0x56'],
    ['KP +', '0x57'], ['KP Enter', '0x58'], ['KP 1', '0x59'], ['KP 2', '0x5A'],
    ['KP 3', '0x5B'], ['KP 4', '0x5C'], ['KP 5', '0x5D'], ['KP 6', '0x5E'],
    ['KP 7', '0x5F'], ['KP 8', '0x60'], ['KP 9', '0x61'], ['KP 0', '0x62'], ['KP .', '0x63'],
    ['Menu', '0x65'], ['LCtrl', '0xE0'], ['LShift', '0xE1'], ['LAlt', '0xE2'], ['LGui', '0xE3'],
    ['RCtrl', '0xE4'], ['RShift', '0xE5'], ['RAlt', '0xE6'], ['RGui', '0xE7']
  ].map(function (k) {
    return { label: k[0], code: k[1], usage: parseInt(k[1], 16) };
  });

  /* ANSI 104 geometry in key units; quarter-unit placement preserves stagger,
   * function-key gaps, the navigation island, and the two tall numpad keys. */
  var ANSI = [];
  function row(y, x, entries) {
    entries.forEach(function (entry) {
      var name = typeof entry === 'string' ? entry : entry[0];
      var width = typeof entry === 'string' ? 1 : entry[1];
      var height = typeof entry === 'string' ? 1 : (entry[2] || 1);
      var key = KEYS.filter(function (item) { return item.label === name; })[0];
      ANSI.push({ key: key, x: x, y: y, width: width, height: height });
      x += width;
    });
  }
  row(0, 0, ['Esc']);
  row(0, 2, ['F1', 'F2', 'F3', 'F4']);
  row(0, 6, ['F5', 'F6', 'F7', 'F8']);
  row(0, 11, ['F9', 'F10', 'F11', 'F12']);
  row(0, 15.5, ['PrtSc', 'Scroll', 'Pause']);
  row(1.5, 0, ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', ['Bspc', 2]]);
  row(2.5, 0, [['Tab', 1.5], 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', ['\\', 1.5]]);
  row(3.5, 0, [['Caps', 1.75], 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", ['Enter', 2.25]]);
  row(4.5, 0, [['LShift', 2.25], 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/', ['RShift', 2.75]]);
  row(5.5, 0, [['LCtrl', 1.25], ['LGui', 1.25], ['LAlt', 1.25], ['Spc', 6.25], ['RAlt', 1.25], ['RGui', 1.25], ['Menu', 1.25], ['RCtrl', 1.25]]);
  row(1.5, 15.5, ['Ins', 'Home', 'PgUp']);
  row(2.5, 15.5, ['Del', 'End', 'PgDn']);
  row(4.5, 16.5, ['↑']); row(5.5, 15.5, ['←', '↓', '→']);
  row(1.5, 19, ['Num Lock', 'KP /', 'KP *', 'KP -']);
  row(2.5, 19, ['KP 7', 'KP 8', 'KP 9', ['KP +', 1, 2]]);
  row(3.5, 19, ['KP 4', 'KP 5', 'KP 6']);
  row(4.5, 19, ['KP 1', 'KP 2', 'KP 3', ['KP Enter', 1, 2]]);
  row(5.5, 19, [['KP 0', 2], 'KP .']);

  /* modifiers: bit position in the HID modifier byte */
  var MODS = [
    ['LCtrl', '0x01'], ['LShift', '0x02'], ['LAlt', '0x04'], ['LGui', '0x08'],
    ['RCtrl', '0x10'], ['RShift', '0x20'], ['RAlt', '0x40'], ['RGui', '0x80']
  ].map(function (m) { return { label: m[0], code: m[1] }; });

  /* ---------------- behaviours ---------------- */

  /* params: [{ type: 'layer'|'key'|'mod'|'toggle', label }] */
  var BEHAVIORS = [
    { id: 'kp', name: 'Key Press', zh: '按键', icon: 'keyboard', cat: '按键',
      desc: '按下并保持一个按键。', params: [{ type: 'key', label: 'HID usage' }] },
    { id: 'mo', name: 'Momentary Layer', zh: '按住切层', icon: 'layers', cat: '图层',
      desc: '按住时激活图层，松开恢复。', params: [{ type: 'layer', label: '图层' }] },
    { id: 'tog', name: 'Toggle Layer', zh: '切换图层', icon: 'layers', cat: '图层',
      desc: '按一次开启，再按一次关闭。', params: [{ type: 'layer', label: '图层' }] },
    { id: 'lt', name: 'Layer-Tap', zh: '按住切层/轻按', icon: 'layers', cat: '组合与修饰',
      desc: '按住切图层，轻按输出按键。', params: [
        { type: 'layer', label: '图层' }, { type: 'key', label: '轻按键' }] },
    { id: 'mt', name: 'Mod-Tap', zh: '按住修饰/轻按', icon: 'bolt', cat: '组合与修饰',
      desc: '按住是修饰键，轻按是普通键。', params: [
        { type: 'mod', label: '修饰键' }, { type: 'key', label: '轻按键' }] },
    { id: 'sk', name: 'Sticky Key', zh: '粘滞键', icon: 'touch_app', cat: '组合与修饰',
      desc: '按下后等待下一个键再释放。', params: [{ type: 'key', label: 'HID usage' }] },
    { id: 'bt', name: 'Bluetooth', zh: '蓝牙', icon: 'bluetooth', cat: '系统',
      desc: '连接或切换蓝牙主机。', params: [{ type: 'toggle', label: '命令' }] },
    { id: 'out', name: 'Output Toggle', zh: '输出切换', icon: 'usb', cat: '系统',
      desc: '在 USB / 2.4 GHz / BLE 之间切换输出。', params: [] },
    { id: 'reset', name: 'Reset', zh: '重启', icon: 'power_settings_new', cat: '系统',
      desc: '绑定重启行为，保存后按此键触发。', params: [] }
  ];

  var CATS = ['全部', '按键', '图层', '组合与修饰', '系统'];

  /* code -> display label for one behaviour parameter */
  function paramLabel(type, value) {
    if (value == null || value === '') return '—';
    if (type === 'layer') {
      var l = Store.state().layers[Number(value)] || Store.state().layers[0];
      return (l ? l.index + ' · ' + l.name : String(value));
    }
    if (type === 'key') {
      var k = KEYS.filter(function (x) { return x.code === '0x' + String(value).replace(/^0x/i, '').toUpperCase() || x.label === value; })[0];
      return k ? k.code + ' · ' + k.label : String(value);
    }
    return String(value);
  }

  /* Render a binding to its `&beh arg` spelling and to a keycap label. */
  function describe(binding) {
    if (!binding) return { code: '—', cap: '—', generic: true };
    var b = BEHAVIORS.filter(function (x) { return x.id === binding.behavior; })[0];
    if (!b) {
      return { code: binding.code || '—', cap: binding.label || '—', generic: true };
    }
    var args = (binding.args || []).map(function (v, i) {
      var p = b.params[i];
      if (!p) return v;
      if (p.type === 'key') return KEYS.filter(function (k) { return k.code === v; })[0]
        ? KEYS.filter(function (k) { return k.code === v; })[0].label : v;
      if (p.type === 'layer') {
        var l = Store.state().layers[Number(v)];
        return l ? l.index : v;
      }
      return v;
    });
    return {
      code: '&' + b.id + (args.length ? ' ' + args.join(' ') : ''),
      cap: binding.label || args.join(' ') || b.zh,
      generic: false
    };
  }

  /* The prototype accepts only the same bounded parameter vocabulary as its picker. */
  function parseBinding(text) {
    var parts = text.trim().split(/\s+/);
    var id = parts.shift().replace(/^&/, '');
    var b = BEHAVIORS.filter(function (item) { return item.id === id; })[0];
    if (!b || id === 'bt') return { error: '不支持的行为：' + id };
    if (parts.length !== b.params.length) return { error: '&' + id + ' 需要 ' + b.params.length + ' 个参数' };
    var args = [];
    for (var i = 0; i < b.params.length; i++) {
      var type = b.params[i].type;
      var raw = parts[i];
      if (type === 'layer') {
        if (!/^\d+$/.test(raw) || !Store.state().layers[Number(raw)]) return { error: '图层不存在：' + raw };
        args.push(String(Number(raw)));
      } else {
        var values = type === 'key' ? KEYS : MODS;
        var match = values.filter(function (item) {
          return item.label.toLowerCase() === raw.toLowerCase() || item.code.toLowerCase() === raw.toLowerCase();
        })[0];
        if (!match) return { error: '无效的' + (type === 'key' ? '键值' : '修饰键') + '：' + raw };
        args.push(match.code);
      }
    }
    var binding = { behavior: id, args: args, generated: true };
    if (id === 'kp') binding.label = KEYS.filter(function (k) { return k.code === args[0]; })[0].label;
    return { binding: binding };
  }

  return {
    parseBinding: parseBinding,
    KEYS: KEYS,
    ANSI: ANSI,
    MODS: MODS,
    BEHAVIORS: BEHAVIORS,
    CATS: CATS,
    paramLabel: paramLabel,
    describe: describe,
    byId: function (id) { return BEHAVIORS.filter(function (b) { return b.id === id; })[0]; }
  };
})();

export default Catalog;
