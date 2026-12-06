'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('swiftposNative', {
  platform: process.platform,
  version: require('./package.json').version,
  printHTML: (html, silent = true) => ipcRenderer.invoke('swiftpos:print-html', { html, silent }),
  openCustomerDisplay: () => ipcRenderer.invoke('swiftpos:open-display'),
  saveBackupToDisk: (filename, json) => ipcRenderer.invoke('swiftpos:save-backup', { filename, json }),
  getPrinters: () => ipcRenderer.invoke('swiftpos:get-printers'),
});
