// A stand-in for Microsoft's sign-in and OneDrive (Graph), for the sync tests. Run inside a test: start() → { url, drive, close }.
// It checks PKCE as Microsoft does: the code is only swapped for tokens with the verifier that matches its challenge.
const http = require('http');
const crypto = require('crypto');

function start() {
  const drive = new Map();            // name → { text, etag }
  const codes = new Map();            // code → { challenge, redirect }
  const refresh = new Set();
  let n = 0;
  const b64u = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const idToken = b64u(Buffer.from('{}')) + '.' + b64u(Buffer.from(JSON.stringify({ name: 'Ismael Test', preferred_username: 'ismael@outlook.test' }))) + '.x';
  const tokens = () => { const rt = 'RT' + ++n; refresh.add(rt); return { access_token: 'AT' + n, refresh_token: rt, expires_in: 3600, id_token: idToken, token_type: 'Bearer' }; };
  const stats = { tokens: 0, puts: 0, deletes: 0 };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS', 'Access-Control-Expose-Headers': '*' };
    const send = (status, body, h = {}) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json', ...h }); res.end(body == null ? '' : typeof body === 'string' ? body : JSON.stringify(body)); };
    if (req.method === 'OPTIONS') return send(204);
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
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
      if (p.startsWith('/dl/')) { const f = drive.get(decodeURIComponent(p.slice(4))); return f ? send(200, f.text) : send(404, { error: { code: 'itemNotFound' } }); }
      if (!/^Bearer AT\d+$/.test(req.headers.authorization || '')) return send(401, { error: { code: 'InvalidAuthenticationToken' } });
      const base = u.origin === 'http://x' ? `http://${req.headers.host}` : u.origin;
      const list = /\/me\/drive\/special\/approot:\/notes:\/children$/.exec(p);
      if (list && req.method === 'GET') {
        if (!drive.size) return send(404, { error: { code: 'itemNotFound' } });
        return send(200, { value: [...drive].map(([name, f]) => ({ name, eTag: f.etag, file: {}, '@microsoft.graph.downloadUrl': `${base}/dl/${encodeURIComponent(name)}` })) });
      }
      const item = /\/me\/drive\/special\/approot:\/notes\/([^:]+?)(:\/content)?$/.exec(p);
      if (item) {
        const name = decodeURIComponent(item[1]), f = drive.get(name), m = req.headers['if-match'];
        if (m && (!f || f.etag !== m)) return send(412, { error: { code: 'resourceModified' } });
        if (req.method === 'PUT') { stats.puts++; const etag = `"{E${++n}},1"`; drive.set(name, { text: body, etag }); return send(f ? 200 : 201, { name, eTag: etag, file: {} }); }
        if (req.method === 'DELETE') { stats.deletes++; drive.delete(name); return send(204); }
      }
      send(404, { error: { code: 'itemNotFound' } });
    });
  });
  return new Promise((res) => server.listen(0, '127.0.0.1', () => res({
    url: `http://127.0.0.1:${server.address().port}`, drive, stats,
    /** Make every refresh token stop working (a day away, say). */
    expire: () => refresh.clear(),
    close: () => new Promise((r) => server.close(r)),
  })));
}
module.exports = { start };
