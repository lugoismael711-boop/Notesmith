// What was said in a recording, and what was written while it was made: kept with the document (n.said), under the
// recording's player, by the time. Tap a line and the recording plays from there. The words come from js/hear.js, on a
// computer with the Windows program; they're there on every device.
// n.said = { <the recording's id>: { words: [[second, words]], at (when they were typed out), wrote: [[second, where, words]],
//   who: [[second, voice]] (from then on, it's that voice: 0, 1…), names: { voice: name } } }
import { esc } from './ui.js';

export const clockOf = (sec) => { const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
/** What's kept of a recording, in any document that has it: the one with its words first. */
export function saidIn(notes, id) {
  let hit = null;
  for (const n of notes) { const s = n.said && n.said[id]; if (s && (s.words || (!hit && s.wrote))) { hit = s; if (s.words) break; } }
  return hit;
}
export const wordsOf = (s) => (s && Array.isArray(s.words) ? [...s.words].sort((a, b) => a[0] - b[0]) : null);

// ---------- who said it ----------

const turnsOf = (s) => (s && Array.isArray(s.who) ? [...s.who].sort((a, b) => a[0] - b[0]) : []);
const voiceAt = (turns, sec) => { let v = -1; for (const [t, x] of turns) if (t <= sec + 0.01) v = x; else break; return v < 0 && turns.length ? turns[0][1] : v; };
const changes = (list) => list.filter(([, v], i) => !i || v !== list[i - 1][1]);
/** The voices in it, in the order they're first heard: [{ v, name (yours, or ''), label, secs of them (as words: the more, the longer) }]. None, if it isn't known, or there's one and it has no name. */
export function voicesOf(s) {
  const turns = turnsOf(s), words = wordsOf(s) || [], out = new Map(), names = (s && s.names) || {};
  if (turns.length) for (const [sec, text] of words) { const v = voiceAt(turns, sec), x = out.get(v) || { v, name: String(names[v] || ''), label: names[v] ? String(names[v]) : `Voice ${v + 1}`, much: 0, best: [sec, 0] }; x.much += text.length; if (text.length > x.best[1]) x.best = [sec, text.length]; out.set(v, x); }
  const l = [...out.values()];
  return l.length > 1 || (l[0] && l[0].name) ? l : [];
}
/** Who says what's said at a second: one of voicesOf(), or null. */
export const whoAt = (s, sec, voices = voicesOf(s)) => { if (!voices.length) return null; const v = voiceAt(turnsOf(s), sec); return voices.find((x) => x.v === v) || null; };
/** It's someone else who says the line at a second. → the recording's `who` */
export const nowSaidBy = (s, sec, v) => { const t = turnsOf(s); return changes((wordsOf(s) || []).map(([x]) => [x, Math.abs(x - sec) < 0.01 ? v : voiceAt(t, x)])); };
/** A number for a voice there isn't yet. */
export const nextVoice = (s) => Math.max(-1, ...turnsOf(s).map((x) => x[1]), ...Object.keys((s && s.names) || {}).map(Number)) + 1;
/**
 * What's kept once the voices are told apart. parts: [[second, words, voice, the second of the line it's of]]. `was`: what's kept now. `keep`: its words
 * stay (put right by hand, and all), each line cut where the voice changes; or else they're the new ones, and a voice keeps its name.
 */
export function withVoices(parts, was, keep) {
  const lines = new Map(), out = [], had = keep ? wordsOf(was) : null;
  for (const p of parts) { const l = lines.get(p[3]); if (l) l.push(p); else lines.set(p[3], [p]); }
  for (const [sec, text] of had || [...lines.keys()].map((x) => [x, ''])) {
    const l = lines.get(sec);
    if (l && (!had || l.map((p) => p[1]).join(' ') === text)) { l.forEach((p) => { const b = out[out.length - 1]; out.push([b && p[0] <= b[0] ? Math.round(b[0] * 10 + 1) / 10 : p[0], p[1], p[2]]); }); continue; }
    const by = new Map();                          // put right since: whose most of it is
    for (const p of l || []) by.set(p[2], (by.get(p[2]) || 0) + p[1].length);
    out.push([sec, text, by.size ? [...by].sort((a, b) => b[1] - a[1])[0][0] : (parts.filter((p) => p[0] <= sec + 0.05).pop() || parts[0])[2]]);
  }
  const names = {}, old = turnsOf(was), called = (was && was.names) || {};
  if (old.length) for (const v of new Set(out.map((x) => x[2]))) {
    const by = new Map();
    for (const [sec, text, x] of out) if (x === v) { const o = voiceAt(old, sec); by.set(o, (by.get(o) || 0) + text.length); }
    const [o] = [...by].sort((a, b) => b[1] - a[1])[0];
    if (called[o]) names[v] = called[o];
  }
  return { words: out.map(([a, b]) => [a, b]), who: changes(out.map(([a, , v]) => [a, v])), ...(Object.keys(names).length ? { names } : {}) };
}

// ---------- what was written, and when ----------

const bare = (t) => String(t || '').replace(/^[\s\u00a0]*(?:(?:[•◦▪‣–*-]|\d+[.)]|[a-z][.)])[\s\u00a0]+|[•◦▪‣][\s\u00a0]*)?/, '').replace(/[\s\u00a0]+/g, ' ').trim();
/** What's on a document, by where it is: 'i:' a line of a day or page, 't:' the lines of a text, 'a:', 'n:' and 'x:' an action item, its notes and its next action, 'b:' a photo or handwriting. → Map(where → [{ text, sig }]) */
export function rowsOf(n) {
  const out = new Map(), put = (k, text, sig = text) => { const l = out.get(k); if (l) l.push({ text, sig }); else out.set(k, [{ text, sig }]); };
  if (Array.isArray(n.items)) { for (const it of n.items) put('i:' + it.id, bare(String(it.text || '').replace(/\[[^\]]*\]\(sound:[\w-]+\)/g, '').replace(/^(TODO|DOING|DONE|\[[ xX]?\])\s+/, ''))); return out; }
  for (const b of n.blocks || []) {
    if (b.type === 'text') for (const l of String(b.text || '').split('\n')) put('t:' + b.id, bare(l));
    else if (b.type === 'ink') put('b:' + b.id, (b.strokes || []).length ? b.recognized || 'Handwriting' : '', String((b.strokes || []).length));
    else if (b.type === 'photo') put('b:' + b.id, b.desc ? `Photo: ${b.desc}` : 'Photo', 'photo');
  }
  for (const a of (n.meeting && n.meeting.actions) || []) {
    put('a:' + a.id, bare(a.text));
    for (const l of String(a.note || '').split('\n')) put('n:' + a.id, bare(l));
    put('x:' + a.id, bare(a.nextAct));
  }
  return out;
}
const lost = (k, text) => `${k[0] === 't' ? 't' : k}|${text}`;      // (a line of a text can come to be in another one: a recording or a photo put between its lines)
const alike = (a, b) => { const k = Math.min(a.length, b.length); let i = 0; while (i < k && a[i] === b[i]) i++; return k > 0 && i >= Math.max(1, k * 0.6); };
/** The rows of one place as they are now, each with the moment it had; a row that's new or changed gets `mark` if it had none. */
function follow(was, rows, mark) {
  let s = 0, e = 0;
  const eq = (a, b) => a && b && a.sig === b.sig;
  while (s < was.length && s < rows.length && eq(was[s], rows[s])) s++;
  while (e < was.length - s && e < rows.length - s && eq(was[was.length - 1 - e], rows[rows.length - 1 - e])) e++;
  const A = was.slice(s, was.length - e), B = rows.slice(s, rows.length - e), from = new Array(B.length).fill(null), take = (i, j) => { from[i] = A[j]; A.splice(j, 1); };
  B.forEach((r, i) => { const j = A.findIndex((x) => x.sig === r.sig && r.text); if (j >= 0) take(i, j); });
  B.forEach((r, i) => { if (!from[i]) { const j = A.findIndex((x) => alike(x.text, r.text)); if (j >= 0) take(i, j); } });
  if (A.length === 1 && from.filter((x) => !x).length === 1) take(from.indexOf(null), 0);      // the one line that changed
  const mid = B.map((r, i) => { const o = from[i], had = o && o.m; return { ...r, m: !r.text ? null : had || (mark && !(o && o.sig === r.sig) ? mark : null) }; });
  return [...rows.slice(0, s).map((r, i) => ({ ...r, m: was[i].m })), ...mid, ...rows.slice(rows.length - e).map((r, i) => ({ ...r, m: was[was.length - e + i].m }))];
}
/** Follows a document as it's written on: which of its lines were written when, in which recording. */
export class Moments {
  /** `live`: [[second, where, words]] of the recording going on. */
  constructor(n, live = []) {
    this.rows = rowsOf(n);
    for (const l of this.rows.values()) for (const r of l) r.m = null;
    this.gone = new Map();
    for (const [rec, s] of [...Object.entries(n.said || {}), ['live', { wrote: live }]]) for (const [sec, k, text] of (s && s.wrote) || []) {
      const l = this.rows.get(k) || [], one = /^[iabx]:/.test(k);
      let r = one ? l[0] : l.find((x) => !x.m && x.text === text) || l.find((x) => !x.m && alike(x.text, text));
      if (!r && k[0] === 't') for (const [q, o] of this.rows) if (q[0] === 't' && !r) r = o.find((x) => !x.m && x.text && x.text === text);
      if (r && !r.m && r.text) r.m = { rec, sec }; else if (text) this.gone.set(lost(k, text), { rec, sec });
    }
  }
  /** The document changed. `sec`: how far the recording is, if one's being made on it. True if a moment came, went or changed. */
  update(n, sec = null) {
    const now = rowsOf(n), mark = sec === null ? null : { rec: 'live', sec: Math.round(sec) }, was = this.key;
    for (const [k, l] of this.rows) { const left = now.get(k) || []; for (const r of l) if (r.m && r.text && !left.some((x) => x.text === r.text)) this.gone.set(lost(k, r.text), r.m); }
    for (const [k, rows] of now) {
      const l = follow(this.rows.get(k) || [], rows, mark);
      for (const r of l) { const q = lost(k, r.text), back = r.text && this.gone.get(q); if (back && (!r.m || r.m === mark)) { r.m = back; this.gone.delete(q); } }       // (undone: as it was)
      now.set(k, l);
    }
    this.rows = now;
    this.key = JSON.stringify(this.all());
    return this.key !== was;
  }
  /** → { recording: [[second, where, words]] } */
  all() {
    const out = {};
    for (const [k, l] of this.rows) for (const r of l) if (r.m) (out[r.m.rec] = out[r.m.rec] || []).push([r.m.sec, k, r.text.slice(0, 200)]);
    for (const l of Object.values(out)) l.sort((a, b) => a[0] - b[0]);
    return out;
  }
  /** When line `i` of a place was written: { rec, sec }, or null. */
  at(k, i = 0) { const r = (this.rows.get(k) || [])[i]; return (r && r.m && r.m.rec !== 'live' && r.m) || null; }
}
/** Two devices' versions, put together. (One from an older Notesmith says nothing of it: nothing's lost.) */
export const mergeSaid = (b, m, t, merge) => (!t ? m : !m ? t : merge(b, m, t));

// ---------- under the recording ----------

let ctx = null;
const boxes = new Map(), states = new Map();      // the same box when the page is drawn again: open or shut, and where it was
const stateOf = (id) => { if (!states.has(id)) states.set(id, { open: false, top: 0, sel: -1, now: -1, key: '' }); return states.get(id); };
/**
 * ctx: said(id) → what's kept of it; wrote(id) → [[second, where, words]] as they are now; status(id) → { say, btn: [[what, label]] };
 * acts(id, box) → [[what, label]] for the line picked; act(what, id, line, button, box); play(id, second, box); resized(box).
 */
export function wireSaid(c) {
  ctx = c;
  document.addEventListener('click', (e) => {
    const box = e.target.closest && e.target.closest('.sd');
    if (!box) return;
    e.stopPropagation();
    const id = box.dataset.rec, st = stateOf(id);
    if (e.target.closest('.sd-top')) { st.open = !st.open; st.key = ''; draw(box); ctx.resized(box); return; }
    const b = e.target.closest('[data-do]'), l = e.target.closest('.sd-l'), lines = linesOf(id), vb = e.target.closest('.sd-v');
    if (vb) { ctx.act('name', id, +vb.dataset.voice, vb, box); return; }
    if (b) { ctx.act(b.dataset.do, id, lines[st.sel] || null, b, box); return; }
    if (!l) return;
    const k = +l.dataset.k, again = st.sel === k;
    st.sel = k;
    for (const x of box.querySelectorAll('.sd-l.on')) x.classList.remove('on');
    l.classList.add('on');
    foot(box, id, lines);
    ctx.play(id, lines[k], box, again);
  }, true);
  // as it plays: the line being said is marked, and the list goes along with it (the page stays put)
  document.addEventListener('timeupdate', (e) => {
    const a = e.target, at = a.closest && a.closest('.jn-sound, .fl-card, [data-sound]'), box = at && at.querySelector('.sd');
    if (!box) return;
    const id = box.dataset.rec, st = stateOf(id);
    if (!st.open) return;
    const lines = linesOf(id);
    let k = -1;
    lines.forEach((l, i) => { if (l.sec <= a.currentTime + 0.15) k = i; });
    if (k === st.now) return;
    st.now = k;
    for (const x of box.querySelectorAll('.sd-l.now')) x.classList.remove('now');
    const el = k >= 0 && box.querySelector(`.sd-l[data-k="${k}"]`), list = box.querySelector('.sd-list');
    if (!el) return;
    el.classList.add('now');
    const top = el.offsetTop - list.offsetTop;
    if (!a.paused && (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight - 30)) list.scrollTop = Math.max(0, top - list.clientHeight / 3);
  }, true);
  document.addEventListener('scroll', (e) => { const l = e.target.classList && e.target.classList.contains('sd-list') ? e.target : null; if (l && l.isConnected) stateOf(l.parentElement.dataset.rec).top = l.scrollTop; }, true);
}
/** The lines of a recording by the time: what was said (`who`: by whom, one of voicesOf()), and ✎ what was written. */
export function linesOf(id) {
  const s = ctx.said(id), said = wordsOf(s) || [], voices = voicesOf(s);
  return [...said.map(([sec, text], i) => ({ sec, text, i, who: whoAt(s, sec, voices) })), ...ctx.wrote(id).map(([sec, where, text]) => ({ sec, text, where, mine: true }))].sort((a, b) => a.sec - b.sec || (a.mine ? 1 : -1));
}
const btns = (l) => l.map(([w, t, title = '']) => `<button type="button" data-do="${w}"${title ? ` aria-label="${esc(title)}" title="${esc(title)}"` : ''}>${esc(t)}</button>`).join('');
function foot(box, id, lines) {
  const f = box.querySelector('.sd-foot'), st = stateOf(id), l = lines[st.sel];
  if (!f) return;
  f.innerHTML = l ? `<b class="sd-t">${clockOf(l.sec)}</b>${btns(ctx.acts(id, box, l))}` : `<span class="sd-tip">Tap a line to hear it${lines.some((x) => x.who && !x.who.name) ? ', or a voice to name it' : ''}</span>${btns([['copyall', 'Copy it all']])}`;
}
function draw(box) {
  const id = box.dataset.rec, st = stateOf(id), s = ctx.said(id), lines = linesOf(id), words = wordsOf(s), info = ctx.status(id, !!words) || {};
  const key = JSON.stringify([st.open, lines, info, s && s.at]);
  if (key === st.key && box.childElementCount) return false;
  st.key = key;
  const had = box.childElementCount, mine = lines.filter((l) => l.mine).length, first = words && words[0];
  const name = words ? 'What was said' : 'What you wrote', voices = [...new Set(lines.filter((l) => l.who).map((l) => l.who.label))];
  const asked = new Set();
  let by = '';
  /** Who's talking, over what they say: where it changes. */
  const whoHTML = (l) => {
    if (!l.who || l.who.label === by) return '';
    by = l.who.label;
    const ask = !l.who.name && !asked.has(by);
    asked.add(by);
    return `<div role="listitem" class="sd-vr"><button type="button" class="sd-v" data-voice="${l.who.v}" data-c="${voices.indexOf(by) % 6}"${l.who.name ? '' : ' data-new'}><b>${esc(by)}</b>${ask ? '<span>Who’s this?</span>' : ''}</button></div>`;
  };
  if (st.sel >= lines.length) st.sel = -1;
  box.hidden = !lines.length && !info.say && !(info.btn || []).length && !words;
  box.innerHTML = (lines.length ? `<button type="button" class="sd-top" aria-expanded="${st.open}"><b>${name}</b><span class="sd-peek">${st.open || !first ? `${lines.length - mine ? `${lines.length - mine} line${lines.length - mine === 1 ? '' : 's'}${voices.length > 1 ? `, ${voices.length} voices` : ''}` : ''}${mine ? `${lines.length - mine ? ', ' : ''}${mine} you wrote` : ''}` : `“${esc(first[1].slice(0, 120))}”`}</span></button>` : words ? '<p class="sd-say">No words were heard in it.</p>' : '') +
    (st.open && lines.length ? `<div class="sd-list" role="list" tabindex="-1">${lines.map((l, k) => `${whoHTML(l)}<button type="button" role="listitem" class="sd-l${l.mine ? ' sd-mine' : ''}${k === st.sel ? ' on' : ''}" data-k="${k}"><span class="sd-t">${clockOf(l.sec)}</span><span class="sd-w">${l.mine ? '<i aria-label="You wrote">✎</i> ' : ''}${esc(l.text)}</span></button>`).join('')}</div><div class="sd-foot"></div>` : '') +
    (info.say || (info.btn || []).length ? `<p class="sd-say" role="status"><span>${esc(info.say || '')}</span>${btns(info.btn || [])}</p>` : '');
  foot(box, id, lines);
  const list = box.querySelector('.sd-list');
  if (list && st.top) requestAnimationFrame(() => { list.scrollTop = st.top; });
  return !!had;
}
/** The box under a recording's player. */
export function saidBox(id) {
  let b = boxes.get(id);
  if (!b) { b = document.createElement('div'); b.className = 'sd'; b.dataset.rec = id; boxes.set(id, b); }
  stateOf(id).key = '';
  draw(b);
  return b;
}
/** Something changed about a recording (or about any: ''): its box, if it's on the page. */
export function drawSaid(id = '') { for (const [k, b] of boxes) if ((!id || k === id) && b.isConnected && draw(b)) ctx.resized(b); }
/** Open at a moment: the line said then, picked. */
export function showSaid(id, sec) {
  const st = stateOf(id), b = boxes.get(id);
  st.open = true; st.key = '';
  st.sel = linesOf(id).findIndex((l) => !l.mine && Math.abs(l.sec - sec) < 0.06);
  if (!b || !b.isConnected) return null;
  draw(b);
  ctx.resized(b);
  const el = b.querySelector('.sd-l.on'), list = b.querySelector('.sd-list');
  if (el) { st.top = list.scrollTop = Math.max(0, el.offsetTop - list.offsetTop - list.clientHeight / 3); el.classList.add('sd-flash'); setTimeout(() => el.classList.remove('sd-flash'), 2400); }
  return b;
}
/** What's different between two lines, in whole words: [what it was, what it is]. */
export function changedWords(a, b) {
  const A = a.split(' '), B = b.split(' ');
  let s = 0, e = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const cut = (l) => l.slice(s, l.length - e).join(' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  return [cut(A), cut(B)];
}
/** All of it, to paste somewhere: a line each, with its time, and who's talking where it changes. */
export function asText(id) {
  const all = linesOf(id), said = all.filter((l) => !l.mine);
  let by = '';
  return (said.length ? said : all).map((l) => { const w = l.who && l.who.label !== by ? `${l.who.label}: ` : ''; if (l.who) by = l.who.label; return `${clockOf(l.sec)}  ${w}${l.text}`; }).join('\n');
}
