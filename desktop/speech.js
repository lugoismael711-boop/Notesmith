// Typing out recordings on this computer: getting the speech files (once, when you say so), and keeping the part that
// types (typist.js) going while there's something to do. Nothing of a recording leaves the computer.
const { app, ipcMain, net, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

// NVIDIA's Parakeet TDT 0.6b v3 (CC-BY-4.0), as sherpa-onnx has it. Tests: NOTESMITH_SPEECH_FILES='{"url":…,"sum":…,"size":…}'.
const FILES = process.env.NOTESMITH_SPEECH_FILES ? JSON.parse(process.env.NOTESMITH_SPEECH_FILES) : {
  url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2',
  sum: '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d', size: 488140948, room: 1.3e9,
};
const IDLE = 45000;
const folder = () => path.join(app.getPath('userData'), 'speech'), model = () => process.env.NOTESMITH_SPEECH_DIR || path.join(folder(), FILES.sum.slice(0, 12)), mark = () => path.join(model(), 'ready');
const ready = () => !!process.env.NOTESMITH_SPEECH_DIR || fs.existsSync(mark());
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
  async function download(stop) {
    const part = path.join(folder(), 'download.part');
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
            if (Date.now() - told > 300) { told = Date.now(); getting = { done: have, total: FILES.size, step: 'download' }; tell({ is: 'getting', ...getting }); }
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
  let going = null, stop = null;
  function get() {
    if (ready()) return Promise.resolve();
    if (!going) {
      stop = new AbortController();
      getting = { done: 0, total: FILES.size, step: 'download' };
      going = (async () => {
        const part = await download(stop), c = worker(), dir = model();
        rest(1);
        try {
          getting = { done: 0, total: FILES.size, step: 'unpack' };
          tell({ is: 'getting', ...getting });
          const done = answer(c, ['unpacked', 'gone'], (m) => { if (m.is === 'unpacking') { getting = { ...m, is: undefined, step: 'unpack' }; tell({ is: 'getting', done: m.done, total: m.total, step: 'unpack' }); } });
          c.postMessage({ do: 'unpack', file: part, dir, sum: FILES.sum });
          const m = await done;
          if (m.is === 'gone' || m.why) { console.warn('speech files', m); if (m.why) { await fsp.rm(part, { force: true }); await fsp.rm(dir, { recursive: true, force: true }); } throw new Error(m.why ? 'the download was damaged on the way' : 'it stopped'); }
          await fsp.writeFile(path.join(dir, 'ready'), FILES.sum);
          await fsp.rm(part, { force: true });
        } finally { rest(-1); }
      })().finally(() => { going = null; getting = null; });
    }
    return going;
  }

  ipcMain.handle('speech-info', () => ({ can: able(), ready: ready(), size: FILES.size, getting }));
  ipcMain.handle('speech-get', async () => { try { await get(); return ''; } catch (e) { const t = String((e && e.message) || e); return /net::|fetch|network/i.test(t) ? 'the download site couldn’t be reached' : t; } });
  ipcMain.handle('speech-stop', () => { if (stop && going) stop.abort(); });
  ipcMain.handle('speech-remove', async () => { const c = child; child = null; opening = null; if (c) { c.kill(); await new Promise((r) => { c.once('exit', r); setTimeout(r, 3000); }); } await fsp.rm(folder(), { recursive: true, force: true }); });
  ipcMain.handle('speech-start', async (_e, { id, rate }) => {
    if (!ready()) return 'the speech files aren’t here';
    rest(1);
    try { await open(); child.postMessage({ do: 'start', id, rate }); return ''; } catch (e) { rest(-1); return String((e && e.message) || e); }
  });
  ipcMain.on('speech', (_e, m) => { if (child && ['chunk', 'end', 'drop'].includes(m.do)) { child.postMessage(m); if (m.do === 'drop') rest(-1); } });
  app.on('before-quit', () => { const c = child; child = null; if (c) c.kill(); });

  /** --check-speech <folder with the speech files> <16-bit mono .wav>: types it out, and says so (the release is checked with it). */
  async function check(dir, wav) {
    process.env.NOTESMITH_SPEECH_DIR = dir;
    const b = await fsp.readFile(wav), at = b.indexOf('data') + 8, rate = b.readUInt32LE(24), all = new Int16Array(b.buffer.slice(b.byteOffset + at, b.byteOffset + at + ((b.length - at) & ~1)));
    await open();
    const c = child, lines = [], done = answer(c, ['done', 'bad', 'gone'], (m) => { if (m.is === 'lines') lines.push(...m.lines); });
    c.postMessage({ do: 'start', id: 'check', rate });
    for (let i = 0, n = 0; i < all.length; i += rate, n++) c.postMessage({ do: 'chunk', id: 'check', n, samples: all.slice(i, i + rate) });
    c.postMessage({ do: 'end', id: 'check' });
    const m = await done;
    if (m.is !== 'done') throw new Error(m.why || 'it stopped');
    return lines.map((l) => l[1]).join(' ');
  }
  return { check };
}
