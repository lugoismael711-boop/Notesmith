// Where the notebook is kept, for syncing (js/sync.js): Google Drive (a Gmail account) or OneDrive (a personal
// Microsoft account). Signing in, and the files there. There's no Notesmith server: each device talks to Google
// or Microsoft directly, and Notesmith can only see the files it made itself.
//
// Google: the sign-in for devices (OAuth 2, RFC 8628). Notesmith shows a short code; you enter it on
// google.com/device, on this device or any other, and allow it. So Google's page never has to come back into a
// home-screen app, and the device stays signed in. Its files are in a folder “Notesmith” in My Drive.
// Microsoft: OAuth 2 with PKCE. In the browser the page goes to Microsoft and comes back with a code; in the
// Windows program, the computer's browser opens and comes back to the program. Its files are in Apps/Notesmith.
//
// Both have: list(dir), find(dir, name), get(item, bin), put(dir, name, body, tag, type), remove(dir, name, tag),
// still(dir, name, id). An item: { id, name, eTag (its version), size, lastModifiedDateTime }.

/** Notesmith's ID from its registration with Microsoft (entra.microsoft.com › App registrations). Not a secret. */
export const BUILT_IN_CLIENT_ID = '';
/** Notesmith's ID from Google (console.cloud.google.com › Clients: “TVs and Limited Input devices”). Not a secret; what Google calls its secret is entered on each device. */
export const BUILT_IN_GOOGLE_ID = '855179999057-1l45s6l5mqoiem0iqv4h9fbd84te4iqj.apps.googleusercontent.com';
const MS_SCOPE = 'openid profile offline_access Files.ReadWrite.AppFolder';
const G_SCOPE = 'https://www.googleapis.com/auth/drive.file';       // the files Notesmith makes, and no others
const D = window.notesmithDesktop || null;

const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const store = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } };
export { load, store };

const local = (u) => typeof u === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u);     // only ever this computer
const ends = () => {
  const o = load('msEndpoints');         // tests: a stand-in for Microsoft
  return { auth: o && local(o.auth) ? o.auth : 'https://login.microsoftonline.com/consumers/oauth2/v2.0', graph: o && local(o.graph) ? o.graph : 'https://graph.microsoft.com/v1.0' };
};
const gEnds = () => {
  const o = load('gEndpoints');          // tests: a stand-in for Google
  return { auth: o && local(o.auth) ? o.auth : 'https://oauth2.googleapis.com', api: o && local(o.api) ? o.api : 'https://www.googleapis.com' };
};

// ---------- which one, and who's signed in ----------

/** 'google' or 'ms': the one signed in to (or last used). */
export const which = () => (localStorage.getItem('cloud') === 'ms' ? 'ms' : localStorage.getItem('cloud') === 'google' ? 'google' : load('msAuth') ? 'ms' : 'google');
export const use = (w) => { localStorage.setItem('cloud', w === 'ms' ? 'ms' : 'google'); };
const authKey = () => (which() === 'ms' ? 'msAuth' : 'gAuth');
export const auth = () => load(authKey());
/** The account, the same whichever device: a change of it starts syncing from the beginning. */
export const who = () => { const a = auth(); return a && a.who ? (which() === 'ms' ? '' : 'google:') + a.who : ''; };
export const account = () => { const a = auth(); return a && a.refresh ? { name: a.name || '', email: a.email || '' } : null; };
export const signedIn = () => !!account();
/** Signed in once, but it has to be done again (Microsoft: a day away from the iPad, say). */
export const needsSignInAgain = () => { const a = auth(); return !!(a && a.expired); };
export const forgetAccount = () => { store(authKey(), null); store('gPending', null); tree = null; ids.clear(); };
const WORDS = {
  google: { place: 'Google Drive', at: 'Google Drive › Notesmith', company: 'Google' },
  ms: { place: 'OneDrive', at: 'OneDrive › Apps › Notesmith', company: 'Microsoft' },
};
export const words = (w = which()) => WORDS[w];

const err = (message, code) => Object.assign(new Error(message), { code });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A request: straight from the page, or (in the program) through the program. `bin`: a file is wanted → { status, json, text, blob, after, location }. */
async function http(url, { method = 'GET', headers = {}, body, bin = false } = {}) {
  let status, text = '', blob = null, after = 0, location = '';
  try {
    if (D && D.msFetch) {
      const r = await D.msFetch({ url, method, headers, bin, body: body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body });
      ({ status, text = '', location = '' } = r);
      after = +r.after || 0;
      if (r.data) blob = new Blob([r.data]);
    } else {
      const r = await fetch(url, { method, headers, body, cache: 'no-store' });
      status = r.status;
      after = +(r.headers.get('Retry-After') || 0);
      location = r.headers.get('Location') || '';
      if (bin && r.ok) blob = await r.blob(); else text = await r.text();
    }
  } catch (e) {
    if (/Not an address/.test(e && e.message)) throw e;
    throw err(`no connection to ${words().place}`, 'net');
  }
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status, text, json, blob, after, location };
}
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });

let refreshing = null;
async function token() {
  const key = authKey(), a = load(key);
  if (!a || !a.refresh) throw err('signed out', 'signin');
  if (a.access && Date.now() < a.exp) return a.access;
  if (!refreshing) {
    refreshing = (which() === 'ms' ? msRefresh(a) : gRefresh(a))
      .catch((e) => { if (e.code === 'signin' || /invalid_grant|interaction_required/.test(e.message)) { const a2 = load(key); if (a2) store(key, { ...a2, refresh: '', expired: true }); e.code = 'signin'; } throw e; })
      .then(() => load(key).access)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}
/** “Slow down”, or a hiccup there: worth asking again in a moment. */
const again = (r) => [429, 500, 502, 503, 504].includes(r.status) || (r.status === 403 && /rateLimitExceeded/i.test(reason(r)));
const pause = (k, r) => wait(Math.min(30, (r && r.after) || 2 ** k + Math.random()) * 1000);
/** A signed-in request: a new token when it has run out, and slower when asked to go slower. */
async function call(url, opts = {}) {
  for (let k = 0; ; k++) {
    const t = await token(), r = await http(url, { ...opts, headers: { Authorization: 'Bearer ' + t, ...(opts.headers || {}) } });
    if (r.status === 401) { const a = auth(); if (a) store(authKey(), { ...a, exp: 0 }); if (k < 1) continue; }
    else if (again(r) && k < 4) { await pause(k, r); continue; }
    return r;
  }
}

// ---------- Google ----------

/** Notesmith's ID (built in, or one entered here that works) and its “secret” (entered here; another ID's is no use). `ok`: they've worked (until then they can be corrected). */
export const googleClient = () => {
  const c = load('gClient') || {}, works = !!(c.ok || (load('gAuth') && c.ok !== false)), id = (works && c.id) || BUILT_IN_GOOGLE_ID || c.id || '', same = c.id === id;
  return { id, secret: same ? c.secret || '' : '', ok: works && same };
};
export const setGoogleClient = (id, secret, ok = false) => store('gClient', { id: String(id || '').trim(), secret: String(secret || '').trim(), ok });
const googleClientIs = (ok) => { const c = googleClient(); setGoogleClient(c.id, c.secret, ok); };
const reason = (r) => { const e = r.json && r.json.error; return e && typeof e === 'object' ? String((e.errors && e.errors[0] && e.errors[0].reason) || e.status || '') + ' ' + ((e.details || []).map((d) => d.reason || '').join(' ')) : ''; };

/** Ask Google for a code to show. → { code, url, until } */
export async function googleStart() {
  use('google');
  const c = googleClient(), r = await http(`${gEnds().auth}/device/code`, form({ client_id: c.id, scope: G_SCOPE })), j = r.json || {};
  if (r.status !== 200 || !j.device_code) { if (badClient(j)) googleClientIs(false); throw err(googleSays(j, true) || `Google answered ${r.status}`, 'client'); }
  const p = { device: j.device_code, code: j.user_code, url: j.verification_url || j.verification_uri || 'https://www.google.com/device', every: Math.max(1, +j.interval || 5), until: Date.now() + (+j.expires_in || 1800) * 1000 };
  store('gPending', p);
  return p;
}
/** A code shown a moment ago and still good (Notesmith was closed while Google's page was open). */
export const googlePending = () => { const p = load('gPending'); return p && p.until > Date.now() + 5000 ? p : null; };
export const googleForget = () => store('gPending', null);
const badClient = (j) => ['invalid_client', 'unauthorized_client', 'disabled_client', 'deleted_client'].includes(j.error);
/** What went wrong, in words. `asking`: for the code (only the ID was sent, not the secret). */
function googleSays(j, asking = false) {
  if (badClient(j)) {
    if (/type/i.test(j.error_description || '')) return 'That ID is for another type of client. Make one of the type “TVs and Limited Input devices”, and use its ID and secret.';
    return asking || /not found/i.test(j.error_description || '') ? 'Google can’t find that client ID. Copy it again with the copy button on Google’s Clients page. If you only just made it, wait a few minutes.'
      : 'Google doesn’t accept that client secret. Copy it again: it has to be from the same client as the ID.';
  }
  if (j.error === 'access_denied') return 'It wasn’t allowed on Google’s page.';
  if (j.error === 'expired_token') return 'The code ran out. Try again.';
  if (j.error === 'invalid_grant') return 'The code can’t be used any more. Try again.';
  return j.error_description || (typeof j.error === 'string' ? j.error : '');
}
/** Wait until the code is entered on Google's page. `stopped()`: given up. → true, or false if given up. */
export async function googleWait(p, stopped = () => false) {
  let every = p.every;
  while (!stopped()) {
    const next = Date.now() + every * 1000;
    while (Date.now() < next && !stopped()) await wait(200);
    if (stopped()) return false;
    if (Date.now() > p.until) { store('gPending', null); throw err('The code ran out. Try again.', 'expired'); }
    const c = googleClient();
    let r;
    try { r = await http(`${gEnds().auth}/token`, form({ client_id: c.id, client_secret: c.secret, device_code: p.device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })); }
    catch (e) { if (e.code === 'net') continue; throw e; }                      // (an iPhone cuts the connection while Google's page is in front)
    const j = r.json || {};
    if (stopped()) return false;
    if (r.status === 200 && j.access_token) { store('gPending', null); await googleIn(j); return true; }
    if (j.error === 'authorization_pending' || r.status >= 500) continue;
    if (j.error === 'slow_down' || r.status === 429) { every += 5; continue; }
    store('gPending', null);
    if (badClient(j)) setGoogleClient(c.id, '');
    throw err(googleSays(j) || `Google answered ${r.status}`, 'client');
  }
  return false;
}
async function googleIn(j) {
  if (j.scope && !j.scope.split(' ').includes(G_SCOPE)) throw err('Google Drive wasn’t allowed. Try again, and allow it.', 'client');
  let r = null;
  for (let k = 0; ; k++) {               // the code is used up now: a dropped connection here mustn't lose the sign-in
    try { r = await http(`${gEnds().api}/drive/v3/about?fields=user(displayName,emailAddress,permissionId)`, { headers: { Authorization: 'Bearer ' + j.access_token } }); }
    catch (e) { if (e.code !== 'net' || k > 4) throw e; await pause(k); continue; }
    if (!again(r) || k > 4) break;
    await pause(k, r);
  }
  if (r.status !== 200) throw gError(r);
  const u = (r.json && r.json.user) || {};
  tree = null; ids.clear();
  googleClientIs(true);
  use('google');
  store('gAuth', { access: j.access_token, exp: Date.now() + ((j.expires_in || 3600) - 120) * 1000, refresh: j.refresh_token || '', who: u.permissionId || u.emailAddress || '', name: u.displayName || '', email: u.emailAddress || '' });
}
async function gRefresh(a) {
  const c = googleClient(), r = await http(`${gEnds().auth}/token`, form({ client_id: c.id, client_secret: c.secret, grant_type: 'refresh_token', refresh_token: a.refresh })), j = r.json || {};
  if (badClient(j)) googleClientIs(false);
  if (r.status !== 200 || !j.access_token) throw err(j.error === 'invalid_grant' ? 'invalid_grant' : googleSays(j) || 'sign-in failed', j.error === 'invalid_grant' ? 'signin' : 'net');
  store('gAuth', { ...(load('gAuth') || a), access: j.access_token, exp: Date.now() + ((j.expires_in || 3600) - 120) * 1000, ...(j.refresh_token ? { refresh: j.refresh_token } : {}) });
}
function gError(r) {
  const why = reason(r), e = r.json && r.json.error;
  if (/storageQuotaExceeded/i.test(why)) return err('your Google Drive is full', 'net');
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(why)) return err('Google Drive isn’t turned on for Notesmith yet (console.cloud.google.com › Google Drive API › Enable, then wait a few minutes)', 'net');
  return err((e && e.message) || `Google Drive answered ${r.status}`, r.status === 401 ? 'signin' : 'net');
}

const FOLDER = 'application/vnd.google-apps.folder', FIELDS = 'id,name,size,headRevisionId,modifiedTime,createdTime';
const drive = (path, q) => `${gEnds().api}/drive/v3/${path}${q ? '?' + new URLSearchParams(q) : ''}`;
const quote = (s) => `'${String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
let tree = null;                         // Notesmith's folders in Drive: root, notes, documents… → their ids (two, if two devices made one at once)
const ids = new Map();                   // folder/name → a file's id
const asItem = (f) => ({ id: f.id, name: f.name, eTag: f.headRevisionId || '', size: f.size === undefined ? undefined : +f.size, lastModifiedDateTime: f.modifiedTime || '' });

/** Everything a search finds, page after page. */
async function search(q, fields) {
  const out = [];
  let page = '';
  do {
    const r = await call(drive('files', { q, pageSize: 1000, spaces: 'drive', fields: `nextPageToken,files(${fields})`, ...(page ? { pageToken: page } : {}) }));
    if (r.status !== 200 || !r.json) throw gError(r);
    out.push(...(r.json.files || []));
    page = r.json.nextPageToken || '';
  } while (page);
  return out;
}
const first = (a, b) => ((a.createdTime || '') < (b.createdTime || '') || ((a.createdTime || '') === (b.createdTime || '') && a.id < b.id) ? -1 : 1);
/** Notesmith's folders: known by a mark on them, whatever they're called and wherever they're moved. */
async function readTree() {
  const t = new Map();
  for (const f of (await search(`mimeType = '${FOLDER}' and trashed = false`, 'id,name,createdTime,appProperties')).sort(first)) {
    const is = f.appProperties && f.appProperties.notesmith;
    if (is) t.set(is, [...(t.get(is) || []), f.id]);
  }
  tree = t;
}
let making = Promise.resolve();
/** The folder's id, made if it isn't there. One at a time, so there's one of each. */
function folder(is) {
  const go = async () => {
    if (!tree) await readTree();
    if (!tree.has(is)) {
      const parent = is === 'root' ? null : await one('root');
      tree.set(is, [await one(is, parent)]);
    }
    return tree.get(is)[0];
  };
  const one = async (k, parent) => {
    if (tree.has(k)) return tree.get(k)[0];
    const r = await call(drive('files', { fields: 'id' }), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: k === 'root' ? 'Notesmith' : k, mimeType: FOLDER, appProperties: { notesmith: k }, ...(parent ? { parents: [parent] } : {}) }) });
    if (r.status !== 200) throw gError(r);
    tree.set(k, [r.json.id]);
    return r.json.id;
  };
  const p = making.then(go);
  making = p.catch(() => {});
  return p;
}
const within = (l) => '(' + l.map((id) => `${quote(id)} in parents`).join(' or ') + ')';

const google = {
  /** Before a sync: the folders, as they are now (one deleted in Drive isn't there any more). */
  begin: readTree,
  async list(dir) {
    if (!tree) await readTree();
    if (!tree.has(dir)) return null;
    const out = new Map();
    for (const f of (await search(`${within(tree.get(dir))} and trashed = false`, FIELDS)).sort(first)) {
      const it = asItem(f), has = out.get(f.name);
      if (has) { (has.extra = has.extra || []).push(it); continue; }           // Drive allows two of a name: made on two devices at once
      out.set(f.name, it);
      ids.set(dir + '/' + f.name, f.id);
    }
    return out;
  },
  async find(dir, name) {
    if (!tree) await readTree();
    if (!tree.has(dir)) return null;
    const f = (await search(`name = ${quote(name)} and ${within(tree.get(dir))} and trashed = false`, FIELDS)).sort(first)[0];
    if (f) ids.set(dir + '/' + name, f.id); else ids.delete(dir + '/' + name);
    return f ? asItem(f) : null;
  },
  async get(item, bin = false) {
    const r = await call(drive(`files/${item.id}${item.rev ? '/revisions/' + encodeURIComponent(item.rev) : ''}`, { alt: 'media' }), { bin });
    if (r.status !== 200) throw gError(r);
    return r;
  },
  /** Is it still there? (A list can be a moment behind.) → it, as it is now, or null. */
  async still(dir, name, id = ids.get(dir + '/' + name)) {
    if (!id) return null;
    const r = await call(drive(`files/${id}`, { fields: FIELDS + ',trashed' }));
    if (r.status === 404 || (r.status === 200 && r.json.trashed)) return null;
    if (r.status !== 200) throw gError(r);
    return asItem(r.json);
  },
  /** tag: the version it replaces, null (it's new), or '' (whichever is there). → the file; `over`: a version another device put there just before, now underneath; null: it changed there meanwhile. */
  async put(dir, name, body, tag, type = 'application/json') {
    const key = dir + '/' + name;
    let id = tag === null ? null : ids.get(key) || null;
    if (tag === '' && !id) { const f = await this.find(dir, name); id = f ? f.id : null; }
    if (tag) { const is = await this.still(dir, name, id); if (!is || is.eTag !== tag) return null; }
    const data = body instanceof Blob ? body : new Blob([body], { type }), about = id ? {} : { name, parents: [await folder(dir)], mimeType: type };
    const at = `${gEnds().api}/upload/drive/v3/files${id ? '/' + id : ''}?fields=${encodeURIComponent(FIELDS)}&uploadType=`, method = id ? 'PATCH' : 'POST';
    let r;
    if (data.size <= 5 * 1024 * 1024) {
      const cut = 'notesmith-' + random(12);
      r = id ? await call(at + 'media', { method, headers: { 'Content-Type': type }, body: data })
        : await call(at + 'multipart', { method, headers: { 'Content-Type': `multipart/related; boundary=${cut}` }, body: new Blob([`--${cut}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(about)}\r\n--${cut}\r\nContent-Type: ${type}\r\n\r\n`, data, `\r\n--${cut}--`]) });
    } else {                             // a big one: ask where to send it, then send it there
      const s = await call(at + 'resumable', { method, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: JSON.stringify(about) });
      if (s.status !== 200 || !s.location) throw s.status === 200 ? err('Google Drive didn’t take the file: it’s tried again', 'net') : gError(s);
      r = await call(s.location, { method: 'PUT', headers: { 'Content-Type': type }, body: data });
    }
    if (id && r.status === 404) { ids.delete(key); if (tag === '') return this.put(dir, name, body, null, type); return null; }
    if (r.status !== 200 && r.status !== 201) { if (r.status === 404) tree = null; throw gError(r); }
    ids.set(key, r.json.id);
    const it = asItem(r.json);
    if (tag) {                           // Drive has no “only if it hasn't changed”: look at what this went on top of
      const v = await call(drive(`files/${id}/revisions`, { fields: 'revisions(id)', pageSize: 1000 })), l = v.status === 200 && v.json && v.json.revisions ? v.json.revisions.map((x) => x.id) : [];
      const under = l[l.indexOf(it.eTag) - 1];
      if (l.includes(it.eTag) && under && under !== tag) it.over = under;
    }
    return it;
  },
  /** What's in Drive's bin of Notesmith's: what it put there itself, and what was deleted in Drive. */
  async bin() { return (await search('trashed = true', FIELDS)).map(asItem); },
  /** To Drive's bin, if it's still that version (30 days, then Google empties it). */
  async remove(dir, name, tag, id = ids.get(dir + '/' + name)) {
    const is = await this.still(dir, name, id);
    if (!is) return true;
    if (tag && is.eTag !== tag) return false;
    const r = await call(drive(`files/${is.id}`, { fields: 'id' }), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' });
    if (r.status === 200 && ids.get(dir + '/' + name) === is.id) ids.delete(dir + '/' + name);
    return r.status === 200 || r.status === 404;
  },
};

// ---------- Microsoft ----------

export const clientId = () => (localStorage.getItem('msClientId') || '').trim() || BUILT_IN_CLIENT_ID;
const redirectURI = () => new URL('./', location.href).href.split(/[?#]/)[0];
function claims(idToken) {
  try { return JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; }
}
function msKeep(t) {
  const a = load('msAuth') || {}, c = t.id_token ? claims(t.id_token) : {};
  store('msAuth', {
    access: t.access_token, exp: Date.now() + ((t.expires_in || 3600) - 120) * 1000,
    refresh: t.refresh_token || a.refresh, who: c.oid || c.sub || a.who || '', name: c.name || a.name || '', email: c.preferred_username || c.email || a.email || '',
  });
}
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const random = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** Sign in to Microsoft. In the browser this leaves the page (it comes back signed in); in the program it waits. */
export async function signIn({ silent = false } = {}) {
  const id = clientId();
  if (!id) throw new Error('no-client');
  use('ms');
  if (D && D.msSignIn) {                 // the program: the computer's own browser, back to the program
    msKeep(await D.msSignIn({ clientId: id, scope: MS_SCOPE, auth: ends().auth }));
    return true;
  }
  const verifier = random(48), state = random(16);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  store('msPending', { verifier, state, hash: location.hash, silent });
  const q = new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: redirectURI(), scope: MS_SCOPE, state,
    code_challenge: challenge, code_challenge_method: 'S256', response_mode: 'query', ...(silent ? { prompt: 'none' } : { prompt: 'select_account' }) });
  location.assign(`${ends().auth}/authorize?${q}`);
  return new Promise(() => {});        // the page is leaving
}
/** Back from Microsoft (the browser): finish signing in. Returns 'in', 'error: …', or null if this isn't a return. */
export async function finishSignIn() {
  const u = new URL(location.href), p = load('msPending');
  const code = u.searchParams.get('code'), bad = u.searchParams.get('error'), state = u.searchParams.get('state');
  if (!code && !bad) return null;
  const back = (p && p.hash) || '';
  history.replaceState(null, '', u.pathname + back);
  store('msPending', null);
  if (!p || state !== p.state) return 'error: the sign-in didn’t match (try again)';
  if (bad) return p.silent ? 'error: sign-in' : 'error: ' + (u.searchParams.get('error_description') || bad).split('\n')[0];
  msKeep(await msToken({ grant_type: 'authorization_code', code, redirect_uri: redirectURI(), code_verifier: p.verifier }));
  return 'in';
}
async function msToken(params) {
  const r = await http(`${ends().auth}/token`, form({ client_id: clientId(), scope: MS_SCOPE, ...params })), j = r.json || {};
  if (r.status !== 200 || !j.access_token) throw err(j.error_description || j.error || 'sign-in failed', j.error === 'invalid_grant' || j.error === 'interaction_required' ? 'signin' : 'net');
  return j;
}
const msRefresh = async (a) => msKeep(await (D && D.msToken ? D.msToken({ clientId: clientId(), scope: MS_SCOPE, refresh: a.refresh, auth: ends().auth }) : msToken({ grant_type: 'refresh_token', refresh_token: a.refresh })));

const graph = (path, opts) => call(/^https?:/.test(path) ? path : ends().graph + path, opts);
const at = (dir, name = '') => `/me/drive/special/approot:/${encodeURIComponent(dir)}${name ? '/' + encodeURIComponent(name) : ''}`;
function msError(r) {
  return err(r.status === 507 ? 'your OneDrive is full' : (r.json && r.json.error && (r.json.error.message || r.json.error.code)) || `OneDrive answered ${r.status}`, r.status === 401 ? 'signin' : 'net');
}
const onedrive = {
  begin: async () => {},
  async list(dir) {
    const out = new Map();
    let next = `${at(dir)}:/children?$top=200`;
    while (next) {
      const r = await graph(next);
      if (r.status === 404) return null;
      if (r.status !== 200) throw msError(r);
      for (const it of (r.json && r.json.value) || []) if (it.file) out.set(it.name, it);
      next = r.json['@odata.nextLink'] || null;
    }
    return out;
  },
  async find(dir, name) {
    const r = await graph(at(dir, name));
    if (r.status === 404) return null;
    if (r.status !== 200) throw msError(r);
    return r.json;
  },
  still(dir, name) { return this.find(dir, name); },
  /** From its own address, which wants no sign-in (and refuses one), or through Graph. */
  async get(item, bin = false) {
    const url = item['@microsoft.graph.downloadUrl'];
    let r = null;
    if (url) { try { r = await http(url, { bin }); } catch (e) { if (!D) throw e; } }
    if (!r || (r.status !== 200 && D)) r = await graph(`/me/drive/items/${item.id}/content`, { bin });
    if (r.status !== 200) throw msError(r);
    return r;
  },
  async put(dir, name, body, tag, type = 'application/json') {
    const r = await graph(`${at(dir, name)}:/content${tag === null ? '?@microsoft.graph.conflictBehavior=fail' : ''}`, {
      method: 'PUT', headers: { 'Content-Type': type, ...(tag ? { 'If-Match': tag } : {}) }, body,
    });
    if (r.status === 412 || (r.status === 409 && tag === null)) return null;
    if (r.status !== 200 && r.status !== 201) throw msError(r);
    return r.json;
  },
  async remove(dir, name, tag) {
    const r = await graph(at(dir, name), { method: 'DELETE', headers: tag ? { 'If-Match': tag } : {} });
    return r.status === 204 || r.status === 404;
  },
};

/** The files, wherever this notebook is kept. */
export const cloud = () => (which() === 'ms' ? onedrive : google);
