// Files in a note: dropped in or picked, shown on the page, and kept up to date.
// In Edge or Chrome on a computer a file is linked, not copied: Notesmith keeps a handle to it and shows the
// latest version each time the file is saved. Elsewhere (iPad, Safari, Firefox) a copy is kept instead.
// Previews are drawn here with no library: PDFs in the browser's own viewer; pictures, video and sound;
// Excel (.xlsx), Word (.docx), CSV and text read from the file itself. Nothing in a file can run.

import { media } from './db.js';

/** The Windows program: files are kept by where they are on the computer (their path), never copied. */
const D = window.notesmithDesktop || null;
export const IN_PROGRAM = !!D;
export const CAN_LINK = IN_PROGRAM || typeof FileSystemFileHandle === 'function' && typeof DataTransferItem === 'function' &&
  'getAsFileSystemHandle' in DataTransferItem.prototype;
const CAN_PICK_LINK = !IN_PROGRAM && typeof window.showOpenFilePicker === 'function';
/** A linked file's last version is kept too (shown until access is allowed, and carried in backups), up to this size. */
export const CACHE_MAX = 25 * 1024 * 1024;
const MEM_MAX = 150 * 1024 * 1024;        // read into memory to show it (larger: shown straight from the file)
const TEXT_MAX = 400 * 1024, ROWS_MAX = 1000, COLS_MAX = 60, PARAS_MAX = 4000, IMGS_MAX = 60;

// ---------- kinds of file ----------

const KINDS = {
  pdf: ['pdf'],
  image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'heic', 'heif'],
  sheet: ['xlsx', 'xlsm'],
  doc: ['docx', 'docm'],
  csv: ['csv', 'tsv'],
  text: ['txt', 'md', 'log', 'json', 'xml', 'ini', 'yaml', 'yml'],
  video: ['mp4', 'mov', 'webm', 'm4v'],
  audio: ['mp3', 'm4a', 'wav', 'aac', 'ogg', 'oga', 'flac', 'weba'],
};
const MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/mp4',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', weba: 'audio/webm', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', docm: 'application/vnd.ms-word.document.macroEnabled.12',
  csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain', md: 'text/markdown', json: 'application/json',
};
export const extOf = (name) => { const m = /\.([a-z0-9]{1,8})$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; };
export function kindOf(name) {
  const e = extOf(name);
  for (const [k, list] of Object.entries(KINDS)) if (list.includes(e)) return k;
  return 'other';
}
/** A file's name, from where it is: C:\\Jobs\\Building B\\RFI log.xlsx → RFI log.xlsx */
export const baseName = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || 'File';
/** The folder it's in. */
export const folderOf = (p) => { const s = String(p || ''), i = Math.max(s.lastIndexOf('\\'), s.lastIndexOf('/')); return i > 0 ? s.slice(0, i) : ''; };
/** The program each kind opens in, for “Open in Word”. */
export function appFor(name) {
  const e = extOf(name);
  if (/^(docx?|docm|rtf|dotx?)$/.test(e)) return 'Word';
  if (/^(xlsx?|xlsm|xlsb|csv)$/.test(e)) return 'Excel';
  if (/^(pptx?|pptm)$/.test(e)) return 'PowerPoint';
  if (e === 'pdf') return 'your PDF program';
  if (e === 'msg' || e === 'eml') return 'Outlook';
  return 'its program';
}
const mimeOf = (name) => MIME[extOf(name)] || 'application/octet-stream';
/** A short label for the kind of file: PDF, XLS, DOC… */
export function badge(name) {
  const e = extOf(name);
  return { pdf: 'PDF', sheet: 'XLS', doc: 'DOC', csv: 'CSV', image: 'IMG', video: 'VID', audio: 'AUD', text: 'TXT' }[kindOf(name)] ||
    (e ? e.slice(0, 4).toUpperCase() : 'FILE');
}
export function fmtSize(n) {
  if (!(n >= 0)) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
  if (n < 1024 ** 3) return (n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0) + ' MB';
  return (n / 1024 ** 3).toFixed(1) + ' GB';
}

// ---------- linked files and copies ----------

const newId = () => 'f' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
/** The file read into memory: it stays readable after the file on the computer changes. */
async function inMemory(file, max = CACHE_MAX) {
  return file.size <= max ? new Blob([await file.arrayBuffer()], { type: file.type || mimeOf(file.name) }) : file;
}

/** A new file record, from a handle (linked) or from a file (a copy). Stored with the photos. */
export async function newRecord({ handle = null, file = null, path = '' }) {
  if (path) {
    const st = await D.stat(path);
    if (st.error) throw new Error(st.error === 'missing' ? 'it isn’t there any more' : 'it can’t be opened right now');
    const name = baseName(path);
    const rec = { id: newId(), kind: 'file', name, type: mimeOf(name), size: st.size, modified: st.mtime, added: new Date().toISOString(), path };
    await media.put(rec);
    return rec;
  }
  if (handle) file = await handle.getFile();
  const rec = { id: newId(), kind: 'file', name: file.name || 'File', type: file.type || mimeOf(file.name), size: file.size,
    modified: file.lastModified || Date.now(), added: new Date().toISOString() };
  if (handle) {
    rec.handle = handle;
    if (file.size <= CACHE_MAX) rec.blob = await inMemory(file);
  } else rec.blob = await inMemory(file);
  await media.put(rec);
  return rec;
}

/** May Notesmith read a linked file now ('granted'), or must it ask first ('prompt'; 'denied': you said no)? */
export async function access(rec) {
  if (rec && rec.path) return 'granted';
  if (!rec || !rec.handle) return 'none';
  try { return await rec.handle.queryPermission({ mode: 'read' }); } catch { return 'granted'; }
}
/** Ask to read a linked file (only from a tap or a click). */
export async function askAccess(rec) {
  try { return (await rec.handle.requestPermission({ mode: 'read' })) === 'granted'; } catch { return false; }
}

/**
 * The latest version of a file: { file, live: true } read from the file itself, or the last version kept,
 * { file (or null), live: false, why: 'copy' | 'ask' | 'denied' | 'missing' | 'busy' }.
 */
const read = new Map();         // the program: the last version read of each file, { key, file } (read again only once it's saved)
export async function latest(rec) {
  if (!rec) return { file: null, live: false, why: 'missing' };
  if (rec.path) {
    if (!D) return { file: null, live: false, why: 'program' };      // a file linked in the program, seen in a browser
    const st = await D.stat(rec.path);
    if (st.error) return { file: null, live: false, why: st.error };
    const key = `${st.size}|${st.mtime}`, had = read.get(rec.id);
    if (had && had.key === key) return { file: had.file, live: true };
    try {
      const data = await D.read(rec.path);
      const file = new File([data], rec.name, { type: rec.type || mimeOf(rec.name), lastModified: st.mtime });
      read.set(rec.id, { key, file });
      return { file, live: true };
    } catch (e) { return { file: null, live: false, why: /missing/.test(e && e.message) ? 'missing' : 'busy' }; }
  }
  if (rec.handle) {
    const p = await access(rec);
    if (p === 'granted') {
      try { return { file: await rec.handle.getFile(), live: true }; }
      catch (e) { return { file: rec.blob || null, live: false, why: e && e.name === 'NotFoundError' ? 'missing' : 'busy' }; }
    }
    return { file: rec.blob || null, live: false, why: p === 'denied' ? 'denied' : 'ask' };
  }
  return { file: rec.blob || null, live: false, why: 'copy' };
}

/** Keep a version just read from the file: shown before access is allowed again, and carried in backups. */
export async function remember(rec, file) {
  rec.size = file.size;
  rec.modified = file.lastModified;
  if (rec.path) delete rec.blob;
  else if (rec.handle) rec.blob = file.size <= CACHE_MAX ? await inMemory(file) : null;
  await media.put(rec);
}

/** Point a file record at another file (linked or a copy); its id stays, so the note keeps it in place. */
export async function relink(rec, { handle = null, file = null, path = '' }) {
  if (path) {
    const st = await D.stat(path);
    if (st.error) throw new Error(st.error === 'missing' ? 'it isn’t there any more' : 'it can’t be opened right now');
    Object.assign(rec, { kind: 'file', path, name: baseName(path), type: mimeOf(baseName(path)), size: st.size, modified: st.mtime });
    delete rec.handle; delete rec.blob; delete rec.linked;
    read.delete(rec.id);
    await media.put(rec);
    return rec;
  }
  if (handle) file = await handle.getFile();
  rec.name = file.name || rec.name;
  rec.type = file.type || mimeOf(rec.name);
  rec.size = file.size;
  rec.modified = file.lastModified || Date.now();
  if (handle) { rec.handle = handle; rec.blob = file.size <= CACHE_MAX ? await inMemory(file) : null; }
  else { delete rec.handle; rec.blob = await inMemory(file); }
  await media.put(rec);
  return rec;
}

/**
 * What was dropped: [{ file, handle (a promise) }] or { folder: true }. Read during the drop event itself:
 * the handles must be asked for before the event ends.
 */
// dragged out of Outlook (or a zip): a place in Windows' temporary files, gone before long
export const fleeting = (p) => /\\AppData\\Local\\(?:Temp|Packages|Microsoft\\(?:Windows\\INetCache|Olk))\\/i.test(p);
/** A file dropped, picked or from an email, kept: linked where it is, or (in the program) in Documents › Notesmith when it has no place of its own. */
export async function recordOf(item, where = null) {
  const h = item.handle ? await item.handle : null;
  if (item.path) return newRecord({ path: item.path });
  if (h && h.kind !== 'directory') return newRecord({ handle: h });
  if (IN_PROGRAM && D.keepFile && (item.keep || where)) { try { const path = await D.keepFile(item.file.name, await item.file.arrayBuffer(), where || ['Attachments']); if (path) return await newRecord({ path }); } catch { /* kept in Notesmith instead */ } }
  return newRecord({ file: item.file });
}
/** What's in a file dropped or picked, to read now. */
export async function asFile(item) {
  if (item.file) return item.file;
  if (item.handle) return (await item.handle).getFile();
  return new File([await D.read(item.path)], baseName(item.path));
}
export function droppedItems(dt) {
  const out = [];
  for (const it of dt && dt.items ? [...dt.items] : []) {
    if (it.kind !== 'file') continue;
    const entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null;
    if (entry && entry.isDirectory) { out.push({ folder: true }); continue; }
    const file = it.getAsFile();
    if (IN_PROGRAM) { const path = file ? D.pathOf(file) : ''; if (path || file) out.push(path && !fleeting(path) ? { file, path } : { file, ...(path ? { keep: true } : {}) }); continue; }
    const handle = CAN_LINK ? it.getAsFileSystemHandle().catch(() => null) : null;
    if (file || handle) out.push({ file, handle });
  }
  if (!out.length && dt && dt.files) for (const file of dt.files) { const path = IN_PROGRAM ? D.pathOf(file) : ''; out.push(path && !fleeting(path) ? { file, path } : { file, handle: null, ...(path ? { keep: true } : {}) }); }
  return out;
}

/** Pick files: linked where the browser can (Edge, Chrome), copies otherwise. Resolves to [{ handle } | { file }]. */
export async function pickFiles(multiple = true) {
  if (IN_PROGRAM) return (await D.pick(multiple)).map((path) => ({ path }));
  if (CAN_PICK_LINK) {
    try { return (await window.showOpenFilePicker({ multiple })).map((handle) => ({ handle })); }
    catch (e) { if (e && e.name === 'AbortError') return []; }   // otherwise: a copy, picked the usual way
  }
  return new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.multiple = multiple;
    i.hidden = true;
    i.addEventListener('change', () => { res([...i.files].map((file) => ({ file }))); i.remove(); });
    i.addEventListener('cancel', () => { res([]); i.remove(); });
    document.body.append(i);
    i.click();
  });
}

// ---------- previews ----------

const make = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const note = (text) => make('p', 'fl-say', text);

/**
 * Draw a file's preview in `box` (emptied first). `state` is kept by the caller between drawings of the
 * same file: the sheet shown. Resolves to a function that frees what the preview used.
 */
export async function drawPreview(box, file, name, state = {}) {
  const kind = kindOf(name), urls = [];
  const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  const free = () => { for (const u of urls) URL.revokeObjectURL(u); };
  const parts = [];
  try {
    if (kind === 'pdf') {
      const head = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer());
      if (!head.includes('%PDF-')) throw new Error('it isn’t a readable PDF');
      const f = make('iframe', 'fl-pdf');
      f.title = name;
      f.src = url(new Blob([await inMemory(file, MEM_MAX)], { type: 'application/pdf' })) + '#view=FitH';
      parts.push(f);
    } else if (kind === 'image') {
      const img = make('img', 'fl-img');
      img.alt = name;
      img.addEventListener('error', () => img.replaceWith(note('This picture can’t be shown here.')));
      img.src = url(new Blob([await inMemory(file, MEM_MAX)], { type: mimeOf(name) }));
      parts.push(img);
    } else if (kind === 'video' || kind === 'audio') {
      const v = make(kind, 'fl-' + kind);
      v.controls = true;
      v.preload = 'metadata';
      v.setAttribute('playsinline', '');
      v.src = url(new Blob([await inMemory(file, MEM_MAX)], { type: mimeOf(name) }));
      parts.push(v);
    } else if (kind === 'sheet') {
      parts.push(sheetView(await readXlsx(await file.arrayBuffer()), state));
    } else if (kind === 'doc') {
      parts.push(await readDocx(await file.arrayBuffer(), url));
    } else if (kind === 'csv') {
      const rows = parseCSV(await textOf(file), extOf(name) === 'tsv' ? '\t' : null);
      const wrap = make('div', 'xl');
      wrap.append(rows.length ? tableOf(rows) : note('This file is empty.'));
      if (rows.length >= ROWS_MAX) wrap.append(note(`Showing the first ${ROWS_MAX.toLocaleString()} rows.`));
      parts.push(wrap);
    } else if (kind === 'text') {
      const t = await textOf(file);
      parts.push(make('pre', 'fl-text', t || ' '));
      if (file.size > TEXT_MAX) parts.push(note(`Showing the start of the file (${fmtSize(TEXT_MAX)} of ${fmtSize(file.size)}).`));
    } else {
      parts.push(note('There’s no preview for this kind of file.'));
    }
  } catch (e) {
    free();
    // the file changed while it was read (it's being saved): try again soon, keeping what's shown till then
    const unread = !!e && (e.name === 'NotReadableError' || e.name === 'NotFoundError'), done = () => {};
    done.retry = unread;
    if (unread && box.childElementCount) { done.kept = true; return done; }
    box.replaceChildren(note(unread ? 'This file can’t be read right now.' : `This file can’t be shown: ${(e && e.message) || e}.`));
    return done;
  }
  box.replaceChildren(...parts);
  return free;
}

async function textOf(file) {
  const b = new Uint8Array(await file.slice(0, TEXT_MAX).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8').decode(b);
}

// ---------- reading zip files (.xlsx and .docx are zip files of XML) ----------

async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('the file is damaged, or isn’t what its name says');
  const count = v.getUint16(e + 10, true), dec = new TextDecoder();
  let p = v.getUint32(e + 16, true);
  const entries = new Map(), lower = new Map();
  for (let k = 0; k < count && p + 46 <= buf.byteLength; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const nlen = v.getUint16(p + 28, true), xlen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen)).replace(/\\/g, '/').replace(/^\//, '');
    const en = { method: v.getUint16(p + 10, true), csize: v.getUint32(p + 20, true), off: v.getUint32(p + 42, true) };
    entries.set(name, en);
    lower.set(name.toLowerCase(), en);
    p += 46 + nlen + xlen + clen;
  }
  const find = (n) => entries.get(n) || lower.get(String(n).toLowerCase());
  return {
    has: (n) => !!find(n),
    async bytes(n) {
      const en = find(n);
      if (!en) return null;
      if (v.getUint32(en.off, true) !== 0x04034b50) throw new Error('the file is damaged');
      const start = en.off + 30 + v.getUint16(en.off + 26, true) + v.getUint16(en.off + 28, true);
      const data = u8.subarray(start, start + en.csize);
      if (en.method === 0) return data;
      if (en.method !== 8) throw new Error('it’s packed in a way that can’t be read here');
      const out = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(out).arrayBuffer());
    },
    async text(n) { const b = await this.bytes(n); return b ? dec.decode(b) : null; },
  };
}

// ---------- XML helpers (by local name: the files use several namespaces) ----------

function xml(text) {
  const d = new DOMParser().parseFromString(text || '<x/>', 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('the file is damaged');
  return d;
}
const kids = (n, name) => { const out = []; if (n) for (const c of n.children) if (c.localName === name) out.push(c); return out; };
const kid = (n, name) => { if (n) for (const c of n.children) if (c.localName === name) return c; return null; };
const every = (n, name) => (n ? [...n.getElementsByTagNameNS('*', name)] : []);
const first = (n, name) => (n ? n.getElementsByTagNameNS('*', name)[0] || null : null);
const att = (n, name) => { if (n) for (const a of n.attributes) if (a.localName === name) return a.value; return null; };
const isOn = (n) => !!n && !/^(0|false|off)$/i.test(att(n, 'val') || '');

const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
const relsPath = (p) => `${dirOf(p)}_rels/${p.slice(p.lastIndexOf('/') + 1)}.rels`;
function resolvePath(base, t) {
  const out = [];
  for (const s of (t.startsWith('/') ? t.slice(1) : base + t).split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); }
  return out.join('/');
}
/** A part's relationships: [{ id, type, target, external }]. */
function relsOf(text, base) {
  if (!text) return [];
  return every(xml(text), 'Relationship').map((r) => {
    const t = att(r, 'Target') || '', external = /external/i.test(att(r, 'TargetMode') || '');
    return { id: att(r, 'Id'), type: att(r, 'Type') || '', target: external ? t : resolvePath(base, t), external };
  });
}
async function mainPart(z, fallback) {
  const r = relsOf(await z.text('_rels/.rels'), '').find((x) => /\/officeDocument$/.test(x.type));
  return r && z.has(r.target) ? r.target : fallback;
}

// ---------- Excel ----------

const BUILTIN = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 12: '# ?/?', 13: '# ??/??',
  14: 'm/d/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
  22: 'm/d/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;(#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;(#,##0.00)',
  44: '"$"#,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 48: '##0.0E+0', 49: '@',
};
const isDateId = (id) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

async function readXlsx(buf) {
  const z = await unzip(buf);
  const wbPath = await mainPart(z, 'xl/workbook.xml');
  const wb = xml(await z.text(wbPath));
  const rels = relsOf(await z.text(relsPath(wbPath)), dirOf(wbPath));
  const byId = new Map(rels.map((r) => [r.id, r]));
  const ss = rels.find((r) => /\/sharedStrings$/.test(r.type)), st = rels.find((r) => /\/styles$/.test(r.type));
  const strings = ss ? sharedStrings(xml(await z.text(ss.target))) : [];
  const styles = st ? stylesOf(xml(await z.text(st.target))) : { fmt: new Map(), xf: [] };
  const wp = first(wb, 'workbookPr'), d1904 = !!wp && /^(1|true)$/i.test(att(wp, 'date1904') || '');
  const sheets = [];
  for (const s of every(wb, 'sheet')) {
    if (/hidden/i.test(att(s, 'state') || '')) continue;
    const rel = byId.get(att(s, 'id'));
    if (!rel || !z.has(rel.target)) continue;
    sheets.push(sheetOf(att(s, 'name') || `Sheet ${sheets.length + 1}`, xml(await z.text(rel.target)), strings, styles, d1904));
  }
  return { sheets };
}

function sharedStrings(doc) {
  return kids(doc.documentElement, 'si').map((si) => {
    const t = kid(si, 't');
    return t ? t.textContent : kids(si, 'r').map((r) => (kid(r, 't') || { textContent: '' }).textContent).join('');
  });
}

function stylesOf(doc) {
  const fmt = new Map();
  for (const f of every(doc, 'numFmt')) fmt.set(+att(f, 'numFmtId'), att(f, 'formatCode') || '');
  const fonts = kids(first(doc, 'fonts'), 'font').map((f) => ({ b: isOn(kid(f, 'b')), i: isOn(kid(f, 'i')) }));
  const xf = kids(first(doc, 'cellXfs'), 'xf').map((x) => {
    const al = kid(x, 'alignment');
    return { fmt: +(att(x, 'numFmtId') || 0), font: fonts[+(att(x, 'fontId') || 0)] || {}, h: al ? att(al, 'horizontal') : null };
  });
  return { fmt, xf };
}

const colIndex = (ref) => { let n = 0; for (const ch of /^[A-Z]+/i.exec(ref || 'A')[0].toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const cellRef = (ref) => { const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref || ''); return m ? { c: colIndex(m[1]), r: +m[2] - 1 } : null; };
export const colName = (c) => { let s = ''; for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const KEY = 16384;

function sheetOf(name, doc, strings, styles, d1904) {
  const cells = new Map(), merges = [], widths = new Map(), hidR = new Set(), hidC = new Set();
  let maxR = -1, maxC = -1, more = false;
  for (const col of every(doc, 'col')) {
    const a = Math.max(1, +att(col, 'min') || 1) - 1, b = Math.min(COLS_MAX, +att(col, 'max') || a + 1) - 1;
    const w = parseFloat(att(col, 'width') || ''), hidden = /^(1|true)$/i.test(att(col, 'hidden') || '');
    for (let i = a; i <= b; i++) { if (hidden) hidC.add(i); if (w) widths.set(i, Math.round(w * 7 + 5)); }
  }
  let r = -1;
  for (const row of kids(first(doc, 'sheetData'), 'row')) {
    r = att(row, 'r') ? +att(row, 'r') - 1 : r + 1;
    if (r >= ROWS_MAX) { more = true; break; }
    if (/^(1|true)$/i.test(att(row, 'hidden') || '')) hidR.add(r);
    let c = -1;
    for (const cel of kids(row, 'c')) {
      const ref = att(cel, 'r');
      c = ref ? colIndex(ref) : c + 1;
      if (c >= COLS_MAX) { more = true; continue; }
      const x = styles.xf[+(att(cel, 's') || 0)] || { fmt: 0, font: {} };
      const v = cellValue(cel, strings, styles, x, d1904);
      if (v.text === '') continue;
      cells.set(r * KEY + c, { v: v.text, num: !!v.num, b: !!x.font.b, i: !!x.font.i, h: x.h || null });
      if (r > maxR) maxR = r;
      if (c > maxC) maxC = c;
    }
  }
  for (const m of every(doc, 'mergeCell')) {
    const [a, b] = (att(m, 'ref') || '').split(':').map(cellRef);
    if (!a || !b || a.r >= ROWS_MAX || a.c >= COLS_MAX) continue;
    const mg = { r0: a.r, c0: a.c, r1: Math.min(b.r, ROWS_MAX - 1), c1: Math.min(b.c, COLS_MAX - 1) };
    merges.push(mg);
    if (cells.has(a.r * KEY + a.c)) { maxR = Math.max(maxR, mg.r1); maxC = Math.max(maxC, mg.c1); }
  }
  const rows = [], cols = [];
  for (let i = 0; i <= maxR; i++) if (!hidR.has(i)) rows.push(i);
  for (let i = 0; i <= maxC; i++) if (!hidC.has(i)) cols.push(i);
  return { name, cells, merges, widths, rows, cols, more };
}

function cellValue(c, strings, styles, x, d1904) {
  const t = att(c, 't') || 'n', vEl = kid(c, 'v'), raw = vEl ? vEl.textContent : '';
  if (t === 's') return { text: strings[+raw] ?? '' };
  if (t === 'inlineStr') {
    const is = kid(c, 'is');
    return { text: is ? [kid(is, 't'), ...kids(is, 'r').map((rr) => kid(rr, 't'))].filter(Boolean).map((n) => n.textContent).join('') : '' };
  }
  if (t === 'str' || t === 'e') return { text: raw };
  if (t === 'b') return { text: raw === '1' ? 'TRUE' : raw === '' ? '' : 'FALSE' };
  if (t === 'd') { const d = new Date(raw); return { text: raw && !isNaN(d) ? d.toLocaleDateString() : raw }; }
  if (raw === '') return { text: '' };
  const code = styles.fmt.get(x.fmt) ?? BUILTIN[x.fmt] ?? 'General';
  return { text: formatNumber(+raw, code, x.fmt, d1904), num: true };
}

/** A number as Excel shows it, for the formats people use: dates and times, decimals, thousands, %, currency. */
export function formatNumber(v, code, id = -1, d1904 = false) {
  if (!Number.isFinite(v)) return String(v);
  const secs = String(code || 'General').split(';');
  let c = secs[0], signed = true;
  if (v < 0 && secs[1] !== undefined && secs[1] !== '') { c = secs[1]; signed = false; }
  else if (v === 0 && secs[2] !== undefined && secs[2] !== '') c = secs[2];
  const bare = c.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/_.|\*./g, '')
    .replace(/\[[^\]]*\]/g, (m) => (/^\[(h+|m+|s+)\]$/i.test(m) ? m : ''));
  if (/^\s*@\s*$/.test(bare)) return String(v);
  const looksDate = /[dmyhs]/i.test(bare.replace(/general/ig, '').replace(/E[+-]/g, ''));
  if (isDateId(id) || (looksDate && !/^[#0.,%\s?/]*$/.test(bare))) return formatDate(v, c, bare, d1904);
  if (/general/i.test(c) || !/[0#?]/.test(bare)) {
    const s = Number.isInteger(v) ? String(v) : String(+v.toPrecision(10));
    return signed ? s : s.replace('-', '');
  }
  const pct = /%/.test(bare);
  const n = Math.abs(pct ? v * 100 : v);
  const dm = /\.([0#?]+)/.exec(bare), dec = dm ? dm[1].length : 0;
  if (/E[+-]/i.test(bare)) {
    const [m, ex] = n.toExponential(dec).split('e');
    return (v < 0 ? '-' : '') + m + 'E' + (ex.startsWith('-') ? '-' : '+') + ex.replace(/^[+-]/, '').padStart(2, '0');
  }
  let s = n.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: /[#0],[#0]/.test(bare) });
  const cur = /(["']?)([$€£¥])\1/.exec(c.replace(/\[\$([$€£¥])[^\]]*\]/g, '$1'));
  if (cur) s = cur[2] + s;
  if (pct) s += '%';
  if (v < 0 && signed) s = '-' + s;
  else if (v < 0 && /\(/.test(c)) s = `(${s})`;
  else if (v < 0) s = '-' + s;
  return s;
}

function formatDate(v, c, bare, d1904) {
  if (/^\[h+\]/i.test(bare)) {           // elapsed time: [h]:mm(:ss)
    const tot = Math.round(Math.abs(v) * 86400), h = Math.floor(tot / 3600), m = Math.floor(tot / 60) % 60, s = tot % 60;
    return `${v < 0 ? '-' : ''}${h}:${String(m).padStart(2, '0')}${/s/i.test(bare.replace(/^\[h+\]/i, '')) ? ':' + String(s).padStart(2, '0') : ''}`;
  }
  let days = d1904 ? v + 1462 : v;
  if (!d1904 && v < 61) days += 1;       // Excel counts a 29 February 1900 that never was
  const d = new Date(Math.round((days - 25569) * 864e5));
  if (isNaN(d)) return String(v);
  const o = { timeZone: 'UTC' };
  const hasTime = /[hs]/i.test(bare) || /AM\/PM|A\/P/i.test(c);
  const hasDate = /[dy]/i.test(bare) || (!hasTime && /m/i.test(bare));
  const date = /mmm/i.test(bare)
    ? d.toLocaleDateString(undefined, { ...o, month: /mmmm/i.test(bare) ? 'long' : 'short', ...(/d/i.test(bare) ? { day: 'numeric' } : {}),
      ...(/y/i.test(bare) ? { year: 'numeric' } : {}), ...(/dddd/i.test(bare) ? { weekday: 'long' } : /ddd/i.test(bare) ? { weekday: 'short' } : {}) })
    : d.toLocaleDateString(undefined, o);
  const time = d.toLocaleTimeString(undefined, { ...o, hour: 'numeric', minute: '2-digit', ...(/s/i.test(bare) ? { second: '2-digit' } : {}) });
  return hasDate && hasTime ? `${date} ${time}` : hasTime ? time : date;
}

function sheetView(book, state) {
  const wrap = make('div', 'xl xl-book');
  if (!book.sheets.length) { wrap.append(note('There are no sheets to show.')); return wrap; }
  const tabs = make('div', 'xl-tabs'), holder = make('div', 'xl-holder');
  let k = Math.min(state.sheet || 0, book.sheets.length - 1);
  const draw = () => {
    const sh = book.sheets[k];
    holder.replaceChildren(sh.rows.length && sh.cols.length ? gridOf(sh) : note('This sheet is empty.'));
    if (sh.more) holder.append(note(`Showing the first ${ROWS_MAX.toLocaleString()} rows and ${COLS_MAX} columns.`));
    [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
  };
  if (book.sheets.length > 1) {
    book.sheets.forEach((sh, i) => {
      const b = make('button', 'xl-tab', sh.name);
      b.type = 'button';
      b.addEventListener('click', (e) => { e.stopPropagation(); k = i; state.sheet = i; draw(); });
      tabs.append(b);
    });
    wrap.append(tabs);
  }
  wrap.append(holder);
  draw();
  return wrap;
}

function gridOf(sh) {
  const t = make('table', 'xl-grid'), hr = t.createTHead().insertRow();
  hr.append(make('th', 'xl-corner'));
  for (const c of sh.cols) {
    const th = make('th', 'xl-col', colName(c));
    const w = sh.widths.get(c);
    if (w) th.style.minWidth = Math.min(w, 400) + 'px';
    hr.append(th);
  }
  const covered = new Set(), spans = new Map();
  for (const m of sh.merges) {
    const rs = sh.rows.filter((r) => r >= m.r0 && r <= m.r1), cs = sh.cols.filter((c) => c >= m.c0 && c <= m.c1);
    if (!rs.length || !cs.length || rs.length * cs.length > 20000) continue;
    spans.set(rs[0] * KEY + cs[0], { rs: rs.length, cs: cs.length, from: m.r0 * KEY + m.c0 });
    for (const r of rs) for (const c of cs) if (r !== rs[0] || c !== cs[0]) covered.add(r * KEY + c);
  }
  const body = t.createTBody();
  for (const r of sh.rows) {
    const tr = body.insertRow();
    tr.append(make('th', 'xl-row', String(r + 1)));
    for (const c of sh.cols) {
      const k = r * KEY + c;
      if (covered.has(k)) continue;
      const td = tr.insertCell(), sp = spans.get(k), cell = sh.cells.get(sp ? sp.from : k);
      if (sp) { td.rowSpan = sp.rs; td.colSpan = sp.cs; }
      if (!cell) continue;
      td.textContent = cell.v;
      if (cell.num) td.classList.add('n');
      if (cell.b) td.classList.add('b');
      if (cell.i) td.classList.add('i');
      if (cell.h && /^(left|center|right|centerContinuous)$/.test(cell.h)) td.style.textAlign = cell.h === 'centerContinuous' ? 'center' : cell.h;
    }
  }
  return t;
}

/** A table of rows of text (a CSV file): the first row is its header. */
function tableOf(rows) {
  const t = make('table', 'xl-grid csv');
  const width = Math.min(COLS_MAX, Math.max(...rows.map((r) => r.length)));
  rows.forEach((row, i) => {
    const tr = (i === 0 ? t.createTHead() : t.tBodies[0] || t.createTBody()).insertRow();
    for (let c = 0; c < width; c++) {
      const cell = i === 0 ? make('th', 'xl-head') : tr.insertCell();
      cell.textContent = row[c] ?? '';
      if (i === 0) tr.append(cell);
      else if (/^-?[$€£]?[\d,]+(\.\d+)?%?$/.test((row[c] || '').trim())) cell.classList.add('n');
    }
  });
  return t;
}

export function parseCSV(text, delim = null) {
  if (!delim) {
    let nl = text.indexOf('\n');
    if (nl < 0) nl = text.length;
    const line = text.slice(0, Math.min(nl, 4000)), n = (ch) => line.split(ch).length - 1;
    delim = n('\t') > n(',') && n('\t') > n(';') ? '\t' : n(';') > n(',') ? ';' : ',';
  }
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch !== '"') f += ch;
      else if (text[i + 1] === '"') { f += '"'; i++; }
      else q = false;
    } else if (ch === '"' && f === '') q = true;
    else if (ch === delim) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      rows.push(row);
      row = [];
      f = '';
      if (rows.length >= ROWS_MAX) return rows;
    } else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// ---------- Word ----------

async function readDocx(buf, url) {
  const z = await unzip(buf);
  const docPath = await mainPart(z, 'word/document.xml');
  const doc = xml(await z.text(docPath));
  const relList = relsOf(await z.text(relsPath(docPath)), dirOf(docPath));
  const rels = new Map(relList.map((r) => [r.id, r]));
  const part = async (re) => { const r = relList.find((x) => re.test(x.type) && !x.external); return r && z.has(r.target) ? xml(await z.text(r.target)) : null; };
  const ctx = { z, rels, url, heads: headingStyles(await part(/\/styles$/)), nums: numberingOf(await part(/\/numbering$/)),
    counters: new Map(), paras: 0, imgs: 0, more: false };
  const out = make('div', 'dx');
  await blocksOf(first(doc, 'body'), out, ctx);
  if (!out.textContent.trim() && !out.querySelector('img')) out.append(note('This document is empty.'));
  if (ctx.more) out.append(note('Showing the start of the document.'));
  return out;
}

function headingStyles(doc) {
  const m = new Map();
  m.lists = new Map();                    // styles that number or bullet their paragraphs: id → numPr
  for (const s of every(doc, 'style')) {
    if (att(s, 'type') !== 'paragraph') continue;
    const id = att(s, 'styleId'), name = (att(kid(s, 'name'), 'val') || '').toLowerCase(), h = /^heading\s*(\d)$/.exec(name);
    const np = kid(kid(s, 'pPr'), 'numPr');
    if (np) m.lists.set(id, np);
    if (h) m.set(id, +h[1]);
    else if (name === 'title') m.set(id, 0);
    else {
      const ol = kid(kid(s, 'pPr'), 'outlineLvl');
      if (ol && +att(ol, 'val') < 6) m.set(id, +att(ol, 'val') + 1);
    }
  }
  if (!m.size) { for (let i = 1; i <= 6; i++) m.set('Heading' + i, i); m.set('Title', 0); }
  return m;
}
/** A paragraph's list number: its own, or its style's (the level can be its own). */
function numPrOf(pPr, ctx) {
  const own = kid(pPr, 'numPr'), st = ctx.heads.lists && ctx.heads.lists.get(att(kid(pPr, 'pStyle'), 'val'));
  if (own && kid(own, 'numId')) return own;
  if (!st) return own;
  return own && kid(own, 'ilvl') ? { st, ilvl: att(kid(own, 'ilvl'), 'val') } : { st, ilvl: null };
}

function numberingOf(doc) {
  const abs = new Map(), nums = new Map();
  for (const a of every(doc, 'abstractNum')) {
    const lv = new Map();
    for (const l of kids(a, 'lvl')) {
      lv.set(+att(l, 'ilvl'), { fmt: att(kid(l, 'numFmt'), 'val') || 'decimal', text: att(kid(l, 'lvlText'), 'val') || '', start: +(att(kid(l, 'start'), 'val') || 1),
        at: indentOf(kid(kid(l, 'pPr'), 'ind')) });
    }
    abs.set(att(a, 'abstractNumId'), lv);
  }
  for (const n of every(doc, 'num')) nums.set(att(n, 'numId'), abs.get(att(kid(n, 'abstractNumId'), 'val')) || new Map());
  return nums;
}

function countText(n, fmt) {
  const letters = (k) => { let s = ''; for (; k > 0; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(97 + ((k - 1) % 26)) + s; return s; };
  const roman = (k) => { let s = ''; for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (k >= v) { s += r; k -= v; } return s; };
  if (fmt === 'lowerLetter') return letters(n);
  if (fmt === 'upperLetter') return letters(n).toUpperCase();
  if (fmt === 'lowerRoman') return roman(n);
  if (fmt === 'upperRoman') return roman(n).toUpperCase();
  return String(n);
}

/** Where a paragraph's first line starts (its number, in a list), in twips from the margin; null: not set. */
function indentOf(ind) {
  if (!ind) return null;
  const left = att(ind, 'left') ?? att(ind, 'start');
  return left == null ? null : Math.max(0, +left - +(att(ind, 'hanging') || 0) + +(att(ind, 'firstLine') || 0));
}

/** A list paragraph's number or bullet, counting as Word does. */
function listLabel(numPr, ctx) {
  const np = numPr.st || numPr;
  const id = att(kid(np, 'numId'), 'val'), il = Math.min(8, +((numPr.st ? numPr.ilvl : null) ?? att(kid(np, 'ilvl'), 'val') ?? 0));
  if (!id || id === '0') return null;
  const levels = ctx.nums.get(id) || new Map(), lv = levels.get(il) || { fmt: 'bullet', text: '', start: 1 };
  const cs = ctx.counters.get(id) || [];
  cs[il] = (cs[il] ?? lv.start - 1) + 1;
  cs.length = il + 1;                    // a deeper level starts again
  ctx.counters.set(id, cs);
  const at = lv.at ?? null;
  if (lv.fmt === 'none') return { il, at, text: '' };
  if (lv.fmt === 'bullet') return { il, at, text: ['•', '◦', '▪'][il % 3] };
  const text = (lv.text || `%${il + 1}.`).replace(/%(\d)/g, (_, d) => countText(cs[+d - 1] ?? 1, (levels.get(+d - 1) || lv).fmt));
  return { il, at, text };
}

async function blocksOf(parent, out, ctx) {
  for (const n of parent ? parent.children : []) {
    if (ctx.paras > PARAS_MAX) { ctx.more = true; return; }
    const k = n.localName;
    if (k === 'p') { ctx.paras++; out.append(await paraOf(n, ctx)); }
    else if (k === 'tbl') out.append(await tableOfDoc(n, ctx));
    else if (k === 'sdt') await blocksOf(kid(n, 'sdtContent'), out, ctx);
    else if (k === 'customXml' || k === 'ins' || k === 'smartTag') await blocksOf(n, out, ctx);
  }
}

async function paraOf(p, ctx) {
  const pPr = kid(p, 'pPr'), lvl = ctx.heads.get(att(kid(pPr, 'pStyle'), 'val'));
  const e = make(lvl === undefined ? 'p' : lvl === 0 ? 'h2' : 'h' + Math.min(6, lvl + 2));
  if (lvl === 0) e.className = 'dx-title';
  const jc = att(kid(pPr, 'jc'), 'val');
  if (jc === 'center' || jc === 'right' || jc === 'end') e.style.textAlign = jc === 'end' ? 'right' : jc;
  const numPr = numPrOf(pPr, ctx), lab = numPr ? listLabel(numPr, ctx) : null;
  if (lab) {
    e.classList.add('dx-li');
    const at = indentOf(kid(pPr, 'ind')) ?? lab.at;       // the paragraph's own indent, or its list level's
    e.style.paddingLeft = at != null ? Math.min(320, 24 + Math.round(at / 15)) + 'px' : (1.6 + lab.il * 1.4) + 'em';
    if (lab.text) e.append(make('span', 'dx-num', lab.text));
  } else {
    const ind = kid(pPr, 'ind'), left = ind ? +(att(ind, 'left') || att(ind, 'start') || 0) : 0;
    if (left > 0) e.style.paddingLeft = Math.min(240, Math.round(left / 15)) + 'px';
  }
  await runsOf(p, e, ctx);
  if (!e.textContent.trim() && !e.querySelector('img')) e.append(' ');
  return e;
}

async function runsOf(parent, e, ctx) {
  for (const n of parent.children) {
    const k = n.localName;
    if (k === 'r') await runOf(n, e, ctx);
    else if (k === 'hyperlink') {
      const rel = ctx.rels.get(att(n, 'id'));
      const href = rel && rel.external && /^(https?:|mailto:)/i.test(rel.target) ? rel.target : null;
      const a = make(href ? 'a' : 'span');
      if (href) { a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      await runsOf(n, a, ctx);
      e.append(a);
    } else if (k === 'sdt') { const c = kid(n, 'sdtContent'); if (c) await runsOf(c, e, ctx); }
    else if (k === 'ins' || k === 'smartTag' || k === 'customXml' || k === 'fldSimple' || k === 'dir' || k === 'bdo') await runsOf(n, e, ctx);
  }
}

async function runOf(r, e, ctx) {
  const rPr = kid(r, 'rPr');
  if (isOn(kid(rPr, 'vanish'))) return;                // hidden text
  let host = e;
  const wrap = (tag) => { const x = make(tag); host.append(x); host = x; };
  if (isOn(kid(rPr, 'b'))) wrap('b');
  if (isOn(kid(rPr, 'i'))) wrap('i');
  const u = kid(rPr, 'u');
  if (u && att(u, 'val') !== 'none') wrap('u');
  if (isOn(kid(rPr, 'strike')) || isOn(kid(rPr, 'dstrike'))) wrap('s');
  for (const c of r.children) {
    const k = c.localName;
    if (k === 't') host.append(c.textContent);
    else if (k === 'tab') host.append('\t');
    else if (k === 'br' || k === 'cr') host.append(make('br'));
    else if (k === 'noBreakHyphen') host.append('‑');
    else if (k === 'drawing' || k === 'pict' || k === 'object') await picturesOf(c, host, ctx);
    else if (k === 'AlternateContent') {
      const ch = kid(c, 'Choice') || kid(c, 'Fallback');
      if (ch) for (const d of ch.children) if (/^(drawing|pict)$/.test(d.localName)) await picturesOf(d, host, ctx);
    }
  }
}

async function picturesOf(node, host, ctx) {
  const ext = first(node, 'extent');
  for (const b of every(node, 'blip')) await imageOf(ctx.rels.get(att(b, 'embed')), host, ctx, ext);
  for (const im of every(node, 'imagedata')) await imageOf(ctx.rels.get(att(im, 'id')), host, ctx, null);
}

async function imageOf(rel, host, ctx, extent) {
  if (!rel || rel.external || ctx.imgs >= IMGS_MAX) return;
  const type = MIME[extOf(rel.target)];
  if (!type || !type.startsWith('image/')) return;     // EMF, WMF, TIFF: browsers can't show them
  const bytes = await ctx.z.bytes(rel.target);
  if (!bytes) return;
  const img = make('img', 'dx-img');
  img.alt = '';
  img.src = ctx.url(new Blob([bytes], { type }));
  const w = extent ? Math.round(+att(extent, 'cx') / 9525) : 0;
  if (w > 0) img.style.width = Math.min(w, 1600) + 'px';
  host.append(img);
  ctx.imgs++;
}

async function tableOfDoc(tbl, ctx) {
  const t = make('table', 'dx-table'), above = [];
  for (const tr of kids(tbl, 'tr')) {
    const row = t.insertRow();
    let col = 0;
    for (const tc of kids(tr, 'tc')) {
      const pr = kid(tc, 'tcPr'), span = Math.max(1, +(att(kid(pr, 'gridSpan'), 'val') || 1));
      const vm = kid(pr, 'vMerge'), cont = vm && att(vm, 'val') !== 'restart';
      if (cont && above[col]) { above[col].rowSpan += 1; col += span; continue; }   // a cell merged with the one above
      const td = row.insertCell();
      if (span > 1) td.colSpan = span;
      await blocksOf(tc, td, ctx);
      for (let i = 0; i < span; i++) above[col + i] = i === 0 && vm ? td : null;
      col += span;
    }
  }
  return t;
}
