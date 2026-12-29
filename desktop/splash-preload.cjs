const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('splashApi', {
  onStatus: (callback) => {
    ipcRenderer.on('splash:status', (_event, payload) => callback(payload));
  },
});
