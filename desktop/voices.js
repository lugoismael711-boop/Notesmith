// Who's talking in a recording: the voices told apart on this computer (sherpa-onnx, with pyannote's segmentation and
// WeSpeaker's CAM++ model): nothing is sent anywhere, and nothing about a voice is kept but its number in that recording.
// The sound comes a bit at a time. It's gone through ten minutes at a time, so a long meeting doesn't fill the memory, and a
// voice in one part is matched with the voices of the parts before it.
const path = require('path');

const RATE = 16000, PART = 600, ROOM = 60;        // seconds gone through at a time, and how many more there can be to find a quiet place to cut
const APART = 0.65, SAME = 0.5, SURE = 0.72;       // how different two voices are in one part; how alike a voice is to one of another part; two of one part that are one after all

/** Sound at any rate, made 16,000 a second, a bit at a time. */
function to16k(rate) {
  if (rate === RATE) return (a) => a;
  const k = rate / RATE, half = Math.ceil(16 * Math.max(1, k)), cut = Math.min(1, 1 / k) * 0.94;
  let kept = new Float32Array(half), at = half;    // what's before where the next one is made from (silence, first), and its place in it
  const tap = (x) => { if (Math.abs(x) >= half) return 0; const y = Math.PI * x * cut; return (x ? Math.sin(y) / y : 1) * cut * (0.5 + 0.5 * Math.cos((Math.PI * x) / half)); };
  const fine = 64, table = new Float32Array((half * 2 + 1) * fine + 1);      // the filter, 64 places between two samples
  for (let i = 0; i < table.length; i++) table[i] = tap(i / fine - half);
  return (a, last = false) => {
    const b = new Float32Array(kept.length + a.length + (last ? half : 0));
    b.set(kept); b.set(a, kept.length);
    const out = new Float32Array(Math.max(0, Math.ceil((b.length - half - at) / k)));
    let n = 0;
    for (; at + half < b.length && n < out.length; at += k) {
      const i0 = Math.ceil(at - half), i1 = Math.floor(at + half);
      let s = 0;
      for (let i = i0; i <= i1; i++) s += b[i] * table[Math.round((i - at + half) * fine)];
      out[n++] = s;
    }
    const from = Math.max(0, Math.floor(at) - half);
    kept = b.slice(from); at -= from;
    return out.subarray(0, n);
  };
}

/** Where to cut, near the end of `a`: the middle of the quietest half second. */
function quiet(a) {
  const w = RATE >> 1, step = RATE / 10;
  let best = a.length, low = Infinity;
  for (let i = Math.max(0, a.length - ROOM * RATE); i + w <= a.length; i += step) { let e = 0; for (let k = i; k < i + w; k += 8) e += a[k] * a[k]; if (e < low) { low = e; best = i + (w >> 1); } }
  return best;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = (a) => { const n = Math.sqrt(dot(a, a)) || 1; return Float32Array.from(a, (v) => v / n); };

/** The voice files. NOTESMITH_SPEECH=pretend (tests): two of them, 15 seconds each in turn. */
function openVoices(dir, threads = 2) {
  if (process.env.NOTESMITH_SPEECH === 'pretend') return { turns: (a) => { const out = []; for (let s = 0; s < a.length / RATE; s += 15) out.push({ start: s, end: Math.min(a.length / RATE, s + 15), speaker: (s / 15) % 2 }); return out; }, print: (_a, v) => Float32Array.from([v ? 0 : 1, v ? 1 : 0]) };
  const sherpa = require('sherpa-onnx-node'), model = path.join(dir, 'voices.onnx');
  const sd = new sherpa.OfflineSpeakerDiarization({ segmentation: { pyannote: { model: path.join(dir, 'turns.onnx') }, numThreads: threads }, embedding: { model, numThreads: threads }, clustering: { numClusters: -1, threshold: APART }, minDurationOn: 0.2, minDurationOff: 0.5 });
  const ex = new sherpa.SpeakerEmbeddingExtractor({ model, numThreads: threads, debug: 0 });
  return {
    turns: (a) => sd.process(a),
    print: (a) => { const s = ex.createStream(); s.acceptWaveform({ samples: a, sampleRate: RATE }); s.inputFinished(); return ex.isReady(s) ? ex.compute(s, false) : null; },
  };
}

/** Takes a recording's sound a chunk at a time. end() → who talked when: [[from, to (seconds), voice (0, 1…: in the order they're first heard)]] */
function listener(open, rate) {
  const fit = to16k(rate), all = [], people = [];  // people: { sum: what their voice is like, secs }
  let buf = [], have = 0, done = 0;
  const run = (a) => {
    const from = done / RATE, turns = open.turns(a).map((t) => ({ s: t.start, e: t.end, v: t.speaker })).sort((x, y) => x.s - y.s), by = new Map();
    done += a.length;
    for (const t of turns) { const l = by.get(t.v) || []; l.push(t); by.set(t.v, l); }
    // what each voice of this part is like: from the longest it talked, 30 seconds of it
    const here = [...by].map(([v, l]) => {
      const secs = l.reduce((n, t) => n + t.e - t.s, 0), bits = [];
      let n = 0;
      for (const t of [...l].sort((x, y) => y.e - y.s - (x.e - x.s))) { if (n >= 30 * RATE || (n && t.e - t.s < 1)) break; const b = a.subarray(Math.round(t.s * RATE), Math.round(t.e * RATE)); bits.push(b); n += b.length; }
      const one = new Float32Array(n);
      let k = 0;
      for (const b of bits) { one.set(b, k); k += b.length; }
      const p = n > RATE * 0.4 ? open.print(one, v) : null;
      return { v, secs, like: p && unit(p) };
    }).sort((x, y) => y.secs - x.secs);
    // and who of the parts before it is: the most alike first
    const pairs = [], is = new Map(), taken = new Set();
    for (const h of here) if (h.like) people.forEach((p, i) => pairs.push([dot(h.like, unit(p.sum)), h, i]));
    pairs.sort((x, y) => y[0] - x[0]);
    for (const [like, h, i] of pairs) if (!is.has(h.v) && like >= (h.secs < 4 ? SAME - 0.1 : SAME) && (!taken.has(i) || like >= SURE)) { is.set(h.v, i); taken.add(i); }
    for (const h of here) {
      if (!is.has(h.v)) { is.set(h.v, people.length); people.push({ sum: new Float32Array(h.like ? h.like.length : (people[0] || { sum: [0] }).sum.length), secs: 0 }); }
      const p = people[is.get(h.v)];
      if (h.like && p.sum.length === h.like.length) h.like.forEach((x, i) => { p.sum[i] += x * Math.min(h.secs, 60); });
      p.secs += h.secs;
    }
    for (const t of turns) all.push([from + t.s, from + t.e, is.get(t.v)]);
  };
  const join = () => { const a = new Float32Array(have); let k = 0; for (const b of buf) { a.set(b, k); k += b.length; } return a; };
  const put = (a) => { if (a.length) { buf.push(Float32Array.from(a)); have += a.length; } };
  return {
    take(a) {
      put(fit(a));
      if (have >= (PART + ROOM) * RATE) { const w = join(), c = quiet(w); buf = [w.slice(c)]; have = w.length - c; run(w.subarray(0, c)); }
    },
    end() {
      put(fit(new Float32Array(0), true));
      if (have > RATE * 0.3) run(join());
      buf = []; have = 0;
      // in the order they're first heard; less than a second in all isn't anyone, where others talk
      const no = new Map(), much = new Map();
      for (const [s, e, v] of all) much.set(v, (much.get(v) || 0) + e - s);
      const some = all.filter((t) => much.get(t[2]) >= 1);
      return (some.length ? some : all).sort((x, y) => x[0] - y[0]).map(([s, e, v]) => { if (!no.has(v)) no.set(v, no.size); return [Math.round(s * 100) / 100, Math.round(e * 100) / 100, no.get(v)]; });
    },
  };
}

/**
 * Who says each word: the one talking in the middle of it, or the nearest. Where two talk over each other it jumps between them, so a
 * sentence is one voice's, the one that says the most of it, but for a part of it that goes on for a while.
 * `words`: [{ s, e, end (of a sentence) }] → [voice]
 */
function whose(words, turns) {
  let j = 0;
  const v = words.map((w) => {
    const m = (w.s + w.e) / 2;
    while (j < turns.length - 1 && turns[j][1] < m - 30) j++;
    let best = -1, far = Infinity, short = Infinity;
    for (let i = j; i < turns.length && turns[i][0] < m + 30; i++) { const [s, e, who] = turns[i], d = m < s ? s - m : m > e ? m - e : 0; if (d < far - 1e-6 || (d === far && e - s < short)) { far = d; short = e - s; best = who; } }
    return best < 0 ? turns[j][2] : best;
  });
  for (let a = 0; a < words.length;) {
    let b = a + 1;                                 // a sentence: to its end, or to a silence
    while (b < words.length && !words[b - 1].end && words[b].s - words[b - 1].e < 0.8) b++;
    const by = new Map(), runs = [];
    for (let i = a; i < b; i++) {
      const r = runs[runs.length - 1], from = i > a ? words[i - 1].e : words[i].s;
      by.set(v[i], (by.get(v[i]) || 0) + words[i].e - from);
      if (r && r.v === v[i]) r.b = i + 1; else runs.push({ v: v[i], a: i, b: i + 1 });
    }
    if (runs.length > 1) {
      const most = [...by].sort((x, y) => y[1] - x[1])[0][0];
      for (const r of runs) if (r.v !== most && words[r.b - 1].e - words[r.a].s < 2.5) v.fill(most, r.a, r.b);
    }
    a = b;
  }
  return v;
}

module.exports = { to16k, quiet, openVoices, listener, whose, RATE };
