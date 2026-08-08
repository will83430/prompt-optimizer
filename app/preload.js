const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  exportFile: (content, filename) => ipcRenderer.invoke('export-file', { content, filename }),
  isElectron: true
});
