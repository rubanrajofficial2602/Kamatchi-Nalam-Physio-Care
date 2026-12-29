const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('printPreviewApi', {
  getInitData: () => ipcRenderer.invoke('print-preview:init'),
  renderPdf: (options) => ipcRenderer.invoke('print-preview:render', options),
  printNow: (options) => ipcRenderer.invoke('print-preview:print', options),
  savePdf: (options) => ipcRenderer.invoke('print-preview:save-pdf', options),
  refreshPrinters: () => ipcRenderer.invoke('print-preview:refresh-printers'),
  close: () => ipcRenderer.send('print-preview:close'),
});
