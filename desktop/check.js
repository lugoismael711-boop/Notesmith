// Before a release goes out: the program that was just built types out a few spoken words, with the real speech files.
// node check.js [the program] (after electron-builder; on Windows, where releases are built). Fails if it can't.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { unpack } = require('./typist.js');

const exe = process.argv[2] || path.join(__dirname, 'dist', 'win-unpacked', 'Notesmith.exe');
const src = fs.readFileSync(path.join(__dirname, 'speech.js'), 'utf8'), url = /url: '([^']+)'/.exec(src)[1], sum = /sum: '([0-9a-f]{64})'/.exec(src)[1];

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notesmith-check-')), file = process.env.SPEECH_FILE || path.join(tmp, 'speech.tar.bz2'), dir = path.join(tmp, 'model'), out = path.join(tmp, 'said.txt');
  for (let i = 1; !fs.existsSync(file); i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); await fs.promises.writeFile(file + '.part', r.body); fs.renameSync(file + '.part', file); } catch (e) { console.log(`The speech files, try ${i}: ${e.message}`); if (i === 4) throw e; await new Promise((r) => setTimeout(r, 15000)); }
  }
  await unpack(file, dir, sum, () => {}, true);
  console.log('The speech files are here, and what they should be.');
  const t = Date.now(), code = await new Promise((res, rej) => { const c = spawn(exe, [...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--check-speech', dir, path.join(dir, 'en.wav'), out], { stdio: 'inherit', env: { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data') } }), k = setTimeout(() => { c.kill(); rej(new Error('It took too long')); }, 240000); c.on('error', rej); c.on('exit', (x) => { clearTimeout(k); res(x); }); });
  const said = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  console.log(`The program heard (${((Date.now() - t) / 1000).toFixed(1)} s): ${said}`);
  if (code || !/ask what you can do for your country/i.test(said)) throw new Error('It doesn’t type out what’s said');
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
