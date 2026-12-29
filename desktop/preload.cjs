const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kamatchiDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  appVersion: '1.1.2',
  printCurrentPage: () => ipcRenderer.send('desktop:print'),
  openServerSettings: (url) => ipcRenderer.invoke('desktop:set-server-url', url),
  getConfig: () => ipcRenderer.invoke('desktop:get-config'),
  openPortal: (portalPath) => ipcRenderer.send('desktop:open-portal', portalPath),
  openNewWindow: (portalPath) => ipcRenderer.send('desktop:open-new-window', portalPath),
  retryLoad: () => ipcRenderer.send('desktop:retry'),
  notify: (title, body) => ipcRenderer.send('desktop:notify', { title, body }),
  backupNow: () => ipcRenderer.invoke('desktop:backup-now'),
  openBackupsFolder: () => ipcRenderer.send('desktop:open-backups'),
  openExportsFolder: () => ipcRenderer.send('desktop:open-exports'),
  lockNow: () => ipcRenderer.send('desktop:lock-now'),
  checkForUpdates: () => ipcRenderer.send('desktop:check-updates'),
  runConnectionCheck: () => ipcRenderer.invoke('desktop:connection-check'),
});
