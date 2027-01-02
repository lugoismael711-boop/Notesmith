// The daily journal and pages: written as lines (bullets that can be indented), in Markdown, like Logseq.
// A line starting TODO (or [ ]) is a task, with a box to tick; DONE (or [x]) is a finished one. Today's page
// also lists the tasks still open on earlier days. Notesmith opens on today's page on a computer.
//
// A day is a note: { type: 'journal', day: 'YYYY-MM-DD', items: [{ id, text, indent }] }.
// A page is a note: { type: 'page', title, items }, made by [[Its title]] or #its-title.
// Markdown on a line: # heading, **bold**, *italic*, <u>underlined</u>, ~~struck~~, ==highlight==, `code`, [text](link),
// web addresses, [[Page]] (a link to that page), #tag (a page too), ((line id)) (a line shown where it's
// referred to), [name](file:///C:/…) (a file or folder on the computer), [name](sound:id) (a recording, kept
// with the photos and files), > quote, --- a rule, [[2027-01-05]] (that day), name:: value (a fact: js/facts.js; alias:: a page's other names).

import { esc } from './ui.js';
import { clipLines, OWN } from './rich.js';
import { toMarkdown } from './format.js';
import { decisionOf } from './decide.js';
import { delayOf, daysText } from './delay.js';

export const isJournal = (n) => !!n && n.type === 'journal';
export const isPage = (n) => !!n && n.type === 'page';
/** Written as lines: a day, or a page. */
export const isOutline = (n) => isJournal(n) || isPage(n);
const pad2 = (v) => String(v).padStart(2, '0');
/** A day as 'YYYY-MM-DD' (local time). */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const dayDate = (day) => new Date(day + 'T12:00:00');
export const addDays = (day, k) => { const d = dayDate(day); d.setDate(d.getDate() + k); return dayKey(d); };
/** Wednesday, December 9, 2026 */
export const dayLabel = (day) => dayDate(day).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const dayShort = (day) => dayDate(day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
/** A link to a day: [[2027-01-05]]. */
export const isDayName = (t) => /^\s*\d{4}-\d{2}-\d{2}\s*$/.test(t) && !Number.isNaN(+dayDate(t.trim()));
export const dayWords = (day) => dayDate(day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(day.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) });
const uid = () => 'j' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const newItem = (text = '', indent = 0) => ({ id: uid(), text, indent });

/** The lines of a day (made tidy). */
export function itemsOf(n) {
  if (!Array.isArray(n.items) || !n.items.length) n.items = [newItem()];
  for (const it of n.items) { if (!it.id) it.id = uid(); it.text = String(it.text || ''); it.indent = Math.max(0, Math.min(8, it.indent | 0)); }
  return n.items;
}

// ---------- tasks ----------

const MARK = /^(TODO|DOING|NOW|LATER|DONE|CANCELED|CANCELLED|\[ \]|\[x\]|\[X\])\s+/;
/** Is a line a task: null, or { done, mark, rest }. */
export function taskOf(text) {
  const m = MARK.exec(text);
  if (!m) return null;
  const mark = m[1];
  return { done: /^(DONE|CANCELED|CANCELLED|\[x\])$/i.test(mark), canceled: /^CANCEL/.test(mark), mark, rest: text.slice(m[0].length) };
}
/** Tick or untick a task (TODO ⇄ DONE, [ ] ⇄ [x]). */
export function toggleTask(text) {
  const t = taskOf(text);
  if (!t) return 'DONE ' + text;
  if (t.mark.startsWith('[')) return (t.done ? '[ ] ' : '[x] ') + t.rest;
  return (t.done ? 'TODO ' : 'DONE ') + t.rest;
}
/** Ctrl+Enter: a line → a task → done → a line again. */
export function cycleTask(text) {
  const t = taskOf(text);
  if (!t) return 'TODO ' + text;
  if (!t.done) return (t.mark.startsWith('[') ? '[x] ' : 'DONE ') + t.rest;
  return t.rest;
}

// ---------- Markdown ----------

const URL_RE = /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g;
export const REF_RE = /\(\(([A-Za-z0-9_-]{4,40})\)\)/g;

// ---------- files and folders on the computer ----------

/** C:\Jobs\RFI 104.pdf → file:///C:/Jobs/RFI%20104.pdf (\\server\share → file://server/share). A folder ends in /. */
export function fileURLOf(p, dir = false) {
  let s = String(p).replace(/\\/g, '/');
  if (dir && !s.endsWith('/')) s += '/';
  const unc = s.startsWith('//'), abs = !unc && s.startsWith('/');
  const enc = s.split('/').map((x, i) => (i === 0 && /^[A-Za-z]:$/.test(x) ? x : encodeURIComponent(x))).join('/');
  return unc ? 'file:' + enc : abs ? 'file://' + enc : 'file:///' + enc;
}
/** file:///C:/Jobs/RFI%20104.pdf → C:\Jobs\RFI 104.pdf */
export function pathOfFileURL(u) {
  let s = String(u).replace(/^file:/i, ''), win = false;
  if (/^\/\/\/[A-Za-z]:/.test(s)) { s = s.slice(3); win = true; }
  else if (s.startsWith('///')) s = s.slice(2);
  else if (s.startsWith('//')) win = true;          // \\server\share
  s = s.split('/').map((x) => { try { return decodeURIComponent(x); } catch { return x; } }).join('/');
  if (s.length > 1 && s.endsWith('/') && !/^[A-Za-z]:\/$/.test(s)) s = s.slice(0, -1);
  return win ? s.replace(/\//g, '\\') : s;
}
export const baseName = (p) => String(p).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(p);
function fileIcon(u) {
  if (/\/$/.test(u)) return '📁';
  const x = (/\.([a-z0-9]+)$/i.exec(u) || [])[1];
  if (!x) return '📁';
  const e = x.toLowerCase();
  return e === 'pdf' ? '📕' : /^(xlsx?|xlsm|csv)$/.test(e) ? '📊' : /^(docx?|rtf|txt)$/.test(e) ? '📄' : /^(pptx?)$/.test(e) ? '📙'
    : /^(dwg|dxf|rvt|ifc)$/.test(e) ? '📐' : /^(png|jpe?g|gif|heic|webp|tiff?)$/.test(e) ? '🖼' : /^(msg|eml)$/.test(e) ? '✉' : '📎';
}
/** A Windows path pasted (Explorer's Copy as path puts it in quotes): the path, or null. */
export function pastedPath(t) {
  const m = /^\s*"?((?:[A-Za-z]:\\|\\\\[^\\\s])[^"\n\r]*?)"?\s*$/.exec(t);
  return m ? m[1] : null;
}
/** A Markdown link to a file or folder. */
export const fileLink = (path, dir = false) => `[${baseName(path).replace(/[[\]]/g, '')}](${fileURLOf(path, dir)})`;

// ---------- block references ----------
// ((id)) shows the line with that id. Notesmith tells this module how to find one.
let findLine = () => null;
export function setLineFinder(fn) { findLine = fn; }
const plainLinks = (html) => html.replace(/<a\b/g, '<span').replace(/<\/a>/g, '</span>');


// ---------- recordings ----------
// [Recording 10:22 AM · 2:13](sound:id): plays on its line. Notesmith tells this module how to find the sound.
const SOUND_RE = /\[([^\]]*)\]\(sound:([\w-]+)\)/g;
let findSound = async () => null;
export function setSoundFinder(fn) { findSound = fn; }
export const soundLink = (id, name) => `[${String(name).replace(/[[\]\n]/g, ' ').trim() || 'Recording'}](sound:${id})`;
/** The recordings a day or page has. */
/** The recordings on a line: [{ id, name }], and the line without them. */
export const soundsIn = (text) => [...String(text || '').matchAll(SOUND_RE)].map((m) => ({ id: m[2], name: m[1] }));
export const noSounds = (text) => noPhotos(String(text || '').replace(SOUND_RE, ' ')).replace(/ {2,}/g, ' ');
/** A recording with no words of its own (the name it's filed by isn't any): its line isn't one to write on. What's written by it goes under it. */
export const soundOnly = (text) => soundsIn(text).length > 0 && !noSounds(text).replace(/#?\[\[[^\]]*\]\]/g, '').trim();

// ---------- photos ----------
// [Boiler room, north wall](photo:id/133/202701021042/first): a photo or sketch under its line. 133: how wide it is for its height (in
// hundredths, so its place is kept until it's here), when it was taken, and the picture as it was before it was drawn on.
const PHOTO_RE = /\s*\[([^\]]*)\]\(photo:([\w-]+)(?:\/(\d*))?(?:\/(\d*))?(?:\/([\w-]*))?\)/g;
/** { id, desc, ratio, at ('202701021042'), orig } as it's written on a line. */
export const photoLink = (p) => `[${String(p.desc || '').replace(/[[\]\n]/g, ' ').replace(/ {2,}/g, ' ').trim()}](photo:${[p.id, Math.round((p.ratio || 1.33) * 100), p.at || '', p.orig || ''].join('/').replace(/\/+$/, '')})`;
/** The photos on a line, and the line without them. */
export const photosIn = (text) => (String(text || '').includes('](photo:') ? [...text.matchAll(PHOTO_RE)].map((m) => ({ id: m[2], desc: m[1], ratio: (+m[3] || 133) / 100, at: m[4] || '', orig: m[5] || '' })) : []);
export function noPhotos(text) {
  const s = String(text || '');
  if (!s.includes('](photo:')) return s;
  const t = taskOf(s);
  return t ? `${t.mark} ${t.rest.replace(PHOTO_RE, '')}` : s.replace(PHOTO_RE, '').trimStart();
}
/** A line with these photos on it: after its words, before the project's name at its end. */
export function withPhotos(text, list) {
  if (!list.length) return text;
  const at = text.search(/(?:\s*\[\[[^\]]+\]\])+\s*$/), g = list.map(photoLink).join(' '), a = at < 0 ? text : text.slice(0, at);
  return (a && !/\s$/.test(a) ? a + ' ' : a) + g + (at < 0 ? '' : ' ' + text.slice(at).trim());
}
/** The photos of a day or page, in order: [{ …, item }]. */
export const photosOn = (n) => (isOutline(n) ? itemsOf(n).flatMap((it) => photosIn(it.text).map((p) => ({ ...p, item: it.id }))) : []);
const clockOf = (at) => { const d = new Date(+at.slice(0, 4), +at.slice(4, 6) - 1, +at.slice(6, 8), +at.slice(8, 10) || 0, +at.slice(10, 12) || 0); return isNaN(d) ? null : d; };
/** When it was taken: the time; with the day, if it isn't the day it's on (`day`: 2027-01-02). */
export function photoTime(at, day = '') {
  const d = /^\d{12}$/.test(at) ? clockOf(at) : null;
  return d ? (day && at.slice(0, 8) === day.replace(/-/g, '') ? '' : d.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }) + ', ') + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
}
let findPhoto = async () => null, onDay = '';
/** How a photo's small picture is found: id → its address, or null (js/app.js). */
export function setPhotoFinder(fn) { findPhoto = fn; }
const photosHTML = (list) => `<span class="jn-photos">${list.map((p) => `<span class="jn-photo" role="button" tabindex="0" data-photo="${esc(p.id)}" aria-label="${esc(p.desc || 'Photo')}" style="--r:${p.ratio}"><span class="jn-pic"><img alt="" draggable="false"></span>${p.desc || p.at ? `<span class="jn-pcap">${esc(p.desc)}${p.desc && photoTime(p.at, onDay) ? ' · ' : ''}${esc(photoTime(p.at, onDay))}</span>` : ''}</span>`).join('')}</span>`;
function showPhotos(el) {
  for (const x of el.querySelectorAll('.jn-photo')) { const img = x.querySelector('img'); if (!img.src) loadPhoto(x.dataset.photo, x, img); }
}
function loadPhoto(id, x, img) { findPhoto(id).catch(() => null).then((url) => { x.classList.toggle('none', !url); if (url) img.src = url; }); }
/** Which names are projects: a link to one opens the project's page (js/project.js). */
let isProject = () => false;
export function setProjectTest(fn) { isProject = fn; }
export const soundsOf = (n) => (isOutline(n) ? (n.items || []).flatMap((it) => [...String(it.text || '').matchAll(SOUND_RE)].map((m) => m[2])) : []);
export const soundName = (text, id) => { for (const m of text.matchAll(SOUND_RE)) if (m[2] === id) return m[1]; return ''; };
/** A line with a recording called something else, or (name null) without it. */
export const renameSound = (text, id, name) => { const t = text.replace(SOUND_RE, (all, _, x) => (x !== id ? all : name === null ? '' : soundLink(id, name))); return name === null ? t.trim() : t; };
let underSound = () => null, whenWritten = () => null;
/** What goes under a recording's player (js/said.js), and when a line was written while one was made: { rec, sec }, or null. */
export function setSaid(box, when) { underSound = box; whenWritten = when; }
const players = new Map();          // id → its player: the same one when the page is drawn again, so it goes on playing
function showSounds(li) {
  for (const s of li.querySelectorAll('.jn-sound')) {
    const id = s.dataset.sound;
    let p = players.get(id);
    if (!p) {
      p = document.createElement('audio');
      p.controls = true; p.preload = 'metadata'; p.setAttribute('playsinline', '');
      players.set(id, p);
    }
    p.setAttribute('aria-label', s.textContent.trim());
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'jn-smore'; b.textContent = '⋯'; b.setAttribute('aria-label', 'Rename, save or delete this recording');
    s.append(b, p);
    const u = underSound(id);
    if (u) s.append(u);
    if (!p.src) loadSound(id, p);
  }
}
function loadSound(id, p) {
  const say = (t) => { const s = p.closest('.jn-sound'), n = s && s.querySelector('.jn-snone'); if (n) n.remove(); p.hidden = !!t; if (t && s) s.append(Object.assign(document.createElement('span'), { className: 'jn-snone', textContent: t })); };
  findSound(id).catch(() => null).then((url) => { if (url) { p.src = url; say(''); } else say('It isn’t on this device yet: it comes when it has synced.'); });
}

/** One line of Markdown as HTML: everything escaped first, so nothing in it can run. */
export function mdInline(text, depth = 0) {
  const keep = [];
  const stash = (html) => `\u0000${keep.push(html) - 1}\u0000`;
  let s = String(text);
  s = s.replace(/`([^`]+)`/g, (_, c) => stash(`<code>${esc(c)}</code>`));
  s = s.replace(REF_RE, (_, id) => {
    const t = depth < 3 ? findLine(id) : null;
    if (t == null) return stash(`<span class="jn-bref jn-missing" title="A line that isn’t here (deleted, or not synced yet)">((${esc(id)}))</span>`);
    const tk = taskOf(t);
    return stash(`<span class="jn-bref" data-ref="${esc(id)}" role="link" tabindex="0" title="Go to this line">${plainLinks(mdInline(tk ? tk.rest : t, depth + 1))}</span>`);
  });
  s = s.replace(PHOTO_RE, (_, t) => stash(` <span class="jn-pword">📷 ${esc(t || 'Photo')}</span>`));
  s = s.replace(SOUND_RE, (_, t, id) => stash(`<span class="jn-sound" data-sound="${esc(id)}"><span class="jn-sname">🎙 ${esc(t || 'Recording')}</span></span>`));
  s = s.replace(/\[([^\]]+)\]\(<?([^)\s>]+)>?\)/g, (_, t, u) => stash(/^file:/i.test(u)
    ? `<a href="#" class="jn-file" data-path="${esc(pathOfFileURL(u))}" title="${esc(pathOfFileURL(u))}"><span class="jn-fi" aria-hidden="true">${fileIcon(u)}</span>${esc(t)}</a>`
    : safeURL(u) ? `<a href="${esc(u)}" class="jn-link" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t)));
  s = s.replace(/\[\[([^\]]+)\]\]/g, (_, t) => stash(isDayName(t) ? `<a href="#" class="jn-page jn-dayl" data-page="${esc(t.trim())}">${esc(dayWords(t.trim()))}</a>` : `<a href="#" class="jn-page${isProject(t.trim()) ? ' jn-proj' : ''}" data-page="${esc(t.trim())}">${esc(t.trim())}</a>`));
  s = s.replace(URL_RE, (u) => stash(`<a href="${esc(u)}" class="jn-link" target="_blank" rel="noopener">${esc(u)}</a>`));
  s = s.replace(/(^|\s)#\[\[([^\]]+)\]\]/g, (_, a, t) => a + stash(`<a href="#" class="jn-tag" data-tag="${esc(t)}">#${esc(t)}</a>`));
  s = s.replace(/(^|\s)#([\p{L}\p{N}_\-/]+)/gu, (_, a, t) => a + stash(`<a href="#" class="jn-tag" data-tag="${esc(t)}">#${esc(t)}</a>`));
  s = esc(s);
  s = s.replace(/\*\*(?=\S)(.+?)\*\*/g, '<b>$1</b>').replace(/__(?=\S)(.+?)__/g, '<b>$1</b>');
  s = s.replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\*)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_(?=\S)([^_]+?)_(?!\w)/g, '$1<i>$2</i>');
  s = s.replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/gi, '<u>$1</u>');
  s = s.replace(/~~(?=\S)(.+?)~~/g, '<s>$1</s>').replace(/==(?=\S)(.+?)==/g, '<mark>$1</mark>');
  s = s.replace(/\n/g, '<br>');
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}
/**
 * Word's keys on a line of Markdown: put a mark round what's selected (or the word the cursor is in), or take it off.
 * With nothing there, a pair of marks to write between; at the end of them, on past them.
 */
const MARKS = { b: [['**', '**'], ['__', '__']], i: [['*', '*'], ['_', '_']], u: [['<u>', '</u>']], s: [['~~', '~~']], h: [['==', '==']] };
export function markLine(ta, what) {
  const v = ta.value, isW = (c) => !!c && /[\p{L}\p{N}'’]/u.test(c);
  let s = ta.selectionStart, e = ta.selectionEnd;
  const put = (nv, a, b) => { if (nv !== v) { ta.value = nv; } ta.setSelectionRange(a, b); if (nv !== v) ta.dispatchEvent(new Event('input', { bubbles: true })); };
  const none = s === e;
  if (none && isW(v[s - 1]) && isW(v[s])) { while (isW(v[s - 1])) s--; while (isW(v[e])) e++; }
  while (s < e && /\s/.test(v[s])) s++;
  while (e > s && /\s/.test(v[e - 1])) e--;
  // * is italic, ** bold: of a row of them round it, an odd one is italic
  const stars = (i, d) => { let k = 0; while (v[d < 0 ? i - 1 - k : i + k] === '*') k++; return k; };
  const has = (o, c) => v.slice(Math.max(0, s - o.length), s) === o && v.startsWith(c, e) && (o === '*' ? stars(s, -1) % 2 === 1 && stars(e, 1) % 2 === 1 : o === '**' ? stars(s, -1) >= 2 && stars(e, 1) >= 2 : true);
  for (const [o, c] of MARKS[what]) {
    if (has(o, c)) return put(v.slice(0, s - o.length) + v.slice(s, e) + v.slice(e + c.length), s - o.length, e - o.length);
    const t = v.slice(s, e);
    if (t.length > o.length + c.length && t.startsWith(o) && t.endsWith(c) && !(o === '*' && t.startsWith('**') && !t.startsWith('***'))) return put(v.slice(0, s) + t.slice(o.length, -c.length) + v.slice(e), s, e - o.length - c.length);
    if (s === e && v.startsWith(c, s) && v.lastIndexOf(o, s - 1) >= 0 && v.slice(0, s).split(o).length % 2 === 0) return put(v, s + c.length, s + c.length);
  }
  const near = v[s - 1] === '*' || v[e] === '*', [o, c] = MARKS[what][near && MARKS[what][1] ? 1 : 0];
  put(v.slice(0, s) + o + v.slice(s, e) + c + v.slice(e), s + o.length, e + o.length);
}
const safeURL = (u) => /^(https?:|mailto:|file:)/i.test(u);
// Where a line went (js/app.js): id → '→ OAC #15', when it was sent to a meeting.
let sentTo = () => '';
export function setSent(fn) { sentTo = fn; }
/** A whole line: a heading, a quote, a rule, or text (a task's mark is shown as its box, not here). */
export function mdLine(text) {
  const ph = photosIn(text), l = mdWords(ph.length ? noPhotos(text) : text);
  return ph.length ? { cls: l.cls, html: l.html + photosHTML(ph) } : l;
}
function mdWords(text) {
  const t = taskOf(text), body = t ? t.rest : text;
  if (/^\s*(---+|\*\*\*+)\s*$/.test(body)) return { cls: 'jn-hr', html: '<hr>' };
  const h = /^(#{1,3})\s+(.*)$/s.exec(body);
  if (h) return { cls: 'jn-h' + h[1].length, html: mdInline(h[2]) };
  const q = /^>\s?(.*)$/s.exec(body);
  if (q) return { cls: 'jn-quote', html: mdInline(q[1]) };
  const d = decisionOf(body);
  if (d) return { cls: 'jn-dec', html: `<b class="jn-decb" title="Who approved it, and when">Decision</b> ${mdInline(d.text)}${d.who || d.on ? ` <span class="jn-decby">${esc([d.who, d.on && shortDay(d.on)].filter(Boolean).join(' · '))}</span>` : ''}${mdInline(d.tags)}` };
  const y = delayOf(body);
  if (y) return { cls: 'jn-dec', html: `<b class="jn-decb jn-delb" title="The cause, and the days lost">Delay</b> ${mdInline(y.text)}${y.cause || y.days !== null || y.on ? ` <span class="jn-decby">${esc([y.cause, y.days !== null && daysText(y.days), y.on && shortDay(y.on)].filter(Boolean).join(' · '))}</span>` : ''}${mdInline(y.tags)}` };
  const p = PROP_RE.exec(body);
  if (p) return { cls: 'jn-prop', html: `<b>${esc(/^alias$/i.test(p[1]) ? 'Also called' : p[1])}</b> ${mdInline(p[2])}` };
  return { cls: '', html: mdInline(body) };
}

const shortDay = (iso) => dayDate(iso).toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
const PROP_RE = /^([A-Za-z][\w -]{0,30}?)::\s*(.*)$/s;
/** A page's other names (alias:: a, b). */
export function aliasesOf(n) {
  const out = [];
  for (const it of isPage(n) ? itemsOf(n) : []) { const p = PROP_RE.exec(it.text); if (p && /^alias$/i.test(p[1])) out.push(...p[2].split(',').map((x) => x.replace(/^\s*#?\[\[|\]\]\s*$/g, '').trim()).filter(Boolean)); }
  return [...new Set(out)];
}
/** The page with a name (or called that as well). */
export function pageNamed(all, name) {
  const t = String(name).trim().toLowerCase(), pages = t ? all.filter(isPage) : [];
  return pages.find((n) => String(n.title || '').trim().toLowerCase() === t) || pages.find((n) => aliasesOf(n).some((a) => a.toLowerCase() === t)) || null;
}

/** Lines that point to the page `title` (or to any of several names: [[title]], #title, #[[title]]), with the lines under each:
 *  [{ note, lines: [{ item, sub: [items] }] }], days newest first, then pages. */
export function linkedRefs(all, title, self) {
  const names = [title].flat().map((x) => String(x || '').trim().toLowerCase()).filter(Boolean);
  if (!names.length) return [];
  const tags = names.map((t) => new RegExp(`(^|\\s)#${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,.;:!?)])`, 'iu'));
  const hits = (x) => { if (!x.includes('[[') && !x.includes('#')) return false; const l = x.toLowerCase(); return names.some((t, i) => l.includes(`[[${t}]]`) || tags[i].test(x)); };
  const out = [];
  const notes = all.filter((n) => isOutline(n) && n !== self)
    .sort((a, b) => (isJournal(a) !== isJournal(b) ? (isJournal(a) ? -1 : 1) : isJournal(a) ? (a.day < b.day ? 1 : -1) : String(a.title).localeCompare(String(b.title))));
  for (const n of notes) {
    const list = itemsOf(n), lines = [];
    for (let i = 0; i < list.length; i++) {
      if (!hits(list[i].text)) continue;
      const sub = [];
      for (let k = i + 1; k < list.length && list[k].indent > list[i].indent; k++) sub.push(list[k]);
      lines.push({ item: list[i], sub });
      i += sub.length;
    }
    if (lines.length) out.push({ note: n, lines });
  }
  return out;
}
/** How many lines refer to each line: Map(id → count). */
export function refCounts(all) {
  const m = new Map();
  for (const n of all) if (isOutline(n)) for (const it of itemsOf(n)) for (const r of it.text.matchAll(REF_RE)) m.set(r[1], (m.get(r[1]) || 0) + 1);
  return m;
}
const noteName = (n) => (isJournal(n) ? dayShort(n.day) : n.title || 'Untitled');

/** The day as plain lines (for search, the list, Copy as text). */
export function journalLines(n) {
  return itemsOf(n).filter((it) => it.text.trim()).map((it) => '  '.repeat(it.indent) + '- ' + it.text.replace(PHOTO_RE, (_, t) => ' 📷 ' + (t || 'Photo')).trimStart().replace(SOUND_RE, (_, t) => '🎙 ' + (t || 'Recording')));
}
/** The day as HTML (for the web page and PDF export). `src`: a photo's id → its picture, to go in it. */
export function journalHTML(n, src = () => '') {
  onDay = isJournal(n) ? n.day : '';
  const items = itemsOf(n).filter((it) => it.text.trim());
  if (!items.length) return '';
  return '<div class="jn">' + items.map((it) => {
    const t = taskOf(it.text), l = mdLine(it.text);
    return `<div class="jn-l ${l.cls}" style="margin-left:${it.indent * 24}px">${l.cls === 'jn-hr' ? '' : t ? (t.done ? '☑ ' : '☐ ') : '• '}<span class="${t && t.done ? 'jn-done' : ''}">${l.html.replace(/data-photo="([^"]*)"([^>]*)><span class="jn-pic"><img /g, (m, id, a) => (src(id) ? m + `src="${esc(src(id))}" ` : m))}</span></div>`;
  }).join('') + '</div>';
}
export const JOURNAL_CSS = '.jn-l{margin:0 0 6px}.jn-h1{font-size:22px;font-weight:700}.jn-h2{font-size:19px;font-weight:700}.jn-h3{font-weight:700}.jn-quote{border-left:3px solid #bbb;padding-left:10px;color:#555}.jn-done{text-decoration:line-through;opacity:.6}code{background:#eee;padding:0 4px;border-radius:3px}.jn-photos{display:block;margin:6px 0 2px;text-decoration:none}.jn-photo{display:inline-block;margin:0 10px 6px 0;vertical-align:top;break-inside:avoid}.jn-pic{display:block}.jn-pic img{display:block;height:200px;max-width:100%;border-radius:4px}.jn-pcap{display:block;font-size:12px;color:#555;margin-top:2px}';

/** Tasks still open on days before `day`: [{ note, item }], the most recent day first. */
export function openTasksBefore(all, day) {
  const out = [];
  for (const n of all.filter((x) => isJournal(x) && x.day < day).sort((a, b) => (a.day < b.day ? 1 : -1))) {
    for (const it of itemsOf(n)) { const t = taskOf(it.text); if (t && !t.done && t.rest.trim()) out.push({ note: n, item: it }); }
  }
  return out;
}

// ---------- the page ----------

/**
 * Draw a day in `box`. `ctx`: { note, all(), change(coalesce) (before a change: for undo), saved() (after),
 * openDay(day), openPage(title, el (where the link is)), searchTag(tag), saveOther(note), today(), mine() (today's page is drawn: fill .jn-mine and .jn-wait) }.
 * A day can be shown as one project sees it: then `note` has only its lines, and (js/app.js) head(note) is the row under the day or title, inView(note, item)
 * says whether a line elsewhere is the project's, say(text) is a line without the project's name, refs(note) the lines that lead to a page.
 */
export function renderJournal(box, ctx) {
  // what's being written in the writing area stays, if the page is drawn again meanwhile (a sync…)
  const op = box.querySelector('.jn-pad'), keep = op && op.value ? { v: op.value, f: document.activeElement === op, s: op.selectionStart } : null;
  if (keep) queueMicrotask(() => { const p = box.querySelector('.jn-pad'); if (!p || p.value) return; p.value = keep.v; if (keep.f) { p.focus({ preventScroll: true }); p.setSelectionRange(keep.s, keep.s); } });
  const n = ctx.note, items = itemsOf(n), today = ctx.today(), isToday = isJournal(n) && n.day === today;
  const inView = ctx.inView ? ctx.inView() : () => true, say = ctx.say || ((t) => t);
  const carried = isToday ? openTasksBefore(ctx.all(), today).filter((x) => inView(x.note, x.item)) : [];
  counts = refCounts(ctx.all());
  onDay = isJournal(n) ? n.day : '';
  hint = ctx.hint ? ctx.hint(n) : '';
  const refs = isPage(n) ? (ctx.refs ? ctx.refs(n) : linkedRefs(ctx.all(), [n.title, ...aliasesOf(n)], n))
    : linkedRefs(ctx.all().filter((x) => x.id !== n.id), n.day, n).map((g) => ({ ...g, lines: g.lines.filter((l) => inView(g.note, l.item)) })).filter((g) => g.lines.length);
  const refsHTML = refs.length ? `<section class="jn-refs" aria-label="Linked references"><h3>${isPage(n) ? 'Linked references' : 'Linked to this day'} <span class="jn-rcount">${refs.reduce((k, g) => k + g.lines.length, 0)}</span></h3>${refs.map((g) =>
    `<div class="jn-rg"><a href="#" class="jn-src" data-note="${esc(g.note.id)}">${esc(noteName(g.note))}</a><ul role="list">${g.lines.map(({ item, sub }) =>
      [item, ...sub].map((it) => { const tk = taskOf(it.text), l = mdLine(say(it.text));
        return `<li class="jn-rl ${tk ? 'jn-task' : ''} ${tk && tk.done ? 'jn-isdone' : ''}" style="--ind:${it.indent - item.indent}" data-note="${esc(g.note.id)}" data-item="${esc(it.id)}">${tk ? `<span class="jn-box jn-rbox" aria-hidden="true" data-done="${tk.done}"></span>` : '<span class="jn-dot" aria-hidden="true"></span>'}<span class="jn-md ${l.cls}">${l.html}</span></li>`; }).join('')).join('')}</ul></div>`).join('')}</section>` : '';
  const fs = isPage(n) && ctx.facts ? ctx.facts(n) : null;
  inFacts = fs ? fs.ids : new Set(); factsHTML = fs ? fs.html : '';
  if (isPage(n)) {
    box.innerHTML = `<div class="jn-nav jn-pagehead"><span class="jn-pageicon" aria-hidden="true">📄</span>
      <input class="jn-title" value="${esc(n.title || '')}" placeholder="Page title" aria-label="Page title" autocomplete="off" spellcheck="false">
      <button type="button" class="jn-star" aria-pressed="${!!n.star}" aria-label="Favorite" title="${n.star ? 'A favorite: tap to take it off' : 'Keep it at the top of your pages'}">${n.star ? '★' : '☆'}</button>${ctx.syncBadge ? ctx.syncBadge() : ''}<button type="button" class="jn-find" aria-label="Search everything" title="Search pages, days and lines (Ctrl+K)">🔍</button></div>${ctx.head ? ctx.head(n) : ''}<div class="jn-facts">${factsHTML}</div>
      <ul class="jn-items" role="list"></ul>${padHTML(ctx, true)}${refsHTML}<div class="jn-brain"></div>`;
    const ul = box.querySelector('.jn-items');
    for (const it of items) ul.append(itemEl(it, items.length - inFacts.size === 1, true));
    arrange(ul, items);
    showPhotos(box);
    if (ctx.brain) ctx.brain();
    dropPlayers();
    return;
  }
  box.innerHTML = `<div class="jn-nav">
      <button type="button" class="jn-prev" aria-label="The day before" title="The day before (Alt+←)">‹</button>
      <h2 class="jn-day">${esc(ctx.phone ? dayDate(n.day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', ...(n.day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }) }) : dayLabel(n.day))}${isToday ? ' <span class="jn-today-pill">Today</span>' : ''}</h2>
      <button type="button" class="jn-next" aria-label="The day after" title="The day after (Alt+→)">›</button>
      <span class="jn-gap"></span>
      ${isToday ? '' : '<button type="button" class="jn-go-today">Today</button>'}
      ${ctx.syncBadge ? ctx.syncBadge() : ''}<button type="button" class="jn-find" aria-label="Search everything" title="Search pages, days and lines (Ctrl+K)">🔍</button>
      <label class="jn-cal" title="Go to a day">📅<input type="date" class="jn-pick" value="${esc(n.day)}" aria-label="Go to a day"></label>
    </div>${ctx.head ? ctx.head(n) : ''}
    <ul class="jn-items" role="list"></ul>${padHTML(ctx, false)}
    <p class="jn-help">${ctx.phone ? 'Return: a new line' : 'Enter: a new line · Tab: indent · Ctrl+Enter: make it a task, then done'} · <code>TODO</code> or <code>[ ]</code> a task · <code>#</code> heading · <code>**bold**</code> · <code>[[</code> a page · <code>((</code> a line from another day · <code>#tag</code> · <code>/</code> everything else${ctx.phone ? '' : ' · Ctrl+K search'}${ctx.quickKey && ctx.quickKey() ? ` · <code>${esc(ctx.quickKey())}</code> a quick note from any program` : ''}</p>
    ${carried.length ? `<details class="jn-carry" open><summary>Still to do from earlier days <span class="jn-count">${carried.length}</span></summary><ul role="list">${carried.map(({ note, item }) => {
      const l = mdLine(say(taskOf(item.text).rest));
      return `<li class="jn-ci" data-note="${esc(note.id)}" data-item="${esc(item.id)}"><button type="button" class="jn-box" aria-pressed="false" aria-label="Done"></button><span class="jn-md ${l.cls}">${l.html}</span><a href="#" class="jn-from" data-day="${esc(note.day)}">${esc(dayShort(note.day))}</a></li>`;
    }).join('')}</ul></details>` : ''}${refsHTML}${isToday ? '<div class="jn-mine"></div><div class="jn-wait"></div>' : ''}`;
  if (isToday && ctx.mine) ctx.mine();       // the action items of meetings you're responsible for (js/app.js)
  const ul = box.querySelector('.jn-items');
  for (const it of items) ul.append(itemEl(it, items.length === 1));
  arrange(ul, items);
  showPhotos(box);
  dropPlayers();
}
const dropPlayers = () => { for (const [id, p] of players) if (!p.isConnected) { p.pause(); players.delete(id); } };

/** A big area to write in with Apple Pencil (or type): what's written there becomes the next lines of the day or page. */
const padHTML = (ctx, page) => ctx.writePad && ctx.writePad() ? `<div class="jn-padbox">
    <textarea class="jn-pad" inputmode="${ctx.inputMode ? ctx.inputMode() : 'text'}" autocapitalize="sentences" spellcheck="true" aria-label="Writing area"
      placeholder="✍ Write here with Apple Pencil: as much as you like, on as many lines as you like"></textarea>
    <div class="jn-padbar"><span>It goes on the ${page ? 'page' : 'day'} as new lines when you tap ↵ Add, press Return, or tap anywhere else.</span><button type="button" class="jn-padadd">↵ Add</button></div>
  </div>` : '<button type="button" class="jn-newline">＋ New line</button>';
let counts = new Map(), hint = '';
let inFacts = new Set(), factsHTML = '';          // a page's lines that are facts: they show at its top (js/facts.js)
// Folded lines (▸): what's under them is out of the way. Each device keeps its own.
const folds = new Set((() => { try { return JSON.parse(localStorage.getItem('jnFolds') || '[]'); } catch { return []; } })());
const keepFolds = () => { try { localStorage.setItem('jnFolds', JSON.stringify([...folds].slice(-800))); } catch { /* not kept */ } };
/** How many lines are under line i. */
const kidsOf = (list, i) => { let k = i + 1; while (k < list.length && list[k].indent > list[i].indent) k++; return k - i - 1; };
/** Which lines have others under them, and which are out of sight under a folded one. */
function arrange(ul, list) {
  const lis = ul.children;
  let shut = -1;
  for (let i = 0; i < list.length && i < lis.length; i++) {
    const has = kidsOf(list, i) > 0, li = lis[i], out = shut >= 0 && list[i].indent > shut, on = has && folds.has(list[i].id);
    if (!out) shut = on ? list[i].indent : -1;
    li.hidden = out || inFacts.has(list[i].id);
    li.classList.toggle('jn-has', has);
    li.classList.toggle('jn-folded', on);
    const b = li.querySelector('.jn-fold');
    if (b) { b.setAttribute('aria-expanded', String(!on)); b.setAttribute('aria-label', on ? 'Show what’s under this line' : 'Fold what’s under this line'); }
  }
}
function itemEl(it, only, page = false) {
  const li = document.createElement('li');
  li.className = 'jn-item';
  li.dataset.id = it.id;
  fillItem(li, it, only, page);
  return li;
}
function fillItem(li, it, only = false, page = false) {
  const t = taskOf(it.text), l = mdLine(it.text), k = counts.get(it.id) || 0, w = it.text.trim() ? whenWritten(it.id) : null, sent = sentTo(it.id);
  li.style.setProperty('--ind', it.indent);
  li.classList.toggle('jn-task', !!t);
  li.classList.toggle('jn-isdone', !!(t && t.done));
  li.innerHTML = `<button type="button" class="jn-fold" tabindex="-1" aria-expanded="true"></button><span class="jn-dot" aria-hidden="true"></span>${t ? `<button type="button" class="jn-box" aria-pressed="${t.done}" aria-label="${t.done ? 'Done' : 'To do'}"></button>` : ''}` +
    (it.text.trim() ? `<div class="jn-md ${l.cls}" tabindex="0">${l.html}</div>`
      : `<div class="jn-md jn-empty" tabindex="0">${only ? (page ? 'Write on this page…' : hint || 'Write today’s notes and tasks here…') : ''}</div>`) +
    (k ? `<button type="button" class="jn-refn" title="Referred to ${k} time${k === 1 ? '' : 's'}: show where" data-ref="${esc(it.id)}">${k}</button>` : '') +
    (w ? `<button type="button" class="jn-mom" data-rec="${esc(w.rec)}" data-sec="${w.sec}" aria-label="Hear when this was written" title="Hear the recording when this was written">${esc(w.say)}</button>` : '') +
    (sent ? `<button type="button" class="jn-sent" title="Open it on that meeting">${esc(sent)}</button>` : '');
  showSounds(li);
  if (li.isConnected) showPhotos(li);
}

/** Wire a journal box once: editing a line, its keys, the boxes, links, the days. */
export function wireJournal(box, getCtx) {
  let editing = null;        // { id, ta }
  const ctx = () => getCtx();
  const items = () => itemsOf(ctx().note);
  const find = (id) => items().findIndex((x) => x.id === id);
  const liOf = (id) => box.querySelector(`.jn-item[data-id="${CSS.escape(id)}"]`);
  const fit = (ta) => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  const redraw = (focusId = null, at = null) => {
    const c = ctx();
    editing = null;
    renderJournal(box, c);
    if (focusId) edit(focusId, at);
  };

  /** A line as it's kept, of the words in the box. */
  const full = (v) => (editing ? withPhotos(v, editing.ph) : v);

  /** The line under a recording (and what's under that already), to write on: the empty one there, or a new one. */
  function under(id) {
    const c = ctx(), list = items(), i = find(id), k = i + 1 + kidsOf(list, i), next = list[k];
    if (next && !next.text.trim()) return edit(next.id, 0);
    const ni = newItem('', list[i].indent);
    c.change();
    list.splice(k, 0, ni);
    redraw(ni.id, 0);
    c.saved();
  }
  function edit(id, at = null) {
    const c = ctx(), it = items()[find(id)], li = liOf(id);
    if (!it || !li) return;
    if (soundOnly(it.text)) return under(id);
    reveal(id);
    if (editing && editing.id === id) { place(editing.ta, at); return; }
    if (editing) commit();
    const ta = document.createElement('textarea');
    ta.className = 'jn-ta';
    ta.rows = 1;
    ta.value = noPhotos(it.text);
    ta.setAttribute('aria-label', 'Line');
    ta.setAttribute('autocapitalize', 'sentences');
    if (c.inputMode) ta.setAttribute('inputmode', c.inputMode());          // (the iPad: to write in with the Pencil; ⌨ brings the keyboard, as in a note)
    ta.spellcheck = true;
    const md = li.querySelector('.jn-md');
    const ph = photosIn(it.text), pics = md.querySelector('.jn-photos');          // (its photos stay under it while it's written: they aren't among its words)
    md.replaceWith(ta);
    if (pics) { const w = document.createElement('div'); w.className = 'jn-wr'; ta.replaceWith(w); w.append(ta, pics); }
    if (c.lineTag || c.sendLine) li.append(lineButtons(it));
    editing = { id, ta, ph };
    fit(ta);
    ta.focus({ preventScroll: false });
    place(ta, at);
    c.focused && c.focused();
    c.writing && c.writing(true);
  }
  /** Its box to tick comes and goes as it's typed. */
  function boxFor(li, it) {
    const t = taskOf(it.text), b = li.querySelector('.jn-box');
    li.classList.toggle('jn-task', !!t);
    li.classList.toggle('jn-isdone', !!(t && t.done));
    if (!t) { if (b) b.remove(); return; }
    const box2 = b || Object.assign(document.createElement('button'), { type: 'button', className: 'jn-box' });
    box2.setAttribute('aria-pressed', String(t.done)); box2.setAttribute('aria-label', t.done ? 'Done' : 'To do');
    if (!b) li.querySelector('.jn-dot').after(box2);
  }
  const ulOf = () => box.querySelector('.jn-items');
  /** Lines folded over a line open up, so it can be seen. */
  function reveal(id) {
    const list = items(), i = find(id);
    let lvl = i < 0 ? 0 : list[i].indent, some = false;
    for (let k = i - 1; k >= 0 && lvl > 0; k--) if (list[k].indent < lvl) { lvl = list[k].indent; if (folds.delete(list[k].id)) some = true; }
    if (some) { keepFolds(); arrange(ulOf(), list); }
  }
  function fold(id) { if (!folds.delete(id)) folds.add(id); keepFolds(); arrange(ulOf(), items()); }
  /** What the keys and the buttons do to the line being written, with the lines under it. Nothing is drawn again, so the keyboard stays up. */
  /** A line past the one over or under it, with what's under it. False: there's nowhere to go. */
  function moveLine(i, what) {
    const list = items(), it = list[i], c = ctx(), ul = ulOf(), li = liOf(it.id), k = kidsOf(list, i), block = list.slice(i, i + k + 1);
    if (what === 'up') {          // (what it goes past moves, not the line itself: it keeps the cursor)
      if (i === 0) return false;
      let j = i - 1; while (j > 0 && list[j].indent > it.indent) j--;
      c.change(); const past = [...ul.children].slice(j, i), end = ul.children[i + k + 1] || null;
      for (const x of past) ul.insertBefore(x, end);
      list.splice(i, k + 1); list.splice(j, 0, ...block);
    } else {
      const after = i + k + 1;
      if (after >= list.length) return false;
      let j = after + 1; while (j < list.length && list[j].indent > list[after].indent) j++;
      c.change(); const past = [...ul.children].slice(after, j);
      for (const x of past) ul.insertBefore(x, li);
      list.splice(i, k + 1); list.splice(j - k - 1, 0, ...block);
    }
    li.scrollIntoView({ block: 'nearest' });
    return true;
  }
  function act(what) {
    if (!editing) return false;
    const list = items(), i = find(editing.id), it = list[i], ta = editing.ta, c = ctx(), ul = ulOf(), li = liOf(editing.id);
    if (!it || !li) return false;
    const k = kidsOf(list, i);
    const put = (text, at) => { ta.value = text; it.text = full(text); ta.setSelectionRange(at, at); boxFor(li, it); fit(ta); };
    if (what === 'task' || what === 'head') {
      const v = ta.value, s = ta.selectionStart, h = /^(#{1,3})\s+/.exec(v), next = what === 'task' ? cycleTask(v) : h ? (h[1].length < 3 ? '#' : '') + (h[1].length < 3 ? v : v.slice(h[0].length)) : '# ' + v;
      c.change(); put(next, Math.max(0, s + next.length - v.length));
    } else if (what === 'in' || what === 'out') {
      const d = what === 'in' ? 1 : -1;
      if (d > 0 ? it.indent >= (i > 0 ? list[i - 1].indent + 1 : 0) : it.indent === 0) return true;
      c.change();
      for (let j = i; j <= i + k; j++) { list[j].indent += d; ul.children[j].style.setProperty('--ind', list[j].indent); }
      reveal(it.id);
    } else if (what === 'up' || what === 'down') {
      if (!moveLine(i, what)) return true;
    } else return false;
    arrange(ul, list);
    acClose();
    c.saved();
    return true;
  }
  /** Under the line being written, on a computer: → Meeting, ＋ Project. */
  function lineButtons(it) {
    const box2 = document.createElement('div'), c = ctx();
    box2.className = 'jn-lineb';
    if (c.sendLine) box2.append(Object.assign(document.createElement('button'), { type: 'button', className: 'jn-meetb', textContent: '→ Meeting', title: 'Put this line on a meeting’s next agenda' }));
    if (c.lineTag) box2.append(tagButton(it));
    return box2;
  }
  /** ＋ Project, under the line being written: files it under a project (js/app.js). It doesn't take the cursor off the line. */
  function tagButton(it) {
    const b = document.createElement('button'), on = ctx().lineTag(it.text);
    b.type = 'button'; b.className = 'jn-projb'; b.textContent = on || '＋ Project'; b.hidden = on === null;
    b.setAttribute('aria-label', on ? `Filed under ${on}: change it` : 'File this line under a project');
    return b;
  }
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('.jn-projb, .jn-meetb, .jn-fold, .jn-dot')) e.preventDefault(); });
  /** The writing area's words: on the day (or page) as new lines, after the last one (an empty last line is used first). */
  function addFromPad(pad, again = false) {
    const lines = pad.value.split('\n').map((x) => x.trim()).filter(Boolean);
    pad.value = '';
    if (!lines.length) return;
    const c = ctx(), list = items(), ul = box.querySelector('.jn-items'), page = isPage(c.note);
    c.change();
    let k = 0;
    const last = list[list.length - 1];
    if (last && !last.text.trim() && !(editing && editing.id === last.id)) { last.text = lines[k++]; const li = liOf(last.id); if (li) fillItem(li, last, false, page); }
    for (const t of lines.slice(k)) { const ni = newItem(t, 0); list.push(ni); ul.append(itemEl(ni, false, page)); }
    c.saved();
    if (again) pad.focus({ preventScroll: true });
  }
  box.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('jn-pad') || e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addFromPad(e.target, true); }
  });
  box.addEventListener('focusout', (e) => { if (e.target.classList.contains('jn-pad')) addFromPad(e.target); });
  box.addEventListener('pointerdown', (e) => { if (e.target.closest('.jn-padadd')) e.preventDefault(); });     // the area keeps the cursor
  box.addEventListener('click', (e) => {
    if (!e.target.closest('.jn-padadd')) return;
    const pad = box.querySelector('.jn-pad');
    if (pad) addFromPad(pad, true);
  });
  const place = (ta, at) => { const p = at == null ? ta.value.length : Math.max(0, Math.min(at, ta.value.length)); ta.setSelectionRange(p, p); };
  function commit() {
    acClose();
    if (!editing) return;
    const over = () => { if (!editing && ctx().writing) ctx().writing(false); };
    setTimeout(over, 0);
    if (!isOutline(ctx().note)) { editing = null; return; }          // its page was left already (the line is saved as it's typed)
    const { id } = editing, it = items()[find(id)], li = liOf(id);
    editing = null;
    if (it && li) { const page = isPage(ctx().note); fillItem(li, it, items().length - inFacts.size === 1, page); if (page) factsNow(); arrange(ulOf(), items()); }
  }
  /** A fact typed on a line goes to the page's top, and one that isn't any more comes back. */
  function factsNow() {
    const c = ctx(), at = box.querySelector('.jn-facts'), had = items().length, fs = c.facts && at && !at.contains(document.activeElement) ? c.facts(c.note) : null;
    if (!fs && !(c.facts && at && factsHTML && !at.contains(document.activeElement))) return;
    inFacts = fs ? fs.ids : new Set();
    for (const it of items().slice(had)) ulOf().append(itemEl(it, false, true));
    if ((fs ? fs.html : '') !== factsHTML) at.innerHTML = factsHTML = fs ? fs.html : '';
  }

  // what's typed
  box.addEventListener('input', (e) => {
    if (!e.target.classList.contains('jn-ta') || !editing) return;
    const it = items()[find(editing.id)];
    if (!it) return;
    ctx().change(true);
    it.text = full(e.target.value);
    fit(e.target);
    const li = liOf(it.id);
    boxFor(li, it);
    const pb = li.querySelector('.jn-projb');
    if (pb) pb.replaceWith(tagButton(it));
    ctx().saved();
    acUpdate();
  });
  box.addEventListener('click', (e) => { if (e.target.classList.contains('jn-ta')) acUpdate(); });

  // ---------- [[ a page, (( a line, / everything else: suggestions as you type ----------
  let ac = null;          // { kind, q, list, sel, el }
  function acClose() { if (ac) { ac.el.remove(); ac = null; } }
  function acUpdate() {
    if (!editing) return acClose();
    const ta = editing.ta, before = ta.value.slice(0, ta.selectionStart);
    let m = /\[\[([^[\]\n]*)$/.exec(before), kind = 'page';
    if (!m) { m = /\(\(([^()\n]*)$/.exec(before); kind = 'line'; }
    if (!m) { m = /(?:^|\s)\/([a-z0-9 ]{0,24})$/i.exec(before); kind = 'cmd'; }
    if (!m || ta.selectionStart !== ta.selectionEnd) return acClose();
    const c = ctx(), q = m[1];
    let list = kind === 'cmd' ? commands(q) : kind === 'page' ? (c.pageNames ? c.pageNames(q) : []) : (c.findLines ? c.findLines(q, editing.id) : []);
    if (kind === 'page' && q.trim() && !list.some((x) => x.value.toLowerCase() === q.trim().toLowerCase())) list = [...list, { value: q.trim(), label: q.trim(), note: c.newPage ? c.newPage() : 'New page' }];
    if (kind === 'cmd' && !list.length) return acClose();
    if (!ac) {
      ac = { el: document.createElement('div') }; ac.el.className = 'jn-ac'; ac.el.setAttribute('role', 'listbox'); document.body.append(ac.el);
      // (picked when the finger lifts: a long list can be scrolled, and the tap doesn't reach what's under it)
      ac.el.addEventListener('mousedown', (e) => e.preventDefault());
      ac.el.addEventListener('click', (e) => { const o = e.target.closest('.jn-ac-i'); if (o) acPick(+o.dataset.i); });
    }
    Object.assign(ac, { kind, q, list, sel: 0 });
    ac.el.innerHTML = `<div class="jn-ac-head">${kind === 'cmd' ? 'Put in' : kind === 'page' ? 'Link to a page' : 'Show a line from another page or day'}</div>` + (list.length ? list.map((x, i) =>
      `<div class="jn-ac-i ${i === 0 ? 'jn-ac-on' : ''}" role="option" data-i="${i}"><span class="jn-ac-t">${kind === 'line' ? plainLinks(mdInline(x.label)) : esc(x.label)}</span>${x.note ? `<span class="jn-ac-n">${esc(x.note)}</span>` : ''}</div>`).join('')
      : `<div class="jn-ac-none">${kind === 'page' ? 'Type a page’s name' : q ? 'No lines match' : 'Type a few words of the line'}</div>`);
    const r = ta.getBoundingClientRect(), w = Math.min(420, innerWidth - 16);
    ac.el.style.width = w + 'px';
    ac.el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    const vv = window.visualViewport, top = (vv ? vv.offsetTop : 0) + 8, end = (vv ? vv.offsetTop + vv.height : innerHeight) - 8;      // (above the on-screen keyboard)
    ac.el.style.maxHeight = '';
    const h = ac.el.offsetHeight, below = end - r.bottom - 4, above = r.top - 4 - top, up = h > below && above > below;
    ac.el.style.maxHeight = Math.min(h, Math.max(90, up ? above : below)) + 'px';
    ac.el.style.top = (up ? r.top - 4 - ac.el.offsetHeight : r.bottom + 4) + 'px';
  }
  function acPick(i) {
    const x = ac && ac.list[i];
    if (!x || !editing) return acClose();
    const ta = editing.ta, s = ta.selectionStart, v = ta.value, start = s - ac.q.length - 2;
    if (ac.kind === 'cmd') {
      acClose();
      ta.setRangeText('', start + 1, s, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return command(x.value);
    }
    const close = ac.kind === 'page' ? ']]' : '))', ins = ac.kind === 'page' ? `[[${x.value}]]` : `((${x.value}))`;
    let after = v.slice(s);
    if (after.startsWith(close)) after = after.slice(2);
    acClose();
    ta.value = v.slice(0, start) + ins + after;
    ta.setSelectionRange(start + ins.length, start + ins.length);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    acClose();
  }
  /** What / offers: everything a line can be, and what can go in it. */
  function commands(q) {
    const day = (k) => addDays(dayKey(), k), page = isPage(ctx().note), words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return [['task', 'To do', 'a box to tick'], ['meet', 'Send to a meeting', 'its next agenda'], ['decide', 'Decision', 'who approved it, and when'], ['delay', 'Delay', 'the cause, and the days lost'], ['photo', 'Photo', ctx().phone ? 'take one, or pick one' : 'under this line'], ['sketch', 'Sketch', 'with the Pencil'], ['page', 'Link to a page', '[[ ]]'], ['proj', 'File under a project', ''], ['day:0', 'Today', dayWords(day(0))], ['day:1', 'Tomorrow', dayWords(day(1))], ['day:7', 'In a week', dayWords(day(7))],
      ['h1', 'Heading', '#'], ['h2', 'Smaller heading', '##'], ['line', 'A line from another page', '(( ))'], ['b', 'Bold', '** **'], ['h', 'Highlight', '== =='], ['quote', 'Quote', '>'], ['hr', 'Divider', '---'],
      ...(page ? [...(ctx().addFact ? [['fact', 'Fact', 'Maker, size, lead time…']] : []), ['alias', 'Other names for this page', 'alias::']] : [])]
      .filter(([v, label]) => (v !== 'meet' || ctx().sendLine) && ((v !== 'decide' && v !== 'delay') || ctx().decide) && (v !== 'photo' || ctx().addPhotos) && (v !== 'sketch' || ctx().sketch) && (v !== 'proj' || (ctx().lineTag && ctx().lineTag('') !== null)) && words.every((w) => label.toLowerCase().includes(w))).map(([value, label, note]) => ({ value, label, note }));
  }
  const insert = (raw) => { const ta = editing.ta, text = (ta.selectionStart === ta.selectionEnd && /[^\s([]$/.test(ta.value.slice(0, ta.selectionStart)) ? ' ' : '') + raw; ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); };
  /** A mark at the line's start (# a heading, > a quote), in place of the one it has. */
  const lead = (mark) => { const ta = editing.ta, was = /^(?:#{1,3}\s+|>\s+|(?:TODO|DONE)\s+)+/.exec(ta.value), n = was ? was[0].length : 0, s = ta.selectionStart; ta.setRangeText(mark, 0, n, 'preserve'); ta.setSelectionRange(Math.max(mark.length, s + mark.length - n), Math.max(mark.length, s + mark.length - n)); ta.dispatchEvent(new Event('input', { bubbles: true })); };
  function command(v) {
    if (!editing) return;
    const ta = editing.ta;
    if (v === 'page') { const s = ta.value.slice(ta.selectionStart, ta.selectionEnd).trim(); if (s && !s.includes('\n')) insert(`[[${s.replace(/[[\]]/g, '')}]]`); else insert('[['); }
    else if (v === 'line') insert('((');
    else if (v.startsWith('day:')) insert(`[[${addDays(dayKey(), +v.slice(4))}]] `);
    else if (v === 'h1' || v === 'h2') lead(v === 'h1' ? '# ' : '## ');
    else if (v === 'quote') lead('> ');
    else if (v === 'hr') { if (ta.value.trim()) { act('enter'); } ta.value = '---'; ta.dispatchEvent(new Event('input', { bubbles: true })); }
    else if (v === 'alias') { if (ta.value.trim()) return ctx().addAlias && ctx().addAlias(); insert('alias:: '); }
    else if (v === 'fact') ctx().addFact();
    else if (v === 'b' || v === 'h') markLine(ta, v);
    else if (v === 'proj') ctx().tagLine(box.querySelector('.jn-projb') || ta, editing.id);
    else if (v === 'meet') ctx().sendLine(box.querySelector('.jn-meetb') || ta, editing.id);
    else if (v === 'decide') ctx().decide(editing.id);
    else if (v === 'delay') ctx().decide(editing.id, 'delay');
    else if (v === 'photo') ctx().pickPhotos(editing.id);
    else if (v === 'sketch') ctx().sketch(editing.id);
    else act(v);
  }
  const acSel = (k) => { ac.sel = (ac.sel + k + ac.list.length) % ac.list.length; for (const x of ac.el.querySelectorAll('.jn-ac-i')) x.classList.toggle('jn-ac-on', +x.dataset.i === ac.sel); ac.el.querySelector('.jn-ac-on').scrollIntoView({ block: 'nearest' }); };
  document.addEventListener('pointerdown', (e) => {
    if (!ac) return;
    if (!ac.el.contains(e.target)) acClose();
  }, true);
  box.addEventListener('focusout', (e) => {
    if (!e.target.classList.contains('jn-ta')) return;
    setTimeout(() => { if (editing && editing.ta === e.target && document.activeElement !== e.target) commit(); }, 0);
  });

  box.addEventListener('keydown', (e) => {
    const ta = e.target;
    if (!ta.classList.contains('jn-ta') || !editing) return;
    const list = items(), i = find(editing.id), it = list[i];
    if (!it) return;
    const s = ta.selectionStart, end = ta.selectionEnd, v = ta.value, c = ctx();
    if ((e.ctrlKey || e.metaKey) && !e.isComposing) {
      const k = e.key.toLowerCase(), what = !e.altKey && !e.shiftKey && /^[biu]$/.test(k) ? k : !e.altKey && e.shiftKey && k === 'x' ? 's' : e.altKey && !e.shiftKey && (k === 'h' || e.code === 'KeyH') ? 'h' : null;
      if (what) { e.preventDefault(); markLine(ta, what); return; }
      plainNext = k === 'v' && e.shiftKey ? performance.now() : -Infinity;
    }
    if (ac) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (ac.list.length) { e.preventDefault(); acSel(e.key === 'ArrowDown' ? 1 : -1); } return; }
      if ((e.key === 'Enter' || e.key === 'Tab') && ac.list.length && !e.shiftKey) { e.preventDefault(); acPick(ac.sel); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); acClose(); return; }
    }
    const children = () => kidsOf(list, i);
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      act('task');
    } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      c.change();
      const t = taskOf(v);
      if (t && !t.rest.trim() && s >= v.length) { it.text = full(''); redraw(it.id, 0); c.saved(); return; }   // an empty task: a plain line
      if (s === 0 && v.length) {            // at the start of a line: a new line above it
        list.splice(i, 0, newItem('', it.indent));
        redraw(it.id, 0);
      } else {
        const so = [...v.matchAll(SOUND_RE)].find((m) => s > m.index && s < m.index + m[0].length), cut = so ? so.index + so[0].length : s;          // (after a recording, not through it)
        const rest = v.slice(Math.max(end, cut));
        it.text = full(v.slice(0, cut));
        let text = rest, at = 0;
        if (t && !t.done && !rest.trim()) { text = t.mark.startsWith('[') ? '[ ] ' : 'TODO '; at = text.length; }   // a task's next line: a task
        const shut = folds.has(it.id) ? children() : 0, ni = newItem(text, it.indent + (children() && !shut && !rest ? 1 : 0));
        list.splice(i + 1 + shut, 0, ni);
        redraw(ni.id, at);
      }
      c.saved();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      act(e.shiftKey ? 'out' : 'in');
    } else if (e.key === 'Backspace' && s === 0 && end === 0) {
      if (it.indent > 0 && !v) { e.preventDefault(); c.change(); it.indent--; redraw(it.id, 0); c.saved(); return; }
      if (i === 0) return;
      e.preventDefault();
      if (inFacts.has(list[i - 1].id)) return;
      if (soundOnly(list[i - 1].text)) {          // under a recording: an empty line goes if there's one after it, and the recording stays as it is
        if (v.trim() || editing.ph.length || children() || !list[i + 1]) return;
        const nx = list[i + 1];
        c.change();
        list.splice(i, 1);
        redraw(soundOnly(nx.text) ? null : nx.id, 0);
        c.saved();
        return;
      }
      c.change();
      const prev = list[i - 1], was = noPhotos(prev.text), at = was.length;
      prev.text = withPhotos(was + v, [...photosIn(prev.text), ...editing.ph]);
      list.splice(i, 1);
      redraw(prev.id, at);
      c.saved();
    } else if (e.key === 'Delete' && s === v.length && end === s && i + 1 < list.length && !inFacts.has(list[i + 1].id)) {
      e.preventDefault();
      if (soundOnly(list[i + 1].text)) { if (!v.trim() && !editing.ph.length && !children()) { c.change(); list.splice(i, 1); redraw(); c.saved(); } return; }
      c.change();
      it.text = withPhotos(v + noPhotos(list[i + 1].text), [...editing.ph, ...photosIn(list[i + 1].text)]);
      list.splice(i + 1, 1);
      redraw(it.id, s);
      c.saved();
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey && e.shiftKey) {
      e.preventDefault();          // move the line (and the lines under it) up or down
      act(e.key === 'ArrowUp' ? 'up' : 'down');
    } else if ((e.key === 'ArrowUp' && !e.shiftKey && !e.altKey && v.lastIndexOf('\n', s - 1) === -1) || (e.key === 'ArrowDown' && !e.shiftKey && !e.altKey && v.indexOf('\n', s) === -1)) {
      const d = e.key === 'ArrowUp' ? -1 : 1, lis = ulOf().children;
      if ((e.ctrlKey || e.metaKey) && children()) { e.preventDefault(); if (folds.has(it.id) === d > 0) fold(it.id); return; }      // Ctrl+↑ folds what's under it, Ctrl+↓ opens it
      let j = i + d;
      while (list[j] && ((lis[j] && lis[j].hidden) || soundOnly(list[j].text))) j += d;
      if (!list[j] && d > 0 && list[i + 1] && soundOnly(list[list.length - 1].text)) { e.preventDefault(); under(list[list.length - 1].id); return; }
      if (!list[j]) return;
      e.preventDefault();
      edit(list[j].id, Math.min(s, list[j].text.length));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      commit();
      ta.blur();
    }
  });

  // copying from a line: as Markdown, and for Word and email as it looks
  for (const t of ['copy', 'cut']) box.addEventListener(t, (e) => {
    const ta = e.target;
    if (!ta.classList || !ta.classList.contains('jn-ta') || !e.clipboardData) return;
    const s = ta.selectionStart, end = ta.selectionEnd, md = ta.value.slice(s, end);
    if (!md) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', md);
    e.clipboardData.setData('text/html', `<span style="font-family:Calibri,Arial,sans-serif;font-size:11pt">${mdInline(md).replace(/<mark>/g, '<span style="background-color:#ffff00">').replace(/<\/mark>/g, '</span>')}</span>`);
    e.clipboardData.setData(OWN, JSON.stringify({ md: true }));
    if (t === 'cut') { ta.setRangeText('', s, end, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); }
  });

  // pasting several lines: a line each (“- ” and indents kept as indents). From Word, email, a web page: with its
  // bold, italics, lists and links, as Markdown (Ctrl+Shift+V: only the text)
  let plainNext = -Infinity;
  box.addEventListener('paste', (e) => {
    const ta = e.target;
    if (!ta.classList.contains('jn-ta') || !editing) return;
    const plain = performance.now() - plainNext < 1000;
    plainNext = -Infinity;
    let text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '', md = null;
    const pics = e.clipboardData && !text.trim() && ctx().addPhotos ? [...e.clipboardData.files].filter((f) => /^image\//.test(f.type)) : [];
    if (pics.length) { e.preventDefault(); ctx().addPhotos(pics, editing.id); return; }
    if (e.clipboardData && !plain && !/"md":true/.test(e.clipboardData.getData(OWN)) && !pastedPath(text)) {
      const got = clipLines(e.clipboardData);
      if (got && got.rich) md = toMarkdown(got.lines);
      if (md && md.length === 1) {
        e.preventDefault();
        ta.setRangeText(md[0].text, ta.selectionStart, ta.selectionEnd, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      if (md && !md.length) md = null;
    }
    const rows = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
    if (rows.length && rows.every((l) => pastedPath(l))) {        // a path (Explorer: Copy as path): a link to it
      text = rows.map((l) => fileLink(pastedPath(l), !/\.[A-Za-z0-9]{1,6}$/.test(pastedPath(l)))).join('\n');
      if (rows.length === 1) {
        e.preventDefault();
        const s = ta.selectionStart, v = ta.value, sp = s && !/\s$/.test(v.slice(0, s)) ? ' ' : '';
        ta.value = v.slice(0, s) + sp + text + v.slice(ta.selectionEnd);
        ta.setSelectionRange(s + sp.length + text.length, s + sp.length + text.length);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }
    if (!md && !text.includes('\n')) return;
    e.preventDefault();
    const c = ctx(), list = items(), i = find(editing.id), it = list[i];
    c.change();
    const lines = text.replace(/\r/g, '').split('\n').filter((l, k, a) => l.trim() || (k > 0 && k < a.length - 1));
    const s = ta.selectionStart, v = ta.value, tail = v.slice(ta.selectionEnd);
    const parsed = md || lines.map((l) => {
      const m = /^(\s*)(?:[-*+]\s+|\d+[.)]\s+)?(.*)$/.exec(l.replace(/\t/g, '  '));
      return { indent: Math.floor(m[1].length / 2), text: m[2] };
    });
    const own = v.slice(0, s) + parsed[0].text;
    it.text = full(own);
    const add = parsed.slice(1).map((p) => newItem(p.text, it.indent + p.indent));
    if (add.length) add[add.length - 1].text += tail; else it.text = full(own + tail);
    list.splice(i + 1, 0, ...add);
    const last = add.length ? add[add.length - 1] : it;
    redraw(last.id, noPhotos(last.text).length - tail.length);
    c.saved();
  });

  box.addEventListener('click', (e) => {
    const c = ctx();
    const a = e.target.closest('a');
    if (a && a.classList.contains('jn-page')) { e.preventDefault(); c.openPage(a.dataset.page, a); return; }
    if (a && a.classList.contains('jn-tag')) { e.preventDefault(); c.openPage(a.dataset.tag, a); return; }
    if (a && a.classList.contains('jn-from')) { e.preventDefault(); c.openDay(a.dataset.day); return; }
    if (a && a.classList.contains('jn-file')) { e.preventDefault(); c.openFile(a.dataset.path, e.shiftKey); return; }
    if (a && a.classList.contains('jn-src')) { e.preventDefault(); c.openLine(a.dataset.note, null); return; }
    if (a) return;                                    // a web link: opens by itself
    if (e.target.closest('.fs, .fs-new')) return c.factClick(e);
    const br = e.target.closest('.jn-bref[data-ref]');
    if (br) { e.preventDefault(); c.openLine(null, br.dataset.ref); return; }
    const rn = e.target.closest('.jn-refn');
    if (rn) { c.showRefs(rn.dataset.ref); return; }
    const mb = e.target.closest('.jn-meetb');
    if (mb) { if (editing) c.sendLine(mb, editing.id); return; }
    const sn = e.target.closest('.jn-sent');
    if (sn) { c.openSent(sn.closest('.jn-item').dataset.id); return; }
    const db = e.target.closest('.jn-items .jn-decb');
    if (db) { c.decide(db.closest('.jn-item').dataset.id); return; }
    const mo = e.target.closest('.jn-mom');
    if (mo) { c.hear(mo.dataset.rec, +mo.dataset.sec); return; }
    const rl = e.target.closest('.jn-rl');
    if (rl) { c.openLine(rl.dataset.note, rl.dataset.item); return; }
    if (e.target.closest('.jn-prev')) return c.openDay(addDays(c.note.day, -1));
    if (e.target.closest('.jn-next')) return c.openDay(addDays(c.note.day, 1));
    if (e.target.closest('.jn-go-today')) return c.openDay(c.today());
    if (e.target.closest('.jn-find')) return c.search();
    if (e.target.closest('.jn-star')) return c.star();
    const fb = e.target.closest('.jn-forb:not(.fs-new), .jn-else');
    if (fb) return c.pickProject(fb);
    if (e.target.closest('.jn-brain')) return;                       // (js/app.js)
    const fo = e.target.closest('.jn-fold, .jn-has > .jn-dot');
    if (fo) { fold(fo.closest('.jn-item').dataset.id); return; }
    if (e.target.closest('.jn-sync')) return c.openSync();
    const so = e.target.closest('.jn-items .jn-sound');
    if (so) { const m = e.target.closest('.jn-smore'); if (m) c.soundMenu(m, so.closest('.jn-item').dataset.id, so.dataset.sound); return; }      // (playing it isn't editing its line)
    const pv = e.target.closest('.jn-items .jn-photo');
    if (pv) { c.openPhoto(pv.closest('.jn-item').dataset.id, pv.dataset.photo); return; }
    const box2 = e.target.closest('.jn-box');
    if (box2) {
      const ci = box2.closest('.jn-ci');
      if (ci) {           // a task from an earlier day: ticked there
        const n = c.all().find((x) => x.id === ci.dataset.note), it = n && itemsOf(n).find((x) => x.id === ci.dataset.item);
        if (it) { it.text = toggleTask(it.text); n.updated = new Date().toISOString(); c.saveOther(n); const d = taskOf(it.text).done; ci.classList.toggle('jn-ticked', d); box2.setAttribute('aria-pressed', d); }
        return;
      }
      const li = box2.closest('.jn-item'), it = items()[find(li.dataset.id)];
      if (!it) return;
      c.change();
      it.text = toggleTask(it.text);
      if (editing && editing.id === it.id) { editing.ta.value = noPhotos(it.text); } else fillItem(li, it, items().length === 1, isPage(c.note));
      c.saved();
      return;
    }
    const pb = e.target.closest('.jn-projb');
    if (pb) { acClose(); c.tagLine(pb, pb.closest('.jn-item').dataset.id); return; }
    const li = e.target.closest('.jn-item');
    if (li && !e.target.closest('.jn-ta')) { edit(li.dataset.id, null); return; }
    // below the last line: write at its end (or on a new line, if the last one has text)
    if (e.target === box || e.target.classList.contains('jn-items') || e.target.classList.contains('jn-newline')) {
      const list = items(), last = list[list.length - 1];
      if (last.text.trim() || inFacts.has(last.id)) { c.change(); const ni = newItem('', 0); list.push(ni); redraw(ni.id, 0); c.saved(); } else edit(last.id);
    }
  });
  box.addEventListener('keydown', (e) => {        // Enter on a shown line: edit it
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('fs-v')) { e.preventDefault(); e.target.click(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('jn-photo')) { e.preventDefault(); e.target.click(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('jn-md')) { e.preventDefault(); edit(e.target.closest('.jn-item').dataset.id); }
  });
  box.addEventListener('change', (e) => {
    if (e.target.classList.contains('jn-pick') && e.target.value) ctx().openDay(e.target.value);
    if (e.target.classList.contains('jn-title')) ctx().renamePage(e.target.value);
  });
  box.addEventListener('keydown', (e) => {
    if (!e.target.classList.contains('jn-title')) return;
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); e.target.blur(); const list = items(); edit((list.find((x) => !inFacts.has(x.id)) || list[0]).id, 0); }
  });

  return {
    /** Start writing: on the first empty line, or at the end of the last one. */
    focusEnd() { const list = items().filter((x) => !inFacts.has(x.id)), last = list[list.length - 1]; if (last) edit(last.id); },
    get editing() { return editing; },
    /** The line being written is put away: shown, not edited. */
    done() { commit(); },
    /** A recording is playing here. */
    get playing() { return [...box.querySelectorAll('.jn-sound audio')].some((p) => !p.paused && !p.ended); },
    /** A recording's player on this day or page, or null. */
    player(id) { const p = players.get(id); return p && p.isConnected && !p.hidden ? p : null; },
    /** A recording's sound came from another device. */
    gotSound(id) { const p = players.get(id); if (p && p.isConnected && !p.src) loadSound(id, p); },
    /** A photo came from another device. */
    gotPhoto(id) { for (const x of box.querySelectorAll(`.jn-photo[data-photo="${CSS.escape(id)}"]`)) loadPhoto(id, x, x.querySelector('img')); },
    /** Photos, under line `at`; with no such line, on one of their own after the last. Writing goes on where it was. */
    addPhotos(list, at = null) {
      const c = ctx(), its = items(), ed = editing && { id: editing.id, s: editing.ta.selectionStart, on: document.activeElement === editing.ta };
      let it = its.find((x) => x.id === at);
      if (editing) commit();
      c.change();
      if (!it) { it = its[its.length - 1]; if (it.text.trim()) its.push(it = newItem('', 0)); }
      it.text = withPhotos(noPhotos(it.text), [...photosIn(it.text), ...list]);
      redraw();
      c.saved();
      if (ed && ed.on && items().some((x) => x.id === ed.id)) edit(ed.id, ed.s);
      const li = liOf(it.id);
      if (li) li.scrollIntoView({ block: 'nearest' });
      return it.id;
    },
    /** A photo of a line, changed: `to` is what it is now, or null (taken off). */
    setPhoto(itemId, id, to) {
      const c = ctx(), it = items()[find(itemId)];
      if (!it) return;
      if (editing) commit();
      c.change();
      const list = photosIn(it.text);
      it.text = withPhotos(noPhotos(it.text), list.flatMap((p) => (p.id !== id ? [p] : to ? [{ ...p, ...to }] : [])));
      redraw();
      c.saved();
    },
    /** A recording, on a line of its own after the last one. */
    addSound(id, name) {
      const c = ctx(), list = items(), last = list[list.length - 1], text = soundLink(id, name), on = editing && document.activeElement === editing.ta ? { id: editing.id, at: editing.ta.selectionStart } : null;
      if (editing) commit();
      c.change();
      let it = last;
      if (last.text.trim()) list.push(it = newItem(text, 0)); else if (on && on.id === last.id) list.splice(list.length - 1, 0, it = newItem(text, 0)); else last.text = text;          // (the empty line you're on stays yours, under it)
      if (on) redraw(on.id, on.at); else redraw();
      c.saved();
      const li = liOf(it.id);
      if (li) li.scrollIntoView({ block: 'nearest' });
    },
    edit,
    /** A line moved up or down, from its menu ('up', 'down'). */
    move(id, what) { const i = find(id); if (i < 0) return; if (editing) commit(); if (moveLine(i, what)) { arrange(ulOf(), items()); ctx().saved(); } },
    /** The buttons over the keyboard: what they do to the line being written (js/app.js). */
    act: (what) => act(what) || (editing && command(what)),
    /** Show a line: scrolled to, and lit up for a moment. */
    flash(id) {
      reveal(id);
      const li = inFacts.has(id) ? box.querySelector('.fs') : liOf(id);
      if (!li) return;
      li.scrollIntoView({ block: 'center' });
      li.classList.remove('jn-flash'); void li.offsetWidth; li.classList.add('jn-flash');
    },
    /** The line at a point on the screen (for a drop), or null. */
    lineAt(x, y) { const el = document.elementFromPoint(x, y), li = el && el.closest && el.closest('.jn-item'); return li && box.contains(li) ? li.dataset.id : null; },
    /** Links to files or folders ([{ path, dir }]): where you're writing, or on new lines after `at` (or the last line). */
    addLinks(files, at = null) {
      const c = ctx(), md = files.map((f) => fileLink(f.path, f.dir));
      if (!md.length) return;
      if (editing && (!at || at === editing.id)) {
        const ta = editing.ta, s = ta.selectionStart, v = ta.value, sp = s && !/\s$/.test(v.slice(0, s)) ? ' ' : '', t = sp + md.join(' ');
        ta.value = v.slice(0, s) + t + v.slice(ta.selectionEnd);
        ta.setSelectionRange(s + t.length, s + t.length);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
        return;
      }
      c.change();
      const list = items(), i = at ? Math.max(0, find(at)) : list.length - 1, base = list[i];
      let k = i, first = 0;
      if (!base.text.trim()) { base.text = md[0]; first = 1; }
      for (const x of md.slice(first)) list.splice(++k, 0, newItem(x, base.indent));
      redraw();
      c.saved();
    },
  };
}
