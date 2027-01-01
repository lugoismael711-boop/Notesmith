// A stand-in for Google's sign-in for devices and Google Drive (v3), for the sync tests. As strict as Google where it
// matters: the secret, only the fields asked for, 5 MB for a simple upload, two files of one name allowed, no “only if unchanged”.
// Run inside a test: start() → { url, drive, stats, … }; `drive` reads like msmock's (documents/doc-x.json → { text, data }).
const http = require('http');
const built = (/BUILT_IN_GOOGLE_ID = '([^']*)'/.exec(require('fs').readFileSync(require('path').join(__dirname, '../js/cloud.js'), 'utf8')) || [])[1];
const ID = built || '1234-abc.apps.googleusercontent.com', SECRET = ['GOCSPX', 'stand-in-secret-for-testing1'].join('-'), SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder', MB5 = 5 * 1024 * 1024;

function start({ auto = true, every = 1, lives = 1800 } = {}) {
  const files = new Map(), codes = new Map(), refresh = new Set(), access = new Set(), sessions = new Map();
  let n = 0, slow = 0, who = 'P1', off = false, lag = 0, full = false, onPut = null;
  const stats = { tokens: 0, puts: 0, deletes: 0, gets: 0, slowed: 0, big: 0, asks: 0, polls: 0 };
  const stamp = () => new Date(1.8e12 + ++n * 1000).toISOString();
  const live = () => [...files.values()].filter((f) => f.owner === who && !trashed(f));
  const trashed = (f) => f.trashed || f.parents.some((p) => files.has(p) && trashed(files.get(p)));
  const role = (f) => (f.parents[0] && files.get(f.parents[0]) && files.get(f.parents[0]).appProperties.notesmith) || '';
  const keyOf = (f) => (role(f) === 'notes' ? '' : role(f) + '/') + f.name;
  const byKey = (k) => live().filter((f) => f.mimeType !== FOLDER && keyOf(f) === k).sort((a, b) => (a.createdTime < b.createdTime ? -1 : 1));
  const head = (f) => f.revs[f.revs.length - 1];
  const make = (o, data) => { const f = { id: 'G' + ++n, name: 'Untitled', mimeType: 'application/octet-stream', parents: ['MYDRIVE'], appProperties: {}, trashed: false, owner: who, createdTime: stamp(), revs: data ? [{ id: 'R' + ++n, data }] : [], ...o }; f.modifiedTime = f.createdTime; files.set(f.id, f); return f; };
  const write = (f, data) => { f.revs.push({ id: 'R' + ++n, data }); f.modifiedTime = stamp(); return f; };
  const show = (f, fields) => { const all = { kind: 'drive#file', id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, trashed: trashed(f), createdTime: f.createdTime, modifiedTime: f.modifiedTime, appProperties: Object.keys(f.appProperties).length ? f.appProperties : undefined, ...(f.revs.length ? { headRevisionId: head(f).id, size: String(head(f).data.length) } : {}) }; return Object.fromEntries((fields || 'kind,id,name,mimeType').split(',').map((k) => [k, all[k]]).filter(([, v]) => v !== undefined)); };
  /** Drive's search: name = '…', mimeType = '…', '…' in parents, trashed = false, and / or / ( ). */
  const match = (q) => {
    const js = q.replace(/'((?:\\.|[^'\\])*)'\s+in\s+parents|(name|mimeType)\s*=\s*'((?:\\.|[^'\\])*)'|trashed\s*=\s*(true|false)|\b(and|or)\b|([()\s]+)|(.)/g, (_, p, k, v, t, w, s, bad) => {
      const str = (x) => JSON.stringify(x.replace(/\\(.)/g, '$1'));
      if (bad) throw new Error('bad query');
      return p !== undefined ? `f.parents.includes(${str(p)})` : k ? `f.${k}===${str(v)}` : t ? `trashed(f)===${t}` : w ? (w === 'and' ? '&&' : '||') : s;
    });
    return new Function('trashed', 'return (f)=>' + js)(trashed);
  };
  const server = http.createServer((req, res) => {
    const base = `http://${req.headers.host}`, u = new URL(req.url, base), p = u.pathname, q = u.searchParams;
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': 'authorization,content-type,x-upload-content-type', 'Access-Control-Allow-Methods': 'DELETE,GET,HEAD,OPTIONS,PATCH,POST,PUT', 'Access-Control-Expose-Headers': 'location,content-length,date' };
    const send = (status, body, h = {}) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json; charset=utf-8', ...h }); res.end(body == null ? '' : Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body)); };
    const no = (code, reason, message = reason) => send(code, { error: { code, message, errors: [{ message, domain: 'global', reason }] } });
    if (req.method === 'OPTIONS') return send(204);
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(parts);
      if (p.startsWith('/auth/')) {
        const f = new URLSearchParams(raw.toString());
        if (f.get('client_id') === 'web-' + ID) return send(401, { error: 'invalid_client', error_description: "Only clients of type 'TVs and Limited Input devices' can use the OAuth 2.0 flow for TV and Limited-Input Device Applications. Please create and use an appropriate client." });
        if (f.get('client_id') !== ID) return send(401, { error: 'invalid_client', error_description: 'The OAuth client was not found.' });
        if (p === '/auth/device/code') {
          if (f.get('scope') !== SCOPE) return send(400, { error: 'invalid_scope' });
          stats.asks++;
          const code = 'D' + ++n; codes.set(code, { user: 'WXYZ-' + (1000 + n), state: auto ? 'yes' : 'wait', t: Date.now(), last: 0 });
          return send(200, { device_code: code, user_code: codes.get(code).user, expires_in: lives, interval: every, verification_url: base + '/device' });
        }
        if (p !== '/auth/token') return send(404, {});
        if (!f.get('client_secret')) return send(400, { error: 'invalid_request', error_description: 'Missing required parameter: client_secret' });
        if (f.get('client_secret') !== SECRET) return send(401, { error: 'invalid_client', error_description: 'Unauthorized' });
        const give = (rt) => { const at = 'GA' + ++n; access.add(at); stats.tokens++; return send(200, { access_token: at, expires_in: 3599, scope: SCOPE, token_type: 'Bearer', ...(rt ? { refresh_token: rt } : {}) }); };
        if (f.get('grant_type') === 'refresh_token') return refresh.has(f.get('refresh_token')) ? give() : send(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
        if (f.get('grant_type') !== 'urn:ietf:params:oauth:grant-type:device_code') return send(400, { error: 'unsupported_grant_type' });
        const c = codes.get(f.get('device_code')), early = c && Date.now() - c.last < every * 1000 - 60;
        stats.polls++;
        if (!c) return send(400, { error: 'invalid_grant', error_description: 'Malformed device code' });
        c.last = Date.now();
        if (early) return send(403, { error: 'slow_down', error_description: 'Forbidden' });
        if (Date.now() - c.t > lives * 1000) return send(400, { error: 'expired_token' });
        if (c.state === 'wait') return send(428, { error: 'authorization_pending', error_description: 'Precondition Required' });
        codes.delete(f.get('device_code'));
        if (c.state === 'no') return send(403, { error: 'access_denied', error_description: 'Forbidden' });
        const rt = 'GR' + ++n; refresh.add(rt);
        return give(rt);
      }
      if (p === '/device') return send(200, '<!doctype html><title>Google</title><h1>Connect a device</h1>', { 'Content-Type': 'text/html' });
      if (!p.startsWith('/api/')) return send(404, {});
      const s = p === '/api/upload/drive/v3/files' && sessions.get(q.get('upload_id'));
      if (!s && !access.has((/^Bearer (.+)$/.exec(req.headers.authorization || '') || [])[1])) return no(401, 'authError', 'Invalid Credentials');
      if (off) return no(403, 'accessNotConfigured', 'Google Drive API has not been used in project 1234 before or it is disabled.');
      if (slow > 0) { slow--; stats.slowed++; return no(403, 'userRateLimitExceeded', 'User rate limit exceeded.'); }
      const path = p.replace(/^\/api\//, ''), fields = q.get('fields') || '', one = (f) => send(200, show(f, fields));
      const store = (f, about, data) => {
        if (full) return no(403, 'storageQuotaExceeded', 'The user’s Drive storage quota has been exceeded.');
        if (f && onPut) { const fn = onPut; onPut = null; fn(f); }
        stats.puts++;
        return one(f ? write(f, data) : make({ ...about, parents: about.parents || ['MYDRIVE'] }, data));
      };
      if (path === 'drive/v3/about') return fields ? send(200, { user: { displayName: 'Ismael Test', emailAddress: 'ismael@gmail.test', permissionId: who } }) : no(400, 'required', 'The fields parameter is required for this method.');
      const up = /^upload\/drive\/v3\/files(?:\/(\w+))?$/.exec(path);
      if (up) {
        if (s && req.method === 'PUT') { sessions.delete(q.get('upload_id')); stats.big++; if (raw.length !== +req.headers['content-length']) return no(400, 'badContent'); return store(s.f, s.about, raw); }
        const f = up[1] ? files.get(up[1]) : null;
        if (up[1] && (!f || f.owner !== who)) return no(404, 'notFound', 'File not found');
        if (req.method !== (up[1] ? 'PATCH' : 'POST')) return no(405, 'method');
        if (q.get('uploadType') === 'resumable') { const id = 'U' + ++n; sessions.set(id, { f, about: raw.length ? JSON.parse(raw) : {} }); return send(200, '', { Location: `${base}/api/upload/drive/v3/files?uploadType=resumable&upload_id=${id}&fields=${encodeURIComponent(fields)}` }); }
        if (raw.length > MB5 + 2000) return no(413, 'uploadTooLarge');
        if (q.get('uploadType') === 'media') return store(f, {}, raw);
        const cut = (/^multipart\/related; boundary=(\S+)$/.exec(req.headers['content-type'] || '') || [])[1];
        if (q.get('uploadType') !== 'multipart' || !cut) return no(400, 'badContent', 'Malformed multipart body.');
        const nl = Buffer.from('\r\n\r\n'), h1 = raw.indexOf(nl), mid = raw.indexOf(`\r\n--${cut}\r\n`, h1), h2 = raw.indexOf(nl, mid + 4), end = raw.lastIndexOf(`\r\n--${cut}--`);
        if (raw.indexOf(`--${cut}\r\n`) !== 0 || h1 < 0 || mid < 0 || h2 < 0 || end < h2) return no(400, 'badContent', 'Malformed multipart body.');
        return store(null, JSON.parse(raw.subarray(h1 + 4, mid)), Buffer.from(raw.subarray(h2 + 4, end)));
      }
      if (path === 'drive/v3/files' && req.method === 'GET') {
        let hit; try { hit = match(q.get('q') || 'trashed = false'); } catch { return no(400, 'invalid', 'Invalid Value'); }
        let l = [...files.values()].filter((f) => f.owner === who && hit(f)).reverse();
        if (lag > 0 && /in parents/.test(q.get('q'))) { lag--; l = l.filter((f) => f.id !== lagging); }
        const from = +(q.get('pageToken') || 0), PAGE = Math.min(5, +(q.get('pageSize') || 100)), inner = (/files\(([^)]*)\)/.exec(fields) || [])[1];
        return send(200, { ...(/nextPageToken/.test(fields) && from + PAGE < l.length ? { nextPageToken: String(from + PAGE) } : {}), files: l.slice(from, from + PAGE).map((f) => show(f, inner)) });
      }
      if (path === 'drive/v3/files' && req.method === 'POST') { const o = JSON.parse(raw); return one(make({ name: o.name, mimeType: o.mimeType, appProperties: o.appProperties || {}, parents: o.parents || ['MYDRIVE'] })); }
      const m = /^drive\/v3\/files\/(\w+)(\/revisions(?:\/(\w+))?)?$/.exec(path), f = m && files.get(m[1]);
      if (!f || f.owner !== who) return no(404, 'notFound', 'File not found');
      if (m[2]) {
        if (!m[3]) return send(200, { revisions: f.revs.map((r) => ({ id: r.id })) });
        const r = f.revs.find((x) => x.id === m[3]);
        return r && q.get('alt') === 'media' ? send(200, r.data, { 'Content-Type': f.mimeType }) : no(404, 'notFound');
      }
      if (req.method === 'PATCH') { const o = JSON.parse(raw); if (o.trashed !== undefined) { f.trashed = o.trashed; if (o.trashed) stats.deletes++; } if (o.name) f.name = o.name; return one(f); }
      if (req.method === 'GET' && q.get('alt') === 'media') { stats.gets++; return send(200, head(f).data, { 'Content-Type': f.mimeType }); }
      return req.method === 'GET' ? one(f) : no(405, 'method');
    });
  });
  let lagging = null;
  const facade = {
    has: (k) => byKey(k).length > 0,
    get: (k) => { const f = byKey(k)[0]; return f && { text: head(f).data.toString('utf8'), data: head(f).data, etag: head(f).id, file: f }; },
    set: (k, v) => { const f = byKey(k)[0], data = Buffer.from(v.data || v.text); if (f) write(f, data); else make({ name: k.split('/').pop(), parents: [live().find((x) => x.appProperties.notesmith === (k.includes('/') ? k.split('/')[0] : 'notes')).id] }, data); },
    delete: (k) => byKey(k).forEach((f) => { f.trashed = true; }),
    keys: () => live().filter((f) => f.mimeType !== FOLDER).map(keyOf).values(),
    count: (k) => byKey(k).length,
    get size() { return live().filter((f) => f.mimeType !== FOLDER).length; },
  };
  return new Promise((ready) => server.listen(0, '127.0.0.1', () => ready({
    url: `http://127.0.0.1:${server.address().port}`, drive: facade, stats, files, write,
    client: { id: ID, secret: SECRET },
    folders: () => live().filter((f) => f.mimeType === FOLDER),
    /** Someone enters the code on Google's page, and allows it (or not). */
    answer: (yes = true) => { for (const c of codes.values()) c.state = yes ? 'yes' : 'no'; },
    /** Another file with the same name (made by another device at the same moment). */
    twin: (k, text) => make({ name: k.split('/').pop(), parents: byKey(k)[0].parents, mimeType: 'application/json' }, Buffer.from(text)),
    /** `fn(file)` just before the next version of a file goes in: another device getting there first. */
    race: (fn) => { onPut = fn; },
    /** The next `k` lists don't have this file yet. */
    behind: (k, times) => { lagging = byKey(k)[0].id; lag = times; },
    slowDown: (k) => { slow = k; },
    another: () => { who = 'P' + ++n; },
    wipe: () => { for (const f of live()) if (f.appProperties.notesmith === 'root') f.trashed = true; },
    expire: () => { refresh.clear(); access.clear(); },
    forgetAccess: () => access.clear(),
    turnOff: (v = true) => { off = v; }, fill: (v = true) => { full = v; },
    close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }),
  })));
}
module.exports = { start, ID, SECRET };
