const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('paletteApi', {
  getState: () => ipcRenderer.invoke('palette:get-state'),
  runAction: (actionId) => ipcRenderer.invoke('palette:run-action', actionId),
  close: () => ipcRenderer.send('palette:close'),
});
