// The writing box, with formatting.
//
// A box with only plain text stays a <textarea> (what Apple Pencil's Scribble, the lists and the keys know best).
// Once something in it is formatted, it's changed for one of these: an editable box that shows the formatting and
// answers to the same names (value, selectionStart, setSelectionRange, setRangeText…), so what works on the one
// works on the other. The text and the style of each of its letters are kept here; the page only shows them.

import { follow, gather, spread, keyOf, styleOf, boxCSS, clipHTML, readHTML, plainLines, buildText, noLink, pageOf } from './format.js';
import { listLine, listNormalize } from './lists.js';

export const OWN = 'application/x-notesmith';       // our own text and formatting on the clipboard
const isWord = (ch) => !!ch && /[\p{L}\p{N}'’_]/u.test(ch);

let swapping = false;
/** A box is being changed for one that shows formatting: the focus only moves from the one to the other. */
export const isSwapping = () => swapping;
export const fmtOf = (ta) => (ta && ta.rich ? ta.fmt : []);

/** No formatting on list markers, indents and line ends. */
function tidyKs(text, ks) {
  let at = 0;
  for (const ln of text.split('\n')) {
    for (let i = at, e = at + listLine(ln).prefix; i < e; i++) ks[i] = '';
    at += ln.length;
    if (at < text.length) ks[at] = '';
    at++;
  }
  return ks;
}
/** The style something written at `at` takes: the letter's before it on the line, or the one's after. */
function near(text, ks, at, after = at) {
  const ls = text.lastIndexOf('\n', at - 1) + 1, nl = text.indexOf('\n', ls), le = nl < 0 ? text.length : nl;
  if (at > ls + listLine(text.slice(ls, le)).prefix) { const k = ks[at - 1]; return k && after < le && ks[after] === k ? k : noLink(k); }
  return after < le ? noLink(ks[Math.max(after, ls + listLine(text.slice(ls, le)).prefix)] || '') : '';
}

/** Change a <textarea> for a box that shows formatting (or give back the one that already does). */
export function enrich(ta, fmt = []) {
  if (ta.rich) return ta;
  const box = document.createElement('div'), on = document.activeElement === ta, s = ta.selectionStart, e = ta.selectionEnd;
  for (const a of ta.attributes) if (!['rows', 'placeholder', 'readonly'].includes(a.name)) box.setAttribute(a.name, a.value);
  box.classList.add('rich');
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-multiline', 'true');
  if (ta.placeholder) box.dataset.ph = ta.placeholder;
  setUp(box, ta.value, fmt, ta.readOnly);
  box.setSelectionRange(s, e);
  if (!ta.parentNode) return box;
  swapping = true;
  try {
    ta.after(box);
    if (on) box.focus({ preventScroll: true });
    ta.remove();
  } finally { swapping = false; }
  return box;
}

function setUp(box, text0, fmt0, ro) {
  const st = { text: text0, ks: spread(text0, fmt0), s: 0, e: 0, put: null, lastPut: null, ro: !!ro, composing: false, hold: false };

  // ---------- what's shown ----------
  const filler = () => !st.text || st.text.endsWith('\n');      // the browser shows a last empty line only with a <br> in it
  function render() {
    const f = document.createDocumentFragment();
    for (let i = 0; i < st.text.length;) {
      let j = i + 1;
      while (j < st.text.length && st.ks[j] === st.ks[i]) j++;
      const t = document.createTextNode(st.text.slice(i, j));
      if (st.ks[i]) {
        const sp = document.createElement('span'), a = styleOf(st.ks[i]).a;
        sp.style.cssText = boxCSS(styleOf(st.ks[i]));
        if (a) sp.title = (pageOf(a) ? 'Page: ' + pageOf(a) : a) + '\n(Ctrl and click to open)';
        sp.k = st.ks[i];
        sp.append(t);
        f.append(sp);
      } else f.append(t);
      i = j;
    }
    if (filler()) f.append(document.createElement('br'));
    box.replaceChildren(f);
    box.toggleAttribute('data-empty', !st.text);
  }
  /** Is what's shown what it should be? (After the browser changed it.) */
  function shown() {
    const kids = [...box.childNodes];
    if (filler() && (!kids.length || kids.pop().nodeName !== 'BR')) return false;
    let i = 0;
    for (const n of kids) {
      const t = n.nodeType === 3 ? n : n.k && n.childNodes.length === 1 ? n.firstChild : null, k = n.nodeType === 3 ? '' : n.k;
      if (!t || t.nodeType !== 3 || !t.length || st.ks[i] !== k) return false;
      let j = i + 1;
      while (j < st.text.length && st.ks[j] === k) j++;
      if (t.data !== st.text.slice(i, j)) return false;
      i = j;
    }
    return i === st.text.length;
  }
  /** The text in the box as the browser has it now, and where places in it ([node, offset]) are in the text. */
  function read(pts = []) {
    let text = '', last = box;
    while (last.lastChild) last = last.lastChild;
    const at = pts.map(() => null);
    const mark = (n, i, len = text.length) => pts.forEach((p, k) => { if (p && p[0] === n && p[1] === i && at[k] == null) at[k] = len; });
    const visit = (n) => {
      if (n.nodeType === 3) { pts.forEach((p, k) => { if (p && p[0] === n) at[k] = text.length + Math.min(p[1], n.length); }); text += n.data; return; }
      if (n.nodeType !== 1) return;
      if (n.nodeName === 'BR') { mark(n, 0); if (n !== last) text += '\n'; return; }
      if (n !== box && /^(DIV|P|LI|UL|OL)$/.test(n.nodeName) && text && !text.endsWith('\n')) text += '\n';
      [...n.childNodes].forEach((c, i) => { mark(n, i); visit(c); });
      mark(n, n.childNodes.length);
    };
    visit(box);
    return { text: text.replace(/\r/g, ''), at };
  }
  const domSel = () => {
    const g = getSelection();
    if (!g || !g.rangeCount) return null;
    const r = g.getRangeAt(0);
    const a = box.contains(r.startContainer), b = box.contains(r.endContainer);
    // (one that only reads: a double-click's selection can end just outside it)
    return a && (b || st.ro) ? [[r.startContainer, r.startOffset], b ? [r.endContainer, r.endOffset] : [box, box.childNodes.length]] : null;
  };
  /** Where the cursor is: as the page has it while the box is being written in, else where it was left. */
  function readSel() {
    const p = st.hold ? null : domSel();
    if (!p) return;
    const r = read(p);
    if (r.text !== st.text || r.at[0] == null || r.at[1] == null) return;     // in the middle of a change
    if (r.at[0] !== st.s || r.at[1] !== st.e) st.put = null;                   // moved: what's typed next looks like what's there
    [st.s, st.e] = r.at;
  }
  /** A place in the text, on the page: at the end of the letter before it, or on a new line before the one after. */
  function place(i) {
    let at = 0;
    const kids = [...box.childNodes];
    for (let k = 0; k < kids.length; k++) {
      const t = kids[k].nodeType === 3 ? kids[k] : kids[k].firstChild;
      if (!t) return [box, k];
      const end = at + t.length;
      if (i < end || (i === end && !(st.text[i - 1] === '\n' && k < kids.length - 1))) return [t, i - at];
      at = end;
    }
    return [box, kids.length];
  }
  function putSel() {
    if (document.activeElement !== box && !st.ro) return;
    const g = getSelection(), a = place(st.s), b = st.e === st.s ? a : place(st.e);
    if (g) g.setBaseAndExtent(a[0], a[1], b[0], b[1]);
  }
  const clampSel = () => { st.s = Math.max(0, Math.min(st.s, st.text.length)); st.e = Math.max(st.s, Math.min(st.e, st.text.length)); };
  const draw = () => { tidyKs(st.text, st.ks); clampSel(); if (!shown()) { render(); putSel(); } };

  // ---------- the names a <textarea> answers to ----------
  Object.defineProperties(box, {
    rich: { value: true },
    value: {
      get: () => st.text,
      set: (v) => {
        v = String(v ?? '').replace(/\r\n?/g, '\n');
        if (v === st.text) return;
        st.ks = follow(st.text, st.ks, v, null, st.put).ks;
        st.text = v;
        draw();
      },
    },
    fmt: { get: () => gather(st.text, st.ks) },
    selectionStart: { get: () => { readSel(); return st.s; }, set: (v) => box.setSelectionRange(v, Math.max(v, st.e)) },
    selectionEnd: { get: () => { readSel(); return st.e; }, set: (v) => box.setSelectionRange(Math.min(v, st.s), v) },
    readOnly: { get: () => st.ro, set: (v) => { st.ro = !!v; box.setAttribute('contenteditable', st.ro ? 'false' : 'true'); if (st.ro) box.setAttribute('aria-readonly', 'true'); else box.removeAttribute('aria-readonly'); } },
    placeholder: { get: () => box.dataset.ph || '' },
    setSelectionRange: { value: (s, e) => { if (s !== st.s || e !== st.e) st.put = null; st.s = s; st.e = Math.max(s, e); clampSel(); putSel(); } },
    /** As a textarea's, and `look`: the style of what's put in (else that of what's beside it). */
    setRangeText: {
      value: (t, s, e, mode = 'preserve', look = null) => {
        readSel();
        if (s == null) { s = st.s; e = st.e; }
        const k = look ?? st.put ?? (e > s && st.text[s] !== '\n' && st.ks[s] ? noLink(st.ks[s]) : near(st.text, st.ks, s, e)), n = t.length, d = n - (e - s);
        let a = st.s, b = st.e;
        st.text = st.text.slice(0, s) + t + st.text.slice(e);
        st.ks = [...st.ks.slice(0, s), ...new Array(n).fill(k), ...st.ks.slice(e)];
        if (mode === 'end') a = b = s + n;
        else if (mode === 'start') a = b = s;
        else if (mode === 'select') { a = s; b = s + n; }
        else { a = a > e ? a + d : a > s ? s : a; b = b > e ? b + d : b > s ? s + n : b; }
        if (n) st.put = null;
        st.s = a; st.e = b;
        draw();
        putSel();
      },
    },
    /** The browser puts the cursor at the start when a box gets the focus: it goes back to where it was. */
    focus: { value: (o) => { st.hold = true; try { HTMLElement.prototype.focus.call(box, o); } finally { st.hold = false; } putSel(); } },
    select: { value: () => box.setSelectionRange(0, st.text.length) },
    // ---------- and its own ----------
    /** The text and its formatting, both. */
    setContent: { value: (text, fmt, s = st.s, e = s) => { st.text = text; st.ks = spread(text, fmt); st.put = null; st.s = s; st.e = e; draw(); putSel(); } },
    /** The style of what's selected (what all of it has), or of what's typed next. */
    look: {
      get: () => {
        readSel();
        if (st.s === st.e) return styleOf(st.put ?? near(st.text, st.ks, st.s));
        let out = null;
        for (let i = st.s, w = letters(); i < st.e; i++) {
          if (!w[i]) continue;
          const k = styleOf(st.ks[i]);
          if (!out) out = { ...k };
          else for (const n in out) if (out[n] !== k[n]) delete out[n];
        }
        return out || {};
      },
    },
    put: { get: () => st.put, set: (k) => { st.put = k; } },
    lastPut: { get: () => st.lastPut },
    /** Change the style of each letter from s to e: fn(style) → style. False when that changes nothing. */
    restyle: {
      value: (s, e, fn) => {
        let some = false;
        for (let i = s, w = letters(); i < e; i++) if (w[i]) { const k = keyOf(fn({ ...styleOf(st.ks[i]) })); if (k !== st.ks[i]) { st.ks[i] = k; some = true; } }
        if (some) draw();
        return some;
      },
    },
    letters: { value: () => letters() },
    /** The text up to a place as it's shown, to measure where that place is. */
    fillTo: {
      value: (el, n) => {
        el.textContent = '';
        for (let i = 0; i < n;) {
          let j = i + 1;
          while (j < n && st.ks[j] === st.ks[i]) j++;
          const sp = document.createElement('span');
          sp.style.cssText = boxCSS(styleOf(st.ks[i]));
          sp.textContent = st.text.slice(i, j);
          el.append(sp);
          i = j;
        }
      },
    },
    keepSel: { value: readSel },
  });
  /** Which places in the text are letters (true) and not a list marker, an indent or a line's end. */
  function letters() {
    const w = new Array(st.text.length).fill(true);
    let at = 0;
    for (const ln of st.text.split('\n')) { for (let i = at, e = at + listLine(ln).prefix; i < e; i++) w[i] = false; at += ln.length; if (at < w.length) w[at] = false; at++; }
    return w;
  }

  // ---------- written in ----------
  /** The browser changed the box: take it in, each letter keeping its style. */
  function sync() {
    const p = domSel(), r = read(p || []);
    st.lastPut = null;
    if (r.text !== st.text) {
      const s = p && r.at[0] != null ? r.at[0] : null, e = p && r.at[1] != null ? r.at[1] : s;
      const f = follow(st.text, st.ks, r.text, e, st.put);
      if (f.added) st.lastPut = st.put;
      st.text = r.text;
      st.ks = f.ks;
      if (!st.composing) st.put = null;
      if (s != null) { st.s = s; st.e = e; }
    } else if (p && r.at[0] != null && r.at[1] != null) [st.s, st.e] = r.at;
    if (st.composing) { tidyKs(st.text, st.ks); clampSel(); box.toggleAttribute('data-empty', !st.text); } else draw();
  }
  const tell = (type) => box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: type }));
  box.addEventListener('input', sync);
  box.addEventListener('compositionstart', () => { st.composing = true; });
  box.addEventListener('compositionend', () => { st.composing = false; sync(); });
  box.addEventListener('beforeinput', (e) => {
    const t = e.inputType;
    if (st.ro) { e.preventDefault(); return; }
    if (t === 'insertParagraph' || t === 'insertLineBreak') {
      e.preventDefault();
      const go = carryLook(box);
      readSel();
      box.setRangeText('\n', st.s, st.e, 'end');
      tell(t);
      go();
    } else if (t.startsWith('format')) {               // the B I U in an iPad's or iPhone's own menu
      e.preventDefault();
      const n = { formatBold: 'b', formatItalic: 'i', formatUnderline: 'u', formatStrikeThrough: 's' }[t];
      if (n) format(box, n);
    } else if (t === 'historyUndo' || t === 'historyRedo') e.preventDefault();
    else if (t === 'insertFromDrop') {
      e.preventDefault();
      const r = e.getTargetRanges && e.getTargetRanges()[0], at = r ? read([[r.startContainer, r.startOffset]]).at[0] : null;
      if (at != null) box.setSelectionRange(at, at);
      if (e.dataTransfer) paste(box, e.dataTransfer);
    }
  });
  box.addEventListener('dragstart', (e) => { if (e.dataTransfer && st.s !== st.e) copyTo(box, e.dataTransfer); });
  box.addEventListener('click', (e) => {
    const sp = (e.ctrlKey || e.metaKey) && e.target.closest('span'), a = sp && sp.k && styleOf(sp.k).a;
    if (a) { e.preventDefault(); if (pageOf(a)) box.dispatchEvent(new CustomEvent('openpage', { bubbles: true, detail: pageOf(a) })); else window.open(a, '_blank', 'noopener'); }
  });
  box.readOnly = st.ro;
  tidyKs(st.text, st.ks);
  render();
}
document.addEventListener('selectionchange', () => { const a = document.activeElement; if (a && a.rich) a.keepSel(); });

const changed = (ta) => ta.dispatchEvent(new Event('input', { bubbles: true }));

// ---------- the keys: bold, italic… ----------

const SIZES = [60, 75, 90, 100, 115, 130, 150, 175, 200, 250, 300];
/**
 * Format what's selected, as Word does: 'b' 'i' 'u' 's' on or off (off when all of it has it), 'h' or 'c' with a
 * color (none: off), 'z' bigger (+1) or smaller (-1), 'clear'. With nothing selected: the word the cursor is in the
 * middle of, or else what's typed next. → the box (a plain one is changed for one that shows formatting).
 */
export function format(ta, what, val) {
  if (ta.readOnly) return ta;
  if (!ta.rich) { if (what === 'clear') return ta; ta = enrich(ta); }
  let s = ta.selectionStart, e = ta.selectionEnd;
  const v = ta.value, none = s === e;
  if (none && s > 0 && isWord(v[s - 1]) && isWord(v[s])) { while (s > 0 && isWord(v[s - 1])) s--; while (e < v.length && isWord(v[e])) e++; }
  const w = ta.letters(), ks = spread(v, ta.fmt), look = ta.look;
  let has = false;
  if (s !== e) { has = true; let any = false; for (let i = s; i < e; i++) if (w[i]) { any = true; if (!styleOf(ks[i])[what]) has = false; } if (!any) has = false; } else has = !!look[what];
  const fn = (st) => {
    if (what === 'clear') return st.a ? { a: st.a } : {};
    if (what === 'z') {
      const z = st.z || 100, k = val > 0 ? SIZES.find((x) => x > z) : SIZES.findLast((x) => x < z);
      return { ...st, z: k || z };
    }
    if (what === 'h' || what === 'c') return { ...st, [what]: val || 0 };
    return { ...st, [what]: has ? 0 : 1 };
  };
  if (s === e) { ta.put = keyOf(fn({ ...look, a: 0 })); return ta; }
  if (ta.restyle(s, e, fn)) changed(ta);
  return ta;
}
/** Enter at the end of bold writing: the new line goes on in bold, as in Word. Call it before; then what it gives back. */
export function carryLook(ta) {
  if (!ta.rich || ta.selectionStart !== ta.selectionEnd) return () => {};
  const k = noLink(keyOf(ta.look));
  return () => {
    const v = ta.value, s = ta.selectionStart, ls = v.lastIndexOf('\n', s - 1) + 1, nl = v.indexOf('\n', ls);
    if (k && !listLine(v.slice(ls, nl < 0 ? v.length : nl)).content) ta.put = k;
  };
}

// ---------- copy and paste ----------

/** Put what's selected in a box on the clipboard: as text, for Word and email (HTML), and as our own. False: nothing is. */
export function copyTo(ta, dt, font, pt) {
  const v = ta.value, e = ta.selectionEnd;
  let s = ta.selectionStart;
  if (s === e) return false;
  // from the start of a list item to other lines: its bullet or number comes with it
  const ls = v.lastIndexOf('\n', s - 1) + 1, nl = v.indexOf('\n', s);
  if (nl >= 0 && nl < e && s <= ls + listLine(v.slice(ls, nl)).prefix) s = ls;
  const text = v.slice(s, e), fmt = gather(text, spread(v, fmtOf(ta)).slice(s, e));
  dt.setData('text/plain', text);
  dt.setData('text/html', clipHTML(text, fmt, font, pt));
  try { dt.setData(OWN, JSON.stringify({ text, fmt })); } catch { /* not kept: the HTML says it too */ }
  return true;
}

/** What's on the clipboard, as lines with their formatting: { lines, rich }, or null. */
export function clipLines(dt, plain = false) {
  const text = (dt.getData('text/plain') || '').replace(/\r\n?/g, '\n');
  if (!plain) {
    try {
      const own = JSON.parse(dt.getData(OWN) || 'null');
      if (own && typeof own.text === 'string' && own.text === text) {
        const ks = spread(own.text, own.fmt), lines = plainLines(own.text);
        let at = 0;
        for (const l of lines) { const n = own.text.indexOf('\n', at), end = n < 0 ? own.text.length : n; l.ks = ks.slice(end - l.text.length, end); at = end + 1; }
        return { lines, rich: lines.some((l) => l.kind || l.ks.some(Boolean)), own: true };
      }
    } catch { /* not ours */ }
    const r = readHTML(dt.getData('text/html'));
    if (r && r.rich) return r;
  }
  return text ? { lines: plainLines(text), rich: false } : null;
}

/** Paste into a box, with its formatting (`plain`: only the text). → the box, or null: nothing done (let the browser). */
export function paste(ta, dt, plain = false) {
  if (ta.readOnly) return null;
  const got = clipLines(dt, plain);
  if (!got) return null;
  let { lines } = got;
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  if (!got.rich && lines.length === 1) {              // a few plain words: they look like what they're put in
    if (!ta.rich) return null;
    ta.setRangeText(lines[0].text, s, e, 'end');
    changed(ta);
    return ta;
  }
  const ls = v.lastIndexOf('\n', s - 1) + 1, nl = v.indexOf('\n', e), le = nl < 0 ? v.length : nl;
  const sl = v.indexOf('\n', ls), p = listLine(v.slice(ls, sl < 0 ? v.length : sl));
  const into = Math.max(s, ls + p.prefix), before = v.slice(ls + p.prefix, into), after = v.slice(Math.max(e, into), le);
  const ks = spread(v, fmtOf(ta)), k0 = ks.slice(ls + p.prefix, into), k1 = ks.slice(Math.max(e, into), le);
  const lists = lines.some((l) => l.kind);
  // paragraphs pasted in a list are items of it
  if (p.kind && !lists && lines.length > 1) lines = lines.filter((l) => l.text.trim()).map((l) => ({ ...l, kind: p.kind, lvl: Math.min(8, p.lvl + l.lvl) }));
  else if (p.kind && lists && !before.trim() && p.lvl) lines = lines.map((l) => ({ ...l, lvl: Math.max(0, Math.min(8, l.lvl + p.lvl - lines[0].lvl)) }));
  if (!lines.length) return ta;
  const first = lines[0];
  // the first goes on with the line it's put in; on an empty one it's a line of its own, as it was
  const own = !before.trim() && (lines.length > 1 || !after.trim()) && (first.kind || (lines.length > 1 && lists)) ? first : { lvl: p.lvl, kind: p.kind };
  const all = lines.map((l) => ({ lvl: l.lvl, kind: l.kind, text: l.text, ks: l.ks }));
  all[0] = { lvl: own.lvl, kind: own.kind, text: before + first.text, ks: [...k0, ...first.ks] };
  const z = all[all.length - 1], endAt = z.text.length;
  z.text += after;
  z.ks = [...z.ks, ...k1];
  const mid = buildText(all), head = v.slice(0, ls), tail = v.slice(le);
  let text = head + mid.text + tail;
  let nk = [...ks.slice(0, ls), ...spread(mid.text, mid.fmt), ...ks.slice(le)];
  // where the cursor goes: after what was pasted
  const row = head.split('\n').length - 1 + all.length - 1, nt = listNormalize(text);
  if (nt !== text) { nk = follow(text, nk, nt).ks; text = nt; }
  const rows = text.split('\n');
  let pos = 0;
  for (let i = 0; i < row; i++) pos += rows[i].length + 1;
  pos += listLine(rows[row]).prefix + endAt;
  const fmt = gather(text, nk);
  if (!ta.rich && !fmt.length) { ta.value = text; ta.setSelectionRange(pos, pos); }
  else { ta = enrich(ta); ta.setContent(text, fmt, pos); }
  changed(ta);
  return ta;
}
