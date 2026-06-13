const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopPet', {
  showMenu: () => ipcRenderer.send('show-menu'),
  dragStart: (point) => ipcRenderer.send('drag-start', point),
  dragMove: (point) => ipcRenderer.send('drag-move', point),
  dragEnd: () => ipcRenderer.send('drag-end'),
  onLockChanged: (callback) => ipcRenderer.on('lock-changed', (_event, locked) => callback(locked)),
  onCursorPoint: (callback) => ipcRenderer.on('cursor-point', (_event, payload) => callback(payload)),
  onCalibrateMapping: (callback) => ipcRenderer.on('calibrate-mapping', (_event, payload) => callback(payload)),
  onToggleDebug: (callback) => ipcRenderer.on('toggle-debug', () => callback())
});
