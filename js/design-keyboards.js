// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import keyboards from '../figcraft/generated/keyboards.js';

/* Render the design's nested rectangles and text without replacing them with
 * a different keycap system. Binding and selection remain owned by the app. */
  function color(paint) {
    if (!paint) return 'transparent';
    var [r, g, b, a] = paint;
    return 'rgba(' + [r * 255, g * 255, b * 255, a].join(',') + ')';
  }
  function node(data, button) {
    var el = document.createElement(button ? 'button' : 'span');
    el.className = 'design-node';
    var s = el.style;
    s.width = data.width + 'px'; s.height = data.height + 'px';
    s.transform = 'matrix(' + (data.transform || [1, 0, 0, 1, 0, 0]).join(',') + ')';
    s.background = color(data.fill);
    if (data.radii) s.borderRadius = data.radii.join('px ') + 'px';
    if (data.outline) s.boxShadow = 'inset 0 0 0 ' + data.outline[0] + 'px ' + color(data.outline[1]);
    if (data.clip) s.overflow = 'hidden';
    return el;
  }
  function physicalLayout(host, opts, geometry) {
    var board = document.createElement('div');
    board.className = 'board design-board';
    board.style.width = geometry.width + 'px';
    board.style.height = geometry.height + 'px';
    geometry.keys.forEach(function (key) {
      var cap = document.createElement('button');
      cap.type = 'button';
      cap.className = 'design-node key layout-key';
      cap.dataset.pos = key.pos;
      cap.style.left = key.x + 'px';
      cap.style.top = key.y + 'px';
      cap.style.width = key.w + 'px';
      cap.style.height = key.h + 'px';
      cap.style.transform = 'rotate(' + key.rot + 'deg)';
      cap.style.transformOrigin = key.pivotX + 'px ' + key.pivotY + 'px';
      // ZMK's RPC describes footprints, not shapes. These positions in this
      // specific EA3 layout are encoder presses (Studio indices are one-based).
      var encoder = (geometry.name === 'ErgoAstra Split ANSI 73' || geometry.name === 'EA3 Split ANSI 73') &&
        ((geometry.positionCount === 73 && (key.pos === 22 || key.pos === 58)) ||
         (geometry.positionCount === 37 && key.pos === 22) ||
         (geometry.positionCount === 36 && key.pos === 21));
      cap.setAttribute('aria-label', (encoder ? 'Encoder ' : 'Position ') + key.pos);
      // Reuse the authored keycap faces and colors; firmware supplies the
      // footprint, while a fixed one-keyunit inset keeps wide caps consistent.
      var unit = Math.min(geometry.unit, key.w, key.h);
      var face = appendKeycapFaces(cap, key.w, key.h, unit, encoder);
      var label = document.createElement('span');
      label.className = 'key__label';
      label.textContent = opts.labels ? opts.labels(key) : '';
      var lines = String(label.textContent).split('\n');
      var longest = Math.max.apply(null, lines.map(function (line) {
        return Array.from(line).reduce(function (width, character) { return width + (character.codePointAt(0) > 127 ? 1 : 0.65); }, 0);
      }));
      label.style.fontSize = Math.min(unit * 0.23,
        Math.max(1, parseFloat(face.style.width) - unit * 0.08) / Math.max(1, longest),
        parseFloat(face.style.height) / (lines.length * 1.1)) + 'px';
      face.appendChild(label);
      if ((opts.selected || []).indexOf(key.pos) >= 0) cap.dataset.selected = 'true';
      if ((opts.modified || []).indexOf(key.pos) >= 0) cap.dataset.modified = 'true';
      if ((opts.layerKeys || []).indexOf(key.pos) >= 0) cap.dataset.layer = 'true';
      board.appendChild(cap);
    });
    host.replaceChildren(board);
    return board;
  }

  function appendKeycapFaces(cap, width, height, unit, round) {
    var template = keyboards.template;
    var faceScale = unit * 0.9 / template.width;
    var gap = unit * 0.05;
    template.faces.forEach(function (data) {
      var face = node(data);
      var t = data.transform || [1, 0, 0, 1, 0, 0];
      face.style.transform = 'none';
      face.style.left = (gap + t[4] * faceScale) + 'px';
      face.style.top = (gap + t[5] * faceScale) + 'px';
      face.style.width = (width - unit + data.width * faceScale) + 'px';
      face.style.height = (height - unit + data.height * faceScale) + 'px';
      if (data.radii) face.style.borderRadius = data.radii.map(function (r) { return r * faceScale; }).join('px ') + 'px';
      if (round) face.style.borderRadius = '50%';
      cap.appendChild(face);
    });
    return cap.children[1];
  }

  function keycapSample(state) {
    var cap = document.createElement('span');
    cap.className = 'legend__keycap';
    cap.setAttribute('aria-hidden', 'true');
    if (state) cap.dataset[state] = 'true';
    var size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sys-legend-key-size'));
    appendKeycapFaces(cap, size, size, size, false);
    return cap;
  }
  function ansiKeycap(group) {
    var cap = node(group, true);
    group.faces.forEach(function (face) { cap.appendChild(node(face)); });
    var frame = group.legend;
    if (!frame) return cap;

    var legend = node(frame);
    var [insetX, insetY] = frame.inset;
    var lines = frame.text.split('\n');
    var columns = Math.max(...lines.map(line => Array.from(line).length));
    var size = frame.size;
    // The original text boxes were sized for Inter. Fit the complete legend to
    // the face with a 0.6em budget per Cascadia Code glyph and symmetric insets.
    var fittedSize = Math.min(size, (frame.width - 2 * insetX) / (columns * 0.6));
    legend.classList.add('ansi-legend');
    legend.style.padding = insetY + 'px ' + insetX + 'px';
    // Keep the original-size line box so fitted labels share the row's baseline.
    legend.style.font = size + 'px/1.2 var(--md-sys-typescale-font)';
    legend.style.color = color(frame.color);
    var text = document.createElement('span');
    text.style.fontSize = fittedSize + 'px';
    text.textContent = frame.text;
    legend.appendChild(text);
    cap.appendChild(legend);
    return cap;
  }

  function ansi(board, slots, activate) {
    var groups = keyboards.ansi.keys.slice().sort(function (a, b) {
      return Math.round(a.transform[5] * 1000) - Math.round(b.transform[5] * 1000) || a.transform[4] - b.transform[4];
    });
    var ordered = slots.slice().sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    groups.forEach(function (group, i) {
      var key = ordered[i].key;
      var cap = ansiKeycap(group);
      cap.classList.add('keyopt'); cap.type = 'button'; cap.dataset.code = key.code;
      cap.setAttribute('aria-label', key.label + ' · ' + key.code);
      cap.dataset.tip = key.label + ' · ' + key.code;
      cap.addEventListener('click', function () { activate(cap); });
      board.appendChild(cap);
    });
  }
export function updatePhysicalSelection(board, previous, next) {
  const before = new Set(previous);
  const after = new Set(next);
  for (const position of new Set([...before, ...after])) {
    if (before.has(position) === after.has(position)) continue;
    const cap = board.querySelector(`.key[data-pos="${position}"]`);
    if (!cap) continue; // Firmware can reserve a position without a keycap.
    if (after.has(position)) cap.dataset.selected = 'true';
    else delete cap.dataset.selected;
  }
}

export { physicalLayout, keycapSample, ansi };
export const ansiSize = { width: keyboards.ansi.width, height: keyboards.ansi.height };
