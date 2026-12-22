// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
/* EA3 Studio state and edit history. */
const Store = (function () {
  'use strict';

  var MAX_HISTORY = 50;

  var listeners = [];
  var undoStack = [];
  var redoStack = [];
  var snackbar = null;      /* { id, text, action, onAction } */
  var seq = 0;

  function seed() {
    return {
      /* transport: 'none' | 'usb' | 'dongle' | 'ble' */
      transport: 'none',
      port: '',
      device: '未连接',
      firmwareVersion: null,
      firmwareReleaseDate: null,

      unlocked: false,

      layers: [],
      availableLayers: 0,
      maxLayerNameLength: 0,
      activeLayer: 0,
      selected: [],
      binding: {},                    /* "pos:layer" -> binding object */
      localImport: false,
      draftConflict: '',
      dirty: {},                      /* "pos:layer" -> true */
      dirtyLayers: {},                /* layerIndex -> true (name / order / add) */
      saving: false,
      resetting: false,
      refreshing: false,
      keymapLoaded: false,
      layoutCompatible: true,
      positionCount: 0,
      physicalLayout: null,
      serialNumber: ''
    };
  }

  var state = seed();

  /* ---------------- helpers ---------------- */

  function key(pos, layer) { return pos + ':' + layer; }

  function currentLayer(state) {
    return state.layers[state.activeLayer] || state.layers[0];
  }

  function bindingAt(st, pos, layer) {
    return st.binding[key(pos, layer)] || null;
  }

  function dirtyCount(st) {
    return Object.keys(st.dirty).length + Object.keys(st.dirtyLayers).length;
  }

  function canEdit(st) {
    return st.transport !== 'none' && st.unlocked && st.keymapLoaded && st.layoutCompatible &&
      !st.draftConflict && !st.saving && !st.resetting && !st.refreshing;
  }

  function canSave(st) {
    return canEdit(st) && dirtyCount(st) > 0;
  }

  /* ---------------- store ---------------- */

  function snapshot() {
    return JSON.stringify({
      activeLayer: state.activeLayer,
      binding: state.binding,
      localImport: state.localImport,
      dirty: state.dirty,
      dirtyLayers: state.dirtyLayers,
      selected: state.selected
    });
  }

  function restore(json) {
    var s = JSON.parse(json);
    state.activeLayer = s.activeLayer;
    state.binding = s.binding;
    state.localImport = s.localImport;
    state.dirty = s.dirty;
    state.dirtyLayers = s.dirtyLayers;
    state.selected = s.selected;
  }

  function emit(change) {
    for (var i = 0; i < listeners.length; i++) listeners[i](state, change);
  }

  function commit(label, fn) {
    var before = snapshot();
    fn(state);
    var after = snapshot();
    if (before === after) return false;
    undoStack.push({ label: label, before: before, after: after });
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    emit();
    return true;
  }

  /* Drop history and treat the current state as "loaded from the keyboard". */
  function markClean() {
    state.localImport = false;
    undoStack.length = 0;
    redoStack.length = 0;
    state.dirty = {};
    state.dirtyLayers = {};
  }

  function replaceFromDevice(device) {
    var activeId = currentLayer(state)?.id;
    state.transport = device.transport || 'usb';
    state.port = device.port || '';
    state.device = device.name || 'ZMK Studio';
    state.serialNumber = device.serialNumber || '';
    state.firmwareVersion = device.firmwareVersion || null;
    state.firmwareReleaseDate = device.firmwareReleaseDate || null;
    state.unlocked = !!device.unlocked;
    state.keymapLoaded = !!device.keymapLoaded;
    state.layoutCompatible = device.layoutCompatible !== false;
    state.positionCount = Number(device.positionCount || 0);
    state.physicalLayout = device.physicalLayout || null;
    state.selected = [];
    state.layers = device.layers || [];
    state.availableLayers = device.availableLayers || 0;
    state.maxLayerNameLength = device.maxLayerNameLength || 0;
    var activeIndex = activeId == null ? -1 : state.layers.findIndex(layer => layer.id === activeId);
    state.activeLayer = activeIndex < 0 ? Math.max(0, Math.min(state.activeLayer, state.layers.length - 1)) : activeIndex;
    state.binding = device.binding || {};
    state.localImport = false;
    state.draftConflict = '';
    state.dirty = {};
    state.dirtyLayers = device.unsaved ? { '-1': true } : {};
    state.saving = false;
    state.resetting = false;
    state.refreshing = false;
    undoStack.length = 0;
    redoStack.length = 0;
    emit();
  }

  function markRemoteDirty(unsaved) {
    if (unsaved && !dirtyCount(state)) state.dirtyLayers[-1] = true;
    else if (!unsaved) {
      state.dirty = {};
      state.dirtyLayers = {};
    }
    emit();
  }

  function undo() {
    var step = undoStack.pop();
    if (!step) return false;
    redoStack.push(step);
    restore(step.before);
    emit();
    return step;
  }

  function redo() {
    var step = redoStack.pop();
    if (!step) return false;
    undoStack.push(step);
    restore(step.after);
    emit();
    return step;
  }

  function lastLabel() {
    return undoStack.length ? undoStack[undoStack.length - 1].label : '';
  }

  function nextLabel() {
    return redoStack.length ? redoStack[redoStack.length - 1].label : '';
  }

  /* ---------------- mutations ---------------- */

  function select(positions, additive) {
    var previous = state.selected;
    var next = additive ? previous.slice() : [];
    (Array.isArray(positions) ? positions : [positions]).forEach(function (p) {
      var i = next.indexOf(p);
      if (i >= 0) next.splice(i, 1);
      else next.push(p);
    });
    next.sort(function (a, b) { return a - b; });
    state.selected = next;
    emit({ type: 'selection', previous, next });
  }

  function setLayer(index) {
    if (!state.layers[index]) return;
    state.activeLayer = index;
    emit();
  }

  function setBindings(positions, layer, binding) {
    commit('修改绑定', function (st) {
      positions.forEach(function (pos) {
        var k = key(pos, layer);
        st.binding[k] = binding;
        st.dirty[k] = true;
      });
    });
  }

  function finishSave() {
    state.saving = false;
    markClean();
    emit();
  }

  function setLocked(locked) {
    state.unlocked = !locked;
    emit();
  }


  /* ---------------- snackbar ---------------- */

  function showSnackbar(text, action) {
    snackbar = {
      id: ++seq,
      text: text,
      action: action ? action.label : null,
      onAction: action ? action.onAction : null
    };
    emit({ type: 'message' });
    return snackbar.id;
  }

  function dismissSnackbar(id) {
    if (id && snackbar && snackbar.id !== id) return;
    snackbar = null;
    emit({ type: 'message' });
  }

  /* ---------------- public ---------------- */

  return {
    state: function () { return state; },
    subscribe: function (fn) { listeners.push(fn); return function () {
      var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1);
    }; },

    commit: commit,
    replaceFromDevice: replaceFromDevice,
    markRemoteDirty: markRemoteDirty,
    undo: undo,
    redo: redo,
    canUndo: function () { return canEdit(state) && undoStack.length > 0; },
    canRedo: function () { return canEdit(state) && redoStack.length > 0; },
    peekUndo: function () { return undoStack.length ? undoStack[undoStack.length - 1] : null; },
    peekRedo: function () { return redoStack.length ? redoStack[redoStack.length - 1] : null; },
    lastLabel: lastLabel,
    nextLabel: nextLabel,

    select: select,
    setLayer: setLayer,
    setBindings: setBindings,
    setDraftConflict: function (reason) { state.draftConflict = reason; emit(); },
    finishSave: finishSave,
    setSaving: function (saving) { state.saving = !!saving; emit(); },
    setResetting: function (resetting) { state.resetting = !!resetting; emit(); },
    setRefreshing: function (refreshing) { state.refreshing = !!refreshing; emit(); },
    setLocked: setLocked,

    bindingAt: bindingAt,
    dirtyCount: dirtyCount,
    canEdit: canEdit,
    canSave: canSave,
    currentLayer: currentLayer,

    snackbar: function () { return snackbar; },
    showSnackbar: showSnackbar,
    dismissSnackbar: dismissSnackbar
  };
})();

// The Chromium fixture inspects the store through the page console.
window.StudioStore = Store;
export default Store;
