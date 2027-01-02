// What the app can ask of the program (and nothing else): files by where they are, PDFs, email, updates.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('notesmithDesktop', {
  /** Where a dropped file is on the computer ('' if it has no place, like a picture dragged from a web page). */
  pathOf: (file) => { try { return webUtils.getPathForFile(file) || ''; } catch { return ''; } },
  stat: (p) => ipcRenderer.invoke('stat', p),
  read: (p) => ipcRenderer.invoke('read', p),
  open: (p) => ipcRenderer.invoke('open', p),
  reveal: (p) => ipcRenderer.invoke('reveal', p),
  pick: (multiple) => ipcRenderer.invoke('pick', !!multiple),
  save: (name, data) => ipcRenderer.invoke('save', { name, data }),
  saveRecording: (name, data) => ipcRenderer.invoke('save-recording', { name, data }),
  keepFile: (name, data, where) => ipcRenderer.invoke('keep-file', { name, data, where }),
  pdf: (html, name, files, print) => ipcRenderer.invoke('pdf', { html, name, files, print }),
  email: (o) => ipcRenderer.invoke('email', o),
  draft: (o) => ipcRenderer.invoke('draft', o),
  calendar: (name, ics) => ipcRenderer.invoke('calendar', name, ics),
  // recordings, typed out on this computer
  speech: {
    info: () => ipcRenderer.invoke('speech-info'),
    get: () => ipcRenderer.invoke('speech-get'),
    stop: () => ipcRenderer.invoke('speech-stop'),
    remove: () => ipcRenderer.invoke('speech-remove'),
    start: (id, rate) => ipcRenderer.invoke('speech-start', { id, rate }),
    send: (m) => ipcRenderer.send('speech', m),
    on: (cb) => ipcRenderer.on('speech', (_e, m) => cb(m)),
  },
  // a quick note from any program: what its box shows, and the line written there
  quick: {
    info: () => ipcRenderer.invoke('quick-info'),
    set: (s) => ipcRenderer.invoke('quick-set', s),
    onAsk: (cb) => ipcRenderer.on('quick-ask', () => ipcRenderer.send('quick-say', cb())),
    onLine: (cb) => ipcRenderer.on('quick-line', async (_e, l) => { let d; try { d = await cb(l); } catch { d = null; } ipcRenderer.send('quick-done', d); }),
  },
  info: () => ipcRenderer.invoke('info'),
  onUpdate: (cb) => ipcRenderer.on('update-ready', (_e, v) => cb(v)),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  // syncing: signing in to Microsoft in the computer's browser, back to the program; and requests to Google or Microsoft
  msSignIn: (o) => ipcRenderer.invoke('ms-signin', o),
  msToken: (o) => ipcRenderer.invoke('ms-token', o),
  msFetch: (o) => ipcRenderer.invoke('ms-fetch', o),
});
