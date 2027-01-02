// How the app looks: five clean looks (Office, Jobsite, Fine paper, Night, Drawing sheet), and the two notebooks it had
// before (Worn, Classic). What's particular to a look is in css/looks.css. css/app.css is written for the cream notebook:
// its colors are turned into the look's own here, in place, so that every screen follows, and one added later does too.
import { el, esc } from './ui.js';

export const LOOKS = {
  office: { label: 'Office', say: 'Light and plain, with one blue. Like Outlook and Planner.', pro: true },
  site:   { label: 'Jobsite', say: 'A dark side, the numbers across the top of a project, and tighter rows.', pro: true },
  paper:  { label: 'Fine paper', say: 'Ivory paper, book type and no boxes. Still a notebook.', pro: true },
  night:  { label: 'Night', say: 'Dark, with one amber. Easy on the eyes.', pro: true, dark: true },
  sheet:  { label: 'Drawing sheet', say: 'Square corners, black lines, numbered sections and a title block.', pro: true },
  aged:    { label: 'Worn notebook', say: 'The leather and old paper from before.' },
  classic: { label: 'Classic notebook', say: 'The cloth cover and cream paper.' },
};
export const START = 'office';
const root = document.documentElement;
let now = '';
export const look = () => LOOKS[now] && now || START;
export const isPro = () => !!LOOKS[look()].pro;
export const isDark = () => !!LOOKS[look()].dark;

// ---------- colors ----------

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** [red, green, blue (0–255)] as how light (0–1), how strong, and which color (degrees): OKLCH. */
export function toLCH([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, Z = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, Z), (Math.atan2(Z, A) * 180 / Math.PI + 360) % 360];
}
export function fromLCH([L, C, H]) {
  const of = (c) => {
    const a = c * Math.cos(H * Math.PI / 180), b = c * Math.sin(H * Math.PI / 180), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  };
  let c = C, out = of(c);
  while (c > 0.002 && out.some((v) => v < -0.001 || v > 1.001)) { c *= 0.92; out = of(c); }      // (a screen can't show it that strong)
  return out.map((v) => Math.round(clamp(gam(clamp(v))) * 255));
}
const hexOf = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The look's own: read from css/looks.css. */
function own() {
  const cs = getComputedStyle(root), c = (v) => { const h = cs.getPropertyValue(v).trim(); return /^#[0-9a-f]{6}$/i.test(h) ? toLCH(rgbOf(h)) : null; };
  return { dark: isDark(), acc: c('--k-acc') || [0.5, 0.15, 260], gray: c('--k-mut') || [0.5, 0.01, 260], card: c('--k-card') || [1, 0, 0], ink: rgbOf(cs.getPropertyValue('--k-ink').trim() || '#1f2328') };
}
const blue = (h, c) => h > 248 && h < 276 && c > 0.1;      // the notebook's own accent is a blue: the look's comes in its place

/** One color, as the look has it. role: 'bg' (behind), 'fg' (words, icons), 'ln' (a line around), 'sh' (a shadow under). */
function turn([r, g, b, a], role, T) {
  let [L, C, H] = toLCH([r, g, b]);
  const warm = C < 0.085 && C > 0.004 && H > 45 && H < 125, acc = blue(H, C);
  if (role === 'bg' && a === 1 && L > 0.84 && C > 0.014 && H > 240 && H < 285) { C = Math.min(C, T.acc[1]); H = T.acc[2]; }      // (a light blue, behind the accent's words)
  const plain = C < 0.03 || (warm && (role !== 'bg' || (L > 0.8 ? H > 76 && C < 0.046 : C < 0.06)));      // (the cream of the paper; not the amber of a warning)
  const gray = (l, k = 1) => [l, Math.min(0.014, T.gray[1]) * k, T.gray[2]];
  if (role === 'sh') return [0, 0, 0, a];
  if (role === 'fg' && acc && L < 0.34) return [...T.ink, a];        // the notebook's navy ink
  if (!T.dark) {
    if (acc) return [...fromLCH([L, Math.min(C, T.acc[1] * 1.1), T.acc[2]]), a];
    if (role === 'bg' && a < 1 && warm) return [...fromLCH(gray(L)), a];
    if (!plain) return [r, g, b, a];
    if (role === 'bg' && L > 0.82) return L > 0.962 ? [...fromLCH(T.card), a] : [...fromLCH(gray(L, 0.6)), a];
    return warm ? [...fromLCH(gray(Math.min(L, role === 'fg' ? 0.5 : L))), a] : [r, g, b, a];
  }
  if (role === 'bg') {
    if (a < 1) {
      if (L > 0.8 && plain) return [255, 255, 255, a * 0.07];
      if (L < 0.5 && plain) return a >= 0.3 ? [0, 0, 0, a] : [255, 255, 255, a * 0.95];
      return [...fromLCH(acc ? [0.8, T.acc[1], T.acc[2]] : [0.72, C, H]), a * 1.2];
    }
    if (L > 0.8) return C > 0.12 ? [r, g, b, a] : [...fromLCH(plain && !(H === T.acc[2] && C > 0.014) ? gray(0.262 + (1 - L) * 0.62) : [0.335, Math.min(0.065, C * 1.2 + 0.02), H]), a];
    if (plain && L < 0.4) return [...fromLCH(gray(0.36)), a];
    return acc ? [...fromLCH(T.acc), a] : [r, g, b, a];
  }
  if (role === 'fg') {
    if (L > 0.74) return [r, g, b, a];
    if (acc) return [...fromLCH(T.acc), a];
    return [...fromLCH(plain ? gray(0.985 - L * 0.5) : [0.79, Math.min(C, 0.13), H]), a];
  }
  if (a < 1) return [255, 255, 255, clamp(a * (L < 0.6 ? 1 : 0.25), 0.05, 0.45)];        // a line
  return acc ? [...fromLCH(T.acc), a] : plain ? [...fromLCH(gray(L > 0.6 ? 0.37 : 0.56)), a] : [...fromLCH([L > 0.75 ? 0.45 : 0.68, Math.min(C, 0.12), H]), a];
}
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^()]*\)/gi;
function read(t) {
  if (t[0] !== '#') { const n = t.match(/[\d.]+%?/g).map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : +x)); return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; }
  const h = t.length < 6 ? [...t.slice(1)].map((x) => x + x).join('') : t.slice(1);
  return [0, 2, 4, 6].map((i) => (i < 6 ? parseInt(h.slice(i, i + 2), 16) : h.length > 6 ? parseInt(h.slice(6), 16) / 255 : 1));
}
const write = ([r, g, b, a]) => (a >= 1 ? hexOf([r, g, b].map(Math.round)) : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+a.toFixed(3)})`);
const layers = (v) => v.split(/,(?![^()]*\))/);
const roleOf = (p) => (/^(color|fill|stroke|caret-color|-webkit-text-fill-color|text-decoration-color)$/.test(p) ? 'fg' : /^background/.test(p) ? 'bg' : p.startsWith('--') ? (/ink|soft|text/.test(p) ? 'fg' : /rule|line/.test(p) ? 'ln' : 'bg') : /border|outline|column-rule/.test(p) ? 'ln' : /shadow/.test(p) ? 'sh' : '');
/** What a property says, with its colors turned. */
export function turned(prop, value, T) {
  const role = roleOf(prop), all = (v, r) => v.replace(COLOR, (t) => write(turn(read(t), r, T)));
  if (!role || /url\(/.test(value)) return value;
  if (role !== 'sh') return all(value, role);
  // a ring around it is a line; the rest is a shadow
  return layers(value).map((l) => all(l, /inset/.test(l) || /(^|\s)0(px)? 0(px)? 0(px)? -?[\d.]+px/.test(l.replace(COLOR, '').trim() + ' ') ? 'ln' : 'sh')).join(',');
}
const SIDES = { 'border-top-color': 'border-top', 'border-right-color': 'border-right', 'border-bottom-color': 'border-bottom', 'border-left-color': 'border-left', 'background-color': 'background', 'background-image': 'background', 'outline-color': 'outline' };
const was = [];          // [rule's style, property, as written, its weight]
/** Every color in css/app.css, turned into the look's (none: as it's written). */
function paint(pro) {
  for (const [st, p, v, w] of was.splice(0).reverse()) st.setProperty(p, v, w);
  const sheet = pro && [...document.styleSheets].find((s) => /css\/app\.css/.test(s.href || ''));
  if (!sheet) return;
  const T = own();
  const go = (rules) => {
    for (const r of rules) {
      if (r.cssRules && r.cssRules.length) go(r.cssRules);
      if (!r.style || !r.selectorText || /\.aged\b|:root/.test(r.selectorText)) continue;
      const st = r.style, seen = new Set(), put = (p, v) => { const t = turned(p, v, T); if (t !== v) { was.push([st, p, v, st.getPropertyPriority(p)]); st.setProperty(p, t, st.getPropertyPriority(p)); } };
      const names = Array.from({ length: st.length }, (_, i) => st[i]);
      for (const p of names) {
        if (!roleOf(p)) continue;
        const v = st.getPropertyValue(p), all = SIDES[p];
        if (v) put(p, v);
        else for (const q of all ? [all, 'border'] : []) { const s = !seen.has(q) && st.getPropertyValue(q); seen.add(q); if (s) { put(q, s); break; } }      // (written short, with a var() in it)
      }
      // a round button has the look's corners (a small label stays round)
      if (/^99+px$/.test(st.getPropertyValue('border-top-left-radius'))) {
        const btn = parseFloat(st.getPropertyValue('padding-top')) >= 5 || st.getPropertyValue('min-height');
        if (btn || now === 'sheet') { was.push([st, 'border-radius', st.getPropertyValue('border-radius'), '']); st.setProperty('border-radius', btn ? 'var(--k-r)' : '2px'); }
      }
      // white words on the accent: the look says what's read on it
      if (/var\(--accent\)/.test(st.getPropertyValue('background') + st.getPropertyValue('background-color')) && /^(#fff(fff)?|rgb\(255, 255, 255\)|white)$/i.test(st.getPropertyValue('color'))) { was.push([st, 'color', st.getPropertyValue('color'), '']); st.setProperty('color', 'var(--accent-ink)'); }
    }
  };
  go(sheet.cssRules);
}

/** A color someone picked (ink, a word's), as it can be read on the look's paper. */
export function readable(hex) {
  if (!isDark() || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [L, C, H] = toLCH(rgbOf(hex));
  return L > 0.72 ? hex : hexOf(fromLCH([C < 0.03 ? 0.9 : 0.79, Math.min(C, 0.13), H]));
}

// What a note is written with and on, when nothing was picked for it (Style): the look's own font, ink and paper.
const SHEETS = { office: ['#ffffff', '#dbe3ee', '#ecbdb8'], site: ['#ffffff', '#dde3ea', '#efbfa6'], paper: ['#fbfaf6', '#dfe3ea', '#dc9d95'], night: ['#1e2126', '#33383f', '#74504b'], sheet: ['#ffffff', '#d5dbe2', '#9db7d6'] };
const INK = { office: '#1f2328', site: '#17202b', paper: '#24231f', night: '#e9ebee', sheet: '#1b1b1b' };
export const OWN_FONT = 'var(--k-nf, var(--k-sans))';
export const ownInk = () => INK[look()];
/** A paper, as the look has it: { bg, rule, margin }. own: none was picked. */
export function paperFor(pp, own) {
  if (own) { const [bg, rule, margin] = SHEETS[look()]; return { bg, rule, margin }; }
  if (!isDark()) return pp;
  const at = (hex, l, c) => { const [, C, H] = toLCH(rgbOf(hex)); return hexOf(fromLCH([l, Math.min(C, c), H])); };
  return { bg: at(pp.bg, 0.262, 0.03), rule: at(pp.rule, 0.37, 0.05), margin: at(pp.margin, 0.5, 0.06) };
}

/** Put a look on. */
export function wear(id) {
  now = LOOKS[id] ? id : START;
  const L = LOOKS[now];
  root.dataset.look = now;
  root.classList.toggle('pro', !!L.pro);
  root.classList.toggle('dark', !!L.dark);
  root.classList.toggle('aged', now === 'aged');
  paint(!!L.pro);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = L.pro ? getComputedStyle(root).getPropertyValue('--k-tb').trim() || '#ffffff' : '#1a237e';
}

// ---------- choosing one ----------

const mini = (id) => `<span class="lk-mini" data-look="${id}" aria-hidden="true"><i class="lk-side"><b></b><u></u><u></u><u></u></i><i class="lk-page"><b></b><s></s><s></s><em></em></i></span>`;
/** All of them to pick from: a tap puts it on right away. pick(id). */
export function lookDialog(pick) {
  const d = el(`<dialog class="dlg lk-dlg"><form method="dialog"><h2>How Notesmith looks</h2><div class="lk-all" role="group" aria-label="Looks">${Object.entries(LOOKS).map(([id, L]) =>
    `<button type="button" class="lk-b" data-look-pick="${id}" aria-pressed="${id === look()}">${mini(id)}<span class="lk-t"><b>${esc(L.label)}</b><small>${esc(L.say)}</small></span></button>`).join('')}</div>
    <p class="dlg-hint">It’s for this device: each of yours can have its own. Your notes, and the minutes you send out, don’t change.</p><div class="dlg-buttons"><button class="primary" value="ok">Done</button></div></form></dialog>`);
  document.body.append(d);
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[data-look-pick]');
    if (!b) { if (e.target === d) d.close(); return; }
    pick(b.dataset.lookPick);
    for (const x of d.querySelectorAll('[data-look-pick]')) x.setAttribute('aria-pressed', String(x === b));
  });
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}
