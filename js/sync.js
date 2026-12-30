// Syncing through OneDrive (a personal Microsoft account), so the notebook is the same on the computer, the
// tablet and the phone. There's no Notesmith server: each device talks to Microsoft directly.
//
// Sign-in: OAuth 2 with PKCE. In the browser (and the iPad app) the page goes to Microsoft and comes back with
// a code; in the Windows program, the computer's browser opens and comes back to the program. Microsoft gives
// a token for OneDrive's app folder only (Apps/Notesmith): Notesmith can't see anything else in OneDrive.
//
// In Apps/Notesmith:
//   notes/       a file per journal day and page: day-2026-12-09.json, page-<id>.json
//   documents/   a file per document (minutes, agendas, notes…): doc-<id>.json; and settings.json
//   files/       the photos and attached files: <id>.jpg, <id>.pdf…
//   older copies/  a version that lost out where two devices changed the same thing (Restore from a backup reads it)
// For each file, what it held when last synced is kept here, so both devices' changes are put together.
// Documents go first, photos and files after them, in the background.

import { syncStore, media } from './db.js';
import { mergeDocs, mergeValues, canon } from './merge.js';

/** The app's ID from its registration with Microsoft (portal.azure.com › App registrations). Not a secret. */
export const BUILT_IN_CLIENT_ID = '';
const SCOPE = 'openid profile offline_access Files.ReadWrite.AppFolder';
const D = window.notesmithDesktop || null;
const ends = () => {
  let o = null;
  try { o = JSON.parse(localStorage.getItem('msEndpoints') || 'null'); } catch { /* none */ }   // tests: a stand-in for Microsoft
  const local = (u) => typeof u === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u);     // only ever this computer
  return { auth: o && local(o.auth) ? o.auth : 'https://login.microsoftonline.com/consumers/oauth2/v2.0', graph: o && local(o.graph) ? o.graph : 'https://graph.microsoft.com/v1.0' };
};
export const clientId = () => (localStorage.getItem('msClientId') || '').trim() || BUILT_IN_CLIENT_ID;
const redirectURI = () => new URL('./', location.href).href.split(/[?#]/)[0];

// ---------- who's signed in ----------

const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
export const account = () => { const a = load('msAuth'); return a && a.refresh ? { name: a.name || '', email: a.email || '' } : null; };
export const signedIn = () => !!account();

function claims(idToken) {
  try { return JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; }
}
function keep(t) {
  const a = load('msAuth') || {};
  const c = t.id_token ? claims(t.id_token) : {};
  store('msAuth', {
    access: t.access_token, exp: Date.now() + ((t.expires_in || 3600) - 120) * 1000,
    refresh: t.refresh_token || a.refresh, who: c.oid || c.sub || a.who || '', name: c.name || a.name || '', email: c.preferred_username || c.email || a.email || '',
  });
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** Sign in. In the browser this leaves the page (it comes back signed in); in the program it waits. */
export async function signIn({ silent = false } = {}) {
  const id = clientId();
  if (!id) throw new Error('no-client');
  if (D && D.msSignIn) {                 // the program: the computer's own browser, back to the program
    const t = await D.msSignIn({ clientId: id, scope: SCOPE, auth: ends().auth });
    keep(t);
    return true;
  }
  const verifier = random(48), state = random(16);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  store('msPending', { verifier, state, hash: location.hash, silent });
  const q = new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: redirectURI(), scope: SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', response_mode: 'query', ...(silent ? { prompt: 'none' } : { prompt: 'select_account' }) });
  location.assign(`${ends().auth}/authorize?${q}`);
  return new Promise(() => {});        // the page is leaving
}

/** Back from Microsoft (the browser): finish signing in. Returns 'in', 'error: …', or null if this isn't a return. */
export async function finishSignIn() {
  const u = new URL(location.href), p = load('msPending');
  const code = u.searchParams.get('code'), err = u.searchParams.get('error'), state = u.searchParams.get('state');
  if (!code && !err) return null;
  const back = (p && p.hash) || '';
  history.replaceState(null, '', u.pathname + back);
  store('msPending', null);
  if (!p || state !== p.state) return 'error: the sign-in didn’t match (try again)';
  if (err) return p.silent ? 'error: sign-in' : 'error: ' + (u.searchParams.get('error_description') || err).split('\n')[0];
  const t = await tokenCall({ grant_type: 'authorization_code', code, redirect_uri: redirectURI(), code_verifier: p.verifier });
  keep(t);
  return 'in';
}

async function tokenCall(params) {
  const body = new URLSearchParams({ client_id: clientId(), scope: SCOPE, ...params }).toString();
  const r = await http(`${ends().auth}/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = r.json || {};
  if (r.status !== 200 || !j.access_token) {
    const e = new Error(j.error_description || j.error || 'sign-in failed');
    e.code = j.error === 'invalid_grant' || j.error === 'interaction_required' ? 'signin' : 'net';
    throw e;
  }
  return j;
}

export function signOut() { store('msAuth', null); store('msLast', null); store('msWho', null); status = { state: 'off' }; setStatus(status); return forgetStates(); }

let refreshing = null;
async function token() {
  const a = load('msAuth');
  if (!a || !a.refresh) { const e = new Error('signed out'); e.code = 'signin'; throw e; }
  if (a.access && Date.now() < a.exp) return a.access;
  if (!refreshing) {
    refreshing = (D && D.msToken ? D.msToken({ clientId: clientId(), scope: SCOPE, refresh: a.refresh, auth: ends().auth }) : tokenCall({ grant_type: 'refresh_token', refresh_token: a.refresh }))
      .then((t) => { keep(t); return load('msAuth').access; })
      .catch((e) => { if (e.code === 'signin' || /invalid_grant|interaction_required/.test(e.message)) { const a2 = load('msAuth'); if (a2) { a2.refresh = ''; store('msAuth', { ...a2, expired: true }); } e.code = 'signin'; } throw e; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}
/** Signed in once, but Microsoft wants it done again (a day away from the iPad, say). */
export const needsSignInAgain = () => { const a = load('msAuth'); return !!(a && a.expired); };

/** A request: straight from the page, or (in the program) through the program. `bin`: a file is wanted → { status, json, text, blob, after }. */
async function http(url, { method = 'GET', headers = {}, body, bin = false } = {}) {
  let status, text = '', blob = null, after = 0;
  try {
    if (D && D.msFetch) {
      const r = await D.msFetch({ url, method, headers, bin, body: body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body });
      ({ status, text = '' } = r);
      after = +r.after || 0;
      if (r.data) blob = new Blob([r.data]);
    } else {
      const r = await fetch(url, { method, headers, body });
      status = r.status;
      after = +(r.headers.get('Retry-After') || 0);
      if (bin && r.ok) blob = await r.blob(); else text = await r.text();
    }
  } catch (e) {
    if (/Not a Microsoft address/.test(e && e.message)) throw e;
    const x = new Error('no connection to OneDrive');
    x.code = 'net';
    throw x;
  }
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status, text, json, blob, after };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function graph(path, opts = {}) {
  for (let k = 0; ; k++) {
    const t = await token();
    const r = await http(/^https?:/.test(path) ? path : ends().graph + path, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
    if (r.status === 401) { const a = load('msAuth'); if (a) { a.exp = 0; store('msAuth', a); } if (k < 1) continue; }      // the token ran out early: a new one
    else if ((r.status === 429 || r.status === 503 || r.status === 504) && k < 3) { await wait(Math.min(30, r.after || 2 ** k) * 1000); continue; }     // “slow down”
    return r;
  }
}

// ---------- the files in OneDrive ----------

const FOLDERS = ['notes', 'documents'];
const at = (dir, name = '') => `/me/drive/special/approot:/${encodeURIComponent(dir)}${name ? '/' + encodeURIComponent(name) : ''}`;
/** A folder's files: name → item. null: there's no such folder (nothing synced yet, or it was deleted in OneDrive). */
async function listFolder(dir) {
  const out = new Map();
  let next = `${at(dir)}:/children?$top=200`;
  while (next) {
    const r = await graph(next);
    if (r.status === 404) return null;
    if (r.status !== 200) throw httpError(r);
    for (const it of (r.json && r.json.value) || []) if (it.file) out.set(it.name, it);
    next = r.json['@odata.nextLink'] || null;
  }
  return out;
}
/** What a file holds: from its own address, which wants no sign-in (and refuses one), or through Graph. */
async function getFile(item, bin = false) {
  const url = item['@microsoft.graph.downloadUrl'];
  let r = null;
  if (url) { try { r = await http(url, { bin }); } catch (e) { if (!D) throw e; } }
  if (!r || (r.status !== 200 && D)) r = await graph(`/me/drive/items/${item.id}/content`, { bin });
  if (r.status !== 200) throw httpError(r);
  return r;
}
async function download(item) {
  const r = await getFile(item);
  if (!r.json) throw new Error('a file in OneDrive can’t be read');
  return r.json;
}
/** Put a file there; its new version, or null if it changed there meanwhile (or, with no `etag`, is there already). */
async function upload(dir, name, body, etag, type = 'application/json') {
  const r = await graph(`${at(dir, name)}:/content${etag === null ? '?@microsoft.graph.conflictBehavior=fail' : ''}`, {
    method: 'PUT', headers: { 'Content-Type': type, ...(etag ? { 'If-Match': etag } : {}) }, body,
  });
  if (r.status === 412 || (r.status === 409 && etag === null)) return null;
  if (r.status !== 200 && r.status !== 201) throw httpError(r);
  return r.json.eTag;
}
async function remove(dir, name, etag) {
  const r = await graph(at(dir, name), { method: 'DELETE', headers: etag ? { 'If-Match': etag } : {} });
  return r.status === 204 || r.status === 404;
}
function httpError(r) {
  const e = new Error(r.status === 507 ? 'your OneDrive is full' : (r.json && r.json.error && (r.json.error.message || r.json.error.code)) || `OneDrive answered ${r.status}`);
  e.code = r.status === 401 ? 'signin' : 'net';
  return e;
}

export { mergeDocs };

// ---------- merging ----------

/** What's synced of a journal day or a page. */
export function content(n) {
  return { title: n.title || '', folder: n.folder || '', items: (n.items || []).map((x) => ({ id: x.id, text: x.text, indent: x.indent | 0 })) };
}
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
  return { title: pick('title'), folder: pick('folder'), items: mergeItems(base && base.items, mine.items, theirs.items, mineNewer) };
}

// ---------- what's synced, and how ----------

const clone = (v) => JSON.parse(JSON.stringify(v));
/** All of a document but when it was last changed (that's kept beside it). */
function docContent(n) { const { updated, ...rest } = n; return clone(rest); }
const KINDS = {
  line: {                       // a journal day, a page: lines
    dir: 'notes', content,
    unpack: (d) => ({ title: d.title || '', folder: d.folder || '', items: (d.items || []).map((x) => ({ id: String(x.id), text: String(x.text || ''), indent: x.indent | 0 })) }),
    pack: (n, c) => ({ v: 1, type: n.type, ...(n.day ? { day: n.day } : {}), id: n.id, ...c, created: n.created, updated: n.updated }),
    written: (n) => (n.items || []).some((x) => x.text.trim()),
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
const known = new Map();                 // each photo or file a document in OneDrive has: id → { name, type, size, v… }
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
  const me = (load('msAuth') || {}).who || '';
  if (me && load('msWho') && load('msWho') !== me) { await forgetStates(); await loadStates(); }     // another account: from the start
  if (me) store('msWho', me);
  const remote = new Map();
  await Promise.all(FOLDERS.map(async (dir) => {
    const files = await listFolder(dir);
    // the folder's gone (or was never there): what's here goes back up, and nothing here is deleted for it
    if (!files) { for (const key of [...states.keys()]) { const k = kindOf(key); if (k && k.dir === dir) await dropState(key); } return; }
    for (const [name, it] of files) { const key = name.replace(/\.json$/, ''), k = kindOf(key); if (/\.json$/.test(name) && k && k.dir === dir) remote.set(key, it); }
  }));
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
    const files = k === KINDS.doc ? await aboutFiles(n) : undefined, c = k.content(n);
    if (!(st && same(c, st.base) && same(files, st.files))) {
      const et = await upload(k.dir, key + '.json', JSON.stringify(k.pack(n, c, files)), etag);
      if (!et) { again = true; return; }           // changed there meanwhile: once more, with that
      await setState({ key, etag: et, base: c, ...(files ? { files } : {}) });
      for (const [id, f] of Object.entries(files || {})) { const m = states.get('m:' + id); if (m && m.up && m.v === f.v) await setState({ key: m.key, v: m.v }); }
    }
    seen.add(key);
    if (touched.get(key) === tick) touched.delete(key);
  };
  const pull = async (key, item) => {
    const k = kindOf(key), data = await download(item), theirs = data.v > 1 ? null : k.unpack(data, key);
    if (!theirs) return;                           // from a newer Notesmith, or not one of its files
    let n = now(key);
    if (n && busy(n)) { hooks.soon(6000); return; }
    const st = states.get(key), mine = n && k.content(n);
    let result = theirs, lost = false;
    if (n && (st || k.written(n))) ({ result, lost } = k.merge(st ? st.base : null, mine, theirs, (n.updated || '') > (data.updated || '')));
    if (lost) await keepOlder((n.updated || '') > (data.updated || '') ? theirs : mine);
    if (lost && !same(k.content(n), mine)) { again = true; return; }        // written in just then
    if (n === SETTINGS) { if (!same(mine, result)) { hooks.setSettings(result); count++; } } else if (!n || !same(mine, result)) { n = hooks.apply(key, data, n, result); count++; }
    await setState({ key, etag: item.eTag, base: theirs, ...(k === KINDS.doc ? { files: data.files || {} } : {}) });
    if (!same(result, theirs)) { changed(key); await push(key, n, item.eTag); }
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
  for (const [key, item] of gone) if (await remove(kindOf(key).dir, key + '.json', item.eTag)) await dropState(key);
  for (const [key, n] of drops) { hooks.drop(n); await dropState(key); count++; }
  const when = (it) => it.lastModifiedDateTime || '';
  news.sort((a, b) => (when(a[1]) < when(b[1]) ? 1 : -1));                      // the latest first
  const fresh = ups.filter((u) => !states.get(u[0]));
  total = news.length + fresh.length;
  await pool(news, 4, async ([key, item]) => { await pull(key, item); step(); });
  await pool(ups, 4, async (u) => { const is = !states.get(u[0]); if (now(u[0]) === u[1]) await push(...u); if (is) step(); });
  for (const key of states.keys()) if (kindOf(key) && !remote.has(key) && !local.has(key) && !now(key)) await dropState(key);
  return count;
}

/** The side that lost out where both changed the same thing: put aside, as a small backup (sent up with the files). */
async function keepOlder(note) {
  const id = 'n' + random(12), title = String(note.title || 'Untitled').trim() || 'Untitled';
  await setState({ key: 'older:' + id, title, text: JSON.stringify({ app: 'Notesmith', format: 1, exported: new Date().toISOString(), notes: [{ ...note, id, title: title + ' (older copy)', updated: new Date().toISOString() }] }) });
  hooks.kept(note);
}

// ---------- photos and files ----------

export const FILE_MAX = 100 * 1024 * 1024;
const RECENT = 60 * 864e5, LOOK = 5 * 60 * 1000;
const checked = new Map();               // looked at, and the same as in OneDrive: id → when
const quiet = new Set();                 // being put here from OneDrive (not a change made here)
const version = (rec) => `${rec.size || (rec.blob ? rec.blob.size : 0)}-${rec.kind === 'file' ? Math.round(rec.modified || 0) : 0}`;
const extOf = (f) => { const m = /\.([a-z0-9]{1,8})$/i.exec(f.name || ''); return m ? m[1].toLowerCase() : f.kind === 'file' ? 'bin' : 'jpg'; };
const nameOf = (id, f) => `${id}.${extOf(f)}`;
/** What another device needs to know of a photo or file. */
function about(rec) {
  const o = { v: version(rec), at: Date.now(), name: rec.name || '', type: rec.type || '', size: rec.size || (rec.blob ? rec.blob.size : 0) };
  for (const k of ['kind', 'w', 'h', 'added', 'taken', 'modified', 'path']) if (rec[k]) o[k] = rec[k];
  if (rec.path || rec.handle || rec.linked) o.linked = true;
  return o;
}
/** A document's photos and files: as OneDrive has them, but the ones that are new or changed here. */
async function aboutFiles(n) {
  const out = {};
  for (const id of hooks.filesOf(n)) {
    const have = known.get(id), ok = states.get('m:' + id), rec = have && ok && !ok.up && checked.has(id) ? null : await media.meta(id);
    if (rec && !(have && (have.v === version(rec) || (ok && !ok.up && ok.v === version(rec))))) out[id] = about(rec);
    else if (have) out[id] = have;
  }
  return out;
}

const getting = new Map();
/** A photo or file from OneDrive, kept on this device. null: it isn't there (yet), or there's no connection. */
function fetchFile(id, item = null) {
  if (!getting.has(id)) getting.set(id, fetchOne(id, item).catch((e) => { if (item) throw e; return null; }).finally(() => getting.delete(id)));
  return getting.get(id);
}
async function fetchOne(id, item) {
  await loadStates();
  const f = known.get(id);
  if (!f || f.size > FILE_MAX) return null;
  const rec = { id, name: f.name, type: f.type, size: f.size, thumb: null };
  for (const k of ['kind', 'w', 'h', 'added', 'taken', 'modified']) if (f[k]) rec[k] = f[k];
  if (f.path && hooks.isHere && await hooks.isHere(f)) rec.path = f.path;                  // the computer it's linked on: the file itself
  else {
    if (!item) {
      const r = await graph(at('files', nameOf(id, f)));
      if (r.status === 404) return null;
      if (r.status !== 200) throw httpError(r);
      item = r.json;
    }
    if (item.size !== undefined && f.size && item.size !== f.size) return null;            // a newer one is on its way there
    rec.blob = new Blob([(await getFile(item, true)).blob], { type: f.type || 'application/octet-stream' });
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
  const docs = hooks.notes().filter((n) => kindOf(hooks.keyOf(n) || '') === KINDS.doc).sort((a, b) => ((a.updated || '') < (b.updated || '') ? 1 : -1));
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
  const there = left ? (await listFolder('files')) || new Map() : null;
  await pool(older, 1, async (s) => {
    const d = new Date(JSON.parse(s.text).exported), z = (x) => String(x).padStart(2, '0');
    const name = `${s.title.replace(/[\\/:*?"<>|#%\x00-\x1f]+/g, '-').slice(0, 80)} ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}.${z(d.getSeconds())}.json`;
    await upload('older copies', name, s.text, '');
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
      await upload('files', name, body, '', rec.type || 'application/octet-stream');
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
