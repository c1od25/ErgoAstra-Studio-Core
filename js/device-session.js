// ErgoAstra Studio+ adaptation: extracted for standalone use; see NOTICE.
// Read current state at each action, including after a confirmation dialog or await.
export function deviceAccess(runtime, canEdit) {
  function deviceBusy(st) {
    const { editingDevice, connectionPending, loadingDevice, generation } = runtime();
    return !!(editingDevice || connectionPending || st.saving || st.resetting || st.refreshing ||
      loadingDevice?.generation === generation);
  }

  function deviceReady(st) {
    return !!runtime().client && st.unlocked && !deviceBusy(st);
  }

  function editSession(client, generation) {
    function current() {
      const now = runtime();
      return client === now.client && generation === now.generation;
    }
    return {
      current, changed: false,
      async request(method, ...args) {
        if (!current()) throw new Error('设备会话已改变');
        const response = await client[method](...args);
        if (!current()) throw new Error('设备会话已改变');
        return response;
      }
    };
  }

  return {
    deviceBusy, deviceReady, editSession,
    canEditDevice: st => deviceReady(st) && canEdit(st),
    canResetDevice: st => deviceReady(st) && !st.draftConflict
  };
}

function beforeUnload(event) {
  event.preventDefault();
  event.returnValue = true;
}

export function guardPageExit(active) {
  if (active) window.addEventListener('beforeunload', beforeUnload);
  else window.removeEventListener('beforeunload', beforeUnload);
}
