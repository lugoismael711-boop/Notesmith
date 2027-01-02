// Syncing: the notebook is the same on the computer, the tablet and the phone, through the person's own Google
// Drive or OneDrive (js/cloud.js signs in and knows the files there).
//
// In Notesmith's folder there:
//   notes/       a file per journal day and page: day-2026-12-09.json, page-<id>.json
//   documents/   a file per document (minutes, agendas, notes…): doc-<id>.json; and settings.json
//   files/       the photos and attached files: <id>.jpg, <id>.pdf…
//   older copies/  a version that lost out where two devices changed the same thing (Restore from a backup reads it)
// For each file, what it held when last synced is kept here, so both devices' changes are put together.
// Documents go first, photos and files after them, in the background.

import { syncStore, media } from './db.js';
import { mergeDocs, mergeValues, canon } from './merge.js';
import { mergeSaid } from './said.js';
import { cloud, load, store, who, words, random, signedIn, needsSignInAgain, forgetAccount } from './cloud.js';
export * from './cloud.js';

const D = window.notesmithDesktop || null;
const FOLDERS = ['notes', 'documents'];
export function signOut() { forgetAccount(); store('msLast', null); store('msWho', null); status = { state: 'off' }; setStatus(status); return forgetStates(); }
async function download(item) {
  const r = await cloud().get(item);
  if (!r.json) throw new Error(`a file in ${words().place} can’t be read`);
  return r.json;
}

export { mergeDocs };

// ---------- merging ----------

/** A page that's a favorite, or that was made on purpose (kept with nothing on it yet). */
const marks = (n) => ({ ...(n.star ? { star: 1 } : {}), ...(n.kept ? { kept: 1 } : {}) });
/** What's synced of a journal day or a page. */
export function content(n) {
  return { title: n.title || '', folder: n.folder || '', ...(n.project ? { project: n.project } : {}), ...marks(n), items: (n.items || []).map((x) => ({ id: x.id, text: x.text, indent: x.indent | 0 })), ...saidOf(n) };
}
/** What was said in its recordings, and written during them. */
const saidOf = (n) => (n.said && typeof n.said === 'object' && Object.keys(n.said).length ? { said: n.said } : {});
const same = (a, b) => canon(a) === canon(b);
const sameItem = (a, b) => !!a && !!b && a.text === b.text && a.indent === b.indent;

/** Lines changed on both sides since `base` (the last sync), put together: each line's change kept, the newer side's order. */
export function mergeItems(base, mine, theirs, mineNewer) {
  const B = new Map((base || []).map((x) => [x.id, x])), M = new Map(mine.map((x) => [x.id, x])), T = new Map(theirs.map((x) => [x.id, x]));
  const extra = new Map();          // a line changed on both sides: the other version is kept too, under it
  const choose = (id) => {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (m && t) {
      if (sameItem(m, b) || sameItem(m, t)) return t;
      if (sameItem(t, b)) return m;
      const [win, lose] = mineNewer ? [m, t] : [t, m];
      if (lose.text.trim()) extra.set(id, { id: id + 'c' + Math.random().toString(36).slice(2, 6), text: lose.text, indent: lose.indent });
      return win;
    }
    const one = m || t;
    if (!one) return null;
    if (b && sameItem(one, b)) return null;       // deleted on the other side, not changed on this one
    return one;
  };
  const [P, S] = mineNewer ? [mine, theirs] : [theirs, mine];
  const out = [], placed = new Set();
  for (const x of P) { const r = choose(x.id); if (r) { out.push({ ...r }); placed.add(x.id); } }
  for (let i = 0; i < S.length; i++) {
    const x = S[i];
    if (placed.has(x.id)) continue;
    const r = choose(x.id);
    placed.add(x.id);
    if (!r) continue;
    let j = i - 1;
    while (j >= 0 && !out.some((o) => o.id === S[j].id)) j--;
    const at = j < 0 ? 0 : out.findIndex((o) => o.id === S[j].id) + 1;
    out.splice(at, 0, { ...r });
  }
  for (const [id, x] of extra) { const k = out.findIndex((o) => o.id === id); out.splice(k + 1, 0, x); }
  return out;
}
export function merge(base, mine, theirs, mineNewer) {
  const pick = (k) => (base && mine[k] !== base[k] ? mine[k] : base && theirs[k] !== base[k] ? theirs[k] : mineNewer ? mine[k] : theirs[k]);
  const project = pick('project');
  return { title: pick('title'), folder: pick('folder'), ...(project ? { project } : {}), ...marks({ star: pick('star'), kept: pick('kept') }), items: mergeItems(base && base.items, mine.items, theirs.items, mineNewer),
    ...saidOf({ said: mergeSaid(base && base.said, mine.said, theirs.said, (b, m, t) => mergeValues(b, m, t, mineNewer).result) }) };
}

// ---------- what's synced, and how ----------

const clone = (v) => JSON.parse(JSON.stringify(v));
/** All of a document but when it was last changed (that's kept beside it). */
function docContent(n) { const { updated, ...rest } = n; return clone(rest); }
const KINDS = {
  line: {                       // a journal day, a page: lines
    dir: 'notes', content,
    unpack: (d) => ({ title: d.title || '', folder: d.folder || '', ...(d.project ? { project: String(d.project) } : {}), ...marks(d), items: (d.items || []).map((x) => ({ id: String(x.id), text: String(x.text || ''), indent: x.indent | 0 })), ...saidOf(d) }),
    pack: (n, c, files) => ({ v: 1, type: n.type, ...(n.day ? { day: n.day } : {}), id: n.id, ...c, created: n.created, updated: n.updated, ...(files ? { files } : {}) }),
    written: (n) => (n.items || []).some((x) => x.text.trim()) || !!(n.type === 'page' && (n.kept || n.star) && (n.title || '').trim()),
    merge(base, mine, theirs, newer) {
      const result = merge(base, mine, theirs, newer);
      if (!result.items.length) result.items = theirs.items.length ? theirs.items : mine.items;
      return { result, lost: false };
    },
  },
  doc: {                        // everything else: minutes, agendas, site notes…
    dir: 'documents', content: docContent,
    unpack: (d, key) => (d.note && d.note.id === key.slice(4) && Array.isArray(d.note.blocks) ? docContent(d.note) : null),
    pack: (n, c, files) => ({ v: 1, updated: n.updated, note: c, files }),
    written: (n) => !!((n.title || '').trim() || n.meeting || n.clue || (n.blocks || []).some((b) => b.type !== 'text' || (b.text || '').trim())),
    merge(base, mine, theirs, newer) { const r = mergeDocs(base, mine, theirs, newer); return { ...r, result: hooks.tidy(r.result, theirs) }; },
  },
  settings: {                   // whose notebook it is, folders, projects and their people
    dir: 'documents', content: () => hooks.settings(),
    unpack: (d) => (d.settings && typeof d.settings === 'object' ? d.settings : null),
    pack: (n, c) => ({ v: 1, settings: c }),
    written: () => true,
    merge: (base, mine, theirs) => ({ ...mergeValues(base, mine, theirs, false), lost: false }),
  },
};
const kindOf = (key) => (key === 'settings' ? KINDS.settings : key.startsWith('doc-') ? KINDS.doc : /^(day|page)-/.test(key) ? KINDS.line : null);
const SETTINGS = { id: 'settings' };

// what was last synced: of each document { key, etag, base, files }, of each photo or file { key: 'm:<id>', v, up } (up: sent from here, and its document doesn't say so yet)
let states = null;
const known = new Map();                 // each photo or file a synced document has: id → { name, type, size, v… }
function learn(files) { for (const [id, f] of Object.entries(files || {})) { const k = known.get(id); if (k && (f.at || 0) < (k.at || 0)) continue; if (k && k.v !== f.v) checked.delete(id); known.set(id, f); } }
let loading = null;
function loadStates() {
  if (states) return Promise.resolve();
  loading = loading || syncStore.all().then((l) => { states = new Map(l.map((s) => [s.key, s])); known.clear(); for (const s of l) learn(s.files); }).finally(() => { loading = null; });
  return loading;
}
/** Kept as it is now: a copy, apart from the open note. */
function setState(s) { s = clone(s); states.set(s.key, s); learn(s.files); return syncStore.put(s); }
function dropState(key) { states.delete(key); return syncStore.delete(key); }
function forgetStates() { states = null; known.clear(); checked.clear(); seen.clear(); touched.clear(); return syncStore.clear(); }

// ---------- syncing ----------

let hooks = null, running = null, again = false, status = { state: 'off' };
const listeners = new Set();
export const onStatus = (fn) => { listeners.add(fn); fn(status); };
const setStatus = (s) => { status = { files: status.files || 0, ...s, last: load('msLast') || 0 }; for (const fn of listeners) fn(status); };
export const lastSync = () => load('msLast') || 0;

const touched = new Map();               // changed here since last synced: key → how many times
const seen = new Set();                  // compared with what was synced, since Notesmith opened
/** A document was saved here. */
export function changed(key) { if (key) touched.set(key, (touched.get(key) || 0) + 1); }

/**
 * hooks: ready() (the notes are loaded: until then nothing is synced, or a notebook that couldn't be read would
 * look like one with everything deleted); notes(); keyOf(n); apply(key, data, n, result) (put what's synced into
 * a note, making it if need be; returns it); drop(n) (it was deleted on the other device); busy(n) (being
 * written in now: later); tidy(doc, theirs) (after a merge); settings() and setSettings(s); filesOf(n) (the ids
 * of its photos and files); fileOf(rec) (a linked file, read); got(id) (a photo or file came); kept(doc) (an older
 * version was put aside).
 */
export function initSync(h) {
  hooks = h;
  media.fetcher = (id) => (signedIn() ? fetchFile(id) : null);
  media.onput = (id) => { if (!quiet.has(id)) { checked.delete(id); for (const n of hooks.notes()) if (hooks.filesOf(n).includes(id)) changed(hooks.keyOf(n)); hooks.soon(); } };
  setStatus({ state: signedIn() ? 'idle' : needsSignInAgain() ? 'signin' : 'off' });
}

/** Sync now (again, if a sync is already going). Resolves when the documents are done; photos and files go on after. */
export function syncNow() {
  if (!signedIn() || !hooks || !hooks.ready()) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    let turns = 0;
    do {
      again = false;
      setStatus({ state: 'syncing' });
      try {
        const n = await syncOnce();
        store('msLast', Date.now());
        setStatus({ state: 'idle', changed: n });
      } catch (e) {
        setStatus({ state: e.code === 'signin' ? (needsSignInAgain() ? 'signin' : 'off') : signedIn() ? 'error' : 'off', error: e.message });
        return;
      }
    } while (again && ++turns < 5);
    syncFiles();
  })().finally(() => { running = null; });
  return running;
}
/** Do `fn` with each, `k` at a time; the first thing to go wrong stops it. */
async function pool(list, k, fn) {
  let i = 0, bad = null;
  await Promise.all(Array.from({ length: Math.min(k, list.length) }, async () => { while (i < list.length && !bad) { const x = list[i++]; try { await fn(x); } catch (e) { bad = bad || e; } } }));
  if (bad) throw bad;
}
/** Many at once, and most of them: something's wrong (not someone deleting a few). */
const tooMany = (k, of) => k >= 10 && k > of / 2;

async function syncOnce() {
  await loadStates();
  const me = who();
  if (me && load('msWho') && load('msWho') !== me) { await forgetStates(); await loadStates(); }     // another account: from the start
  if (me) store('msWho', me);
  const remote = new Map(), C = cloud();
  await C.begin();
  await Promise.all(FOLDERS.map(async (dir) => {
    const files = await C.list(dir);
    // the folder's gone (or was never there): what's here goes back up, and nothing here is deleted for it
    if (!files) { for (const key of [...states.keys()]) { const k = kindOf(key); if (k && k.dir === dir) await dropState(key); } return; }
    for (const [name, it] of files) { const key = name.replace(/\.json$/, ''), k = kindOf(key); if (/\.json$/.test(name) && k && k.dir === dir) remote.set(key, it); }
  }));
  // one that was synced and isn't on the list: is it really gone? (a list can be a moment behind)
  await pool([...states.keys()].filter((key) => kindOf(key) && !remote.has(key)), 4, async (key) => { const it = await C.still(kindOf(key).dir, key + '.json', states.get(key).id); if (it) remote.set(key, it); });
  const local = new Map([['settings', SETTINGS]]);
  for (const n of hooks.notes()) { const key = hooks.keyOf(n); if (key && !local.has(key)) local.set(key, n); }
  const now = (key) => (key === 'settings' ? SETTINGS : hooks.notes().find((n) => hooks.keyOf(n) === key));
  const busy = (n) => n !== SETTINGS && hooks.busy(n);
  let count = 0, done = 0, total = 0;
  const step = () => { done++; if (total > 3) setStatus({ state: 'syncing', done, total }); };

  /** This device's version, sent up if it changed since the last sync. */
  const push = async (key, n, etag) => {
    const st = states.get(key), k = kindOf(key), tick = touched.get(key);
    if (k === KINDS.doc && st && seen.has(key) && !tick) return;
    if (k === KINDS.line && hooks.busy(n)) return;
    const files = await filesFor(k, n), c = k.content(n);
    if (!(st && same(c, st.base) && same(files, st.files))) {
      const it = await C.put(k.dir, key + '.json', JSON.stringify(k.pack(n, c, files)), etag);
      if (!it) { again = true; return; }           // changed there meanwhile: once more, with that
      if (it.over) { await pull(key, { ...it, rev: it.over }, c); return; }        // another device's, sent at the same moment: it's under this one
      await setState({ key, id: it.id, etag: it.eTag, base: c, ...(files ? { files } : {}) });
      for (const [id, f] of Object.entries(files || {})) { const m = states.get('m:' + id); if (m && m.up && m.v === f.v) await setState({ key: m.key, v: m.v }); }
    }
    seen.add(key);
    if (touched.get(key) === tick) touched.delete(key);
  };
  /** `sent`: this device's version just went on top of the one being read. */
  const pull = async (key, item, sent = null) => {
    const k = kindOf(key), data = await download(item), theirs = data.v > 1 ? null : k.unpack(data, key);
    if (!theirs) return;                           // from a newer Notesmith, or not one of its files
    let n = now(key);
    if (n && busy(n) && !sent) { hooks.soon(6000); return; }
    const st = states.get(key), mine = n && k.content(n);
    let result = theirs, lost = false;
    if (n && (st || k.written(n))) ({ result, lost } = k.merge(st ? st.base : null, mine, theirs, (n.updated || '') > (data.updated || '')));
    if (lost) await keepOlder((n.updated || '') > (data.updated || '') ? theirs : mine);
    if (lost && !same(k.content(n), mine)) { again = true; return; }        // written in just then
    if (n === SETTINGS) { if (!same(mine, result)) { hooks.setSettings(result); count++; } } else if (!n || !same(mine, result)) { n = hooks.apply(key, data, n, result); count++; }
    await setState({ key, id: item.id, etag: item.eTag, base: sent || theirs, ...(k === KINDS.doc ? { files: data.files || {} } : data.files ? { files: data.files } : {}) });
    if (!same(result, sent || theirs)) { changed(key); await push(key, n, item.eTag); }
  };
  /** Two files for one document (made on two devices at the same moment): the second is put into the first. */
  const fold = async (key, x) => {
    const k = kindOf(key), data = await download(x), theirs = data.v > 1 ? null : k.unpack(data, key), n = now(key);
    if (!theirs || !n) return;
    if (busy(n)) { hooks.soon(6000); return; }
    const mine = k.content(n), newer = (n.updated || '') > (data.updated || ''), { result, lost } = k.merge(null, mine, theirs, newer);
    if (lost) await keepOlder(newer ? theirs : mine);
    learn(data.files);
    if (!same(mine, result)) { if (n === SETTINGS) hooks.setSettings(result); else hooks.apply(key, data, n, result); count++; }
    changed(key);
    await C.remove(k.dir, key + '.json', x.eTag, x.id);
    again = true;
  };

  const gone = [], news = [];
  for (const [key, item] of remote) {
    const st = states.get(key), n = local.get(key);
    if (!st || st.etag !== item.eTag) { if (!(n && busy(n))) news.push([key, item]); else hooks.soon(6000); }
    else if (!n) gone.push([key, item]);           // deleted here
  }
  const drops = [], ups = [];
  for (const [key, n] of local) {
    const st = states.get(key), item = remote.get(key), k = kindOf(key);
    if (item) { if (st && st.etag === item.eTag && !(k === KINDS.doc && seen.has(key) && !touched.has(key))) ups.push([key, n, item.eTag]); continue; }
    if (busy(n)) continue;
    if (st && n !== SETTINGS && same(k.content(n), st.base)) { drops.push([key, n]); continue; }      // deleted on the other device
    if (st) await dropState(key);
    if (!k.written(n)) continue;                   // an empty day, a blank page: nothing to keep
    if (!st && n !== SETTINGS && hooks.mergeDup(n)) { count++; again = true; continue; }      // the same page, made on both
    ups.push([key, n, null]);
  }
  const all = [...states.keys()].filter(kindOf).length;
  if (tooMany(gone.length, all)) { for (const [key] of gone) await dropState(key); again = true; gone.length = 0; }      // brought back here, not deleted there
  if (tooMany(drops.length, all)) { for (const [key, n] of drops) { await dropState(key); ups.push([key, n, null]); } drops.length = 0; }
  for (const [key, item] of gone) if (await C.remove(kindOf(key).dir, key + '.json', item.eTag, item.id)) await dropState(key);
  for (const [key, n] of drops) { hooks.drop(n); await dropState(key); count++; }
  const when = (it) => it.lastModifiedDateTime || '';
  news.sort((a, b) => (when(a[1]) < when(b[1]) ? 1 : -1));                      // the latest first
  const fresh = ups.filter((u) => !states.get(u[0]));
  total = news.length + fresh.length;
  await pool(news, 4, async ([key, item]) => { await pull(key, item); step(); });
  await pool(ups, 4, async (u) => { const is = !states.get(u[0]); if (now(u[0]) === u[1]) await push(...u); if (is) step(); });
  for (const [key, item] of remote) for (const x of item.extra || []) await fold(key, x);
  for (const key of states.keys()) if (kindOf(key) && !remote.has(key) && !local.has(key) && !now(key)) await dropState(key);
  return count;
}

/** The side that lost out where both changed the same thing: put aside, as a small backup (sent up with the files). */
async function keepOlder(note) {
  const id = 'n' + random(12), title = String(note.title || 'Untitled').trim() || 'Untitled';
  await setState({ key: 'older:' + id, title, text: JSON.stringify({ app: 'Notesmith', format: 1, exported: new Date().toISOString(), notes: [{ ...note, id, title: title + ' (older copy)', updated: new Date().toISOString() }] }) });
  hooks.kept(note);
}

// ---------- deleted, and brought back ----------

/** Documents and pages in the bin of the person's Drive, the newest of each, latest first: [{ key, data, doc, updated }]. null: it can't be looked in from here (OneDrive's). */
export async function deletedNotes() {
  const C = cloud();
  if (!signedIn() || !C.bin) return null;
  while (running) await running;
  const have = new Set(hooks.notes().map(hooks.keyOf)), newest = new Map(), bin = new Map(), out = [];
  for (const it of await C.bin()) {
    const was = bin.get(it.name);
    if (!was || (was.lastModifiedDateTime || '') < (it.lastModifiedDateTime || '')) bin.set(it.name, it);
  }
  for (const [name, it] of bin) { const m = /^((?:doc|page)-.+)\.json$/.exec(name); if (m && !have.has(m[1])) newest.set(m[1], it); }
  const list = [...newest].sort((a, b) => ((a[1].lastModifiedDateTime || '') < (b[1].lastModifiedDateTime || '') ? 1 : -1)).slice(0, 200);
  await pool(list, 4, async ([key, it]) => {
    const data = await download(it).catch((e) => { if (e.code === 'net' || e.code === 'signin') throw e; return null; }), k = kindOf(key), doc = data && !(data.v > 1) ? k.unpack(data, key) : null;
    if (doc && k.written(doc)) out.push({ key, data, doc, bin, updated: data.updated || '' });
  });
  return out.sort((a, b) => (a.updated < b.updated ? 1 : -1));
}
/** One of those, in the notebook again, with its photos and files (sent up again with the next sync). `change` is done to it first. Returns it. */
export async function bringBack({ key, data, doc, bin }, change = () => {}) {
  const C = cloud();
  learn(data.files);
  for (const [id, f] of Object.entries(data.files || {})) {
    const it = bin.get(nameOf(id, f));
    if (!it || await media.meta(id) || await C.find('files', nameOf(id, f))) continue;      // (here, or still there: it comes by itself)
    const rec = { id, name: f.name, type: f.type, size: f.size, thumb: null };
    for (const k of ['kind', 'w', 'h', 'added', 'taken', 'modified', 'linked', 'marks']) if (f[k]) rec[k] = f[k];
    rec.blob = new Blob([(await C.get(it, true)).blob], { type: f.type || 'application/octet-stream' });
    await dropState('m:' + id);
    await media.put(rec);
  }
  const have = hooks.notes().find((n) => hooks.keyOf(n) === key);
  if (have) return have;                           // come back meanwhile
  change(doc);
  const n = hooks.apply(key, data, null, doc);
  changed(key);
  return n;
}

// ---------- photos and files ----------

export const FILE_MAX = 100 * 1024 * 1024;
const RECENT = 60 * 864e5, LOOK = 5 * 60 * 1000;
const checked = new Map();               // looked at, and the same as there: id → when
const quiet = new Set();                 // being put here from there (not a change made here)
const version = (rec) => `${rec.size || (rec.blob ? rec.blob.size : 0)}-${rec.kind === 'file' ? Math.round(rec.modified || 0) : 0}`;
const extOf = (f) => { const m = /\.([a-z0-9]{1,8})$/i.exec(f.name || ''); return m ? m[1].toLowerCase() : f.kind === 'file' ? 'bin' : 'jpg'; };
const nameOf = (id, f) => `${id}.${extOf(f)}`;
/** What another device needs to know of a photo or file. */
function about(rec) {
  const o = { v: version(rec), at: Date.now(), name: rec.name || '', type: rec.type || '', size: rec.size || (rec.blob ? rec.blob.size : 0) };
  for (const k of ['kind', 'w', 'h', 'added', 'taken', 'modified', 'path', 'marks']) if (rec[k]) o[k] = rec[k];
  if (o.marks && JSON.stringify(o.marks).length > 60000) delete o.marks;              // (a lot of drawing: it can be drawn on again, not changed)
  if (rec.path || rec.handle || rec.linked) o.linked = true;
  return o;
}
/** A document's photos and files: as they are there, but the ones that are new or changed here. */
async function aboutFiles(n) {
  const out = {};
  for (const id of hooks.filesOf(n)) {
    const have = known.get(id), ok = states.get('m:' + id), rec = have && ok && !ok.up && checked.has(id) ? null : await media.meta(id);
    if (rec && !(have && (have.v === version(rec) || (ok && !ok.up && ok.v === version(rec))))) out[id] = about(rec);
    else if (have) out[id] = have;
  }
  return out;
}
/** With a document, always; with a day or page, if it has any (recordings). */
async function filesFor(k, n) {
  if (k === KINDS.settings) return undefined;
  const files = await aboutFiles(n);
  return k === KINDS.doc || Object.keys(files).length ? files : undefined;
}

const getting = new Map();
/** A photo or file from there, kept on this device. null: it isn't there (yet), or there's no connection. */
function fetchFile(id, item = null) {
  if (!getting.has(id)) getting.set(id, fetchOne(id, item).catch((e) => { if (item) throw e; return null; }).finally(() => getting.delete(id)));
  return getting.get(id);
}
async function fetchOne(id, item) {
  await loadStates();
  const f = known.get(id);
  if (!f || f.size > FILE_MAX) return null;
  const rec = { id, name: f.name, type: f.type, size: f.size, thumb: null };
  for (const k of ['kind', 'w', 'h', 'added', 'taken', 'modified', 'marks']) if (f[k]) rec[k] = f[k];
  if (f.path && hooks.isHere && await hooks.isHere(f)) rec.path = f.path;                  // the computer it's linked on: the file itself
  else {
    if (!item) {
      item = await cloud().find('files', nameOf(id, f));
      if (!item) return null;
    }
    if (item.size !== undefined && f.size && item.size !== f.size) return null;            // a newer one is on its way there
    rec.blob = new Blob([(await cloud().get(item, true)).blob], { type: f.type || 'application/octet-stream' });
    if (f.linked) rec.linked = true;
  }
  quiet.add(id);
  try { await media.put(rec); } finally { quiet.delete(id); }
  await setState({ key: 'm:' + id, v: f.v });
  checked.set(id, Date.now());
  return rec;
}

let filing = null, refile = false;
/** Photos and files, up and down, in the background. */
export function syncFiles() {
  if (filing) { refile = true; return filing; }
  filing = (async () => { do { refile = false; await filesOnce(); } while (refile && signedIn()); })()
    .then(() => setStatus({ ...status, files: 0, filesError: '' }), (e) => setStatus({ ...status, files: 0, filesError: /quota/i.test(e && e.name) ? 'this device is full' : e.message || 'try again' }))
    .finally(() => { filing = null; });
  return filing;
}
async function filesOnce() {
  if (!signedIn()) return;
  await loadStates();
  const ups = [], downs = [], had = new Set();
  const docs = hooks.notes().filter((n) => [KINDS.doc, KINDS.line].includes(kindOf(hooks.keyOf(n) || ''))).sort((a, b) => ((a.updated || '') < (b.updated || '') ? 1 : -1));
  for (const n of docs) for (const id of hooks.filesOf(n)) {
    if (had.has(id)) continue;
    had.add(id);
    const t = checked.get(id);
    if (t && (!D || Date.now() - t < LOOK)) continue;
    let rec = await media.meta(id);
    const f = known.get(id), ok = states.get('m:' + id);
    const recent = Date.now() - (Date.parse(n.updated) || 0) < RECENT;
    if (!rec) { if (f && f.size <= FILE_MAX && recent) downs.push([id, f]); continue; }
    if (rec.path && D) {                           // a linked file: saved again since?
      const st = await D.stat(rec.path);
      if (!st.error && (st.size !== rec.size || Math.round(st.mtime) !== Math.round(rec.modified || 0))) { Object.assign(rec, { size: st.size, modified: st.mtime }); await media.put(rec); }
    }
    const v = version(rec);
    if (ok && ok.v === v) { if (f && f.v !== v && !ok.up && !rec.path && !rec.handle && f.size <= FILE_MAX && !touched.has(hooks.keyOf(n))) downs.push([id, f]); else checked.set(id, Date.now()); continue; }
    if (rec.size > FILE_MAX) { checked.set(id, Date.now()); continue; }
    ups.push([id, rec, v]);
  }
  const older = [...states.values()].filter((s) => s.key.startsWith('older:'));
  let left = ups.length + downs.length;
  const say = () => setStatus({ ...status, files: left });
  if (left) say();
  const C = cloud(), there = left ? (await C.list('files')) || new Map() : null;
  await pool(older, 1, async (s) => {
    const d = new Date(JSON.parse(s.text).exported), z = (x) => String(x).padStart(2, '0');
    const name = `${s.title.replace(/[\\/:*?"<>|#%\x00-\x1f]+/g, '-').slice(0, 80)} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.json`;
    await C.put('older copies', name, s.text, '');
    await dropState(s.key);
  });
  await pool(downs, 3, async ([id, f]) => {
    const item = there.get(nameOf(id, f));
    if (item && await fetchFile(id, item)) hooks.got(id);
    left--; say();
  });
  await pool(ups, 2, async ([id, rec, v]) => {
    const name = nameOf(id, rec), is = there.get(name), ok = states.get('m:' + id);
    if (!(is && !ok && rec.kind !== 'file' && is.size === rec.size)) {        // (a photo already there: the same one)
      const body = rec.blob || await hooks.fileOf(rec);
      if (!body) { checked.set(id, Date.now()); left--; say(); return; }      // it can't be read now
      await C.put('files', name, body, '', rec.type || 'application/octet-stream');
    }
    const f = known.get(id), told = f && f.v === v;
    await setState({ key: 'm:' + id, v, ...(told ? {} : { up: true }) });
    if (!told) { for (const n of hooks.notes()) if (hooks.filesOf(n).includes(id)) changed(hooks.keyOf(n)); hooks.soon(); }      // the other devices are told by its documents
    checked.set(id, Date.now());
    left--; say();
  });
}
/** Every photo and file is up and down, for now (tests). */
export const filesDone = async () => { while (running || filing) { await running; await filing; } };
