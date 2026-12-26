const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('settings', {
  update: callback => ipcRenderer.on('settings:items', (_, items, button) => callback(items, button)),
  updateAction: action => ipcRenderer.send('settings:update-action', action),
  fit: height => ipcRenderer.send('settings:fit', height),
  choose: (index, child) => ipcRenderer.send('settings:choose', index, child),
});
