const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aboutApi', {
  getInfo: () => ipcRenderer.invoke('about:get-info'),
  pingServer: () => ipcRenderer.invoke('desktop:connection-check'),
  checkUpdates: () => ipcRenderer.send('desktop:check-updates'),
  openExports: () => ipcRenderer.send('desktop:open-exports'),
  openBackups: () => ipcRenderer.send('desktop:open-backups'),
  openReleases: () => ipcRenderer.send('about:open-releases'),
  copyDiagnostics: (text) => ipcRenderer.invoke('about:copy-text', text),
  close: () => ipcRenderer.send('about:close'),
});
