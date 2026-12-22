'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eaves', {
  load: () => ipcRenderer.invoke('eaves:load'),
  save: (records) => ipcRenderer.invoke('eaves:save', records),
  onAction: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('eaves:action', listener);
    return () => ipcRenderer.removeListener('eaves:action', listener);
  },
});
