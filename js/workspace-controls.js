// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import UI from './ui.js';
import { ansi, ansiSize, keycapSample } from './design-keyboards.js';

// Product and handbook share the same DOM. Callers own state, RPC and effects.
export const maxWirelessIdleSeconds = 3600;
export const resetLabel = '恢复出厂默认键位';

function canvasMore(openMenu) {
  return UI.el('button', {
    id: 'canvas-more', class: 'iconbtn', 'aria-label': '更多操作',
    'aria-haspopup': 'menu', 'aria-expanded': 'false',
    onclick: event => openMenu(event.currentTarget)
  }, [UI.el('span', { class: 'mi', 'data-i': 'more_vert', 'aria-hidden': 'true' })]);
}

export function layerName(layer) { return layer?.name || 'Layer ' + (layer?.index ?? '?'); }

export function layerColumn(st, editingDevice, setLayer) {
  var box = UI.el('div', { class: 'layerlist', role: 'group', 'aria-label': '当前编辑层' });
  box.style.setProperty('--layer-index-width', String(st.layers.length - 1).length + 'ch');
  st.layers.forEach(function (l) {
    var name = layerName(l);
    var count = Object.keys(st.dirty).filter(function (k) { return k.split(':')[1] === String(l.index); }).length;
    box.appendChild(UI.el('button', {
      id: 'canvas-layer-' + l.index, class: 'layerpill',
      'aria-current': l.index === st.activeLayer ? 'true' : 'false',
      disabled: Boolean(editingDevice),
      'data-tip': 'Layer ' + l.index + ' · ' + name + (count ? ' · ' + count + ' 处待保存' : ''),
      onclick: function () { setLayer(l.index); }
    }, [
      UI.el('span', { class: 'layerpill__idx', text: String(l.index) }),
      UI.el('span', { class: 'layerpill__name' }, [
        UI.el('span', { text: name }),
        UI.el('span', { class: 'layerpill__name-reserve', 'aria-hidden': 'true', text: name })
      ]),
      UI.el('span', { class: 'layerpill__dot', 'data-dirty': String(Boolean(count)), 'aria-hidden': 'true' }),
      UI.el('span', { class: 'mi layerpill__go', 'data-i': 'chevron_right', 'aria-hidden': 'true' })
    ]));
  });
  return box;
}

export function legend() {
  var states = [[null, '普通'], ['selected', '已选中'], ['modified', '待保存']];
  return UI.el('ul', { class: 'legend', role: 'list', 'aria-label': '键帽状态图例' }, states.map(function ([state, label]) {
    return UI.el('li', { class: 'legend__item' }, [keycapSample(state), label]);
  }));
}

export function actionBar({
  saving, resetting, saveSucceeded, resetStatus,
  undoEnabled, redoEnabled, undoTip, redoTip, saveEnabled, saveTip, discardEnabled, resetEnabled,
  doUndo, doRedo, doSave, confirmDiscardDevice, confirmResetDevice
}) {
  return UI.el('div', { class: 'canvas-actions' }, [
    UI.el('button', {
      class: 'iconbtn', 'aria-label': '撤销',
      disabled: !undoEnabled,
      'data-tip': undoTip,
      onclick: doUndo
    }, [UI.el('span', { class: 'mi', 'data-i': 'undo', 'aria-hidden': 'true' })]),
    UI.el('button', {
      class: 'iconbtn', 'aria-label': '重做',
      disabled: !redoEnabled,
      'data-tip': redoTip,
      onclick: doRedo
    }, [UI.el('span', { class: 'mi', 'data-i': 'redo', 'aria-hidden': 'true' })]),
    UI.el('button', {
      id: 'save-changes',
      'data-saved': String(saveSucceeded),
      class: 'pill pill--primary',
      'aria-busy': String(saving),
      'aria-label': saving ? '正在保存' : saveSucceeded ? '保存成功' : '保存',
      disabled: !saveEnabled,
      'data-tip': saveTip,
      onclick: doSave
    }, [
      UI.el('span', { class: 'save-icon', 'aria-hidden': 'true' }, [
        UI.el('span', { class: 'mi', 'data-i': 'save' }),
        UI.el('span', { class: 'mi', 'data-i': 'progress_activity' }),
        UI.el('span', { class: 'mi', 'data-i': 'check' })
      ]),
      UI.el('span', { text: '保存' })
    ]),
    UI.el('button', {
      id: 'discard-changes', class: 'pill', 'data-tip': '放弃未保存的改动', disabled: !discardEnabled,
      onclick: confirmDiscardDevice
    }, [UI.el('span', { class: 'mi', 'data-i': 'close', 'aria-hidden': 'true' }), '取消']),
    UI.el('button', {
      class: 'iconbtn', 'aria-label': resetStatus, 'data-tip': resetStatus,
      'aria-busy': String(resetting), disabled: !resetEnabled,
      onclick: confirmResetDevice
    }, [UI.el('span', { class: 'mi', 'data-i': resetting ? 'progress_activity' : 'refresh', 'aria-hidden': 'true' })])
  ]);
}

export function ansiCard(st, slots, pickAnsiKey) {
  var card = UI.el('section', { class: 'card editor-card', 'aria-labelledby': 'keys-heading' });
  var board = UI.el('div', {
    class: 'ansi-keyboard',
    role: 'group',
    'aria-label': 'ANSI 104 键盘 · Layer ' + st.activeLayer + ' ' + (st.layers[st.activeLayer] ? st.layers[st.activeLayer].name : '—')
  });
  ansi(board, slots, pickAnsiKey);

  var viewport = UI.el('div', { class: 'ansi-scroll' }, [board]);
  card.appendChild(UI.el('div', { class: 'view-slide__content' }, [
    UI.el('h2', { id: 'keys-heading', class: 'workspace-title', text: 'Key:' }), viewport
  ]));

  var editorResizeObserver = new ResizeObserver(function () {
    var { width, height } = ansiSize;
    // The new heading takes space from the card, not from the existing ANSI scale.
    var style = getComputedStyle(card);
    var contentHeight = card.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    var scale = Math.min(viewport.clientWidth / width, Math.max(0, contentHeight) / height);
    viewport.style.minHeight = Math.ceil(height * scale) + 'px';
    board.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
  });
  editorResizeObserver.observe(card);
  return { card, observer: editorResizeObserver };
}

export function wirelessSurface(settings, updateSaveButton, onClose) {
  var idle = UI.el('input', { id: 'wireless-idle', class: 'parameter-input', type: 'number',
    min: 0, max: maxWirelessIdleSeconds, step: 1, required: true, value: settings.idle,
    'aria-label': '浅休眠时间（秒，0 为关闭）',
    oninput: function (event) {
      settings.idle = event.target.value;
      updateSaveButton();
    }
  });
  var rates = [125, 250, 500, 1000].map(hz => UI.el('button', {
    id: 'wireless-rate-' + hz, class: 'pill', type: 'button',
    'aria-pressed': String(hz === settings.rate),
    onclick: function (event) {
      settings.rate = hz;
      rates.forEach(button => button.setAttribute('aria-pressed', String(button === event.currentTarget)));
      updateSaveButton();
    }
  }, [String(hz)]));
  return UI.openSurface({
    title: '无线设置', icon: 'wifi_tethering',
    content: UI.el('div', { class: 'wireless-settings dialog__content dialog__copy' }, [
      UI.el('label', { class: 'wireless-settings__idle' }, ['空闲', idle, 's 后进入休眠']),
      UI.el('div', { class: 'wireless-settings__report', role: 'group', 'aria-labelledby': 'wireless-rate-label' }, [
        UI.el('div', { id: 'wireless-rate-label', text: '2.4G 回报率设置（Hz）：' }),
        UI.el('div', { class: 'wireless-settings__rates' }, rates)
      ])
    ]),
    onClose
  });
}

export function snackbar(sb, dismiss) {
  return UI.el('div', { class: 'snackbar' }, [
    UI.el('span', { class: 'snackbar__text', text: sb.text }),
    sb.action ? UI.el('button', {
      class: 'snackbar__action',
      onclick: function () { dismiss(); if (sb.onAction) sb.onAction(); }
    }, [sb.action]) : null
  ]);
}

export function modifierButtonLabel(mod) {
  return mod.label[0] + ' ' + mod.label.slice(1).replace('Gui', 'GUI');
}

/* Four corner brackets: the conventional "fit to screen" mark, drawn inline
 * because the icon subset has no glyph for it. */
function fitIcon() {
  var ns = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'fiticon');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  ['M4 9V5a1 1 0 0 1 1-1h4', 'M15 4h4a1 1 0 0 1 1 1v4',
    'M20 15v4a1 1 0 0 1-1 1h-4', 'M9 20H5a1 1 0 0 1-1-1v-4']
    .forEach(function (d) {
      var p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
  return svg;
}

function zoomSlider(canvas, setCanvasZoom, fitCanvas) {
  var input = UI.el('input', {
    class: 'zoom__input',
    type: 'range',
    min: '50', max: '150', step: '1',
    value: String(Math.round(canvas.zoom / canvas.baseZoom * 100)),
    'aria-label': '画布缩放',
    oninput: function (e) { setCanvasZoom(canvas.baseZoom * Number(e.target.value) / 100); },
    ondblclick: function () { fitCanvas(); }
  });
  return UI.el('div', { class: 'zoom' }, [
    UI.el('span', { class: 'zoom__rail', 'aria-hidden': 'true' }, [
      UI.el('span', { class: 'zoom__fill' }),
      UI.el('span', { class: 'zoom__cursor' }),
      UI.el('span', { class: 'zoom__rest' })
    ]),
    input
  ]);
}

export function syncZoomSlider(canvas) {
  var input = document.querySelector('.zoom__input');
  var fill = document.querySelector('.zoom__fill');
  var pct = Math.round(canvas.zoom / canvas.baseZoom * 100);
  if (fill) fill.style.setProperty('--zoom-fill-width', 'calc((100% - var(--sys-zoom-fill-offset)) * ' + ((pct - 50) / 100) + ')');
  if (input && Number(input.value) !== pct) input.value = String(Math.max(50, Math.min(150, pct)));
}

function connectionMeta(st) {
  if (st.transport === 'none') return { label: '未连接', icon: 'usb', tone: 'off' };
  return { label: 'USB · ' + st.device, icon: 'usb', tone: 'on' };
}

export function createTransportButton(openPortMenu) {
  var transportControl = null;
  var transportKey = null;

  return function transportButton(st, connectionPending, busy = false) {
    var meta = connectionPending
      ? { label: '连接中…', icon: 'progress_activity' } : connectionMeta(st);
    var key = meta.icon + ':' + meta.label;
    if (!transportControl) {
      transportControl = UI.el('button', {
        class: 'pill transport', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
        onclick: function (e) { openPortMenu(e.currentTarget); }
      }, [
        UI.el('span', { class: 'transport__content' }),
        UI.el('span', { class: 'mi pill__chevron', 'data-i': 'expand_more', 'aria-hidden': 'true' })
      ]);
    }
    transportControl.disabled = !!connectionPending || busy;
    transportControl.setAttribute('aria-busy', String(!!connectionPending));
    transportControl.setAttribute('aria-label', '连接：' + meta.label);
    transportControl.setAttribute('data-tip', connectionPending ? '正在连接设备' :
      (st.transport === 'none' ? '选择端口连接' : meta.label + '\n切换连接端口'));
    if (transportKey !== key) {
      var previous = transportControl.querySelector('.transport__content');
      var next = UI.el('span', { class: 'transport__content' }, [
        UI.el('span', { class: 'mi', 'data-i': meta.icon, 'aria-hidden': 'true' }),
        UI.el('span', { class: 'transport__label', text: meta.label })
      ]);
      UI.hydrateIcons(next);
      previous.replaceWith(next);
      if (transportKey && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Only the incoming state contributes to the new button width.
        previous.removeAttribute('aria-live');
        previous.setAttribute('aria-hidden', 'true');
        previous.classList.add('transport__outgoing');
        transportControl.appendChild(previous);
        var duration = UI.durationMs('--sys-motion-connection');
        previous.animate([{ opacity: 1 }, { opacity: 0 }], { duration }).onfinish = function () { previous.remove(); };
        next.animate([{ opacity: 0 }, { opacity: 1 }], { duration });
      }
      transportKey = key;
    }
    return transportControl;
  };
}

function transferButton(label, icon, onclick, enabled) {
  return UI.el('button', {
    class: 'pill pill--primary', disabled: !enabled, onclick,
    'data-tip': label + '全部图层键位 JSON'
  }, [UI.el('span', { class: 'mi', 'data-i': icon, 'aria-hidden': 'true' }), label]);
}

export function canvasHeader({
  transport, canvas, setCanvasZoom, fitCanvas, canImport, canExport,
  chooseKeymap, downloadKeymap, openCanvasMenu
}) {
  return UI.el('div', { class: 'canvas-head' }, [
    UI.el('h2', { id: 'keymap-heading', class: 'workspace-title', text: 'KeyMap:' }),
    UI.el('div', { class: 'transport-slot' }, [transport]),
    UI.el('div', { class: 'canvas-tools' }, [
      zoomSlider(canvas, setCanvasZoom, fitCanvas),
      UI.el('button', {
        class: 'iconbtn', 'aria-label': '适应画布大小', 'data-tip': '缩放到刚好铺满画布',
        onclick: fitCanvas
      }, [fitIcon()]),
      transferButton('导入', 'download', chooseKeymap, canImport),
      transferButton('导出', 'upload', downloadKeymap, canExport),
      canvasMore(openCanvasMenu)
    ])
  ]);
}
