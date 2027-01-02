// A quick note from any program: a shortcut (Ctrl+Alt+N) opens a small box over whatever you're in, and the line typed there
// goes on Today. The notes are the app's, so the box asks the app's window for the projects and hands it the line.
// Kept running when its window is closed, if that's turned on: by the clock (the tray), and started with Windows.
const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const KEYS = ['Ctrl+Alt+N', 'Ctrl+Alt+Q', 'Ctrl+Shift+Space', 'Ctrl+Alt+J'];

/** `main()`: the app's window; `show()`: brings it up. */
module.exports = function quick({ main, show }) {
  const file = path.join(app.getPath('userData'), 'quick.json');
  let set = { key: KEYS[0], stay: false }, taken = false, box = null, tray = null, leaving = false, asked = null;
  try { const s = JSON.parse(fs.readFileSync(file, 'utf8')); set = { key: KEYS.includes(s.key) || s.key === '' ? s.key : KEYS[0], stay: !!s.stay }; } catch { /* as it comes */ }

  function wire() {
    globalShortcut.unregisterAll();
    taken = false;
    if (!set.key) return;
    try { taken = !globalShortcut.register(set.key, open); } catch { taken = true; }
  }
  const info = () => ({ key: set.key, taken, stay: set.stay, keys: KEYS });

  function make() {
    box = new BrowserWindow({ width: 600, height: 146, show: false, frame: false, resizable: false, useContentSize: true, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
      backgroundColor: '#fffdf6', title: 'Notesmith: quick note', webPreferences: { preload: path.join(__dirname, 'quick-preload.js'), contextIsolation: true, sandbox: true, spellcheck: true } });
    box.setAlwaysOnTop(true, 'pop-up-menu');
    box.on('blur', () => hide());
    box.on('closed', () => { box = null; });
    box.webContents.on('will-navigate', (e) => e.preventDefault());
    box.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    return box.loadFile(path.join(__dirname, 'quick.html'));
  }
  function hide() { if (box && box.isVisible()) box.hide(); }
  async function open() {
    if (box && box.isVisible()) return hide();                   // (the shortcut again puts it away)
    if (!box) await make();
    const w = main();
    if (!w) return;
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, [bw] = box.getSize();
    box.setPosition(Math.round(a.x + (a.width - bw) / 2), Math.round(a.y + a.height * 0.2));
    const d = await new Promise((res) => { asked = res; w.webContents.send('quick-ask'); setTimeout(() => res(null), 1500); });
    asked = null;
    if (!box) return;
    box.webContents.send('quick-open', d || { project: '', projects: [] });
    box.show(); box.focus();
  }
  const fromBox = (e) => box && e.sender === box.webContents, fromApp = (e) => main() && e.sender === main().webContents;
  ipcMain.on('quick-say', (e, d) => { if (fromApp(e) && asked) asked(d); });
  ipcMain.on('quick-hide', (e) => { if (fromBox(e)) hide(); });
  ipcMain.on('quick-size', (e, h) => { if (fromBox(e)) { const [w] = box.getSize(); box.setResizable(true); box.setSize(w, Math.max(120, Math.min(560, Math.round(+h) || 146))); box.setResizable(false); } });
  ipcMain.on('quick-add', (e, line) => { if (fromBox(e) && main()) main().webContents.send('quick-line', { text: String(line.text || '').slice(0, 4000), project: String(line.project || ''), task: !!line.task }); });
  ipcMain.on('quick-done', (e, d) => { if (fromApp(e) && box) box.webContents.send('quick-done', d); });
  ipcMain.handle('quick-info', () => info());
  ipcMain.handle('quick-set', (_e, s) => {
    if (s && (KEYS.includes(s.key) || s.key === '')) set.key = s.key;
    if (s && typeof s.stay === 'boolean') { set.stay = s.stay; stays(); }
    try { fs.writeFileSync(file, JSON.stringify(set)); } catch { /* for this time only */ }
    wire();
    return info();
  });

  /** By the clock: open Notesmith, a quick note, or close it for good. */
  function stays() {
    if (app.isPackaged && process.platform === 'win32') app.setLoginItemSettings({ openAtLogin: set.stay, args: ['--hidden'] });
    if (!set.stay) { if (tray) tray.destroy(); tray = null; return; }
    if (tray) return;
    try { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 32, height: 32, quality: 'best' })); } catch { return; }
    tray.setToolTip('Notesmith');
    tray.on('click', show);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Notesmith', click: show }, { label: 'Quick note', click: open }, { type: 'separator' }, { label: 'Close Notesmith', click: () => { leaving = true; app.quit(); } }]));
  }
  app.on('before-quit', () => { leaving = true; });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('quick-note', open);                // (the tests: a shortcut can't be pressed there)
  wire();
  stays();
  return {
    /** The app's window is being closed: put away instead (true), when Notesmith stays. */
    keep: () => set.stay && !!tray && !leaving,
    leave: () => { leaving = true; },
    started: process.argv.includes('--hidden') && set.stay,
  };
};
