// Before a release goes out: the program that was just built types out a few spoken words, and two people talking, each told
// from the other, with the real speech files. node check.js [the program] (after electron-builder; on Windows, where releases
// are built; or with Electron and this folder). Fails if it can't. SPEECH_FILES: a folder that has the downloads already.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { unpack } = require('./typist.js');
const { FILES, VOICES, GH } = require('./speech-files.js');

const exe = process.argv[2] || path.join(__dirname, 'dist', 'win-unpacked', 'Notesmith.exe'), before = process.argv.slice(3);
const TALK = { url: GH + 'speaker-segmentation-models/2-two-speakers-en.wav', sum: 'ee9c33d34e8f0fda4b78277f609944a1565aa16e6e2146f4cb8f0efb0d70030b' };

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notesmith-check-')), dir = path.join(tmp, 'model'), voices = path.join(tmp, 'voices'), out = path.join(tmp, 'said.txt');
  const here = async ({ url, sum }, whole = true) => {
    const own = process.env.SPEECH_FILES && path.join(process.env.SPEECH_FILES, decodeURIComponent(url.split('/').pop())), file = own && fs.existsSync(own) ? own : path.join(tmp, path.basename(url));
    for (let i = 1; !fs.existsSync(file); i++) {
      try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); await fs.promises.writeFile(file + '.part', r.body); fs.renameSync(file + '.part', file); } catch (e) { console.log(`${path.basename(url)}, try ${i}: ${e.message}`); if (i === 4) throw e; await new Promise((r) => setTimeout(r, 15000)); }
    }
    if (whole && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sum) throw new Error(`${path.basename(url)} isn’t what it should be`);
    return file;
  };
  await unpack(await here(FILES, false), dir, FILES.sum, () => {}, true);
  fs.mkdirSync(voices);
  for (const x of VOICES) {
    const f = await here(x);
    if (x.take) { await unpack(f, path.join(tmp, 'one'), x.sum); fs.renameSync(path.join(tmp, 'one', x.take), path.join(voices, x.as)); } else fs.copyFileSync(f, path.join(voices, x.as));
  }
  const talk = await here(TALK);
  console.log('The speech files are here, and what they should be.');
  const hear = async (wav, more = []) => {
    fs.rmSync(out, { force: true });
    const t = Date.now(), code = await new Promise((res, rej) => { const c = spawn(exe, [...before, ...(process.platform === 'linux' ? ['--no-sandbox'] : []), '--check-speech', dir, wav, out, ...more], { stdio: 'inherit', env: { ...process.env, NOTESMITH_DATA: path.join(tmp, 'data') } }), k = setTimeout(() => { c.kill(); rej(new Error('It took too long')); }, 240000); c.on('error', rej); c.on('exit', (x) => { clearTimeout(k); res(x); }); });
    const said = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    console.log(`The program heard (${((Date.now() - t) / 1000).toFixed(1)} s): ${said}`);
    return code ? '' : said;
  };
  if (!/ask what you can do for your country/i.test(await hear(path.join(dir, 'en.wav')))) throw new Error('It doesn’t type out what’s said');
  const two = (await hear(talk, [voices])).split('\n'), by = (re) => (/\[(\d+)\]/.exec(two.find((l) => re.test(l)) || '') || [])[1];
  if (!by(/original computer/i) || !by(/the navy/i) || by(/original computer/i) === by(/the navy/i) || new Set(two.map((l) => (/\[(\d+)\]/.exec(l) || [])[1])).size !== 2) throw new Error('It doesn’t tell who’s talking');
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error(e); process.exit(1); });
