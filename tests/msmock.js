// A stand-in for Microsoft's sign-in and OneDrive (Graph), for the sync tests. Run inside a test: start() → { url, drive, close }.
// It checks PKCE as Microsoft does: the code is only swapped for tokens with the verifier that matches its challenge.
const http = require('http');
const crypto = require('crypto');

function start() {
  const drive = new Map();            // name (in notes/) or folder/name → { text, etag } (a photo or file: { data, etag })
  const folders = new Set();          // made by the first file put in them
  const full = (dir, name) => (dir === 'notes' ? name : dir + '/' + name);
  let slow = 0;                       // how many requests to turn away with “too many requests”
  const codes = new Map();            // code → { challenge, redirect }
  const refresh = new Set();
  let n = 0;
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  let who = 'me';
  const idToken = () => b64u(Buffer.from('{}')) + '.' + b64u(Buffer.from(JSON.stringify({ sub: who, name: 'Ismael Test', preferred_username: 'ismael@outlook.test' }))) + '.x';
  const tokens = () => { const rt = 'RT' + ++n; refresh.add(rt); return { access_token: 'AT' + n, refresh_token: rt, expires_in: 3600, id_token: idToken(), token_type: 'Bearer' }; };
  const stats = { tokens: 0, puts: 0, deletes: 0, gets: 0, slowed: 0 };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Expose-Headers': '*' };
    const send = (status, body, h = {}) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json', ...h }); res.end(body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)); };
    if (req.method === 'OPTIONS') return send(204);
    const parts = [];
    req.on('data', (c) => { parts.push(c); });
    req.on('end', () => {
      const raw = Buffer.concat(parts), body = raw.toString('utf8');
      const p = u.pathname;
      if (p.endsWith('/oauth2/v2.0/authorize')) {
        const code = 'C' + ++n;
        codes.set(code, { challenge: u.searchParams.get('code_challenge'), redirect: u.searchParams.get('redirect_uri') });
        const to = new URL(u.searchParams.get('redirect_uri'));
        to.searchParams.set('code', code);
        to.searchParams.set('state', u.searchParams.get('state'));
        res.writeHead(302, { Location: to.href });
        return res.end();
      }
      if (p.endsWith('/oauth2/v2.0/token')) {
        const f = new URLSearchParams(body);
        stats.tokens++;
        if (f.get('grant_type') === 'authorization_code') {
          const c = codes.get(f.get('code'));
          codes.delete(f.get('code'));
          const ok = c && c.redirect === f.get('redirect_uri') && b64u(crypto.createHash('sha256').update(f.get('code_verifier') || '').digest()) === c.challenge;
          return ok ? send(200, tokens()) : send(400, { error: 'invalid_grant', error_description: 'bad code or verifier' });
        }
        if (f.get('grant_type') === 'refresh_token') return refresh.has(f.get('refresh_token')) ? send(200, tokens()) : send(400, { error: 'invalid_grant', error_description: 'expired' });
        return send(400, { error: 'unsupported_grant_type' });
      }
      if (p.startsWith('/dl/')) {       // a file's own address: no sign-in, and it refuses one (as OneDrive's does)
        if (req.headers.authorization) return send(401, { error: { code: 'unauthenticated' } });
        const f = drive.get(decodeURIComponent(p.slice(4)));
        stats.gets++;
        if (!f) return send(404, { error: { code: 'itemNotFound' } });
        if (!f.data) return send(200, f.text);
        res.writeHead(200, { ...cors, 'Content-Type': 'application/octet-stream' });
        return res.end(f.data);
      }
      if (!/^Bearer AT\d+$/.test(req.headers.authorization || '')) return send(401, { error: { code: 'InvalidAuthenticationToken' } });
      if (slow > 0) { slow--; stats.slowed++; return send(429, { error: { code: 'activityLimitReached' } }, { 'Retry-After': '1' }); }
      const base = u.origin === 'http://x' ? `http://${req.headers.host}` : u.origin;
      const about = (key, f) => ({ id: 'I' + encodeURIComponent(key), name: key.split('/').pop(), eTag: f.etag, file: {}, size: f.data ? f.data.length : Buffer.byteLength(f.text), '@microsoft.graph.downloadUrl': `${base}/dl/${encodeURIComponent(key)}` });
      const list = /\/me\/drive\/special\/approot:\/([^/:]+):\/children$/.exec(p);
      if (list && req.method === 'GET') {
        const dir = decodeURIComponent(list[1]), mine = [...drive].filter(([k]) => (k.includes('/') ? k.split('/')[0] : 'notes') === dir);
        if (!mine.length && !folders.has(dir)) return send(404, { error: { code: 'itemNotFound' } });
        const from = +(u.searchParams.get('skip') || 0), PAGE = 5;       // in pages, as OneDrive does
        return send(200, { value: mine.slice(from, from + PAGE).map(([k, f]) => about(k, f)), ...(from + PAGE < mine.length ? { '@odata.nextLink': `${base}${p}?skip=${from + PAGE}` } : {}) });
      }
      const item = /\/me\/drive\/special\/approot:\/([^/:]+)\/([^:/]+?)(:\/content)?$/.exec(p);
      if (item) {
        const dir = decodeURIComponent(item[1]), key = full(dir, decodeURIComponent(item[2])), f = drive.get(key), m = req.headers['if-match'];
        if (m && (!f || f.etag !== m)) return send(412, { error: { code: 'resourceModified' } });
        if (req.method === 'PUT') {
          if (f && u.searchParams.get('@microsoft.graph.conflictBehavior') === 'fail') return send(409, { error: { code: 'nameAlreadyExists' } });
          stats.puts++;
          folders.add(dir);
          const v = { etag: `"{E${++n}},1"`, ...(dir === 'files' ? { data: raw } : { text: body }) };
          drive.set(key, v);
          return send(f ? 200 : 201, about(key, v));
        }
        if (req.method === 'DELETE') { stats.deletes++; drive.delete(key); return send(204); }
        if (req.method === 'GET') return f ? send(200, about(key, f)) : send(404, { error: { code: 'itemNotFound' } });
      }
      send(404, { error: { code: 'itemNotFound' } });
    });
  });
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res({
    url: `http://127.0.0.1:${server.address().port}`, drive, stats,
    /** Turn away the next `k` requests: too many (429). */
    slowDown: (k) => { slow = k; },
    /** Someone else signs in: their OneDrive has nothing of Notesmith's. */
    another: () => { who = 'someone else'; drive.clear(); folders.clear(); },
    /** The whole folder deleted in OneDrive. */
    wipe: () => { drive.clear(); folders.clear(); },
    /** Make every refresh token stop working (a day away, say). */
    expire: () => refresh.clear(),
    close: () => new Promise((r) => server.close(r)),
  })));
}
module.exports = { start };
