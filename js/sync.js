// Syncing the journal and pages through OneDrive (a personal Microsoft account), so they're the same on the
// computer and the iPad. There's no Notesmith server: each device talks to Microsoft directly.
//
// Sign-in: OAuth 2 with PKCE. In the browser (and the iPad app) the page goes to Microsoft and comes back with
// a code; in the Windows program, the computer's browser opens and comes back to the program. Microsoft gives
// a token for OneDrive's app folder only (Apps/Notesmith): Notesmith can't see anything else in OneDrive.
//
// Each day and each page is a file in Apps/Notesmith/notes: day-2026-12-09.json, page-<id>.json. For each
// file, what it held when last synced is kept here, so both devices' changes are merged line by line.

import { syncStore } from './db.js';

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
    refresh: t.refresh_token || a.refresh, name: c.name || a.name || '', email: c.preferred_username || c.email || a.email || '',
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

export function signOut() { store('msAuth', null); store('msLast', null); return syncStore.clear(); }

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

/** A request: straight from the page, or (in the program) through the program. Returns { status, json, text, headers }. */
async function http(url, { method = 'GET', headers = {}, body } = {}) {
  if (D && D.msFetch) {
    const r = await D.msFetch({ url, method, headers, body });
    let json = null;
    try { json = r.text ? JSON.parse(r.text) : null; } catch { /* not JSON */ }
    return { status: r.status, text: r.text, json };
  }
  const r = await fetch(url, { method, headers, body });
  const text = await r.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: r.status, text, json };
}
async function graph(path, opts = {}) {
  const t = await token();
  const r = await http(/^https?:/.test(path) ? path : ends().graph + path, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
  if (r.status === 401) { const a = load('msAuth'); if (a) { a.exp = 0; store('msAuth', a); } }
  return r;
}

// ---------- the files ----------

const DIR = '/me/drive/special/approot:/notes';
const fileName = (key) => key + '.json';
async function listRemote() {
  const out = new Map();
  let next = `${DIR}:/children?$top=500`;
  while (next) {
    const r = await graph(next);
    if (r.status === 404) return out;               // nothing synced yet
    if (r.status !== 200) throw httpError(r);
    for (const it of (r.json && r.json.value) || []) if (it.file && /\.json$/.test(it.name)) out.set(it.name.replace(/\.json$/, ''), it);
    next = r.json['@odata.nextLink'] || null;
  }
  return out;
}
async function download(item) {
  const url = item['@microsoft.graph.downloadUrl'];
  const r = url ? await http(url) : await graph(`/me/drive/items/${item.id}/content`);
  if (r.status !== 200 || !r.json) throw httpError(r);
  return r.json;
}
async function upload(key, data, etag) {
  const r = await graph(`${DIR}/${encodeURIComponent(fileName(key))}:/content`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', ...(etag ? { 'If-Match': etag } : {}) }, body: JSON.stringify(data),
  });
  if (r.status === 412) return null;                // changed meanwhile: next time round
  if (r.status !== 200 && r.status !== 201) throw httpError(r);
  return r.json.eTag;
}
async function remove(key, etag) {
  const r = await graph(`${DIR}/${encodeURIComponent(fileName(key))}`, { method: 'DELETE', headers: etag ? { 'If-Match': etag } : {} });
  return r.status === 204 || r.status === 404;
}
function httpError(r) {
  const e = new Error((r.json && r.json.error && (r.json.error.message || r.json.error.code)) || `OneDrive answered ${r.status}`);
  e.code = r.status === 401 ? 'signin' : 'net';
  return e;
}

// ---------- merging ----------

/** What's synced of a note. */
export function content(n) {
  return { title: n.title || '', folder: n.folder || '', items: (n.items || []).map((x) => ({ id: x.id, text: x.text, indent: x.indent | 0 })) };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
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

// ---------- syncing ----------

let hooks = null, running = null, again = false, status = { state: 'off' };
const listeners = new Set();
export const onStatus = (fn) => { listeners.add(fn); fn(status); };
const setStatus = (s) => { status = { ...s, last: s.last || (load('msLast') || 0) }; for (const fn of listeners) fn(status); };
export const lastSync = () => load('msLast') || 0;

/**
 * hooks: notes() (the outline notes), keyOf(n), apply(key, data, n) (put what's synced into a note, making it if
 * need be; returns it), drop(n) (it was deleted on the other device), busy(n) (being written in now: later).
 */
export function initSync(h) { hooks = h; setStatus({ state: signedIn() ? 'idle' : needsSignInAgain() ? 'signin' : 'off' }); }

/** Sync now (again, if a sync is already going). Resolves when done. */
export function syncNow() {
  if (!signedIn() || !hooks) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      setStatus({ state: 'syncing' });
      try {
        const n = await syncOnce();
        store('msLast', Date.now());
        setStatus({ state: 'idle', changed: n });
      } catch (e) {
        setStatus({ state: e.code === 'signin' ? 'signin' : 'error', error: e.message });
        break;
      }
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

async function syncOnce() {
  const remote = await listRemote();
  const states = new Map((await syncStore.all()).map((s) => [s.key, s]));
  const local = new Map();
  for (const n of hooks.notes()) { const k = hooks.keyOf(n); if (k && !local.has(k)) local.set(k, n); }
  let changed = 0;
  const written = (n) => (n.items || []).some((x) => x.text.trim());
  const meta = (n, c) => ({ v: 1, type: n.type, ...(n.day ? { day: n.day } : {}), id: n.id, ...c, created: n.created, updated: n.updated });

  for (const [key, item] of remote) {
    const st = states.get(key), n = local.get(key);
    if (st && st.etag === item.eTag) {               // not changed in OneDrive
      if (!n) { if (await remove(key, item.eTag)) await syncStore.delete(key); continue; }   // deleted here
      if (hooks.busy(n)) continue;
      const c = content(n);
      if (!same(c, st.base)) { const et = await upload(key, meta(n, c), item.eTag); if (et) await syncStore.put({ key, etag: et, base: c }); }
      continue;
    }
    if (n && hooks.busy(n)) continue;                // being written in: next time
    const data = await download(item);
    const theirs = { title: data.title || '', folder: data.folder || '', items: (data.items || []).map((x) => ({ id: String(x.id), text: String(x.text || ''), indent: x.indent | 0 })) };
    let result = theirs;
    if (n) {
      const mine = content(n);
      result = st || written(n) ? merge(st ? st.base : null, mine, theirs, (n.updated || '') > (data.updated || '')) : theirs;
      if (!result.items.length) result.items = theirs.items.length ? theirs.items : mine.items;
    }
    let target = n;
    if (!n || !same(content(n), result)) { target = hooks.apply(key, { ...data, ...result }, n); changed++; }
    let etag = item.eTag;
    if (!same(result, theirs)) etag = (await upload(key, meta(target, result), item.eTag)) || '';
    await syncStore.put({ key, etag, base: result });
  }
  for (const [key, n] of local) {
    if (remote.has(key) || hooks.busy(n)) continue;
    const st = states.get(key), c = content(n);
    if (st && same(c, st.base)) { hooks.drop(n); await syncStore.delete(key); changed++; continue; }   // deleted on the other device
    if (!written(n)) continue;                       // an empty day: nothing to keep
    if (!st && hooks.mergeDup && hooks.mergeDup(n)) { changed++; again = true; continue; }   // the same page, made on both
    const et = await upload(key, meta(n, c), null);
    if (et) await syncStore.put({ key, etag: et, base: c });
  }
  for (const key of states.keys()) if (!remote.has(key) && !local.has(key)) await syncStore.delete(key);
  return changed;
}
