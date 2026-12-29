const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kamatchiDesktop', {
  isDesktopApp: true,
  platform: process.platform,
  appVersion: '1.0.0',
  printCurrentPage: () => ipcRenderer.send('desktop:print'),
  openServerSettings: (url) => ipcRenderer.invoke('desktop:set-server-url', url),
  getConfig: () => ipcRenderer.invoke('desktop:get-config'),
  openPortal: (portalPath) => ipcRenderer.send('desktop:open-portal', portalPath),
  retryLoad: () => ipcRenderer.send('desktop:retry'),
});
