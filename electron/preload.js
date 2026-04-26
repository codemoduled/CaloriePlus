const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  readData: (filename) => ipcRenderer.invoke('data:read', filename),
  writeData: (filename, data) => ipcRenderer.invoke('data:write', filename, data),
});