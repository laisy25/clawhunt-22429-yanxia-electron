'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eaves', {
  load: () => ipcRenderer.invoke('eaves:load'),
  createRecord: (input) => ipcRenderer.invoke('eaves:create', input),
  updateRecord: (id, input) => ipcRenderer.invoke('eaves:update', { id, input }),
  transition: (id, action) => ipcRenderer.invoke('eaves:transition', { id, action }),
  deleteRecord: (id) => ipcRenderer.invoke('eaves:delete', id),
  importBundle: (text) => ipcRenderer.invoke('eaves:import', text),
  exportBundle: () => ipcRenderer.invoke('eaves:export'),
  setTheme: (theme) => ipcRenderer.invoke('eaves:set-theme', theme),
  onAction: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('eaves:action', listener);
    return () => ipcRenderer.removeListener('eaves:action', listener);
  },
});
