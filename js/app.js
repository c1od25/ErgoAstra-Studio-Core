// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import { actionBar, ansiCard, canvasHeader, createTransportButton, layerColumn, layerName, legend, maxWirelessIdleSeconds,
  modifierButtonLabel, resetLabel, snackbar, syncZoomSlider, wirelessSurface } from './workspace-controls.js';
import { normalizePhysicalLayout } from './physical-layout.js';
import { exportKeymap, importChanges, sameBinding, serializeKeymap } from './keymap-json.js';
import { DraftConflict, keymapBaseline, saveImportedBindings } from './device-save.js';
import { deviceAccess, guardPageExit } from './device-session.js';
import { isHidValue, parameterSlots, updatedParameters, withHidModifiers } from './behavior-editor.js';
import { physicalLayout, updatePhysicalSelection } from './design-keyboards.js';
import projectTitleUrl from '../assets/project-intro-title.svg?url&no-inline';
import { projectDetails } from './project-details.js';
import projectVersionsUrl from '../assets/project-intro-versions.svg?url&no-inline';
import { releaseDate as studioReleaseDate, version as studioVersion } from '../package.json';
import { createShowKey } from './showkey.js';
import { releasePage } from './firmware-releases.js';
import { createEditSidebar, restoreSidebarScroll, sidebarGroups, sidebarScroll, updateEditSidebar } from './edit-sidebar.js';
import { confirm } from './dialog.js';
import UI from './ui.js';
import Store from './store.js';
import Cat from './catalog.js';
import {
  behaviorAliases, behaviorParameterSets, completeParameters, editableParameterSets, editorBinding, matchesParameter,
  parameterKey, parameterOptions, parametersRejected
} from './behavior-parameters.js';
import { hidUsages } from './hid-usages.js';

/* EA3 Studio shell and device editing for FigCraft node/3792. */
(function (root) {
  'use strict';

  var studioClient = null;
  var showKeysOnFirstLoad = false;
  var unlockDialog = null;
  var deviceBehaviors = new Map();
  var editorAliases = new Map();
  var unavailableBehaviors = new Set();
  var rejectedBindings = new Map();
  var loadingDevice = null;
  var editingDevice = null;
  var bindingDraft = null;
  var importBaseline = null;
  var savedLayerNames = new Map();
  var deviceGeneration = 0;
  var unsupportedImportClient = null;
  var wirelessSettings = null;
  var wirelessDialog = null;
  var saveSucceeded = false;
  var pendingSync = { keys: false, wireless: false };
  var disconnectDuringWrite = '';

  function behaviorCode(name) {
    var value = String(name || '').toLowerCase().replace(/^zmk_behavior_/, '').replace(/[^a-z0-9]/g, '');
    var aliases = {
      keypress: 'kp', momentarylayer: 'mo', togglelayer: 'tog', tolayer: 'to', layertap: 'lt',
      modtap: 'mt', stickkey: 'sk', stickykey: 'sk', output: 'out', toggleoutputs: 'out',
      outputselection: 'out', bluetooth: 'bt', reset: 'reset', none: 'none'
    };
    return aliases[value] || null;
  }

  function disconnectDevice() {
    var message = disconnectDuringWrite || 'Studio 连接已断开';
    disconnectDuringWrite = '';
    unlockDialog?.close();
    wirelessSettings = null;
    saveSucceeded = false;
    pendingSync = { keys: false, wireless: false };
    deviceGeneration++;
    studioClient = null;
    showKeysOnFirstLoad = false;
    editingDevice = null;
    deviceBehaviors = new Map();
    editorAliases = new Map();
    unavailableBehaviors.clear();
    rejectedBindings.clear();
    bindingDraft = null;
    importBaseline = null;
    savedLayerNames.clear();
    canvas.fitted = false;
    Store.replaceFromDevice({ transport: 'none', port: '', name: '', unlocked: false, keymapLoaded: false, layers: [], binding: {} });
    Store.showSnackbar(message);
  }

  function deviceKeymap(remote, positionCount, behaviors, aliases) {
    if (!remote.layers.length || remote.layers.some(layer => layer.bindings.length !== positionCount) ||
        new Set(remote.layers.map(layer => layer.id)).size !== remote.layers.length) {
      throw new Error('设备没有返回完整的键位图');
    }
    var layers = remote.layers.map((layer, index) => ({ id: layer.id, index: index, name: layer.name, origin: '设备' }));
    var binding = {};
    remote.layers.forEach(function (layer, index) {
      layer.bindings.forEach(function (raw, position) {
        binding[(position + 1) + ':' + index] = describeDeviceBinding(raw, layers, behaviors, aliases);
      });
    });
    return { layers, binding, availableLayers: remote.availableLayers, maxLayerNameLength: remote.maxLayerNameLength };
  }

  function describeDeviceBinding(raw, layers, behaviors = deviceBehaviors, aliases = editorAliases) {
    var { behaviorId, param1, param2 } = editorBinding(raw, aliases);
    var detail = behaviors.get(behaviorId);
    var code = detail?.code;
    var params = [param1, param2];
    var args = [];
    var labels = [];
    params.forEach(function (value, index) {
      var option = detail && parameterOptions(detail.sets, index, params, layers)
        .find(item => matchesParameter(item, value, layers));
      if (option?.valueType === 'nil' || (!option && !value)) return;
      var arg = value.toString();
      var label = option?.name || arg;
      if (!option) arg = label = '0x' + value.toString(16).toUpperCase();
      if (option?.valueType === 'range') label = arg;
      if (option?.valueType === 'layerId') arg = label = String(layers.find(layer => layer.id === value).index);
      if (option?.valueType === 'hidUsage') {
        label = hidLabel(value);
        var modifier = code === 'mt' && index === 0 ? Cat.MODS[value - 0x700e0] : null;
        if (modifier) arg = modifier.code;
        else if (value >= 0x70000 && value <= 0x7ffff) arg = '0x' + (value & 0xffff).toString(16).toUpperCase().padStart(2, '0');
      }
      args.push(arg);
      labels.push(label);
    });
    var name = detail?.name || (behaviorId === -1 ? '—' : 'Behavior #' + behaviorId);
    return { behavior: code || 'rpc:' + behaviorId, args, labels, label: code === 'kp' ? (labels[0] || name) : name,
      code: [code ? '&' + code : name].concat(labels).join(' '),
      rpcBinding: { behaviorId: raw.behaviorId, param1: raw.param1, param2: raw.param2 } };
  }

  async function readDeviceMap(session, behaviors = deviceBehaviors) {
    var remote = await session.request('getKeymap');
    var layout = await session.request('getPhysicalLayouts');
    var physicalLayout = normalizePhysicalLayout(layout.layouts[layout.activeLayoutIndex]);
    var positionCount = physicalLayout.positionCount;
    var aliases = behaviorAliases(behaviors, detail => editableSets(detail, remote.layers));
    return { ...deviceKeymap(remote, positionCount, behaviors, aliases), physicalLayout, positionCount, aliases };
  }

  function pauseDraft(reason) {
    Store.setDraftConflict(reason);
    Store.showSnackbar(reason + '。已暂停写入，请先导出草稿，再点「取消」读取设备。');
  }

  async function loadDeviceKeymap(preserveOnError, refreshBehaviors = true, keepDraft = false) {
    var client = studioClient;
    var generation = deviceGeneration;
    if (!client || !Store.state().unlocked || (loadingDevice && loadingDevice.generation === generation)) return false;
    var operation = { generation: generation };
    loadingDevice = operation;
    function current() { return studioClient === client && deviceGeneration === generation; }
    try {
      var behaviors = deviceBehaviors;
      if (refreshBehaviors) {
        behaviors = new Map();
        var behaviorIds = await client.listBehaviors();
        for (var id of behaviorIds) {
          if (!current()) return false;
          try {
            var detail = await client.getBehaviorDetails(id);
            var name = detail.displayName === 'EA3 Bluetooth' ? 'Bluetooth Hosts' :
              detail.displayName || 'Behavior #' + id;
            var code = behaviorCode(name);
            behaviors.set(id, { id, name, code, sets: behaviorParameterSets(detail, code) });
          } catch (error) {
            if (!current()) return false;
            console.warn('Studio behavior metadata unavailable', id, error);
            behaviors.set(id, { id, name: 'Behavior #' + id, sets: [] });
          }
        }
      }
      var session = editSession(client, generation);
      var { aliases, ...keymap } = await readDeviceMap(session, behaviors);
      var unsaved = await session.request('checkUnsaved');
      if (!current()) return false;
      loadingDevice = null;
      if (keepDraft && Store.state().localImport) {
        if (Store.state().draftConflict || keymapBaseline(keymap) !== importBaseline) {
          pauseDraft(Store.state().draftConflict || '设备键图已改变');
          return false;
        }
        return true;
      }
      if (!unsaved) rememberLayerNames(keymap.layers);
      deviceBehaviors = behaviors;
      editorAliases = aliases;
      bindingDraft = null;
      importBaseline = null;
      if (JSON.stringify(Store.state().physicalLayout) !== JSON.stringify(keymap.physicalLayout)) canvas.fitted = false;
      Store.replaceFromDevice({
        port: 'USB', name: Store.state().device, serialNumber: Store.state().serialNumber,
        firmwareVersion: Store.state().firmwareVersion,
        firmwareReleaseDate: Store.state().firmwareReleaseDate,
        unlocked: true, keymapLoaded: true, layoutCompatible: true, ...keymap, unsaved
      });
      return true;
    } catch (error) {
      if (!current()) return false;
      loadingDevice = null;
      if (keepDraft && Store.state().localImport) {
        pauseDraft('未能核对设备键图：' + error.message);
        return false;
      }
      if (!preserveOnError) {
        Store.replaceFromDevice({ port: 'USB', name: Store.state().device, serialNumber: Store.state().serialNumber,
          firmwareVersion: Store.state().firmwareVersion,
          firmwareReleaseDate: Store.state().firmwareReleaseDate,
          unlocked: Store.state().unlocked, keymapLoaded: false, layers: [], binding: {} });
      }
      Store.showSnackbar(error.message || '读取设备 keymap 失败');
      return false;
    } finally {
      if (loadingDevice === operation) loadingDevice = null;
    }
  }

  function snackbarHost() {
    var host = UI.el('div', { class: 'snackbars', role: 'status', 'aria-live': 'polite' });
    var sb = Store.snackbar();
    var id = 0;
    if (sb) {
      id = sb.id;
      host.appendChild(snackbar(sb, () => Store.dismissSnackbar(id)));
      if (snackbarHost.id !== id) {
        snackbarHost.id = id;
        clearTimeout(snackbarHost.timer);
        snackbarHost.timer = setTimeout(function () { Store.dismissSnackbar(id); }, UI.durationMs('--sys-snackbar-lifetime'));
      }
    }
    return host;
  }

  /* ---------------- board ---------------- */

  function hasDeviceKeymap(st) {
    return !connectionPending && st.transport !== 'none' && st.keymapLoaded && !!st.physicalLayout;
  }

  function renderBoardInto(host) {
    var st = Store.state();
    if (!hasDeviceKeymap(st)) {
      host.replaceChildren();
      return null;
    }
    var layer = st.activeLayer;
    var labels = {};
    st.physicalLayout.keys.forEach(function (k) {
      var b = Store.bindingAt(st, k.pos, layer);
      labels[k.pos] = b?.label || '—';
      if (b && /^(mo|tog|to|lt|mt|sk)$/.test(b.behavior)) {
        labels[k.pos] = [b.behavior.toUpperCase(), b.labels.join(' / ')].filter(Boolean).join('\n');
      }
    });

    var modified = [];
    var layerKeys = [];
    Object.keys(st.dirty).forEach(function (k) {
      var parts = k.split(':');
      if (String(layer) === parts[1]) modified.push(Number(parts[0]));
    });
    Object.keys(st.binding).forEach(function (key) {
      var parts = key.split(':');
      if (String(layer) !== parts[1]) return;
      var binding = st.binding[key];
      var detail = deviceBehaviors.get(binding.rpcBinding?.behaviorId);
      if (detail?.sets.some(set => [set.param1, set.param2].some(options => options?.some(option => option.valueType === 'layerId')))) {
        layerKeys.push(Number(parts[0]));
      }
    });

    host.innerHTML = '';
    var board = physicalLayout(host, {
      labels: function (k) { return labels[k.pos] || ''; },
      selected: st.selected,
      modified: modified,
      layerKeys: layerKeys
    }, st.physicalLayout);

    board.querySelectorAll('.key').forEach(function (el) {
      var pos = Number(el.dataset.pos);
      if (!Store.canEdit(st) || (studioClient && pos > st.positionCount)) {
        /* read-only still allows inspecting a key — only writing is blocked */
        el.setAttribute('aria-disabled', 'true');
      }
      var b = Store.bindingAt(st, pos, layer);
      el.setAttribute('aria-label', 'position ' + pos + ' · ' + (b?.code || '—'));
    });

    UI.installBoardSelection(host, function (pos, additive) {
      if (editingDevice) return;
      if (studioClient && pos > Store.state().positionCount) {
        Store.showSnackbar('此位置不属于当前设备布局');
        return;
      }
      Store.select(pos, additive);
    });
    UI.hydrateIcons(host);
    return board;
  }

  /* ---------------- free canvas ---------------- */

  var canvas = { zoom: 1, baseZoom: 1, x: 0, y: 0, fitted: false, autoFit: false };
  var canvasResizeObserver = null;

  function canvasStage() { return document.querySelector('.canvas-stage'); }

  function canvasBoard() {
    var stage = canvasStage();
    return stage ? stage.querySelector('.board') : null;
  }

  function positionBoard(board) {
    board.style.transform = 'translate(' + canvas.x + 'px,' + canvas.y + 'px) scale(' + canvas.zoom + ')';
  }

  function applyCanvas() {
    var board = canvasBoard();
    if (board) positionBoard(board);
    syncZoomSlider(canvas);
  }

  function fitCanvas() {
    var board = canvasBoard();
    var stage = canvasStage();
    if (!board || !stage) return;
    var bounds = stage.getBoundingClientRect();
    var card = stage.closest('.canvas-card');
    var transport = card.querySelector('.transport').getBoundingClientRect();
    var foot = card.querySelector('.canvas-foot').getBoundingClientRect();
    var gutter = stage.parentNode.querySelector('.canvas-gutter');
    var style = getComputedStyle(card);
    var inset = parseFloat(style.getPropertyValue('--sys-canvas-fit-inset'));
    var layerGap = parseFloat(style.getPropertyValue('--sys-canvas-fit-layer-gap'));
    var centerX = transport.left + transport.width / 2 - bounds.left;
    var left = gutter?.offsetWidth ? gutter.getBoundingClientRect().right - bounds.left + layerGap : inset;
    // Keep the layout centered on USB while clearing the layer list.
    var right = bounds.width - inset;
    var width = 2 * Math.min(centerX - left, right - centerX);
    var verticalInset = Math.max(transport.bottom - bounds.top, bounds.bottom - foot.top);
    var height = bounds.height - 2 * verticalInset;
    var geometry = Store.state().physicalLayout;
    var z = Math.min(4, Math.max(1, width) / geometry.width, Math.max(1, height) / geometry.height);
    canvas.baseZoom = z;
    canvas.zoom = z;
    canvas.x = centerX - geometry.width * z / 2;
    canvas.y = (bounds.height - geometry.height * z) / 2;
    canvas.fitted = true;
    canvas.autoFit = true;
    applyCanvas();
  }

  function zoomCanvasAt(clientX, clientY, factor) {
    var stage = canvasStage();
    if (!stage) return;
    var r = stage.getBoundingClientRect();
    var px = clientX - r.left;
    var py = clientY - r.top;
    var next = Math.max(canvas.baseZoom * 0.5, Math.min(canvas.baseZoom * 1.5, canvas.zoom * factor));
    if (next !== canvas.zoom) canvas.autoFit = false;
    var k = next / canvas.zoom;
    canvas.x = px - (px - canvas.x) * k;
    canvas.y = py - (py - canvas.y) * k;
    canvas.zoom = next;
    applyCanvas();
  }

  function setCanvasZoom(next) {
    var stage = canvasStage();
    var clamped = Math.max(canvas.baseZoom * 0.5, Math.min(canvas.baseZoom * 1.5, next));
    if (!stage) { canvas.zoom = clamped; return; }
    var r = stage.getBoundingClientRect();
    zoomCanvasAt(r.left + r.width / 2, r.top + r.height / 2, clamped / canvas.zoom);
  }

  function installCanvas(stage, board) {
    stage.addEventListener('click', function (e) {
      if (editingDevice || e.button !== 0 || e.target.closest('.key') || !Store.state().selected.length) return;
      Store.select([]);
    });
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomCanvasAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });

    var drag = null;
    var frame = null;
    function paintDrag() {
      frame = null;
      if (stage.isConnected) positionBoard(board);
    }
    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== 1 || !board || drag) return;
      e.preventDefault();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: canvas.x, oy: canvas.y };
      stage.setPointerCapture(e.pointerId);
      stage.dataset.panning = 'true';
    });
    /* Chromium opens the autoscroll widget on middle press; suppress it while
     * the canvas is panning */
    stage.addEventListener('auxclick', function (e) { if (e.button === 1) e.preventDefault(); });
    stage.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      canvas.x = drag.ox + (e.clientX - drag.x);
      canvas.y = drag.oy + (e.clientY - drag.y);
      canvas.autoFit = false;
      if (frame === null) frame = requestAnimationFrame(paintDrag);
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      if (frame !== null) {
        cancelAnimationFrame(frame);
        paintDrag();
      }
      delete stage.dataset.panning;
      if (stage.hasPointerCapture(e.pointerId)) stage.releasePointerCapture(e.pointerId);
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('lostpointercapture', endDrag);
    stage.addEventListener('dblclick', function (e) {
      if (e.target.closest('.key')) return;
      fitCanvas();
    });
  }

  /* ---------------- canvas card ---------------- */

  function editSidebarContent(st) {
    if (!hasDeviceKeymap(st)) return null;
    var draft = currentDraft(st);
    var slot = draft && inlineParameter(draft, 'layerId');
    var hidSlot = draft && inlineParameter(draft, 'hidUsage');
    var pinned = ['kp', 'mo', 'tog'];
    var behaviors = Array.from(deviceBehaviors.values()).filter(behavior =>
      !editorAliases.has(behavior.id) && editableSets(behavior, st.layers).length);
    function priority(code) { return pinned.includes(code) ? pinned.indexOf(code) : pinned.length; }
    behaviors.sort((a, b) => priority(a.code) - priority(b.code) || a.name.localeCompare(b.name) || a.id - b.id);
    var canPick = canEditDevice(st) && st.selected.length > 0;
    var layerValue = slot && draft.values[slot.index];
    var behaviorItems = behaviors.map(behavior => ({
      id: 'behavior-' + behavior.id, name: behavior.name,
      selected: draft ? draft.detail.id === behavior.id : !st.selected.length && behavior.code === 'kp',
      disabled: !canPick, pick: () => pickBehavior(behavior)
    }));
    var layerItems = st.layers.filter(layer => !slot || parameterAvailable(draft, slot.index, layer.id, st.layers))
      .map(layer => ({
        id: 'target-layer-' + layer.index, name: layerName(layer), selected: Boolean(slot && layerValue === layer.id),
        disabled: !canPick || !slot, pick: () => setDraftParameter(draft, slot.index, layer.id)
      }));
    return sidebarGroups(behaviorItems, sidebarModifiers(st, draft, hidSlot, canPick), layerItems);
  }

  function sidebarModifiers(st, draft, slot, canPick) {
    var value = slot ? draft.values[slot.index] : undefined;
    var ready = Boolean(slot && isHidValue(slot, value));
    var name = slot?.options.find(option => option.valueType === 'hidUsage')?.name;
    var items = Cat.MODS.map(function (mod) {
      var flag = Number(mod.code);
      var toggled = withHidModifiers(value, (value >>> 24) ^ flag);
      return {
        id: 'modifier-' + mod.code, name: modifierButtonLabel(mod),
        selected: ready && Boolean((value >>> 24) & flag),
        // Keep keyboard focus on the toggle while the serialized RPC is pending.
        busy: ready && editingDevice,
        disabled: !ready || (!canPick && !editingDevice) || !parameterAvailable(draft, slot.index, toggled, st.layers),
        pick: () => { if (canPick && ready) setDraftParameter(draft, slot.index, toggled); }
      };
    });
    return { name, items };
  }

  var connectionPending = null;
  const transportButton = createTransportButton(openPortMenu);

  const { deviceBusy, deviceReady, canEditDevice, canResetDevice, editSession } = deviceAccess(() => ({
    client: studioClient, generation: deviceGeneration, editingDevice, connectionPending, loadingDevice
  }), Store.canEdit);

  function rereadKeymapEnabled(st) {
    return canResetDevice(st) && Store.dirtyCount(st) === 0;
  }

  function canvasActions(st) {
    var dirty = Store.dirtyCount(st);
    var saveKeys = canEditDevice(st) && Store.canSave(st);
    var saveWireless = wirelessDirty();
    var retrySync = canResetDevice(st) && (pendingSync.keys || pendingSync.wireless);
    var resetStatus = st.resetting ? '正在重置键位' : resetLabel;
    if (dirty || saveWireless) saveSucceeded = false;
    return actionBar({
      saving: st.saving, resetting: st.resetting, saveSucceeded, resetStatus,
      undoEnabled: canEditDevice(st) && Store.canUndo(), redoEnabled: canEditDevice(st) && Store.canRedo(),
      undoTip: Store.canUndo() ? '撤销：' + Store.lastLabel() : '没有可撤销的改动',
      redoTip: Store.canRedo() ? '重做：' + Store.nextLabel() : '没有可重做的改动',
      saveEnabled: saveKeys || (canResetDevice(st) && saveWireless) || retrySync,
      saveTip: saveTip(st, dirty, saveWireless),
      discardEnabled: (canEditDevice(st) || (st.draftConflict && deviceReady(st))) && dirty,
      resetEnabled: canResetDevice(st),
      doUndo, doRedo, doSave, confirmDiscardDevice, confirmResetDevice
    });
  }

  function saveTip(st, count, wireless) {
    if (st.draftConflict) return '写入暂停，请先导出草稿，再点「取消」读取设备';
    if (count && wireless) return '保存键位和无线设置';
    if (wireless) return '保存无线设置';
    if (count) return '保存 ' + count + ' 处改动到键盘';
    if (st.unlocked && (pendingSync.keys || pendingSync.wireless)) return '重试左右半区同步';
    return st.unlocked ? '没有待保存的改动' : '解锁后才能保存';
  }

  function canTransfer(st, importing) {
    return deviceReady(st) && (!importing || Store.canEdit(st)) && !!st.physicalLayout && st.positionCount > 0 &&
      st.layers.length > 0 && Object.keys(st.binding).length === st.positionCount * st.layers.length &&
      deviceBehaviors.size > 0 && (!importing || (unsupportedImportClient !== studioClient &&
        Array.from(deviceBehaviors.values()).some(detail => editableSets(detail, st.layers).length)));
  }

  function downloadKeymap() {
    var st = Store.state();
    if (!canTransfer(st)) return;
    var json;
    try { json = serializeKeymap(exportKeymap(st, deviceBehaviors)); }
    catch (error) { Store.showSnackbar('导出失败 · ' + error.message); return; }
    var url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    var link = UI.el('a', { href: url, download: st.device.replace(/[\\/:*?"<>|]/g, '_') + '-keymap.json' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function chooseKeymap() {
    if (!canTransfer(Store.state(), true)) return;
    var generation = deviceGeneration;
    var source = keymapBaseline(Store.state());
    var picker = UI.el('input', { type: 'file', accept: '.json,application/json' });
    picker.onchange = async function () {
      var file = picker.files[0];
      if (!file) return;
      try {
        if (file.size > 8 * 1024 * 1024) throw new Error('键位文件超过 8 MB');
        var data = JSON.parse(await file.text());
        var st = Store.state();
        if (generation !== deviceGeneration || !canTransfer(st, true)) return;
        if (source !== keymapBaseline(st)) {
          Store.showSnackbar('读取文件期间键图已改变，请重新导入。');
          return;
        }
        var changes = importChanges(data, st, deviceBehaviors, (detail, values) =>
          rejectedBindings.get(detail.id)?.has(parameterKey(values)) ? [] : editableSets(detail, st.layers));
        if (!changes.length) { Store.showSnackbar('键位与当前配置相同'); return; }
        var bindings = changes.map(({ key, raw }) => [key, describeDeviceBinding(raw, st.layers)]);
        bindingDraft = null;
        if (!st.localImport) importBaseline = keymapBaseline(st);
        Store.commit('导入键位', function (state) {
          state.localImport = true;
          for (var [key, binding] of bindings) {
            state.binding[key] = binding;
            state.dirty[key] = true;
          }
        });
        Store.showSnackbar(`已导入 ${changes.length} 处改动，点击「保存」写入设备`);
      } catch (error) {
        Store.showSnackbar('导入失败 · ' + (error instanceof SyntaxError ? 'JSON 格式错误' : error.message));
      }
    };
    picker.click();
  }

  function canvasCard(st) {
    var card = UI.el('section', { class: 'card canvas-card', 'aria-labelledby': 'keymap-heading' });

    var head = canvasHeader({
      transport: transportButton(st, connectionPending, deviceBusy(st)), canvas, setCanvasZoom, fitCanvas,
      canImport: canTransfer(st, true), canExport: canTransfer(st, false),
      chooseKeymap, downloadKeymap, openCanvasMenu
    });

    var stage = UI.el('div', { class: 'canvas-stage', 'aria-label': '板面画布' });
    var host = UI.el('div', { id: 'board', class: 'board-host' });
    stage.appendChild(host);

    var gutter = hasDeviceKeymap(st) ? UI.el('div', { class: 'canvas-gutter' }, [layerColumn(st, editingDevice, index => Store.setLayer(index))]) : null;
    var body = UI.el('div', { class: 'canvas-body' }, [gutter, stage]);
    var foot = UI.el('div', { class: 'canvas-foot' }, [legend(), canvasActions(st)]);

    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(foot);

    if (canvasResizeObserver) canvasResizeObserver.disconnect();
    queueMicrotask(function () {
      if (!stage.isConnected) return;
      var board = renderBoardInto(host);
      installCanvas(stage, board);
      if (!board) { canvas.fitted = false; return; }
      if (!canvas.fitted || canvas.autoFit) fitCanvas();
      else applyCanvas();
      canvasResizeObserver = new ResizeObserver(function () {
        if (canvas.autoFit && stage.isConnected) fitCanvas();
      });
      canvasResizeObserver.observe(stage);
      if (gutter) canvasResizeObserver.observe(gutter);
    });
    return card;
  }

  /* ---------------- editor card ---------------- */

  var editorResizeObserver = null;

  function editorCard(st) {
    editorResizeObserver?.disconnect();
    var editor = ansiCard(st, Cat.ANSI, pickAnsiKey);
    editorResizeObserver = editor.observer;
    return editor.card;
  }

  /* ---------------- page ---------------- */

  var root_el = null;
  var editorPages = null;
  var aboutPanel = null;
  var renderedView = null;
  var viewSlide = null;

  function settleView(view) {
    editorPages.classList.remove('view-slide');
    aboutPanel.card.hidden = aboutPanel.card.inert = view !== 'about';
    var keysPanel = editorPages.querySelector('[aria-labelledby="keys-heading"]');
    if (view === 'about') {
      keysPanel?.remove();
      editorResizeObserver?.disconnect();
    } else {
      keysPanel.inert = false;
    }
  }

  function slideView(view) {
    UI.hideTip();
    var reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (viewSlide) {
      viewSlide.setTarget(view);
      if (reduced) viewSlide?.finish();
      return;
    }
    var oldPanel = editorPages.querySelector('.editor-card:not([hidden])');
    var down = view === 'about';
    var panel = down ? aboutPanel.card : editorCard(Store.state());
    if (!down) editorPages.appendChild(panel);
    renderedView = view;
    UI.hydrateIcons(panel);
    if (reduced) {
      settleView(view);
      return;
    }
    editorPages.classList.add('view-slide');
    panel.hidden = panel.inert = false;
    oldPanel.inert = true;
    var oldContent = oldPanel.firstElementChild;
    var newContent = panel.firstElementChild;
    var duration = UI.durationMs('--sys-motion-page');
    var easing = getComputedStyle(editorPages).getPropertyValue('--sys-ease-page').trim();
    var direction = down ? 1 : -1;
    var outgoing, incoming;
    var from = 0;
    var to = 0;

    function animateTo(target) {
      // Retarget from the shared eased progress so position and opacity
      // stay continuous when the wheel changes direction.
      var progress = incoming?.effect.getComputedTiming().progress ?? 0;
      from += (to - from) * progress;
      to = target;
      outgoing?.cancel();
      incoming?.cancel();
      if (from === to) {
        slide.finish();
        return;
      }
      var options = { duration: duration * Math.sqrt(Math.abs(to - from)), fill: 'both', easing };
      function pageFrame(offset, isAbout) {
        // Measure the travel against the viewport: the two content boxes have different padding.
        var frame = { transform: `translateY(calc(${direction * offset} * (100cqh + var(--sys-view-slide-gap))))` };
        if (isAbout) frame.opacity = 1 - Math.abs(offset);
        return frame;
      }
      outgoing = oldContent.animate([pageFrame(-from, !down), pageFrame(-to, !down)], options);
      incoming = newContent.animate([pageFrame(1 - from, down), pageFrame(1 - to, down)], options);
      outgoing.startTime = incoming.startTime = document.timeline.currentTime;
      var animation = incoming;
      animation.onfinish = function () {
        if (viewSlide === slide && incoming === animation) slide.finish();
      };
    }

    var slide = viewSlide = {
      setTarget: function (target) {
        renderedView = target;
        var forward = target === view;
        oldPanel.inert = forward;
        panel.inert = !forward;
        animateTo(forward ? 1 : 0);
      },
      finish: function () {
        viewSlide = null;
        outgoing.cancel();
        incoming.cancel();
        settleView(renderedView);
      }
    };
    animateTo(1);
  }

  function render() {
    updateLeaveGuard();
    UI.closeMenu();
    var st = Store.state();
    if (!aboutPanel) aboutPanel = createAboutPanel();
    var firmwareLabel = st.firmwareVersion || '—';
    if (st.firmwareReleaseDate) firmwareLabel += ` (${st.firmwareReleaseDate})`;
    if (aboutPanel.firmware.textContent !== firmwareLabel) aboutPanel.firmware.textContent = firmwareLabel;
    if (wirelessDialog && (!wirelessSettings?.saved || !canResetDevice(st))) wirelessDialog.close();
    var view = currentView();
    if (root_el && renderedView !== view) {
      slideView(view);
      return;
    }
    if (viewSlide) viewSlide.finish();
    var focused = document.activeElement;
    var focusSelector = null;
    if (root_el && root_el.contains(focused)) {
      if (focused.id) focusSelector = '#' + CSS.escape(focused.id);
      else if (focused.dataset.pos) focusSelector = '.key[data-pos="' + focused.dataset.pos + '"]';
      else if (focused.dataset.code) focusSelector = '.keyopt[data-code="' + CSS.escape(focused.dataset.code) + '"]';
    }
    var scroll = sidebarScroll(root_el?.querySelector('.edit-sidebar'));
    var canvasLayerScroll = root_el?.querySelector('.canvas-gutter')?.scrollTop || 0;
    var sidebar = createEditSidebar(editSidebarContent(st));
    var canvasPanel = canvasCard(st);
    var messages = snackbarHost();
    renderedView = view;

    var grid;
    if (!root_el) {
      editorPages = UI.el('div', { class: 'editor-pages' }, [aboutPanel.card]);
      if (view === 'keys') editorPages.appendChild(editorCard(st));
      var workspace = UI.el('div', { class: 'editor-workspace' }, [editorPages, createShowKey()]);
      grid = UI.el('div', { class: 'stage' }, [
        UI.el('div', { class: 'studio-sidebar' }, [
          UI.el('h1', { class: 'studio-wordmark', text: 'zmk\nstudio+' }), sidebar
        ]),
        UI.el('main', { class: 'studio-workspace' }, [canvasPanel, workspace]), messages
      ]);
      grid.inert = UI.anySurfaceOpen();
      root_el = UI.el('div', { id: 'app-root' });
      root_el.appendChild(grid);
      document.body.prepend(root_el);
      settleView(view);
    } else {
      grid = root_el.firstElementChild;
      grid.inert = UI.anySurfaceOpen();
      grid.querySelector('.edit-sidebar').replaceWith(sidebar);
      grid.querySelector('.canvas-card').replaceWith(canvasPanel);
      grid.querySelector('.snackbars').replaceWith(messages);
      if (view === 'keys') editorPages.querySelector('[aria-labelledby="keys-heading"]').replaceWith(editorCard(st));
    }
    restoreSidebarScroll(sidebar, scroll);
    var canvasLayerList = grid.querySelector('.canvas-gutter');
    if (canvasLayerList) canvasLayerList.scrollTop = canvasLayerScroll;
    document.dispatchEvent(new CustomEvent('render'));
    UI.hydrateIcons(document);
    requestAnimationFrame(function () {
      var host = document.getElementById('board');
      if (host && !host.firstChild) renderBoardInto(host);
      if (focusSelector && !UI.anySurfaceOpen()) {
        var next = root_el.querySelector(focusSelector);
        if (next) next.focus({ preventScroll: true });
      }
      // Render the device and finish the connection UI before starting the slide.
      var state = Store.state();
      if (showKeysOnFirstLoad && state.unlocked && hasDeviceKeymap(state)) {
        showKeysOnFirstLoad = false;
        if (currentView() === 'about' && location.hash !== '#releases') go('keys');
      }
    });
  }

  function updateSelection(st, change) {
    var board = root_el?.querySelector('#board .design-board');
    var sidebar = root_el?.querySelector('.edit-sidebar');
    // Navigation owns the transient panel DOM; let render() finish the slide.
    if (viewSlide || renderedView !== currentView() || !board || !sidebar || !hasDeviceKeymap(st)) return false;

    UI.closeMenu();
    UI.hideTip();
    updatePhysicalSelection(board, change.previous, change.next);
    updateEditSidebar(sidebar, editSidebarContent(st));
    return true;
  }

  /* ---------------- actions ---------------- */

  function go(view) {
    if (location.hash.slice(1) !== view) location.hash = '#' + view;
    render();
  }

  async function bindingRequest(session, method, ...args) {
    try { return await session.request(method, ...args); }
    catch (error) {
      if (session.current() && error.code === 'RPC_NOT_FOUND') unsupportedImportClient = studioClient;
      throw error;
    }
  }

  async function runDeviceEdit(failure, apply) {
    if (!canEditDevice(Store.state())) return;
    var session = editSession(studioClient, deviceGeneration);
    editingDevice = session;
    render();
    try {
      await apply(session);
    } catch (error) {
      if (session.current()) {
        bindingDraft = null;
        if (session.changed) await loadDeviceKeymap(false, false);
        if (session.current()) Store.showSnackbar(failure + ' · ' + error.message);
      }
    } finally {
      if (editingDevice === session) { editingDevice = null; render(); }
    }
  }

  async function syncDeviceHistory(session, snapshot) {
    var target = JSON.parse(snapshot);
    var current = Store.state();
    // Only bindings enter history. Loading another layout clears both stacks.
    for (var layer of current.layers) {
      for (var position = 1; position <= current.positionCount; position++) {
        var source = Store.bindingAt(current, position, layer.index).rpcBinding;
        var destination = target.binding[position + ':' + layer.index].rpcBinding;
        if (!sameBinding(source, destination)) {
          await writeBindingToDevice(session, position, layer.id, destination);
        }
      }
    }
  }

  function changeHistory(redo) {
    var candidate = redo ? Store.peekRedo() : Store.peekUndo();
    if (!candidate) return;
    var action = redo ? '重做' : '撤销';
    if (Store.state().localImport || JSON.parse(candidate.after).localImport) {
      if (!canEditDevice(Store.state())) return;
      bindingDraft = null;
      if (redo) Store.redo(); else Store.undo();
      Store.showSnackbar('已' + action + ' · ' + candidate.label);
      return;
    }
    void runDeviceEdit(action + '失败', async function (session) {
      await syncDeviceHistory(session, redo ? candidate.after : candidate.before);
      var unsaved = await session.request('checkUnsaved');
      bindingDraft = null;
      if (redo) Store.redo(); else Store.undo();
      var nameChanged = Store.state().layers.some(layer => savedLayerNames.has(layer.id) && savedLayerNames.get(layer.id) !== layer.name);
      Store.markRemoteDirty(unsaved || nameChanged);
      Store.showSnackbar('已' + action + ' · ' + candidate.label,
        redo ? { label: '撤销', onAction: doUndo } : { label: '重做', onAction: doRedo });
    });
  }

  function doUndo() { if (Store.canUndo()) changeHistory(false); }
  function doRedo() { if (Store.canRedo()) changeHistory(true); }

  function confirmDiscardDevice() {
    var st = Store.state();
    if (!deviceReady(st) || !Store.dirtyCount(st)) return;
    var generation = deviceGeneration;
    if (st.draftConflict) {
      confirm({ title: '放弃本地草稿并读取设备', icon: 'refresh', destructive: true,
        body: st.draftConflict + '。请先导出备份。此操作只读取当前设备，不会撤销设备上已有的改动。',
        confirmLabel: '放弃草稿并读取',
        onConfirm: async function () {
          if (generation !== deviceGeneration || !st.draftConflict || !deviceReady(st)) return;
          Store.setRefreshing(true);
          try {
            if (await loadDeviceKeymap(true)) Store.showSnackbar('已读取设备，请核对当前键位及待保存改动。');
          } finally {
            if (generation === deviceGeneration && st.refreshing) Store.setRefreshing(false);
          }
        }
      });
      return;
    }
    confirm({ title: '确认丢弃本次改动', icon: 'delete', destructive: true,
      body: '放弃本次全部未保存的改动，恢复到上次保存的状态。',
      confirmLabel: '确认',
      onConfirm: function () {
        if (generation !== deviceGeneration || !Store.dirtyCount(Store.state())) return;
        void runDeviceEdit('放弃改动失败', async function (session) {
          var names = new Map(savedLayerNames);
          async function discard() {
            var reply = await session.request('discard');
            if (reply.keymap.discardChanges !== true) throw new Error('固件未确认放弃改动');
            session.changed = true;
          }
          await discard();
          var remote = await session.request('getKeymap');
          var restoredName = false;
          for (var layer of remote.layers) {
            var name = names.get(layer.id);
            if (!name || layer.name === name) continue;
            var reply = await session.request('setLayerProps', layer.id, name);
            if (reply.keymap.setLayerProps !== 0) throw new Error('固件拒绝恢复图层名称');
            restoredName = true;
          }
          if (restoredName) await discard();
          if (await loadDeviceKeymap(false, false) && session.current()) {
            var remaining = Store.state().layers.some(layer => names.has(layer.id) && names.get(layer.id) !== layer.name);
            if (Store.dirtyCount(Store.state())) Store.showSnackbar('固件仍报告有未保存改动');
            else Store.showSnackbar(remaining ? '已放弃未保存的键位改动，固件未能恢复部分图层名称' : '已放弃未保存的改动');
          }
        });
      }
    });
  }

  function rememberLayerNames(layers) {
    savedLayerNames = new Map(layers.map(layer => [layer.id, layer.name]));
  }

  function openCanvasMenu(anchor) {
    var about = currentView() === 'about';
    var items = [
      {
        label: '无线设置', icon: 'wifi_tethering',
        disabled: !wirelessSettings?.saved || !canResetDevice(Store.state()),
        onPick: openWirelessSettings
      },
      { label: about ? '返回按键' : '关于', icon: 'info', onPick: () => go(about ? 'keys' : 'about') }
    ];
    UI.menu({ anchor, label: '更多操作', variant: 'canvas', align: 'end', items });
  }

  function confirmResetDevice() {
    if (!canResetDevice(Store.state())) return;
    var client = studioClient;
    var generation = deviceGeneration;
    confirm({
      title: resetLabel,
      icon: 'refresh',
      compactTitle: true,
      destructive: true,
      confirmLabel: '确认',
      body: 'ErgoAstra 请保持左右半区处于 2.4G 连接模式下。\n此操作无法撤销！！！',
      onConfirm: function () {
        if (studioClient !== client || deviceGeneration !== generation || !canResetDevice(Store.state())) {
          Store.showSnackbar('设备状态已改变，无法重置');
          return;
        }
        void resetDevice(client, generation);
      }
    });
  }

  function isSyncReceiver() {
    var st = Store.state();
    // Used for progress and the legacy fallback only. Trust actual status fields first.
    return !!wirelessSettings?.saved || (!!st.firmwareVersion && st.device !== 'EAair') ||
      /^ErgoAstra (nRF52840|RP2040|RP2350|ESP32-S3)$/.test(st.device);
  }

  function syncRetryMessage(halves) {
    return `${halves}。请将左右半区切到 2.4G，松开按键后再次点击「保存」。`;
  }

  async function confirmHalfSync(client, current, keys, wirelessValues, savedMessage = '接收器已保存；') {
    var start = performance.now();
    var offlineSince = null;
    var syncReceiver = isSyncReceiver();
    var checkWireless = !!wirelessValues;
    while (current()) {
      var wireless = checkWireless ? await client.getEa3WirelessSettings() : null;
      if (!current()) return null;
      var status = await client.getEa3SyncStatus();
      if (!current()) return null;
      if (!status?.reportsPresence) {
        if (!status && !syncReceiver && !checkWireless) return {};
        return { keys: !!keys, wireless: checkWireless,
          notice: savedMessage + '当前固件无法确认左右半区的 2.4G 同步，请更新接收器固件。' };
      }

      var localKeys = keys && !status.keymapSyncSupported;
      var checkKeys = keys && !localKeys;
      var sameWireless = checkWireless && wireless?.values?.idleSeconds === wirelessValues.idleSeconds &&
        wireless?.values?.reportHz === wirelessValues.reportHz;
      var leftApplied = (checkKeys && status.leftApplied) ||
        (checkWireless && sameWireless && wireless.leftApplied);
      var rightApplied = (checkKeys && status.rightApplied) ||
        (checkWireless && sameWireless && wireless.rightApplied);
      var left = (!checkKeys || status.leftApplied) &&
        (!checkWireless || (sameWireless && wireless.leftApplied)) &&
        (status.leftOnline || leftApplied);
      var right = (!checkKeys || status.rightApplied) &&
        (!checkWireless || (sameWireless && wireless.rightApplied)) &&
        (status.rightOnline || rightApplied);
      var notice = localKeys ? '键位仅保存在接收器，本机固件不支持同步到半区。' : '';
      if ((!checkKeys && !checkWireless) || (left && right)) return { notice };

      var now = performance.now();
      var offline = !(status.leftOnline || leftApplied) || !(status.rightOnline || rightApplied);
      offlineSince = offline ? (offlineSince ?? now) : null;
      // A complete five-layer download takes tens of seconds even without RF retries.
      // Recent apply confirmations already prove the half is online for this operation.
      var timeoutMs = checkKeys ? 90000 : 15000;
      if (now - start >= timeoutMs || (!checkKeys && offline && now - offlineSince >= 3000)) {
        var missing = [!left && '左半区', !right && '右半区'].filter(Boolean).join('、');
        return {
          keys: checkKeys && !(status.leftApplied && status.rightApplied),
          wireless: checkWireless && !(sameWireless && wireless.leftApplied && wireless.rightApplied),
          notice: notice + savedMessage + syncRetryMessage(missing + '未确认同步')
        };
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    return null;
  }

  async function resetDevice(client, generation) {
    function current() { return studioClient === client && deviceGeneration === generation; }
    saveSucceeded = false;
    Store.setResetting(true);
    Store.dismissSnackbar();
    disconnectDuringWrite = '重置时 Studio 连接已断开，无法确认重置结果。请重新连接并读取键位。';
    try {
      var before = await client.getEa3SyncStatus();
      if (!current()) return;
      var commandReset = before?.keymapResetSupported;
      if (!commandReset && Store.state().device === 'ErgoAstra ESP32-S3') {
        Store.showSnackbar('当前接收器固件不支持左右半区本地重置，请更新接收器和左右半区固件。');
        return;
      }
      var reset = await client.resetSettings();
      if (!current()) return;
      if (reset !== true) {
        if (await loadDeviceKeymap(false, false) && current()) {
          Store.showSnackbar('固件未确认重置。请松开全部按键后重试。');
        }
        return;
      }
      pendingSync.keys = !commandReset;
      var notice;
      disconnectDuringWrite = '接收器已重置，但 Studio 连接已断开，无法确认左右半区重置。';
      if (isSyncReceiver() || commandReset) Store.showSnackbar('接收器已重置，正在等待左右半区确认。');
      try {
        if (commandReset) {
          notice = await confirmHalfReset(client, current, before.resetId);
        } else {
          var sync = await confirmHalfSync(client, current, true, null, '接收器已重置；');
          if (!current()) return;
          pendingSync.keys = !!sync?.keys;
          notice = sync?.notice;
        }
      } catch (error) {
        console.warn('Studio reset status unavailable', error);
        notice = commandReset ? '接收器已重置，无法读取左右半区重置状态。请重新连接后再试。' :
          '接收器已重置；' + syncRetryMessage('无法读取半区同步状态');
      }
      if (!current()) return;
      if (!notice) disconnectDuringWrite = '已恢复默认键位，但 Studio 连接已断开，无法重新读取键位。';
      var reloaded = await loadDeviceKeymap(false, false);
      if (current() && (notice || reloaded)) Store.showSnackbar(notice || '已恢复出厂默认键位');
    } catch (error) {
      if (current()) Store.showSnackbar('无法确认重置结果 · ' + error.message);
    } finally {
      if (current()) {
        disconnectDuringWrite = '';
        if (Store.state().resetting) Store.setResetting(false);
      }
    }
  }

  async function confirmHalfReset(client, current, previousId) {
    var start = performance.now();
    var resetId;
    while (current()) {
      var status = await client.getEa3SyncStatus();
      if (!current()) return;
      resetId ??= status?.resetId;
      if (!resetId || resetId === previousId || status?.resetId !== resetId) {
        return '接收器已重置，无法确认本次半区重置指令。请再次执行重置。';
      }
      var left = status.leftOnline && status.leftReset;
      var right = status.rightOnline && status.rightReset;
      if (left && right) return;
      if (performance.now() - start >= 15000) {
        var missing = [!left && '左半区', !right && '右半区'].filter(Boolean).join('、');
        return `接收器已重置，${missing}未确认。请确认三端固件配套，切到 2.4G 并松开按键后再次重置。`;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  async function saveKeymap(session) {
    var response = (await bindingRequest(session, 'save')).keymap.saveChanges;
    if (response.result === 'ok' && response.ok === true) return;
    if (response.err === 2) unsupportedImportClient = studioClient;
    var messages = ['保存失败', '保存失败', '固件不支持持久化', '存储空间不足'];
    throw new Error(messages[response.err] || '固件保存失败');
  }

  async function doSave() {
    var st = Store.state();
    var count = canEditDevice(st) && Store.canSave(st) ? Store.dirtyCount(st) : 0;
    if (!canResetDevice(st)) return;
    var writeKeys = count > 0 || pendingSync.keys;
    var settings = wirelessDirty() || pendingSync.wireless ? wirelessSettings : null;
    if (!writeKeys && !settings) return;
    var idleSeconds = settings ? Number(settings.idle) : null;
    if (settings && (settings.idle === '' || !Number.isInteger(idleSeconds) || idleSeconds < 0 || idleSeconds > maxWirelessIdleSeconds)) {
      openWirelessSettings()?.reportValidity();
      return;
    }

    var client = studioClient;
    var generation = deviceGeneration;
    var savedKeys = false;
    var savedWireless = null;
    var errors = [];
    var syncNotice = '';
    var syncProgress;
    function current() { return studioClient === client && generation === deviceGeneration; }
    saveSucceeded = false;
    Store.setSaving(true);
    Store.dismissSnackbar();
    disconnectDuringWrite = '保存时 Studio 连接已断开，无法确认保存与同步结果。请重新连接后检查。';
    try {
      if (writeKeys) {
        try {
          var session = editSession(client, generation);
          if (st.localImport) await saveImportedBindings(session, st, importBaseline, readDeviceMap, writeBindingToDevice, saveKeymap);
          else await saveKeymap(session);
          if (!current()) return;
          savedKeys = true;
          pendingSync.keys = true;
        } catch (error) {
          if (current() && error instanceof DraftConflict) {
            pauseDraft(error.message);
            return;
          }
          errors.push('键位：' + (error.message || '保存失败'));
        }
      }
      if (!current()) return;
      if (settings) {
        var values = { idleSeconds, reportHz: settings.rate };
        try {
          if (await client.setEa3WirelessSettings(values) !== true) throw new Error('接收器未确认保存');
          if (!current()) return;
          settings.saved = values;
          savedWireless = values;
          pendingSync.wireless = true;
        } catch (error) {
          errors.push('无线设置：' + (error.message || '保存失败'));
        }
      }
      if (!current()) return;
      if (savedKeys || savedWireless) {
        disconnectDuringWrite = errors.length ? disconnectDuringWrite :
          '接收器已保存，但 Studio 连接已断开，无法确认左右半区同步。请重新连接后检查。';
        if (isSyncReceiver() || savedWireless) syncProgress = Store.showSnackbar('接收器已保存，正在确认左右半区同步。');
        try {
          var sync = await confirmHalfSync(client, current, savedKeys, savedWireless);
          if (!current()) return;
          if (savedKeys) pendingSync.keys = !!sync?.keys;
          if (savedWireless) pendingSync.wireless = !!sync?.wireless;
          syncNotice = sync?.notice;
        } catch (error) {
          console.warn('Studio sync status unavailable', error);
          if (current()) syncNotice = '接收器已保存；' + syncRetryMessage('无法读取半区同步状态');
        }
      }
    } finally {
      if (current()) {
        disconnectDuringWrite = '';
        if (syncProgress) Store.dismissSnackbar(syncProgress);
        saveSucceeded = !!(savedKeys || savedWireless) && !errors.length && !syncNotice;
        if (savedKeys) {
          importBaseline = null;
          Store.finishSave();
          rememberLayerNames(Store.state().layers);
        } else Store.setSaving(false);
        if (syncNotice) errors.push(syncNotice);
        if (errors.length) Store.showSnackbar(errors.join('；'));
      }
    }
  }

  async function rereadDeviceKeymap() {
    if (!rereadKeymapEnabled(Store.state())) return;
    var client = studioClient;
    var generation = deviceGeneration;
    Store.setRefreshing(true);
    Store.showSnackbar('正在重新读取当前设备的键位…');
    try {
      if (await loadDeviceKeymap(true) && studioClient === client && generation === deviceGeneration) {
        Store.showSnackbar('已读取当前设备的键位，无法确认其他设备的同步状态。');
      }
    } finally {
      if (studioClient === client && generation === deviceGeneration && Store.state().refreshing) {
        Store.setRefreshing(false);
      }
    }
  }

  async function writeBindingToDevice(session, position, layerId, rpcBinding) {
    if (!Number.isInteger(position) || position < 1 || position > Store.state().positionCount) throw new Error('键位超出设备布局');
    var response = await bindingRequest(session, 'setBinding', layerId, position - 1, rpcBinding);
    var code = response.keymap.setLayerBinding;
    if (code !== 0) {
      var { behaviorId, param1, param2 } = rpcBinding;
      if (code === 2) unavailableBehaviors.add(behaviorId);
      if (code === 3) {
        if (!rejectedBindings.has(behaviorId)) rejectedBindings.set(behaviorId, new Set());
        rejectedBindings.get(behaviorId).add(parameterKey([param1, param2]));
      }
      throw new Error(['', '设备拒绝该位置', '设备不支持此行为', '行为参数不符合固件要求'][code] || '固件拒绝绑定');
    }
    session.changed = true;
  }

  async function resumeDevice(client, generation) {
    var st = Store.state();
    function current() { return client === studioClient && deviceGeneration === generation; }
    Store.setRefreshing(true);
    Store.setLocked(false);
    try {
      if (!st.firmwareVersion) {
        var firmware = await readFirmware(client);
        if (!current()) return;
        st.firmwareVersion = firmware?.firmwareVersion;
        st.firmwareReleaseDate = firmware?.firmwareReleaseDate;
      }
      if (await loadDeviceKeymap(false, !st.localImport, true) && current()) {
        Store.showSnackbar('设备已解锁');
      }
      if (current()) await loadWirelessSettings();
    } finally {
      if (current() && st.refreshing) Store.setRefreshing(false);
    }
  }

  async function readFirmware(client) {
    try { return await client.getEa3FirmwareInfo(); }
    catch (error) {
      if (error.code !== 'UNLOCK_REQUIRED') console.warn('Studio firmware information unavailable', error);
      return null;
    }
  }

  function openUnlockDialog() {
    var client = studioClient;
    var generation = deviceGeneration;
    if (!client || Store.state().unlocked || unlockDialog) return;
    unlockDialog = confirm({
      title: '此键盘已锁定',
      icon: 'lock',
      body: '请按下键盘上的 Studio 解锁键后解锁。',
      confirmLabel: '确认',
      cancelLabel: false,
      onClose: function () { unlockDialog = null; },
      onConfirm: async function () {
        try {
          var lock = await client.getLockState();
          if (studioClient !== client || deviceGeneration !== generation) return;
          if (lock !== 1) throw new Error('设备仍处于锁定状态');
          await resumeDevice(client, generation);
        } catch (error) {
          if (studioClient === client && deviceGeneration === generation) {
            Store.showSnackbar(error.message || '读取设备状态失败');
          }
        }
      }
    });
  }

  async function connectWithPort() {
    if (deviceBusy(Store.state())) return;
    if (!navigator.serial) { Store.showSnackbar('请使用支持 Web Serial 的 Chromium 浏览器'); return; }
    var selectedPort;
    try { selectedPort = navigator.serial.requestPort(); }
    catch (error) { Store.showSnackbar(error.message || '未选择设备'); return; }
    connectionPending = true;
    render();
    var client;
    var initializing = true;
    var notifiedLock;
    try {
      var port;
      try { port = await selectedPort; }
      catch (error) {
        if (error.name !== 'NotFoundError') Store.showSnackbar(error.message || '未选择设备');
        return;
      }
      var usb = port.getInfo?.();
      // Old half firmware still exposes CDC. New half firmware has no Studio port.
      if (usb?.usbVendorId === 0x1d50 &&
          (usb.usbProductId === 0x0121 || usb.usbProductId === 0x0122)) {
        Store.showSnackbar('ErgoAstra 不支持直连半区改键，请选择 2.4G 接收器的 USB 串口。');
        return;
      }
      var createStudioClient;
      try { ({ createStudioClient } = await import('./studio-client.js')); }
      catch (error) {
        console.warn('Studio client load failed', error);
        Store.showSnackbar('无法加载 Studio 连接组件，请重新打开页面后重试');
        return;
      }
      var previous = studioClient;
      unlockDialog?.close();
      wirelessSettings = null;
      saveSucceeded = false;
      pendingSync = { keys: false, wireless: false };
      disconnectDuringWrite = '';
      studioClient = null;
      showKeysOnFirstLoad = false;
      editingDevice = null;
      deviceGeneration++;
      unavailableBehaviors.clear();
      rejectedBindings.clear();
      savedLayerNames.clear();
      importBaseline = null;
      if (previous) await previous.close();
      client = await createStudioClient(port, { onDisconnect: function () {
        if (studioClient === client) disconnectDevice();
      }, onNotification: function (notification) {
        if (studioClient !== client || notification.core?.notificationType !== 'lockStateChanged') return;
        var lock = notification.core.lockStateChanged;
        if (initializing) { notifiedLock = lock; return; }
        var unlocked = lock === 1;
        if (unlocked === Store.state().unlocked) return;
        if (!wirelessDirty()) wirelessSettings = null;
        saveSucceeded = false;
        disconnectDuringWrite = '';
        deviceGeneration++;
        editingDevice = null;
        bindingDraft = null;
        if (unlocked) {
          unlockDialog?.close();
          void resumeDevice(client, deviceGeneration);
        } else {
          Store.setLocked(true);
          if (Store.state().refreshing) Store.setRefreshing(false);
          if (Store.state().resetting) Store.setResetting(false);
          if (Store.state().saving) Store.setSaving(false);
        }
      } });
      studioClient = client;
      showKeysOnFirstLoad = true;
      var info = await client.getDeviceInfo();
      notifiedLock = undefined;
      var lock = await client.getLockState();
      var firmware = (notifiedLock ?? lock) === 1 ? await readFirmware(client) : null;
      if (studioClient !== client) return;
      var unlocked = (notifiedLock ?? lock) === 1;
      var legacyReceiverNames = {
        'EA3 RF24 Dongle': 'ErgoAstra nRF52840',
        'EA3-RP2040': 'ErgoAstra RP2040',
        'EA3-RP2350': 'ErgoAstra RP2350',
        'EA3-ESP32S3': 'ErgoAstra ESP32-S3'
      };
      var name = Object.hasOwn(legacyReceiverNames, info.name) ? legacyReceiverNames[info.name] : info.name;
      Store.replaceFromDevice({ port: 'USB', name: name, serialNumber: info.serialNumber,
        firmwareVersion: firmware?.firmwareVersion,
        firmwareReleaseDate: firmware?.firmwareReleaseDate,
        unlocked: unlocked, keymapLoaded: false, layers: [], binding: {} });
      initializing = false;
      if (unlocked) await loadDeviceKeymap();
    } catch (error) {
      if (client) await client.close();
      if (!studioClient || studioClient === client) {
        disconnectDevice();
        Store.showSnackbar(error.message || '连接失败');
      }
    } finally {
      connectionPending = null;
      render();
      if (client && studioClient === client) {
        if (!Store.state().unlocked) openUnlockDialog();
        else if (!wirelessSettings) void loadWirelessSettings();
      }
    }
  }

  function hasUnsavedWork() {
    return Store.dirtyCount(Store.state()) > 0 || wirelessDirty() || pendingSync.keys || pendingSync.wireless;
  }

  function updateLeaveGuard() {
    var st = Store.state();
    guardPageExit(hasUnsavedWork() || editingDevice || st.saving || st.resetting);
  }

  function prepareConnection() {
    if (deviceBusy(Store.state())) return;
    var generation = deviceGeneration;
    var warn = hasUnsavedWork();
    confirm({
      title: warn ? '切换设备并放弃本地草稿？' : '连接 Studio',
      destructive: warn,
      icon: 'lock',
      body: UI.el('div', { class: 'dialog__content' }, [
        warn ? UI.el('p', { class: 'dialog__text', text: '切换后将清除本地草稿和同步重试状态，设备上未保存的改动可能仍然存在。' }) : null,
        UI.el('p', { class: 'dialog__text', text: 'ErgoAstra 仅支持通过 2.4G 接收器改键。\n选择接收器的 USB 串口，并保持左右半区处于 2.4G 连接模式下，以确保修改键位在“保存”时完成半区更新。' }),
        UI.el('p', { class: 'dialog__text', text: '若键盘启用了 Studio 锁，请先在键盘上解锁。\n若已连接官方 Studio 或串口工具，请先断开。' })
      ]),
      confirmLabel: '选择设备',
      onConfirm: () => { if (generation === deviceGeneration) void connectWithPort(); }
    });
  }

  function prepareDisconnect() {
    var client = studioClient;
    var generation = deviceGeneration;
    async function close() {
      if (!client || client !== studioClient || generation !== deviceGeneration || deviceBusy(Store.state())) return;
      connectionPending = true;
      render();
      try { await client.close(); }
      catch (error) { console.warn('Studio port close failed', error); }
      finally {
        connectionPending = null;
        if (client === studioClient) disconnectDevice();
        else render();
      }
    }
    if (!hasUnsavedWork()) return close();
    confirm({ title: '断开设备并放弃本地草稿？', icon: 'link_off', destructive: true,
      body: '断开后将清除本地草稿和同步重试状态，设备上未保存的改动可能仍然存在。',
      confirmLabel: '断开设备', onConfirm: close });
  }

  function wirelessDirty() {
    var settings = wirelessSettings;
    return Boolean(settings?.saved && (settings.idle === '' || Number(settings.idle) !== settings.saved.idleSeconds ||
      settings.rate !== settings.saved.reportHz));
  }

  async function loadWirelessSettings() {
    var client = studioClient;
    var previous = wirelessDirty() ? wirelessSettings : null;
    var generation = deviceGeneration;
    var settings = {};
    try {
      var { values } = await client.getEa3WirelessSettings();
      if (client !== studioClient || generation !== deviceGeneration || !values) return;
      if (previous) {
        previous.saved = values;
        render();
        return;
      }
      wirelessSettings = settings;
      settings.saved = values;
      settings.idle = String(values.idleSeconds);
      settings.rate = values.reportHz;
      // The menu reads these values on opening. Refreshing the shell here can end the connection slide early.
      UI.closeMenu();
    } catch (error) {
      if (client !== studioClient || generation !== deviceGeneration || error.code === 'RPC_NOT_FOUND') return;
      console.warn('Studio wireless settings unavailable', error);
      Store.showSnackbar('无线设置读取失败，请重新连接后再试。');
    }
  }

  function openWirelessSettings() {
    var settings = wirelessSettings;
    if (!settings?.saved || !canResetDevice(Store.state()) || wirelessDialog) return;
    var trigger = document.activeElement;

    function updateSaveButton() {
      updateLeaveGuard();
      var st = Store.state();
      var save = document.getElementById('save-changes');
      var dirty = wirelessDirty();
      if (dirty) {
        saveSucceeded = false;
        save.dataset.saved = 'false';
        save.setAttribute('aria-label', '保存');
      }
      save.disabled = !(canEditDevice(st) && Store.canSave(st)) && !(canResetDevice(st) && dirty);
      if (canResetDevice(st) && (pendingSync.keys || pendingSync.wireless)) save.disabled = false;
      save.dataset.tip = saveTip(st, Store.dirtyCount(st), dirty);
    }

    wirelessDialog = wirelessSurface(settings, updateSaveButton, function () {
      wirelessDialog = null;
      if (!trigger?.isConnected) document.getElementById(trigger?.id || 'canvas-more')?.focus({ preventScroll: true });
    });
    return wirelessDialog.panel.querySelector('#wireless-idle');
  }

  function openPortMenu(anchor) {
    if (deviceBusy(Store.state())) return;
    UI.menu({
      anchor: anchor,
      label: '选择端口',
      variant: 'connection',
      items: [{ icon: 'usb', label: '选择 USB Studio 设备', sub: 'Web Serial · Chromium', onPick: prepareConnection }]
        .concat(studioClient ? ['sep', {
          icon: 'refresh', label: '重新读取键位', disabled: !rereadKeymapEnabled(Store.state()),
          sub: Store.dirtyCount(Store.state()) ? '请先保存或放弃改动' : '只读取当前设备',
          onPick: rereadDeviceKeymap
        }, { icon: 'link_off', label: '断开设备', onPick: prepareDisconnect }] : [])
    });
  }

  /* ---------------- editing ---------------- */

  function draftContext(st) {
    return deviceGeneration + ':' + Store.currentLayer(st).id + ':' + st.selected.join(',');
  }

  function editableSets(detail, layers) {
    if (unavailableBehaviors.has(detail.id) || /^(macro|宏)$/i.test(detail.name.trim())) return [];
    return editableParameterSets(detail.sets, layers, rejectedBindings.get(detail.id));
  }

  function currentDraft(st) {
    var layer = Store.currentLayer(st);
    if (!layer || !st.selected.length) { bindingDraft = null; return null; }
    var context = draftContext(st);
    if (bindingDraft?.context === context) return bindingDraft;
    var bindings = st.selected.map(position =>
      editorBinding(Store.bindingAt(st, position, st.activeLayer)?.rpcBinding, editorAliases));
    var first = bindings[0];
    var shared = first && bindings.every(binding => binding?.behaviorId === first.behaviorId);
    var detail = shared && deviceBehaviors.get(first.behaviorId);
    if (!shared) detail = keyPressBehavior(st.layers);
    var sets = detail && editableSets(detail, st.layers);
    if (!sets?.length) { bindingDraft = null; return null; }
    var values = shared ? ['param1', 'param2'].map(key => bindings.every(binding => binding[key] === first[key]) ? first[key] : undefined) : [];
    bindingDraft = { context, detail, sets, values: completeParameters(sets, values, st.layers), chosen: false };
    return bindingDraft;
  }

  function draftSlots(draft) {
    return parameterSlots(draft, Store.state().layers);
  }

  function inlineParameter(draft, type) {
    var slots = draftSlots(draft).filter(slot => slot.options.some(option => option.valueType === type));
    return slots.find(slot => !slot.valid) || slots.at(-1);
  }

  function keyPressBehavior(layers) {
    var candidates = Array.from(deviceBehaviors.values()).filter(item => item.code === 'kp' && editableSets(item, layers).length);
    return candidates.length === 1 ? candidates[0] : null;
  }

  // ZMK bt.h command IDs, paired by purpose instead of metadata order.
  var bluetoothCommandOrder = [2, 1, 3, 5, 0, 4, 6];
  // Hide OUT_NONE and OUT_BOTH_* only in the picker; keep existing bindings readable.
  var hiddenOutputCommands = new Set([3, 128, 129, 130, 132]);

  function parameterName(slot) {
    return slot.options.find(option => option.name && option.valueType !== 'constant')?.name;
  }

  function openBehaviorParameters(draft, preferredSlot) {
    var st = Store.state();
    var slots = draftSlots(draft).filter(slot => slot.options.some(option => option.valueType !== 'nil'));
    var slot = preferredSlot || slots.find(item => !item.valid) || slots.at(-1);
    if (!slot) return;
    var hasHid = slot.options.some(option => option.valueType === 'hidUsage');
    var hasLayer = slot.options.some(option => option.valueType === 'layerId');
    var icon = 'tune';
    if (hasHid) icon = 'keyboard';
    else if (hasLayer) icon = 'layers';
    var content = UI.el('div', { class: 'dialog__content dialog__copy behavior-parameter' });
    var handle;
    function available(value) { return parameterAvailable(draft, slot.index, value, st.layers); }
    function choose(value) {
      if (!available(value) || !slot.options.some(option => matchesParameter(option, value, st.layers))) return;
      handle.close();
      setDraftParameter(draft, slot.index, value);
    }
    if (slots.length > 1) {
      content.append(UI.el('div', { class: 'parameter-choices' }, slots.map(item => UI.el('button', {
        class: 'pill', 'aria-pressed': String(item === slot),
        onclick: function () { handle.close(); openBehaviorParameters(draft, item); }
      }, [parameterName(item) || '参数 ' + (item.index + 1)]))));
    }
    var value = draft.values[slot.index];
    var choices = slot.options.flatMap(function (option) {
      if (option.valueType === 'constant') return [{ label: option.name || String(option.constant), value: option.constant }];
      if (option.valueType === 'nil') return [{ label: '无', value: 0 }];
      if (option.valueType === 'layerId') return st.layers.map(layer => ({ label: layerName(layer), value: layer.id }));
      return [];
    });
    choices = choices.filter(choice => available(choice.value));
    if (draft.detail.code === 'out' && slot.index === 0) {
      choices = choices.filter(choice => !hiddenOutputCommands.has(choice.value));
    }
    if (draft.detail.code === 'bt' && slot.index === 0 && slot.options.every(option => option.valueType === 'constant')) {
      function order(choice) {
        var index = bluetoothCommandOrder.indexOf(choice.value);
        return index === -1 ? bluetoothCommandOrder.length : index;
      }
      choices.sort((a, b) => order(a) - order(b));
    }
    if (choices.length) content.append(UI.el('div', { class: 'parameter-choices parameter-choices--grid' }, choices.map(choice => UI.el('button', {
      class: 'pill', 'aria-pressed': String(value === choice.value), onclick: function () { choose(choice.value); }
    }, [choice.label]))));
    slot.options.filter(option => option.valueType === 'range').forEach(function (option) {
      var min = option.range.min >>> 0;
      var max = option.range.max >>> 0;
      var input = UI.el('input', { class: 'parameter-input', type: 'number', min, max, step: 1, required: true,
        value: matchesParameter(option, value, st.layers) ? value : '', placeholder: min + '–' + max,
        'aria-label': option.name || '数值' });
      var apply = UI.el('button', { class: 'pill pill--primary', type: 'submit', disabled: !available(input.valueAsNumber) }, ['应用']);
      input.addEventListener('input', function () { apply.disabled = !available(input.valueAsNumber); });
      content.append(UI.el('form', { class: 'parameter-choices', onsubmit: function (event) {
        event.preventDefault();
        choose(input.valueAsNumber);
      } }, [input, apply]));
    });
    var picker = hasHid ? hidPicker(slot, value, available, choose) : null;
    if (picker) content.append(picker.content);
    var suffix = parameterName(slot);
    if (!suffix && slots.length > 1 && !choices.length) suffix = '参数 ' + (slot.index + 1);
    var title = draft.detail.name;
    if (suffix && !(hasLayer && slots.length === 1)) title += ' · ' + suffix;
    var actions = picker ? [UI.el('button', {
      class: 'pill dialog__cancel', type: 'button', onclick: function () { handle.close(); }
    }, ['取消']), picker.submit] : undefined;
    handle = UI.openSurface({ title, icon, content, actions, onClose: picker?.disconnect });
  }

  function hidPicker(slot, initial, available, choose) {
    var base = isHidValue(slot, initial) ? initial & 0xffffff : 0;
    var modifiers = base ? initial >>> 24 : 0;
    var usages = Object.entries(hidUsages).flatMap(function ([page, names]) {
      return Object.keys(names).map(id => (Number(page) << 16) | Number(id));
    }).filter(value => isHidValue(slot, value));
    var search = UI.el('input', { class: 'parameter-input', type: 'search', placeholder: '搜索键值', 'aria-label': '搜索键值', autofocus: true });
    var results = UI.el('div', { class: 'parameter-usages', role: 'group', 'aria-label': '键值' });
    var resultsWindow = UI.el('div', { class: 'scroll-edge-window parameter-usage-window' }, [results]);
    var edges = UI.scrollEdgeFade(resultsWindow, results);
    var modButtons = UI.el('div', { class: 'parameter-choices', role: 'group', 'aria-label': '隐式修饰键' }, Cat.MODS.map(function (mod) {
      var flag = Number(mod.code);
      return UI.el('button', { class: 'pill', 'aria-pressed': String(Boolean(modifiers & flag)), onclick: function (event) {
        modifiers ^= flag;
        event.currentTarget.setAttribute('aria-pressed', String(Boolean(modifiers & flag)));
        paint();
      } }, [modifierButtonLabel(mod)]);
    }));
    var submit = UI.el('button', { class: 'pill pill--primary', type: 'button',
      onclick: function () { choose(withHidModifiers(base, modifiers)); } }, ['应用']);
    function paint() {
      submit.disabled = !base || !available(withHidModifiers(base, modifiers));
      var query = search.value.trim().toLowerCase();
      results.replaceChildren(...usages.filter(function (usage) {
        if (!available(withHidModifiers(usage, modifiers))) return false;
        var label = hidLabel(usage).toLowerCase();
        var id = usage & 0xffff;
        return label.includes(query) || hidUsages[usage >>> 16][id].toLowerCase().includes(query) ||
          ('0x' + id.toString(16)).includes(query) || ('0x' + usage.toString(16)).includes(query);
      }).map(usage => UI.el('button', { class: 'pill', 'aria-pressed': String(base === usage), onclick: function (event) {
        results.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
        base = usage;
        event.currentTarget.setAttribute('aria-pressed', 'true');
        submit.disabled = false;
      } }, [hidLabel(usage)])));
      edges.refresh();
    }
    search.addEventListener('input', paint);
    paint();
    return {
      content: UI.el('div', { class: 'dialog__content' }, [search, resultsWindow, modButtons]),
      submit: submit,
      disconnect: edges.disconnect
    };
  }

  function hidLabel(value) {
    var page = (value >>> 16) & 0xff;
    var id = value & 0xffff;
    var label = (page === 7 && Cat.KEYS.find(key => key.usage === id)?.label) || hidUsages[page]?.[id] || '0x' + id.toString(16).toUpperCase();
    var modifiers = Cat.MODS.filter(mod => (value >>> 24) & Number(mod.code)).map(mod => mod.label);
    return modifiers.concat(label).join('+');
  }

  function pickBehavior(detail) {
    var st = Store.state();
    if (!canEditDevice(st) || !st.selected.length) return;
    var sets = editableSets(detail, st.layers);
    if (!sets.length) return;
    var previous = currentDraft(st);
    if (previous?.detail.id === detail.id && draftSlots(previous).some(slot => slot.options.some(option => option.valueType !== 'nil'))) {
      openBehaviorParameters(previous);
      return;
    }
    bindingDraft = { context: draftContext(st), detail, sets, values: completeParameters(sets, [], st.layers), chosen: true };
    continueBinding(bindingDraft);
  }

  function parameterAvailable(draft, index, value, layers) {
    var rejected = rejectedBindings.get(draft.detail.id);
    return !rejected || !parametersRejected(draft.sets, updatedParameters(draft, index, value, layers), layers, rejected);
  }

  function setDraftParameter(draft, index, value) {
    var st = Store.state();
    if (!canEditDevice(st) || currentDraft(st) !== draft || !parameterAvailable(draft, index, value, st.layers)) return;
    draft.values = updatedParameters(draft, index, value, st.layers);
    continueBinding(draft);
  }

  function continueBinding(draft) {
    var slots = draftSlots(draft);
    if (slots.length === 2 && slots.every(slot => slot.valid)) {
      void applyBinding(draft);
      return;
    }
    render();
    var next = slots.find(slot => !slot.valid);
    if (next && next.options.some(option => option.valueType !== 'hidUsage' && option.valueType !== 'layerId')) {
      openBehaviorParameters(draft, next);
    } else if (next?.options.some(option => option.valueType === 'hidUsage') && currentView() !== 'keys') {
      go('keys');
    }
  }

  async function applyBinding(draft) {
    var st = Store.state();
    var { id: behaviorId } = draft.detail;
    if (unavailableBehaviors.has(behaviorId) || rejectedBindings.get(behaviorId)?.has(parameterKey(draft.values))) return;
    var [param1, param2] = draft.values;
    var raw = { behaviorId, param1, param2 };
    var index = st.activeLayer;
    var layerId = Store.currentLayer(st).id;
    var positions = st.selected.filter(function (position) {
      var current = editorBinding(Store.bindingAt(st, position, index)?.rpcBinding, editorAliases);
      return current?.behaviorId !== behaviorId || current.param1 !== param1 || current.param2 !== param2;
    });
    if (!positions.length) { render(); return; }
    await runDeviceEdit('修改绑定失败', async function (session) {
      if (!st.localImport) {
        for (var position of positions) await writeBindingToDevice(session, position, layerId, raw);
      }
      Store.setBindings(positions, index, describeDeviceBinding(raw, st.layers));
    });
  }

  function pickAnsiKey(anchor) {
    var st = Store.state();
    if (!studioClient || editingDevice || st.refreshing || st.saving || st.resetting) return;
    if (!st.unlocked) {
      Store.showSnackbar('键盘已锁定，先解锁才能改键', { label: '查看解锁方式', onAction: openUnlockDialog });
      return;
    }
    if (!canEditDevice(st)) return;
    if (!st.selected.length) {
      Store.showSnackbar('先在画布上选一个键，再点下方键盘设置键值');
      return;
    }
    var draft = currentDraft(st);
    var usage = Number(anchor.dataset.code);
    var slot = draft && inlineParameter(draft, 'hidUsage');
    if (!slot && !draft?.chosen) {
      var keyPress = keyPressBehavior(st.layers);
      if (!keyPress) return;
      bindingDraft = draft = { context: draftContext(st), detail: keyPress, sets: editableSets(keyPress, st.layers), values: [], chosen: true };
      slot = inlineParameter(draft, 'hidUsage');
    }
    if (!slot) return;
    if (draft.detail.code === 'mt' && usage >= 0xe0 && usage <= 0xe7 && slot) {
      var hold = draftSlots(draft).find(item => item.index === 0 && item.options.some(option => option.valueType === 'hidUsage'));
      if (hold) slot = hold;
    } else if (draft.detail.code === 'mt' && slot?.index === 0) {
      openBehaviorParameters(draft, slot);
      return;
    }
    var previous = draft.values[slot.index];
    var value = withHidModifiers(0x70000 | usage, isHidValue(slot, previous) ? previous >>> 24 : 0);
    if (isHidValue(slot, value)) setDraftParameter(draft, slot.index, value);
  }


  /* ---------------- about ---------------- */

  function createAboutPanel() {
    var firmware = UI.el('span', { class: 'project-intro__firmware-version', 'aria-label': 'Firmware version' });
    var content = UI.el('div', { class: 'view-slide__content' }, [
      UI.el('div', { class: 'about-layout' }, [
        UI.el('div', { class: 'project-intro' }, [
          UI.el('img', { src: projectTitleUrl, alt: 'ErgoAstra' }),
          projectDetails(),
          UI.el('div', { class: 'project-intro__versions', role: 'group', 'aria-label': '版本信息' }, [
            UI.el('img', { src: projectVersionsUrl, alt: '' }),
            UI.el('span', { class: 'project-intro__studio-version', 'aria-label': 'zmk-studio+ version' }, `v${studioVersion} (${studioReleaseDate})`),
            firmware
          ])
        ])
      ])
    ]);
    var card = UI.el('section', { class: 'card editor-card about-card', 'aria-label': '关于' }, [content]);
    return { card, firmware };
  }

  /* ---------------- mount ---------------- */

  function currentView() {
    if (location.hash === '#releases' && renderedView) return renderedView;
    return location.hash === '#keys' ? 'keys' : 'about';
  }

  let releases;
  function syncReleases() {
    const open = location.hash === '#releases';
    if (!open && !root_el.inert) return;
    UI.closeMenu();
    UI.hideTip();
    viewSlide?.finish();
    root_el.inert = open;
    if (open) {
      if (!releases) {
        releases = releasePage(() => location.replace('#about'));
        document.body.append(releases);
      }
      releases.hidden = false;
      releases.querySelector('h1').focus({ preventScroll: true });
    } else {
      releases.hidden = true;
      if (currentView() === 'about') aboutPanel.card.querySelector('a[data-topic="firmware"]')?.focus({ preventScroll: true });
    }
  }

  function installViewWheel() {
    var wheelThresholdPx = 12;
    var wheelBurstGapMs = 180;
    var wheelLinePx = 16;
    var accumulated = 0;
    var last = 0;
    document.addEventListener('wheel', function (event) {
      if (event.ctrlKey || event.shiftKey || UI.anySurfaceOpen() || UI.anyMenuOpen()) return;
      var mode = event.deltaMode;
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      var slide = event.target.closest('.editor-workspace .view-slide');
      var card = event.target.closest('.editor-workspace .editor-card');
      if (!slide && !card) { accumulated = 0; return; }
      // Use native scrolling until the card reaches the edge; do not carry
      // over any switch intent from before the native scroll.
      if (!slide) {
        for (var node = event.target; node && card.contains(node); node = node.parentElement) {
          var room = event.deltaY > 0 ? node.scrollHeight - node.clientHeight - node.scrollTop : node.scrollTop;
          if (room > 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
            accumulated = 0;
            return;
          }
        }
      }
      var view = currentView();
      var switchesView = view === 'keys' ? event.deltaY > 0 : event.deltaY < 0;
      if (!switchesView) {
        accumulated = 0;
        if (slide) event.preventDefault();
        return;
      }
      event.preventDefault();
      var now = performance.now();
      if (now - last > wheelBurstGapMs || Math.sign(accumulated) !== Math.sign(event.deltaY)) accumulated = 0;
      last = now;
      accumulated += event.deltaY * (mode === 1 ? wheelLinePx : mode === 2 ? (slide || card).clientHeight : 1);
      if (Math.abs(accumulated) < wheelThresholdPx) return;
      accumulated = 0;
      go(view === 'keys' ? 'about' : 'keys');
    }, { passive: false });
  }

  function boot() {
    UI.installTooltips();
    installViewWheel();
    Store.subscribe(function (st, change) {
      if (change?.type === 'message' && root_el) {
        root_el.querySelector('.snackbars').replaceWith(snackbarHost());
        return;
      }
      if (change?.type === 'selection' && updateSelection(st, change)) return;
      render();
    });
    window.addEventListener('hashchange', function () {
      if (currentView() !== renderedView) render();
      syncReleases();
    });
    render();
    syncReleases();
  }

  window.addEventListener('DOMContentLoaded', boot);

  root.StudioApp = {
    openUnlockDialog: openUnlockDialog
  };
})(window);
