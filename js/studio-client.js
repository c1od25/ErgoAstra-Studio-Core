// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import protobuf from 'protobufjs';
import { encodeFrame, FrameDecoder } from './studio-framing.js';

export async function createStudioClient(portPromise, { onDisconnect, onNotification } = {}) {
  const port = await portPromise;
  const root = await protobuf.load('/proto/zmk/studio.proto');
  const Request = root.lookupType('zmk.studio.Request');
  const Response = root.lookupType('zmk.studio.Response');
  await port.open({ baudRate: 115200 });

  let writer, reader;
  try {
    writer = port.writable.getWriter();
    reader = port.readable.getReader();
  } catch (error) {
    writer?.releaseLock();
    await port.close().catch(() => {});
    throw error;
  }
  const pending = new Map();
  let requestId = 0;
  let requestQueue = Promise.resolve();
  let stopped = false;
  let closing;
  const decoder = new FrameDecoder(handleMessage);

  function rejectPending(error) {
    pending.forEach(({ reject }) => reject(error));
    pending.clear();
  }

  function shutdown(error, notify) {
    if (closing) return closing;
    stopped = true;
    rejectPending(error);
    port.removeEventListener('disconnect', disconnected);
    closing = (async () => {
      await Promise.allSettled([reader.cancel(), writer.abort()]);
      reader.releaseLock();
      writer.releaseLock();
      await port.close().catch(() => {});
    })();
    if (notify) onDisconnect?.();
    return closing;
  }

  function disconnected() {
    void shutdown(new Error('设备连接已断开'), true);
  }
  port.addEventListener('disconnect', disconnected);

  function handleMessage(bytes) {
    let response;
    try {
      if (!bytes.length) return;
      response = Response.decode(bytes);
      const validation = Response.verify(response);
      if (validation) throw new Error(validation);
    } catch (error) {
      console.warn('Ignoring invalid Studio response', error);
      return;
    }
    if (response.notification) {
      onNotification?.(response.notification);
      return;
    }
    const result = response.requestResponse;
    const waiter = result && pending.get(result.requestId);
    if (!waiter) return;
    pending.delete(result.requestId);
    // protobufjs exposes zero-valued defaults on the prototype. Only the
    // selected oneof member indicates whether the firmware sent an error.
    if (result.meta?.responseType === 'simpleError') {
      const names = ['GENERIC', 'UNLOCK_REQUIRED', 'RPC_NOT_FOUND', 'MSG_DECODE_FAILED', 'MSG_ENCODE_FAILED'];
      const code = names[result.meta.simpleError];
      waiter.reject(Object.assign(new Error('Studio RPC: ' + (code || '错误 ' + result.meta.simpleError)), { code }));
    } else if (result[waiter.subsystem]?.responseType === waiter.method ||
               (waiter.method === 'lock' && result.meta?.noResponse === true)) {
      waiter.resolve(result);
    } else {
      waiter.reject(new Error('Studio 返回了不匹配的 RPC 响应'));
    }
  }

  async function readLoop() {
    try {
      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        decoder.push(value);
      }
    } catch (error) {
      if (!stopped) void shutdown(error, true);
    } finally {
      if (!stopped) disconnected();
    }
  }
  void readLoop();

  function request(subsystem, method, value = true, timeoutMs = 5000) {
    const task = requestQueue.then(() => {
      if (stopped) throw new Error('设备未连接');
      const id = ++requestId >>> 0;
      const message = { requestId: id, [subsystem]: { [method]: value } };
      const err = Request.verify(message);
      if (err) throw new Error(err);
      const bytes = Request.encode(Request.create(message)).finish();
      const response = new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          void shutdown(new Error('设备响应超时'), true);
        }, timeoutMs);
        pending.set(id, {
          subsystem, method,
          resolve: value => { clearTimeout(timer); resolve(value); },
          reject: error => { clearTimeout(timer); reject(error); }
        });
      });
      // Observe the response immediately: a failed write must also clear its
      // timer, and a slow write must not leave a rejected promise unhandled.
      void writer.write(encodeFrame(bytes)).catch(error => shutdown(error, true));
      return response;
    });
    requestQueue = task.catch(() => {});
    return task;
  }

  return {
    port,
    request,
    getDeviceInfo: async () => (await request('core', 'getDeviceInfo')).core.getDeviceInfo,
    getEa3FirmwareInfo: async () => {
      try {
        return (await request('core', 'getEa3FirmwareInfo')).core.getEa3FirmwareInfo;
      } catch (error) {
        if (error.code === 'RPC_NOT_FOUND') return null;
        throw error;
      }
    },
    getLockState: async () => (await request('core', 'getLockState')).core.getLockState,
    getEa3SyncStatus: async () => {
      try {
        return (await request('core', 'getEa3SyncStatus')).core.getEa3SyncStatus;
      } catch (error) {
        if (error.code === 'RPC_NOT_FOUND') return null;
        throw error;
      }
    },
    getEa3WirelessSettings: async () => (await request('core', 'getEa3WirelessSettings')).core.getEa3WirelessSettings,
    setEa3WirelessSettings: async values => (await request('core', 'setEa3WirelessSettings', values)).core.setEa3WirelessSettings,
    // Reset may compact persistent storage before the firmware can reply.
    resetSettings: async () => (await request('core', 'resetSettings', true, 60000)).core.resetSettings,
    getKeymap: async () => (await request('keymap', 'getKeymap')).keymap.getKeymap,
    getPhysicalLayouts: async () => (await request('keymap', 'getPhysicalLayouts')).keymap.getPhysicalLayouts,
    listBehaviors: async () => (await request('behaviors', 'listAllBehaviors')).behaviors.listAllBehaviors.behaviors,
    getBehaviorDetails: async behaviorId => (await request('behaviors', 'getBehaviorDetails', { behaviorId }))
      .behaviors.getBehaviorDetails,
    setBinding: (layerId, position, binding) => request('keymap', 'setLayerBinding', {
      layerId, keyPosition: position, binding
    }),
    save: () => request('keymap', 'saveChanges'),
    discard: () => request('keymap', 'discardChanges'),
    checkUnsaved: async () => (await request('keymap', 'checkUnsavedChanges')).keymap.checkUnsavedChanges,
    addLayer: () => request('keymap', 'addLayer', {}),
    removeLayer: layerIndex => request('keymap', 'removeLayer', { layerIndex }),
    restoreLayer: (layerId, atIndex) => request('keymap', 'restoreLayer', { layerId, atIndex }),
    moveLayer: (startIndex, destIndex) => request('keymap', 'moveLayer', { startIndex, destIndex }),
    setLayerProps: (layerId, name) => request('keymap', 'setLayerProps', { layerId, name }),
    close: () => shutdown(new Error('连接已关闭'), false)
  };
}
