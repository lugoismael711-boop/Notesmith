// What was said in a recording, typed out on this computer (sherpa-onnx, with NVIDIA's Parakeet model): nothing is sent anywhere.
// It runs apart from the rest of the program (a utility process), so nothing waits for it, and it's let go when there's no more to do.
// In: { do: 'unpack', file, dir, sum } · { do: 'open', dir } · { do: 'start', id, rate, voices (their folder, to say who's talking too) } · { do: 'chunk', id, n, samples } · { do: 'end', id } · { do: 'drop', id }.
// Out: { is: 'unpacking', done, total } · { is: 'unpacked', why } · { is: 'open' } · { is: 'took', id, n } · { is: 'lines', id, lines: [[second, words]], upTo } · { is: 'step', id, step: 'voices' } · { is: 'who', id, parts: [[second, words, voice, the second of its line]] or null, why } · { is: 'done', id } · { is: 'bad', id, why }.
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { openVoices, listener, whose } = require('./voices.js');

const MIN = 18, MAX = 28;          // seconds typed out at a time: cut where it's quietest

/** Where to cut `a` (samples, `rate` a second): the middle of the quietest 0.3 s between MIN and MAX seconds. */
function quietest(a, rate) {
  const w = Math.round(rate * 0.3), step = Math.round(rate * 0.05), to = Math.min(a.length, MAX * rate);
  let best = to, low = Infinity;
  for (let i = MIN * rate; i + w <= to; i += step) {
    let e = 0;
    for (let k = i; k < i + w; k += 4) e += a[k] * a[k];
    if (e < low) { low = e; best = i + (w >> 1); }
  }
  return best;
}

const ends = (t) => /[.?!…]["”']?$/.test(t);
/** The words heard, and when: [{ t, s, e }] (from and to, in seconds of the recording). */
function wordsIn(r, from) {
  const out = [], T = r.timestamps || [], D = r.durations || [];
  (r.tokens || []).forEach((x, i) => {
    const t = x.replace(/▁/g, ' '), s = from + (T[i] || 0), e = s + (D[i] || 0.1), w = out[out.length - 1];
    if (!w || /^\s/.test(t)) out.push({ t, s, e }); else { w.t += t; w.e = e; }
  });
  if (!out.length && r.text) out.push({ t: r.text, s: from, e: from });
  return out;
}
/** Words as lines: a sentence or two each, and a new one after a silence. → [[its first word, the one after its last]] */
function linesIn(words) {
  const out = [];
  let from = 0, text = '';
  words.forEach((w, i) => {
    const gap = i ? w.s - words[i - 1].e : 0;
    if (i && text && ((ends(text) && (text.length >= 45 || gap > 0.5)) || gap > 2 || (text.length > 240 && /[,;:]$/.test(text)))) { out.push([from, i]); from = i; text = ''; }
    text += w.t;
  });
  if (words.length) out.push([from, words.length]);
  return out;
}
const words1 = (words, a, b) => words.slice(a, b).map((w) => w.t).join('').replace(/\s+/g, ' ').trim();
const second = (s) => Math.round(s * 10) / 10;
/** → [[second, words]] */
const linesOf = (r, from) => { const w = wordsIn(r, from); return linesIn(w).map(([a, b]) => [second(w[a].s), words1(w, a, b)]).filter((l) => /[\p{L}\p{N}]/u.test(l[1])); };
/** The lines again, each only what one voice says. `turns`: who talked when (voices.js). → [[second, words, voice, the second of the line it's of]] */
function byVoice(pieces, turns) {
  const all = pieces.flat(), v = whose(all.map((w) => ({ s: w.s, e: w.e, end: ends(w.t) })), turns), out = [];
  let k = 0;
  for (const words of pieces) {
    for (const [a, b] of linesIn(words)) {
      if (!/[\p{L}\p{N}]/u.test(words1(words, a, b))) continue;
      for (let i = a; i < b;) {
        let j = i + 1;
        while (j < b && v[k + j] === v[k + i]) j++;
        out.push([second(words[i].s), words1(words, i, j), v[k + i], second(words[a].s)]);
        i = j;
      }
    }
    k += words.length;
  }
  return out;
}

/** The model. NOTESMITH_SPEECH=pretend (tests): says how long each piece is, instead. */
function open(dir) {
  if (process.env.NOTESMITH_SPEECH === 'pretend') return (samples, rate) => { let p = 0; for (const v of samples) p = Math.max(p, Math.abs(v)); return p < 0.001 ? { tokens: [] } : { tokens: [' This', ' is', ` ${Math.round(samples.length / rate)}`, ' seconds', ' of', ' pretend', ' speech', '.', ' We’ll', ' price', ' the', ' wider', ' door', ' by', ' Wednesday', '.'], timestamps: Array.from({ length: 16 }, (_, i) => i * 0.3 + (i > 7 ? 1 : 0)), durations: Array(16).fill(0.3) }; };
  const sherpa = require('sherpa-onnx-node'), at = (f) => path.join(dir, f);
  const rec = new sherpa.OfflineRecognizer({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { transducer: { encoder: at('encoder.int8.onnx'), decoder: at('decoder.int8.onnx'), joiner: at('joiner.int8.onnx') }, tokens: at('tokens.txt'), modelType: 'nemo_transducer',
      numThreads: Math.min(4, Math.max(1, Math.floor(os.cpus().length / 2))), provider: 'cpu', debug: 0 },
    decodingMethod: 'greedy_search',
  });
  return (samples, rate) => { const st = rec.createStream(); st.acceptWaveform({ samples, sampleRate: rate }); rec.decode(st); return rec.getResult(st); };
}

/** Takes a recording a chunk at a time, and says its lines as they're typed out. `voices` (voices.js's listener): and then who said them. */
function typist(hear, rate, say, voices = null) {
  let buf = new Float32Array(0), done = 0, bad = '';          // what's waiting, and how many samples are typed out
  const pieces = [], run = (n) => { const a = buf.slice(0, n), from = done / rate, r = hear(a, rate); buf = buf.slice(n); done += n; if (voices) pieces.push(wordsIn(r, from)); say(linesOf(r, from), done / rate); };
  const listen = (f) => { if (voices && !bad) try { return f(); } catch (e) { bad = String((e && e.message) || e); } return null; };      // (what's said is there without it)
  return {
    take(a) { listen(() => voices.take(a)); const b = new Float32Array(buf.length + a.length); b.set(buf); b.set(a, buf.length); buf = b; while (buf.length >= MAX * rate) run(quietest(buf, rate)); },
    end() { if (buf.length > rate * 0.2) run(buf.length); },
    who() { const turns = listen(() => voices.end()) || [], parts = turns.length && listen(() => byVoice(pieces, turns)); return { parts: parts || null, why: bad || (voices && !turns.length ? 'no voices were heard' : '') }; },
  };
}

/** The speech files, out of what was downloaded (a .tar.bz2: done here, as older Windows can't): only whole, and only the ones it should be (`sum`, its SHA-256). */
async function unpack(file, dir, sum, say = () => {}, examples = false) {
  await fs.promises.rm(dir, { recursive: true, force: true });
  await fs.promises.mkdir(dir, { recursive: true });
  const total = (await fs.promises.stat(file)).size, hash = crypto.createHash('sha256'), src = fs.createReadStream(file, { highWaterMark: 1 << 20 });
  let done = 0, told = 0;
  src.on('data', (c) => { hash.update(c); done += c.length; if (done - told > total / 100) { told = done; say(done, total); } });
  const out = src.pipe(require('unbzip2-stream')());
  src.on('error', (e) => out.emit('error', e));
  let buf = Buffer.alloc(0), left = 0, pad = 0, to = null;
  for await (const c of readable(out)) {
    buf = buf.length ? Buffer.concat([buf, c]) : c;
    for (;;) {
      if (left) {                                  // in a file
        const part = buf.subarray(0, Math.min(left, buf.length));
        if (!part.length) break;
        if (to) await to.write(part);
        left -= part.length; buf = buf.subarray(part.length);
        if (left) break;
        if (to) { await to.close(); to = null; }
      }
      if (pad) { const k = Math.min(pad, buf.length); buf = buf.subarray(k); pad -= k; if (pad) break; }
      if (buf.length < 512) break;
      const head = buf.subarray(0, 512), text = (a, b) => head.toString('latin1', a, b).replace(/\0.*$/s, '').trim(), name = text(0, 100), size = parseInt(text(124, 136), 8) || 0, kind = String.fromCharCode(head[156] || 48);
      buf = buf.subarray(512);
      if (!name) continue;
      left = size; pad = (512 - (size % 512)) % 512;
      const parts = name.split('/').filter((x) => x && x !== '.');
      if (kind === '0' && (parts.length === 2 || (examples && parts.length === 3)) && parts.slice(1).every((x) => /^[\w.-]+$/.test(x)) && size) to = await fs.promises.open(path.join(dir, parts[parts.length - 1]), 'w');      // (its examples, in a folder of their own, are only for checking)
      else if (kind === '0' && !size) left = 0;
    }
  }
  if (left || to) throw new Error('it’s not all there');
  if (hash.digest('hex') !== sum) throw new Error('it isn’t what it should be');
}
/** A stream of the older kind, a piece at a time, waiting while each is used. */
async function* readable(s) {
  const q = [];
  let end = false, bad = null, wake = () => {};
  s.on('data', (d) => { q.push(d); if (q.length > 8) s.pause(); wake(); });
  s.on('end', () => { end = true; wake(); });
  s.on('error', (e) => { bad = e; wake(); });
  for (;;) {
    if (bad) throw bad;
    if (q.length) { const d = q.shift(); if (q.length < 4) s.resume(); yield Buffer.from(d.buffer, d.byteOffset, d.byteLength); } else if (end) return; else await new Promise((r) => { wake = r; });
  }
}

module.exports = { linesOf, wordsIn, byVoice, quietest, typist, open, unpack };

if (process.parentPort) {
  const out = (m) => process.parentPort.postMessage(m), jobs = new Map();
  let hear = null, voices = null;
  const ears = (dir) => { if (dir && !voices) try { voices = openVoices(dir); } catch (e) { console.warn('voices', e); } return dir ? voices : null; };
  try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* as it is, then */ }
  process.parentPort.on('message', ({ data: m }) => {
    if (m.do === 'unpack') return unpack(m.file, m.dir, m.sum, (done, total) => out({ is: 'unpacking', done, total })).then(() => out({ is: 'unpacked', why: '' }), (e) => out({ is: 'unpacked', why: String((e && e.message) || e) }));
    try {
      if (m.do === 'open') { hear = hear || open(m.dir); out({ is: 'open' }); }
      else if (m.do === 'start') { const v = ears(m.voices); jobs.set(m.id, Object.assign(typist(hear, m.rate, (lines, upTo) => out({ is: 'lines', id: m.id, lines, upTo }), v && listener(v, m.rate)), { v: !!m.voices })); }
      else if (m.do === 'chunk') { const j = jobs.get(m.id); if (j) j.take(Float32Array.from(m.samples, (v) => v / 32768)); out({ is: 'took', id: m.id, n: m.n }); }
      else if (m.do === 'end') { const j = jobs.get(m.id); if (j) { j.end(); if (j.v) { out({ is: 'step', id: m.id, step: 'voices' }); out({ is: 'who', id: m.id, ...j.who() }); } jobs.delete(m.id); out({ is: 'done', id: m.id }); } }
      else if (m.do === 'drop') jobs.delete(m.id);
    } catch (e) { if (m.id) jobs.delete(m.id); out({ is: 'bad', id: m.id || '', why: String((e && e.message) || e) }); }
  });
}
