'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eavesApi', {
  boot: () => ipcRenderer.invoke('eaves:boot'),
  create: (input) => ipcRenderer.invoke('eaves:new', input),
  update: (id, input) => ipcRenderer.invoke('eaves:update', { id, input }),
  move: (id, action) => ipcRenderer.invoke('eaves:move', { id, action }),
  remove: (id) => ipcRenderer.invoke('eaves:remove', id),
  importArchive: (text) => ipcRenderer.invoke('eaves:import', text),
  exportArchive: () => ipcRenderer.invoke('eaves:export'),
  theme: (value) => ipcRenderer.invoke('eaves:theme', value),
  onEvent: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('eaves:event', listener);
    return () => ipcRenderer.removeListener('eaves:event', listener);
  },
});
