// Two versions of the same document, changed on two devices, put together. What both had when last synced
// (the base) says who changed what: each side's changes are kept. Action items, sections, photos and people
// are matched one by one; writing is merged line by line, with its formatting; handwriting stroke by stroke.
// Only where both changed the same single thing (a title, a date) does the newer one win: `lost` says so.
// Nothing here touches the page or the network.

import { getFmt, setFmt, spread, gather } from './format.js';

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** A value as text, the same however its keys are ordered (undefined: undefined). */
export function canon(v) {
  if (v === undefined) return undefined;
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return v.length && typeof v[0] !== 'object' ? JSON.stringify(v) : '[' + v.map((x) => canon(x) ?? 'null').join(',') + ']';
  return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
}
export const same = (a, b) => canon(a) === canon(b);
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** The longest run of lines two texts share, in order: pairs [i, j]. */
function common(a, b) {
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), out = [];
  for (let i = 0; i < s; i++) out.push([i, i]);
  if (A.length && B.length && A.length * B.length <= 4e6) {
    const w = B.length + 1, t = new Uint32Array((A.length + 1) * w);
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) t[i * w + j] = A[i] === B[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < A.length && j < B.length;) {
      if (A[i] === B[j]) { out.push([s + i, s + j]); i++; j++; } else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++;
    }
  }
  for (let i = e; i > 0; i--) out.push([a.length - i, b.length - i]);
  return out;
}
/**
 * Lines changed on both sides since `base`. → [['m' or 't', line number], …], in order. A line changed on both
 * keeps both versions, the newer first.
 */
export function mergeLines(base, m, t, mineNewer) {
  const inM = new Map(common(base, m)), inT = new Map(common(base, t)), out = [];
  let i = 0, x = 0, y = 0;                       // where we are in base, mine and theirs
  const eq = (a, b) => a.length === b.length && a.every((v, k) => v === b[k]);
  const from = (who, s, e) => { for (let k = s; k < e; k++) out.push([who, k]); };
  while (true) {
    let j = i;
    while (j < base.length && !(inM.has(j) && inT.has(j))) j++;
    const x2 = j < base.length ? inM.get(j) : m.length, y2 = j < base.length ? inT.get(j) : t.length;
    const B = base.slice(i, j), M = m.slice(x, x2), T = t.slice(y, y2);
    if (eq(M, T) || eq(T, B)) from('m', x, x2);
    else if (eq(M, B)) from('t', y, y2);
    else if (B.length === M.length && B.length === T.length) {      // lines next to each other changed: one by one
      B.forEach((l, k) => {
        if (T[k] === l || T[k] === M[k]) out.push(['m', x + k]);
        else if (M[k] === l) out.push(['t', y + k]);
        else for (const w of mineNewer ? 'mt' : 'tm') if ((w === 'm' ? M : T)[k].trim()) out.push([w, (w === 'm' ? x : y) + k]);
      });
    }
    else {
      const first = mineNewer ? 'm' : 't', said = new Set((mineNewer ? M : T).filter((l) => l.trim()));
      if (mineNewer) from('m', x, x2); else from('t', y, y2);
      const [L, at] = mineNewer ? [T, y] : [M, x];
      const old = new Set(B);                    // a line one side only left as it was isn't a change of its own
      L.forEach((l, k) => { if (l.trim() && !said.has(l) && !old.has(l)) out.push([first === 'm' ? 't' : 'm', at + k]); });
    }
    if (j >= base.length) return out;
    out.push(['m', x2]);
    i = j + 1; x = x2 + 1; y = y2 + 1;
  }
}

/** What's written beside each line of a text (the Meeting pad's column: o.side, one for each line), for the lines it was merged into. */
function mergeSide(out, b, m, t, rows, c) {
  delete out.side;
  const of = (o) => ({ l: String((o && o.text) || '').split('\n'), s: (o && Array.isArray(o.side) && o.side) || [] }), B = of(b), M = of(m), T = of(t);
  if (!M.s.length && !T.s.length) return;
  const mt = new Map(common(M.l, T.l)), tm = new Map([...mt].map(([x, y]) => [y, x])), mb = new Map(common(M.l, B.l)), tb = new Map(common(T.l, B.l));
  const side = (rows || M.l.map((_, i) => ['m', i])).map(([w, i]) => {
    const x = w === 'm' ? i : tm.get(i), y = w === 't' ? i : mt.get(i);
    const a = x === undefined ? undefined : M.s[x] || '', z = y === undefined ? undefined : T.s[y] || '';
    if (a === undefined || z === undefined || a === z) return (a === undefined ? z : a) || '';
    const k = mb.get(x) ?? tb.get(y), was = k === undefined ? undefined : B.s[k] || '';
    if (was === a) return z;
    if (was === z) return a;
    if (!a || !z) return a || z;
    c.lost = true;
    return c.mineNewer ? a : z;
  });
  while (side.length && !side[side.length - 1]) side.pop();
  if (side.length) out.side = side;
}

/** A text with its formatting (o.text and o.fmt, or o.note and o.noteFmt), merged into `out`. → which line came from where, if both changed. */
function mergeText(out, b, m, t, k, c) {
  const f = k === 'text' ? 'fmt' : k + 'Fmt', get = (o) => ({ s: String((o && o[k]) || ''), fmt: getFmt(o, k) });
  const B = get(b), M = get(m), T = get(t);
  delete out[f]; delete out[f + 'Of'];
  const put = (s, fmt) => { if (s || m[k] !== undefined || t[k] !== undefined) out[k] = s; setFmt(out, fmt, k); };
  if (M.s === T.s) {                             // the same words: whose formatting?
    const mine = same(M.fmt, T.fmt) || same(T.fmt, B.fmt) || (!same(M.fmt, B.fmt) && c.mineNewer);
    put(M.s, mine ? M.fmt : T.fmt);
    return null;
  }
  if (b && T.s === B.s && same(T.fmt, B.fmt)) { put(M.s, M.fmt); return null; }
  if (b && M.s === B.s && same(M.fmt, B.fmt)) { put(T.s, T.fmt); return T.s.split('\n').map((_, i) => ['t', i]); }
  const ml = M.s.split('\n'), tl = T.s.split('\n'), rows = mergeLines(b ? B.s.split('\n') : [], ml, tl, c.mineNewer);
  const cut = (s, fmt) => { const ks = spread(s, fmt), res = []; let at = 0; for (const l of s.split('\n')) { res.push(ks.slice(at, at + l.length)); at += l.length + 1; } return res; };
  const mk = cut(M.s, M.fmt), tk = cut(T.s, T.fmt), ks = [];
  const s = rows.map(([w, i], n) => { if (n) ks.push(''); ks.push(...(w === 'm' ? mk : tk)[i]); return (w === 'm' ? ml : tl)[i]; }).join('\n');
  put(s, gather(s, ks));
  return rows;
}

/** Fields that only make sense together: both changed, and the newer side's are kept, all of them. */
function together(out, b, m, t, keys, c) {
  const pick = (o) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));
  const B = pick(b), M = pick(m), T = pick(t);
  let v = M;
  if (!same(M, T)) { if (b && same(M, B)) v = T; else if (!(b && same(T, B))) { c.lost = true; v = c.mineNewer ? M : T; } }
  for (const k of keys) delete out[k];
  Object.assign(out, copy(v));
}
const PHOTO = ['media', 'orig', 'marks', 'w', 'h'], INK = ['strokes', 'lineHeight', 'color', 'width', 'recognized'];
const WHOLE = new Set(['clue', 'style']);        // kept as one thing
const LINES = new Set(['text', 'note', 'desc', 'purpose', 'nextAct']);

function objects(b, m, t, c) {
  const out = {}, done = new Set();
  const all = [...new Set([...Object.keys(m), ...Object.keys(t)])];
  for (const [k, f] of [['text', 'fmt'], ['note', 'noteFmt']]) {
    if (typeof (m[k] ?? t[k]) !== 'string') continue;
    const rows = mergeText(out, b, m, t, k, c);
    if (k === 'text' && (m.side || t.side)) { mergeSide(out, b, m, t, rows, c); done.add('side'); }
    for (const x of [k, f, f + 'Of']) done.add(x);
  }
  if ((m.type || t.type) === 'photo') { together(out, b, m, t, PHOTO, c); PHOTO.forEach((k) => done.add(k)); }
  // written on at different sizes (the iPad's pad and the phone's): the strokes can't be mixed
  if ((m.type || t.type) === 'ink' && m.lineHeight !== t.lineHeight) { together(out, b, m, t, INK, c); INK.forEach((k) => done.add(k)); }
  for (const k of all) {
    if (done.has(k)) continue;
    const v = three(b ? b[k] : undefined, m[k], t[k], c, k);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const nameOf = (x) => (typeof x.id === 'string' && x.id ? 'i:' + x.id : typeof x.name === 'string' && x.name ? 'n:' + x.name.trim().toLowerCase() : null);
/** A list's things by who they are (an id, or a person's name), or null if they can't be told apart. */
function byName(list) {
  const out = new Map();
  for (const x of list) { const k = plain(x) ? nameOf(x) : null; if (!k || out.has(k)) return null; out.set(k, x); }
  return out;
}
function lists(b, m, t, c) {
  const B = byName(b || []), M = byName(m), T = byName(t);
  if (B && M && T) {
    const choose = (k) => {
      const bb = B.get(k), mm = M.get(k), tt = T.get(k);
      if (mm && tt) return three(bb, mm, tt, c);
      const one = mm || tt;
      return bb && same(one, bb) ? undefined : copy(one);      // taken off on the other side (kept if it was changed on this one)
    };
    return inOrder(b ? [...B.keys()] : null, [...M.keys()], [...T.keys()], choose, c);
  }
  // strokes, marks, names: each one there or not
  const text = (l) => l.map((x) => canon(x) ?? 'null'), val = new Map();
  for (const l of [t, m]) for (const x of l) val.set(canon(x) ?? 'null', x);
  const bs = new Set(text(b || [])), ms = new Set(text(m)), ts = new Set(text(t));
  return inOrder(b ? [...bs] : null, [...ms], [...ts], (k) => (bs.has(k) && !(ms.has(k) && ts.has(k)) ? undefined : copy(val.get(k))), c);
}
/** In the order of the side that moved things (both did: the newer side), what only the other has put after what it followed. */
function inOrder(b, m, t, choose, c) {
  const inT = new Set(t), both = new Set(m.filter((k) => inT.has(k))), order = (l) => l.filter((k) => both.has(k)).join('\n');
  const was = b ? order(b) : null, om = order(m), ot = order(t), mineFirst = om === ot ? c.mineNewer : was === ot ? true : was === om ? false : c.mineNewer;
  const [P, S] = mineFirst ? [m, t] : [t, m], out = [], have = new Map(), at = [];
  const add = (k, i) => { const v = choose(k); have.set(k, v !== undefined); if (v !== undefined) { out.splice(i, 0, v); at.splice(i, 0, k); } };
  for (const k of P) add(k, out.length);
  S.forEach((k, i) => {
    if (have.has(k)) return;
    let j = i - 1;
    while (j >= 0 && !have.get(S[j])) j--;
    add(k, j < 0 ? 0 : at.indexOf(S[j]) + 1);
  });
  return out;
}

function three(b, m, t, c, k = '') {
  const M = canon(m), T = canon(t), B = canon(b);
  if (M === T || T === B) return copy(m);
  if (M === B) return copy(t);
  if (m === undefined || t === undefined) return copy(m === undefined ? t : m);      // gone on one side, changed on the other
  if (b === undefined && (m === '' || t === '')) return m || t;
  if (!WHOLE.has(k)) {
    if (plain(m) && plain(t)) return objects(plain(b) ? b : null, m, t, c);
    if (Array.isArray(m) && Array.isArray(t)) return lists(Array.isArray(b) ? b : null, m, t, c);
    if (typeof m === 'string' && typeof t === 'string' && (LINES.has(k) || /\n/.test(m + t))) {
      const ml = m.split('\n'), tl = t.split('\n');
      return mergeLines(typeof b === 'string' ? b.split('\n') : [], ml, tl, c.mineNewer).map(([w, i]) => (w === 'm' ? ml : tl)[i]).join('\n');
    }
  }
  c.lost = true;
  return copy(c.mineNewer ? m : t);
}
/** Merge two versions of a value. → { result, lost: something of the older side was dropped } */
export function mergeValues(base, mine, theirs, mineNewer) {
  const c = { mineNewer: !!mineNewer, lost: false };
  return { result: three(base ?? undefined, mine, theirs, c), lost: c.lost };
}
/**
 * Merge two versions of a document. Never synced before (no base: the same document restored from a backup on
 * both, say), there's no telling who changed what: the newer is kept whole.
 */
export function mergeDocs(base, mine, theirs, mineNewer) {
  if (same(mine, theirs)) return { result: mine, lost: false };
  if (!base) return { result: copy(mineNewer ? mine : theirs), lost: true };
  return mergeValues(base, mine, theirs, mineNewer);
}
