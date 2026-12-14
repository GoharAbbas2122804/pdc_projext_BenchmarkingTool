const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pdcApi', {
  getSystemInfo: () => ipcRenderer.invoke('pdc:get-system-info'),
  getTelemetry: () => ipcRenderer.invoke('pdc:get-telemetry'),
  runOnce: (args) => ipcRenderer.invoke('pdc:run-once', args),
  startStream: (args) => ipcRenderer.invoke('pdc:start-stream', args),
  cancelStream: () => ipcRenderer.invoke('pdc:cancel-stream'),
  saveFile: (opts) => ipcRenderer.invoke('pdc:save-file', opts),
  onEvent: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('pdc:event', listener);
    return () => ipcRenderer.removeListener('pdc:event', listener);
  },
});
