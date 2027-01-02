// Notesmith, the program for Windows. The same app as the web version, in its own window, plus what only a
// program can do: files on the page are links to where they are on the computer (opened in Word, Excel,
// Bluebeam… and saved back in their own folder), and minutes go out by email with every file attached.
const { app, BrowserWindow, protocol, net, ipcMain, shell, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');

// The app's own files: packed next to this one (web/), or, while working on it, the repository itself.
const WEB = fs.existsSync(path.join(__dirname, 'web', 'index.html')) ? path.join(__dirname, 'web') : path.resolve(__dirname, '..');
const ORIGIN = 'app://notesmith';
const WEB_HOME = 'https://lugoismael711-boop.github.io/Notesmith/';   // the app on the web
const READ_MAX = 150 * 1024 * 1024;

// One origin for good: the notes are stored under it.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

if (process.env.NOTESMITH_DATA) app.setPath('userData', process.env.NOTESMITH_DATA);   // tests
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

// ---------- the window ----------

const boundsFile = () => path.join(app.getPath('userData'), 'window.json');
function savedBounds() {
  try { return JSON.parse(fs.readFileSync(boundsFile(), 'utf8')); } catch { return null; }
}
let quick = null;              // a quick note from any program (quick.js)
function showWindow() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
function createWindow() {
  const b = savedBounds() || {};
  win = new BrowserWindow({
    width: b.width || 1400, height: b.height || 900, x: b.x, y: b.y, minWidth: 760, minHeight: 520,
    title: 'Notesmith', backgroundColor: '#f4f5f7', icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: true },
  });
  if (b.max) win.maximize();
  win.once('ready-to-show', () => { if (!(quick && quick.started)) win.show(); });
  win.on('session-end', () => { if (quick) quick.leave(); });
  win.on('close', (e) => {
    if (quick && quick.keep()) { e.preventDefault(); win.hide(); }          // (it stays, for quick notes)
    try { fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), max: win.isMaximized() })); } catch {}
  });
  // links to web pages open in the browser; the window itself only ever shows the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  // a download (a backup, an export) asks where to save it
  win.webContents.session.on('will-download', (_e, item) => item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), item.getFilename()) }));
  // 🎧 Focus music: YouTube's player plays only on a page with a web address, so it's told the app's own (on GitHub Pages)
  win.webContents.session.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*', 'https://www.youtube.com/embed/*'] }, (d, cb) => {
    const h = d.requestHeaders, ref = h.Referer || h.referer || '';
    if (!/^https?:/i.test(ref)) { delete h.referer; h.Referer = WEB_HOME; }
    cb({ requestHeaders: h });
  });
  win.loadURL(ORIGIN + '/index.html');
}

// ---------- recordings, typed out on this computer ----------
const speech = require('./speech.js')((m) => { if (win && !win.isDestroyed()) win.webContents.send('speech', m); });

app.on('second-instance', showWindow);
app.on('window-all-closed', () => app.quit());
app.on('browser-window-created', (_e, w) => w.once('closed', () => { if (w === win) app.quit(); }));          // (the quick note's box doesn't keep it going)

const CHECK = process.argv.indexOf('--check-speech');
app.whenReady().then(() => {
  if (CHECK > 0) { const [dir, wav, out, voices] = process.argv.slice(CHECK + 1), say = (t, code) => { fs.writeFileSync(out, t); app.exit(code); }; speech.check(dir, wav, voices).then((t) => say(t, 0), (e) => say('It failed: ' + ((e && e.stack) || e), 1)); return; }
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    const rel = decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname);
    const file = path.normalize(path.join(WEB, rel));
    if (u.host !== 'notesmith' || (file !== WEB && !file.startsWith(WEB + path.sep))) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]) : null);
  quick = require('./quick.js')({ main: () => (win && !win.isDestroyed() ? win : null), show: showWindow });
  createWindow();
  checkForUpdates();
});

// ---------- files on the page: links to where they are ----------

const fileError = (e) => (e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? 'missing' : 'busy');
async function stat(p) {
  try {
    const s = await fsp.stat(p);
    return s.isFile() ? { size: s.size, mtime: Math.round(s.mtimeMs) } : s.isDirectory() ? { dir: true, size: 0, mtime: Math.round(s.mtimeMs) } : { error: 'missing' };
  } catch (e) { return { error: fileError(e) }; }
}
ipcMain.handle('stat', (_e, p) => stat(String(p)));

// ---------- signing in, and syncing through Google Drive or OneDrive ----------
// Google: the page shows a code to enter on google.com/device; everything goes through ms-fetch. Microsoft:
// The computer's own browser signs in (where Microsoft already knows you), then comes back to a page this
// program serves on 127.0.0.1 for a moment, with a code that's swapped for tokens here (PKCE: no secret).
// Tests: NOTESMITH_MS_MOCK=http://127.0.0.1:<port> stands in for Microsoft, NOTESMITH_G_MOCK for Google.
const http = require('http');
const crypto = require('crypto');
const MS_MOCK = process.env.NOTESMITH_MS_MOCK || '', G_MOCK = process.env.NOTESMITH_G_MOCK || '';
const MS_HOSTS = ['login.microsoftonline.com', 'graph.microsoft.com', '1drv.com', '1drv.ms', 'onedrive.com', 'live.com', 'live.net', 'sharepoint.com', 'microsoftpersonalcontent.com', 'microsoft.com'];
const G_HOSTS = ['www.googleapis.com', 'oauth2.googleapis.com'];
function msURL(u) {
  if (MS_MOCK) u = u.replace('https://login.microsoftonline.com', MS_MOCK + '/login').replace('https://graph.microsoft.com', MS_MOCK + '/graph');
  if (G_MOCK) u = u.replace('https://oauth2.googleapis.com', G_MOCK + '/auth').replace('https://www.googleapis.com', G_MOCK + '/api');
  const x = new URL(u);
  const ok = (x.protocol === 'https:' && (G_HOSTS.includes(x.hostname) || MS_HOSTS.some((h) => x.hostname === h || x.hostname.endsWith('.' + h)))) || [MS_MOCK, G_MOCK].some((m) => m && u.startsWith(m + '/'));
  if (!ok) throw new Error('Not an address Notesmith syncs with');
  return u;
}
async function msPost(auth, params) {
  const r = await net.fetch(msURL(auth + '/token'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { const e = new Error(j.error_description || j.error || 'Sign-in failed'); if (j.error === 'invalid_grant' || j.error === 'interaction_required') e.message = 'invalid_grant: ' + e.message; throw e; }
  return j;
}
const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let signingIn = null;
ipcMain.handle('ms-signin', async (_e, { clientId, scope, auth }) => {
  if (signingIn) signingIn.close();
  const verifier = b64u(crypto.randomBytes(48)), state = b64u(crypto.randomBytes(16));
  const challenge = b64u(crypto.createHash('sha256').update(verifier).digest());
  const got = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://localhost');
      if (!u.searchParams.has('code') && !u.searchParams.has('error')) { res.writeHead(404); res.end(); return; }
      const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta charset="utf-8"><title>Notesmith</title><body style="font:18px system-ui;padding:40px;text-align:center">${ok ? '✓ Signed in. You can close this tab and go back to Notesmith.' : 'Sign-in didn’t finish. Close this tab and try again in Notesmith.'}</body>`);
      server.close();
      signingIn = null;
      if (ok) resolve({ code: u.searchParams.get('code'), redirect: server.redirect });
      else reject(new Error(u.searchParams.get('error_description') || u.searchParams.get('error') || 'Sign-in didn’t finish'));
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', async () => {
      const redirect = `http://localhost:${server.address().port}`;
      server.redirect = redirect;
      const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, scope, state, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
      const url = msURL(`${auth}/authorize?${q}`);
      try { if (MS_MOCK) await net.fetch(url); else await shell.openExternal(url); } catch (e) { server.close(); reject(e); }
    });
    signingIn = { close: () => { server.close(); reject(new Error('cancelled')); } };
    setTimeout(() => { server.close(); reject(new Error('Sign-in took too long: try again')); }, 5 * 60 * 1000);
  });
  return msPost(auth, { client_id: clientId, scope, grant_type: 'authorization_code', code: got.code, redirect_uri: got.redirect, code_verifier: verifier });
});
ipcMain.handle('ms-token', (_e, { clientId, scope, refresh, auth }) => msPost(auth, { client_id: clientId, scope, grant_type: 'refresh_token', refresh_token: refresh }));
ipcMain.handle('ms-fetch', async (_e, { url, method = 'GET', headers = {}, body, bin = false }) => {
  const r = await net.fetch(msURL(url), { method, headers, body: body && typeof body !== 'string' ? Buffer.from(body) : body });
  const after = +(r.headers.get('retry-after') || 0);
  const location = r.headers.get('location') || '';
  return bin && r.ok ? { status: r.status, after, data: new Uint8Array(await r.arrayBuffer()) } : { status: r.status, after, location, text: await r.text() };
});
ipcMain.handle('read', async (_e, p) => {
  const s = await stat(String(p));
  if (s.error) throw new Error(s.error);
  if (s.dir) throw new Error('missing');
  if (s.size > READ_MAX) throw new Error('too big');
  return fsp.readFile(String(p));
});
// open it in its own program (Word, Excel, Bluebeam…): '' or what went wrong
ipcMain.handle('open', async (_e, p) => {
  const s = await stat(String(p));
  if (s.error) return s.error === 'missing' ? 'missing' : 'It can’t be opened right now.';
  return shell.openPath(String(p));
});
ipcMain.handle('reveal', (_e, p) => { shell.showItemInFolder(String(p)); });
ipcMain.handle('pick', async (_e, multiple) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(multiple ? ['multiSelections'] : [])] });
  return r.canceled ? [] : r.filePaths;
});
// save something the app made (a backup, an export): where you pick
ipcMain.handle('save', async (_e, { name, data }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safeName(name)) });
  if (r.canceled || !r.filePath) return '';
  await fsp.writeFile(r.filePath, Buffer.from(data));
  return r.filePath;
});

// kept in Documents › Notesmith: a recording made in Notesmith (Recordings), an email's files (Emails › the project), a file dragged
// out of another program (Attachments). A name already there: “… (2)”.
ipcMain.handle('save-recording', (_e, { name, data }) => keepIn(['Recordings'], name || 'Recording.m4a', data));
ipcMain.handle('keep-file', (_e, { name, data, where }) => keepIn([['Emails', 'Attachments'].includes((where || [])[0]) ? where[0] : 'Attachments', ...(where || []).slice(1, 2).filter(Boolean).map((x) => safeName(x).replace(/^\.+|[. ]+$/g, '') || 'Project')], name, data));
async function keepIn(folders, name, data) {
  const dir = path.join(app.getPath('documents'), 'Notesmith', ...folders);
  await fsp.mkdir(dir, { recursive: true });
  const clean = safeName(String(name || 'File').split(/[\\/]/).pop()).replace(/^\.+/, '') || 'File', ext = path.extname(clean), base = clean.slice(0, clean.length - ext.length);
  for (let i = 1; i < 200; i++) {
    const p = path.join(dir, i === 1 ? clean : `${base} (${i})${ext}`);
    try { await fsp.writeFile(p, Buffer.from(data), { flag: 'wx' }); return p; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('The folder is full of that name');
}

// ---------- PDF and email ----------

const safeName = (s) => String(s || 'Notesmith').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Notesmith';
const outFolder = () => path.join(app.getPath('documents'), 'Notesmith', 'Minutes');

/** A web page made into a PDF (Letter, with the page's own print styles). */
const escHTML = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Minutes and agendas: landscape, with the meeting and the page number at the foot of each page. */
function printOptions(print) {
  if (!print) return { pageSize: 'Letter', printBackground: true, margins: { top: 0.6, bottom: 0.6, left: 0.5, right: 0.6 } };
  const f = print.foot || {};
  return {
    pageSize: 'Letter', landscape: !!print.landscape, printBackground: true, margins: { top: 0.5, bottom: 0.6, left: 0.55, right: 0.55 },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;margin:0 0.55in;padding-top:5px;border-top:1px solid #d9dce3;display:flex;justify-content:space-between;font:8.5px Calibri,'Segoe UI',Arial,sans-serif;color:#5d6472">` +
      `<span>${escHTML(f.left)}</span><span style="color:#AD2230;font-weight:600">${escHTML(f.company)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  };
}
async function makePDF(html, print = null) {
  const tmp = path.join(os.tmpdir(), `notesmith-print-${process.pid}-${Date.now()}.html`);
  await fsp.writeFile(tmp, html, 'utf8');
  const w = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await w.loadFile(tmp);
    return await w.webContents.printToPDF(printOptions(print));
  } finally {
    w.destroy();
    fsp.unlink(tmp).catch(() => {});
  }
}
/** Write a file in the minutes folder; if one of that name is open (or there), the next free name: “… (2).pdf”. */
async function writeOut(name, data) {
  const dir = outFolder();
  await fsp.mkdir(dir, { recursive: true });
  const ext = path.extname(name), base = name.slice(0, name.length - ext.length);
  for (let i = 1; i < 50; i++) {
    const p = path.join(dir, i === 1 ? name : `${base} (${i})${ext}`);
    try { await fsp.writeFile(p, data); return p; } catch (e) { if (e.code !== 'EBUSY' && e.code !== 'EPERM' && e.code !== 'EACCES') throw e; }
  }
  throw new Error('The minutes folder can’t be written to.');
}

const EMBED_MAX = 100 * 1024 * 1024;     // files kept in one PDF, all together
/**
 * Keep a copy of each linked file inside the PDF, so whoever gets it can open or save the file: the 📎 beside
 * each one opens its copy (Acrobat, Bluebeam), and they're all in the PDF's attachments list too.
 * The page marks each 📎 with a link to https://notesmith.attach/<n>; that link becomes the attachment.
 */
async function embedFiles(pdfBytes, files) {
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFString, PDFHexString } = require('pdf-lib');
  const doc = await PDFDocument.load(pdfBytes);
  const ctx = doc.context, specs = new Map();
  let total = 0;
  const specFor = async (i) => {
    if (specs.has(i)) return specs.get(i);
    let spec = null;
    const p = files[i], st = p ? await stat(p) : { error: 'missing' };
    if (!st.error && total + st.size <= EMBED_MAX) {
      total += st.size;
      const data = await fsp.readFile(p), name = path.basename(p);
      const ef = ctx.register(ctx.flateStream(data, { Type: 'EmbeddedFile', Params: { Size: data.length, ModDate: PDFString.fromDate(new Date(st.mtime)) } }));
      spec = { name, ref: ctx.register(ctx.obj({ Type: 'Filespec', F: PDFString.of(name.replace(/[^\x20-\x7e]/g, '_')), UF: PDFHexString.fromText(name), EF: { F: ef, UF: ef }, Desc: PDFHexString.fromText(p) })) };
    }
    specs.set(i, spec);
    return spec;
  };
  const marks = [];
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    for (let k = annots.size() - 1; k >= 0; k--) {
      const a = annots.lookupMaybe(k, PDFDict), act = a && a.lookupMaybe(PDFName.of('A'), PDFDict), uri = act && act.lookupMaybe(PDFName.of('URI'), PDFString, PDFHexString);
      const m = uri && /^https:\/\/notesmith\.attach\/(\d+)/.exec(uri.decodeText ? uri.decodeText() : String(uri));
      if (m) marks.push({ annots, k, a, spec: await specFor(+m[1]) });
    }
  }
  // the attachments list (its names must be different: a second “a.pdf” is “a.pdf (2)”)
  const all = [...specs.values()].filter(Boolean).sort((a, b) => (a.name < b.name ? -1 : 1));
  const seen = new Map();
  for (const sp of all) { const n = (seen.get(sp.name) || 0) + 1; seen.set(sp.name, n); sp.key = n > 1 ? `${sp.name} (${n})` : sp.name; }
  if (all.length) doc.catalog.set(PDFName.of('Names'), ctx.obj({ EmbeddedFiles: ctx.obj({ Names: all.flatMap((sp) => [PDFHexString.fromText(sp.key), sp.ref]) }) }));
  // each file's card on the page: an invisible link that opens the file's copy (Acrobat, Bluebeam). A link draws nothing
  // of its own, so a viewer that can't open files kept in a PDF (Edge, Chrome, Apple's) shows the card just as it is.
  for (const { annots, k, a, spec } of marks) {
    if (!spec) { annots.remove(k); continue; }
    annots.set(k, ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: a.lookup(PDFName.of('Rect'), PDFArray), Border: [0, 0, 0], F: 4,
      Contents: PDFHexString.fromText(`${spec.name}: a copy kept in this PDF`),
      A: { S: 'JavaScript', JS: PDFHexString.fromText(`this.exportDataObject({ cName: ${JSON.stringify(spec.key)}, nLaunch: 2 });`) } })));
  }
  return { bytes: await doc.save(), kept: all.length, skipped: files.length - all.length };
}

ipcMain.handle('pdf', async (_e, { html, name, files, print }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safeName(name) + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return '';
  let pdf = await makePDF(html, print);
  if (files && files.length) pdf = (await embedFiles(pdf, files.map(String))).bytes;
  await fsp.writeFile(r.filePath, pdf);
  return r.filePath;
});

// Outlook (the classic one, on Windows): a new email, with the attachments, shown for you to address and send.
const OUTLOOK_PS1 = `param([string]$Spec)
$ErrorActionPreference = 'Stop'
$s = Get-Content -Raw -Encoding UTF8 -LiteralPath $Spec | ConvertFrom-Json
$o = New-Object -ComObject Outlook.Application
$m = $o.CreateItem(0)
$m.Subject = $s.subject
if ($s.to) { $m.To = [string]$s.to }
foreach ($a in $s.attachments) { [void]$m.Attachments.Add([string]$a) }
$m.Display()
$m.HTMLBody = $s.html + $m.HTMLBody
if ($s.draft) { try { $m.Save() } catch {} }
`;
function outlookEmail(spec) {
  if (process.platform !== 'win32' || process.env.NOTESMITH_NO_OUTLOOK) return Promise.resolve(false);
  return new Promise((res) => {
    const id = `${process.pid}-${Date.now()}`;
    const ps1 = path.join(os.tmpdir(), `notesmith-outlook-${id}.ps1`), json = path.join(os.tmpdir(), `notesmith-email-${id}.json`);
    fs.writeFileSync(ps1, '﻿' + OUTLOOK_PS1, 'utf8');
    fs.writeFileSync(json, JSON.stringify(spec), 'utf8');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1, json], { windowsHide: true, timeout: 90000 }, (err) => {
      fs.unlink(ps1, () => {}); fs.unlink(json, () => {});
      res(!err);
    });
  });
}
/** Any other email program: a draft email file (with X-Unsent, Outlook opens it as a new email to send). */
async function emlEmail(spec) {
  const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/.{76}/g, '$&\r\n');
  const word = (s) => `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`;
  const B = 'notesmith-' + Date.now().toString(36);
  const to = String(spec.to || '').replace(/[\r\n]+/g, ' ').replace(/;/g, ',').trim();
  const parts = ['X-Unsent: 1', ...(to ? [`To: ${to}`] : []), `Subject: ${word(spec.subject)}`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${B}"`, '',
    `--${B}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', b64(spec.html)];
  for (const a of spec.attachments) {
    const n = word(path.basename(a));
    parts.push(`--${B}`, `Content-Type: application/octet-stream; name="${n}"`, `Content-Disposition: attachment; filename="${n}"`,
      'Content-Transfer-Encoding: base64', '', b64(await fsp.readFile(a)));
  }
  parts.push(`--${B}--`, '');
  return writeOut(safeName(spec.subject) + '.eml', parts.join('\r\n'));
}

// The minutes (or agenda) as a PDF, and the files on its page as they are now, attached to a new email.
ipcMain.handle('email', async (_e, { to, subject, html, body, name, files, print }) => {
  const pdf = await writeOut(safeName(name) + '.pdf', await makePDF(html, print));
  const attachments = [pdf], missing = [];
  for (const f of [...new Set((files || []).map(String))]) ((await stat(f)).error ? missing : attachments).push(f);
  let size = 0;
  for (const a of attachments) size += (await stat(a)).size || 0;
  const spec = { to: String(to || ''), subject, html: body, attachments };
  if (await outlookEmail(spec)) return { how: 'outlook', pdf, missing, size };
  try {
    const eml = await emlEmail(spec);
    if (!process.env.NOTESMITH_NO_OPEN && !(await shell.openPath(eml))) return { how: 'eml', pdf, eml, missing, size };
  } catch {}
  shell.showItemInFolder(pdf);
  return { how: 'folder', pdf, missing, size };
});

// An email without files (a follow-up): a draft in Outlook, kept in its Drafts folder and open to look over and send.
// Where the classic Outlook isn't there: a new email in the program Windows uses for email, or a draft email file.
ipcMain.handle('draft', async (_e, { to, subject, html, text }) => {
  const spec = { to: String(to || ''), subject: String(subject || ''), html: String(html || ''), attachments: [], draft: true };
  if (await outlookEmail(spec)) return { how: 'outlook' };
  const e = encodeURIComponent, url = `mailto:${spec.to.split(/[;,\s]+/).filter(Boolean).map((x) => e(x).replace(/%40/g, '@')).join(',')}?subject=${e(spec.subject)}&body=${e(String(text || '').replace(/\r?\n/g, '\r\n'))}`;
  if (url.length < 2000) try { await shell.openExternal(url); return { how: 'mail' }; } catch {}      // (Windows cuts longer links off)
  const eml = await emlEmail(spec);
  if (!process.env.NOTESMITH_NO_OPEN && !(await shell.openPath(eml))) return { how: 'eml', eml };
  shell.showItemInFolder(eml);
  return { how: 'folder', eml };
});

// A meeting or a due date for your calendar: the file is opened in the program Windows uses for calendars (Outlook), to save there.
ipcMain.handle('calendar', async (_e, name, ics) => {
  const file = await writeOut(safeName(String(name)) + '.ics', String(ics));
  if (!process.env.NOTESMITH_NO_OPEN && !(await shell.openPath(file))) return 'open';
  shell.showItemInFolder(file);
  return 'folder';
});

// ---------- updates ----------
// A new version downloads by itself; the app says so (“A new version of Notesmith is ready · Update”).

let updater = null;
function checkForUpdates() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch { return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-downloaded', (info) => { if (win) win.webContents.send('update-ready', info && info.version); });
  updater.on('error', () => {});
  const look = () => updater.checkForUpdates().catch(() => {});
  look();
  setInterval(look, 4 * 60 * 60 * 1000);
}
ipcMain.handle('install-update', () => { if (quick) quick.leave(); if (updater) setImmediate(() => updater.quitAndInstall(false, true)); });
ipcMain.handle('info', () => ({ version: app.getVersion(), platform: process.platform, minutesFolder: outFolder() }));
