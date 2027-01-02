// Typing out recordings in the Windows program (Electron): getting the speech files, reading the sound, and the words under it.
// The speech files and the part that hears are stand-ins (NOTESMITH_SPEECH=pretend); the release is checked with the real ones
// (desktop/check.js). Run: cd desktop && npm install; then xvfb-run node tests/typeout.test.js
const { _electron: electron } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), OUT = process.env.OUT;
let failed = 0;
const ok = (c, m, x) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '  → ' + JSON.stringify(x).slice(0, 900))); if (!c) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notesmith-typeout-')), docs = path.join(tmp, 'Documents'), src = path.join(tmp, 'speech-model');
  fs.mkdirSync(docs); fs.mkdirSync(path.join(src, 'test_wavs'), { recursive: true });
  fs.writeFileSync(path.join(src, 'encoder.int8.onnx'), crypto.randomBytes(3_000_000)); fs.writeFileSync(path.join(src, 'tokens.txt'), 'a 1\n'); fs.writeFileSync(path.join(src, 'test_wavs', 'en.wav'), 'x'.repeat(900));
  execFileSync('tar', ['cjf', path.join(tmp, 'm.tar.bz2'), '-C', tmp, 'speech-model']);
  const file = fs.readFileSync(path.join(tmp, 'm.tar.bz2')), sum = crypto.createHash('sha256').update(file).digest('hex'), asked = [], voicesAsked = [], sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
  // the two that tell voices apart: one file of a .tar.bz2, and one as it is
  fs.mkdirSync(path.join(tmp, 'turns')); fs.writeFileSync(path.join(tmp, 'turns', 'model.int8.onnx'), crypto.randomBytes(200_000)); fs.writeFileSync(path.join(tmp, 'turns', 'model.onnx'), 'not this one'); execFileSync('tar', ['cjf', path.join(tmp, 't.tar.bz2'), '-C', tmp, 'turns']);
  const V = { '/t.tar.bz2': fs.readFileSync(path.join(tmp, 't.tar.bz2')), '/v.onnx': crypto.randomBytes(500_000) };
  let noVoices = true;
  let spoil = true, cut = true;
  const server = http.createServer((req, res) => {
    if (V[req.url]) { voicesAsked.push(req.url); const b = noVoices && req.url === '/v.onnx' ? Buffer.concat([V[req.url].subarray(0, -4), Buffer.from('oops')]) : V[req.url]; res.writeHead(200, { 'content-length': b.length }); res.end(b); return; }
    const from = +((/bytes=(\d+)-/.exec(req.headers.range || '') || [])[1] || 0), body = spoil ? Buffer.concat([file.subarray(0, -4), Buffer.from('oops')]) : file;
    asked.push(from);
    res.writeHead(from ? 206 : 200, { 'content-length': body.length - from });
    if (!spoil && cut) { cut = false; res.write(body.subarray(from, 1_200_000)); setTimeout(() => res.destroy(), 400); return; }      // the connection drops
    let i = from; const go = () => { if (i >= body.length) return res.end(); res.write(body.subarray(i, i += 400_000)); setTimeout(go, 60); }; go();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const open = () => electron.launch({ executablePath: require(path.join(ROOT, 'desktop', 'node_modules', 'electron')), args: [path.join(ROOT, 'desktop'), '--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    env: { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data'), NOTESMITH_NO_OUTLOOK: '1', NOTESMITH_SPEECH: 'pretend', NOTESMITH_VOICE_FILES: JSON.stringify([{ url: `http://127.0.0.1:${server.address().port}/t.tar.bz2`, sum: sha(V['/t.tar.bz2']), size: V['/t.tar.bz2'].length, take: 'model.int8.onnx', as: 'turns.onnx' }, { url: `http://127.0.0.1:${server.address().port}/v.onnx`, sum: sha(V['/v.onnx']), size: V['/v.onnx'].length, as: 'voices.onnx' }]), NOTESMITH_SPEECH_FILES: JSON.stringify({ url: `http://127.0.0.1:${server.address().port}/m.tar.bz2`, sum, size: file.length }) } });
  const app = await open(), page = await app.firstWindow(), errs = [];
  await app.evaluate(({ app: a }, d) => a.setPath('documents', d), docs);
  page.setDefaultTimeout(15000); page.on('pageerror', (e) => errs.push(e.stack));
  await page.waitForFunction(() => window.__notesmith);
  const tone = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'tone.m4a')).toString('base64');
  await page.evaluate(async (tone) => {
    const day = new Date().toLocaleDateString('en-CA'), at = new Date(Date.now() - 36e5).toISOString(), blob = new Blob([Uint8Array.from(atob(tone), (c) => c.charCodeAt(0))], { type: 'audio/mp4' });
    const db = await new Promise((res) => { const r = indexedDB.open('notesmith'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['notes', 'media'], 'readwrite');
    tx.objectStore('media').put({ id: 'r1', kind: 'file', blob, name: 'r1.m4a', type: 'audio/mp4', size: blob.size });
    tx.objectStore('media').put({ id: 'bad', kind: 'file', blob: new Blob(['not a sound at all, nothing like one']), name: 'memo.m4a', type: 'audio/mp4', size: 35 });
    tx.objectStore('notes').put({ id: 'd0', type: 'journal', day, title: '', created: at, updated: at, blocks: [], items: [{ id: 'i1', text: '[Recording 2:10 PM · 0:35](sound:r1)', indent: 0 }] });
    tx.objectStore('notes').put({ id: 'n1', type: 'note', title: 'Site walk', created: at, updated: at, blocks: [{ id: 'b0', type: 'text', text: '' }, { id: 'b1', type: 'file', media: 'bad', name: 'memo.m4a', view: 's' }, { id: 'b2', type: 'text', text: '' }] });
    await new Promise((res) => { tx.oncomplete = res; }); db.close(); location.hash = '#/n/d0'; location.reload();
  }, tone);
  const said = (id) => page.evaluate((id) => { for (const n of window.__notesmith.notes) if (n.said && n.said[id]) return n.said[id].words || null; return null; }, id);
  const box = () => page.textContent('.sd >> visible=true').catch(() => ''), until = (re, sel = '.sd') => page.waitForFunction(([re, sel]) => [...document.querySelectorAll(sel)].some((x) => new RegExp(re).test(x.textContent)), [re, sel]).then(() => true, () => false);

  console.log('Asked first');
  ok(await until('Type out what was said'), 'a recording offers to be typed out');
  await page.click('.sd [data-do="setup"]'); await page.waitForSelector('.dlg');
  ok(/isn’t sent anywhere/.test(await page.textContent('.dlg')) && new RegExp(` ${Math.round((file.length + V['/t.tar.bz2'].length + V['/v.onnx'].length) / 1e6)} MB`).test(await page.textContent('.dlg')), 'it says what it does, and how big the download is', await page.textContent('.dlg'));
  await page.click('.dlg button[value="cancel"]'); await wait(200); ok(!asked.length && /Type out/.test(await box()), 'Not now: nothing’s downloaded');

  console.log('The speech files');
  await page.click('.sd [data-do="setup"]'); await page.click('.dlg button[value="ok"]');
  ok(await until('Getting the speech files… \\d+% of'), 'how far the download is, under the recording');
  ok(await until('couldn’t be downloaded: the download was damaged on the way', '#toast'), 'not what it should be: it isn’t used', await page.textContent('#toast'));
  const dir = path.join(tmp, 'data', 'speech'), here = () => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : []);
  ok(!here().some((x) => /ready|part/.test(x)) && !(await said('r1')), 'and nothing of it is kept', here());
  spoil = false; asked.length = 0;
  await page.click('#toast button'); await page.click('.dlg button[value="ok"]');
  ok(await until('What tells voices apart couldn’t be downloaded: the download was damaged', '#toast'), 'downloaded again: it’s here; what tells voices apart isn’t what it should be, so it isn’t used', [await page.textContent('#toast'), asked]);
  ok(asked.length === 2 && asked[0] === 0 && asked[1] > 0, 'the connection dropped on the way: it went on from there', asked);
  ok(here().filter((x) => /\./.test(path.basename(x))).map((x) => path.basename(x)).sort().join() === 'encoder.int8.onnx,tokens.txt,turns.onnx', 'only what’s needed is kept, and the download isn’t', here());

  console.log('Typed out');
  ok(await until('“This is \\d+ seconds of pretend speech'), 'then by itself: the words under the recording', await box());
  const w = await said('r1'); ok(w && w.length === 4 && w[0][0] === 0 && w[2][0] > 17 && w[2][0] < 29 && Math.abs(w[2][0] + +/(\d+) seconds/.exec(w[2][1])[1] - 35) <= 1.5, 'an .m4a, a part at a time, to its end, each line at its time', w);
  await page.click('.sd-top'); await page.click('.sd-l >> nth=2'); await wait(400); ok(await page.evaluate((t) => { const a = document.querySelector('.jn-sound audio'); return !a.paused && a.currentTime >= t - 0.1 && a.currentTime < t + 3; }, w[2][0]), 'tapped: it plays from there'); await page.evaluate(() => document.querySelector('.jn-sound audio').pause());
  if (OUT) await page.screenshot({ path: OUT + '/typeout.png' });

  console.log('Who said it');
  const kept = (id) => page.evaluate((id) => window.__notesmith.notes.map((n) => n.said && n.said[id]).find((s) => s && s.words), id);
  ok(!(await kept('r1')).who && /Tell who said what/.test(await box()), 'typed out without it: it can be told after', await box());
  await page.click('.sd-l >> nth=1'); await page.click('.sd [data-do="more"]'); await page.click('.menu [data-v="fix"]'); await page.fill('#fx-text', 'We’ll price the other door by Friday.'); await page.click('#fx-all'); await page.click('.dlg button[value="ok"]'); await wait(300); const fixed = (await kept('r1')).words;
  noVoices = false; voicesAsked.length = 0; await page.click('.sd [data-do="who"]'); await page.waitForSelector('.dlg'); ok(/isn’t sent anywhere/.test(await page.textContent('.dlg')) && / 1 MB/.test(await page.textContent('.dlg')), 'asked first, with how big it is', await page.textContent('.dlg'));
  await page.click('.dlg button[value="cancel"]'); await wait(200); ok(!voicesAsked.length, 'Not now: nothing’s downloaded'); await page.click('.sd [data-do="who"]'); await page.click('.dlg button[value="ok"]');
  ok(await until('^2 voices: tap one to say who it is', '#toast'), 'downloaded, and told', [await page.textContent('#toast'), await box(), voicesAsked]);
  const k = await kept('r1'); ok(JSON.stringify(k.words) === JSON.stringify(fixed) && k.words[1][1] === 'We’ll price the other door by Friday.' && k.who.length === 2 && k.who[0].join() === '0,0' && k.who[1][0] === k.words[2][0] && k.who[1][1] === 1, 'the words are as they were, the one put right too; and whose each is', [k, fixed]);
  ok((await page.$$eval('.sd-v', (l) => l.map((x) => x.textContent))).join() === 'Voice 1Who’s this?,Voice 2Who’s this?' && !/Tell who said what/.test(await box()), 'over the lines', await box());
  ok(here().filter((x) => /\./.test(path.basename(x))).map((x) => path.basename(x)).sort().join() === 'encoder.int8.onnx,tokens.txt,turns.onnx,voices.onnx' && !here().some((x) => /part|unpacked/.test(x)), 'only what’s needed is kept of it', here());
  if (OUT) await page.screenshot({ path: OUT + '/typeout-who.png' });

  console.log('A new recording');
  await page.click('#note-menu'); await page.click('.menu [data-v="rec"]'); await page.waitForSelector('#rec-bar'); await wait(3200); await page.click('#rec-bar .rec-stop');
  await page.waitForFunction(() => document.querySelectorAll('.jn-sound').length === 2); const id = await page.evaluate(() => document.querySelectorAll('.jn-sound')[1].dataset.sound);
  await page.waitForFunction((id) => window.__notesmith.notes.some((n) => n.said && n.said[id] && n.said[id].words), id).catch(() => {});
  const w2 = await said(id); ok(w2 && w2.length === 2 && /^This is [23] seconds/.test(w2[0][1]), 'made here: typed out by itself', w2); const k2 = await kept(id); ok(k2.who && k2.who.length === 1 && (await page.$$('.sd-v')).length <= 2, 'and with who says it; one voice alone has no name over it', k2);

  console.log('What can’t be');
  await page.evaluate(() => { location.hash = '#/n/n1'; }); ok(await until('Type out what was said', '.blk-file .sd'), 'a sound file that was added: only if you ask');
  await page.click('.blk-file [data-do="type"]'); ok(await until('couldn’t be typed out: its sound can’t be read\\.Try again', '.blk-file .sd'), 'one that isn’t sound: it says so', await box());
  await page.evaluate(() => { location.hash = '#/n/d0'; }); await page.waitForSelector('.jn-sound .sd-top'); await wait(200); if (!(await page.$('.sd-l'))) await page.click('.sd-top'); await page.click('.sd-l >> nth=0'); await page.evaluate(() => document.querySelector('.jn-sound audio').pause());
  // the part that types goes away in the middle of it
  const pid = () => app.evaluate(({ app: a }) => (a.getAppMetrics().find((m) => /typing out/.test(m.name || m.serviceName || '')) || {}).pid);
  const was = await pid(); ok(was > 0, 'it types apart from the program', was); process.kill(was); await wait(500);
  await page.click('.sd [data-do="more"]'); await page.click('.menu [data-v="again"]'); await wait(300); ok(await until('What was said'), 'gone, it’s started again when it’s needed'); await page.waitForFunction(() => !/Typing|next/.test(document.querySelector('.sd').textContent)); ok((await said('r1')).length === 4 && (await pid()) !== was, 'typed out again', [await box()]);

  console.log('Turned off');
  await page.click('.sd [data-do="more"]'); await page.click('.menu [data-v="off"]'); await page.click('.dlg button[value="ok"]'); ok(await until('aren’t typed out on this computer any more', '#toast'), 'turned off on this computer');
  ok(!here().length && (await said('r1')).length === 4, 'its files are gone; the words stay', here());
  ok(!errs.length, 'no errors', errs);
  await app.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `${failed} failed` : 'All passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
