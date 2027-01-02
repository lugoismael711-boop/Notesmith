// Typing out recordings on this computer: getting the speech files, and the ones that tell voices apart (once, when you say so), and keeping the part that
// types (typist.js) going while there's something to do. Nothing of a recording leaves the computer.
const { app, ipcMain, net, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const fsp = fs.promises;

const { FILES, VOICES } = require('./speech-files.js');
const IDLE = 45000;
const folder = () => path.join(app.getPath('userData'), 'speech'), model = () => process.env.NOTESMITH_SPEECH_DIR || path.join(folder(), FILES.sum.slice(0, 12)), mark = () => path.join(model(), 'ready');
const ready = () => !!process.env.NOTESMITH_SPEECH_DIR || fs.existsSync(mark());
// and those that tell who's talking (they came later: a computer can have the others already)
const voiceDir = () => process.env.NOTESMITH_VOICE_DIR || path.join(folder(), 'voices-' + VOICES.map((x) => x.sum.slice(0, 6)).join('-'));
const voicesReady = () => !!process.env.NOTESMITH_VOICE_DIR || (VOICES.length > 0 && fs.existsSync(path.join(voiceDir(), 'ready')));
const needed = () => [...(ready() ? [] : [FILES]), ...(voicesReady() ? [] : VOICES)], sizeOf = (l) => l.reduce((n, x) => n + x.size, 0);
const able = () => { try { require.resolve('sherpa-onnx-node'); return process.platform !== 'win32' || process.arch === 'x64'; } catch { return false; } };

module.exports = speech;
speech.FILES = FILES;
function speech(tell) {
  let child = null, opening = null, idle = null, busy = 0, getting = null;

  // ---------- the part that types ----------
  function worker() {
    if (child) return child;
    const c = utilityProcess.fork(path.join(__dirname, 'typist.js'), [], { serviceName: 'Notesmith: typing out recordings', stdio: 'ignore' });
    child = c;
    c.on('message', (m) => { if (m.is === 'done' || (m.is === 'bad' && m.id)) rest(-1); c.emit('told', m); if (!['open', 'unpacking', 'unpacked'].includes(m.is)) tell(m); });
    c.on('exit', () => { if (child !== c) return; child = null; opening = null; busy = 0; c.emit('told', { is: 'gone' }); tell({ is: 'bad', id: '', why: 'it stopped' }); });
    return c;
  }
  /** Nothing to do for a while: its memory (over a gigabyte) is given back. */
  function rest(k = 0) {
    busy = Math.max(0, busy + k);
    clearTimeout(idle);
    if (!busy) idle = setTimeout(() => { const c = child; child = null; opening = null; if (c) c.kill(); }, IDLE);
  }
  const answer = (c, kinds, each = () => {}) => new Promise((res) => { const on = (m) => { if (kinds.includes(m.is)) { c.off('told', on); res(m); } else each(m); }; c.on('told', on); });
  function open() {
    if (!opening) {
      const c = worker();
      opening = answer(c, ['open', 'bad', 'gone']).then((m) => { if (m.is !== 'open') { opening = null; throw new Error(m.why || 'it stopped'); } });
      c.postMessage({ do: 'open', dir: model() });
    }
    return opening;
  }

  // ---------- the speech files ----------
  /** One of them, to the folder. `before`: how much is here of them all, `total`. */
  async function download(FILES, name, stop, before, total) {
    const part = path.join(folder(), name);
    await fsp.mkdir(folder(), { recursive: true });
    try { const d = await fsp.statfs(folder()); if (d.bavail * d.bsize < (FILES.room || 0)) throw Object.assign(new Error('there isn’t enough room on the disk: it needs 1.3 GB free'), { plain: true }); } catch (e) { if (e.plain) throw e; }
    let have = await fsp.stat(part).then((s) => s.size, () => 0), tries = 0;
    if (have > FILES.size) { await fsp.rm(part, { force: true }); have = 0; }
    while (have < FILES.size) {                    // where it was cut off, it goes on from there
      const from = have;
      try {
        const r = await net.fetch(FILES.url, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: stop.signal });
        if (!r.ok) throw new Error(`the download site says ${r.status}`);
        if (have && r.status !== 206) have = 0;    // from the start, then
        const to = await fsp.open(part, have ? 'a' : 'w');
        try {
          let told = 0;
          for (const reader = r.body.getReader(); ;) {
            const { done, value } = await reader.read();
            if (done) break;
            await to.write(value);
            have += value.length;
            if (Date.now() - told > 300) { told = Date.now(); getting = { done: before + have, total, step: 'download' }; tell({ is: 'getting', ...getting }); }
            tries = 0;
          }
        } finally { await to.close(); }
        if (have === from) throw new Error('nothing came');
        if (have > FILES.size) throw Object.assign(new Error('it isn’t what it should be'), { spoiled: true });
      } catch (e) {
        if (stop.signal.aborted) throw new Error('stopped');
        if (e.spoiled || ++tries > 4) { if (e.spoiled) await fsp.rm(part, { force: true }); throw e; }
        await new Promise((res) => setTimeout(res, tries * 2000));
        have = await fsp.stat(part).then((s) => s.size, () => 0);
      }
    }
    return part;
  }
  /** What's in a .tar.bz2, in a folder (typist.js does it). */
  async function unpack(part, dir, sum, each = () => {}) {
    const c = worker();
    rest(1);
    try {
      const done = answer(c, ['unpacked', 'gone'], (m) => { if (m.is === 'unpacking') each(m); });
      c.postMessage({ do: 'unpack', file: part, dir, sum });
      const m = await done;
      if (m.is === 'gone' || m.why) { console.warn('speech files', m); if (m.why) { await fsp.rm(part, { force: true }); await fsp.rm(dir, { recursive: true, force: true }); } throw new Error(m.why ? 'the download was damaged on the way' : 'it stopped'); }
    } finally { rest(-1); }
  }
  let going = null, stop = null;
  function get() {
    const todo = needed(), total = sizeOf(todo);
    if (!todo.length) return Promise.resolve();
    if (!going) {
      stop = new AbortController();
      getting = { done: 0, total, step: 'download' };
      going = (async () => {
        let before = 0;
        if (todo.includes(FILES)) {
          const part = await download(FILES, 'download.part', stop, 0, total), dir = model(), each = (m) => { getting = { done: m.done, total: m.total, step: 'unpack' }; tell({ is: 'getting', ...getting }); };
          each({ done: 0, total: FILES.size });
          await unpack(part, dir, FILES.sum, each);
          await fsp.writeFile(path.join(dir, 'ready'), FILES.sum);
          await fsp.rm(part, { force: true });
          before = FILES.size;
        }
        if (todo.length === 1 && todo[0] === FILES) return;
        const dir = voiceDir();
        await fsp.mkdir(dir, { recursive: true });
        for (const [i, x] of VOICES.entries()) {
          const part = await download(x, `voices-${i}.part`, stop, before, total), to = path.join(dir, x.as);
          if (x.take) {
            const own = path.join(dir, 'unpacked');
            await unpack(part, own, x.sum);
            await fsp.rename(path.join(own, x.take), to);
            await fsp.rm(own, { recursive: true, force: true });
            await fsp.rm(part, { force: true });
          } else {
            const hash = crypto.createHash('sha256');
            for await (const c of fs.createReadStream(part, { highWaterMark: 1 << 20 })) hash.update(c);
            if (hash.digest('hex') !== x.sum) { await fsp.rm(part, { force: true }); throw new Error('the download was damaged on the way'); }
            await fsp.rename(part, to);
          }
          before += x.size;
        }
        await fsp.writeFile(path.join(dir, 'ready'), '');
      })().finally(() => { going = null; getting = null; });
    }
    return going;
  }

  ipcMain.handle('speech-info', () => ({ can: able(), ready: ready(), size: sizeOf(needed()), getting, voices: voicesReady(), tells: VOICES.length > 0 || voicesReady() }));
  ipcMain.handle('speech-get', async () => { try { await get(); return ''; } catch (e) { const t = String((e && e.message) || e); return /net::|fetch|network/i.test(t) ? 'the download site couldn’t be reached' : t; } });
  ipcMain.handle('speech-stop', () => { if (stop && going) stop.abort(); });
  ipcMain.handle('speech-remove', async () => { const c = child; child = null; opening = null; if (c) { c.kill(); await new Promise((r) => { c.once('exit', r); setTimeout(r, 3000); }); } await fsp.rm(folder(), { recursive: true, force: true }); });
  ipcMain.handle('speech-start', async (_e, { id, rate }) => {
    if (!ready()) return 'the speech files aren’t here';
    rest(1);
    try { await open(); child.postMessage({ do: 'start', id, rate, voices: voicesReady() ? voiceDir() : '' }); return ''; } catch (e) { rest(-1); return String((e && e.message) || e); }
  });
  ipcMain.on('speech', (_e, m) => { if (child && ['chunk', 'end', 'drop'].includes(m.do)) { child.postMessage(m); if (m.do === 'drop') rest(-1); } });
  app.on('before-quit', () => { const c = child; child = null; if (c) c.kill(); });

  /** --check-speech <folder with the speech files> <16-bit mono .wav> <where to say it> <folder with the voice files>: types it out, and says so, with who said it (the release is checked with it). */
  async function check(dir, wav, voices = '') {
    process.env.NOTESMITH_SPEECH_DIR = dir;
    const b = await fsp.readFile(wav), at = b.indexOf('data') + 8, rate = b.readUInt32LE(24), all = new Int16Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + ((b.length - at) & ~1)));
    await open();
    const c = child, lines = [];
    let who = null;
    const done = answer(c, ['done', 'bad', 'gone'], (m) => { if (m.is === 'lines') lines.push(...m.lines); if (m.is === 'who') who = m; });
    c.postMessage({ do: 'start', id: 'check', rate, voices });
    for (let i = 0, n = 0; i < all.length; i += rate, n++) c.postMessage({ do: 'chunk', id: 'check', n, samples: all.slice(i, i + rate) });
    c.postMessage({ do: 'end', id: 'check' });
    const m = await done;
    if (m.is !== 'done') throw new Error(m.why || 'it stopped');
    if (voices && !(who && who.parts)) throw new Error('who’s talking: ' + ((who && who.why) || 'nothing'));
    return who ? who.parts.map((p) => `${p[0]} [${p[2] + 1}] ${p[1]}`).join('\n') : lines.map((l) => l[1]).join(' ');
  }
  return { check };
}
