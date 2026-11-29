// Text editing keys and lists, for a <textarea>.
// A list item is plain text: an indent (4 non-breaking spaces per level), a marker, a non-breaking space,
// then the item's text. So lists look the same everywhere the text is copied to.

export const NBSP = ' ';
export const INDENT = NBSP.repeat(4);
const BULLETS = ['•', '–', '›'];

const alpha = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s; return s; };
const roman = (n) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'],
  [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
const number = (n, lvl) => (lvl % 3 === 0 ? String(n) : lvl % 3 === 1 ? alpha(n) : roman(n)) + '.';

/** A line: its level, its kind ('bullet', 'number' or null), where its text starts, and the text. */
export function listLine(line) {
  let lvl = 0, i = 0;
  while (line.startsWith(INDENT, i)) { lvl++; i += INDENT.length; }
  const rest = line.slice(i);
  let m = /^[•–›] /.exec(rest);
  if (m) return { lvl, kind: 'bullet', prefix: i + m[0].length, content: rest.slice(m[0].length) };
  m = /^(\d+|[a-z]+)\. /.exec(rest);
  if (m) return { lvl, kind: 'number', prefix: i + m[0].length, content: rest.slice(m[0].length) };
  return { lvl, kind: null, prefix: i, content: rest };
}

export const listItem = (lvl, kind, n, content) => INDENT.repeat(lvl) +
  (kind === 'bullet' ? BULLETS[lvl % 3] + NBSP : kind === 'number' ? number(n || 1, lvl) + NBSP : '') + content;

/** Every item gets its level's marker; numbers count within each list and each level. */
export function listNormalize(text) {
  const count = [];
  return text.split('\n').map((ln) => {
    const p = listLine(ln);
    if (!p.kind) { if (!p.lvl) count.length = 0; return ln; } // a plain line at the margin ends the list
    count.length = p.lvl + 1;                                   // deeper levels start again
    count[p.lvl] = p.kind === 'number' ? (count[p.lvl] || 0) + 1 : 0;
    return listItem(p.lvl, p.kind, count[p.lvl], p.content);
  }).join('\n');
}

function fire(ta) { ta.dispatchEvent(new Event('input', { bubbles: true })); }

/** The caret as (line, position in the item's text). */
function caretAt(ta, pos = ta.selectionEnd) {
  const before = ta.value.slice(0, pos);
  const li = before.split('\n').length - 1;
  const ls = before.lastIndexOf('\n') + 1;
  const nl = ta.value.indexOf('\n', ls);
  const p = listLine(ta.value.slice(ls, nl < 0 ? ta.value.length : nl));
  return { li, co: pos - ls - p.prefix };
}

/** Put text in the box (re-numbered), with the caret on line `li`, `co` characters into its item text. */
function listSet(ta, v, li, co) {
  const nv = listNormalize(v);
  if (nv !== ta.value) ta.value = nv;
  const lines = nv.split('\n'), k = Math.max(0, Math.min(li, lines.length - 1));
  let pos = 0;
  for (let i = 0; i < k; i++) pos += lines[i].length + 1;
  const p = listLine(lines[k]);
  pos += p.prefix + Math.max(0, Math.min(co, p.content.length));
  ta.setSelectionRange(pos, pos);
  fire(ta);
  return true;
}

/** After any change: re-number, keeping the caret by line and position in the item text. */
export function tidyLists(ta) {
  const nv = listNormalize(ta.value);
  if (nv === ta.value) return false;
  const { li, co } = caretAt(ta);
  ta.value = nv;
  const lines = nv.split('\n');
  let pos = 0;
  for (let i = 0; i < li; i++) pos += lines[i].length + 1;
  const p = listLine(lines[li] || '');
  pos += p.prefix + Math.max(0, Math.min(co, p.content.length));
  ta.setSelectionRange(pos, pos);
  return true;
}

/** fn(value, selStart, selEnd) → [text, from, to, selectMode] or null */
function edit(ta, fn) {
  const r = fn(ta.value, ta.selectionStart, ta.selectionEnd);
  if (!r) return false;
  ta.setRangeText(r[0], r[1], r[2], r[3] || 'end');
  tidyLists(ta);
  fire(ta);
  return true;
}

export const backspace = (ta) => edit(ta, (v, s, e) => {
  if (s !== e) return ['', s, e];
  if (s === 0) return null;
  if (v.slice(Math.max(0, s - INDENT.length), s) === INDENT) return ['', s - INDENT.length, s];
  const lo = v.charCodeAt(s - 1), hi = s > 1 ? v.charCodeAt(s - 2) : 0;
  const pair = lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff; // an emoji: 2 code units
  return ['', s - (pair ? 2 : 1), s];
});
export const tab = (ta) => edit(ta, (v, s, e) => [INDENT, s, e]);
export const outdent = (ta) => edit(ta, (v, s) => {
  const ls = v.lastIndexOf('\n', s - 1) + 1;
  return v.startsWith(INDENT, ls) ? ['', ls, ls + INDENT.length, 'preserve'] : null;
});
export const enter = (ta) => edit(ta, (v, s, e) => ['\n', s, e]);
export const space = (ta) => edit(ta, (v, s, e) => [' ', s, e]);

/** The selected lines: [first, last] line index, and the lines. */
function selLines(ta) {
  const v = ta.value, lines = v.split('\n');
  const a = v.slice(0, ta.selectionStart).split('\n').length - 1;
  let end = ta.selectionEnd;
  if (end > ta.selectionStart && v[end - 1] === '\n') end--; // a selection ending at a line start
  const b = v.slice(0, end).split('\n').length - 1;
  return { lines, a, b };
}

/** Enter in a list: the next item (the text after the caret goes with it); on an empty item, out a level. */
export function listEnter(ta) {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  const ls = v.lastIndexOf('\n', s - 1) + 1, nl = v.indexOf('\n', ls), le = nl < 0 ? v.length : nl;
  if (e > le) return false;
  const p = listLine(v.slice(ls, le));
  if (!p.kind) return false;
  const line = v.slice(0, ls).split('\n').length - 1;
  if (!p.content.trim()) {
    const q = p.lvl ? { ...p, lvl: p.lvl - 1 } : { ...p, kind: null };
    return listSet(ta, v.slice(0, ls) + listItem(q.lvl, q.kind, 1, '') + v.slice(le), line, 0);
  }
  const cut = Math.max(ls + p.prefix, s);
  return listSet(ta, v.slice(0, cut) + '\n' + listItem(p.lvl, p.kind, 1, v.slice(Math.max(cut, e), le)) + v.slice(le), line + 1, 0);
}

/** ⌫ right after a marker removes the marker; the text stays at its level. */
export function listBackspace(ta) {
  const v = ta.value, s = ta.selectionStart;
  if (s !== ta.selectionEnd) return false;
  const ls = v.lastIndexOf('\n', s - 1) + 1, nl = v.indexOf('\n', ls), le = nl < 0 ? v.length : nl;
  const p = listLine(v.slice(ls, le));
  if (!p.kind || s !== ls + p.prefix) return false;
  const line = v.slice(0, ls).split('\n').length - 1;
  return listSet(ta, v.slice(0, ls) + listItem(p.lvl, null, 1, p.content) + v.slice(le), line, 0);
}

/** Tab / Shift-Tab on list items: change their level (0 to 8). */
export function listShift(ta, d) {
  const { lines, a, b } = selLines(ta);
  const items = lines.slice(a, b + 1).map(listLine);
  if (!items.some((p) => p.kind)) return false;
  const { li, co } = caretAt(ta);
  for (let i = a; i <= b; i++) {
    const p = items[i - a];
    if (!p.kind) continue;
    lines[i] = listItem(Math.max(0, Math.min(8, p.lvl + d)), p.kind, 1, p.content);
  }
  return listSet(ta, lines.join('\n'), li, co);
}

/** • Bullets / 1. Numbering: the selected lines become that kind, or plain text if they all are already. */
export function listToggle(ta, kind) {
  const { lines, a, b } = selLines(ta);
  const items = lines.slice(a, b + 1).map(listLine);
  const all = items.every((p) => p.kind === kind);
  const { li, co } = caretAt(ta);
  for (let i = a; i <= b; i++) {
    const p = items[i - a];
    lines[i] = listItem(p.lvl, all ? null : kind, 1, p.content);
  }
  return listSet(ta, lines.join('\n'), li, co);
}
