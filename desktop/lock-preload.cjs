const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lockApi', {
  unlock: (pin) => ipcRenderer.invoke('lock:verify-pin', pin),
  setPin: (pin) => ipcRenderer.invoke('lock:set-pin', pin),
  clearPin: () => ipcRenderer.invoke('lock:clear-pin'),
  closePinDialog: () => ipcRenderer.send('lock:close-pin-dialog'),
  hasPin: () => ipcRenderer.invoke('lock:has-pin'),
  getProfile: () => ipcRenderer.invoke('desktop:get-profile'),
});
