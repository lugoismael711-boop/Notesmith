// Formatting of a note's text: bold, italic, underline, struck, highlight, color, size, links.
//
// The text itself stays plain (search, lists, the series and older notes work on it as before). Its formatting is
// kept beside it, as runs: [[start, end, { b: 1, c: '#c00000' }], …]. List markers and indents are never formatted.
//   b bold · i italic · u underlined · s struck · h highlight (a color) · c color · z size (% of the text's) ·
//   v 'sup' or 'sub' · a a link
//
// Also here: what's pasted (HTML, from Word, Outlook, Excel, a web page) as text with its formatting, and text
// with its formatting as HTML (to copy to Word, for the PDF and the web page) or Markdown (for the journal).

import { listLine, listItem, listNormalize, INDENT, NBSP } from './lists.js';
import { esc } from './ui.js';

const NAMES = ['b', 'i', 'u', 's', 'h', 'c', 'z', 'v', 'a'];
const HEX = /^#[0-9a-f]{6}$/i;
const okLink = (u) => typeof u === 'string' && /^(https?:|mailto:|file:|page:)[^\n\r]*$/i.test(u);
/** A link to one of your pages ('' : it isn't one). It's only a link here: in what's sent or printed it's plain words. */
export const pageOf = (u) => (/^page:/i.test(u || '') ? u.slice(5) : '');

// ---------- styles, as short strings (the same style is the same string) ----------

/** A style as a string: '' for none. Only what's known is kept, so nothing else can get on the page. */
export function keyOf(st) {
  if (!st || typeof st !== 'object') return '';
  const o = {};
  for (const n of NAMES) {
    const v = st[n];
    if (!v) continue;
    if (n === 'b' || n === 'i' || n === 'u' || n === 's') o[n] = 1;
    else if (n === 'h' || n === 'c') { if (HEX.test(v)) o[n] = v.toLowerCase(); }
    else if (n === 'z') { const z = Math.round(+v); if (z >= 40 && z <= 400 && z !== 100) o.z = z; }
    else if (n === 'v') { if (v === 'sup' || v === 'sub') o.v = v; }
    else if (okLink(v)) o.a = v;
  }
  return Object.keys(o).length ? JSON.stringify(o) : '';
}
const styles = new Map();
/** The style a string stands for. */
export function styleOf(key) {
  if (!key) return {};
  if (!styles.has(key)) styles.set(key, Object.freeze(JSON.parse(key)));
  return styles.get(key);
}

// ---------- runs ⇄ a style for each character ----------

/** The style of each character of a text. */
export function spread(text, fmt) {
  const ks = new Array(text.length).fill('');
  for (const r of Array.isArray(fmt) ? fmt : []) {
    if (!Array.isArray(r)) continue;
    const k = keyOf(r[2]);
    if (k) for (let i = Math.max(0, r[0] | 0), e = Math.min(text.length, r[1] | 0); i < e; i++) ks[i] = k;
  }
  return ks;
}
/** Runs from a style for each character. A run is on one line, and leaves out the line's list marker and indent. */
export function gather(text, ks) {
  const out = [];
  let at = 0;
  for (const ln of text.split('\n')) {
    let i = at + listLine(ln).prefix;
    const end = at + ln.length;
    while (i < end) {
      const k = ks[i];
      let j = i + 1;
      while (j < end && ks[j] === k) j++;
      if (k) out.push([i, j, { ...styleOf(k) }]);
      i = j;
    }
    at = end + 1;
  }
  return out;
}
/** Runs made tidy for their text (from a backup, say); [] for none. */
export const tidyFmt = (text, fmt) => (Array.isArray(fmt) && fmt.length ? gather(text, spread(text, fmt)) : []);
export const sameFmt = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
/** The runs of part of a text (from s up to e), counted from its start. */
export function cutFmt(fmt, s, e = Infinity) {
  const out = [];
  for (const [a, b, st] of fmt || []) { const x = Math.max(a, s), y = Math.min(b, e); if (x < y) out.push([x - s, y - s, st]); }
  return out;
}
const moveFmt = (fmt, d) => (fmt || []).map(([a, b, st]) => [a + d, b + d, st]);
/** Texts put together with `sep` between them: [{ text, fmt }, …] → { text, fmt }. */
export function joinTexts(list, sep = '\n') {
  let text = '';
  const fmt = [];
  list.forEach((x, i) => { if (i) text += sep; fmt.push(...moveFmt(x.fmt, text.length)); text += x.text; });
  return { text, fmt };
}
/** A text without the space around it, and its runs. */
export function trimText(text, fmt) {
  const t = text.trim(), s = text.indexOf(t);
  return { text: t, fmt: cutFmt(fmt, s, s + t.length) };
}

// ---------- the text changed: its formatting stays on the same words ----------

/** The words of a text, without the list markers and indents, and where each character is. */
function words(text) {
  let str = '', at = 0;
  const pos = [];
  text.split('\n').forEach((ln, k) => {
    if (k) { str += '\n'; pos.push(at - 1); }
    for (let i = listLine(ln).prefix; i < ln.length; i++) { str += ln[i]; pos.push(at + i); }
    at += ln.length + 1;
  });
  return { str, pos };
}
/** A style without its link (what's written beside a link isn't part of it). */
export const noLink = (k) => { if (!k || !styleOf(k).a) return k; const { a, ...st } = styleOf(k); return keyOf(st); };
/** What's written at a place looks like: the letter before it on the line, or (at the line's start) the one after. */
function inherit(str, ks, at, after = at) {
  const p = at > 0 && str[at - 1] !== '\n' ? ks[at - 1] : null, n = after < str.length && str[after] !== '\n' ? ks[after] : null;
  if (p != null) return p && p === n ? p : noLink(p);       // a link goes on only inside it
  return noLink(n || '');
}
/**
 * A text was changed (typed in, a list renumbered or indented…): the style of each character of the new one.
 * `caret`: where the cursor is now (of two ways to see a change, the one that ends there). `put`: the style of
 * what's new (else it looks like what it's written next to). → { ks, added: what's new, look: its style }
 */
export function follow(old, ks, text, caret = null, put = null) {
  const a = words(old), b = words(text), A = a.str, B = b.str, aks = a.pos.map((i) => ks[i] || '');
  let c = null;
  if (caret != null) { c = 0; while (c < b.pos.length && b.pos[c] < caret) c++; }
  const split = (limit) => {
    let suf = 0, pre = 0;
    const m = Math.min(A.length, B.length, limit);
    while (suf < m && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
    const m2 = Math.min(A.length, B.length) - suf;
    while (pre < m2 && A[pre] === B[pre]) pre++;
    return [pre, suf];
  };
  let [pre, suf] = split(Infinity);
  if (c != null) { const [p, q] = split(B.length - c); if (p + q >= pre + suf) { pre = p; suf = q; } }
  const gone = A.length - pre - suf, look = put ?? (gone && A[pre] !== '\n' ? noLink(aks[pre]) : inherit(A, aks, pre, pre + gone));
  const out = new Array(text.length).fill('');
  for (let i = 0; i < B.length; i++) out[b.pos[i]] = i < pre ? aks[i] : i >= B.length - suf ? aks[A.length - (B.length - i)] : B[i] === '\n' ? '' : look;
  return { ks: out, added: B.slice(pre, B.length - suf), look };
}

// ---------- kept with a note ----------

/** The formatting of a note's text (o.text and o.fmt) or an action item's note (o.note and o.noteFmt). */
export function getFmt(o, k = 'text') {
  const f = k === 'text' ? 'fmt' : k + 'Fmt', runs = o && o[f], t = String((o && o[k]) || '');
  if (!Array.isArray(runs) || !runs.length) return [];
  // it says which text it was for: changed since by an older version of the app, it's moved along with the words
  const was = o[f + 'Of'];
  return typeof was === 'string' && was !== t ? gather(t, follow(was, spread(was, runs), t, null, '').ks) : tidyFmt(t, runs);
}
/** Keep it (none: nothing's kept). The text is set first. */
export function setFmt(o, fmt, k = 'text') {
  const f = k === 'text' ? 'fmt' : k + 'Fmt';
  if (fmt && fmt.length) { o[f] = fmt; o[f + 'Of'] = String(o[k] || ''); } else { delete o[f]; delete o[f + 'Of']; }
}

// ---------- as HTML ----------

let shade = (c) => c;
/** How a color someone picked is shown on the page (dark ink on a dark page is made light). What's kept and sent is the color itself. */
export const shadeWith = (f) => { shade = f; };
const css = (st, page) => [
  st.c ? `color:${page && !st.h ? shade(st.c) : st.c}` : page && st.h && shade('#1b1b1b') !== '#1b1b1b' ? 'color:#1b1b1b' : '',
  st.h ? `background-color:${st.h}` : '',
  // on the page a big or small letter keeps to the ruled lines
  st.z && !st.v ? `font-size:${page ? Math.max(60, Math.min(150, st.z)) + '%;line-height:0' : typeof st.pt === 'number' ? (st.pt * st.z / 100).toFixed(1) + 'pt' : st.z + '%'}` : '',
].filter(Boolean).join(';');
/** The CSS of a style in the writing box. */
export function boxCSS(st) {
  const line = [st.u || (st.a && !pageOf(st.a)) ? 'underline' : '', st.s ? 'line-through' : ''].filter(Boolean).join(' ');
  return [css(st, true), st.b ? 'font-weight:700' : '', st.i ? 'font-style:italic' : '', line ? 'text-decoration:' + line : '', pageOf(st.a) ? 'border-bottom:1px dashed currentColor' : '',
    st.v ? `vertical-align:${st.v === 'sup' ? 'super' : 'sub'};font-size:70%;line-height:0` : '', st.a && !st.c ? 'color:var(--a-ink, #1a56db)' : ''].filter(Boolean).join(';');
}
/** One stretch of text in a style, as HTML. `pt`: sizes in points, of this size (Word knows those). */
function dress(t, k, pt, txt) {
  const st = styleOf(k), c = css(pt ? { ...st, pt } : st);
  let h = txt(t);
  if (!k) return h;
  if (st.v) h = `<${st.v}>${h}</${st.v}>`;
  if (st.s) h = `<s>${h}</s>`;
  if (st.u) h = `<u>${h}</u>`;
  if (st.i) h = `<i>${h}</i>`;
  if (st.b) h = `<b>${h}</b>`;
  if (c) h = `<span style="${c}">${h}</span>`;
  if (st.a && !pageOf(st.a)) h = `<a href="${esc(st.a)}">${h}</a>`;
  return h;
}
function inlineKs(text, ks, pt = 0, txt = esc) {
  let h = '';
  for (let i = 0; i < text.length;) { let j = i + 1; while (j < text.length && ks[j] === ks[i]) j++; h += dress(text.slice(i, j), ks[i], pt, txt); i = j; }
  return h;
}
/** A text with its formatting as HTML, on one line or with its line ends as they are. */
export const inlineHTML = (text, fmt) => (fmt && fmt.length ? inlineKs(text, spread(text, fmt)) : esc(text));
/** Its lines, for lists drawn elsewhere: [{ lvl, kind, mark, text, html }]. */
export function linesOf(text, fmt) {
  const ks = spread(text, fmt), out = [];
  let at = 0;
  for (const ln of text.split('\n')) {
    const p = listLine(ln), from = at + p.prefix;
    out.push({ lvl: p.lvl, kind: p.kind, mark: ln.slice(p.lvl * INDENT.length, p.prefix).trim(), text: p.content, html: inlineKs(p.content, ks.slice(from, at + ln.length)) });
    at += ln.length + 1;
  }
  return out;
}

/** Lines with no level skipped (• then › is • then –), for reading: each one's level is how many it's under. */
export function stepLevels(lines) {
  const under = [];
  return lines.map((l) => {
    if (!l.text.trim() && !l.kind) return l;
    while (under.length && under[under.length - 1] >= l.lvl) under.pop();
    const lvl = under.push(l.lvl) - 1;
    return lvl === l.lvl ? l : { ...l, lvl, mark: l.kind === 'bullet' ? listItem(lvl, 'bullet', 1, '').trim() : l.mark };
  });
}

const DISC = ['disc', 'circle', 'square'], NUM = ['decimal', 'lower-alpha', 'lower-roman'], NUM_T = ['1', 'a', 'i'];
const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
const fromRoman = (s) => [...s].reduce((n, ch, i) => n + (ROMAN[ch] < (ROMAN[s[i + 1]] || 0) ? -1 : 1) * (ROMAN[ch] || 0), 0);
const markNo = (m, lvl) => { m = m.replace(/\.$/, ''); return lvl % 3 === 0 ? parseInt(m, 10) || 1 : lvl % 3 === 1 ? [...m].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 96, 0) || 1 : fromRoman(m) || 1; };
/** Spaces as Word and email keep them (as many as there are, also at a line's ends). */
const hard = (t) => esc(t).replace(/\t/g, '&nbsp;&nbsp;&nbsp; ').replace(/\u00a0/g, '&nbsp;');
const holdSpaces = (line) => line.replace(/ {2,}/g, (m) => NBSP.repeat(m.length - 1) + ' ').replace(/^ | $/g, NBSP);
/**
 * Text as HTML for the clipboard: real lists, indents, and rows with tabs in them as a table, in `font`
 * (Calibri 11 to start with, as Word and Outlook have it), so it pastes there as it looks here.
 */
export function clipHTML(text, fmt, font = 'Calibri,Arial,sans-serif', pt = 11) {
  const ks = spread(text, fmt), lines = [];
  let at = 0;
  for (const ln of text.split('\n')) {
    const p = listLine(ln), from = at + p.prefix;
    lines.push({ ...p, mark: ln.slice(p.lvl * INDENT.length, p.prefix).trim(), ks: ks.slice(from, at + ln.length) });
    at += ln.length + 1;
  }
  const line = (l) => inlineKs(holdSpaces(l.content), l.ks, pt, hard) || '&nbsp;';
  const open = [];                      // the lists we're in: 'ul' or 'ol', the outermost first
  let h = '';
  const close = (n) => { while (open.length > n) h += `</li></${open.pop()}>`; };
  if (lines.length === 1 && !lines[0].kind && !lines[0].lvl) h = inlineKs(holdSpaces(lines[0].content), lines[0].ks, pt, hard);
  else for (let i = 0; i < lines.length; i++) {
    const l = lines[i], tabs = (x) => (x && !x.kind ? x.content.split('\t').length - 1 : 0);
    if (l.kind) {
      const tag = l.kind === 'bullet' ? 'ul' : 'ol';
      close(l.lvl + 1);
      if (open.length === l.lvl + 1 && open[l.lvl] !== tag) close(l.lvl);
      if (open.length === l.lvl + 1) h += '</li>';
      else while (open.length <= l.lvl) {
        const k = open.length, last = k === l.lvl;
        h += last && tag === 'ol' ? `<ol type="${NUM_T[k % 3]}" start="${markNo(l.mark, k)}" style="margin-top:0;margin-bottom:0;list-style-type:${NUM[k % 3]}">` : `<ul style="margin-top:0;margin-bottom:0;list-style-type:${DISC[k % 3]}">`;
        if (!last) h += '<li style="list-style-type:none">';
        open.push(last ? tag : 'ul');
      }
      h += `<li>${line(l)}`;
      continue;
    }
    if (open.length && l.lvl && l.content.trim()) { close(Math.min(open.length, l.lvl)); h += `<br>${line(l)}`; continue; }   // more of an item, on its own line
    close(0);
    if (tabs(l) && tabs(lines[i + 1]) === tabs(l)) {
      h += '<table style="border-collapse:collapse" cellpadding="4">';
      for (const n = tabs(l); tabs(lines[i]) === n; i++) {
        const r = lines[i];
        h += '<tr>';
        for (let s = 0, c = 0; c <= n; c++) { const e = c < n ? r.content.indexOf('\t', s) : r.content.length; h += `<td style="border:1px solid #999;padding:2px 6px">${inlineKs(r.content.slice(s, e), r.ks.slice(s, e), pt, hard)}</td>`; s = e + 1; }
        h += '</tr>';
      }
      i--;
      h += '</table>';
      continue;
    }
    h += `<p style="margin:0${l.lvl ? ` 0 0 ${l.lvl * 0.5}in` : ''}">${line(l)}</p>`;
  }
  close(0);
  const st = `font-family:${esc(font)};font-size:${pt}pt`;
  return /^<(ul|ol|p|table)/.test(h) ? `<div data-notesmith="${pt}" style="${st}">${h}</div>` : `<span data-notesmith="${pt}" style="${st}">${h}</span>`;
}

// ---------- from HTML ----------

const px = (v) => parseFloat(v) || 0;
const rgb = (v) => { const m = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)(?:[,/ ]+([\d.]+))?/.exec(v || ''); return m && (m[4] == null || +m[4] > 0.05) ? [+m[1], +m[2], +m[3]] : null; };
const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const light = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const vivid = (c) => Math.max(...c) - Math.min(...c) >= 40;
const toAlpha = (n) => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s; return s; };
const toRoman = (n) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
  .reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
const KEEP = new Set(['style', 'class', 'href', 'start', 'value', 'type', 'color', 'bgcolor', 'size', 'align', 'data-notesmith']);

/** Only what says how it looks: no scripts, pictures, frames, or anything that would load. */
function clean(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,noscript,template,link,meta,base,iframe,frame,object,embed,img,picture,svg,video,audio,canvas,input,button,select,textarea,title').forEach((x) => x.remove());
  const safe = (s) => s.replace(/@import[^;]*;?/gi, '').replace(/url\s*\([^)]*\)?/gi, 'none').replace(/expression\s*\(/gi, '');
  for (const s of doc.querySelectorAll('style')) s.textContent = safe(s.textContent).replace(/<!--|-->/g, '');
  for (const e of doc.querySelectorAll('*')) {
    const mso = /mso-list:\s*([^;"]+)/i.exec(e.getAttribute('style') || '');
    for (const a of [...e.attributes]) if (!KEEP.has(a.name)) e.removeAttribute(a.name);
    if (e.hasAttribute('style')) e.setAttribute('style', safe(e.getAttribute('style')));
    if (mso) e.setAttribute('data-mso', mso[1].trim().toLowerCase());
  }
  return doc;
}

/**
 * What was copied elsewhere, as lines with their formatting; null when there's nothing to keep but plain text.
 * It's laid out in an empty frame nobody sees (scripts off, nothing loaded), so Word's and Excel's own styles count.
 */
export function readHTML(html) {
  if (!html || !/[<]/.test(html)) return null;
  const doc = clean(html), frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:900px;height:600px;border:0;visibility:hidden';
  document.body.append(frame);
  try {
    const d = frame.contentDocument;
    d.open(); d.write('<!doctype html><html></html>'); d.close();       // as pages are laid out now: tables take the page's font
    d.replaceChild(d.importNode(doc.documentElement, true), d.documentElement);
    const lines = d.body ? readLines(d) : [];
    const own = d.querySelector('[data-notesmith]');
    return finish(lines, own ? parseFloat(own.getAttribute('data-notesmith')) || 11 : 0);
  } catch { return null; } finally { frame.remove(); }
}

function readLines(d) {
  const view = d.defaultView, look = (e) => view.getComputedStyle(e), lines = [];
  let cur = null, gap = 0, cell = 0;      // the line being read; the space over the next one; in a table's cell
  const start = (st) => {
    if (cur) return cur;
    const li = st.li;
    cur = { lvl: st.lvl, kind: null, mark: '', head: st.head, parts: [], word: st.word };
    if (li) { if (!li.used) { Object.assign(cur, { lvl: li.lvl, kind: li.kind, mark: li.mark }); li.used = true; } else cur.lvl = li.lvl + 1; }
    const last = lines[lines.length - 1];
    if (!cell && gap >= 14 && last && !cur.kind && !last.kind && !last.head && last.parts.length) lines.push({ lvl: 0, kind: null, mark: '', parts: [] });
    gap = 0;
    return cur;
  };
  const end = () => { if (cur) lines.push(cur); cur = null; };
  const text = (t, cs, st) => {
    const pre = /^(pre|break-spaces)/.test(cs.whiteSpace), bits = pre || cs.whiteSpace === 'pre-line' ? t.replace(/\r/g, '').split('\n') : [t];
    bits.forEach((bit, i) => {
      if (i) { start(st); end(); }
      let v = pre ? bit : bit.replace(/[ \t\r\n\f]+/g, ' ');
      if (!pre) {
        const p = cur && cur.parts[cur.parts.length - 1];
        if (!p || /[ \t]$/.test(p.t) && !p.hard) v = v.replace(/^ /, '');
      }
      if (!v) return;
      if (cs.textTransform === 'uppercase') v = v.toUpperCase();
      const z = px(cs.fontSize), c = st.a || st.dead ? null : rgb(cs.color);
      const o = { ...(+cs.fontWeight >= 600 || cs.fontWeight === 'bold' ? { b: 1 } : {}), ...(/italic|oblique/.test(cs.fontStyle) ? { i: 1 } : {}),
        ...(st.u ? { u: 1 } : {}), ...(st.s ? { s: 1 } : {}), ...(st.h ? { h: st.h } : {}), ...(st.v ? { v: st.v } : {}), ...(st.a ? { a: st.a } : {}),
        ...(c && vivid(c) && (light(c) < 0.8 || st.h) ? { c: hex(c) } : {}) };
      start(st).parts.push({ t: v, st: o, z: st.v ? 0 : z, hard: / $/.test(v) });
    });
  };
  const walk = (node, st) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { text(n.data, look(n.parentElement), st); continue; }
      if (n.nodeType !== 1) continue;
      const tag = n.tagName, cs = look(n);
      if (cs.display === 'none' || tag === 'STYLE' || tag === 'HEAD') continue;
      if (tag === 'BR') { start(st); end(); continue; }
      const mso = n.getAttribute('data-mso') || '';
      if (mso === 'ignore') continue;                       // Word's own bullet or number: read with its paragraph
      const st2 = { ...st }, inline = /^inline/.test(cs.display), deco = cs.textDecorationLine || cs.textDecoration || '';
      if (tag === 'A') { if (okLink(n.getAttribute('href') || '')) st2.a = n.getAttribute('href'); else st2.dead = n.hasAttribute('href'); }      // a link nowhere we'd go: just its words
      else if (/underline/.test(deco)) st2.u = 1;
      if (/line-through/.test(deco)) st2.s = 1;
      const bg = inline ? rgb(cs.backgroundColor) : null;
      if (bg && light(bg) < 0.97) st2.h = hex(bg);
      if (cs.verticalAlign === 'super' || tag === 'SUP') st2.v = 'sup'; else if (cs.verticalAlign === 'sub' || tag === 'SUB') st2.v = 'sub';
      if (tag === 'TABLE' && !n.querySelector('table') && [...n.rows].some((r) => r.cells.length > 1)) { table(n, st2); continue; }
      if (inline || cs.display === 'contents') { walk(n, st2); continue; }
      // a block: on lines of its own
      end();
      if (/^H[1-6]$/.test(tag)) st2.head = +tag[1];
      const word = /^p$/i.test(tag) && mso && /level\d/.test(mso) ? wordItem(n, mso) : null;
      const own = n.style.marginLeft;
      if (tag === 'LI') st2.li = item(n, cs);
      else if (word) { st2.li = word; st2.lvl = 0; }
      else if (tag === 'BLOCKQUOTE') st2.lvl = Math.min(8, st.lvl + 1);
      else if (/^[\d.]+(px|pt|in|cm|mm|em|pc)$/.test(own) && !/^(UL|OL)$/.test(tag)) st2.lvl = Math.min(8, st.lvl + Math.round(px(cs.marginLeft) / 48));
      if (tag !== 'LI' && !/^(UL|OL)$/.test(tag)) gap = Math.max(gap, px(cs.marginTop));
      walk(n, st2);
      if ((tag === 'LI' || word) && !st2.li.used && !n.querySelector('li')) start(st2);
      end();
      gap = tag === 'LI' || /^(UL|OL)$/.test(tag) ? 0 : Math.max(gap, px(cs.marginBottom));
    }
  };
  /** A list item: how deep, and its bullet or number as it's shown. */
  const item = (li, cs) => {
    let depth = -1;
    for (let p = li.parentElement; p; p = p.parentElement) if (/^(UL|OL)$/.test(p.tagName)) depth++;
    const lvl = Math.max(0, Math.min(8, depth)), type = cs.listStyleType, list = li.parentElement;
    const kind = type === 'none' ? null : /decimal|alpha|latin|roman/.test(type) ? 'number' : 'bullet';
    if (kind !== 'number') return { lvl, kind, mark: '', used: false };
    let no = list && list.tagName === 'OL' && list.hasAttribute('start') ? parseInt(list.getAttribute('start'), 10) : 1;
    for (const x of list ? list.children : []) {
      if (x.tagName !== 'LI') continue;
      if (x.hasAttribute('value')) no = parseInt(x.getAttribute('value'), 10) || no;
      if (x === li) break;
      no++;
    }
    const m = /alpha|latin/.test(type) ? toAlpha(no) : /roman/.test(type) ? toRoman(no) : String(no);
    return { lvl, kind, mark: (/upper/.test(type) ? m.toUpperCase() : m) + '.', used: false };
  };
  /** A paragraph Word has in a list (it isn't a list in its HTML): its level, and the bullet or number it wrote. */
  const wordItem = (p, mso) => {
    const lvl = Math.max(0, Math.min(8, parseInt(/level(\d)/.exec(mso)[1], 10) - 1)), ig = p.querySelector('[data-mso="ignore"]');
    const m = ig ? ig.textContent.replace(/[\s\u00a0]+/g, ' ').trim() : '';
    if (!m) return { lvl, kind: null, mark: '', used: false };
    const no = /^\(?([0-9]+|[A-Za-z]{1,5})([.)]([0-9]+[.)]?)*)$/.test(m);
    return { lvl, kind: no ? 'number' : 'bullet', mark: no ? m : '', used: false };
  };
  /** A table: a line for each row, a tab between its cells. */
  const table = (t, st) => {
    end();
    for (const r of t.rows) {
      const row = { lvl: 0, kind: null, mark: '', parts: [], row: true };
      [...r.cells].forEach((c, i) => {
        if (i) row.parts.push({ t: '\t', st: {}, z: 0, hard: true });
        const at = lines.length;
        cell++;
        const deco = look(c).textDecorationLine || '';
        walk(c, { ...st, li: null, lvl: 0, ...(/underline/.test(deco) ? { u: 1 } : {}), ...(/line-through/.test(deco) ? { s: 1 } : {}) });
        end();
        cell--;
        lines.splice(at).filter((l) => l.parts.length).forEach((l, k) => {
          if (k) row.parts.push({ t: ' ', st: {}, z: 0 });
          if (l.kind) row.parts.push({ t: (l.mark || '•') + ' ', st: {}, z: 0 });
          row.parts.push(...l.parts);
        });
        for (let x = 1; x < c.colSpan; x++) row.parts.push({ t: '\t', st: {}, z: 0, hard: true });
      });
      lines.push(row);
    }
    gap = 0;
  };
  walk(d.body, { lvl: 0, li: null, head: 0 });
  end();
  return lines;
}

/** The lines read, made into Notesmith's: its bullets and numbers, sizes against the text's own size (`ours`: copied from here, in that many points). */
function finish(lines, ours) {
  // the size most of it is in: that's the page's size, and headings are bigger than it
  const sizes = new Map();
  let head = 0;
  for (const l of lines) for (const p of l.parts) if (p.z && p.t.trim()) { if (l.head) { head = p.z; continue; } sizes.set(p.z, (sizes.get(p.z) || 0) + p.t.trim().length); }
  const base = ours ? ours * 4 / 3 : sizes.size ? [...sizes].sort((a, b) => b[1] - a[1])[0][0] : head ? 14.67 : 0;
  const out = [];
  for (const l of lines) {
    let text = '';
    const ks = [];
    for (const p of l.parts) {
      const t = p.t.replace(/\u00a0/g, ' ').replace(/[\u200b\ufeff]/g, ''), z = p.z && base ? Math.round(p.z / base * 20) * 5 : 100, k = keyOf({ ...p.st, ...(z < 92 || z > 108 ? { z } : {}) });
      text += t;
      for (let i = 0; i < t.length; i++) ks.push(k);
    }
    const n = l.row ? text.length : text.trimEnd().length;
    text = text.slice(0, n);
    ks.length = n;
    if (!text.trim() && !l.kind) { text = ''; ks.length = 0; }
    const x = { lvl: l.lvl, kind: l.kind, mark: l.mark, head: l.head || 0, text, ks };
    // a bullet written as a letter (Word's list, on an iPad): a bullet
    const bl = !x.kind && /^(?:[·•●○▪■§‣◦]\s+|o\s{2,})(?=\S)/.exec(x.text);
    if (bl) { x.kind = 'bullet'; x.lvl = Math.max(0, x.lvl - 1); x.text = x.text.slice(bl[0].length); x.ks = x.ks.slice(bl[0].length); }
    out.push(x);
  }
  while (out.length && !out[0].text && !out[0].kind) out.shift();
  while (out.length && !out[out.length - 1].text && !out[out.length - 1].kind) out.pop();
  // Notesmith numbers its lists 1. a. i. from the start. A number it would change stays as it's written.
  if (!ours) for (let again = true; again;) {
    again = false;
    const now = listNormalize(out.map((l) => listItem(l.lvl, l.kind, 1, l.text)).join('\n')).split('\n');
    out.forEach((l, i) => {
      if (l.kind !== 'number' || again) return;
      const p = listLine(now[i]);
      if (now[i].slice(p.lvl * INDENT.length, p.prefix).trim() === l.mark) return;
      l.kind = null;
      l.text = l.mark + ' ' + l.text;
      l.ks = [...new Array(l.mark.length + 1).fill(''), ...l.ks];
      again = true;
    });
  }
  const rich = out.some((l) => l.kind || l.lvl || l.ks.some(Boolean) || /^\S{1,6}[.)] /.test(l.text) && l.mark);
  return out.length ? { lines: out, rich } : null;
}

/** Lines as a text with its formatting. */
export function buildText(lines) {
  let text = '';
  const ks = [];
  lines.forEach((l, i) => {
    const pre = (i ? '\n' : '') + listItem(l.lvl, l.kind, 1, '');
    text += pre + l.text;
    for (let k = 0; k < pre.length; k++) ks.push('');
    ks.push(...l.ks);
  });
  const nt = listNormalize(text);
  return { text: nt, fmt: gather(nt, nt === text ? ks : follow(text, ks, nt).ks) };
}
/** Plain text pasted, as lines. */
export const plainLines = (text) => text.replace(/\r\n?/g, '\n').split('\n').map((ln) => { const p = listLine(ln); return { lvl: p.lvl, kind: p.kind, mark: p.kind === 'number' ? ln.slice(p.lvl * INDENT.length, p.prefix).trim() : '', head: 0, text: p.content, ks: new Array(p.content.length).fill('') }; });

// ---------- as Markdown (the journal and pages) ----------

/** Lines as Markdown: [{ indent, text }]. Colors and sizes have no Markdown: they're left out (a big line is a heading). */
export function toMarkdown(lines) {
  return lines.filter((l) => l.text.trim()).map((l) => {
    const zs = l.ks.map((k) => styleOf(k).z || 100), big = l.head || (!l.kind && zs.length && Math.min(...zs) >= 130 ? (Math.min(...zs) >= 160 ? 1 : 2) : 0);
    let t = '';
    for (let i = 0; i < l.text.length;) {
      const st = styleOf(l.ks[i]), k = keyOf({ b: big ? 0 : st.b, i: st.i, u: st.u, s: st.s, h: st.h, a: st.a });
      let j = i + 1;
      while (j < l.text.length) { const s2 = styleOf(l.ks[j]); if (keyOf({ b: big ? 0 : s2.b, i: s2.i, u: s2.u, s: s2.s, h: s2.h, a: s2.a }) !== k) break; j++; }
      const x = l.text.slice(i, j), m = /^(\s*)([\s\S]*?)(\s*)$/.exec(x), s = styleOf(k);
      let v = m[2];
      if (v) {
        if (pageOf(s.a)) v = `[[${pageOf(s.a)}]]`;
        else if (s.a) v = `[${v.replace(/[[\]]/g, '')}](${s.a.replace(/[\s()]/g, (c) => '%' + c.charCodeAt(0).toString(16))})`;
        if (s.h) v = `==${v}==`;
        if (s.s) v = `~~${v}~~`;
        if (s.u) v = `<u>${v}</u>`;
        if (s.i) v = s.b ? `_${v}_` : `*${v}*`;
        if (s.b) v = `**${v}**`;
      }
      t += m[1] + v + m[3];
      i = j;
    }
    return { indent: l.lvl, text: (big ? '#'.repeat(Math.min(3, big)) + ' ' : '') + (l.kind === 'number' && l.mark ? l.mark + ' ' : '') + t.trim() };
  });
}
