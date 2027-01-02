// What the quick note's box can ask of the program (and nothing else).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('quick', {
  onOpen: (cb) => ipcRenderer.on('quick-open', (_e, d) => cb(d)),
  onDone: (cb) => ipcRenderer.on('quick-done', (_e, d) => cb(d)),
  add: (line) => ipcRenderer.send('quick-add', line),
  hide: () => ipcRenderer.send('quick-hide'),
  size: (h) => ipcRenderer.send('quick-size', h),
});
