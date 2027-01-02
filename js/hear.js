// Typing out recordings, in the Windows program: one at a time, read here a second at a time (an hour of sound is never
// in memory at once) and typed by the part of the program that does it on this computer (desktop/typist.js).
const D = (window.notesmithDesktop && window.notesmithDesktop.speech) || null;

// ---------- reading sound ----------

const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const name4 = (u8, i) => String.fromCharCode(u8[i], u8[i + 1], u8[i + 2], u8[i + 3]);
/** The boxes of an .m4a (or .mp4) between two places: [type, where what's in it starts, where it ends, where the box starts]. */
function* boxes(u8, from = 0, to = u8.length) {
  const v = view(u8);
  for (let i = from; i + 8 <= to;) {
    let size = v.getUint32(i), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(i + 8)); head = 16; } else if (size === 0) size = to - i;
    if (size < head) return;
    yield [name4(u8, i + 4), i + head, Math.min(to, i + size), i];
    i += size;
  }
}
const inside = (u8, b, ...path) => { for (const t of path) { let hit = null; if (b) for (const x of boxes(u8, b[1], b[2])) if (x[0] === t) { hit = x; break; } b = hit; } return b; };

/**
 * The sound in an .m4a: how to decode it, and its packets in order, [where, how long (bytes), when (seconds)]. Plain ones, and
 * those written in pieces as they're recorded (an iPhone's, this program's). null: there's none that can be read here.
 */
export function readM4a(u8) {
  const v = view(u8), tops = [...boxes(u8)], moov = tops.find((b) => b[0] === 'moov');
  if (!moov || tops[0][0] !== 'ftyp') return null;
  let trak = null;
  for (const t of boxes(u8, moov[1], moov[2])) { if (t[0] !== 'trak') continue; const h = inside(u8, t, 'mdia', 'hdlr'); if (h && name4(u8, h[1] + 8) === 'soun') { trak = t; break; } }
  if (!trak) return null;
  const tk = inside(u8, trak, 'tkhd'), id = v.getUint32(tk[1] + (u8[tk[1]] ? 20 : 12)), md = inside(u8, trak, 'mdia', 'mdhd'), scale = v.getUint32(md[1] + (u8[md[1]] ? 20 : 12));
  const st = inside(u8, trak, 'mdia', 'minf', 'stbl'), sd = inside(u8, st, 'stsd'), e = sd[1] + 8, kind = name4(u8, e + 4), end = e + v.getUint32(e);
  const config = { numberOfChannels: v.getUint16(e + 24), sampleRate: v.getUint32(e + 32) >>> 16 };
  const find = (t) => { for (let i = e + 36; i + 4 <= end; i++) if (name4(u8, i) === t) return i + 4; return -1; };
  if (kind === 'mp4a') {
    let i = find('esds') + 4, aot = 2, type = 0x40;
    if (i < 4) return null;
    const len = () => { let n = 0, b; do { b = u8[i++]; n = (n << 7) | (b & 127); } while (b & 128); return n; };
    while (i < end) {
      const tag = u8[i++], n = len();
      if (tag === 3) { const f = u8[i + 2]; i += 3 + (f & 128 ? 2 : 0) + (f & 32 ? 2 : 0) + (f & 64 ? 1 + u8[i + 3] : 0); } else if (tag === 4) { type = u8[i]; i += 13; } else if (tag === 5) { config.description = u8.slice(i, i + n); aot = u8[i] >> 3; break; } else i += n;
    }
    if (type !== 0x40 || !config.description) return null;
    config.codec = `mp4a.40.${aot}`;
  } else if (kind === 'Opus') {
    const i = find('dOps');
    if (i < 0) return null;
    const ch = u8[i + 1], map = u8[i + 10], head = new Uint8Array(19 + (map ? 2 + ch : 0)), h = view(head);
    head.set([79, 112, 117, 115, 72, 101, 97, 100, 1, ch]);                     // OpusHead
    h.setUint16(10, v.getUint16(i + 2), true); h.setUint32(12, v.getUint32(i + 4), true); h.setInt16(16, v.getInt16(i + 8), true); head[18] = map;
    if (map) head.set(u8.slice(i + 11, i + 13 + ch), 19);
    Object.assign(config, { codec: 'opus', description: head, numberOfChannels: ch, sampleRate: 48000 });
  } else return null;
  const packets = [];
  // plain: where each packet is, in tables
  const co = inside(u8, st, 'stco') || inside(u8, st, 'co64'), sc = inside(u8, st, 'stsc'), sz = inside(u8, st, 'stsz'), ts = inside(u8, st, 'stts');
  if (co && sc && sz && ts) {
    const wide = co[0] === 'co64', chunks = v.getUint32(co[1] + 4), runs = v.getUint32(sc[1] + 4), one = v.getUint32(sz[1] + 4), count = v.getUint32(sz[1] + 8);
    let n = 0, run = 0, t = 0, ti = 0, tl = v.getUint32(ts[1] + 4) ? v.getUint32(ts[1] + 8) : 0;
    for (let c = 0; c < chunks && n < count; c++) {
      while (run + 1 < runs && v.getUint32(sc[1] + 8 + (run + 1) * 12) <= c + 1) run++;
      let at = wide ? Number(v.getBigUint64(co[1] + 8 + c * 8)) : v.getUint32(co[1] + 8 + c * 4);
      for (let k = v.getUint32(sc[1] + 12 + run * 12); k > 0 && n < count; k--, n++) {
        const size = one || v.getUint32(sz[1] + 12 + n * 4);
        packets.push([at, size, t / scale]);
        at += size;
        while (!tl && ti + 1 < v.getUint32(ts[1] + 4)) { ti++; tl = v.getUint32(ts[1] + 8 + ti * 8); }
        t += v.getUint32(ts[1] + 12 + ti * 8); tl--;
      }
    }
  }
  // in pieces
  let usual = [0, 0], clock = packets.length ? packets[packets.length - 1][2] * scale : 0;
  const ex = inside(u8, moov, 'mvex');
  if (ex) for (const x of boxes(u8, ex[1], ex[2])) if (x[0] === 'trex' && v.getUint32(x[1] + 4) === id) usual = [v.getUint32(x[1] + 12), v.getUint32(x[1] + 16)];
  for (const mf of tops) {
    if (mf[0] !== 'moof') continue;
    for (const tf of boxes(u8, mf[1], mf[2])) {
      if (tf[0] !== 'traf') continue;
      const h = inside(u8, tf, 'tfhd'), f = v.getUint32(h[1]) & 0xffffff;
      if (v.getUint32(h[1] + 4) !== id) continue;
      let i = h[1] + 8, base = mf[3], [dur, size] = usual;
      if (f & 1) { base = Number(v.getBigUint64(i)); i += 8; }
      if (f & 2) i += 4;
      if (f & 8) { dur = v.getUint32(i); i += 4; }
      if (f & 16) { size = v.getUint32(i); i += 4; }
      const dt = inside(u8, tf, 'tfdt');
      if (dt) clock = u8[dt[1]] ? Number(v.getBigUint64(dt[1] + 4)) : v.getUint32(dt[1] + 4);
      let at = base;
      for (const r of boxes(u8, tf[1], tf[2])) {
        if (r[0] !== 'trun') continue;
        const g = v.getUint32(r[1]) & 0xffffff;
        let j = r[1] + 8;
        if (g & 1) { at = base + v.getInt32(j); j += 4; }
        if (g & 4) j += 4;
        for (let k = v.getUint32(r[1] + 4); k > 0; k--) {
          let d = dur, s = size;
          if (g & 0x100) { d = v.getUint32(j); j += 4; }
          if (g & 0x200) { s = v.getUint32(j); j += 4; }
          if (g & 0x400) j += 4;
          if (g & 0x800) j += 4;
          if (at + s <= u8.length && s) packets.push([at, s, clock / scale]);
          at += s; clock += d;
        }
      }
    }
  }
  return packets.length ? { config, packets, long: packets[packets.length - 1][2] } : null;
}

const to16 = (f) => { const a = new Int16Array(f.length); for (let i = 0; i < f.length; i++) a[i] = Math.max(-1, Math.min(1, f[i])) * 32767; return a; };
/** A recording's sound, a bit at a time: { rate, samples (16-bit, one channel), long (all of it, in seconds) }. The times in it are kept: a hole is silence. */
export async function* sound(blob) {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let m = null;
  try { m = window.AudioDecoder ? readM4a(u8) : null; if (m && !(await AudioDecoder.isConfigSupported(m.config)).supported) m = null; } catch { m = null; }
  if (!m) {                                        // another kind: all of it at once
    const ctx = new OfflineAudioContext(1, 1, 16000), b = await ctx.decodeAudioData(u8.buffer), ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
    for (let i = 0; i < b.length; i += 16000) {
      const n = Math.min(16000, b.length - i), mono = new Float32Array(n);
      for (const c of ch) for (let k = 0; k < n; k++) mono[k] += c[i + k] / ch.length;
      yield { rate: 16000, samples: to16(mono), long: b.duration };
    }
    return;
  }
  const out = [];
  let bad = null, wake = () => {}, rate = 0, at = 0, over = false;
  const dec = new AudioDecoder({
    error: (e) => { bad = e; wake(); },
    output: (d) => {
      rate = rate || d.sampleRate;
      const n = d.numberOfFrames, c = d.numberOfChannels, mono = new Float32Array(n), one = new Float32Array(n), hole = Math.round((d.timestamp / 1e6) * rate) - at;
      if (hole > rate * 0.25 && hole < rate * 1800) { for (let left = hole; left > 0; left -= rate) out.push(new Float32Array(Math.min(left, rate))); at += hole; }
      for (let i = 0; i < c; i++) { d.copyTo(one, { planeIndex: i, format: 'f32-planar' }); for (let k = 0; k < n; k++) mono[k] += one[k] / c; }
      d.close();
      at += n;
      out.push(mono);
      wake();
    },
  });
  dec.addEventListener('dequeue', () => wake());
  dec.configure(m.config);
  let i = 0;
  try {
    for (;;) {
      while (i < m.packets.length && dec.decodeQueueSize < 60) { const [p, s, t] = m.packets[i++]; dec.decode(new EncodedAudioChunk({ type: 'key', timestamp: Math.round(t * 1e6), data: u8.subarray(p, p + s) })); }
      if (i >= m.packets.length && !over) { over = true; dec.flush().then(() => { over = 2; wake(); }, (e) => { bad = bad || e; wake(); }); }
      if (bad) throw bad;
      let n = 0;
      for (const a of out) n += a.length;
      if (n && (n >= rate || over === 2)) {
        const all = new Float32Array(n);
        let k = 0;
        for (const a of out.splice(0)) { all.set(a, k); k += a.length; }
        yield { rate, samples: to16(all), long: m.long };
      } else if (over === 2) return;
      else await new Promise((r) => { wake = r; });
    }
  } finally { if (dec.state !== 'closed') dec.close(); }
}

// ---------- one after another ----------

/** What the program says of it: can (it does this), ready (the speech files are here), size (what's left to download), getting: { done, total, step }; voices (the files that tell who's talking are here), tells (it can). */
export const engine = { can: false, ready: false, size: 0, getting: null, voices: false, tells: false };
/** The one being typed out: { id, lines, upTo, long, step ('voices': who said it), parts (each what one voice says: desktop/typist.js) }, or null. */
export let now = null;
const bad = new Map(), away = new Set();
let hooks = null, working = false, told = new Map(), waiting = null, took = 0, gone = '';
/**
 * hooks: on() (this computer does it); next(skip) → { id, blob() } or null: a recording to type out; hold() (not now: one is being made);
 * words(id, lines, parts): it's done; say(id): something about it changed (''…: about them all).
 */
export async function wireHear(h) {
  hooks = h;
  if (!D) return;
  D.on(heard);
  Object.assign(engine, await D.info());
  hooks.say('');
  typeSoon();
}
function heard(m) {
  if (m.is === 'getting') { engine.getting = { done: m.done, total: m.total, step: m.step }; hooks.say(''); return; }
  if (m.is === 'bad' && !m.id) gone = m.why || 'it stopped';
  if (!now || (m.id && m.id !== now.id)) return;
  if (m.is === 'took') took = m.n + 1;
  if (m.is === 'lines') { now.lines.push(...m.lines); now.upTo = m.upTo; hooks.say(now.id); }
  if (m.is === 'step') { now.step = m.step; hooks.say(now.id); }
  if (m.is === 'who') { now.parts = m.parts; if (m.why) console.warn('who’s talking', m.why); }
  if (m.is === 'done') told.set(m.id, '');
  if (m.is === 'bad' && m.id) gone = m.why || 'it stopped';
  if (waiting) waiting();
}
/** Get the speech files: '' when they're here, or what went wrong. */
export async function getFiles() {
  engine.getting = { done: 0, total: engine.size, step: 'download' };
  hooks.say('');
  const why = await D.get();
  Object.assign(engine, await D.info());
  hooks.say('');
  if (engine.ready) typeSoon();
  return why;
}
export const stopGetting = () => D.stop();
/** Take the speech files off this computer. */
export async function dropFiles() { await D.remove(); Object.assign(engine, await D.info()); hooks.say(''); }
export const whyNot = (id) => bad.get(id) || '';
/** Look for something to type out (again: one that couldn't be, `id`). */
export function typeSoon(id = '') {
  if (!hooks || !D) return;
  if (id) bad.delete(id);
  away.clear();
  clearTimeout(typeSoon.t);
  typeSoon.t = setTimeout(work, id ? 0 : 1500);
}
async function work() {
  if (working || !engine.ready || !hooks.on()) return;
  working = true;
  try {
    for (;;) {
      if (hooks.hold()) { await new Promise((r) => setTimeout(r, 4000)); continue; }
      const x = hooks.on() && engine.ready ? hooks.next((id) => bad.has(id) || away.has(id)) : null;
      if (!x) return;
      await one(x);
    }
  } finally { working = false; }
}
/** Until `ok`, or the part that types is gone. */
async function until(ok) { while (!ok()) { if (gone) throw new Error(gone); await new Promise((r) => { waiting = r; }); waiting = null; } }
async function one(x) {
  const me = now = { id: x.id, lines: [], upTo: 0, long: 0, step: '', parts: null };
  let n = 0;
  gone = ''; took = 0; told.delete(x.id);
  hooks.say(x.id);
  try {
    const blob = await x.blob();
    if (!blob) { away.add(x.id); return; }         // it isn't on this computer yet
    for await (const { rate, samples, long } of sound(blob)) {
      while (hooks.hold()) await new Promise((r) => setTimeout(r, 4000));
      if (!n) { me.long = long; const why = await D.start(x.id, rate); if (why) throw new Error(why); }
      D.send({ do: 'chunk', id: x.id, n: n++, samples });
      if (n - took > 40) await until(() => n - took <= 20);
    }
    if (n) { D.send({ do: 'end', id: x.id }); await until(() => told.has(x.id)); }
    now = null;
    await hooks.words(x.id, me.lines, me.parts);
  } catch (e) {
    console.warn('typing out', e);
    if (n) D.send({ do: 'drop', id: x.id });
    bad.set(x.id, /decod|Unable/i.test(String(e && e.message)) ? 'its sound can’t be read' : String((e && e.message) || e));
  } finally { now = null; hooks.say(x.id); }
}
