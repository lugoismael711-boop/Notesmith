// The papers a note can be on: six lined ones, and graph paper whose boxes are their real size (⅛, ¼, ½ and 1 inch).
// Also here: how big an inch is on this screen, lines that fit the boxes, and the Meeting pad's left column.

import { el } from './ui.js';

export const LINED = {
  notebook: { label: 'Notebook', say: 'White, with pale blue lines and one red margin', bg: '#fffefb', rule: '#bccfe6', margin: '#e2a3a0' },
  legal: { label: 'Legal pad', say: 'Soft yellow, with a double red margin', bg: '#fdf6c9', rule: '#a9c0d8', margin: '#d98a84' },
  cue: { label: 'Meeting pad', say: 'A wide column on the left: who said it, a time, a price', bg: '#ffffff', rule: '#ccd3dc', margin: '#8fa3bb', band: '#f3f6f9' },
  eng: { label: 'Engineer’s pad', say: 'Pale green, with faint squares behind the lines', bg: '#eef5e6', rule: '#a5c69b', margin: '#8fb884', small: '#d3e4ca' },
  field: { label: 'Field book', say: 'Lines on the left, squares on the right for the sketch or the photo', bg: '#fdfcf4', rule: '#a9cbd6', margin: '#dd9a93', small: '#cfe2e8' },
  fine: { label: 'Fine lines', say: 'Light gray lines, and no margin', bg: '#ffffff', rule: '#dfe2e6', margin: 'transparent' },
};
const graph = (label, box) => ({ label, box, say: `Graph paper, ${label} boxes`, bg: '#ffffff', rule: '#c6dae6', heavy: '#8fb5cb', margin: 'transparent' });
export const GRAPH = { graph8: graph('⅛″', 1 / 8), graph4: graph('¼″', 1 / 4), graph2: graph('½″', 1 / 2), graph1: graph('1″', 1) };
export const SHEETS = { ...LINED, ...GRAPH };
export const kindOf = (k) => (GRAPH[k] ? 'graph' : LINED[k] ? k : '');

// A look tints them: ivory for Fine paper, dark for Night, black lines for the Drawing sheet.
const TINT = {
  paper: { notebook: { bg: '#fdfbf5', rule: '#ccd3df', margin: '#dc9d95' }, cue: { bg: '#fdfbf5', rule: '#d8d3c6', band: '#f5f1e7' }, fine: { bg: '#fdfbf5', rule: '#e2ddd0' }, graph: { bg: '#fdfbf5' } },
  sheet: { cue: { margin: '#1b1b1b', band: '#ffffff' }, fine: { rule: '#d3d6da' } },
  night: { notebook: { bg: '#1b1e23', rule: '#343a43', margin: '#6b4240' }, legal: { bg: '#24221a', rule: '#3f3d33', margin: '#775043' }, cue: { bg: '#1b1e23', rule: '#343a43', margin: '#4a5462', band: '#15171b' },
    eng: { bg: '#1a211b', rule: '#3a4d3b', margin: '#3a4d3b', small: '#263028' }, field: { bg: '#1b1e23', rule: '#343a43', margin: '#6b4240', small: '#2a2f36' }, fine: { bg: '#1b1e23', rule: '#30353c' }, graph: { bg: '#1b1e23', rule: '#30363e', heavy: '#4d5a66' } },
};
/** A paper's colors in a look. `age(hex, 'paper' | 'rule' | 'margin')`: the Worn notebook's, which ages them. */
export function colorsOf(k, look, age = (c) => c) {
  const p = { ...SHEETS[k], ...((TINT[look] || {})[kindOf(k)]) }, a = (c, w) => (c && c !== 'transparent' ? age(c, w) : c || '');
  return { bg: a(p.bg, 'paper'), rule: a(p.rule, 'rule'), margin: a(p.margin, 'margin'), small: a(p.small, 'rule'), band: a(p.band, 'paper'), heavy: a(p.heavy, 'margin') && age(p.heavy, 'rule') };
}

// ---------- an inch ----------

/** How many of the page's pixels make an inch here: known for an iPad and an iPhone; on a computer, what Windows says, or what you matched with a ruler. */
export function inch() {
  const set = ownInch();
  if (set) return set;
  const ua = navigator.userAgent, ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), short = Math.min(screen.width, screen.height);
  if (ipad) return short === 744 ? 163 : 132;                 // (the iPad mini's are smaller)
  if (/iPhone|iPod/.test(ua)) return devicePixelRatio >= 3 ? 153.33 : 163;
  return /Android/.test(ua) ? 160 : 96;
}
const ownInch = () => { try { const n = +localStorage.getItem('inch'); return n >= 60 && n <= 260 ? n : 0; } catch { return 0; } };
/** A box's side in the page's pixels, a whole number of the screen's, so every line is sharp. */
export const boxPx = (box, perInch = inch(), dpr = devicePixelRatio || 1) => Math.max(1, Math.round(box * perInch * dpr)) / dpr;

const ROOM = { compact: 1.15, normal: 1.4, roomy: 1.7 };      // how much of the letter's size a line takes, at least
/** How far apart the lines of writing are on graph paper: boxes, or a part of one, so what's written sits on the grid. In inches. */
export function graphLine(box, fs, spacing, perInch = inch()) {
  const need = (fs * (ROOM[spacing] || ROOM.compact)) / perInch;
  const steps = box === 1 / 8 ? [1 / 8] : [1 / 4, 1 / 2, 1].filter((x) => x <= box);      // a quarter inch goes into the ones from there up
  const all = new Set(); for (const s of steps) for (let n = 1; n <= 24; n++) { const v = s * n; if (v <= box ? Number.isInteger(box / v) : Number.isInteger(v / box)) all.add(v); }
  return [...all].sort((a, b) => a - b).find((v) => v >= need - 0.004) || box;
}

// ---------- the Meeting pad's left column: a few words beside each line ----------
// A text block keeps them as a list, one for each of its lines ('' for none): block.side.

const trim = (side) => { const s = [...side]; while (s.length && !s[s.length - 1]) s.pop(); return s.map((x) => x || ''); };
export const sideOf = (b) => (Array.isArray(b && b.side) ? b.side : []);
export function setSide(b, side) { const s = trim(side); if (s.length) b.side = s; else delete b.side; }
/** The text changed: each of them stays beside its line. */
export function follow(side, old, text) {
  if (!side || !side.some(Boolean) || old === text) return side || [];
  const A = old.split('\n'), B = text.split('\n'), m = Math.min(A.length, B.length);
  let pre = 0, suf = 0;
  while (pre < m && A[pre] === B[pre]) pre++;
  while (suf < m - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;
  const was = A.map((_, i) => side[i] || ''), mid = was.slice(pre, A.length - suf), n = B.length - pre - suf, now = new Array(n).fill('');
  // lines put together keep what each had, if they can; a line split in two: the first part keeps it
  mid.forEach((x, i) => { if (!x || !n) return; let k = Math.min(i, n - 1); if (now[k] && now[k] !== x) now[k] += ', ' + x; else now[k] = x; });
  return trim([...was.slice(0, pre), ...now, ...was.slice(A.length - suf)]);
}
/** Those of a part of the text, from s up to e: a line's goes with the part that has its start. */
export function cut(side, text, s, e = text.length) {
  if (s >= e && text) return [];
  const i = text.slice(0, s).split('\n').length - 1, out = text.slice(s, e).split('\n').map((_, k) => (side || [])[i + k] || '');
  if (s > text.lastIndexOf('\n', s - 1) + 1) out[0] = '';
  return trim(out);
}
/** Two texts put one after the other. */
export const join = (a, text, b) => (text ? trim([...text.split('\n').map((_, i) => (a || [])[i] || ''), ...(b || [])]) : b || []);

/** Where each line of a box starts, in pixels from its top (a long line takes more than one). */
let mirror;
export function lineTops(ta, lt) {
  const rows = ta.value.split('\n');
  if (rows.length === 1) return [0];
  if (!mirror) { mirror = document.createElement('div'); mirror.setAttribute('aria-hidden', 'true'); document.body.append(mirror); }
  const cs = getComputedStyle(ta);
  for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'paddingLeft', 'paddingRight', 'tabSize']) mirror.style[k] = cs[k];
  Object.assign(mirror.style, { position: 'absolute', left: '-9999px', top: '0', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', boxSizing: 'border-box', width: ta.clientWidth + 'px' });
  mirror.textContent = '';
  if (ta.rich) {                       // (bold is wider: as it's shown)
    const marks = []; let at = 0;
    for (const r of rows) { marks.push(at); at += r.length + 1; }
    const out = [], copy = document.createElement('div'); mirror.append(copy); ta.fillTo(copy, ta.value.length);
    const w = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT), box = copy.getBoundingClientRect(); let node = w.nextNode(), from = 0;
    for (const m of marks) {
      while (node && m > from + node.length) { from += node.length; node = w.nextNode(); }
      if (!node) { out.push((out.at(-1) ?? -lt) + lt); continue; }
      const r = document.createRange(), i = m - from; r.setStart(node, Math.min(i, node.length)); r.setEnd(node, Math.min(i + 1, node.length));
      let b = r.getClientRects(); b = b[b.length - 1];
      if (m === at - 1 && out.length) { out.push(out.at(-1) + lt); continue; }      // (an empty last line has nothing to measure)
      out.push(b ? Math.round((b.top + b.height / 2 - box.top - lt / 2) / lt) * lt : (out.at(-1) ?? -lt) + lt);
    }
    return out;
  }
  const f = document.createDocumentFragment(), ds = rows.map((r) => { const d = document.createElement('div'); d.textContent = r || '\u200b'; f.append(d); return d; });
  mirror.append(f);
  return ds.map((d) => Math.round(d.offsetTop / lt) * lt);
}

// ---------- the boxes, matched with a ruler ----------

/** A ruler on the screen, to hold a real one against. done(): what was picked is kept. */
export function rulerDialog(done) {
  const start = inch(), d = el(`<dialog class="dlg rl-dlg"><form method="dialog"><h2>Match a ruler</h2>
    <p class="dlg-hint">Hold a ruler or a scale against the screen. Move the slider until the marks line up, and the boxes are their real size on this device.</p>
    <div class="rl-box"><div class="rl-r" aria-hidden="true"></div></div>
    <input type="range" class="rl-s" min="60" max="220" step="0.5" aria-label="How long an inch is on this screen">
    <div class="dlg-buttons"><button type="button" class="rl-0">As it was made</button><button value="cancel">Cancel</button><button class="primary" value="ok">Done</button></div></form></dialog>`);
  const r = d.querySelector('.rl-r'), s = d.querySelector('.rl-s'); let own = true;
  const draw = () => {
    const px = +s.value, n = Math.max(1, Math.floor((Math.min(innerWidth - 60, 460)) / px)); let h = '';
    for (let i = 0; i <= n * 8; i++) h += `<i style="left:${((i * px) / 8).toFixed(2)}px;height:${i % 8 ? (i % 4 ? (i % 2 ? 9 : 14) : 20) : 30}px"></i>${i % 8 ? '' : `<b style="left:${((i * px) / 8).toFixed(2)}px">${i / 8}</b>`}`;
    r.style.width = n * px + 'px'; r.innerHTML = h;
  };
  s.value = start; document.body.append(d); draw();
  s.addEventListener('input', () => { own = true; draw(); });
  d.querySelector('.rl-0').addEventListener('click', () => { own = false; const was = localStorage.getItem('inch'); localStorage.removeItem('inch'); s.value = inch(); if (was) localStorage.setItem('inch', was); draw(); });
  d.addEventListener('close', () => { if (d.returnValue === 'ok') { try { if (own && +s.value !== start) localStorage.setItem('inch', s.value); else if (!own) localStorage.removeItem('inch'); } catch { /* not kept */ } done(); } d.remove(); });
  d.showModal();
  return d;
}

// ---------- in a saved web page or a PDF ----------

/** A note's paper as the CSS of the page it's saved in (graph paper in real inches, which print as they are). */
export function pageCSS(k, { fs = 18 } = {}) {
  const p = SHEETS[k], kind = kindOf(k);
  if (kind === 'graph') {
    const line = graphLine(p.box, fs, 'compact', 96), g = (n, c, w) => `linear-gradient(90deg,${c} ${w},transparent 0) 0 0/${n}in ${n}in,linear-gradient(${c} ${w},transparent 0) 0 0/${n}in ${n}in`;
    return `html{background:${p.box < 0.5 ? g(1, p.heavy, '1px') + ',' : ''}${g(p.box, p.rule, '1px')},${p.bg};-webkit-print-color-adjust:exact;print-color-adjust:exact}body{background:none;padding:.5in .5in .75in calc(.5in + 4px);font-size:${fs}px;line-height:${line}in}h1{line-height:.5in;margin:0;font-size:26px}.d{margin:0 0 .5in;line-height:.25in}.t{margin:0}`;
  }
  const m = { legal: `linear-gradient(90deg,transparent 36px,${p.margin} 36px 37px,transparent 37px 40px,${p.margin} 40px 41px,transparent 41px)`, cue: `linear-gradient(90deg,${p.band} 132px,${p.margin} 132px 133px,transparent 133px)` }[kind]
    || (p.margin === 'transparent' ? 'none' : `linear-gradient(90deg,transparent 36px,${p.margin} 36px 37.5px,transparent 37.5px)`);
  return `@media screen{body{min-height:100vh;box-sizing:border-box;margin-top:0;margin-bottom:0${kind === 'cue' ? `;box-shadow:-760px 0 ${p.band}` : ''}}}html{background:${p.bg}}body{background:${m === 'none' ? p.bg : `${m},${p.bg}`}${kind === 'cue' ? ';padding-left:148px' : p.margin === 'transparent' ? ';padding-left:28px' : ''}}${kind === 'cue' ? '.cl{display:grid;grid-template-columns:118px 1fr;column-gap:24px;margin-left:-142px}.cl i{font-style:normal;font-size:.82em;opacity:.8;overflow-wrap:anywhere}' : ''}`;
}
