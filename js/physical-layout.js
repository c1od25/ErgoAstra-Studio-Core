// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
const MAX_KEYS = 256;
const MIN_COORDINATE = -32768;
const MAX_COORDINATE = 32767;

export function normalizePhysicalLayout(layout, targetWidth = 1260) {
  if (!layout || !Array.isArray(layout.keys) || layout.keys.length === 0 || layout.keys.length > MAX_KEYS) {
    throw new Error('设备物理布局为空或超出支持范围');
  }
  if (!Number.isFinite(targetWidth) || targetWidth <= 0) throw new Error('画布宽度无效');

  const source = layout.keys.map((key, index) => {
    if (!key || typeof key !== 'object') throw new Error('设备物理布局包含无效的键位');
    const item = {
      pos: index + 1,
      x: Number(key.x ?? 0),
      y: Number(key.y ?? 0),
      w: Number(key.width ?? 0),
      h: Number(key.height ?? 0),
      rot: Number(key.r ?? 0),
      rx: Number(key.rx ?? 0),
      ry: Number(key.ry ?? 0)
    };
    if (![item.x, item.y, item.w, item.h, item.rot, item.rx, item.ry].every(value =>
      Number.isInteger(value) && value >= MIN_COORDINATE && value <= MAX_COORDINATE) ||
        item.w < 0 || item.h < 0 || (item.w === 0) !== (item.h === 0)) {
      throw new Error('设备物理布局包含无效的键位几何');
    }
    // ZMK sends rotation in centi-degrees, just as positions use centi-keyunits.
    item.rot /= 100;
    return item;
  }).filter(key => key.w !== 0);
  if (!source.length) throw new Error('设备物理布局没有可绘制的键位');

  const points = [];
  source.forEach(key => {
    const angle = key.rot * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    [[key.x, key.y], [key.x + key.w, key.y], [key.x, key.y + key.h], [key.x + key.w, key.y + key.h]]
      .forEach(([x, y]) => {
        const dx = x - key.rx, dy = y - key.ry;
        points.push([key.rx + dx * cos - dy * sin, key.ry + dx * sin + dy * cos]);
      });
  });
  const minX = Math.min(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1]));
  const maxX = Math.max(...points.map(point => point[0]));
  const maxY = Math.max(...points.map(point => point[1]));
  const sourceWidth = maxX - minX;
  if (!Number.isFinite(sourceWidth) || sourceWidth <= 0) throw new Error('设备物理布局尺寸无效');
  const scale = targetWidth / sourceWidth;

  return {
    name: String(layout.name || ''),
    // Zero-size placeholders still occupy RPC indices in the keymap.
    positionCount: layout.keys.length,
    // Preserve device coordinates before scaling and shifting the rotated bounds.
    sourceKeys: source,
    width: targetWidth,
    unit: 100 * scale,
    height: Math.max(1, (maxY - minY) * scale),
    keys: source.map(key => ({
      pos: key.pos,
      x: (key.x - minX) * scale,
      y: (key.y - minY) * scale,
      w: key.w * scale,
      h: key.h * scale,
      rot: key.rot,
      pivotX: (key.rx - key.x) * scale,
      pivotY: (key.ry - key.y) * scale
    }))
  };
}
