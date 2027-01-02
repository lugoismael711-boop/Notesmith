// Notesmith: notes for iPhone and iPad. No server, no account: everything stays on the device.

import { notes as db, media, askPersist, cleanMedia } from './db.js';
/** The notes kept on this device. What's saved or deleted here is synced soon after. */
const noteStore = {
  all: db.all,
  put: (n) => { S.changed(syncKey(n)); syncSoon(); return db.put(n); },
  delete: (id) => { syncSoon(); return db.delete(id); },
};
import * as L from './lists.js';
import * as R from './rich.js';
import { getFmt, setFmt, cutFmt, joinTexts, trimText, inlineHTML, linesOf, stepLevels, clipHTML, sameFmt, pageOf, keyOf, shadeWith } from './format.js';
import { createPad, inkSVG, SIZES, penSeen, notePen, fingersMode, setFingersMode } from './ink.js';
import { photoFromFile, openViewer, openPhotoEditor, ensureThumb } from './photos.js';
import * as F from './files.js';
import * as H from './hear.js';
import * as SD from './said.js';
import * as J from './journal.js';
import * as DV from './dayview.js';
import * as S from './sync.js';
import * as FU from './follow.js';
import * as K from './kinds.js';
import * as RL from './records.js';
import * as CK from './check.js';
import * as PD from './people.js';
import * as RN from './run.js';
import * as CO from './company.js';
import * as F_ from './find.js';
import * as PG from './pages.js';
import * as CAL from './calendar.js';
import * as PR from './project.js';
import * as LK from './looks.js';
import * as PP from './papers.js';
import * as MT from './meetings.js';
import * as DC from './decide.js';
import * as DL from './delay.js';
import * as BR from './brief.js';
import * as FS from './facts.js';
import * as GR from './graph.js';
import * as ML from './mail.js';
import * as C from './cards.js';
import { openFocus, focusOpen, pickVideo } from './focus.js';
import { canRecord, startRecording, stopRecording, recording, recordingNote, recSeconds, leftover, dropLeftover, recClock, clock } from './record.js';
import { $, $$, el, esc, dialog, confirmBox, toast, menu, shareFile, IS_COMPUTER } from './ui.js';

export const VERSION = '1.75.0';

// ---------- state ----------

let all = [];            // every note, newest first
let cur = null;          // the open note
let hist = { undo: [], redo: [], lastT: 0 };
let saveT = null, listT = null, saveT0 = 0;
let lastFocus = null;    // { id, s, e }: where the caret was in a text block
let kbdPref = false;     // the iPad: its on-screen keyboard, turned on with ⌨ (until Notesmith is next opened)
let keyStep = false;     // the next change comes from a key (lists, ⇥…): its own undo step
const pad = createPad();

const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const now = () => new Date().toISOString();
const pref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

// ---------- the aged notebook ----------
// One of the looks (⋯ › Look, js/looks.js) is the notebook as it was, worn. Aging yellows the
// paper and fades the rules, the margin line and the ink of whatever paper and ink a note has.

const isAged = () => LK.look() === 'aged';
const AGE = { paper: ['#c9a366', 0.26], rule: ['#a8875a', 0.4], margin: ['#8e4a2e', 0.35], ink: ['#4a2f17', 0.14] };
function mixHex(a, b, t) {
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = rgb(a), y = rgb(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
/** A colour as the page shows it: as chosen, or yellowed and faded in the aged notebook. */
function agedColor(hex, kind) {
  if (!isAged() || !/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const [tint, t] = AGE[kind];
  return mixHex(hex, tint, t);
}

/** Paper grain (specks and fibres) and leather grain, made once on a canvas: no image files to load. */
function makeGrain(size, seed, pixel, fibers) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  let s = seed;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const img = g.createImageData(size, size), d = img.data;
  for (let i = 0; i < size * size; i++) {
    const [r, gr, b, a] = pixel(rnd);
    d[i * 4] = r; d[i * 4 + 1] = gr; d[i * 4 + 2] = b; d[i * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
  if (fibers) {
    g.lineCap = 'round';
    for (let i = 0; i < fibers.count; i++) {
      const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI * 2, l = 5 + rnd() * 16, bend = (rnd() - 0.5) * 1.2;
      g.strokeStyle = `rgba(${fibers.rgb},${(0.05 + rnd() * 0.08).toFixed(3)})`;
      g.lineWidth = 0.5 + rnd() * 0.7;
      for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {   // wrap round, so the tile has no seams
        g.beginPath();
        g.moveTo(x + dx, y + dy);
        g.quadraticCurveTo(x + dx + Math.cos(a + bend) * l / 2, y + dy + Math.sin(a + bend) * l / 2, x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l);
        g.stroke();
      }
    }
  }
  return `url(${c.toDataURL('image/png')})`;
}
let grains = null;
function applyLook() {
  LK.wear(pref('look', LK.START));
  shadeWith(LK.readable);
  const aged = isAged();
  if (aged && !grains) {
    grains = {
      paper: makeGrain(220, 7, (rnd) => [104, 70, 30, Math.round(Math.pow(rnd(), 3.2) * 0.13 * 255)], { count: 70, rgb: '96,64,28' }),
      leather: makeGrain(180, 11, (rnd) => rnd() < 0.55
        ? [12, 6, 2, Math.round(Math.pow(rnd(), 1.8) * 0.34 * 255)]
        : [255, 236, 200, Math.round(Math.pow(rnd(), 3) * 0.09 * 255)]),
    };
  }
  const root = document.documentElement.style;
  root.setProperty('--paper-grain', aged ? grains.paper : 'none');
  root.setProperty('--leather-grain', aged ? grains.leather : 'none');
  applyCover();
  placeTabs();
  if (cur) { applyStyle(); if (!DOC_PAGE(cur)) renderBlocks(); }
  renderList();
  if (curProject) { projHTML = ''; drawProject(); }
  titleBlock();
}
/** A page with a page of its own (a day, a project…): nothing in it is drawn by renderBlocks. */
const DOC_PAGE = (n) => J.isOutline(n);

// The looks with a bar at the bottom of a phone: the list's own buttons are moved there, and back
const TAB_IDS = ['new-day', 'new-meets', 'new-note', 'tab-home', 'new-pages'], LIST_IDS = ['new-day', 'new-meets', 'new-pages', 'new-scratch', 'new-note', 'tab-home'];
function placeTabs() {
  const bar = $('#tabbar'), row = $('.new-row'), down = LK.isPro() && innerWidth < 700, to = down ? bar : row;
  if (!!bar.children.length === down) return;
  for (const id of down ? TAB_IDS : LIST_IDS) to.append($('#' + id));
}
$('#tab-home').addEventListener('click', () => { allTogether = false; if (location.hash) location.hash = ''; else { $('#note-list').scrollTop = 0; } });

/** The Drawing sheet look's title block, along the bottom of a page: which project, what it is, when, whose, and its number. */
function titleBlock() {
  const box = $('#title-block'), n = cur;
  const row = curProject ? [curProject, 'Project', fmtDue(dayOf(now())), ''] : !n && (atMeetings || atPages) ? [(atPages && dayProject()) || 'All projects', atMeetings ? 'Meetings' : 'Pages', fmtDue(dayOf(now())), ''] : !n || LK.look() !== 'sheet' ? null
    : [(J.isJournal(n) ? dayProject() : projectOf(n)) || 'No project', noteTitle(n), J.isJournal(n) ? fmtDue(n.day) : fmtDue(dayOf(isMeeting(n) ? meetingDate(n) : n.created)), isMeeting(n) ? meetingNo(n) : ''];
  box.hidden = !row || LK.look() !== 'sheet';
  if (!box.hidden) box.innerHTML = [['Project', row[0]], [curProject ? 'Sheet' : 'Title', row[1]], ['Date', row[2]], ['Kept by', ownerName() || '–']].map(([k, v]) => `<div><small>${k}</small><b>${esc(v)}</b></div>`).join('') + `<div class="tk-no"><small>${row[3] ? 'No.' : 'Notesmith'}</small><b>${esc(row[3] || (curProject ? 'P' : !n ? 'L' : J.isOutline(n) ? 'D' : 'N'))}</b></div>`;
}

// ---------- the look: fonts, ink colors, paper ----------
// Fonts built into iPhone and iPad, so nothing has to download; other systems get a close match.

export const FONTS = {
  hand:       { label: 'Noteworthy',          css: '"Noteworthy", "Segoe Print", "Comic Sans MS", cursive' },
  bradley:    { label: 'Bradley Hand',        css: '"Bradley Hand", "Segoe Script", "Brush Script MT", cursive' },
  snell:      { label: 'Snell Roundhand',     css: '"Snell Roundhand", "Apple Chancery", "Lucida Calligraphy", cursive' },
  marker:     { label: 'Marker Felt',         css: '"Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive' },
  chalk:      { label: 'Chalkboard',          css: '"Chalkboard SE", "Chalkboard", "Comic Sans MS", cursive' },
  typewriter: { label: 'American Typewriter', css: '"American Typewriter", "Courier New", Courier, monospace' },
  serif:      { label: 'Georgia',             css: 'Georgia, "Times New Roman", serif' },
  times:      { label: 'Times New Roman',     css: '"Times New Roman", Times, "Liberation Serif", serif' },
  baskerville: { label: 'Baskerville',        css: 'Baskerville, "Libre Baskerville", "Baskerville Old Face", Georgia, serif' },
  sans:       { label: 'Helvetica',           css: '-apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif' },
};
export const INKS = [
  ['#1a237e', 'Navy'], ['#1565c0', 'Blue'], ['#222222', 'Black'], ['#c62828', 'Red'],
  ['#2e7d32', 'Green'], ['#6a1b9a', 'Purple'], ['#5d4037', 'Brown'], ['#6b4226', 'Sepia'], ['#3a2f2a', 'Iron gall'],
];
export const PAPERS = {
  cream:  { label: 'Classic cream',  bg: '#fbf6e4', rule: '#a9c2e2', margin: '#e49a9a' },
  white:  { label: 'White',          bg: '#ffffff', rule: '#b4c8e6', margin: '#eba5a5' },
  yellow: { label: 'Yellow',         bg: '#fdf2a6', rule: '#8fb3d9', margin: '#d97f7f' },
  green:  { label: 'Pale green',     bg: '#e8f1de', rule: '#9cc092', margin: '#d99a8a' },
  blue:   { label: 'Pale blue',      bg: '#eaf2fb', rule: '#a3bddf', margin: '#e49a9a' },
  aged:   { label: 'Aged parchment', bg: '#ecdcb4', rule: '#b39c6e', margin: '#b8775a' },
  ...PP.SHEETS,                                       // lined, and graph paper (js/papers.js)
};
const TINTS = Object.keys(PAPERS).filter((k) => !PP.SHEETS[k]);      // (the ones that are only a color: the lines on them are yours to pick)
export const LINES = { ruled: 'Ruled', grid: 'Grid', dots: 'Dots', plain: 'Plain' };
const BASE_STYLE = { font: 'hand', size: 20, color: '#1a237e', paper: 'cream', lines: 'ruled', spacing: 'compact' };
/** How far apart the page's lines are, as a share of the font size. */
export const SPACINGS = { compact: ['Narrow', 1.4], normal: ['College', 1.55], roomy: ['Wide', 1.7] };
export const FONT_SIZES = [12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48];
const OLD_SIZES = { s: 17, m: 20, l: 24 };          // notes from version 1.1
const lineFor = (fs, sp = 'compact') => Math.max(18, Math.round(fs * (SPACINGS[sp] || SPACINGS.compact)[1]));
/** A note's lines, in pixels: on graph paper they sit on its boxes; with squares half a line wide, they're an even number. */
function lineOf(st) {
  const box = PP.GRAPH[st.paper] && PP.GRAPH[st.paper].box;
  if (box) return (PP.graphLine(box, st.size, st.spacing) / box) * PP.boxPx(box);
  const lt = lineFor(st.size, st.spacing);
  return st.paper === 'eng' || st.paper === 'field' ? lt + (lt % 2) : lt;
}

function defaultStyle() {
  try { return { ...BASE_STYLE, ...JSON.parse(localStorage.getItem('style') || '{}') }; } catch { return { ...BASE_STYLE }; }
}
function noteStyle(n) {
  const st = { ...BASE_STYLE, ...(n && n.style) };
  if (!FONTS[st.font]) st.font = BASE_STYLE.font;
  if (!PAPERS[st.paper]) st.paper = BASE_STYLE.paper;
  if (!LINES[st.lines]) st.lines = BASE_STYLE.lines;
  if (!SPACINGS[st.spacing]) st.spacing = BASE_STYLE.spacing;
  st.size = OLD_SIZES[st.size] || Math.max(10, Math.min(72, Number(st.size) || BASE_STYLE.size));
  return st;
}

/**
 * A note's style as the look shows it: { font, ink, bg, rule, margin }. In the clean looks a note that nothing was picked for
 * (as notes always began: Noteworthy, navy, cream) has the look's own font, ink and paper. `style.own` says what was picked.
 */
function shownStyle(st) {
  const own = st.own || {}, pro = LK.isPro(), plain = (k) => pro && st[k] === BASE_STYLE[k] && !own[k], pp = PAPERS[st.paper];
  const c = PP.SHEETS[st.paper] ? PP.colorsOf(st.paper, LK.look(), agedColor) : pro ? LK.paperFor(pp, plain('paper')) : { bg: agedColor(pp.bg, 'paper'), rule: agedColor(pp.rule, 'rule'), margin: agedColor(pp.margin, 'margin') };
  return { font: plain('font') ? LK.OWN_FONT : FONTS[st.font].css, ink: plain('color') ? LK.ownInk() : pro ? LK.readable(st.color) : agedColor(st.color, 'ink'), ...c, plain };
}

/** The paper a note is on. A page has its own, and the days share one; they have none until you pick it (⋯ › Paper…). */
const sheetOf = (n) => (!n || !J.isOutline(n) ? noteStyle(n || { style: defaultStyle() }).paper : J.isJournal(n) ? dayPaper() : PP.SHEETS[n.sheet] ? n.sheet : '');
const dayPaper = () => { const k = pref('dayPaper', ''); return PP.SHEETS[k] ? k : ''; };
const OUTLINE_PAPERS = Object.keys(PP.SHEETS).filter((k) => k !== 'cue' && k !== 'field');      // (those two have something beside the lines)

/** Put the note's look on the page: the font, size, ink color, paper and lines. */
function applyStyle() {
  const pane = $('#note-pane'), st = { ...noteStyle(cur || { style: defaultStyle() }) }, lines = cur && J.isOutline(cur);
  if (lines) st.paper = sheetOf(cur) || (PP.SHEETS[st.paper] ? BASE_STYLE.paper : st.paper);
  const s = shownStyle(st);
  const kind = PP.kindOf(st.paper), put = (k, v) => (v ? pane.style.setProperty(k, v) : pane.style.removeProperty(k));
  if (kind) pane.dataset.sheet = kind; else delete pane.dataset.sheet;
  pane.dataset.lines = kind === 'graph' ? 'graph' : kind ? 'ruled' : st.lines;
  put('--small', s.small); put('--band', s.band); put('--heavy', s.heavy);
  const box = kind === 'graph' ? PAPERS[st.paper].box : 0;
  put('--box', box && PP.boxPx(box) + 'px'); put('--inch', box && PP.boxPx(box) / box + 'px');
  pane.classList.toggle('inches', !!box && box < 0.5);      // (a darker line each inch, to count by)
  pane.style.setProperty('--fs', st.size + 'px');
  pane.style.setProperty('--lt', lineOf(st) + 'px');
  if (lines) paperLines();
  pane.style.setProperty('--note-font', s.font);
  pane.style.setProperty('--note-ink', s.ink);
  pane.style.setProperty('--paper', s.bg);
  pane.style.setProperty('--rule', s.rule);
  pane.style.setProperty('--margin-line', s.margin);
}

function setStyle(patch) {
  if (!cur) return;
  pushUndo();
  const own = { ...(cur.style && cur.style.own) };
  for (const k of ['font', 'color', 'paper']) if (k in patch) { if (patch[k] === null) { delete own[k]; patch = { ...patch, [k]: BASE_STYLE[k] }; } else own[k] = 1; }      // null: the look's own again
  cur.style = { ...noteStyle(cur), ...patch, own };
  setPref('style', JSON.stringify(cur.style));   // new notes get this look too
  applyStyle();
  renderBlocks();
  save();
}

// ---------- document types ----------
// Every document has a type: a built-in one or one you add. The Word / PDF export will use it.

export const TYPES = [
  { id: 'scratch', label: 'Scratch pad' },
  { id: 'agenda', label: 'Meeting agenda' },
  { id: 'meeting', label: 'Meeting minutes' },
  { id: 'standup', label: 'Daily stand-up' },
  { id: 'site', label: 'Site visit notes' },
  { id: 'note', label: 'Note' },
  { id: 'clue', label: 'Clue tracker', game: true },
  { id: 'page', label: 'Page' },                              // written as lines, like a journal day; [[Its title]] links to it
  { id: 'journal', label: 'Daily journal', hidden: true },     // a day's page: opened from 📅 Today, not ＋ New
  { id: 'email', label: 'Email', hidden: true },               // dropped on a project (js/mail.js)
  { id: 'rfi', label: 'RFI', hidden: true }, { id: 'submittal', label: 'Submittal', hidden: true }, { id: 'change', label: 'Change', hidden: true },      // in a project's logs (js/records.js)
  { id: 'checklist', label: 'Checklist', hidden: true },       // a list you reuse, run once (js/check.js)
];
const CUSTOM = 'custom:';                 // a type you added: 'custom:Punch list'
function savedTypes() {
  try { return (JSON.parse(localStorage.getItem('customTypes') || '[]') || []).filter((x) => typeof x === 'string' && x.trim()); } catch { return []; }
}
function setSavedTypes(list) { setPref('customTypes', JSON.stringify([...new Set(list)])); }
/** The types you added: the saved ones, plus any a document uses (one restored from a backup, say). */
function customTypes() {
  const set = new Set(savedTypes());
  for (const n of all) if (n.type && n.type.startsWith(CUSTOM) && n.type.length > CUSTOM.length) set.add(n.type.slice(CUSTOM.length));
  return [...set].sort((a, b) => a.localeCompare(b));
}
function allTypes() {
  return [...TYPES, ...customTypes().map((l) => ({ id: CUSTOM + l, label: l, custom: true }))];
}
function typeOf(n) {
  const id = (n && n.type) || 'note';
  const t = TYPES.find((x) => x.id === id);
  if (t) return { id, label: t.label, cls: 't-' + id };
  if (id.startsWith(CUSTOM) && id.length > CUSTOM.length) return { id, label: id.slice(CUSTOM.length), cls: 't-custom' };
  return { id: 'note', label: 'Note', cls: 't-note' };
}
const typePill = (n) => { const t = typeOf(n); return `<span class="type-pill ${t.cls}">${esc(t.label)}</span>`; };
/** Add a type by name (a name that is already a type is that type). Returns the type's id. */
function addType(label) {
  label = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  if (!label) return null;
  const b = TYPES.find((t) => t.label.toLowerCase() === label.toLowerCase());
  if (b) return b.id;
  const have = customTypes().find((l) => l.toLowerCase() === label.toLowerCase()) || label;
  setSavedTypes([...savedTypes(), have]);
  return CUSTOM + have;
}
const typeInUse = (id) => all.some((n) => typeOf(n).id === id);
function removeType(id) {
  if (id.startsWith(CUSTOM)) setSavedTypes(savedTypes().filter((x) => x !== id.slice(CUSTOM.length)));
}

// ---------- projects ----------
// A document can belong to a project (optional). Projects typed in are kept, most recent first.

function savedProjects() {
  try { return (JSON.parse(localStorage.getItem('projects') || '[]') || []).filter((x) => typeof x === 'string' && x.trim()); } catch { return []; }
}
function setSavedProjects(list) { setPref('projects', JSON.stringify([...new Set(list)])); }
/** Projects to pick from: the kept ones (most recent first), then any a document has. */
function allProjects() {
  const list = savedProjects();
  for (const n of all) if (n.project && !list.includes(n.project)) list.push(n.project);
  return list;
}
/** Keep a project (a name already kept, in any case, is that project). Returns its name. */
function rememberProject(name) {
  const p = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!p) return '';
  const have = allProjects().find((x) => x.toLowerCase() === p.toLowerCase()) || p;
  setSavedProjects([have, ...savedProjects().filter((x) => x !== have)]);
  return have;
}
const projectInUse = (p) => all.some((n) => n.project === p);
function forgetProject(p) { setSavedProjects(savedProjects().filter((x) => x !== p)); }

// ---------- meeting minutes: attendees and details ----------

const emptyMeeting = () => ({ series: '', number: 0, location: '', purpose: '', when: '', next: '', attendees: [], actions: [] });
/** An action item's status, as Procore has it: open, on hold, or closed (closed ones aren't carried to the next meeting). */
const STATUSES = { open: 'Open', hold: 'On hold', closed: 'Closed' };
/** Who came, in the minutes: marked present, absent or on the phone/Teams (or not marked yet). */
const ATTEND = { present: 'Present', absent: 'Absent', remote: 'Remote' };
const ATTEND_NEXT = { '': 'present', present: 'absent', absent: 'remote', remote: '' };
const tidy = (v) => String(v || '').replace(/\s+/g, ' ').trim();
/** Meeting minutes and agendas both have a meeting's details: who, why, where and when, and action items. */
const isMeeting = (n) => { const t = typeOf(n).id; return t === 'meeting' || t === 'agenda'; };
/** A note's meeting details, tidied: { location, purpose, when, next, attendees: [{ name, company }] }. */
function meetingOf(n) {
  const m = (n && n.meeting) || {};
  const out = {
    // a series of meetings (OAC Meeting, Weekly coordination…) of a project, numbered 1, 2, 3…
    series: tidy(m.series), number: Math.max(0, Math.floor(+m.number || 0)),
    // the section the action items sit under (its block id), 'top', or '' (under a heading like “Last week's action items”, or at the top)
    actionsAt: String(m.actionsAt || ''),
    location: String(m.location || ''), purpose: String(m.purpose || ''), when: String(m.when || ''), next: String(m.next || ''),
    attendees: (Array.isArray(m.attendees) ? m.attendees : []).filter((a) => a && a.name)
      .map((a) => ({ name: String(a.name), company: String(a.company || ''), ...(ATTEND[a.at] ? { at: a.at } : {}) })),
    // action items: { id, text, owner, due: 'YYYY-MM-DD' or '', status, done (closed), seq (its number), note (this meeting's update),
    // carried: from an earlier meeting of the series (with from: the number of the meeting it was raised in) }
    // An item keeps its id from meeting to meeting, so its history can be followed through the series.
    actions: (Array.isArray(m.actions) ? m.actions : []).filter((a) => a && typeof a === 'object').map((a) => {
      const status = STATUSES[a.status] ? a.status : a.done ? 'closed' : 'open';
      return { id: String(a.id || uid('a')), text: String(a.text || ''), owner: String(a.owner || ''),
        // the day it was raised (before there was one: the meeting's day)
        created: /^\d{4}-\d{2}-\d{2}$/.test(a.created || '') ? a.created : dayOf(m.when || (n && n.created)),
        due: tidy(a.due).slice(0, 80), status, done: status === 'closed', ...(status === 'closed' && isISODay(a.shut) ? { shut: a.shut } : {}),
        seq: Math.max(0, Math.floor(+a.seq || 0)), note: String(a.note || ''), ...(Array.isArray(a.noteFmt) && a.noteFmt.length ? { noteFmt: a.noteFmt, ...(typeof a.noteFmtOf === 'string' ? { noteFmtOf: a.noteFmtOf } : {}) } : {}),
        nextAct: String(a.nextAct || ''), nextDue: tidy(a.nextDue).slice(0, 80),
        nextOwner: String(a.nextOwner || ''),
        files: (Array.isArray(a.files) ? a.files : []).filter((f) => f && f.media).map((f) => ({ id: String(f.id || uid('f')), media: String(f.media), name: String(f.name || 'File') })),
        ...(a.carried ? { carried: true, from: Math.max(0, Math.floor(+a.from || 0)) } : {}),
        ...(a.topic ? { topic: String(a.topic), under: tidy(a.under) } : {}),      // the topic it was raised under
        ...(a.src && a.src.i ? { src: { n: String(a.src.n || ''), i: String(a.src.i) } } : {}),      // the line of a day or page it was made from
        // a follow-up of another item (a note on it that became an action item): numbered under it, 1.02.01
        ...(a.parent ? { parent: String(a.parent), pnum: String(a.pnum || ''), sub: Math.max(1, Math.floor(+a.sub || 0)) } : {}) };
    }),
    // carried items taken off this meeting: not offered again
    dropped: (Array.isArray(m.dropped) ? m.dropped : []).map(String),
  };
  // the items raised at this meeting are numbered in order (1, 2, 3; shown as 14.01, 14.02 with the meeting's number)
  let k = Math.max(0, ...out.actions.filter((a) => !a.carried && !a.parent).map((a) => a.seq));
  for (const a of out.actions) if (!a.carried && !a.parent && !a.seq) a.seq = ++k;
  return out;
}
const pad2 = (k) => String(k).padStart(2, '0');
/** The local day of a date and time, as YYYY-MM-DD ('' for none). */
function dayOf(iso) {
  const d = new Date(iso || NaN);
  return isNaN(d) ? '' : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
/** Headings the action items go under, on their own: “Last week's action items”, “Open items”, “Old business”… */
const ACTIONS_HEAD = /action items?|open items|old business|last (week|meeting)|previous meeting/i;
/** The section heading a meeting's action items sit under (a text block), or null: at the top, under the details. */
function actionsAnchor(n) {
  if (!n || !isMeeting(n) || !Array.isArray(n.blocks)) return null;
  const at = (n.meeting && n.meeting.actionsAt) || '';
  if (at === 'top') return null;
  const heads = n.blocks.filter((b) => b.type === 'text' && b.head);
  return heads.find((b) => b.id === at) || heads.find((b) => ACTIONS_HEAD.test(b.head)) || null;
}
const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const isISODay = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const isOverdue = (a) => !a.done && isISODay(a.due) && a.due < todayISO();
/** A day as 12/3/26; words (a target like “TBD”) as they are. */
const fmtDue = (d) => (!d ? '' : isISODay(d) ? new Date(d + 'T12:00').toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }) : d);
/** A target as written: a day (12/3/26, 12/3, 2026-12-03) is kept as a day, so it can go overdue; anything else as words. */
function parseTarget(v) {
  v = tidy(v).slice(0, 80);
  if (!v || isISODay(v)) return v;
  const m = v.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  if (!m) return v;
  let y = m[3] ? +m[3] : new Date().getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(y, +m[1] - 1, +m[2]);
  return d.getMonth() === +m[1] - 1 && d.getDate() === +m[2] ? dayOf(d.toISOString()) : v;
}
/** Responsible parties: one or more names, written “Paul, Jane Doe”. */
const partiesOf = (s) => String(s || '').split(/\s*[,;]\s*|\s+&\s+/).map(tidy).filter(Boolean);
const openActions = (n) => (isMeeting(n) ? meetingOf(n).actions.filter((a) => !a.done && a.text.trim()).length : 0);

// ---------- a series of meetings ----------
// Meetings of a project with the same series name (or of a project, when no series is named) are a series:
// numbered, and each meeting starts by going over the open action items of the ones before it.

/** The series a meeting is in ('' when neither its project nor a series is named). */
function seriesKey(n) {
  if (!n || !isMeeting(n)) return '';
  const p = rosterKey(n.project), s = rosterKey((n.meeting || {}).series);      // as it's kept: asked of every meeting, often
  return p || s ? p + '|' + s : '';
}
const meetingDate = (n) => String((n.meeting || {}).when || '') || n.created || '';
/** The meetings of a series, the first one first. */
function seriesMeetings(key) {
  if (!key) return [];
  return all.filter((n) => isMeeting(n) && !n.agendaOf && seriesKey(n) === key).sort(meetingOrder);
}
/** The number a meeting was given (0: none). */
const givenNo = (n) => Math.max(0, Math.floor(+(n.meeting || {}).number || 0));
function meetingOrder(a, b) {
  const x = givenNo(a), y = givenNo(b), d = meetingDate(a), e = meetingDate(b);
  return x && y && x !== y ? x - y : d < e ? -1 : d > e ? 1 : 0;
}
/** Every series: its key → its meetings, the first one first. */
function allSeries() {
  const out = new Map();
  for (const n of all) { const k = n.agendaOf ? '' : seriesKey(n); if (k) (out.get(k) || out.set(k, []).get(k)).push(n); }
  for (const l of out.values()) l.sort(meetingOrder);
  return out;
}
/** A meeting's number: the one it was given, or its place in the series. */
function meetingNo(n, list = seriesMeetings(seriesKey(n))) {
  if (givenNo(n)) return givenNo(n);
  const i = list.indexOf(n);
  return i < 0 ? 0 : i + 1;
}
/** The number the next meeting of a series gets. */
const nextNumber = (key, exceptId) => { const list = seriesMeetings(key).filter((n) => n.id !== exceptId); return list.length ? Math.max(...list.map((n) => meetingNo(n, list))) + 1 : 1; };
/** The meeting before this one in its series (for a meeting not saved yet: the last one), or null. */
function prevMeeting(n, key = seriesKey(n)) {
  const list = seriesMeetings(key), i = list.indexOf(n);
  return i > 0 ? list[i - 1] : i < 0 && list.length ? list[list.length - 1] : null;
}
/** An action item's number: the meeting it was raised in, and its place there (14.02). */
function itemNum(a, no) {
  if (a.parent && a.pnum) return `${a.pnum}.${pad2(a.sub)}`;
  const f = a.carried ? a.from : no;
  return f ? `${f}.${pad2(a.seq)}` : String(a.seq || '');
}
/** A section's topic across a series: the id it was given at its first meeting (kept from one to the next), or its heading. */
const topicOf = (b) => b.topic || b.id;
const headKey = (h) => tidy(h).toLowerCase().replace(/^\d+[.)]\s*/, '');
/** What a section holds: its text with its formatting ({ text, fmt }), and the files and photos in it (by name). */
function sectionBody(blocks, sec) {
  return joinTexts(blocks.slice(sec.start, sec.end).map((x) => {
    if (x.type !== 'text') return { text: x.type === 'file' ? '📎 ' + x.name : x.type === 'photo' ? '📷 ' + (x.desc || 'Photo') : '' };
    const text = x.text.replace(/\s+$/, '');
    return { text, fmt: cutFmt(getFmt(x), 0, text.length) };
  }).filter((x) => x.text.trim()));
}
/** A topic: the ids its sections had and the headings they went by (a section matching either is the topic). */
const topicMatch = (b) => ({ ids: new Set([topicOf(b)]), heads: new Set([headKey(b.head)]) });
/** A topic at each meeting of `list` it's in: { id, no, date, head, text, fmt, closed }. `all_` numbers the meetings. */
function topicEntries(list, match, all_ = list) {
  const out = [];
  for (const x of list) {
    const secs = sectionsOf(x.blocks);
    const sec = secs.find((y) => match.ids.has(topicOf(y.b))) || secs.find((y) => match.heads.has(headKey(y.b.head)));
    if (sec) out.push({ id: x.id, no: meetingNo(x, all_), date: meetingDate(x), head: sec.b.head, ...sectionBody(x.blocks, sec), closed: !!sec.b.closed });
  }
  return out;
}
/** What was written under a section (the same topic) at the meetings of its series before this one, the latest first. */
function sectionHistory(n, b) {
  const key = seriesKey(n);
  if (!key || !b.head) return [];
  const list = seriesMeetings(key), at = list.indexOf(n);
  return topicEntries(at < 0 ? list : list.slice(0, at), topicMatch(b), list).filter((e) => e.text || e.closed).reverse();
}
/** Every topic of a series, in the order they first came up: { name (its latest heading), match, entries }. */
function seriesTopics(list) {
  const groups = [];
  for (const x of list) for (const { b } of sectionsOf(x.blocks)) {
    const g = groups.find((t) => t.match.ids.has(topicOf(b)) || t.match.heads.has(headKey(b.head)));
    if (g) { g.match.ids.add(topicOf(b)); g.match.heads.add(headKey(b.head)); g.name = b.head; } else groups.push({ name: b.head, match: topicMatch(b) });
  }
  for (const g of groups) g.entries = topicEntries(list, g.match);
  return groups;
}
const NOTES_SHOWN = 2;     // under a heading: the notes of the last two meetings (all of them in the topic's record)
/** A topic's whole record: what was written under it at every meeting of the series, the latest first. */
async function topicLog(n, match, name) {
  const list = seriesMeetings(seriesKey(n)), es = topicEntries(list, match).reverse();
  const r = await dialog({
    title: name,
    cls: 'dlg-wide topic-dlg',
    body: `<p class="tl-sub">${esc(meetingOf(n).series || n.project || 'Series')} · every meeting, the latest first</p>
      ${es.map((e) => `<div class="tl-e${e.id === n.id ? ' on' : ''}"><div class="tp-h"><b>#${e.no}</b>${e.date ? ' · ' + esc(fmtDue(dayOf(e.date))) : ''}${e.closed ? ' · <span class="tp-closed">Closed</span>' : ''}${e.id === n.id ? ' · this meeting' : ''}<button value="open:${esc(e.id)}" class="tp-open">Open #${e.no} →</button></div>
        <div class="tp-t">${e.text ? richText(e.text, e.fmt) : '<i class="tl-none">Nothing written</i>'}</div></div>`).join('') || '<p class="ai-none">Not at any meeting yet.</p>'}`,
    buttons: [{ label: 'Close', value: 'cancel', primary: true }],
  });
  if (r.value && r.value.startsWith('open:')) location.hash = '#/n/' + r.value.slice(5);
}
/** The sections of the next meeting in a series: the last one's, but those closed, each keeping its topic. */
function nextSections(last) {
  const secs = sectionsOf(last.blocks), open = secs.filter((x) => !x.b.closed);
  const blocks = open.map((x) => ({ id: uid('b'), type: 'text', text: '', head: x.b.head, topic: topicOf(x.b), ...(x.b.hint ? { hint: x.b.hint } : {}) }));
  return { blocks, closed: secs.length - open.length };
}
/** Who's responsible for an item's next action: its own party, or the item's. */
const nextOwnerOf = (a) => partiesOf(a.nextOwner || '').join(', ') || a.owner;
/** The items of a meeting still to be dealt with, ready to carry over to the next: not closed, with their number and history. */
const underOf = (a) => (a.topic ? { topic: a.topic, under: a.under || '' } : {});
function carryFrom(prev) {
  if (!prev) return [];
  const no = meetingNo(prev), acts = meetingOf(prev).actions, open = acts.filter((a) => a.text.trim() && a.status !== 'closed');
  const out = open.map((a) => ({
    id: a.id, text: a.text, owner: a.owner, created: a.created, due: a.due, status: a.status, done: false, seq: a.seq, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [], carried: true, from: a.carried ? a.from : no, ...underOf(a),
    ...(a.parent ? { parent: a.parent, pnum: a.pnum, sub: a.sub } : {}) }));
  // an item's next action becomes its next action item: 1.02's → 1.02.01 (and 1.02.01's → 1.02.02); its notes stay its record
  const used = {}, list = seriesMeetings(seriesKey(prev));
  for (const a of open) {
    const note = tidy(a.nextAct), pid = a.parent || a.id;
    if (!note || acts.some((x) => x.parent === pid && !x.carried && tidy(x.text) === note)) continue;   // made one already
    const id = `${a.id}~${prev.id}`;
    const had = list.map((x) => meetingOf(x).actions.find((y) => y.id === id)).find(Boolean);
    const sub = had ? had.sub : Math.max(nextSub(pid, prev, id), (used[pid] || 0) + 1);
    used[pid] = Math.max(used[pid] || 0, sub);
    out.push({ id, text: a.nextAct.trim(), owner: nextOwnerOf(a), created: dayOf(meetingDate(prev)) || todayISO(), due: a.nextDue, status: 'open', done: false, seq: 0, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [],
      carried: true, from: no, ...underOf(a), parent: pid, pnum: a.parent ? a.pnum : itemNum(a, no), sub });
  }
  return out;
}
/** The number the next follow-up of an item gets, across its series (1.02.01, then 1.02.02…). */
function nextSub(pid, n, exceptId = '') {
  const key = seriesKey(n), list = key ? [...seriesMeetings(key)] : [];
  if (!list.includes(n)) list.push(n);
  let k = 0;
  for (const x of list) for (const a of meetingOf(x).actions) if (a.parent === pid && a.id !== exceptId) k = Math.max(k, a.sub);
  return k + 1;
}
/** Items in the order they're shown: each one with its follow-ups (1.02.01, 1.02.02) right under it. */
function ordered(list) {
  const ids = new Set(list.map((a) => a.id)), out = [];
  for (const a of list) if (!a.parent || !ids.has(a.parent)) { out.push(a); for (const k of list) if (k.parent === a.id) out.push(k); }
  return out;
}
/** A meeting's items: those from earlier meetings (and their follow-ups), and the new ones. */
function actionSections(acts) {
  const byId = new Map(acts.map((a) => [a.id, a]));
  const isOld = (a) => a.carried || !!(a.parent && byId.has(a.parent) && byId.get(a.parent).carried);
  return { old: ordered(acts.filter(isOld)), fresh: ordered(acts.filter((a) => !isOld(a))) };
}
/** Is it a follow-up shown under its item? */
const isKid = (a, acts) => !!(a.parent && acts.some((x) => x.id === a.parent));
/** The open items of the meeting before that this one hasn't brought in (nor taken off). */
function missingCarry(n) {
  const prev = prevMeeting(n);
  if (!prev) return [];
  const m = meetingOf(n), have = new Set([...m.actions.map((a) => a.id), ...m.dropped]);
  return carryFrom(prev).filter((a) => !have.has(a.id));
}
/** “ (Paul · target 12/15/30)” after a next action: who, if not the item's party, and by when. */
function nextWhoWhen(by, due, plain) {
  const t = [by, due ? `target ${fmtDue(due)}` : ''].filter(Boolean).join(' · ');
  return t ? ` (${plain ? t : esc(t)})` : '';
}
/** What happened to an item at the meetings of the series before this one: [{ no, date, status, note, raised }]. */
function itemHistory(id, n) {
  const list = seriesMeetings(seriesKey(n)), out = [];
  for (const x of list) {
    if (x === n) break;
    const a = meetingOf(x).actions.find((y) => y.id === id);
    if (a) out.push({ no: meetingNo(x, list), date: meetingDate(x), status: a.status, note: a.note.trim(), noteFmt: trimText(a.note, getFmt(a, 'note')).fmt, next: a.nextAct.trim(), nextDue: a.nextDue, nextBy: a.nextOwner.trim() ? nextOwnerOf(a) : '', files: a.files.map((f) => f.name), raised: !a.carried });
  }
  return out;
}
const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '');
/**
 * An item's earlier meetings, for the minutes: { any, raised: 'Raised at #12 (Nov 18)', list, before }. The list has what
 * was written on it at the last two, the latest first: { when: '#13 · 12/2/26', note, noteFmt, status, files }; `before`
 * says which older meetings have notes on it ("Earlier notes: see the minutes of #11 · 11/4/26").
 */
function pastOf(a, n) {
  const h = itemHistory(a.id, n), r = h.find((e) => e.raised);
  const said = h.filter((e) => e.note || e.status === 'hold' || e.files.length).reverse().map((e) => ({ ...e, when: meetingTag(e.no, e.date) }));
  return { any: h.length > 0, raised: r ? `Raised at #${r.no}${r.date ? ` (${shortDate(r.date)})` : ''}` : '',
    list: said.slice(0, NOTES_SHOWN), before: said.length > NOTES_SHOWN ? 'Earlier notes: see the minutes of ' + said.slice(NOTES_SHOWN).reverse().map((e) => e.when).join(', ') : '' };
}
/** A meeting, in short: "#13 · 12/2/26". */
const meetingTag = (no, date) => [no ? '#' + no : '', date ? fmtDue(dayOf(date)) : ''].filter(Boolean).join(' · ');
/** An action item's notes as HTML, with their formatting: a line each. */
const noteLines = (a) => { const t = trimText(a.note, getFmt(a, 'note')); return inlineHTML(t.text, t.fmt).replace(/\n/g, '<br>'); };
/** The series' title for a meeting: "OAC Meeting #14". */
function seriesLabel(n) {
  const m = meetingOf(n), no = meetingNo(n);
  return m.series ? `${m.series}${no ? ' #' + no : ''}` : no && seriesKey(n) ? `Meeting #${no}` : '';
}

/** The action items, as tables: those carried over from earlier meetings (reviewed first), then the new ones. `td`: inline style, for email. */
function actionTables(n, td = '', att = null) {
  if (!isMeeting(n)) return '';
  const m = meetingOf(n), no = meetingNo(n), st = td ? ` style="${td}"` : '';
  const sec = actionSections(m.actions), old = sec.old.filter((a) => a.text.trim()), now_ = sec.fresh.filter((a) => a.text.trim());
  const h = (t) => td ? `<p style="margin:14px 0 4px"><b>${t}</b></p>` : `<h2>${t}</h2>`;
  const cls = td ? ' style="border-collapse:collapse;font-size:10pt"' : ' class="ai"';
  const clip = (f) => {
    const p = att && att.paths.get(f.media);
    if (!p) return `📎 ${esc(f.name)}`;
    const i = att.files.push(p) - 1;
    return `${att.embed ? `<a class="clip" href="https://notesmith.attach/${i}" title="Open the copy kept in this PDF">📎</a>` : '📎'} <a href="${esc(fileURL(p))}">${esc(f.name)}</a>`;
  };
  const filesOf = (a) => a.files.length ? `<div class="afiles"${td ? ' style="margin-top:4px"' : ''}><i>Attached:</i><br>${a.files.map(clip).join('<br>')}</div>` : '';
  const hasNotes = (a) => a.note.trim() || a.nextAct.trim() || a.files.length;
  // each item's notes: this meeting's beside it; those of earlier meetings in a row of their own under it, by meeting
  const lines = (text, fmt) => stepLevels(linesOf(text, fmt)).filter((l) => l.text.trim()).map((l) =>
    `<p style="margin:0 0 1pt ${(l.lvl * 0.18 + (l.kind ? 0.16 : 0)).toFixed(2)}in${l.kind ? ';text-indent:-.16in' : ''}">${l.kind ? esc(l.mark) + '&nbsp; ' : ''}${l.html.trim()}</p>`).join('');
  const cap = (t, color) => `<p style="margin:0 0 2pt;font-size:8pt;color:${color}"><b>${t}</b></p>`;
  const row = (a, notes) => {
    const p = pastOf(a, n), t = trimText(a.note, getFmt(a, 'note'));
    const said = (t.text ? lines(t.text, t.fmt) : '') + (a.nextAct.trim() ? `<p style="margin:2pt 0 0"><i>Next action:</i> ${esc(a.nextAct)}${nextWhoWhen(a.nextOwner.trim() ? nextOwnerOf(a) : '', a.nextDue)}</p>` : '') + filesOf(a);
    return `<tr${isKid(a, m.actions) ? ' class="sub"' : ''}><td${st}>${esc(numTag(n) + itemNum(a, no))}</td><td${st}>${esc(a.text)}${p.raised ? `<div style="color:#666;font-size:8.5pt">${esc(p.raised)}</div>` : ''}</td><td${st}>${esc(a.owner)}</td><td${st}>${esc(fmtDue(a.created))}</td><td${st}>${esc(fmtDue(a.due))}</td><td${st}>${STATUSES[a.status]}</td>` +
      (notes ? `<td${st}>${said && p.any ? cap(`THIS MEETING ${esc(meetingTag(no, meetingDate(n)))}`, '#1f5fbf') : ''}${said || (p.any && typeOf(n).id !== 'agenda' ? '<i>No update at this meeting</i>' : '')}</td>` : '') + '</tr>' +
      (notes && p.list.length ? `<tr><td${st}></td><td colspan="6" style="${td};background:#f4f5f8;color:#444;font-size:9pt">${cap('PREVIOUS MEETINGS', '#666')}${p.list.map((e) =>
        `<p style="margin:3pt 0 1pt"><b>${esc(e.when)}</b>${e.status === 'hold' ? ' (on hold)' : ''}</p>${lines(e.note, e.noteFmt)}${e.files.length ? `<p style="margin:0">📎 ${e.files.map(esc).join(', ')}</p>` : ''}`).join('')}${p.before ? `<p style="margin:3pt 0 0"><i>${esc(p.before)}</i></p>` : ''}</td></tr>` : '');
  };
  const head = (notes) => `<tr><th${st}>#</th><th${st}>Action item</th><th${st}>Responsible party</th><th${st}>Created</th><th${st}>Target</th><th${st}>Status</th>${notes ? `<th${st}>Notes</th>` : ''}</tr>`;
  return (old.length ? h('Open items from earlier meetings') + `<table${cls}>${head(true)}${old.map((a) => row(a, true)).join('')}</table>` : '') +
    (now_.length ? h(old.length ? 'New action items' : 'Action items') + `<table${cls}>${head(now_.some(hasNotes))}${now_.map((a) => row(a, now_.some(hasNotes))).join('')}</table>` : '');
}
const actionsHTML = (n, att) => actionTables(n, '', att);
/** Where the files attached to a meeting's action items are, in the program: media id → path. */
async function actionFilePaths(n) {
  const out = new Map();
  if (!F.IN_PROGRAM || !isMeeting(n)) return out;
  for (const a of meetingOf(n).actions) for (const f of a.files) { const r = await media.load(f.media); if (r && r.path) out.set(f.media, r.path); }
  return out;
}
const personLabel = (a) => (a.company ? `${a.name} (${a.company})` : a.name);
const personKey = (a) => `${a.name}|${a.company}`.toLowerCase();
/** Everyone who was at a meeting, the most recent meetings first, but those in `except`. */
function knownPeople(except = []) {
  const seen = new Set(except.map(personKey)), out = [];
  for (const n of [...all].sort((a, b) => (b.created > a.created ? 1 : -1))) {
    for (const a of meetingOf(n).attendees) if (!seen.has(personKey(a))) { seen.add(personKey(a)); out.push(a); }
  }
  return out;
}
/** The last meeting with attendees, of this project if there is one: for "same people as last time". */
function lastMeeting(project, exceptId) {
  const ms = [...all].sort((a, b) => (b.created > a.created ? 1 : -1))
    .filter((n) => n.id !== exceptId && isMeeting(n) && !n.agendaOf && meetingOf(n).attendees.length);
  return (project && ms.find((n) => (n.project || '').toLowerCase() === project.toLowerCase())) || ms[0] || null;
}
/** The next meeting the project's last meeting set, if it's still to come: when its agenda's meeting is, to start with. */
function nextMeetingOf(project, exceptId, series = '') {
  const p = String(project || '').toLowerCase();
  if (!p && !series) return '';
  const sk = series ? rosterKey(project) + '|' + rosterKey(series) : '';
  const n = [...all].sort((a, b) => (b.created > a.created ? 1 : -1))
    .find((x) => x.id !== exceptId && isMeeting(x) && !x.agendaOf && (sk ? seriesKey(x) === sk : (x.project || '').toLowerCase() === p) && meetingOf(x).next);
  const nx = n ? meetingOf(n).next : '';
  return nx && Date.parse(nx) > Date.now() ? nx : sk ? usualNext(sk, seriesMeetings(sk).filter((x) => x.id !== exceptId)) : '';
}
function meetingHTML(n) {
  if (RL.isRecord(n)) return `<table class="m">${[...RL.facts(n, recordWords()), ...RL.history(RL.recOf(n), isMe, fmtDue).map((x, i) => [i ? '' : 'History', x])].map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  if (CK.isCheck(n)) return CK.table(CK.checkOf(n), wentTo);
  if (n.mail) return `<table class="m">${ML.mailWords(n.mail, mailDay).map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  if (!isMeeting(n)) return '';
  const m = meetingOf(n), rows = [];
  const sl = seriesLabel(n);
  if (sl) rows.push(['Meeting', esc(sl)]);
  if (m.when) rows.push(['When', esc(fmtCreated(m.when))]);
  if (m.purpose) rows.push(['Purpose', esc(m.purpose)]);
  if (m.location) rows.push(['Location', esc(m.location)]);
  if (m.attendees.length) rows.push(['Attendees', m.attendees.map((a) => esc(personLabel(a)) + (a.at ? ` — ${ATTEND[a.at]}` : '')).join('<br>')]);
  if (m.next) rows.push(['Next meeting', esc(fmtCreated(m.next))]);
  return rows.length ? `<table class="m">${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>` : '';
}

// ---------- project people ----------
// Each project keeps the people who come to its meetings (saved with the minutes), to add to the next one.

const rosterKey = (p) => String(p || '').replace(/\s+/g, ' ').trim().toLowerCase();
function loadRosters() {
  try { const r = JSON.parse(localStorage.getItem('projectPeople') || 'null'); return r && typeof r === 'object' && !Array.isArray(r) ? r : null; } catch { return null; }
}
function saveRosters(r) { setPref('projectPeople', JSON.stringify(r)); }
/** A project's people, the most recently saved first. */
function projectPeople(project) {
  const e = (loadRosters() || {})[rosterKey(project)];
  return e && Array.isArray(e.people) ? e.people.filter((a) => a && a.name).map(onRoster) : [];
}
/** One of them, as kept: `company` is what minutes show after the name; `role` and `co` are its parts; `was` is how it was written before. */
const onRoster = (a) => ({ name: String(a.name), company: String(a.company || ''), ...(a.role !== undefined || a.co !== undefined ? { role: String(a.role || ''), co: String(a.co || '') } : {}), ...(Array.isArray(a.was) && a.was.length ? { was: a.was.filter((x) => typeof x === 'string') } : {}) });
/** Someone at a meeting, as the project's directory has them now. */
function asKnown(people, a) {
  const k = personKey({ name: a.name, company: a.company || '' }), e = people.find((b) => personKey(b) === k) || people.find((b) => b.was && b.was.includes(k));
  return e ? { ...a, name: e.name, company: e.company } : a;
}
function rememberProjectPeople(project, people) {
  const k = rosterKey(project);
  if (!k || !people || !people.length) return;
  const r = loadRosters() || {};
  const had = projectPeople(project), kept = (a) => { const b = asKnown(had, onRoster(a)); return had.find((x) => personKey(x) === personKey(b)) || b; };
  const merged = [...people.map(kept), ...had].filter((a, i, list) => list.findIndex((b) => personKey(b) === personKey(a)) === i);
  r[k] = { name: String(project).replace(/\s+/g, ' ').trim(), people: merged };
  saveRosters(r);
}
function forgetProjectPerson(project, person) {
  const r = loadRosters() || {}, k = rosterKey(project);
  if (!r[k]) return;
  r[k].people = projectPeople(project).filter((a) => personKey(a) !== personKey(person));
  saveRosters(r);
}
/** The first time: each project's people, from the attendees of its meetings so far. */
function seedRosters() {
  if (loadRosters()) return;
  const r = {};
  for (const n of [...all].sort((a, b) => (a.created > b.created ? -1 : 1))) {
    if (!isMeeting(n) || !rosterKey(n.project)) continue;
    const e = r[rosterKey(n.project)] || (r[rosterKey(n.project)] = { name: n.project, people: [] });
    for (const a of meetingOf(n).attendees) if (!e.people.some((b) => personKey(b) === personKey(a))) e.people.push(a);
  }
  saveRosters(r);
}

// ---------- the model ----------

function newNote(type = 'note') {
  const t = now(), secs = templateFor(type), f = type === 'journal' ? '' : folderForNew();
  return { id: uid('n'), title: '', type, project: '', ...(f ? { folder: f } : {}), ...(type === 'page' || type === 'journal' ? { items: [J.newItem()] } : {}), created: t, updated: t, style: defaultStyle(),
    blocks: secs && secs.length ? sectionBlocks(secs) : [{ id: uid('b'), type: 'text', text: '' }] };
}

/**
 * Text blocks sit between every other block: text, X, text, Y, text. Neighbouring texts are merged,
 * except where a section starts (a text block with a heading).
 */
function normalize(blocks) {
  const out = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (b.type === 'text') {
      if (last && last.type === 'text' && !b.head) {
        const j = joinTexts([last, b].filter((x) => x.text).map((x) => ({ text: x.text, fmt: getFmt(x) })));
        if (last.side || b.side) PP.setSide(last, b.text ? PP.join(last.side, last.text, b.side) : PP.sideOf(last));
        last.text = j.text;
        setFmt(last, j.fmt);
      }
      else out.push(b);
    } else {
      if (!last || last.type !== 'text') out.push({ id: uid('b'), type: 'text', text: '' });
      out.push(b);
    }
  }
  if (!out.length || out[out.length - 1].type !== 'text') out.push({ id: uid('b'), type: 'text', text: '' });
  return out;
}

const blockById = (id) => cur && cur.blocks.find((b) => b.id === id);

// ---------- sections: headings to write under ----------
// A document can be laid out in sections: a heading on a line of the page, with room to write below it.
// Site visit notes and stand-ups start with their own. Any document can have sections added, and its
// sections can become the ones every new document of its type starts with.

const TEMPLATES = {
  site: [['Weather', 'Conditions and temperature'], ['On site', 'Trades and head counts'], ['Work in place', 'What’s being built, and where'],
    ['Issues', 'Problems, deficiencies, questions'], ['Safety', 'Hazards, and what was seen'], ['Follow-up', 'What happens next, and who does it']],
  standup: [['Yesterday', 'What got done'], ['Today', 'What’s planned'], ['Blockers', 'What’s in the way, and who can help']],
  agenda: [['Safety', 'Incidents, observations, what’s coming up'], ['Schedule', 'Progress, the look-ahead, milestones'],
    ['RFIs', 'Open questions, answers due'], ['Submittals', 'What’s out for review, what’s late'], ['Change orders', 'Pending and approved'],
    ['Open items', 'From the last meeting'], ['New business', 'Anything else']],
};
function savedTemplates() { try { return JSON.parse(pref('templates', '{}')) || {}; } catch { return {}; } }
/** The sections a new document of this type starts with: [[heading, hint]], or null. */
function templateFor(type) { const t = savedTemplates(); return Array.isArray(t[type]) ? t[type] : TEMPLATES[type] || null; }
function sectionBlocks(list) {
  return list.filter((x) => x && String(x[0] || '').trim()).map(([head, hint]) => ({ id: uid('b'), type: 'text', text: '', head: String(head), ...(hint ? { hint: String(hint) } : {}) }));
}
/** The sections: each starts at a text block with a heading and runs up to the next one ([start, end) in blocks). */
function sectionsOf(blocks) {
  const out = [];
  blocks.forEach((b, i) => { if (b.type === 'text' && b.head) out.push({ b, start: i, end: blocks.length }); });
  out.forEach((s, k) => { if (k + 1 < out.length) s.end = out[k + 1].start; });
  return out;
}
/** The sections nothing has been written in (left out of the export and the copy). */
function emptySections(blocks) {
  return new Set(sectionsOf(blocks).filter((s) => blocks.slice(s.start, s.end).every((x) => x.type === 'text' && !x.text.trim())).map((s) => s.b.id));
}

/** The first line of a document's text, if it has any. */
function autoTitle(n) {
  const t = n.blocks.find((b) => b.type === 'text' && b.text.trim());
  return t ? plainLine(t.text.trim().split('\n')[0]).slice(0, 80) : '';
}
function noteTitle(n) {
  if (J.isJournal(n)) return J.dayLabel(n.day);
  if (J.isPage(n)) return (n.title || '').trim() || 'Untitled page';
  if (RL.isRecord(n)) return [RL.label(n), (n.title || '').trim() || autoTitle(n)].filter(Boolean).join(' · ');
  if (n.title && n.title.trim()) return n.title.trim();
  const t = autoTitle(n);
  if (t) return t;
  if (n.blocks.some((b) => b.type === 'ink')) return 'Handwritten note';
  if (n.blocks.some((b) => b.type === 'photo')) return 'Photo note';
  if (n.blocks.some((b) => b.type === 'file')) return 'Files';
  return typeOf(n).id === 'note' ? 'New note' : typeOf(n).label;   // an empty scratch pad is "Scratch pad"
}
const plainLine = (s) => s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

function snippet(n) {
  if (CK.isCheck(n)) { const c = CK.checkOf(n), t = CK.tally(c.items); return [t.text, ...c.items.filter((x) => x.st === 'bad').map((x) => `✕ ${x.text}`)].join(' · ').slice(0, 160); }
  if (J.isOutline(n)) return J.journalLines(n).map((l) => lineText(l.trim().replace(/^- /, ''))).join(' · ').slice(0, 160);
  const parts = [];
  let skip = !(n.title && n.title.trim());
  for (const b of n.blocks) {
    if (b.type === 'text' && b.text.trim()) {
      let lines = b.text.split('\n').map(plainLine).filter(Boolean);
      if (skip) { lines = lines.slice(1); skip = false; }
      if (b.head && lines.length) lines[0] = `${b.head}: ${lines[0]}`;
      parts.push(...lines);
    } else if (b.type === 'photo' && b.desc) parts.push('📷 ' + b.desc);
    else if (b.type === 'file') parts.push('📎 ' + b.name);
    else if (b.type === 'ink') parts.push('✍︎ ' + (b.recognized || 'Handwriting'));
    if (parts.join(' ').length > 160) break;
  }
  return parts.join(' · ').slice(0, 160);
}

function searchText(n) {
  const m = meetingOf(n);
  const r = RL.isRecord(n) ? RL.recOf(n) : null;
  return [n.title, typeOf(n).label, ...(r ? [RL.label(n), r.ref, r.result, ...r.moves.map((x) => x.who), r.from ? r.from.label : ''] : []), ...(n.mail ? ML.mailWords(n.mail, mailDay).map(([, v]) => v) : []), n.project || '', (n.folder || '').replace(/\//g, ' '), m.location, m.purpose, ...m.attendees.map(personLabel),
    ...m.actions.map((a) => `${a.text} ${a.owner}`),
    ...(n.clue ? clueTexts(n.clue) : []), ...(CK.isCheck(n) ? CK.checkOf(n).items.map((x) => `${x.text} ${x.note || ''}`) : []),
    ...(J.isOutline(n) ? J.journalLines(n) : []), ...(n.blocks || []).flatMap((b) => [b.sideHead || '', ...PP.sideOf(b)]), ...(n.said ? Object.values(n.said).flatMap((s) => [...(s.words || []).map((w) => w[1]), ...Object.values(s.names || {})]) : []),
    ...n.blocks.map((b) => b.type === 'text' ? b.text : b.type === 'ink' ? b.recognized || '' : `${b.desc || ''} ${b.name || ''}`)]
    .join('\n').replace(/ /g, ' ').toLowerCase();
}

// ---------- saving and undo ----------

function snapshot() { return JSON.stringify({ title: cur.title, type: cur.type, project: cur.project, created: cur.created, meeting: cur.meeting, clue: cur.clue, style: cur.style, blocks: cur.blocks, items: cur.items, rec: cur.rec, check: cur.check }); }

/** Remember the note before a change. Typing within 1.2 s of the last change is one step. */
function pushUndo(coalesce = false) {
  if (!cur) return;
  if (!$('#toast').hidden && $('#toast').act === undo) $('#toast').hidden = true;          // (“Recording deleted · Undo”: from here on, it would undo this instead)
  const t = Date.now();
  if (coalesce && t - hist.lastT < 1200 && hist.undo.length) { hist.lastT = t; return; }
  hist.undo.push(snapshot());
  if (hist.undo.length > 200) hist.undo.shift();
  hist.redo = [];
  hist.lastT = coalesce ? t : 0;
  syncUndo();
}
function restore(snap) {
  const s = JSON.parse(snap), sc = $('#note-scroll'), top = sc.scrollTop;   // the page stays where it is
  cur.title = s.title;
  cur.type = s.type;
  cur.project = s.project || '';
  cur.meeting = s.meeting;
  cur.clue = s.clue;
  if (s.rec) cur.rec = s.rec; else delete cur.rec;
  if (s.check) cur.check = s.check; else delete cur.check;
  if (s.created) cur.created = s.created;
  cur.style = s.style;
  cur.blocks = s.blocks;
  if (s.items) cur.items = s.items;
  $('#note-title').value = cur.title;
  renderInfo();
  applyStyle();
  renderBlocks();
  syncStylePanel();
  sc.scrollTop = top;
  requestAnimationFrame(() => { sc.scrollTop = top; });
  save();
}
function undo() {
  if (hist.undo.length <= (run ? run.base : 0)) return;      // (a meeting that's run doesn't go back to being the agenda)
  hist.redo.push(snapshot());
  restore(hist.undo.pop());
  hist.lastT = 0;
  syncUndo();
}
function redo() {
  if (!hist.redo.length) return;
  hist.undo.push(snapshot());
  restore(hist.redo.pop());
  hist.lastT = 0;
  syncUndo();
}
function syncUndo() {
  $('#undo').disabled = hist.undo.length <= (run ? run.base : 0);
  $('#redo').disabled = !hist.redo.length;
}

function save() {
  if (!cur) return;
  cur.updated = now();
  delete cur.early;
  keepMoments();
  if (!saveT) saveT0 = Date.now();
  clearTimeout(saveT);
  const n = cur;
  saveT = setTimeout(() => flush(n), Date.now() - saveT0 > 2500 ? 0 : 400);          // (at a pause, and every few seconds while there isn't one)
  clearTimeout(listT);
  listT = setTimeout(renderList, 1500);
  if (J.isOutline(n)) syncSoon();
}
function flush(n = cur) {
  clearTimeout(saveT);
  saveT = null;
  if (!n) return Promise.resolve();
  askPersist();
  if (isMeeting(n) && !n.early) { const k = seriesKey(n), x = k && all.find((y) => y.early && y !== n && seriesKey(y) === k); if (x) freshen(x); }
  return noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
}
addEventListener('pagehide', () => saveT && flush());
document.addEventListener('visibilitychange', () => { if (document.hidden && saveT) flush(); });

// ---------- the list ----------

const attendeeCount = (n) => {
  const k = isMeeting(n) ? meetingOf(n).attendees.length : 0, o = openActions(n);
  return (k ? ` · ${k} attendee${k > 1 ? 's' : ''}` : '') + (o ? ` · ${o} open action item${o > 1 ? 's' : ''}` : '');
};
const fmtCreated = (iso) => new Date(iso).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const SORTS = [
  { id: 'created', label: 'Date created', menu: 'Date created (newest first)' },
  { id: 'created-asc', label: 'Oldest first', menu: 'Date created (oldest first)' },
  { id: 'edited', label: 'Last edited', menu: 'Last edited' },
  { id: 'title', label: 'Title', menu: 'Title (A–Z)' },
  { id: 'type', label: 'Type', menu: 'Type' },
  { id: 'project', label: 'Project', menu: 'Project' },
];
/** A project's documents are on its page only (the default), or in the list as well. Searching finds them either way. */
const projApart = () => pref('projDocs', 'apart') !== 'list';
/** The project a document is kept with: its own; a page's, by its title; a kept agenda goes with its minutes (one whose minutes are gone stays in the list). '' for none. */
function projectOf(n) {
  if (!n || J.isJournal(n)) return '';
  if (n.agendaOf) return projectOf(all.find((x) => x.id === n.agendaOf && !x.agendaOf));
  return n.project || (J.isPage(n) ? projectNamed(n.title) : '');
}
const sortMode = () => SORTS.find((x) => x.id === pref('sort', 'created') && !(x.id === 'project' && projApart())) || SORTS[0];
function syncSortLabel() { $('#sort-label').textContent = sortMode().label; }

const newestFirst = (a, b) => (b.created > a.created ? 1 : b.created < a.created ? -1 : 0);
const typeRank = (n) => { const i = TYPES.findIndex((t) => t.id === typeOf(n).id); return i < 0 ? TYPES.length : i; };
const SORT_BY = {
  created: newestFirst,
  'created-asc': (a, b) => -newestFirst(a, b),
  edited: (a, b) => (b.updated > a.updated ? 1 : b.updated < a.updated ? -1 : 0),
  title: (a, b) => noteTitle(a).localeCompare(noteTitle(b), undefined, { numeric: true, sensitivity: 'base' }) || newestFirst(a, b),
  type: (a, b) => typeRank(a) - typeRank(b) || typeOf(a).label.localeCompare(typeOf(b).label) || newestFirst(a, b),
  project: (a, b) => (a.project ? 0 : 1) - (b.project ? 0 : 1) ||
    (a.project || '').localeCompare(b.project || '', undefined, { sensitivity: 'base' }) || newestFirst(a, b),
};
const GROUP_BY = { type: (n) => typeOf(n).label, project: (n) => n.project || 'No project' };

// The list shows documents in detail: a line each, in columns (name, open action items, date), the meetings of a series
// together under its name, and a kept agenda under its minutes. Or as cards, small pages with a few of their words.
const listDetails = () => pref('listView', 'details') !== 'cards';
function foldedSeries() { try { const l = JSON.parse(pref('listFold', '[]')); return new Set(Array.isArray(l) ? l : []); } catch { return new Set(); } }
/** A title in three: what's said already beside it (its series, its project, its number), what tells it apart, and its number if it's at the end. */
function splitTitle(title, said, no = 0) {
  let at = 0;
  const left = said.map(tidy).filter(Boolean).sort((a, b) => b.length - a.length);
  for (let k = 0; k < left.length;) {
    const rest = title.slice(at), s = left[k];
    if (rest.toLowerCase().startsWith(s.toLowerCase()) && !/^[\p{L}\p{N}]/u.test(rest.slice(s.length))) {
      at += s.length + /^[\s\-–—:·,|]*/.exec(rest.slice(s.length))[0].length;
      left.splice(k, 1); k = 0;
    } else k++;
  }
  const lead = no ? new RegExp(`^(?:#|no\\.? ?)0*${no}(?!\\d)[\\s\\-–—:·,|]*`, 'i').exec(title.slice(at)) : null;
  if (lead) at += lead[0].length;
  const m = no ? new RegExp(`[\\s\\-–—:·,|]*(?:#|no\\.? ?)?0*${no}$`, 'i').exec(title.slice(at)) : null;
  return [title.slice(0, at), m ? title.slice(at, at + m.index) : title.slice(at), m ? title.slice(at + m.index) : ''];
}
const SHORT_TYPES = { meeting: 'Minutes', agenda: 'Agenda', site: 'Site visit' };
function detailRows(shown, { mode, words, inFolders, drag }) {
  if (!shown.length) return '';
  const group = GROUP_BY[mode], edited = mode === 'edited', ids = new Set(shown.map((n) => n.id)), fold = foldedSeries();
  // days in a column: Dec 30, or 12/30/25 for another year's (one of each to write them all with: making them is slow)
  const near = new Intl.DateTimeFormat([], { month: 'short', day: 'numeric' }), far = new Intl.DateTimeFormat([], { month: 'numeric', day: 'numeric', year: '2-digit' }), full = new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short' }), year = new Date().getFullYear();
  const say = (iso, f) => { const d = new Date(iso || NaN); return isNaN(d) ? '' : (f || (d.getFullYear() === year ? near : far)).format(d); };
  const vh = (t) => (t ? `<span class="vh">${esc(t)}</span>` : '');
  const row = (n, { no = 0, said = [], kept = false } = {}) => {
    const t = typeOf(n), title = noteTitle(n), m = isMeeting(n) ? meetingOf(n) : null, when = edited ? n.updated : m ? m.when || n.created : n.created;
    const items = m ? m.actions.filter((a) => !a.done && a.text.trim()).length : 0, open = n.agendaOf ? 0 : items, who = m ? m.attendees.length : 0;
    const has = n.blocks || [], photos = has.filter((b) => b.type === 'photo').length, files = has.filter((b) => b.type === 'file').length;
    const proj = n.project && mode !== 'project' && !no ? n.project : '';
    let [pre, mid, post] = no ? splitTitle(title, said, no) : splitTitle(title, [n.project]);
    if (!no && (!mid || !n.project)) [pre, mid] = ['', title];
    const pill = `<span class="type-pill ${t.cls}">${esc(SHORT_TYPES[t.id] || t.label)}</span>${n.agendaOf ? '<span class="ni-kept">as it was</span>' : ''}`;
    const extra = `${photos ? ` · ${photos} photo${photos > 1 ? 's' : ''}` : ''}${files ? ` · ${files} file${files > 1 ? 's' : ''}` : ''}`;
    const tip = `${title}\n${t.label}${n.project ? ' · ' + n.project : ''}${n.folder ? ' · 📁 ' + folderLabel(n.folder) : ''}\n${m && m.when ? `Meeting: ${say(m.when, full)}\n` : ''}Created ${say(n.created, full)}${extra}${who ? ` · ${who} attendee${who > 1 ? 's' : ''}` : ''}${items ? ` · ${items} open action item${items > 1 ? 's' : ''}` : ''}`;
    const name = `<b>${vh(pre)}${esc(mid)}${vh(post)}</b>`;
    return `<li class="nd-li${no ? ' nd-in' : ''}${kept ? ' nd-kept' : ''}"><button type="button" class="note-item nd ${cur && cur.id === n.id ? 'current' : ''}" data-id="${esc(n.id)}"${drag} title="${esc(tip)}">
      ${kept ? `<span class="nd-tree" aria-hidden="true">↳</span><span class="nd-line">${pill}<b>${vh(title)}</b></span>`
        : no && !mid.trim() ? `<span class="nd-no" aria-hidden="true">#${no}</span><span class="nd-line">${pill}${name}</span>`
        : `${no ? `<span class="nd-no" aria-hidden="true">#${no}</span>` : ''}<span class="nd-name">${name}<span class="nd-sub">${pill}${proj ? `<span class="ni-project">${esc(proj)}</span>` : ''}${n.folder && !inFolders ? `<span class="ni-folder">📁 ${esc(folderLabel(n.folder))}</span>` : ''}<span class="ni-meta">${esc((extra + clueMeta(n)).replace(/^ · /, ''))}</span></span></span>`}
      <span class="nd-open">${open ? `<span aria-label="${open} open action item${open > 1 ? 's' : ''}">${open}</span>` : ''}</span><span class="nd-date">${kept ? '' : esc(say(when))}</span></button></li>`;
  };
  // the meetings of a series, together where its first one comes; a kept agenda, under its minutes
  const series = new Map(), together = !words.length && mode !== 'type';
  if (together) for (const n of shown) { const k = n.agendaOf ? '' : seriesKey(n); if (k) (series.get(k) || series.set(k, []).get(k)).push(n); }
  const copies = new Map(together ? shown.filter((n) => n.agendaOf).map((n) => [n.agendaOf, n]) : []), whole = together ? allSeries() : null;
  const under = (n) => (copies.has(n.id) ? row(copies.get(n.id), { kept: true }) : '');
  const done = new Set();
  let last = null;
  const arrow = (on, up) => (on ? `<span aria-hidden="true">${up ? '▲' : '▼'}</span>` : ''), byDate = mode === 'created' || mode === 'created-asc';
  return `<li class="nd-head"><button type="button" class="nd-h-name" data-sort="title" title="Sort by title">Name ${arrow(mode === 'title', true)}</button><span class="nd-open" title="Open action items">Open</span><button type="button" class="nd-date" data-sort="${mode === 'created' ? 'created-asc' : 'created'}" title="Sort by date">${edited ? 'Edited' : 'Date'} ${arrow(byDate || edited, mode === 'created-asc')}</button></li>` + shown.map((n) => {
    let head = '';
    if (group && group(n) !== last) { last = group(n); head = `<li class="group-head">${esc(last)}</li>`; }
    if (together && n.agendaOf && ids.has(n.agendaOf)) return head;          // shown under its minutes
    const key = n.agendaOf ? '' : seriesKey(n), ms = series.get(key);
    if (!ms || ms.length < 2) return head + row(n) + under(n);
    if (done.has(key)) return head;
    done.add(key);
    const list = whole.get(key), nos = new Map(ms.map((x) => [x.id, meetingNo(x, list)])), up = mode === 'created-asc' || mode === 'title';
    if (!edited) ms.sort((a, b) => (up ? 1 : -1) * (nos.get(a.id) - nos.get(b.id)));
    const sn = meetingOf(ms[0]).series, p = n.project, name = !sn ? `${p} · Meetings` : p && mode !== 'project' && !sn.toLowerCase().includes(p.toLowerCase()) ? `${p} · ${sn}` : sn, shut = fold.has(key);
    return head + `<li class="nd-series"><button type="button" class="nd-fold" data-series="${esc(key)}" aria-expanded="${!shut}"><span class="nd-arrow" aria-hidden="true">${shut ? '▸' : '▾'}</span><span class="nd-sname">${esc(name)}</span><span class="nd-count">${ms.length} meetings</span></button></li>` +
      ms.filter((x) => !shut || (cur && (cur.id === x.id || cur.agendaOf === x.id))).map((x) => row(x, { no: nos.get(x.id), said: [sn, p] }) + under(x)).join('');
  }).join('');
}

function renderList() {
  const q = $('#search').value.trim().toLowerCase();
  const mode = sortMode().id, group = GROUP_BY[mode];
  all.sort(SORT_BY[mode]);
  const words = q.split(/\s+/).filter(Boolean);
  const folders = allFolders(), flat = flatList();
  if (here && !folders.includes(here)) here = '';
  const inFolders = !words.length && !flat;            // looking in a folder (not searching, not every folder at once)
  const away = new Set(!words.length && projApart() ? all.filter((n) => !RL.isRecord(n) && projectOf(n)) : []);       // on their project's page
  const shown = all.filter((n) => (words.length ? words.every((w) => searchText(n).includes(w)) : !J.isJournal(n) && !RL.isRecord(n) && !away.has(n) && (flat || (n.folder || '') === here)));
  const ul = $('#note-list'), details = listDetails();
  ul.classList.toggle('details', details);
  renderFolderBar(inFolders && (here || folders.length));
  const counts = new Map();
  if (inFolders) for (const n of all) if (n.folder && !J.isJournal(n) && !away.has(n)) for (const f of folders) if (within(n.folder, f)) counts.set(f, (counts.get(f) || 0) + 1);
  const subs = inFolders ? folders.filter((f) => parentOf(f) === here) : [];
  const drag = IS_DESKTOP ? ' draggable="true"' : '';
  let lastGroup = null;
  ul.innerHTML = findRow(words) + projectList(words, inFolders) + companyList(words) + subs.map((f) => `<li class="folder-row"><div class="folder-item" data-folder="${esc(f)}">
      <button type="button" class="fo-open" aria-label="Folder ${esc(leafOf(f))}"><span class="fo-icon" aria-hidden="true">📁</span><b>${esc(leafOf(f))}</b><span class="fo-count">${counts.get(f) || ''}</span></button>
      <button type="button" class="fo-more" aria-label="Folder ${esc(leafOf(f))}: more" aria-haspopup="menu">⋯</button></div></li>`).join('') +
    (details ? detailRows(shown, { mode, words, inFolders, drag }) : shown.map((n) => {
    let head = '';
    if (group && group(n) !== lastGroup) { lastGroup = group(n); head = `<li class="group-head">${esc(lastGroup)}</li>`; }
    const p = n.blocks.find((b) => b.type === 'photo');
    const photos = n.blocks.filter((b) => b.type === 'photo').length, files = n.blocks.filter((b) => b.type === 'file').length;
    const s = shownStyle(noteStyle(n));
    return head + `<li><button type="button" class="note-item ${cur && cur.id === n.id ? 'current' : ''}" data-id="${esc(n.id)}"${drag}
      style="--card:${s.bg};--card-rule:${s.rule};--card-margin:${s.margin}">
      <span class="ni-text"><span class="ni-top">${typePill(n)}${n.agendaOf ? '<span class="ni-kept">as it was</span>' : ''}</span>
      <b style="font-family:${esc(s.font)};color:${esc(s.ink)}">${esc(noteTitle(n))}</b>
      ${n.project ? `<span class="ni-project">${esc(n.project)}</span>` : ''}
      ${n.folder && !inFolders ? `<span class="ni-folder">📁 ${esc(folderLabel(n.folder))}</span>` : ''}
      <span class="ni-meta">${esc(fmtCreated(n.created))}${photos ? ` · ${photos} photo${photos > 1 ? 's' : ''}` : ''}${files ? ` · ${files} file${files > 1 ? 's' : ''}` : ''}${attendeeCount(n)}${clueMeta(n)}</span>
      <span class="ni-snip">${esc(snippet(n))}</span></span>
      ${p ? `<img class="ni-thumb" alt="" data-media="${esc(p.media)}">` : ''}
    </button></li>`;
  }).join(''));
  const docs = all.filter((n) => !J.isJournal(n) && !RL.isRecord(n)).length;      // the journal's days are kept apart (📅 Today), but found by search
  $('#list-empty').hidden = docs > 0 || !!words.length || !!here || subs.length > 0;
  const count = $('#note-count'), k = inFolders && folders.length ? shown.length : docs - away.size;
  count.textContent = words.length ? `${shown.length} found` : k ? `${k} document${k === 1 ? '' : 's'}` : '';
  if (curProject) drawProject();
  if (atMeetings) drawMeetings();
  if (atPages) drawPages();
  if (curCompany !== null) drawCompany();
  if (briefKey) drawBrief();
  const fb = $('#folder-bar');                    // with folders, the count goes on their row (the tools row is full)
  if (!fb.hidden) fb.insertAdjacentHTML('beforeend', `<span class="fb-count">${esc(count.textContent)}</span>`);
  count.hidden = !fb.hidden;
  if (words.length && !shown.length) ul.innerHTML = findRow(words) + projectList(words, inFolders) + companyList(words) + `<li class="no-match">No notes match “${esc(q)}”.</li>`;
  else if (away.size && !shown.length && !subs.length) {
    const its = [...new Set([...away].filter((n) => !here || (n.folder && within(n.folder, here))).map(projectOf))];
    ul.insertAdjacentHTML('beforeend', `<li class="no-match">${!here || its.length ? `Your documents are in ${here && its.length === 1 ? `the project ${esc(its[0])}` : 'their projects'}${here ? '' : ', above'}.` : 'Nothing filed here yet.'}</li>`);
  } else if (inFolders && here && !shown.length && !subs.length) {
    ul.innerHTML = `<li class="no-match">Nothing filed here yet. ${IS_DESKTOP ? 'Drag documents onto the folder, or use' : 'Use'} ⋯ › Move to folder on a document, or ＋ New to start one here.</li>`;
  }
  for (const img of $$('img[data-media]', ul)) {
    media.load(img.dataset.media).then(ensureThumb).then(() => { img.src = media.thumbUrl(img.dataset.media) || ''; });
  }
}

/** Searching the list: a row that shows the very lines. */
const findRow = (words) => (words.join('').length < 2 ? '' : `<li class="find-row"><button type="button" data-find-lines><span aria-hidden="true">🔍</span><span>See the lines with “${esc($('#search').value.trim())}”</span><i aria-hidden="true">›</i></button></li>`);
$('#search').addEventListener('input', renderList);
$('#search').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.value.trim()) { e.preventDefault(); quickSearch(e.target.value.trim()); } });
$('#sort-btn').addEventListener('click', async (e) => {
  const m = sortMode().id;
  const v = await menu(e.currentTarget, [{ note: 'Sort by' }, ...SORTS.filter((x) => x.id !== 'project' || !projApart()).map((x) => ({ label: x.menu, value: 'sort:' + x.id, checked: x.id === m })),
    ...(allFolders().length ? ['-', { label: 'Every folder’s documents together', value: 'flat', checked: flatList() }] : []),
    '-', { label: 'Projects’ documents here too', value: 'projdocs', checked: !projApart() },
    '-', { note: 'Show as' }, { label: 'Details: a line each, by series', value: 'view:details', checked: listDetails() }, { label: 'Cards', value: 'view:cards', checked: !listDetails() }]);
  if (!v) return;
  if (v === 'projdocs') { setPref('projDocs', projApart() ? 'list' : 'apart'); syncSortLabel(); if (cur) renderInfo(); renderList(); $('#note-list').scrollTop = 0; return; }
  if (v === 'flat') { setPref('flatList', flatList() ? 'off' : 'on'); renderList(); $('#note-list').scrollTop = 0; return; }
  if (v.startsWith('view:')) { setPref('listView', v.slice(5)); renderList(); $('#note-list').scrollTop = 0; return; }
  sortBy(v.slice(5));
});
function sortBy(id) {
  setPref('sort', id);
  syncSortLabel();
  renderList();
  $('#note-list').scrollTop = 0;
}
$('#note-list').addEventListener('click', (e) => {
  const fo = e.target.closest('.folder-item');
  if (fo) { if (e.target.closest('.fo-more')) folderMenu(e.target.closest('.fo-more'), fo.dataset.folder); else goFolder(fo.dataset.folder); return; }
  const by = e.target.closest('[data-sort]'), se = e.target.closest('[data-series]'), pr = e.target.closest('[data-open-project]'), ps = e.target.closest('[data-projects]');
  if (pr) return goProject(pr.dataset.openProject);
  if (e.target.closest('[data-find-lines]')) return quickSearch($('#search').value.trim());
  const co = e.target.closest('[data-open-company]');
  if (co) return goCompany(co.dataset.openCompany);
  if (ps) {           // the projects: folded away, or all of them
    if (ps.dataset.projects === 'add') return addProject();
    if (ps.dataset.projects === 'all') allProjs = true; else setPref('projFold', pref('projFold', 'off') === 'on' ? 'off' : 'on');
    renderList();
    const h = $('#note-list [data-projects="fold"]');
    if (h) h.focus({ preventScroll: true });
    return;
  }
  if (by) { sortBy(by.dataset.sort); return; }
  if (se) {           // a series: folded to its name, or not
    const f = foldedSeries(), k = se.dataset.series;
    if (!f.delete(k)) f.add(k);
    setPref('listFold', JSON.stringify([...f].slice(-200)));
    renderList();
    const again = $(`#note-list [data-series="${CSS.escape(k)}"]`);
    if (again) again.focus({ preventScroll: true });
    return;
  }
  const b = e.target.closest('.note-item');
  if (b) location.hash = '#/n/' + b.dataset.id;
});

// ---------- folders ----------
// A document can be filed in a folder: n.folder = 'Projects/NHSQ' (folders inside folders, '/' between).
// Folders made are kept (empty ones too); a document's folder is always there. The list shows the folder
// you're in: its folders, then its documents. Search looks in every folder.

const folderCmp = (a, b) => {
  const x = a.split('/'), y = b.split('/');
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const c = x[i].localeCompare(y[i], undefined, { numeric: true, sensitivity: 'base' });
    if (c) return c;
  }
  return x.length - y.length;
};
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const leafOf = (p) => p.slice(p.lastIndexOf('/') + 1);
const within = (f, p) => f === p || f.startsWith(p + '/');
const folderLabel = (p) => p.split('/').join(' › ');
/** "Projects / NHSQ" typed: folders inside folders. Each name cleaned up; '' if there's nothing. */
const cleanFolderPath = (s) => String(s || '').split(/[\/\\]/).map((x) => x.replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean).join('/');
function savedFolders() {
  try { return (JSON.parse(localStorage.getItem('folders') || '[]') || []).filter((x) => typeof x === 'string' && cleanFolderPath(x) === x); } catch { return []; }
}
function setSavedFolders(list) { setPref('folders', JSON.stringify([...new Set(list)].sort(folderCmp))); }
/** Every folder: the kept ones, the ones documents are in, and the folders they're inside. */
function allFolders() {
  const set = new Set();
  const add = (p) => { while (p) { set.add(p); p = parentOf(p); } };
  savedFolders().forEach(add);
  for (const n of all) if (n.folder && !J.isJournal(n)) add(n.folder);
  return [...set].sort(folderCmp);
}
/** A folder by its path, matching one there already in any case. */
function sameFolder(path) {
  const l = path.toLowerCase();
  return allFolders().find((f) => f.toLowerCase() === l) || path;
}
let here = pref('folder', '');          // the folder the list shows ('' = the top)
const flatList = () => pref('flatList', 'off') === 'on';
const folderForNew = () => (flatList() || $('#search').value.trim() ? '' : here);
function goFolder(p) {
  here = p || '';
  setPref('folder', here);
  if ($('#search').value) $('#search').value = '';
  renderList();
  $('#note-list').scrollTop = 0;
}

function renderFolderBar(show) {
  const bar = $('#folder-bar');
  bar.hidden = !show;
  if (!show) { bar.innerHTML = ''; return; }
  const parts = here ? here.split('/') : [];
  bar.innerHTML = `<button type="button" class="fb-crumb ${here ? '' : 'fb-here'}" data-folder="">📁 All</button>` +
    parts.map((x, i) => `<span class="fb-sep" aria-hidden="true">›</span><button type="button" class="fb-crumb ${i === parts.length - 1 ? 'fb-here' : ''}" data-folder="${esc(parts.slice(0, i + 1).join('/'))}">${esc(x)}</button>`).join('');
}
$('#folder-bar').addEventListener('click', (e) => { const c = e.target.closest('.fb-crumb'); if (c) goFolder(c.dataset.folder); });

async function askFolderName(title, value = '', hint = '') {
  const r = await dialog({
    title,
    body: `<input name="folder" class="info-input" placeholder="e.g. NHSQ" autocomplete="off" value="${esc(value)}">${hint ? `<p class="dlg-hint">${esc(hint)}</p>` : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: value ? 'Rename' : 'Create', value: 'ok', primary: true }],
    onOpen: (d) => {
      const i = d.querySelector('input');
      i.focus(); i.select();
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
    },
  });
  return r.value === 'ok' ? cleanFolderPath(r.form.elements.namedItem('folder').value) : '';
}
/** Make a folder (inside `parent`). Returns its path, or '' if none was made. */
async function newFolder(parent = here) {
  const name = await askFolderName(parent ? `New folder in “${leafOf(parent)}”` : 'New folder', '', 'A “/” makes a folder inside a folder: Projects / NHSQ');
  if (!name) return '';
  const p = sameFolder(parent ? parent + '/' + name : name);
  setSavedFolders([...savedFolders(), p]);
  renderList();
  return p;
}
/** File documents in a folder ('' = no folder). Undo puts them back. */
function moveNotes(list, folder, say = true) {
  const before = list.map((n) => [n, n.folder || '']);
  const t = now();
  for (const n of list) {
    if (folder) n.folder = folder; else delete n.folder;
    n.updated = t;
    if (n === cur) save(); else noteStore.put(JSON.parse(JSON.stringify(n)));
  }
  if (cur && list.includes(cur)) renderInfo();
  renderList();
  if (say) toast(list.length === 1 ? `Moved to ${folder ? '“' + leafOf(folder) + '”' : 'no folder'}` : `${list.length} documents moved`, 'Undo', () => {
    for (const [n, f] of before) { if (f) n.folder = f; else delete n.folder; if (n === cur) save(); else noteStore.put(JSON.parse(JSON.stringify(n))); }
    if (cur && list.includes(cur)) renderInfo();
    renderList();
  });
}
/** Pick a folder for a document, from a menu under `anchor`. */
async function moveToFolder(anchor, n) {
  const f = n.folder || '';
  const v = await menu(anchor, [
    { note: 'Move to folder' },
    { label: 'No folder', value: 'f:', checked: !f },
    ...allFolders().map((x) => ({ label: '\u2003'.repeat(x.split('/').length - 1) + '📁 ' + leafOf(x), value: 'f:' + x, checked: x === f })),
    '-',
    { label: '＋ New folder…', value: 'new' },
  ]);
  if (!v) return;
  const to = v === 'new' ? await newFolder('') : v.slice(2);
  if (v === 'new' && !to) return;
  if (to !== f) moveNotes([n], to);
}
async function folderMenu(anchor, p) {
  const v = await menu(anchor, [
    { note: folderLabel(p) },
    { label: '＋ New folder inside…', value: 'new' },
    { label: '✎ Rename…', value: 'rename' },
    '-',
    { label: '🗑 Delete folder', value: 'delete', danger: true },
  ]);
  if (v === 'new') newFolder(p);
  else if (v === 'rename') renameFolder(p);
  else if (v === 'delete') deleteFolder(p);
}
async function renameFolder(p) {
  const name = (await askFolderName('Rename folder', leafOf(p))).replace(/\//g, ' ');
  if (!name || name === leafOf(p)) return;
  const np = parentOf(p) ? parentOf(p) + '/' + name : name;
  if (np.toLowerCase() !== p.toLowerCase() && allFolders().some((f) => f.toLowerCase() === np.toLowerCase())) return toast(`There’s a folder called “${name}” there already`);
  const move = (f) => (within(f, p) ? np + f.slice(p.length) : f);
  setSavedFolders(allFolders().map(move));
  const t = now();
  for (const n of all) if (n.folder && within(n.folder, p)) { n.folder = move(n.folder); n.updated = t; if (n === cur) save(); else noteStore.put(JSON.parse(JSON.stringify(n))); }
  if (within(here, p)) { here = move(here); setPref('folder', here); }
  if (cur) renderInfo();
  renderList();
}
async function deleteFolder(p) {
  const inside = all.filter((n) => n.folder && within(n.folder, p) && !J.isJournal(n)), up = parentOf(p);
  const where = up ? `“${leafOf(up)}”` : 'the top of the list', proj = projectNamed(leafOf(p));
  const its = (n) => n.project || n.folder.split('/').slice(p.split('/').length - 1).reverse().map(projectNamed).find(Boolean) || '', loose = inside.filter((n) => !n.project).map((n) => [n, its(n)]).filter(([, x]) => x);      // (a folder in it can be a project's too)
  const many = `${inside.length} document${inside.length === 1 ? '' : 's'}`;
  if (!(await confirmBox(inside.length ? proj ? `Delete the folder “${leafOf(p)}”? Nothing in it is deleted: its ${many} ${inside.length === 1 ? 'is' : 'are'} still in the list${inside.every((n) => rosterKey(its(n)) === rosterKey(proj)) ? ` and on the project page of ${proj}` : ''}.`
    : `Delete the folder “${leafOf(p)}”? Its ${many} move${inside.length === 1 ? 's' : ''} to ${where}; nothing is deleted but the folder.` : `Delete the folder “${leafOf(p)}”?`, 'Delete folder'))) return;
  const kept = savedFolders(), before = inside.map((n) => [n, n.folder]);
  setSavedFolders(kept.filter((f) => !within(f, p)));
  if (within(here, p)) { here = up; setPref('folder', here); }
  for (const [n, x] of loose) n.project = x;      // the folder said whose they are: now they do
  moveNotes(inside, up, false);
  toast(`Folder “${leafOf(p)}” deleted`, 'Undo', () => {
    for (const [n] of loose) { if (J.isPage(n)) delete n.project; else n.project = ''; }
    setSavedFolders([...savedFolders(), ...kept.filter((f) => within(f, p))]);
    for (const [n, f] of before) { n.folder = f; if (n === cur) save(); else noteStore.put(JSON.parse(JSON.stringify(n))); }
    if (cur) renderInfo();
    renderList();
  });
}
$('#new-folder').addEventListener('click', () => newFolder(flatList() ? '' : here));
$('#note-folder').addEventListener('click', (e) => { if (cur) moveToFolder(e.currentTarget, cur); });
$('#to-minutes').addEventListener('click', () => toMinutes());
$('#run-btn').addEventListener('click', () => startRun());
$('#kept-bar').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) location.hash = '#/n/' + b.dataset.open; });

// on a computer: drag a document onto a folder (or onto 📁 All, out of its folder)
const NOTE_DRAG = 'application/x-notesmith-note';
$('#note-list').addEventListener('dragstart', (e) => {
  const b = e.target.closest && e.target.closest('.note-item');
  if (!b) return;
  e.dataTransfer.setData(NOTE_DRAG, b.dataset.id);
  e.dataTransfer.effectAllowed = 'move';
  document.body.classList.add('dragging-note');
});
document.addEventListener('dragend', () => { document.body.classList.remove('dragging-note'); for (const x of $$('.drop-on')) x.classList.remove('drop-on'); });
const folderUnder = (e) => e.target.closest && e.target.closest('.folder-item, .fb-crumb, .pl-i[data-open-project]');
for (const box of [$('#note-list'), $('#folder-bar')]) {
  box.addEventListener('dragover', (e) => {
    const t = folderUnder(e);
    if (!t || ![...e.dataTransfer.types].includes(NOTE_DRAG)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    for (const x of $$('.drop-on')) if (x !== t) x.classList.remove('drop-on');
    t.classList.add('drop-on');
  });
  box.addEventListener('dragleave', (e) => { const t = folderUnder(e); if (t && !t.contains(e.relatedTarget)) t.classList.remove('drop-on'); });
  box.addEventListener('drop', (e) => {
    const t = folderUnder(e), id = e.dataTransfer.getData(NOTE_DRAG);
    if (!t || !id) return;
    e.preventDefault();
    t.classList.remove('drop-on');
    const n = all.find((x) => x.id === id), to = t.dataset.folder, project = t.dataset.openProject;
    if (project) { if (n && !n.agendaOf && rosterKey(n.project) !== rosterKey(project)) toast(`It’s in ${project} now`, 'Undo', putIn([n], project)); return; }
    if (n && (n.folder || '') !== to) moveNotes([n], to);
  });
}
async function createNote(type = 'note', info = null) {
  const n = newNote(type);
  if (info) { n.title = info.title; n.project = info.project; n.created = info.created; n.meeting = info.meeting; if (info.blocks) n.blocks = info.blocks; }
  all.unshift(n);
  openNote(n.id);                    // open at once: what's written next goes into it
  location.hash = '#/n/' + n.id;
  await flush(n);
}
$('#new-scratch').addEventListener('click', () => createNote('scratch'));
$('#new-note').addEventListener('click', async (e) => {
  const v = await menu(e.currentTarget, [
    { note: 'New document' },
    ...allTypes().filter((t) => !t.game && !t.hidden).map((t) => ({ label: t.label, value: 't:' + t.id })),
    '-',
    { label: '＋ New type…', value: 'add' },
    { label: '＋ New project…', value: 'project' },
    { label: '☑ Checklist…', value: 'check' },
    { label: '＋ RFI, submittal or change…', value: 'record' },
    { label: '✉ Email, from a file…', value: 'mail' },
    '-',
    { note: 'Games' },
    ...allTypes().filter((t) => t.game).map((t) => ({ label: '🔎 ' + t.label, value: 't:' + t.id })),
  ]);
  if (!v) return;
  if (v === 'mail') return pickMails(curProject || focusProject());
  if (v === 'add') { const id = await askTypeName(); if (id) newDocument(id); }
  else if (v === 'project') addProject();
  else if (v === 'record') recordDialog(null, { project: curProject || (cur ? projectOf(cur) : '') });
  else if (v === 'check') runCheck({ project: curProject || (cur ? projectOf(cur) : '') || focusProject() });
  else newDocument(v.slice(2));
});

/** Ask for the name of a new type of document. Returns its id. */
async function askTypeName() {
  const r = await dialog({
    title: 'New type of document',
    body: `<input name="newtype" class="info-input" placeholder="e.g. Punch list" autocomplete="off" inputmode="text">`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Create', value: 'ok', primary: true }],
    onOpen: (d) => {
      const i = d.querySelector('input');
      i.focus();
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
    },
  });
  return r.value === 'ok' ? addType(r.form.elements.namedItem('newtype').value) : null;
}

// ---------- document info: title, type, date created ----------

function renderInfo() {
  titleBlock();
  if (!cur) return;
  const t = typeOf(cur), pill = $('#note-type');
  pill.className = 'type-pill ' + t.cls;
  pill.textContent = RL.isRecord(cur) ? RL.label(cur) : t.label;
  const pr = $('#note-project');
  pr.textContent = cur.project || '';
  pr.hidden = !cur.project;
  pr.title = 'Open the project’s page';
  $('#note-date').textContent = new Date(cur.created).toLocaleDateString([], { dateStyle: 'medium' });
  const fo = $('#note-folder');
  fo.hidden = !(cur.folder || allFolders().length) || (projApart() && !!projectOf(cur));
  fo.textContent = '📁 ' + (cur.folder ? folderLabel(cur.folder) : 'No folder');
  fo.title = 'Move to a folder';
  runButton();
  $('#to-minutes').hidden = t.id !== 'agenda' || !!cur.agendaOf;      // after the meeting: the agenda becomes the minutes
  const kb = $('#kept-bar'), copy = cur.agendaOf ? null : agendaCopyOf(cur), mins = cur.agendaOf ? all.find((x) => x.id === cur.agendaOf) : null;
  kb.hidden = !cur.agendaOf && !copy;
  kb.classList.toggle('is-copy', !!cur.agendaOf);
  kb.innerHTML = cur.agendaOf
    ? `<span>📄 <b>The agenda, as it was</b> when it became the minutes${cur.keptAt ? ` (${esc(fmtCreated(cur.keptAt))})` : ''}. It can’t be changed.</span>` +
      (mins ? `<button type="button" data-open="${esc(mins.id)}">Open the minutes →</button>` : '')
    : copy ? `<button type="button" data-open="${esc(copy.id)}">📄 The agenda, as it was</button>` : '';
  $('#note-pane').dataset.type = t.id;             // an agenda numbers its items
  renderMeeting();
  renderRecord();
  renderClue();
  renderDay();
  freezePage();
}

// ---------- the daily journal ----------
// A page for each day (js/journal.js). On a computer Notesmith opens on today's page; 📅 Today goes there too.

const journalBox = $('#note-journal');

// Today, the pages and what they gather are one project's: the last one opened (its page, or a document of it), or every
// project's when that's picked. A day stays one page for all of them: js/dayview.js takes a project's lines out of it, and
// puts them back. Each device has its own last project.
let allTogether = false;         // “All projects” was picked: until Today or Pages is tapped again, or a project is opened
const lastProject = () => projectNamed(pref('lastProject', ''));
const focusProject = () => (allTogether ? '' : lastProject());
function nowIn(project) { const p = projectNamed(project); if (!p) return; allTogether = false; if (pref('lastProject', '') !== p) setPref('lastProject', p); }
/** The project a day is shown for; '' for all its lines. */
const dayProject = () => { const p = focusProject(); return PR.canTag(p) ? p : ''; };
let dayView = null;              // { of (the day), project, v (the day with the project's lines), known (the lines shown so far), was (the day's lines, to see if they've changed) }
const daySign = (n) => JSON.stringify(n.items);
/** The open page or day; a day as the project sees it. */
function shownDay() {
  const p = cur && J.isJournal(cur) ? dayProject() : '';
  if (!p) { dayView = null; return cur; }
  J.itemsOf(cur);
  const was = daySign(cur);
  if (!dayView || dayView.of !== cur || dayView.project !== p || dayView.was !== was) {
    const items = DV.take(cur.items, p);
    dayView = { of: cur, project: p, was, known: new Set(items.map((x) => x.id)), v: { ...cur, project: p, items: items.length ? items : [J.newItem()] } };
  }
  return dayView.v;
}
function daySaved() {
  const w = dayView;
  if (w && w.of === cur) {
    for (const x of w.v.items) w.known.add(x.id);
    cur.items = DV.putBack(cur.items, w.project, w.v.items, w.known);
    w.was = daySign(cur);
  }
  save();
}
/** The project a line is in: the one it (or a line over it) is filed under, or its page's. For a document: its project. */
function projectAt(n, itemId = '') {
  if (!n) return '';
  if (!J.isOutline(n)) return projectOf(n);
  const list = J.itemsOf(n), names = allProjects().filter(PR.canTag);
  for (let i = list.findIndex((x) => x.id === itemId), lvl = Infinity; i >= 0; i--) {
    if (list[i].indent >= lvl) continue;
    lvl = list[i].indent;
    const p = PR.lineProject(list[i].text, names);
    if (p) return p;
  }
  return projectOf(n);
}
/** The same for all of its lines at once: id → project (`names`: what a line can be filed under). */
function projectsIn(n, names = allProjects().filter(PR.canTag)) {
  const own = projectOf(n), up = [], out = new Map();
  for (const it of J.itemsOf(n)) {
    while (up.length && up[up.length - 1].indent >= it.indent) up.pop();
    const p = PR.lineProject(it.text, names) || (up.length ? up[up.length - 1].p : own);
    up.push({ indent: it.indent, p }); out.set(it.id, p);
  }
  return out;
}
/** The project of what's being written, or read: the line's, the document's. */
function hereProject(line = '') {
  if (!cur) return curProject || focusProject();
  const id = line || (J.isOutline(cur) && journalUI.editing ? journalUI.editing.id : '');
  return projectAt(cur, id) || (J.isJournal(cur) ? dayProject() : '');
}
/** Is a line elsewhere the project's (what's shown under a day: from earlier, linked to it)? One on a page for every project is, unless it's filed under another. */
function lineInView() {
  const p = cur && J.isJournal(cur) ? dayProject() : '', k = rosterKey(p), filed = new Map();
  return p ? (n, it) => { if (J.isPage(n)) { const at = rosterKey(projectAt(n, it.id)); return !at || at === k; } if (!filed.has(n)) filed.set(n, DV.filedIds(J.itemsOf(n), p)); return filed.get(n).has(it.id); } : () => true;
}
/** How many of the day's lines aren't the project's. */
const outside = (p) => { const its = DV.filedIds(cur.items, p); return cur.items.filter((x) => !its.has(x.id) && !DV.blank(x.text)).length; };
/** Under the day, or a page's title: the project it's for, to change it. */
function projectRow(n) {
  const soon = J.isJournal(n) && n.day === J.dayKey() ? BR.soonHTML(soonMeets(dayProject())) : '';
  const facts = J.isPage(n) && !factSheet(n) ? '<button type="button" class="jn-forb none fs-new" data-fs="kind" aria-haspopup="menu">＋ Facts</button>' : '';
  if (!allProjects().length) return (facts && `<div class="jn-for">${facts}</div>`) + soon;
  const chip = (label, none = false) => `<button type="button" class="jn-forb${none ? ' none' : ''}" aria-haspopup="menu">${none ? '' : '<span aria-hidden="true">🏗</span> '}${esc(label)} <i aria-hidden="true">▾</i></button>`;
  if (J.isPage(n)) { const p = projectOf(n); return `<div class="jn-for">${chip(p || '＋ Project', !p)}${facts}${p ? '' : '<span>A page for every project</span>'}</div>`; }
  const p = dayProject(), k = p ? outside(p) : 0;
  return `<div class="jn-for">${chip(p || 'All projects')}${k > 0 ? `<button type="button" class="jn-else">${k} more line${k === 1 ? '' : 's'} outside it ›</button>` : ''}</div>${soon}`;
}
function showAllProjects() { journalUI.done(); allTogether = true; drawFor(); }
function drawFor() { renderDay(); if (IS_DESKTOP && !J.journalLines(shownDay()).length) journalUI.focusEnd(); }          // (nothing on it yet: ready to write, as when it's opened)
/** The project a day is shown for, or a page is in, from a menu. */
async function pickProject(btn) {
  const n = cur, page = J.isPage(n), on = page ? projectOf(n) : dayProject(), last = lastProject();
  if (btn.classList.contains('jn-else')) return showAllProjects();
  const names = allProjects().filter((x) => page || PR.canTag(x)), order = [...names.filter((x) => x === on || x === last), ...names.filter((x) => x !== on && x !== last)].slice(0, 40);
  const v = await menu(btn, [{ note: page ? 'This page is for' : 'Show what’s for' }, ...order.map((x) => ({ label: x, value: 'p:' + x, checked: x === on })), { label: page ? 'Every project' : 'All projects', value: 'all', checked: !on }, ...(on ? ['-', { label: `Open ${on}`, value: 'go' }] : [])]);
  if (!v || cur !== n) return;
  const to = v.startsWith('p:') ? v.slice(2) : '';
  if (v === 'go') return goProject(on);
  if (to === on) return;
  if (!page) { if (!to) return showAllProjects(); journalUI.done(); nowIn(to); drawFor(); return; }
  if (pageTaken(n.title, to, n)) return toast(to ? `${to} has a page called “${noteTitle(n)}” already` : `There’s a page called “${noteTitle(n)}” for every project already`);
  const back = putIn([n], to);
  if (to) nowIn(to);
  renderDay(); drawBrain(true);
  toast(to ? `It’s in ${to} now` : 'It’s for every project now', 'Undo', () => { back(); if (cur === n) { renderDay(); drawBrain(true); } });
}

const journalCtx = () => ({
  note: shownDay(), all: () => all, today: () => J.dayKey(),
  change: (coalesce) => pushUndo(coalesce), saved: () => daySaved(),
  head: projectRow, pickProject, inView: lineInView, refs: refsOf,
  say: (() => { const p = cur && (J.isPage(cur) ? projectOf(cur) : dayProject()); return p && PR.canTag(p) ? (t) => DV.plain(t, p) : null; })(),
  hint: (n) => (J.isJournal(n) && dayProject() ? `Write today’s notes and tasks for ${dayProject()} here…` : ''),
  newPage: () => { const p = hereProject(); return p ? `New page in ${p}` : 'New page'; },
  openDay: (day) => openDay(day), openPage: (title, a) => openPage(title, linkFrom(a)), searchTag: (tag) => searchFor('#' + tag),
  sendLine: all.some((n) => isMeeting(n) && !n.agendaOf) ? sendLine : null, decide: decideLine, openSent: (id) => { const x = sentMap().get(id); if (x) openAt(x.n.id, x.at); }, sentMap,
  saveOther: (n) => { noteStore.put(JSON.parse(JSON.stringify(n))); renderList(); syncSoon(); },
  syncBadge, openSync: () => syncDialog(),
  mine: () => { mineTicked.clear(); drawMine(); },
  // the project a line is filed under ('' none yet; null: there are no projects)
  hear: (rec, sec) => hearAt(rec, sec),
  lineTag: (text) => { const names = allProjects().filter(PR.canTag); return names.length ? PR.lineProject(text, names) || (cur && J.isJournal(cur) ? dayProject() : '') : null; }, tagLine,
  pageNames: (q) => pageNames(q), findLines, openLine, renamePage, openFile: openLinkedFile, soundMenu,
  facts: (n) => factSheet(n), factClick, addFact: () => addFact(),
  addPhotos: addLinePhotos, pickPhotos: pickLinePhotos, openPhoto: openLinePhoto, sketch: PENCIL ? sketchLine : null,
  showRefs: (id) => quickSearch('((' + id + '))'), search: () => quickSearch('', J.isJournal(cur) ? dayProject() : projectOf(cur)),
  // a big area to write in with the Pencil, on the iPad; elsewhere you type on the lines
  writePad: () => PENCIL, brain: () => drawBrain(), addAlias: () => otherNames(), star: () => starPage(cur), writing: (on) => lineBar(on), phone: IS_PHONE, quickKey: () => quickKey, inputMode: () => (kbdOn() ? 'text' : 'none'),
});
const journalUI = J.wireJournal(journalBox, journalCtx);
const soundURLs = new Map();
let sentNow = new Map();           // (made when a day or page is drawn)
J.setSent((id) => { const x = sentNow.get(id); return x ? x.say : ''; });
J.setProjectTest((t) => !!projectNamed(t));
const soundURL = async (id) => {
  if (!soundURLs.has(id)) {
    const rec = await media.load(id), { file } = rec ? await F.latest(rec) : {};
    if (!file) return null;
    soundURLs.set(id, URL.createObjectURL(new Blob([await file.arrayBuffer()], { type: (rec.type || file.type || 'audio/mp4').split(';')[0] })));      // (read into memory: an iPhone doesn't always play one straight from storage)
  }
  return soundURLs.get(id);
};
J.setSoundFinder(soundURL);
J.setSaid((id) => SD.saidBox(id), (itemId) => { const m = moments && moments.at('i:' + itemId); return m ? { ...m, say: `▶ ${SD.clockOf(m.sec)}` } : null; });
// ---------- photos and sketches on a line of a day or page (js/journal.js draws them) ----------

J.setPhotoFinder(async (id) => { const r = await media.load(id).then(ensureThumb); return r ? media.thumbUrl(id) : null; });
const photoStamp = (iso) => { const d = new Date(iso || Date.now()), z = (v) => String(v).padStart(2, '0'); return isNaN(d) ? '' : `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}`; };
/** Photos from the camera, the photo library, the clipboard or a drop: under the line `at`, or on a line of their own. */
async function addLinePhotos(files, at = null) {
  const n = cur, list = [];
  if (!files.length || !n) return;
  toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding photo…');
  for (const f of files) {
    try { const r = await photoFromFile(f); list.push({ id: r.id, desc: '', ratio: r.w / r.h, at: photoStamp(r.taken), orig: '' }); } catch (e) { toast(`${f.name || 'A photo'}: ${e.message}`); }
  }
  if (!list.length) return;
  $('#toast').hidden = true;
  if (cur !== n) {          // (you went on meanwhile: they're where you were)
    const its = J.itemsOf(n), it = its.find((x) => x.id === at) || its[its.push(J.newItem()) - 1];
    it.text = J.withPhotos(J.noPhotos(it.text), [...J.photosIn(it.text), ...list]);
    return putNote(n);
  }
  const id = journalUI.addPhotos(list, at), it = J.itemsOf(shownDay()).find((x) => x.id === id);
  if (list.length === 1 && it && DV.blank(J.noPhotos(it.text)) && pref('askDesc', 'true') === 'true') {          // (nothing on its line says what it is)
    const desc = await askDescription({ media: list[0].id, desc: '' }, true);
    if (desc && cur === n) journalUI.setPhoto(id, list[0].id, { desc });
  }
}
async function pickLinePhotos(at = null) { const files = await pickPhotos(); await addLinePhotos(files, at); }
/** ✏︎ A sketch: drawn on a blank sheet, it goes under the line. */
async function sketchLine(at = null) {
  const n = cur, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = 1600; c.height = 1100;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#e3e8ef'; g.lineWidth = 1;
  g.beginPath(); for (let x = 50; x < c.width; x += 50) { g.moveTo(x, 0); g.lineTo(x, c.height); } for (let y = 50; y < c.height; y += 50) { g.moveTo(0, y); g.lineTo(c.width, y); } g.stroke();
  const sheet = await photoFromFile(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'Sketch.png', { type: 'image/png' })), r = await openPhotoEditor({ media: sheet.id }, { title: 'Sketch', width: 4, color: '#111111' });
  if (!r || !r.orig) return void media.delete(sheet.id);
  await keepMarks(r);
  const p = { id: r.media, desc: '', ratio: r.w / r.h, at: photoStamp(), orig: sheet.id };
  if (cur === n) journalUI.addPhotos([p], at); else { const its = J.itemsOf(n), it = its.find((x) => x.id === at) || its[its.push(J.newItem()) - 1]; it.text = J.withPhotos(J.noPhotos(it.text), [...J.photosIn(it.text), p]); putNote(n); }
}
/** What was drawn goes with the picture, so it can be changed later. */
async function keepMarks(r) { const x = r.orig && await media.load(r.media); if (x) { x.marks = r.marks; await media.put(x); } }
/** A line's photo, large: with its description, to draw on, to save or delete. */
function openLinePhoto(itemId, id) {
  const n = cur, list = () => (cur === n ? J.photosOn(shownDay()).map((p) => ({ ...p, media: p.id, w: p.ratio * 1000, h: 1000, name: J.photoTime(p.at, J.isJournal(n) ? n.day : '') || 'Photo' })) : []);
  openViewer({
    list, index: Math.max(0, list().findIndex((p) => p.item === itemId && p.media === id)),
    onDescribe: async (b) => { const desc = await askDescription(b); if (desc !== null && cur === n) journalUI.setPhoto(b.item, b.media, { desc }); },
    onMarkup: async (b) => {
      const rec = await media.load(b.media), mine = !!(rec && rec.marks && b.orig && await media.load(b.orig)), r = await openPhotoEditor(mine ? { media: b.media, orig: b.orig, marks: rec.marks } : { media: b.media });
      if (!r || cur !== n) return;
      await keepMarks(r);
      journalUI.setPhoto(b.item, b.media, { id: r.media, orig: r.orig ? b.orig || r.orig : mine ? '' : b.orig, ratio: r.w / r.h });
    },
    onDelete: async (b) => { if (!(await confirmBox('Delete this photo? Undo brings it back.')) || cur !== n) return false; journalUI.setPhoto(b.item, b.media, null); toast('Photo deleted', 'Undo', undo); return true; },
    onShare: (file) => shareFile(file),
  });
}
/** ⋯ by a recording on a day or page. */
async function soundMenu(btn, itemId, id) {
  const n = cur, it = n && J.itemsOf(n).find((x) => x.id === itemId), rec = await media.load(id).catch(() => null);
  if (!it) return;
  const v = await menu(btn, [{ label: 'Rename…', value: 'name' }, ...(allProjects().some(PR.canTag) ? [{ label: 'File under a project…', value: 'proj' }] : []), { label: 'Save or share a copy', value: 'copy', disabled: !rec }, ...(F.IN_PROGRAM && rec && rec.path ? [{ label: 'Show in its folder', value: 'show' }] : []), { label: 'Move up', value: 'up' }, { label: 'Move down', value: 'down' }, '-', { label: 'Delete', value: 'del', danger: true }]);
  if (!v || cur !== n || !n.items.includes(it)) return;
  if (v === 'up' || v === 'down') return journalUI.move(itemId, v);
  if (v === 'show') return window.notesmithDesktop.reveal(rec.path);
  if (v === 'proj') return tagLine(btn, itemId);
  if (v === 'copy') {
    const { file } = await F.latest(rec);
    if (!file) return toast('There’s no copy of this recording here to save.');
    return shareFile(new File([file], rec.name || 'Recording.m4a', { type: rec.type || file.type }));
  }
  let name = null;
  if (v === 'name') {
    const r = await dialog({ title: 'Rename the recording', body: `<input id="sound-name" class="info-input" value="${esc(J.soundName(it.text, id))}" aria-label="Name" autocomplete="off">`, buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Rename', value: 'ok', primary: true }], onOpen: (d) => { const i = d.querySelector('#sound-name'); i.focus(); i.select(); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } }); } });
    name = r.value === 'ok' ? r.form.querySelector('#sound-name').value.trim() : '';
    if (!name || cur !== n || !n.items.includes(it)) return;
  }
  pushUndo();
  const p = name === null ? PR.lineProject(it.text, allProjects().filter(PR.canTag)) : '';
  it.text = J.renameSound(it.text, id, name);
  // nothing said on its line: the line goes too, and not just its words (the project it was filed by was still on it, as a line of its own).
  // What was under it stays, filed as it was.
  if (name === null && (!it.text || (p && rosterKey(it.text.replace(/[#[\]]/g, ' ')) === rosterKey(p)))) {
    const i = n.items.indexOf(it);
    let k = i + 1;
    for (; k < n.items.length && n.items[k].indent > it.indent; k++) { const x = n.items[k]; x.indent--; if (p && x.indent <= it.indent && x.text.trim() && !PR.lineProject(x.text, [p])) x.text = PR.tagged(x.text, p); }
    if (n.items.length > 1) n.items.splice(i, 1); else it.text = '';
  }
  renderDay();
  save();
  if (name === null) toast('Recording deleted', 'Undo', undo);
}
/** ((id)): the line with that id, anywhere. */
function lineById(id) {
  for (const n of all) if (J.isOutline(n) && Array.isArray(n.items)) { const it = n.items.find((x) => x.id === id); if (it) return { note: n, item: it }; }
  return null;
}
J.setLineFinder((id) => { const r = lineById(id); return r ? r.item.text : null; });
/**
 * The page a link leads to, from something in `project`: the project's page with that name (or called that as well), then one that's for
 * every project; a page of another project isn't it. From something in no project: one for every project, then the first one made.
 */
function pageFor(name, project = '') {
  const k = rosterKey(project), pages = all.filter(J.isPage), of = (f) => J.pageNamed(pages.filter(f), name);
  return (k && of((n) => rosterKey(projectOf(n)) === k)) || of((n) => !projectOf(n)) || (k ? null : J.pageNamed(pages.sort((x, y) => ((x.created || '') < (y.created || '') ? -1 : 1)), name)) || null;
}
/** A page with that name is in the project (or for every project) already. */
const pageTaken = (title, project, but = null) => { const t = tidy(title).toLowerCase(), k = rosterKey(project); return !!t && all.some((n) => n !== but && J.isPage(n) && tidy(n.title).toLowerCase() === t && rosterKey(n.project) === k); };
/** Does a link to `page`'s name, from something in a project, lead to it? (project → yes or no) */
function leadsTo(page) {
  const names = [page.title, ...J.aliasesOf(page)].map(tidy).filter(Boolean), known = new Map();
  return (p) => { const k = rosterKey(p); if (!known.has(k)) known.set(k, names.some((x) => pageFor(x, p) === page)); return known.get(k); };
}
/** The lines that link to a page. */
function refsOf(page) {
  const leads = leadsTo(page), names = allProjects().filter(PR.canTag);
  return J.linkedRefs(all, [page.title, ...J.aliasesOf(page)], page).map((g) => { const at = projectsIn(g.note, names); return { ...g, lines: g.lines.filter((l) => leads(at.get(l.item.id) || '')) }; }).filter((g) => g.lines.length);
}
/** The project of the line (or document) a link is in. */
function linkFrom(a) {
  const at = a && a.closest && a.closest('[data-item]'), li = a && a.closest && a.closest('.jn-item');
  return (at && projectAt(all.find((x) => x.id === at.dataset.note), at.dataset.item)) || hereProject(li ? li.dataset.id : '');
}
/** [[ suggestions: pages, documents and tags whose names have what's typed; the project's first. */
function pageNames(q) {
  const t = q.trim().toLowerCase(), seen = new Set(), out = [], here = hereProject(), k = rosterKey(here), away = (n) => { const p = projectOf(n); return !!k && !!p && rosterKey(p) !== k; };
  const add = (name, note, also = '') => { const k = name.toLowerCase(); if (!name || seen.has(k) || J.isDayName(name) || (t && !k.includes(t) && !also)) return; seen.add(k); out.push({ value: name, label: name, note }); };
  for (const p of allProjects()) if (PR.canTag(p)) add(p, 'Project');
  for (const n of [...all].sort((a, b) => J.isPage(b) - J.isPage(a) || away(a) - away(b) || (b.updated > a.updated ? 1 : -1))) {          // (pages first: a submittal can have the same name)
    if (J.isPage(n) && away(n)) { if (t) add(n.title.trim(), `New here · ${projectOf(n)} has one`); } else if (J.isPage(n)) { add(n.title.trim(), 'Page'); for (const a of J.aliasesOf(n)) if (t && a.toLowerCase().includes(t) && !n.title.toLowerCase().includes(t)) add(n.title.trim(), 'Also called ' + a, a); }
    else if (!J.isJournal(n) && (n.title || '').trim()) add(n.title.trim(), typeOf(n).label);
  }
  for (const n of all) if (J.isOutline(n)) for (const it of J.itemsOf(n)) for (const m of it.text.matchAll(/\[\[([^\]]+)\]\]|(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu)) add((m[1] || m[2]).trim(), 'Linked to');
  out.sort((a, b) => (t ? a.value.toLowerCase().indexOf(t) - b.value.toLowerCase().indexOf(t) : 0));
  return out.slice(0, 12);
}
const whereName = (n) => (J.isJournal(n) ? J.dayDate(n.day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : noteTitle(n));
/** (( suggestions: lines with every word typed, the latest first (not the line being written). */
function findLines(q, skip) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), out = [];
  const notes = all.filter(J.isOutline).sort((a, b) => (b.updated > a.updated ? 1 : -1));
  for (const n of notes) for (const it of J.itemsOf(n)) {
    if (it.id === skip || !it.text.trim() || /^\(\([^()]+\)\)$/.test(it.text.trim())) continue;
    const l = it.text.toLowerCase();
    if (words.every((w) => l.includes(w))) { const tk = J.taskOf(it.text); out.push({ value: it.id, label: (tk ? (tk.done ? '☑ ' : '☐ ') + tk.rest : it.text).replace(J.REF_RE, '…'), note: whereName(n) }); }
    if (out.length >= 12) return out;
  }
  return out;
}
/** Open a page or day at one of its lines (by note id, by line id, or both). */
function openLine(noteId, itemId) {
  const r = itemId ? lineById(itemId) : null;
  const n = r ? r.note : all.find((x) => x.id === noteId);
  if (!n) return toast('That line isn’t here any more');
  if (!cur || cur.id !== n.id) location.hash = '#/n/' + n.id;
  if (itemId) requestAnimationFrame(() => requestAnimationFrame(() => {
    if (cur === n && J.isJournal(n) && dayProject() && !shownDay().items.some((x) => x.id === itemId)) { allTogether = true; renderDay(); }      // (it's another project's)
    journalUI.flash(itemId);
  }));
}
/** A page's new title: the links to it ([[Old]], #Old) change with it. */
function renamePage(title) {
  if (!cur || !J.isPage(cur)) return;
  const old = (cur.title || '').trim(), t = title.replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim();
  if (!t) { renderDay(); return; }
  if (t === old) return;
  if (pageTaken(t, cur.project, cur)) { toast(`There’s a page called “${t}” already`); renderDay(); return; }
  pushUndo();
  let k = 0;
  if (old && !projectNamed(old)) {
    const leads = leadsTo(cur);          // (a page with this name in another project keeps its links)
    const esc1 = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const link = new RegExp(`\\[\\[${esc1}\\]\\]`, 'gi'), tag = new RegExp(`(^|\\s)#(?:\\[\\[${esc1}\\]\\]|${esc1})(?=$|[\\s,.;:!?)])`, 'giu');
    const tagTo = /^[\p{L}\p{N}_\-/]+$/u.test(t) ? '#' + t : `#[[${t}]]`;
    for (const n of all) {
      if (!J.isOutline(n)) continue;
      let changed = false;
      for (const it of J.itemsOf(n)) {
        const v = it.text.replace(link, `[[${t}]]`).replace(tag, (_, a) => a + tagTo);
        if (v !== it.text && (n === cur || leads(projectAt(n, it.id)))) { it.text = v; changed = true; k++; }
      }
      if (changed && n !== cur) { n.updated = now(); noteStore.put(JSON.parse(JSON.stringify(n))); }
    }
    for (const n of all) if (!J.isOutline(n) && leads(projectOf(n))) {
      let changed = false;
      for (const b of n.blocks || []) if (b.type === 'text' && Array.isArray(b.fmt)) for (const r of b.fmt) if (r[2] && pageOf(r[2].a).toLowerCase() === old.toLowerCase()) { r[2] = { ...r[2], a: 'page:' + t }; changed = true; k++; }
      if (changed) { n.updated = now(); noteStore.put(JSON.parse(JSON.stringify(n))); }
    }
  }
  cur.title = t;
  save();
  renderDay();
  renderList();
  if (k) toast(`Renamed: ${k} link${k === 1 ? '' : 's'} to it changed too`);
}
// ---------- syncing, through Google Drive or OneDrive (js/sync.js, js/cloud.js) ----------

function syncKey(n) { return J.isJournal(n) ? (n.day ? 'day-' + n.day : null) : J.isPage(n) ? 'page-' + n.id : 'doc-' + n.id; }
/** The photos and files a document has: on its page, and attached to its action items. */
function mediaOf(n) {
  const ids = new Set();
  for (const b of n.blocks || []) { if (b.media) ids.add(b.media); if (b.orig) ids.add(b.orig); }
  for (const a of (n.meeting && Array.isArray(n.meeting.actions) ? n.meeting.actions : [])) for (const f of (Array.isArray(a.files) ? a.files : [])) if (f && f.media) ids.add(f.media);
  for (const id of J.soundsOf(n)) ids.add(id);
  for (const p of J.photosOn(n)) { ids.add(p.id); if (p.orig) ids.add(p.orig); }
  return [...ids];
}
/** Where Notesmith is on the web, for the phone and the tablet. */
const HOME = F.IN_PROGRAM ? 'https://lugoismael711-boop.github.io/Notesmith/' : location.origin + location.pathname;
let loaded = false;             // the notes are read (until then nothing is synced)
let lastInput = 0;
for (const t of ['keydown', 'pointerdown', 'input']) addEventListener(t, () => { lastInput = Date.now(); }, { capture: true, passive: true });
/** The open document is being written in: another device's changes wait. */
function docBusy(n) {
  if (n !== cur) return false;
  if (pad.isOpen || (side && !sideEl.hidden) || recording() || document.querySelector('dialog[open], .photo-editor')) return true;
  const a = document.activeElement, writing = a && a.closest('#note-pane') && /TEXTAREA|INPUT/.test(a.tagName) && !document.hidden && document.hasFocus();
  return Date.now() - lastInput < (writing ? 45000 : 3000);
}
/** The open document changed on another device: drawn again, where it was. */
function redrawOpen() {
  const sc = $('#note-scroll'), top = sc.scrollTop, a = document.activeElement;
  const on = a && a.closest('#blocks, #note-meeting') && a.closest('[data-ai], .blk'), sel = on && a.classList[0] ? [a.selectionStart, a.selectionEnd] : null;
  const find = on && `${on.dataset.ai ? `[data-ai="${CSS.escape(on.dataset.ai)}"]` : `.blk[data-id="${CSS.escape(on.dataset.id || '')}"]`} .${CSS.escape(a.classList[0] || '-')}`;
  closeParties();
  hist = { undo: [], redo: [], lastT: 0 };          // undoing past it would undo the other device's changes
  syncUndo();
  if (document.activeElement !== $('#note-title')) $('#note-title').value = cur.title || '';
  renderInfo();
  applyStyle();
  renderBlocks();
  syncStylePanel();
  const f = find && $(find);
  if (f && sel) { f.focus({ preventScroll: true }); try { f.setSelectionRange(...sel); } catch { /* a day or a box */ } }
  sc.scrollTop = top;
  requestAnimationFrame(() => { sc.scrollTop = top; });
}
/** A document from another device: put into this one (or a new one). */
function takeDoc(n, doc, updated = '') {
  const v = JSON.parse(JSON.stringify(doc));
  if (!n) all.push(n = {});
  for (const k of Object.keys(n)) if (!(k in v)) delete n[k];
  Object.assign(n, v, { updated: updated > (n.updated || '') ? updated : now() });
  if (n === cur) { n.blocks = normalize(n.blocks); followMoments(); }
  db.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
  if (n === cur) { redrawOpen(); SD.drawSaid(); }
  H.typeSoon();
  listSoon();
  return n;
}
const listSoon = () => { clearTimeout(listT); listT = setTimeout(() => { renderList(); if (cur && J.isJournal(cur)) drawMine(); }, 300); };
/** After two devices' changes are put together: the page as the app keeps it, and no two action items with one number. */
function tidyDoc(doc, theirs) {
  doc.blocks = normalize(Array.isArray(doc.blocks) ? doc.blocks : []);
  const acts = doc.meeting && Array.isArray(doc.meeting.actions) ? doc.meeting.actions : null;
  if (!acts) return doc;
  const there = new Set(((theirs.meeting && theirs.meeting.actions) || []).map((a) => a.id));
  const number = (list, k) => {                    // the ones the other devices have seen keep theirs
    const used = new Set();
    let top = Math.max(0, ...list.map((a) => +a[k] || 0));
    for (const a of [...list].sort((x, y) => there.has(y.id) - there.has(x.id))) if (+a[k]) { if (used.has(+a[k])) a[k] = ++top; used.add(+a[k]); }
  };
  number(acts.filter((a) => !a.carried && !a.parent), 'seq');
  for (const p of new Set(acts.map((a) => a.parent).filter(Boolean))) number(acts.filter((a) => a.parent === p), 'sub');
  return doc;
}
const abc = (l) => [...l].sort((a, b) => a.localeCompare(b));
/** What's kept beside the documents, the same on each device: whose notebook it is, projects and their people, folders, types, sections. */
const sharedSettings = () => JSON.parse(JSON.stringify({ owner: { name: ownerName(), also: pref('ownerAlso', '') }, projects: abc(savedProjects()), folders: savedFolders(), types: abc(savedTypes()), people: loadRosters() || {}, templates: savedTemplates(), contacts: contacts(), chased: chased(), meetKinds: readMap('meetKinds'), factKinds: readMap('factKinds'), calPut: readMap('calPut'), checklists: readMap('checklists') }));
function takeSettings(s) {
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()) : []), mix = (have, l) => [...have.filter((x) => l.includes(x)), ...l.filter((x) => !have.includes(x))];
  if (s.owner && typeof s.owner.name === 'string' && (s.owner.name !== ownerName() || (s.owner.also || '') !== pref('ownerAlso', ''))) setOwner(s.owner.name, String(s.owner.also || ''));
  setSavedProjects(mix(savedProjects(), list(s.projects)));
  setSavedFolders(list(s.folders).map(cleanFolderPath).filter(Boolean));
  setSavedTypes(mix(savedTypes(), list(s.types)));
  if (s.people && typeof s.people === 'object') saveRosters(Object.fromEntries(Object.entries(s.people).filter(([, e]) => e && Array.isArray(e.people))));
  if (s.templates && typeof s.templates === 'object') setPref('templates', JSON.stringify(s.templates));
  // (a device with an older Notesmith sends settings without these: what's here stays)
  for (const k of ['contacts', 'chased', 'meetKinds', 'factKinds', 'calPut', 'checklists']) if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) setPref(k, JSON.stringify(s[k]));
  listSoon();
}
S.initSync({
  ready: () => loaded,
  notes: () => all,
  keyOf: syncKey,
  busy: (n) => (J.isOutline(n) ? n === cur && (!!journalUI.editing || journalUI.playing) : docBusy(n)),
  soon: (ms) => syncSoon(ms),
  tidy: tidyDoc,
  settings: sharedSettings,
  setSettings: takeSettings,
  filesOf: mediaOf,
  fileOf: async (rec) => (await F.latest(rec)).file,
  isHere: async (f) => { if (!F.IN_PROGRAM) return false; const s = await window.notesmithDesktop.stat(f.path); return !s.error && !s.dir; },
  /** A photo or file came: shown, if it's on the open page. */
  got(id) {
    H.typeSoon();
    if (cur && J.isOutline(cur)) { journalUI.gotSound(id); journalUI.gotPhoto(id); }
    if (curProject) projectThumbs(id);
    if (cur && mediaOf(cur).includes(id)) for (const b of cur.blocks) {
      if (b.media !== id) continue;
      const e = $(`#blocks > .blk[data-id="${CSS.escape(b.id)}"]`);
      if (!e) continue;
      if (b.type === 'photo') media.load(id).then(() => { e.querySelector('img').src = media.url(id) || ''; });
      else if (b.type === 'file') showFile(b, e, true);
    }
    if (!listDetails()) listSoon();
  },
  kept: (doc) => toast(`“${doc.title || 'A document'}” was changed on two devices. The newer is here; the older is kept in ${S.words().at} › older copies`, null, null, 9000),
  apply(key, data, n, result) {
    if (key.startsWith('doc-')) return takeDoc(n, result, data.updated);
    data = { ...data, ...result };
    if (!n) {
      n = newNote(data.type === 'page' ? 'page' : 'journal');
      delete n.folder;
      if (key.startsWith('page-')) n.id = key.slice(5);
      if (data.day) n.day = data.day;
      if (data.created) n.created = data.created;
      all.push(n);
    }
    n.title = data.title || '';
    if (data.folder) n.folder = data.folder; else delete n.folder;
    if (result.project) n.project = result.project; else delete n.project;
    for (const k of ['star', 'kept']) if (result[k]) n[k] = 1; else delete n[k];
    if (result.said) n.said = result.said; else delete n.said;
    n.items = data.items.length ? data.items : [J.newItem()];
    n.updated = (data.updated || '') > (n.updated || '') ? data.updated : now();
    db.put(JSON.parse(JSON.stringify(n)));
    if (n === cur) { followMoments(); renderDay(); }
    H.typeSoon();
    listSoon();
    return n;
  },
  drop(n) {
    all = all.filter((x) => x !== n);
    db.delete(n.id).catch(() => {});
    if (cur === n) { clearTimeout(saveT); saveT = null; location.hash = ''; toast(`“${noteTitle(n)}” was deleted on your other device`); }
    listSoon();
  },
  /** A page made on both devices before they synced: one page, with both's lines. */
  mergeDup(n) {
    if (!J.isPage(n)) return false;
    const t = n.title.trim().toLowerCase(), m = all.find((x) => x !== n && J.isPage(x) && x.title.trim().toLowerCase() === t && rosterKey(x.project) === rosterKey(n.project));
    if (!m) return false;
    for (const k of ['star', 'kept']) if (n[k]) m[k] = 1;
    m.items = [...J.itemsOf(m).filter((x) => x.text.trim()), ...J.itemsOf(n).filter((x) => x.text.trim())];
    m.updated = now();
    noteStore.put(JSON.parse(JSON.stringify(m)));
    all = all.filter((x) => x !== n);
    noteStore.delete(n.id).catch(() => {});
    if (cur === n) location.hash = '#/n/' + m.id;
    return true;
  },
});
let syncT = null;
function syncSoon(ms = 3000) {
  if (!S.signedIn()) return;
  clearTimeout(syncT);
  syncT = setTimeout(() => S.syncNow(), ms);
}
document.addEventListener('visibilitychange', () => { if (S.signedIn()) S.syncNow(); });
addEventListener('online', () => syncSoon(500));
setInterval(() => { if (!document.hidden && S.signedIn()) S.syncNow(); }, 60 * 1000);     // the other device's changes
const startedAt = Date.now();
let syncState = { state: 'off' };
S.onStatus((st) => {
  syncState = st;
  drawSync();
  // the iPad, after a day or so away: Microsoft wants the sign-in again. Right after opening, that's a quick trip there and back.
  if (st.state === 'signin') setTimeout(() => {          // (after the app has loaded)
    if (S.which() === 'ms' && !F.IN_PROGRAM && !IS_DESKTOP && Date.now() - startedAt < 20000 && pref('msSilent', '') !== J.dayKey() && !/[?&](code|error)=/.test(location.search)) {
      setPref('msSilent', J.dayKey());
      flush().then(() => S.signIn({ silent: true })).catch(() => {});
    }
  }, 0);
});
/** How syncing is going, on the list and on the day's page. */
function drawSync() {
  for (const b of $$('.jn-sync')) b.outerHTML = syncBadge();
  const b = $('#sync-btn'), [icon, says] = syncSays();
  b.textContent = icon;
  b.title = says;
  b.setAttribute('aria-label', says);
  b.className = 'sync-' + (syncState.files && syncState.state === 'idle' ? 'files' : syncState.state);
}
function syncSays() {
  const st = syncState;
  if (st.state === 'off') return S.needsSignInAgain() ? ['☁ !', 'Sign in again to keep syncing'] : ['☁ Sign in', 'Sign in, to have your notebook on your phone, tablet and computer'];
  if (st.state === 'signin') return ['☁ !', 'Sign in again to keep syncing'];
  if (st.state === 'error') return ['☁ !', 'Couldn’t sync: ' + (st.error || 'no connection')];
  if (st.state === 'syncing') return [st.total ? `⟳ ${st.done}/${st.total}` : '⟳', st.total ? `Syncing: ${st.done} of ${st.total} documents` : 'Syncing…'];
  if (st.files) return [`☁ ${st.files}`, `Documents are synced. ${st.files} photo${st.files > 1 ? 's and files' : ' or file'} to go: keep Notesmith open`];
  if (st.filesError) return ['☁ !', 'Documents are synced, but not every photo and file: ' + st.filesError];
  return ['☁ ✓', `Synced ${S.lastSync() ? sinceTime(S.lastSync()) : ''}`];
}
$('#sync-btn').addEventListener('click', () => syncDialog());
function syncBadge() {
  const st = syncState.state;
  if (st === 'off' && !S.needsSignInAgain()) return `<button type="button" class="jn-sync jn-sync-off" title="Sync with your other devices: sign in">☁ Sync</button>`;
  const t = st === 'syncing' ? ['⟳', 'Syncing…'] : st === 'idle' ? ['☁ ✓', `Synced ${S.lastSync() ? sinceTime(S.lastSync()) : ''}`] : st === 'signin' ? ['☁ !', 'Sign in again to keep syncing'] : ['☁ !', 'Couldn’t sync: ' + (syncState.error || 'no connection') + ' (it tries again)'];
  return `<button type="button" class="jn-sync jn-sync-${esc(st)}" title="${esc(t[1])}" aria-label="${esc(t[1])}">${esc(t[0])}</button>`;
}
function sinceTime(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : sinceText(t); }
async function syncDialog() {
  if (!S.account()) return signInDialog();
  const acct = S.account(), google = S.which() === 'google', secret = google && S.googleClient().secret;
  const r = await dialog({
    title: 'Sync',
    body: `<p>Signed in as <b>${esc(acct.name || acct.email)}</b>${acct.name && acct.email ? ` (${esc(acct.email)})` : ''}.</p>
      <p>${esc(syncSays()[1])}.</p>
      <p>Your whole notebook (meetings, notes, the journal, photos and files) is kept in your ${esc(S.words().at)}.</p>
      ${F.IN_PROGRAM || IS_DESKTOP ? `<p class="dlg-hint"><b>On your phone or tablet:</b> open <span class="sync-at">${esc(HOME)}</span> in Safari, Share › Add to Home Screen, open it, and tap ☁ Sign in with the same account.${secret ? ' It asks once for the client secret from Google: <button type="button" class="linkish" id="g-copy">copy it</button>, get it to that device, and paste it there.' : ''}</p>` : ''}`,
    buttons: [{ label: 'Sign out', value: 'out' }, { label: 'Close', value: 'close' }, { label: 'Sync now', value: 'sync', primary: true }],
    onOpen: (d) => { const b = d.querySelector('#g-copy'); if (b) b.addEventListener('click', () => { const both = S.googleClient().id === S.BUILT_IN_GOOGLE_ID ? secret : `${S.googleClient().id} ${secret}`; navigator.clipboard.writeText(both).then(() => { b.textContent = 'copied'; }, () => { b.replaceWith(both); }); }); },
  });
  if (r.value === 'sync') { await S.syncNow(); toast(syncState.state === 'idle' ? 'Synced' : 'Couldn’t sync: ' + (syncState.error || 'try again')); }
  else if (r.value === 'out' && await confirmBox('Sign out? Your notes stay on this device; they just stop syncing.', 'Sign out', false)) { await S.signOut(); toast('Signed out'); }
}
const GOOGLE_CLIENTS = 'https://console.cloud.google.com/auth/clients';
/** A client ID and a client secret, found in whatever was copied from Google's page. */
const fromGoogle = (t) => ({ id: (/[\w-]+\.apps\.googleusercontent\.com/.exec(t) || [''])[0], secret: googleSecret(t) });
/** The secret is GOCSPX- and 28 more characters. Google's page wraps it, so it can be copied with a line break (or a space) in it. */
function googleSecret(t) {
  const s = String(t || '').replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '');      // characters that can't be seen
  const m = /GOCSPX-[\w-]{28,}/.exec(s) || /GOCSPX\s*-(?:\s*[\w-]){28}/.exec(s) || /GOCSPX-[\w-]+/.exec(s);
  return m ? m[0].replace(/\s/g, '') : '';
}
/** Sign in: with Google, or with Microsoft. `problem`: why it didn't work just now. */
async function signInDialog(w = S.which(), problem = '') {
  const google = w === 'google', client = S.googleClient(), W = S.words(w);
  const needId = google ? !S.BUILT_IN_GOOGLE_ID && !client.ok : !S.BUILT_IN_CLIENT_ID, needSecret = google && !client.ok;      // until they've worked, they can be corrected
  const field = (id, label, hint, value = '') => `<label class="lbl" for="${id}">${label}</label><input id="${id}" name="${id}" class="info-input" placeholder="${hint}" value="${esc(value)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`;
  const r = await dialog({
    title: S.needsSignInAgain() && w === S.which() ? 'Sign in again' : 'Your notebook on every device',
    body: `${problem ? `<p class="dlg-problem" role="alert"><b>That didn’t work.</b> ${esc(problem)}</p>` : ''}<p>Sign in with your ${google ? 'Google account (Gmail)' : 'Microsoft account (Outlook.com, Hotmail, Live)'} to have your <b>meetings, notes, journal, photos and files</b> on your phone, tablet and computer.</p>
      <p class="dlg-hint">They're kept in your own ${esc(W.at)}. Notesmith can't see your email or anything else in your ${esc(W.place)}. What's on this ${F.IN_PROGRAM ? 'computer' : 'device'} now is added, not replaced.</p>
      ${needId ? field(google ? 'g-id' : 'ms-id', google ? 'Client ID' : 'Notesmith’s ID from Microsoft', google ? '….apps.googleusercontent.com' : 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', google ? client.id : S.clientId()) : ''}
      ${needSecret ? field('g-secret', 'Client secret', 'GOCSPX-…', client.secret) : ''}
      ${needId || needSecret ? `<p class="dlg-hint">${google ? `Once on each device, and kept on it. Google shows it when the “TVs and Limited Input devices” client is made; <b>Add secret</b> on <a href="${GOOGLE_CLIENTS}" target="_blank" rel="noopener">Google’s Clients page</a> makes another. Or on a computer that’s signed in: ☁ ✓ › <b>copy it</b>.` : 'Microsoft gives each app an ID when it’s registered with them (once). It isn’t a password.'}</p>` : ''}
      <p class="dlg-hint"><button type="button" class="linkish" id="other-cloud">Use ${google ? 'a Microsoft account (Outlook)' : 'a Google account (Gmail)'} instead</button></p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: `Sign in with ${W.company}`, value: 'ok', primary: true }],
    onOpen: (d) => {
      d.querySelector('#other-cloud').addEventListener('click', () => d.close('other'));
      const i = d.querySelector('#g-id'), k = d.querySelector('#g-secret');
      // pasted with its label, with quotes, or the ID and the secret together: each goes to its own box, by itself
      const put = (t) => { const g = fromGoogle(t), is = !!((i && g.id) || (k && g.secret)); if (i && g.id) i.value = g.id; if (k && g.secret) k.value = g.secret; return is; };
      for (const x of [i, k]) if (x) {
        x.addEventListener('paste', (e) => { if (put((e.clipboardData && e.clipboardData.getData('text')) || '')) e.preventDefault(); });
        x.addEventListener('input', () => { const g = fromGoogle(x.value), v = x.value.trim(); if ((g.id && g.id !== v) || (g.secret && g.secret !== v)) put(x.value); });
      }
    },
  });
  if (r.value === 'other') return signInDialog(google ? 'ms' : 'google');
  if (r.value !== 'ok') return;
  const val = (n) => { const i = r.form.elements.namedItem(n); return i ? i.value.trim() : ''; };
  if (google && (needId || needSecret)) {
    const id = needId ? val('g-id') : client.id, typed = needSecret ? val('g-secret') : client.secret;
    const secret = /^[\w-]{28}$/.test(typed) && !typed.startsWith('GOCSPX') ? 'GOCSPX-' + typed : googleSecret(typed) || typed;      // only its second line was copied
    S.setGoogleClient(id, secret);
    if (!/^\S+\.apps\.googleusercontent\.com$/.test(id)) return signInDialog(w, 'That isn’t a client ID from Google: it ends in .apps.googleusercontent.com.');
    if (!/^[\w-]{10,}$/.test(secret)) return signInDialog(w, !secret ? 'The client secret is missing.' : /googleusercontent/.test(secret) ? 'That’s the client ID. This box is for the client secret, which starts with GOCSPX-.' : 'That isn’t the whole client secret: it’s GOCSPX- and 28 more characters. Google shows all of it only when it’s made, so if you see dots or stars, use Add secret on Google’s Clients page and copy the new one.');
  } else if (needId) {
    if (!/^[0-9a-f-]{36}$/i.test(val('ms-id'))) return toast('That isn’t an app ID (it looks like 1a2b3c4d-…, 36 characters)');
    localStorage.setItem('msClientId', val('ms-id'));
  }
  await flush();
  try {
    if (google) return await googleDialog(await S.googleStart());
    if (F.IN_PROGRAM) toast('Sign in in your browser, then come back here', null, null, 60000);
    await S.signIn();
    await setSynced();
  } catch (e) { signInFailed(e); }
}
function signInFailed(e) {
  if (S.which() === 'google') { const m = String(e.message || e); return signInDialog('google', m[0].toUpperCase() + m.slice(1)); }      // it stays on the screen, with what was entered
  toast('Couldn’t sign in: ' + (e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), null, null, 9000);
}
/** Google's code, and waiting until it's entered on Google's page (here, or on any other device). */
async function googleDialog(p) {
  let bad = null;
  const r = await dialog({
    title: 'Allow Notesmith on Google',
    body: `<p>Enter this code on Google’s page, choose your account, and allow Notesmith:</p>
      <p class="g-code" id="g-code">${esc(p.code)}</p>
      <p><button type="button" class="primary g-open" id="g-open">Copy the code and open Google</button></p>
      <p class="dlg-hint">Or open <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url.replace(/^https?:\/\/(www\.)?/, ''))}</a> on any phone or computer. If Google says it hasn’t verified the app, that’s because Notesmith is your own.</p>
      <p class="g-wait" role="status">Waiting for Google…</p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }],
    onOpen: (d) => {
      d.querySelector('#g-open').addEventListener('click', () => {
        const w = d.querySelector('.g-wait');
        try { navigator.clipboard.writeText(p.code).catch(() => {}); } catch { /* not allowed: it's on the screen */ }
        window.open(p.url, '_blank', 'noopener');
        w.textContent = 'Waiting for Google… come back here when you’ve allowed it.';
      });
      S.googleWait(p, () => !d.open).then((ok) => { if (ok) d.close('in'); }, (e) => { bad = e; d.close('bad'); });
    },
  });
  if (r.value === 'in') return setSynced();
  if (bad) return signInFailed(bad);
  S.googleForget();
}
/** Signed in (the program): sync at once. */
async function setSynced() {
  drawSync();
  toast('Signed in: syncing your notebook…', null, null, 60000);
  await S.syncNow();
  if (syncState.state === 'idle') toast('Synced');
}

// ---------- search everything (Ctrl+K), like Logseq: pages, lines, documents ----------

const lineText = (t) => t.replace(/\[\[(\d{4}-\d\d-\d\d)\]\]/g, (m, d) => (J.isDayName(d) ? J.dayWords(d) : m)).replace(J.REF_RE, (_, id) => { const r = lineById(id); return r ? '“' + r.item.text + '”' : '…'; })
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|__|~~|==/g, '');
/** What was said, with who said it, if that voice has a name. */
const byName = (text, who) => (who && who.name ? `${who.name}: ${text}` : text);
/** What a document says, a line at a time, for searching (js/find.js): `only`, on a day or page, the lines filed under a project. */
function passagesOf(n, only = null, project = '') {
  const out = [], put = (text, o) => { if (String(text || '').trim()) out.push({ text: String(text).replace(/\u00a0/g, ' ').trim(), kind: 'text', label: '', ctx: o.label || '', at: null, ...o }); };
  const heard = (id, at) => { const s = (n.said && n.said[id] && n.said[id].words && n.said[id]) || SD.saidIn(all, id), voices = SD.voicesOf(s); for (const [sec, text] of SD.wordsOf(s) || []) put(byName(text, SD.whoAt(s, sec, voices)), { kind: 'said', label: `🎙 ${SD.clockOf(sec)}`, ctx: 'Recording', at: { ...at, said: id, sec } }); };
  if (J.isOutline(n)) {
    const up = [];
    for (const it of J.itemsOf(n)) {
      const tk = J.taskOf(it.text), raw = J.noSounds(only ? PR.untag(it.text, project) : it.text), tk2 = J.taskOf(raw), t = lineText(tk2 ? tk2.rest : raw).replace(/^(#{1,3}|>)\s+/, '').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/`|<\/?u>/g, '').replace(/^([A-Za-z][\w -]{0,30}?)::\s*/, '$1: ').trim();
      up.length = Math.min(up.length, it.indent);
      if (!only || only.has(it.id)) put(t, { lvl: it.indent, at: { item: it.id }, label: clip(up[up.length - 1] || '', 40), ctx: up.join(' '), pre: tk ? (tk.done ? '☑' : '☐') : '', done: !!tk && tk.done });
      for (const s of J.soundsIn(it.text)) if (!only || only.has(it.id)) put(s.name, { kind: 'file', at: { item: it.id }, label: 'Recording' });
      for (const p of J.photosIn(it.text)) if (!only || only.has(it.id)) put(p.desc, { kind: 'file', at: { item: it.id }, label: 'Photo', ctx: t });
      up[it.indent] = t; for (let i = 0; i < it.indent; i++) up[i] = up[i] || '';
    }
    for (const it of J.itemsOf(n)) if (!only || only.has(it.id)) for (const s of J.soundsIn(it.text)) heard(s.id, { item: it.id });
    return out;
  }
  const m = meetingOf(n), no = m.actions.length ? meetingNo(n) : 0;
  for (const a of m.actions) {
    const num = `${numTag(n)}${itemNum(a, no)}`, late = a.status === 'open' && isISODay(a.due) && a.due < todayISO(), at = { ai: a.id }, done = a.status === 'closed';
    const label = [a.owner, done ? 'Closed' : a.status === 'hold' ? 'On hold' : a.due && `${late ? 'overdue, ' : 'due '}${fmtDue(a.due)}`].filter(Boolean).join(' · ');
    put(a.text, { kind: 'item', owner: a.owner, key: a.id, pre: num, label, at, done, ctx: `${num} ${a.owner}` });
    if (a.owner) out.push({ text: a.owner, kind: 'item', key: a.id + 'o', pre: num, label: clip(a.text, 60), ctx: a.text, at, weak: true });
    for (const t of a.note.split('\n')) put(t.replace(BULLET_RE, ''), { kind: 'item', key: a.id + 'n', label: `Note on ${num}`, at, ctx: `${a.text} ${a.owner}` });
    put(a.nextAct, { kind: 'item', key: a.id + 'x', label: ['Next action', nextOwnerOf(a)].filter(Boolean).join(' · '), at, ctx: a.text });
    for (const f of a.files) put(f.name, { kind: 'file', key: f.media, label: `File on ${num}`, at, ctx: a.text });
  }
  let head = '';
  for (const b of n.blocks || []) {
    if (b.type === 'text') {
      if (b.head) { head = b.head; put(b.head, { label: 'Topic', at: { blk: b.id, k: -1 }, topic: true }); }
      let k = 0;
      const to = getFmt(b).filter((r) => pageOf(r[2].a));
      for (const t of String(b.text || '').split('\n')) {
        const its = to.filter((r) => r[0] < k + t.length && r[1] > k).map((r) => pageOf(r[2].a).toLowerCase());
        put(t.replace(BULLET_RE, ''), { at: { blk: b.id, k }, label: head, lvl: Math.floor(/^[\s\u00a0]*/.exec(t)[0].replace(/\t/g, '    ').length / 4), ...(its.length ? { to: its } : {}) });
        k += t.length + 1;
      }
    } else if (b.type === 'ink') put(b.recognized, { at: { blk: b.id }, label: 'Handwriting' });
    else if (b.type === 'photo') put(b.desc, { kind: 'file', at: { blk: b.id }, label: 'Photo', ctx: head });
    else put(b.name, { kind: 'file', at: { blk: b.id }, label: 'File', ctx: head });
  }
  if (n.mail) for (const [k, v] of ML.mailWords(n.mail, mailDay)) if (k !== 'Sent') put(v, { label: k, ...(k === 'From' ? {} : { weak: true }) });
  put(m.purpose, { label: 'Purpose' }); put(m.location, { label: 'Where', weak: true });
  put(m.attendees.map(personLabel).join(', '), { label: 'Who came', weak: true });
  if (RL.isRecord(n)) { const r = RL.recOf(n); put([r.ref, r.result].filter(Boolean).join(' · '), { label: RL.label(n) }); for (const x of r.moves) put([x.who, x.note].filter(Boolean).join(': '), { label: `${RL.label(n)} · ${fmtDue(x.at)}` }); }
  if (n.clue) for (const t of clueTexts(n.clue)) put(t, { label: 'Clue' });
  if (CK.isCheck(n)) for (const x of CK.checkOf(n).items) if (!x.head) put(x.note ? `${x.text}: ${x.note}` : x.text, { label: CK.STATES[x.st] || 'Not checked', at: { ck: x.id }, done: x.st === 'ok' });
  for (const b of n.blocks || []) if (b.type === 'file' && F.kindOf(b.name) === 'audio') heard(b.media, { blk: b.id });
  return out;
}
const BULLET_RE = /^\s*(?:[•◦▪‣–*-]|\d+[.)]|[a-z][.)])[\s\u00a0]+/;
const clip = (t, k) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > k ? s.slice(0, k - 1).trimEnd() + '…' : s; };
/** What's searched: everything (an agenda kept as it was is in its minutes), or a project: its documents, and what's filed under it on days and pages. */
function findDocs(project = '', test = () => true) {
  const doc = (n, only = null) => {
    const meet = isMeeting(n), rec = RL.isRecord(n), day = J.isJournal(n), at = meet ? meetingDate(n) : day ? n.day + 'T12' : J.isPage(n) ? n.updated || '' : rec ? n.updated || n.created : n.created || '', title = noteTitle(n), p = projectOf(n);
    return { id: n.id, title, project: p, at: String(at), meeting: meet, record: rec, icon: day ? '📅' : J.isPage(n) ? '📄' : meet ? '👥' : rec ? '🗂' : CK.isCheck(n) ? '☑' : '🗒', passages: passagesOf(n, only, project),
      small: [day ? 'Journal' : rec ? '' : typeOf(n).label, !project && p && !title.toLowerCase().includes(p.toLowerCase()) && p, !day && numDate(at)].filter(Boolean).join(' · ') };
  };
  if (!project) return all.filter((n) => test(n) && !(n.agendaOf && all.some((x) => x.id === n.agendaOf))).map((n) => doc(n));
  const its = projectDocs(project).filter(test), has = new Set(projectDocs(project).map((n) => n.id));
  return [...its.map((n) => doc(n)), ...(PR.canTag(project) ? J.linkedRefs(all, project, null) : []).filter((g) => !has.has(g.note.id) && test(g.note)).map((g) => doc(g.note, new Set(g.lines.flatMap((l) => [l.item, ...l.sub]).map((x) => x.id))))];
}
/** Open a document at a line of it, lit up for a moment: { item } (a day's or page's line), { ai } (an action item), { blk, k } (where in a text box). */
function openAt(id, at) {
  const n = all.find((x) => x.id === id);
  if (!n) return toast('That isn’t here any more');
  if (RL.isRecord(n) && !(at && at.blk)) return recordDialog(n);
  if (at && at.said) setTimeout(() => showHeard(id, at), 250);
  if (at && at.item) return openLine(id, at.item);
  if (at && at.ai) return openAction(id, at.ai);
  location.hash = '#/n/' + id;
  if (at && at.ck) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => flashCheck(id, at.ck), 60)));
  if (at && at.blk) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => flashAt(id, at), 60)));
}
/** What was said then, in its recording (unfolded, if only its name shows). */
function showHeard(id, at, tries = 12) {
  if (!cur || cur.id !== id) return;
  const e = at.blk && $(`#blocks > .blk-file[data-id="${CSS.escape(at.blk)}"]`);
  if (e && e.dataset.view === 'name') $('.fl-toggle', e).click();
  const b = SD.showSaid(at.said, at.sec);
  if (b) b.scrollIntoView({ block: 'nearest' }); else if (tries) setTimeout(() => showHeard(id, at, tries - 1), 120);
}
function flashAt(id, { blk, k = null }) {
  const el = cur && cur.id === id && $(`#blocks > .blk[data-id="${CSS.escape(blk)}"]`), sc = $('#note-scroll');
  if (!el || !el.offsetParent) return;
  const ta = k !== null && k >= 0 && $('.tb-ta', el), lt = lineHeight(), b = cur.blocks.find((x) => x.id === blk);
  let box = k === -1 ? $('.tb-head', el) : el, top = 0, h = 0;
  if (ta && b) {                      // that line of it (as many rows as it takes)
    const end = b.text.indexOf('\n', k), a = caretPos(ta, b.text.slice(0, k)).y, z = caretPos(ta, b.text.slice(0, end < 0 ? b.text.length : end)).y;
    box = ta.parentElement; top = ta.offsetTop + a - lt * 0.76; h = z - a + lt;
  }
  const f = document.createElement('div');
  f.className = 'at-flash'; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = h ? `top:${top}px;height:${h}px` : 'top:0;bottom:0';
  box.append(f);
  sc.scrollTop += f.getBoundingClientRect().top - sc.getBoundingClientRect().top - Math.min(160, sc.clientHeight / 3);
  setTimeout(() => f.remove(), 2400);
}
let qsOpen = null, qsLast = { q: '', project: null, kind: '' };
/** 🔍 every line with the words typed, in a project or everywhere. Opened again, it's as it was left. */
function quickSearch(initial = '', project = '') {
  if (qsOpen) { qsOpen.querySelector('input').value = initial; qsOpen.querySelector('input').dispatchEvent(new Event('input')); return; }
  const d = document.createElement('dialog'), again = !initial && qsLast.project === project;
  d.className = 'qs';
  d.setAttribute('aria-label', 'Search');
  d.innerHTML = `<div class="qs-box"><div class="qs-top"><input type="search" class="qs-in" placeholder="${project ? `Search ${esc(project)}` : 'Search everything'}" aria-label="Search" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button type="button" class="qs-x" aria-label="Close">Close</button></div>
    <div class="qs-ks" role="group" aria-label="Show only" hidden></div><p class="qs-say" role="status"></p><ul class="qs-list" role="listbox" aria-label="Results"></ul>
    <p class="qs-help">↑↓ to choose · Enter to open · Esc to close · "two words" finds them together</p></div>`;
  document.body.append(d);
  qsOpen = d;
  const input = d.querySelector('input'), ul = d.querySelector('.qs-list'), ks = d.querySelector('.qs-ks'), say = d.querySelector('.qs-say'), many = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  let rows = [], sel = 0, kind = again ? qsLast.kind : '', max = 40, open = new Set(), docs = null;
  const draw = (keep = false) => {
    const q = input.value.trim(), ref = /^\(\(([^()]+)\)\)$/.exec(q), words = F_.wordsOf(q), top = ul.scrollTop;
    if (!keep) { sel = 0; max = 40; open = new Set(); }
    if (ref) {                     // where a line is referred to
      const at = all.filter(J.isOutline).flatMap((n) => J.itemsOf(n).filter((it) => it.text.includes(`((${ref[1]}))`)).map((it) => ({ n, it })));
      rows = at.map(({ n, it }) => ({ id: n.id, at: { item: it.id } }));
      ks.hidden = true; say.textContent = '';
      ul.innerHTML = at.map(({ n, it }, i) => `<li class="qs-i qs-line" role="option" data-i="${i}"><span class="qs-t">${esc(lineText(it.text))}</span><span class="qs-w">${esc(whereName(n))}</span></li>`).join('') || '<li class="qs-none">Nothing refers to that line</li>';
    } else if (!words.length) {    // nothing typed: the latest
      const last = (project ? projectDocs(project) : all.filter((x) => !x.agendaOf && !(J.isOutline(x) && !J.journalLines(x).length))).sort((a, b) => (b.updated > a.updated ? 1 : -1)).slice(0, 10);
      rows = last.map((n) => ({ id: n.id, at: null }));
      ks.hidden = true;
      say.textContent = last.length ? 'The latest. Type a word to look in every meeting, action item, note and page.' : '';
      ul.innerHTML = last.map((n, i) => `<li class="qs-i qs-doc" role="option" data-i="${i}"><span class="qs-ic" aria-hidden="true">${J.isJournal(n) ? '📅' : J.isPage(n) ? '📄' : isMeeting(n) ? '👥' : RL.isRecord(n) ? '🗂' : '🗒'}</span><span class="qs-t">${esc(noteTitle(n))}</span><span class="qs-w">${esc(J.isOutline(n) ? (J.isPage(n) ? 'Page' : 'Journal') : RL.isRecord(n) ? '' : typeOf(n).label)}</span></li>`).join('') || '<li class="qs-none">Nothing written yet</li>';
    } else {
      const r = F_.find(docs || (docs = findDocs(project)), words, kind);
      const chips = F_.chipsHTML(r.sum, kind);
      if (ks.innerHTML !== chips) ks.innerHTML = chips;
      ks.hidden = !chips;
      say.textContent = r.groups.length ? [r.lines && many(r.lines, 'line'), `${r.lines ? 'in ' : ''}${many(r.groups.length, 'document')}`, r.groups.length > 1 && !r.part && '· the latest first'].filter(Boolean).join(' ') : '';
      [ul.innerHTML, rows] = F_.listHTML(r.groups, words, { open, max });
      const name = tidy(q.replace(/["“”[\]]/g, ''));
      const pin = project || focusProject();
      if (r.groups.length && name.length > 2 && !pageFor(name, pin) && !projectNamed(name)) { ul.insertAdjacentHTML('beforeend', `<li class="qs-i qs-make" role="option" data-i="${rows.push({ make: name }) - 1}"><span class="qs-ic" aria-hidden="true">📄</span><span class="qs-t">Make a page called “${esc(name)}”</span><span class="qs-w">${pin ? `In ${esc(pin)}: it gathers its lines, and new ones` : 'It gathers these lines, and new ones'}</span></li>`); }
      if (r.groups.length && project) ul.insertAdjacentHTML('beforeend', `<li class="qs-i qs-make qs-wide" role="option" data-i="${rows.push({ wide: 1 }) - 1}"><span class="qs-ic" aria-hidden="true">🔍</span><span class="qs-t">Search every project for “${esc(tidy(q))}”</span></li>`);
      if (!r.groups.length) ul.innerHTML = `<li class="qs-none">Nothing${project ? ` in ${esc(project)}` : ''} has ${words.length > 1 ? `all of these: ${esc(words.join(', '))}` : `“${esc(words[0])}”`}${kind ? ' of this kind' : ''}.${project ? ' <button type="button" class="pp-l qs-all">Search everything</button>' : ''}</li>`;
    }
    if (keep) ul.scrollTop = top; else ul.scrollTop = 0;
    light();
  };
  const light = (show) => { for (const x of ul.children) { const on = x.dataset.i !== undefined && +x.dataset.i === sel; x.classList.toggle('qs-on', on); if (x.dataset.i !== undefined) x.setAttribute('aria-selected', on); if (on && show) x.scrollIntoView({ block: 'nearest' }); } };
  const pick = (i) => {
    let r = rows[i];
    if (!r) return;
    if (!r.at && rows[i + 1] && rows[i + 1].id === r.id && rows[i + 1].at && J.isJournal(all.find((x) => x.id === r.id))) r = rows[i + 1];      // (a day: at the line found, that may be another project's)
    if (r.more !== undefined) { if (r.more) open.add(r.more); else max += 40; draw(true); return; }
    if (r.wide) { const q = input.value; d.addEventListener('close', () => quickSearch(q), { once: true }); d.close(); return; }
    d.close();
    if (r.make) return makePage(r.make, project || focusProject());
    openAt(r.id, r.at);
  };
  const move = (k) => { ul.classList.add('keys'); if (rows.length) { sel = (sel + k + rows.length) % rows.length; light(true); } };
  input.addEventListener('input', () => draw());
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); move(e.key === 'ArrowDown' ? 1 : -1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (IS_DESKTOP || !input.value.trim()) pick(sel); else input.blur(); }      // (on a phone or iPad, Search puts the keyboard away: all the room is for the results)
    else if (e.key === 'Escape') { e.preventDefault(); d.close(); }
  });
  ks.addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) { kind = b.dataset.kind; draw(); } });
  ul.addEventListener('click', (e) => { if (e.target.closest('.qs-all')) { const q = input.value; d.addEventListener('close', () => quickSearch(q), { once: true }); d.close(); return; } const li = e.target.closest('.qs-i'); if (li) { sel = +li.dataset.i; pick(sel); } });
  if (!IS_DESKTOP) ul.addEventListener('touchmove', () => { if (document.activeElement === input && input.value.trim()) input.blur(); }, { passive: true });
  d.querySelector('.qs-x').addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { qsLast = /^\(\(/.test(input.value) ? qsLast : { q: input.value, project, kind }; d.remove(); qsOpen = null; });
  input.value = initial || (again ? qsLast.q : '');
  draw();
  d.showModal();
  input.focus();
  if (again && input.value) input.select();
}
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); quickSearch(); }
});

/** A file or folder on the computer, from a link on a page: opened in its own program (Shift: shown in its folder). */
async function openLinkedFile(path, reveal = false) {
  if (!F.IN_PROGRAM) {
    try { await navigator.clipboard.writeText(path); } catch { /* not allowed: just say */ }
    return toast(`It opens in the Notesmith program on your computer. Its path is copied: ${path}`, null, null, 7000);
  }
  if (reveal) return window.notesmithDesktop.reveal(path);
  if (/\.(exe|bat|cmd|com|ps1|vbs|vbe|js|jse|wsf|wsh|msi|msp|scr|lnk|hta|cpl|reg|jar)$/i.test(path) &&
    !(await confirmBox(`This link runs a program: ${path}. Run it?`, 'Run it', false))) return;
  const r = await window.notesmithDesktop.open(path);
  if (r === 'missing') toast(`It isn’t there any more (moved, renamed or deleted): ${path}`, null, null, 7000);
  else if (r) toast(r);
}
/** Files or folders dropped on a page or a day, in the program: links to them, on the line they're dropped on. */
async function dropLinks(e) {
  const dt = e.dataTransfer, out = [], brief = [], n = cur, at = journalUI.lineAt(e.clientX, e.clientY);          // (brief: dragged out of Outlook, say, and only there for a moment)
  for (const it of dt && dt.items ? [...dt.items] : []) {
    if (it.kind !== 'file') continue;
    const entry = it.webkitGetAsEntry ? it.webkitGetAsEntry() : null, file = it.getAsFile(), path = file ? window.notesmithDesktop.pathOf(file) : '';
    if (path && F.fleeting(path)) brief.push(file); else if (path) out.push({ path, dir: !!(entry && entry.isDirectory) });
  }
  for (const f of brief) { const path = await window.notesmithDesktop.keepFile(f.name, await f.arrayBuffer(), ['Attachments']).catch(() => ''); if (path) out.push({ path, dir: false }); }
  if (cur !== n) return;
  if (!out.length) return toast('Those can’t be linked: drop files or folders from the computer');
  journalUI.addLinks(out, at);
}
function renderDay() {
  if (!cur || !J.isOutline(cur)) { journalBox.hidden = true; journalBox.innerHTML = ''; return; }
  journalBox.hidden = false;
  sentNow = sentMap();
  J.renderJournal(journalBox, journalCtx());
  paperLines();
}
/** A day or a page on lined or graph paper: its words sit on the lines, and what's between them (photos, sounds) takes whole lines. */
function paperLines() {
  const ul = $('.jn-items', journalBox), lt = parseFloat($('#note-pane').style.getPropertyValue('--lt')) || 28;
  onPaper.disconnect();
  if (!ul || !$('#note-pane').dataset.sheet) { if (ul) for (const li of ul.children) li.style.paddingBottom = ''; return; }
  const cs = getComputedStyle(ul), g = (paperLines.g ||= document.createElement('canvas').getContext('2d'));
  g.font = `${cs.fontSize} ${cs.fontFamily}`;
  const m = g.measureText('x'), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
  ul.style.setProperty('--b0', Math.round(up ? (lt - up - down) / 2 + up : lt * 0.72) + 'px');
  wholeLines();
  onPaper.observe(ul);
}
function wholeLines() {
  const ul = $('.jn-items', journalBox), lt = lineHeightOf(ul), all = ul ? [...ul.children] : [];
  const need = all.map((li) => { const h = li.getBoundingClientRect().height - (parseFloat(li.style.paddingBottom) || 0), d = Math.ceil(h / lt - 0.03) * lt - h; return h && d > 0.4 ? d : 0; });
  all.forEach((li, i) => { const v = need[i] ? need[i].toFixed(2) + 'px' : ''; if (li.style.paddingBottom !== v) li.style.paddingBottom = v; });
}
const lineHeightOf = () => parseFloat($('#note-pane').style.getPropertyValue('--lt')) || 28;
const onPaper = new ResizeObserver(() => { if ($('#note-pane').dataset.sheet) wholeLines(); });
/** ⋯ › Paper… for a day or a page. */
async function pickPaper() {
  const n = cur, day = J.isJournal(n), d = el(`<dialog class="dlg pp-dlg"><form method="dialog"><h2>${day ? 'Paper for your days' : 'Paper for this page'}</h2>
    <h3>Lined</h3><div class="sp-papers"><button type="button" class="sp-paper sp-none" data-sheet-pick=""><span>None</span></button>${OUTLINE_PAPERS.filter((k) => PP.LINED[k]).map((k) => paperSwatch(k, PAPERS[k])).join('')}</div>
    <h3>Graph paper</h3><div class="sp-papers sp-graphs">${Object.keys(PP.GRAPH).map((k) => paperSwatch(k, PAPERS[k])).join('')}</div>
    <div class="dlg-buttons"><button class="primary" value="ok">Done</button></div></form></dialog>`);
  const light = () => { for (const b of $$('.sp-paper', d)) b.setAttribute('aria-pressed', String((b.dataset.paper || '') === sheetOf(n))); };
  d.addEventListener('click', (e) => {
    const b = e.target.closest('.sp-paper');
    if (!b) { if (e.target === d) d.close(); return; }
    const k = b.dataset.paper || '';
    if (day) setPref('dayPaper', k); else { pushUndo(); if (k) n.sheet = k; else delete n.sheet; save(); }
    applyStyle(); light();
  });
  d.addEventListener('close', () => d.remove());
  document.body.append(d); light(); d.showModal();
}
/** Open a day's page (made when it's first opened; a day left empty isn't kept). */
async function openDay(day = J.dayKey()) {
  let n = all.find((x) => J.isJournal(x) && x.day === day);
  if (!n) {
    n = newNote('journal');
    n.day = day;
    n.items = [J.newItem()];
    if (day !== J.dayKey()) n.created = new Date(day + 'T12:00:00').toISOString();
    all.unshift(n);
  }
  location.hash = '#/n/' + n.id;
}
/** [[A page]] or #a-page: the page (or document) with that title, or a new page (kept once it's written on), in the project the link is in. */
async function openPage(title, project = hereProject()) {
  const name = String(title).trim(), t = name.toLowerCase(), pr = projectNamed(name), k = rosterKey(project);
  if (J.isDayName(name)) return openDay(name);
  if (pr) return goProject(pr);
  const doc = (f) => all.find((x) => !J.isOutline(x) && f(x) && noteTitle(x).trim().toLowerCase() === t);
  const n = pageFor(name, project) || (k && doc((x) => rosterKey(projectOf(x)) === k)) || doc(() => true);
  if (n) { location.hash = '#/n/' + n.id; return; }
  const p = Object.assign(newNote('page'), { title: name, project: projectNamed(project) });
  delete p.folder;
  all.unshift(p);
  location.hash = '#/n/' + p.id;
  sayOther(p);
}
/** A new page whose name another project's page has as well: said, with the way there. */
function sayOther(p) {
  const o = p.project && all.find((x) => x !== p && J.isPage(x) && projectOf(x) && tidy(x.title).toLowerCase() === tidy(p.title).toLowerCase());
  if (o) toast(`A new page, for ${p.project}. ${projectOf(o)} has a “${noteTitle(o)}” too`, 'Open that one', () => { location.hash = '#/n/' + o.id; }, 7000);
}
// ---------- pages: all of them, what each gathers, and the buttons for writing on one ----------

/** A page or day as a Markdown file, as Logseq and others keep them: a bullet a line, a tab for each step in. */
const saveMarkdown = (n) => shareFile(new File([J.itemsOf(n).filter((it) => it.text.trim()).map((it) => `${'\t'.repeat(it.indent)}- ${it.text.replace(/^[A-Za-z][\w -]{0,30}?(?=::)/, (m) => m.trim().replace(/ +/g, '-')).replace(/\n/g, '\n' + '\t'.repeat(it.indent) + '  ')}`).join('\n') + '\n'], `${noteTitle(n).replace(/[\\/:*?"<>|]/g, '-')}.md`, { type: 'text/markdown' }));
/** A page made on purpose: kept though nothing's written on it yet (it gathers lines all the same). */
async function makePage(raw, project = focusProject(), kind = '') {
  const name = tidy(String(raw).replace(/[[\]]/g, ' ')), pr = projectNamed(name);
  if (!name) return;
  if (pr) return goProject(pr);
  const was = pageFor(name, project);
  if (was) { location.hash = '#/n/' + was.id; return; }
  const p = Object.assign(newNote('page'), { title: name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1) : name, project, kept: 1 });
  delete p.folder;
  if (kind) p.items = [J.newItem('Kind:: ' + kind), J.newItem()];
  all.unshift(p);
  openNote(p.id);
  location.hash = '#/n/' + p.id;
  sayOther(p);
  await flush(p);
  renderList();
}
async function newPageIn(project) {
  const r = await dialog({ title: project ? `New page in ${project}` : 'New page', body: '<input id="page-name" class="info-input" placeholder="What it’s about: Boilers, Façade mockup…" aria-label="The page’s name" autocomplete="off"><p class="dlg-hint">It starts with every line your meetings and notes already have about it.</p>',
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Make it', value: 'ok', primary: true }], onOpen: (d) => d.querySelector('#page-name').focus() });
  if (r.value === 'ok') makePage(r.form.querySelector('#page-name').value, project);
}
function starPage(n) {
  if (!n) return;
  if (n.star) delete n.star; else n.star = 1;
  if (n === cur) { save(); renderDay(); } else { n.updated = now(); noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message)); renderList(); syncSoon(); }
}
async function otherNames() {
  const n = cur;
  if (!n || !J.isPage(n)) return;
  const r = await dialog({ title: `Other names for “${noteTitle(n)}”`, body: `<input id="page-aka" class="info-input" value="${esc(J.aliasesOf(n).join(', '))}" placeholder="DFB, heating plant" aria-label="Other names" autocomplete="off"><p class="dlg-hint">With a comma between them. Lines with any of them show on this page, and a link to one of them opens it.</p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'OK', value: 'ok', primary: true }], onOpen: (d) => d.querySelector('#page-aka').focus() });
  if (r.value !== 'ok' || cur !== n) return;
  const names = [...new Set(r.form.querySelector('#page-aka').value.split(',').map((x) => tidy(x.replace(/[[\]]/g, ''))).filter(Boolean))], its = J.itemsOf(n), at = its.findIndex((x) => /^alias::/i.test(x.text));
  pushUndo();
  if (at >= 0 && !names.length) its.splice(at, 1); else if (at >= 0) its[at].text = 'alias:: ' + names.join(', '); else if (names.length) its.unshift(J.newItem('alias:: ' + names.join(', ')));
  save();
  renderDay();
  drawBrain(true);
}

/** Under a page: every line that says its name, from every meeting, note, page and day. It's looked up a moment after the page is drawn. */
const brainBox = el('<section class="jn-refs jn-brain" aria-label="Mentioned in"></section>');
let brain = { id: '', kind: '', wide: false, open: new Set(), max: 8, rows: [], html: '', t: 0, at: 0 };
function drawBrain(again = false) {
  const slot = $('.jn-brain', journalBox);
  if (!slot || !cur) return;
  const fresh = brain.id !== cur.id;
  if (fresh) { clearTimeout(brain.t); brain = { id: cur.id, kind: '', wide: false, open: new Set(), max: 8, rows: [], html: '', t: 0, at: 0 }; brainBox.innerHTML = ''; }
  if (slot !== brainBox) slot.replaceWith(brainBox);
  if (fresh || again) { clearTimeout(brain.t); brain.t = setTimeout(fillBrain, 20); }
  else if (Date.now() - brain.at > 4000) { clearTimeout(brain.t); brain.t = setTimeout(() => { if (journalUI.editing) drawBrain(); else fillBrain(); }, 1500); }
}
function fillBrain() {
  if (!cur || cur.id !== brain.id || !J.isPage(cur)) return;
  brain.at = Date.now();
  const names = [tidy(cur.title), ...J.aliasesOf(cur)].filter((x) => x.length > 1);
  if (!names.length) { brainBox.innerHTML = brain.html = ''; return; }
  const linked = new Set(refsOf(cur).flatMap((g) => g.lines.flatMap((l) => [l.item, ...l.sub]).map((x) => x.id))), its = projectOf(cur);
  const look = (docs) => F_.mentions(docs.filter((d) => d.id !== cur.id), names, { kind: brain.kind, skip: (id, p) => !!(p.at && p.at.item && linked.has(p.at.item)) });
  const r = look(findDocs(brain.wide ? '' : its)), more = its && !brain.wide ? look(findDocs()).lines - r.lines : 0;          // (a project's page: what the project has on it)
  const [list, rows] = F_.listHTML(r.groups, r.words, { open: brain.open, max: brain.max, lines: 6 });
  const html = PG.mentionsHTML({ count: r.lines, docs: r.groups.length, kind: brain.kind, html: list, names, project: its, wide: brain.wide, more }, F_.chipsHTML(r.sum, brain.kind));
  brain.rows = rows;
  if (html !== brain.html) brainBox.innerHTML = brain.html = html;
}
brainBox.addEventListener('click', (e) => {
  const k = e.target.closest('[data-kind]'), li = e.target.closest('.qs-i'), r = li && brain.rows[+li.dataset.i];
  if (k) { brain.kind = k.dataset.kind; brain.open = new Set(); brain.max = 8; fillBrain(); } else if (e.target.closest('[data-wide]')) { brain.wide = !brain.wide; brain.kind = ''; brain.open = new Set(); brain.max = 8; fillBrain(); } else if (e.target.closest('[data-aka]')) otherNames();
  else if (r && r.more !== undefined) { if (r.more) brain.open.add(r.more); else brain.max += 20; fillBrain(); } else if (r) openAt(r.id, r.at);
});

/** The buttons over the keyboard while a line of a page or day is written, on a phone or iPad. */
const jnBar = $('#jn-bar');
function lineBar(on) {
  const show = on && !IS_DESKTOP && !!cur && J.isOutline(cur);
  if (jnBar.hidden !== show) return;
  jnBar.hidden = !show;
  if (show) jnBar.querySelector('[data-jn="kbd"]').setAttribute('aria-pressed', String(kbdOn()));
  const e = show && journalUI.editing;
  if (e) requestAnimationFrame(() => { if (e.ta.isConnected) e.ta.closest('.jn-item').scrollIntoView({ block: 'nearest' }); });
}
jnBar.addEventListener('touchstart', (e) => { if (e.target.closest('button')) e.preventDefault(); }, { passive: false });       // (the line keeps the cursor, and the keyboard stays)
jnBar.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-jn]');
  if (!b) return;
  e.preventDefault();
  const k = b.dataset.jn, ed = journalUI.editing;
  if (k === 'kbd') {          // (iOS reads inputmode only when a field gets the focus: the line loses it and gets it back)
    const at = ed && ed.ta.selectionStart;
    setKeyboard(!kbdOn());
    jnBar.querySelector('[data-jn="kbd"]').setAttribute('aria-pressed', String(kbdOn()));
    if (ed) { setInputMode(ed.ta); ed.ta.blur(); ed.ta.focus({ preventScroll: true }); ed.ta.setSelectionRange(at, at); }
    return;
  }
  if (!ed) return;
  if (k === 'proj') return void setTimeout(() => tagLine(b, ed.id), 0);
  if (k === 'slash') { const ta = ed.ta, s = ta.selectionStart; ta.setRangeText((s && !/\s$/.test(ta.value.slice(0, s)) ? ' ' : '') + '/', s, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); return; }
  if (k === 'bksp' || k === 'enter') { const ta = ed.ta; if (!ta.dispatchEvent(new KeyboardEvent('keydown', { key: k === 'enter' ? 'Enter' : 'Backspace', bubbles: true, cancelable: true })) || k === 'enter') return; const s = ta.selectionStart, z = ta.selectionEnd; if (s === z && !s) return; ta.setRangeText('', s === z ? s - 1 : s, z, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); return; }
  journalUI.act(k);
});
jnBar.addEventListener('click', (e) => { const b = e.target.closest('[data-jn]'); if (b && e.detail === 0 && journalUI.editing) journalUI.act(b.dataset.jn); });       // (VoiceOver)

// ---------- fact sheets (js/facts.js): a page's set facts, and every page of a kind in a table ----------

/** The kinds of pages: Map(key → { name, facts (their names, in order), count (pages) }). The ones to begin with, your own, and any a page has. */
function factKinds() {
  const out = new Map(Object.entries(FS.STARTERS).map(([name, facts]) => [FS.factKey(name), { name, facts: [...facts], count: 0 }]));
  for (const [k, x] of Object.entries(readMap('factKinds'))) if (x && x.name) out.set(k, { name: String(x.name), facts: (Array.isArray(x.facts) ? x.facts : []).map(String), count: 0 });
  const ways = new Map();          // (a kind of your own: called what most of its pages call it)
  for (const n of all) {
    const kind = J.isPage(n) ? FS.factsOf(J.itemsOf(n)).kind : '', k = FS.factKey(kind);
    if (!k) continue;
    if (!out.has(k)) { out.set(k, { name: kind, facts: [], count: 0 }); ways.set(k, new Map()); }
    out.get(k).count++;
    if (ways.has(k)) ways.get(k).set(kind, (ways.get(k).get(kind) || 0) + 1);
  }
  for (const [k, w] of ways) out.get(k).name = [...w].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0][0];
  return out;
}
/** What a fact says, as it's shown: a page's name in it leads there. */
const factHTML = (n, value) => { const p = value.length < 80 && !value.includes('[[') ? pageFor(value, projectOf(n)) : null; return J.mdInline(p && p !== n ? `[[${value}]]` : value); };
/** A page's facts, at its top: { html, ids (the lines they are) }, or null when it has none. */
function factSheet(n) {
  const its = J.itemsOf(n), f = FS.factsOf(its);
  if (!f.kind && !f.facts.size) return null;
  if (its.every((x) => f.ids.has(x.id) || /^alias::/i.test(x.text))) its.push(J.newItem());          // (a line to write on, under them)
  const kind = factKinds().get(FS.factKey(f.kind)), rows = [], used = new Set(), put = (name, x) => { used.add(FS.factKey(name)); rows.push({ name, key: FS.factKey(name), none: !x || !x.value, html: x && x.value ? factHTML(n, x.value) : '' }); };
  for (const name of kind ? kind.facts : []) if (!used.has(FS.factKey(name))) put(name, f.facts.get(FS.factKey(name)));
  for (const x of f.facts.values()) if (!used.has(x.key)) put(x.name, x);
  return { ids: f.ids, html: FS.sheetHTML({ kind: f.kind, rows, count: kind ? kind.count : 0 }) };
}
/** A page's fact is this now ('': it has none). `quiet`: it's put away without being drawn. */
function setFact(n, name, value) {
  const was = JSON.parse(JSON.stringify(J.itemsOf(n))), v = tidy(value.replace(/\n/g, ' '));
  if (n === cur) pushUndo();
  n.items = FS.putFact(J.itemsOf(n), name, v, J.newItem);
  if (!n.items.length) n.items = [J.newItem()];
  if (n === cur) { renderDay(); save(); } else putNote(n);
  return () => { n.items = was; putNote(n); };
}
/** What the same fact says on other pages, to pick from: of pages of the same kind first, then what's said the most. */
function factSaid(key, kind = '') {
  const said = new Map();
  for (const n of all) if (J.isPage(n)) { const f = FS.factsOf(J.itemsOf(n)), x = f.facts.get(key); if (x && x.value) said.set(x.value, (said.get(x.value) || 0) + (FS.factKey(f.kind) === FS.factKey(kind) ? 1000 : 1)); }
  return [...said].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60).map(([v]) => v);
}
/** A fact, written where it's shown. `done(value, step)`: null when it's left as it was; step: 1 or -1 on Tab. */
function factInput(host, value, said, done) {
  const i = el(`<input class="fs-in" autocomplete="off" autocapitalize="sentences" aria-label="${esc(host.dataset.name || 'Fact')}" list="fs-said">`), list = el(`<datalist id="fs-said">${said.map((x) => `<option value="${esc(x)}"></option>`).join('')}</datalist>`);
  let over = false;
  const end = (v, step = 0) => { if (over) return; over = true; list.remove(); done(v === null || tidy(v) === tidy(value) ? null : v, step); };
  i.value = value; setInputMode(i);
  host.replaceChildren(i); document.body.append(list);
  i.focus({ preventScroll: true }); i.select();
  i.addEventListener('blur', () => end(i.value));
  i.addEventListener('click', (e) => e.stopPropagation());
  i.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); end(i.value); } else if (e.key === 'Escape') { e.preventDefault(); end(null); } else if (e.key === 'Tab') { e.preventDefault(); end(i.value, e.shiftKey ? -1 : 1); }
  });
}
function editFact(v) {
  const n = cur, { key, name } = v.dataset, f = FS.factsOf(J.itemsOf(n)), x = f.facts.get(key), at = $$('.fs-v', journalBox).indexOf(v);
  if (v.querySelector('input')) return;
  factInput(v, x ? x.value : '', factSaid(key, f.kind), (to, step) => {
    if (cur !== n) return;
    if (to !== null) setFact(n, name, to); else renderDay();
    const next = step && $$('.fs-v', journalBox)[at + step];
    if (next) editFact(next);
  });
}
async function factClick(e) {
  const v = e.target.closest('.fs-v'), b = e.target.closest('[data-fs]');
  if (v) return editFact(v);
  if (!b) return;
  if (b.dataset.fs === 'table') location.hash = '#/pages/kind/' + encodeURIComponent(FS.factsOf(J.itemsOf(cur)).kind);
  else if (b.dataset.fs === 'add') addFact();
  else pickKind(b);
}
/** What kind of page it is, from a menu. */
async function pickKind(btn) {
  const n = cur, on = FS.factsOf(J.itemsOf(n)).kind, kinds = [...factKinds().values()].sort((a, b) => b.count - a.count);
  const v = await menu(btn, [{ note: 'What is this page about?' }, ...kinds.slice(0, 30).map((x) => ({ label: x.name, value: 'k:' + x.name, checked: FS.factKey(x.name) === FS.factKey(on) })), { label: 'Another kind…', value: 'new' }, '-',
    ...(on ? [{ label: `Change what ${on} has…`, value: 'edit' }, { label: 'No kind', value: 'none' }] : [{ label: 'Just a fact…', value: 'fact' }])]);
  if (!v || cur !== n) return;
  if (v === 'fact') return addFact();
  if (v === 'edit') return kindDialog(on);
  const to = v === 'new' ? await kindDialog('') : v === 'none' ? '' : v.slice(2);
  if (to === null || cur !== n) return;
  journalUI.done();
  setFact(n, 'Kind', to);
  if (to && IS_DESKTOP) { const first = $('.fs-v.none', journalBox); if (first) editFact(first); }
}
async function addFact() {
  const n = cur, have = FS.factsOf(J.itemsOf(n)).facts, used = [...new Set([...factKinds().values()].flatMap((x) => x.facts))].filter((x) => !have.has(FS.factKey(x))).slice(0, 12);
  const r = await dialog({
    title: 'Add a fact', cls: 'owner-dlg rl-dlg',
    body: `<label class="own-l" for="fa-name">What it is</label><input id="fa-name" name="fact" class="info-input" autocomplete="off" maxlength="30" placeholder="Voltage, warranty, serial number…"><div class="rp-chips">${used.map((x) => `<button type="button" class="rp-chip" data-name="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <label class="own-l" for="fa-val">What it says</label><input id="fa-val" name="says" class="info-input" autocomplete="off">`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Add', value: 'ok', primary: true }],
    onOpen: (d) => { const a = d.querySelector('#fa-name'), b = d.querySelector('#fa-val'); for (const x of [a, b]) setInputMode(x); d.addEventListener('click', (e) => { const c = e.target.closest('[data-name]'); if (c) { a.value = c.dataset.name; b.focus(); } }); a.focus(); },
  });
  const name = factName(r.form.elements.namedItem('fact').value), val = r.form.elements.namedItem('says').value;
  if (r.value !== 'ok' || cur !== n || !name || !tidy(val)) return;
  journalUI.done();
  setFact(n, name, val);
}
/** A fact's name can't have what would end it. */
const factName = (x) => tidy(x.replace(/[^\p{L}\p{N} _-]/gu, ' ').normalize('NFD').replace(/[^\w -]/g, '')).replace(/^[^A-Za-z]+/, '').slice(0, 30);
/** A kind: its name, and the facts each page of it has, in order. Returns its name, or null. */
async function kindDialog(name) {
  const k0 = FS.factKey(name), was = factKinds().get(k0) || { name: '', facts: [] }, used = new Map();
  for (const n of all) if (k0 && J.isPage(n)) { const f = FS.factsOf(J.itemsOf(n)); if (FS.factKey(f.kind) === k0) for (const x of f.facts.values()) used.set(x.key, x.name); }
  const facts = [...was.facts, ...[...used].filter(([k]) => !was.facts.some((x) => FS.factKey(x) === k)).map(([, x]) => x)];
  const r = await dialog({
    title: name ? `What ${name} has` : 'A new kind of page', cls: 'owner-dlg rl-dlg',
    body: `<label class="own-l" for="fk-name">Name</label><input id="fk-name" name="kind" class="info-input" value="${esc(was.name)}" autocomplete="off" maxlength="30" placeholder="Equipment, subcontractor, permit…">
      <label class="own-l" for="fk-facts">Its facts, one on each line</label><textarea id="fk-facts" name="facts" class="info-input" rows="7" placeholder="Number&#10;Filed on&#10;Expires">${esc(facts.join('\n'))}</textarea><p class="dlg-hint">They’re what every page of this kind asks for, and the columns of its table, in this order.</p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }], onOpen: (d) => { for (const x of d.querySelectorAll('.info-input')) setInputMode(x); d.querySelector(name ? '#fk-facts' : '#fk-name').focus(); },
  });
  const to = factName(r.form.elements.namedItem('kind').value), list = r.form.elements.namedItem('facts').value.split('\n').map(factName).filter((x, i, l) => x && !/^(kind|alias)$/i.test(x) && l.findIndex((y) => FS.factKey(y) === FS.factKey(x)) === i);
  if (r.value !== 'ok' || !to) return null;
  const saved = readMap('factKinds');
  saved[FS.factKey(to)] = { name: to, facts: list };
  setPref('factKinds', JSON.stringify(saved));
  if (k0 && to !== was.name) for (const n of all.filter(J.isPage)) if (FS.factKey(FS.factsOf(J.itemsOf(n)).kind) === k0) { n.items = FS.putFact(J.itemsOf(n), 'Kind', to, J.newItem); if (n === cur) save(); else putNote(n); }
  syncSoon();
  if (cur && J.isPage(cur)) renderDay(); else if (atPages && pagesAt.startsWith('k:')) { if (to !== name) location.hash = '#/pages/kind/' + encodeURIComponent(to); else drawPages(); }
  return to;
}

// every page, on one screen: #/pages
const pagesBox = $('#note-pages');
let atPages = false, pagesShown = '', pagesTop = 0, pagesAll = false;
/** Where the links go: { to: Map(page id → how many lines link to it), none: names with no page yet, as { name, project, count } }. */
function linkCounts() {
  const to = new Map(), none = new Map(), known = new Map(), names = allProjects().filter(PR.canTag);
  const add = (raw, project) => {
    const name = tidy(raw), k = rosterKey(project) + '|' + name.toLowerCase();
    if (!name) return;
    if (!known.has(k)) known.set(k, pageFor(name, project));
    const page = known.get(k);
    if (page) to.set(page.id, (to.get(page.id) || 0) + 1); else if (none.has(k)) none.get(k).count++; else none.set(k, { name, project, count: 1 });
  };
  for (const n of all) {
    if (J.isOutline(n)) { const at = projectsIn(n, names); for (const it of J.itemsOf(n)) if (/\[\[|#/.test(it.text)) { const p = at.get(it.id); for (const x of it.text.matchAll(/\[\[([^\]]+)\]\]|(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu)) add(x[1] || x[2], p); } }
    else for (const b of n.blocks || []) if (b.type === 'text' && Array.isArray(b.fmt)) for (const r of b.fmt) if (r[2] && pageOf(r[2].a)) add(pageOf(r[2].a), projectOf(n));
  }
  return { to, none: [...none.values()] };
}
function pagesData() {
  const q = tidy($('.pg-in', pagesBox).value), low = q.toLowerCase(), sort = pref('pageSort', 'new'), links = linkCounts(), its = focusProject(), k = rosterKey(its);
  const pages = all.filter(J.isPage).map((n) => { const also = J.aliasesOf(n), title = noteTitle(n); return { id: n.id, title, project: projectOf(n), its: rosterKey(projectOf(n)) === k, also: also.join(', '), say: clip(J.journalLines(n).map((l) => l.trim().replace(/^- /, '')).filter(FS.notFact).map((l) => lineText(l).replace(/^#+\s+|\[\[|\]\]/g, '')).join(' · '), 110), kind: FS.factsOf(J.itemsOf(n)).kind, links: links.to.get(n.id) || 0, star: !!n.star, at: n.updated || n.created, date: numDate(n.updated || n.created) }; });
  const by = { new: (a, b) => (a.at < b.at ? 1 : -1), az: (a, b) => a.title.localeCompare(b.title), links: (a, b) => b.links - a.links || a.title.localeCompare(b.title) };
  const words = low.split(/\s+/).filter(Boolean), found = pages.filter((p) => words.every((w) => `${p.title} ${p.also} ${p.project} ${p.kind}`.toLowerCase().includes(w))).sort(low ? (a, b) => (b.title.toLowerCase() === low) - (a.title.toLowerCase() === low) || (k ? b.its - a.its : 0) || a.title.length - b.title.length : by[sort] || by.new);
  const wanted = links.none.filter((x) => (!k || !x.project || rosterKey(x.project) === k) && !/^[\d/-]+$/.test(x.name) && !projectNamed(x.name) && !all.some((n) => !J.isOutline(n) && noteTitle(n).trim().toLowerCase() === x.name.toLowerCase())).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 24);
  return { q, project: its, pick: allProjects().length > 0, exact: !!q && !!(pageFor(q, its) || projectNamed(q)), stars: pages.filter((p) => p.star && (!k || p.its || !p.project)).sort(by.az), pages: found, total: pages.length, wanted, sort, all: pagesAll, kinds: [...factKinds().values()].filter((x) => x.count).map((x) => ({ name: x.name, count: pages.filter((p) => FS.factKey(p.kind) === FS.factKey(x.name) && (!k || p.its || !p.project)).length })).filter((x) => x.count) };
}
let pagesAt = '', pagesTops = {}, tableSort = { by: 'title', down: false }, mapper = null, mapSel = '', mapSign = '', mapNear = new Map();          // '' the list, 'k:Equipment' a table, 'map'
/** Every page of a kind, for the table. */
function tableData(kindName) {
  const k0 = FS.factKey(kindName), kind = factKinds().get(k0) || { name: kindName, facts: [] }, its = focusProject(), k = rosterKey(its), q = tidy($('.pg-in', pagesBox).value), cols = new Map(kind.facts.map((x) => [FS.factKey(x), x])), rows = [];
  for (const n of all) {
    if (!J.isPage(n) || (k && projectOf(n) && rosterKey(projectOf(n)) !== k)) continue;
    const f = FS.factsOf(J.itemsOf(n));
    if (FS.factKey(f.kind) !== k0) continue;
    const vals = {}, html = {};
    for (const x of f.facts.values()) { if (!cols.has(x.key)) cols.set(x.key, x.name); vals[x.key] = x.value; html[x.key] = factHTML(n, x.value); }
    rows.push({ id: n.id, title: noteTitle(n), project: projectOf(n), vals, html });
  }
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), found = rows.filter((r) => words.every((w) => `${r.title} ${r.project} ${Object.values(r.vals).join(' ')}`.toLowerCase().includes(w)));
  return { kind: kind.name, project: its, pick: allProjects().length > 0, cols: [...cols].map(([key, name]) => ({ key, name })), rows: FS.inOrder(found, tableSort.by, tableSort.down), sort: tableSort, q, total: rows.length };
}
function editCell(td) {
  const n = all.find((x) => x.id === td.dataset.note), { key, name } = td.dataset, f = n && FS.factsOf(J.itemsOf(n)), x = f && f.facts.get(key), cells = $$('.ft td[data-key]', pagesBox).map((c) => [c.dataset.note, c.dataset.key]), at = cells.findIndex(([a, b]) => a === n.id && b === key);
  if (!n || td.querySelector('input')) return;
  td.style.minWidth = Math.round(td.getBoundingClientRect().width) + 'px';
  factInput(td, x ? x.value : '', factSaid(key, f.kind), (to, step) => {
    if (to !== null) { const back = setFact(n, name, to); toast(`${noteTitle(n)}: ${name} ${tidy(to) ? `is ${clip(tidy(to), 40)}` : 'is empty'} now`, 'Undo', () => { back(); pagesShown = ''; drawPages(); }); }
    if (!atPages) return;
    pagesShown = ''; drawPages();
    const next = step && cells[at + step], c = next && $$('.ft td[data-key]', pagesBox).find((y) => y.dataset.note === next[0] && y.dataset.key === next[1]);
    if (c) { c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); editCell(c); }
  });
}

const MAP_COLORS = ['#1f6f8b', '#b4532a', '#4b7f3a', '#7a4e9c', '#a8842c', '#b23a5e', '#3d5a99', '#3f7f73'], MAP_PLAIN = '#8a7f6a';
/** The pages and what's between them: links written on them, and lines (of meetings, notes, days) with two of their names. */
function mapData() {
  const its = focusProject(), k = rosterKey(its), pages = all.filter((n) => J.isPage(n) && tidy(n.title) && (!k || !projectOf(n) || rosterKey(projectOf(n)) === k)), ids = new Set(pages.map((n) => n.id)), edges = new Map(), names = allProjects().filter(PR.canTag);
  const put = (a, b, w, said) => { if (a === b || !ids.has(a) || !ids.has(b)) return; const key = a < b ? a + ' ' + b : b + ' ' + a, e = edges.get(key) || { a: key.split(' ')[0], b: key.split(' ')[1], w: 0, said: true }; e.w += w; if (!said) e.said = false; edges.set(key, e); };
  for (const n of pages) { const at = projectsIn(n, names); for (const it of J.itemsOf(n)) for (const x of it.text.matchAll(/\[\[([^\]]+)\]\]|(?:^|\s)#([\p{L}\p{N}_\-/]+)/gu)) { const p = pageFor(x[1] || x[2], at.get(it.id)); if (p) put(n.id, p.id, 1, false); } }
  const calls = (n) => [n.id, [n.title, ...J.aliasesOf(n)].map(tidy).filter(Boolean)], by = new Map();
  for (const d of findDocs(its)) { const key = rosterKey(d.project), l = by.get(key) || by.set(key, []).get(key), self = ids.has(d.id) ? d.title + ': ' : ''; for (const p of d.passages) l.push(`${self}${p.ctx || (p.kind === 'text' && p.label) || ''} ${p.text}`); }
  for (const [key, lines] of by) for (const [pair, w] of GR.together(pages.filter((n) => !key || !projectOf(n) || rosterKey(projectOf(n)) === key).map(calls), lines)) { const [a, b] = pair.split(' '); put(a, b, w, true); }
  const kindOf = new Map(pages.map((n) => [n.id, FS.factKey(FS.factsOf(J.itemsOf(n)).kind)])), known = factKinds(), on = new Set(kindOf.values()), first = Object.keys(FS.STARTERS).map(FS.factKey), rank = (k) => (first.indexOf(k) + 1 || 99);
  // the kinds on it, always in the same order, so each keeps its color
  const kinds = new Map([...known].filter(([k]) => on.has(k)).sort(([a, x], [b, y]) => rank(a) - rank(b) || x.name.localeCompare(y.name)).map(([k, x], i) => [k, { name: x.name, color: MAP_COLORS[i % MAP_COLORS.length] }]));
  const nodes = pages.map((n) => { const key = kindOf.get(n.id), kind = key ? kinds.get(key).name : ''; return { id: n.id, title: noteTitle(n), kind, color: key ? kinds.get(key).color : MAP_PLAIN, star: !!n.star, project: projectOf(n) }; });
  return { nodes, edges: [...edges.values()], legend: kinds.size ? [...kinds.values(), ...(nodes.some((x) => !x.kind) ? [{ name: 'No kind yet', color: MAP_PLAIN }] : [])] : [] };
}
function drawMap() {
  const d = mapData(), sign = JSON.stringify([d.nodes, d.edges]), P = focusProject();
  if (!mapper) { mapper = GR.mapView($('.mp-box', pagesBox), { pick: (id) => { mapSel = id; drawMapCard(); }, open: (id) => { location.hash = '#/n/' + id; } }); mapSign = ''; }
  if (sign !== mapSign) {
    mapSign = sign; mapNear = new Map();
    for (const e of d.edges) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) mapNear.set(a, [...(mapNear.get(a) || []), { id: b, w: e.w }]);
    mapper.set(d.nodes, d.edges); mapper.data = d;
    if (mapSel) mapper.pick(mapSel, { center: true });
  }
  const pick = allProjects().length ? `<button type="button" class="jn-forb" data-do="project" aria-haspopup="menu"><span aria-hidden="true">🏗</span> ${esc(P || 'All projects')} <i aria-hidden="true">▾</i></button>` : '';
  if ($('.mp-pick', pagesBox).innerHTML !== pick) $('.mp-pick', pagesBox).innerHTML = pick;
  drawMapCard();
}
function drawMapCard() {
  const d = mapper.data, x = d.nodes.find((n) => n.id === mapSel), name = new Map(d.nodes.map((n) => [n.id, n.title])), near = x ? [...(mapNear.get(x.id) || [])].sort((a, b) => b.w - a.w || name.get(a.id).localeCompare(name.get(b.id))).slice(0, 14) : [];
  const say = d.nodes.length < 2 ? 'The map fills in as you make pages. Two of them are joined when one links to the other, or a line of a meeting or note names both.' : `${d.nodes.length} pages. Tap one to see what it’s linked to, twice to open it. A full line is a link you wrote; a dotted one, pages named together.`;
  const html = PG.mapCard({ legend: d.legend, say, pick: x && { id: x.id, title: x.title, small: [x.kind, !focusProject() && x.project, `linked with ${near.length ? (mapNear.get(x.id).length === 1 ? '1 page' : `${mapNear.get(x.id).length} pages`) : 'none'}`].filter(Boolean).join(' · '), near: near.map((n) => ({ id: n.id, title: name.get(n.id), w: n.w })) } });
  if (html !== pagesShown) $('.pg-list', pagesBox).innerHTML = pagesShown = html;
}
function showMapOf(n) { mapSel = n.id; if (projectOf(n)) nowIn(projectOf(n)); location.hash = '#/pages/map'; }

function drawPages() {
  if (!atPages) return;
  if (pagesAt === 'map') return drawMap();
  if (pagesBox.querySelector('.ft input:focus')) return;          // (a fact being written: it's drawn when that's done)
  const html = pagesAt ? FS.tableHTML(tableData(pagesAt.slice(2))) : PG.pagesHTML(pagesData());
  if (html === pagesShown) return;
  const w = $('.ft-wrap', pagesBox), x = w ? w.scrollLeft : 0;
  $('.pg-list', pagesBox).innerHTML = pagesShown = html;
  const w2 = $('.ft-wrap', pagesBox); if (w2) w2.scrollLeft = x;
}
/** The pages' screen: the list (''), a table of one kind ('k:Equipment'), or the map ('map'). */
function openPages(view = '') {
  if (atPages && view === pagesAt) return drawPages();
  if (atPages) endPagesView(); else openNote(null);                        // what was open is saved and closed
  atPages = true; pagesAt = view; pagesShown = '';
  titleBlock();
  document.body.classList.add('show-note');
  document.body.classList.remove('no-note', 'frozen');
  $('#note-pane').dataset.type = 'pages';
  $('#new-pages').setAttribute('aria-current', 'page');
  applyStyle();
  const kind = view.startsWith('k:') ? factKinds().get(FS.factKey(view.slice(2))) : null;
  if (view.startsWith('k:')) tableSort = { by: 'title', down: false };
  pagesBox.innerHTML = view === 'map' ? PG.mapHead : view ? PG.kindHead(kind ? kind.name : view.slice(2)) : PG.pagesHead;
  pagesBox.hidden = false;
  drawPages();
  $('#note-scroll').scrollTop = pagesTops[view] || 0;
  if (IS_DESKTOP && !view) $('.pg-in', pagesBox).focus({ preventScroll: true });
}
function endPagesView() {
  pagesTops[pagesAt] = $('#note-scroll').scrollTop;
  if (mapper) { mapper.stop(); mapper = null; }
}
function leavePages() {
  if (!atPages) return;
  endPagesView();
  atPages = false; pagesAt = '';
  pagesBox.hidden = true; pagesBox.innerHTML = '';
  $('#new-pages').removeAttribute('aria-current');
  delete $('#note-pane').dataset.type;
}
pagesBox.addEventListener('input', (e) => {
  if (!e.target.classList.contains('pg-in')) return;
  if (pagesAt === 'map') {
    const q = tidy(e.target.value).toLowerCase(), x = q && mapper.data.nodes.map((n) => [n.title.toLowerCase().indexOf(q), n]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0] || a[1].title.length - b[1].title.length)[0];
    mapSel = x ? x[1].id : ''; mapper.pick(mapSel, { center: true }); return drawMapCard();
  }
  pagesAll = false; drawPages();
});
pagesBox.addEventListener('submit', (e) => { e.preventDefault(); const q = tidy($('.pg-in', pagesBox).value); if (q) makePage(q, focusProject(), pagesAt.startsWith('k:') ? tableData(pagesAt.slice(2)).kind : ''); else $('.pg-in', pagesBox).focus(); });
pagesBox.addEventListener('click', (e) => {
  const a = e.target.closest('.ft a');
  if (a) { if (a.classList.contains('jn-page') || a.classList.contains('jn-tag')) { e.preventDefault(); const n = all.find((x) => x.id === a.closest('td').dataset.note); openPage(a.dataset.page || a.dataset.tag, n ? projectOf(n) : ''); } return; }
  const td = e.target.closest('.ft td[data-key]');
  if (td) return editCell(td);
  const b = e.target.closest('[data-do]');
  if (!b) return;
  const [what, arg] = b.dataset.do.split(':'), q = tidy($('.pg-in', pagesBox).value);
  if (what === 'open') location.hash = '#/n/' + b.dataset.note;
  else if (what === 'pages') location.hash = '#/pages';
  else if (what === 'map') { mapSel = ''; location.hash = '#/pages/map'; }
  else if (what === 'kind') location.hash = '#/pages/kind/' + encodeURIComponent(b.dataset.kind);
  else if (what === 'by') { tableSort = { by: b.dataset.by, down: tableSort.by === b.dataset.by && !tableSort.down }; drawPages(); }
  else if (what === 'facts') kindDialog(pagesAt.slice(2));
  else if (what === 'copy') { const d = tableData(pagesAt.slice(2)); copyTable(FS.tableCopy(d, [d.project, d.kind, fmtDue(todayISO())].filter(Boolean).join(': ').replace(/: ([^:]*)$/, ', $1'))); }
  else if (what === 'near') { mapSel = b.dataset.note; mapper.pick(mapSel, { center: true }); drawMapCard(); }
  else if (what === 'zoom') { if (arg === 'fit') mapper.fit(); else mapper.zoom(arg === 'in' ? 1.35 : 1 / 1.35); }
  else if (what === 'star') starPage(all.find((x) => x.id === b.dataset.note));
  else if (what === 'sort') { setPref('pageSort', arg); drawPages(); }
  else if (what === 'all') { pagesAll = true; drawPages(); }
  else if (what === 'make') makePage(q);
  else if (what === 'want') openPage(b.dataset.name, b.dataset.project || focusProject());
  else if (what === 'everything') { allTogether = true; drawPages(); $('#note-scroll').scrollTop = 0; }
  else if (what === 'project') pagesProject(b);
  else if (what === 'find') quickSearch(q, focusProject());
});
pagesBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.ft td[data-key]')) { e.preventDefault(); editCell(e.target); } });
/** The project whose pages are shown. */
async function pagesProject(btn) {
  const on = focusProject(), last = lastProject(), names = allProjects();
  const v = await menu(btn, [{ note: 'Show the pages of' }, ...[...names.filter((x) => x === last), ...names.filter((x) => x !== last)].slice(0, 40).map((x) => ({ label: x, value: 'p:' + x, checked: x === on })), { label: 'All projects', value: 'all', checked: !on }, ...(on ? ['-', { label: `Open ${on}`, value: 'go' }] : [])]);
  if (!v || !atPages) return;
  if (v === 'go') return goProject(on);
  if (v === 'all') allTogether = true; else nowIn(v.slice(2));
  mapSel = ''; drawPages();
}
$('#new-pages').addEventListener('click', () => { allTogether = false; if (atPages && !pagesAt) { $('#note-scroll').scrollTop = 0; drawPages(); } location.hash = '#/pages'; });

// ---------- links and Markdown in notes and minutes ----------
// What's typed the way it's written on a page becomes what it means: **bold**, *italic*, ~~struck~~, ==highlighted==, # a heading,
// [[Page]], [words](web address). A link to a page shows as plain words in what's printed or sent.

const TYPED = [[/(^|[\s(])\*\*(?=\S)([^*\n]*[^*\s])\*\*$/, { b: 1 }, 2], [/(^|[\s(])~~(?=\S)([^~\n]*[^~\s])~~$/, { s: 1 }, 2], [/(^|[\s(])==(?=\S)([^=\n]*[^=\s])==$/, { h: '#fff2a8' }, 2],
  [/(^|[\s(])\*(?=[^\s*])([^*\n]*[^*\s])\*$/, { i: 1 }, 1], [/(^|[\s(])_(?=[^\s_])([^_\n]*[^_\s])_$/, { i: 1 }, 1]];
function mdTyped(ta) {
  const s = ta.selectionStart, v = ta.value;
  if (s !== ta.selectionEnd || ta.readOnly) return false;
  const line = v.slice(v.lastIndexOf('\n', s - 1) + 1, s), dress = (from, to, text, st) => { boxStep(ta, (x) => { const b = R.enrich(x), at = from + text.length; b.setRangeText(text, from, to, 'end'); b.restyle(from, at, (k) => ({ ...k, ...st })); b.setSelectionRange(at, at); b.put = keyOf({}); b.dispatchEvent(new Event('input', { bubbles: true })); b.put = keyOf({}); return b; }); return true; };
  for (const [re, st, k] of TYPED) { const m = re.exec(line); if (m) return dress(s - m[2].length - 2 * k, s, m[2], st); }
  let m = /\[\[([^[\]\n]+)\]\]$/.exec(line);
  if (m && m[1].trim()) return dress(s - m[0].length, s, m[1].trim(), { a: 'page:' + m[1].trim() });
  m = /\[([^[\]\n]+)\]\(((?:https?:|mailto:)[^\s)]+)\)$/.exec(line);
  if (m) return dress(s - m[0].length, s, m[1], { a: m[2] });
  m = /^(?:[\s\u00a0]*[•◦▪][\s\u00a0])?(#{1,3})[ \u00a0]$/.exec(line);
  if (m) { const st = { b: 1, z: [150, 130, 115][m[1].length - 1] }, from = s - m[1].length - 1; boxStep(ta, (x) => { const b = R.enrich(x); b.setRangeText('', from, s, 'end'); const nl = b.value.indexOf('\n', from); b.restyle(from, nl < 0 ? b.value.length : nl, (k) => ({ ...k, ...st })); b.dispatchEvent(new Event('input', { bubbles: true })); b.put = keyOf(st); return b; }); return true; }
  return false;
}
/** [[ in a note: the pages with what's typed after it, and a new one. */
let lk = null;
function lkClose() { if (lk) { lk.el.remove(); lk = null; } }
function lkUpdate(ta) {
  const s = ta.selectionStart, m = s === ta.selectionEnd && !ta.readOnly && /\[\[([^[\]\n]{0,60})$/.exec(ta.value.slice(0, s));
  if (!m) return lkClose();
  const q = m[1], list = pageNames(q);
  if (q.trim() && !list.some((x) => x.value.toLowerCase() === q.trim().toLowerCase())) list.push({ value: q.trim(), label: q.trim(), note: hereProject() ? `New page in ${hereProject()}` : 'New page' });
  if (!lk) {
    lk = { el: el('<div class="jn-ac" role="listbox"></div>') };
    document.body.append(lk.el);
    lk.el.addEventListener('mousedown', (e) => e.preventDefault());
    lk.el.addEventListener('click', (e) => { const o = e.target.closest('.jn-ac-i'); if (o) lkPick(+o.dataset.i); });
  }
  Object.assign(lk, { ta, q, list, sel: 0 });
  lk.el.innerHTML = '<div class="jn-ac-head">Link to a page</div>' + (list.map((x, i) => `<div class="jn-ac-i ${i ? '' : 'jn-ac-on'}" role="option" data-i="${i}"><span class="jn-ac-t">${esc(x.label)}</span><span class="jn-ac-n">${esc(x.note || '')}</span></div>`).join('') || '<div class="jn-ac-none">Type a page’s name</div>');
  const p = caretPos(ta, ta.value.slice(0, s - q.length - 2)), r = ta.getBoundingClientRect(), w = Math.min(420, innerWidth - 16), vv = window.visualViewport, base = r.top + p.y, top = (vv ? vv.offsetTop : 0) + 8, end = Math.min((vv ? vv.offsetTop + vv.height : innerHeight), $('#bottombar').getBoundingClientRect().top || Infinity) - 8;
  lk.el.style.width = w + 'px'; lk.el.style.maxHeight = '';
  lk.el.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + p.x)) + 'px';
  const h = lk.el.offsetHeight, lt = lineHeight(), below = end - base - lt * 0.3, above = base - lt - top, up = h > below && above > below;
  lk.el.style.maxHeight = Math.min(h, Math.max(90, up ? above : below)) + 'px';
  lk.el.style.top = (up ? base - lt - lk.el.offsetHeight : base + lt * 0.3) + 'px';
}
function lkPick(i) {
  const x = lk && lk.list[i], ta = lk && lk.ta;
  if (!x) return lkClose();
  const s = ta.selectionStart, from = s - lk.q.length - 2, to = ta.value.startsWith(']]', s) ? s + 2 : s;
  lkClose();
  linkTo(ta, from, to, x.value, x.value);
}
/** Words from `from` to `to` become `text`, linked to a page. */
function linkTo(ta, from, to, text, page) {
  return boxStep(ta, (x) => { const b = R.enrich(x), at = from + text.length; b.setRangeText(text, from, to, 'end'); b.restyle(from, at, (k) => ({ ...k, a: page ? 'page:' + page : 0 })); b.setSelectionRange(at, at); b.put = keyOf({}); b.dispatchEvent(new Event('input', { bubbles: true })); b.put = keyOf({}); return b; });
}
/** The [[ ]] key: the words picked (or the word the cursor is in) link to the page with that name; again, and they don't. With none, it starts a link. */
function linkKey(ta) {
  if (ta.readOnly) return;
  let s = ta.selectionStart, e = ta.selectionEnd;
  const v = ta.value, isW = (c) => !!c && /[\p{L}\p{N}'’_-]/u.test(c);
  if (s === e) { while (isW(v[s - 1])) s--; while (isW(v[e])) e++; }
  while (s < e && /[\s\u00a0]/.test(v[s])) s++;
  while (e > s && /[\s\u00a0]/.test(v[e - 1])) e--;
  const t = v.slice(s, e);
  if (!t || t.includes('\n') || t.length > 80) { ta.setRangeText('[[', ta.selectionEnd, ta.selectionEnd, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true })); return; }
  const has = R.fmtOf(ta).some((r) => r[0] < e && r[1] > s && pageOf(r[2].a));
  if (has) { linkTo(ta, s, e, t, ''); return; }
  const its = hereProject(), was = pageFor(t, its) || pageFor(t.replace(/s$/i, ''), its) || pageFor(t + 's', its), page = was ? was.title.trim() : t.replace(/[[\]]/g, '');
  linkTo(ta, s, e, t, page);
  toast(was ? `Linked to the page “${page}”` : `Linked to “${page}”, a new page${its ? ` in ${its}` : ''}`, 'Open', () => openPage(page, its));
}
/** Where the cursor is in a link: a button under it that opens it (a tap in the words only puts the cursor there). */
const linkGo = el('<button type="button" class="ln-go" hidden></button>');
document.body.append(linkGo);
function linkAt(ta) {
  const s = ta && ta.rich && ta.selectionStart === ta.selectionEnd ? ta.selectionStart : -1, r = s >= 0 && R.fmtOf(ta).find((x) => x[2].a && x[0] <= s && x[1] >= s);
  if (!r || lk) { linkGo.hidden = true; return; }
  const page = pageOf(r[2].a), p = caretPos(ta, ta.value.slice(0, r[0])), b = ta.getBoundingClientRect(), y = b.top + p.y + lineHeight() * 0.3;
  linkGo.textContent = page ? `📄 ${clip(page, 36)} ›` : `🔗 ${clip(r[2].a.replace(/^(https?:\/\/(www\.)?|mailto:|file:\/+)/i, ''), 36)} ›`;
  linkGo.to = r[2].a;
  linkGo.hidden = false;
  linkGo.style.left = Math.max(8, Math.min(innerWidth - linkGo.offsetWidth - 8, b.left + p.x)) + 'px';
  linkGo.style.top = y + 'px';
  if (y + 40 > $('#bottombar').getBoundingClientRect().top && $('#bottombar').offsetParent) linkGo.style.top = y - lineHeight() - 42 + 'px';
}
linkGo.addEventListener('pointerdown', (e) => e.preventDefault());
linkGo.addEventListener('click', () => { const a = linkGo.to, page = pageOf(a); linkGo.hidden = true; if (page) openPage(page); else window.open(a, '_blank', 'noopener'); });
for (const t of ['click', 'keyup', 'focusin']) document.addEventListener(t, (e) => { const ta = formattedAt(e.target); if (ta) { const x = ta.isConnected ? ta : document.activeElement; linkAt(x); momentAt(x); } });
document.addEventListener('focusout', (e) => { if (formattedAt(e.target)) setTimeout(() => { const a = document.activeElement; if (!formattedAt(a)) { linkGo.hidden = momGo.hidden = true; lkClose(); } }, 0); });
$('#note-scroll').addEventListener('scroll', () => { linkGo.hidden = momGo.hidden = true; lkClose(); }, { passive: true });
document.addEventListener('openpage', (e) => openPage(e.detail));
document.addEventListener('input', (e) => {
  const ta = formattedAt(e.target);
  if (!ta || ta.readOnly || e.isComposing) return;
  linkGo.hidden = momGo.hidden = true;
  if (/^insert(Text|CompositionText|ReplacementText)$/.test(e.inputType || '') && mdTyped(ta)) return lkClose();
  lkUpdate(ta.isConnected ? ta : document.activeElement);
});
document.addEventListener('keydown', (e) => {
  if (!lk || e.isComposing || formattedAt(e.target) !== lk.ta) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!lk.list.length) return; lk.sel = (lk.sel + (e.key === 'ArrowDown' ? 1 : -1) + lk.list.length) % lk.list.length; for (const x of $$('.jn-ac-i', lk.el)) x.classList.toggle('jn-ac-on', +x.dataset.i === lk.sel); $('.jn-ac-on', lk.el).scrollIntoView({ block: 'nearest' }); }
  else if ((e.key === 'Enter' || e.key === 'Tab') && lk.list.length && !e.shiftKey) lkPick(lk.sel);
  else if (e.key === 'Escape') lkClose(); else return;
  e.preventDefault(); e.stopPropagation();
}, true);
document.addEventListener('pointerdown', (e) => {
  if (!lk) return;
  if (!lk.el.contains(e.target) && !(e.target.closest && e.target.closest('#keybar'))) lkClose();
}, true);
function searchFor(q) {
  $('#search').value = q;
  renderList();
  if (document.body.classList.contains('list-hidden')) { setPref('listHidden', 'false'); applyListHidden(); }
  if (IS_PHONE || innerWidth < 600) location.hash = '';
}
/** Days with nothing written (but today) aren't kept, nor pages with nothing on them (but those you made yourself, or that are favorites). */
function dropEmptyDays() {
  const today = J.dayKey();
  for (const n of all.filter((x) => J.isOutline(x) && (J.isPage(x) || x.day !== today) && (!cur || cur.id !== x.id) && !(x.kept || x.star) && !J.journalLines(x).length)) {
    all = all.filter((x) => x !== n);
    noteStore.delete(n.id).catch(() => {});
  }
}
$('#new-day').addEventListener('click', async () => { allTogether = false; if (cur && J.isJournal(cur) && cur.day === J.dayKey()) { renderDay(); $('#note-scroll').scrollTop = 0; } await openDay(); });
$('#new-meets').addEventListener('click', () => { if (atMeetings) $('#note-scroll').scrollTop = 0; location.hash = '#/meetings'; });
document.addEventListener('keydown', (e) => {          // Alt+← / Alt+→: the day before, the day after
  if (!cur || !J.isJournal(cur) || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /TEXTAREA|INPUT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); openDay(J.addDays(cur.day, e.key === 'ArrowLeft' ? -1 : 1)); }
});

/** Meeting minutes: attendees and details in a box at the top of the page (tap it to edit them). */
function renderMeeting() {
  const box = $('#note-meeting');
  if (!cur || !isMeeting(cur)) { box.hidden = true; renderActions(); return; }
  const m = meetingOf(cur);
  const row = (k, v) => `<div class="mt-row"><span class="mt-k">${k}</span><span class="mt-v">${v}</span></div>`;
  const minutes = typeOf(cur).id === 'meeting', sl = seriesLabel(cur);
  // in the minutes, tap a name to mark who came: present, absent, remote
  const who = (a, i) => minutes
    ? `<button type="button" class="mt-person mt-at ${a.at || 'unmarked'}" data-att="${i}" aria-label="${esc(a.name)}: ${a.at ? ATTEND[a.at] : 'not marked'}. Tap to change">${esc(a.name)}${a.company ? ` <i>(${esc(a.company)})</i>` : ''}<span class="mt-mark">${a.at ? ATTEND[a.at] : ''}</span></button>`
    : `<span class="mt-person">${esc(a.name)}${a.company ? ` <i>(${esc(a.company)})</i>` : ''}</span>`;
  box.innerHTML = [
    sl ? row('Meeting', `<span>${esc(sl)}</span>`) : '',
    m.when ? row('When', `<span>${esc(fmtCreated(m.when))}</span>${calButton('when', m.when, meetUid(seriesKey(cur), meetingNo(cur), cur))}`) : '',
    row('Attendees', m.attendees.length
      ? m.attendees.map(who).join('') + (minutes && m.attendees.some((a) => !a.at) ? '<button type="button" class="mt-all">✓ Mark the rest present</button>' : '')
      : '<span class="mt-empty">Tap to add attendees</span>'),
    m.purpose ? row('Purpose', esc(m.purpose)) : '',
    m.location ? row('Location', esc(m.location)) : '',
    m.next ? row('Next meeting', `<span>${esc(fmtCreated(m.next))}</span>${calButton('next', m.next, nextUid(cur))}`) : '',
  ].join('');
  box.hidden = false;
  renderActions();
}

// ---------- meeting minutes: the action items table ----------

/** The open note's action items (made tidy and kept on the note, so each keeps its id). */
const actionsBox = document.getElementById('note-actions');
const noteActions = () => keptActions(cur);
function keptActions(n) {
  const m = n.meeting;
  if (!m || !Array.isArray(m.actions) || !Array.isArray(m.attendees) || !Array.isArray(m.dropped) || m.actions.some((a) => !a || !a.id || !a.status || (!a.seq && !a.parent) || !a.created || typeof a.nextAct !== 'string' || typeof a.nextDue !== 'string' || typeof a.nextOwner !== 'string' || !Array.isArray(a.files))) n.meeting = meetingOf(n);
  return n.meeting.actions;
}
/** The action items with their notes dropped down. */
const aiNotesOpen = new Set();
const setStatus = (a, s) => { const was = a.status; a.status = STATUSES[s] ? s : 'open'; a.done = a.status === 'closed'; if (!a.done) delete a.shut; else if (was !== 'closed') a.shut = todayISO(); };          // (shut: the day it was closed)
function fitCell(t) { if (!t.offsetParent) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
let aiW = 0;
new ResizeObserver(() => {
  const w = actionsBox.clientWidth;
  if (w && w !== aiW) { aiW = w; for (const t of $$('.ai-text, .ai-note, .ai-next, .ai-due', actionsBox)) fitCell(t); }
}).observe(actionsBox);

// ---------- where the action items are ----------
// On the page, a bar that drops down to the table: under its section's heading (“Last week's action items”), or at
// the top. Or in a side pane beside the page, to keep adding to while the meeting goes on.

const acBox = $('#ai-card'), acBody = $('.acp-body', acBox);
let cardOpen = null;             // the item whose card is open (see “the action items as cards”)
let cardJump = '';               // the meeting being opened at it
const aiWrap = $('#ai-wrap'), aiFold = $('#ai-fold'), aiSide = $('#ai-side'), aiSideBody = $('.ais-body', aiSide);
const aiSideOn = () => pref('aiSide', 'off') === 'on';
function aiOpenMap() { try { const o = JSON.parse(pref('aiOpen', '{}')); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
/** Is a meeting's table dropped down? As it was left; to start with, only while it has no items. */
function isAiOpen(n) { const o = aiOpenMap(); return n.id in o ? !!o[n.id] : !meetingOf(n).actions.some((a) => a.text.trim()); }
function setAiOpen(n, v) {
  const o = aiOpenMap();
  Reflect.deleteProperty(o, n.id);
  o[n.id] = v ? 1 : 0;
  const ks = Object.keys(o);
  for (const k of ks.slice(0, Math.max(0, ks.length - 300))) Reflect.deleteProperty(o, k);
  setPref('aiOpen', JSON.stringify(o));
}

/** The bar goes under its section's heading (or back to the top, under the meeting's details); the table with it, or in the side pane. */
function placeActions() {
  const a = cur && !aiWrap.hidden ? actionsAnchor(cur) : null;
  const blk = a && $(`#blocks .blk-text[data-id="${CSS.escape(a.id)}"]`), head = blk && blk.querySelector('.tb-head');
  if (head) {
    if (aiWrap.previousElementSibling !== head) head.after(aiWrap);
    aiWrap.classList.add('in-sec');
  } else {
    const home = $('#note-meeting');
    if (aiWrap.previousElementSibling !== home) home.after(aiWrap);
    aiWrap.classList.remove('in-sec');
    aiWrap.style.paddingBottom = '';
  }
  const pane = !!cur && isMeeting(cur) && aiSideOn();
  if (pane) { if (actionsBox.parentElement !== aiSideBody) aiSideBody.append(actionsBox); }
  else if (actionsBox.parentElement !== aiWrap) aiWrap.append(actionsBox);
  showAiSide(pane);
  if (aiWrap.classList.contains('in-sec')) snapBlock(aiWrap);
}
// kept a whole number of lines tall in a section, so the writing under it stays on the page's lines
new ResizeObserver(() => { if (aiWrap.classList.contains('in-sec')) snapBlock(aiWrap); }).observe(aiWrap);

/** The side pane: beside the page on a wide screen (the notes list steps aside if the page would be too narrow), else from the bottom. */
function showAiSide(on) {
  const was = !aiSide.hidden;
  aiSide.hidden = !on;
  if (!on) {
    aiSide.classList.remove('dock', 'sheet');
    if (was) {
      document.body.classList.remove('side-list-away');
      $('#side-room').style.height = '';
      requestAnimationFrame(() => { if (cur && !J.isOutline(cur)) renderBlocks(); });
    }
    return;
  }
  const dock = innerWidth >= 1000, body = document.body;
  const width = (w) => Math.round(Math.max(320, Math.min(440, w * 0.38)));
  let w = $('#note-pane').clientWidth;
  if (dock && !body.classList.contains('list-hidden') && !body.classList.contains('side-list-away') && w - width(w) < 600) {
    body.classList.add('side-list-away');
    w = innerWidth;
  }
  if (!dock) body.classList.remove('side-list-away');
  aiSide.classList.toggle('dock', dock);
  aiSide.classList.toggle('sheet', !dock);
  aiSide.style.width = dock ? width(w) + 'px' : '';
  $('#side-room').style.height = dock ? '' : aiSide.offsetHeight + 'px';
  const m = meetingOf(cur), sl = seriesLabel(cur), k = carryFrom(cur).length;
  $('.ais-sub', aiSide).textContent = sl || noteTitle(cur);
  $('.ais-carry', aiSide).textContent = (k ? `Carries this meeting's ${k} open item${k > 1 ? 's' : ''} over, to review first.` : 'No open items to carry over yet.') +
    (!m.series && !cur.project ? ' (You’ll be asked to name the series.)' : '');
  if (!was) requestAnimationFrame(() => { if (cur && !J.isOutline(cur)) renderBlocks(); });
}
function setAiSide(on) {
  setPref('aiSide', on ? 'on' : 'off');
  renderActions();
}
new ResizeObserver(() => { if (!aiSide.hidden && cur) showAiSide(true); }).observe($('#note-pane'));
aiSide.addEventListener('click', (e) => {
  if (e.target.closest('.ais-close')) setAiSide(false);
  else if (e.target.closest('.ais-next')) nextInSeries(cur);
});
aiFold.addEventListener('click', (e) => {
  if (!cur || !isMeeting(cur)) return;
  if (e.target.closest('.aif-side')) return setAiSide(true);
  if (e.target.closest('.aif-back')) return setAiSide(false);
  if (e.target.closest('.aif-add')) return addAction();
  if (e.target.closest('.aif-toggle')) {
    if (aiSideOn()) return;
    setAiOpen(cur, !isAiOpen(cur));
    renderActions();
  }
});

let aiLastId = null;
function renderActions() {
  const at = newCardAt();
  // the same meeting again (a note dropped down, an item checked…): the page stays where it is
  // (long items wrap: while they're measured, the page is briefly shorter, and it would scroll up)
  const same = cur && aiLastId === cur.id, sc = $('#note-scroll'), top = sc.scrollTop, ptop = aiSideBody.scrollTop;
  aiLastId = cur ? cur.id : null;
  try { drawActions(); freezePage(); } finally {
    if (same && sc.scrollTop !== top) sc.scrollTop = top;
    if (same && aiSideBody.scrollTop !== ptop) aiSideBody.scrollTop = ptop;
    if (same && at) focusNew(at.col, at.text, at.sel);
  }
}
// ---------- filtering the action items: by a column (only what's shown; nothing is changed or left out of the minutes) ----------
const aiFilters = new Map();     // note id → { status, owner, created, target, q }
const filterOf = () => (cur && aiFilters.get(cur.id)) || {};
const plusDays = (iso, k) => { const d = new Date(iso + 'T12:00'); d.setDate(d.getDate() + k); return d.toISOString().slice(0, 10); };
const TARGETS = { overdue: 'Overdue', week: 'Due in the next 7 days', two: 'Due in the next 14 days', none: 'No target', words: 'TBD, ASAP… (words)' };
function passesFilter(a, f, mday) {
  if (f.status && a.status !== f.status) return false;
  if (f.owner) {
    const ps = partiesOf(a.owner).map((x) => x.toLowerCase());
    if (f.owner === '-' ? ps.length : !ps.includes(f.owner.toLowerCase())) return false;
  }
  if (f.created && a.created !== (f.created === 'here' ? mday : f.created)) return false;
  if (f.target) {
    const d = a.due, t = todayISO();
    const ok = f.target === 'overdue' ? isOverdue(a) : f.target === 'week' ? isISODay(d) && d >= t && d <= plusDays(t, 7)
      : f.target === 'two' ? isISODay(d) && d >= t && d <= plusDays(t, 14) : f.target === 'none' ? !d : f.target === 'words' ? !!d && !isISODay(d) : true;
    if (!ok) return false;
  }
  if (f.q && !`${a.text} ${a.owner} ${a.note} ${a.nextAct}`.toLowerCase().includes(f.q.toLowerCase())) return false;
  return true;
}
/** What each filter says, for the bar over the table. */
function filterChips(f) {
  return [f.status ? ['status', `Status: ${STATUSES[f.status]}`] : null, f.q ? ['q', `Words: “${f.q}”`] : null,
    f.owner ? ['owner', `Responsible: ${f.owner === '-' ? 'no one yet' : f.owner}`] : null,
    f.created ? ['created', `Created: ${f.created === 'here' ? 'at this meeting' : fmtDue(f.created)}`] : null,
    f.target ? ['target', `Target: ${TARGETS[f.target]}`] : null].filter(Boolean);
}
function setFilter(k, v) {
  const f = { ...filterOf() };
  if (v) f[k] = v; else delete f[k];
  if (Object.keys(f).length) aiFilters.set(cur.id, f); else aiFilters.delete(cur.id);
  renderActions();
}
/** A column's filter: tap its title. */
async function filterMenu(btn, k = btn.dataset.f) {
  const f = filterOf(), acts = noteActions().filter((a) => a.text.trim()), mday = dayOf(meetingDate(cur));
  const all_ = (key) => ({ label: 'All', value: key + ':', checked: !f[key] });
  let items;
  if (k === 'item') {
    items = [{ note: 'Status' }, all_('status'), ...Object.entries(STATUSES).map(([v, l]) => ({ label: l, value: 'status:' + v, checked: f.status === v })), '-',
      { label: f.q ? `🔍 Words: “${f.q}”… (change)` : '🔍 Find words…', value: 'find' }, ...(f.q ? [{ label: 'Clear the words', value: 'q:' }] : [])];
  } else if (k === 'owner') {
    const people = [...new Map(acts.flatMap((a) => partiesOf(a.owner)).map((p) => [p.toLowerCase(), p])).values()].sort((a, b) => a.localeCompare(b));
    items = [{ note: 'Responsible party' }, all_('owner'), ...people.map((p) => ({ label: p, value: 'owner:' + p, checked: (f.owner || '').toLowerCase() === p.toLowerCase() })),
      ...(acts.some((a) => !partiesOf(a.owner).length) ? [{ label: 'No one yet', value: 'owner:-', checked: f.owner === '-' }] : [])];
  } else if (k === 'created') {
    const days = [...new Set(acts.map((a) => a.created).filter(Boolean))].sort().reverse().slice(0, 12);
    items = [{ note: 'Created' }, all_('created'), ...(mday ? [{ label: 'At this meeting', value: 'created:here', checked: f.created === 'here' }] : []), '-',
      ...days.map((d) => ({ label: fmtDue(d), value: 'created:' + d, checked: f.created === d }))];
  } else {
    items = [{ note: 'Target' }, all_('target'), ...Object.entries(TARGETS).map(([v, l]) => ({ label: l, value: 'target:' + v, checked: f.target === v }))];
  }
  const v = await menu(btn, items);
  if (!v) return;
  if (v === 'find') {
    const r = await dialog({ title: 'Find action items', body: `<input name="q" class="info-input" placeholder="Words in the item, its responsible party or its notes" value="${esc(f.q || '')}" autocomplete="off" style="width:100%">`,
      buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Find', value: 'ok', primary: true }], onOpen: (d) => setTimeout(() => d.querySelector('input').select(), 50) });
    if (r.value === 'ok') setFilter('q', tidy(r.form.elements.q.value));
    return;
  }
  const i = v.indexOf(':');
  setFilter(v.slice(0, i), v.slice(i + 1));
}
function drawActions() {
  const box = actionsBox;
  if (!cur || !isMeeting(cur)) { box.hidden = true; box.innerHTML = ''; aiWrap.hidden = true; drawCard(null); placeActions(); return; }
  const acts = noteActions(), im = kbdOn() ? 'text' : 'none', no = meetingNo(cur), key = seriesKey(cur);
  const open = acts.filter((a) => !a.done && a.text.trim()).length;
  const { old, fresh } = actionSections(acts);
  const miss = missingCarry(cur), prev = miss.length ? prevMeeting(cur) : null;
  // the column titles filter the items; what's filtered, over the table
  const f = filterOf(), fon = (...k) => (k.some((x) => f[x]) ? ' on' : ''), mday = dayOf(meetingDate(cur)), filtered = Object.keys(f).length > 0;
  const fh = (cls, k, label, ...keys) => `<button type="button" class="${cls} ai-fh${fon(...keys)}" data-f="${k}" title="Filter by ${label.toLowerCase()}">${label} <span aria-hidden="true">▾</span></button>`;
  const head = `<div class="ai-head"><span class="c"></span><span class="n"${numTag(cur) ? ` title="${esc(numTag(cur).trim())} in the minutes and in the lists"` : ''}>${esc(numTag(cur).trim()) || '#'}</span>${fh('t', 'item', 'Action item', 'status', 'q')}${fh('o', 'owner', 'Responsible party', 'owner')}${fh('r', 'created', 'Created', 'created')}${fh('u', 'target', 'Target', 'target')}<span class="d"></span></div>`;
  const shown = (list) => (filtered ? list.filter((a) => !a.text.trim() || passesFilter(a, f, mday)) : list);
  const oldS = shown(old), freshS = shown(fresh), withText = acts.filter((a) => a.text.trim()).length;
  const none = '<p class="ai-none">Nothing here matches the filter.</p>';
  const cards = cardsOn(), by = cardsBy();
  const row = (a) => {                                 // (a card, opened, is its row with everything on it)
    const num = itemNum(a, no), h = a.carried ? itemHistory(a.id, cur) : [], down = cards || (!!run && cardOpen === a.id) || aiNotesOpen.has(cur.id + ':' + a.id);
    // the notes, folded: the latest one (this meeting's, or the last meeting's) and the status, at a glance
    const lastNote = a.note.trim() || ([...h].reverse().find((e) => e.note) || {}).note || '';
    const peek = [a.status !== 'open' ? STATUSES[a.status] : '', lastNote.split('\n')[0], a.nextAct.trim() ? 'Next: ' + a.nextAct.trim().split('\n')[0] : ''].filter(Boolean).join(' · ');
    const count = h.filter((e) => e.note).length + (a.note.trim() ? 1 : 0);
    const clips = a.files.length + h.reduce((k, e) => k + e.files.length, 0);
    // the next action becomes the item's next action item (1.02.01) at the next meeting, or now
    const pid = a.parent || a.id, pnum = a.parent ? a.pnum : num;
    const spun = a.nextAct.trim() && acts.find((x) => x.parent === pid && !x.carried && tidy(x.text) === tidy(a.nextAct));
    const nextNo = down && `${pnum}.${pad2(nextSub(pid, cur))}`;
    return `<div class="ai-row ${a.done ? 'done' : ''} ${a.status === 'hold' ? 'hold' : ''} ${isOverdue(a) ? 'overdue' : ''} ${a.carried ? 'carried' : ''} ${a.parent ? 'follow' : ''} ${isKid(a, acts) ? 'sub' : ''}" data-ai="${esc(a.id)}">
      <button type="button" class="ai-check" aria-pressed="${a.done}" aria-label="Closed">✓</button>
      <span class="ai-num" title="Drag to move it">${esc(num)}</span>
      <textarea class="ai-text" rows="1" placeholder="Action item" inputmode="${im}" aria-label="Action item ${esc(num)}">${esc(a.text)}</textarea>
      <span class="ai-owner"><input class="ai-owner-in" value="${esc(a.owner)}" placeholder="Responsible party" autocomplete="off" inputmode="${im}" aria-label="Responsible party"><button type="button" class="ai-pick" aria-label="Pick the responsible parties from the attendees">▾</button></span>
      <label class="ai-date ai-cr"><span class="ai-dl">Created</span><input class="ai-created" value="${esc(fmtDue(a.created))}" placeholder="—" autocomplete="off" inputmode="${im}" aria-label="Created"></label>
      <span class="ai-date ai-du"><span class="ai-dl">Target</span><textarea class="ai-due" rows="1" placeholder="Target" autocomplete="off" inputmode="${im}" aria-label="Target">${esc(fmtDue(a.due))}</textarea><button type="button" class="ai-tpick" aria-label="Target: pick a date, TBD, prior to the next meeting…">▾</button><input class="ai-dpick" type="date" tabindex="-1" aria-hidden="true" value="${isISODay(a.due) ? a.due : ''}"></span>
      <button type="button" class="ai-del" aria-label="${a.carried ? 'Take' : 'Delete'} action item ${esc(num)}${a.carried ? ' off this meeting' : ''}">×</button>
      <div class="ai-sub ${down ? 'open' : ''}">
        <button type="button" class="ai-notes-btn" aria-expanded="${down}" aria-label="Notes on ${esc(num)}">
          <span class="ai-nb-arrow">${down ? '▾' : '▸'}</span>Notes${count ? ` (${count})` : ''}${clips ? `<span class="ai-clips" title="${clips} attached">📎${clips > 1 ? clips : ''}</span>` : ''}${!down && peek ? `<span class="ai-peek">${esc(peek)}</span>` : ''}</button>${recordChips(a.id)}
        ${down ? `<div class="ai-notes">
          ${h.length ? `<div class="ai-fl">History</div><ol class="ai-hist">${h.map((e) => `<li><b>#${e.no}${e.date ? ' · ' + esc(fmtDue(dayOf(e.date))) : ''}</b>${[e.raised ? 'Raised' : e.status !== 'open' ? STATUSES[e.status] : '', e.note && inlineHTML(e.note, e.noteFmt)].filter(Boolean).join(': ')}${e.next ? `<span class="ai-hnext">Next action: ${esc(e.next)}${nextWhoWhen(e.nextBy, e.nextDue)}</span>` : ''}${e.files.length ? `<span class="ai-hnext">📎 ${e.files.map(esc).join(', ')}</span>` : ''}</li>`).join('')}</ol>` : ''}
          <div class="ai-form">
            <label class="ai-fl" for="ais-${esc(a.id)}">Status</label>
            <div><select class="ai-status" id="ais-${esc(a.id)}" aria-label="Status of ${esc(num)}">${Object.entries(STATUSES).map(([v, l]) => `<option value="${v}" ${a.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            <label class="ai-fl" for="ain-${esc(a.id)}">Notes</label>
            <textarea class="ai-note" id="ain-${esc(a.id)}" rows="2" placeholder="${h.length ? 'Discussion and status at this meeting' : 'Discussion, status, details'}" inputmode="${im}" aria-label="Notes on ${esc(num)} at this meeting">${esc(a.note)}</textarea>
            ${cur.agendaOf ? '' : `<span class="ai-fl">Log it as</span>
            <div class="ai-logas">${Object.entries(RL.KINDS).map(([k, v]) => `<button type="button" data-log="${k}">＋ ${v.name}</button>`).join('')}</div>`}
            <span class="ai-fl">Attachments</span>
            <div class="ai-files">${a.files.map((f) => `<span class="ai-file" data-f="${esc(f.id)}"><span class="fl-badge" aria-hidden="true">${esc(F.badge(f.name))}</span><button type="button" class="ai-fopen" title="${F.IN_PROGRAM ? `Open in ${esc(F.appFor(f.name))}` : 'Open it'}">${esc(f.name)}</button><button type="button" class="ai-fdel" aria-label="Take ${esc(f.name)} off">×</button></span>`).join('')}<button type="button" class="ai-attach">📎 Attach…</button><span class="ai-fhint">${a.files.length ? '' : 'or drop files here: what was provided (they go in the PDF)'}</span></div>
            ${a.status !== 'closed' || spun ? `<label class="ai-fl" for="aix-${esc(a.id)}">Next action</label>
            <div class="ai-nextbox">
              ${spun ? `<div class="ai-spun">↳ Now action item <b>${esc(itemNum(spun, no))}</b>: ${esc(spun.text)}<span>Created ${esc(fmtDue(spun.created))}${spun.due ? ` · target ${esc(fmtDue(spun.due))}` : ''}</span></div>` : `<textarea class="ai-next" id="aix-${esc(a.id)}" rows="1" placeholder="What happens next (becomes action item ${esc(nextNo)} at the next meeting)" inputmode="${im}" aria-label="Next action for ${esc(num)}">${esc(a.nextAct)}</textarea>
              <div class="ai-nmeta">
                <span class="ai-nm"><span class="ai-dl">Created</span><b>${esc(fmtDue(dayOf(meetingDate(cur)) || todayISO()))}</b></span>
                <span class="ai-nm ai-ndu"><span class="ai-dl">Target</span><textarea class="ai-ndue" rows="1" placeholder="Target" autocomplete="off" inputmode="${im}" aria-label="Target for the next action">${esc(fmtDue(a.nextDue))}</textarea><button type="button" class="ai-ntpick" aria-label="Target for the next action: pick a date, TBD…">▾</button><input class="ai-ndpick" type="date" tabindex="-1" aria-hidden="true" value="${isISODay(a.nextDue) ? a.nextDue : ''}"></span>
                <span class="ai-nm ai-nown"><span class="ai-dl">Responsible</span><input class="ai-nowner-in" value="${esc(a.nextOwner)}" placeholder="${esc(a.owner || 'Responsible party')}" autocomplete="off" inputmode="${im}" aria-label="Responsible party for the next action"><button type="button" class="ai-npick" aria-label="Pick who's responsible for the next action">▾</button></span>
              </div>
              <div class="ai-spin-row"><span>Becomes action item <b>${esc(nextNo)}</b> at the next meeting.</span><button type="button" class="ai-spin" ${a.nextAct.trim() ? '' : 'hidden'}>Add it now</button></div>`}
            </div>` : ''}
          </div>
        </div>` : ''}
      </div>
    </div>`;
  };
  const m = meetingOf(cur);
  const sx = (v, l) => `<button type="button" data-view="${v}" aria-pressed="${cards === (v === 'cards')}">${l}</button>`;
  const board = box.querySelector('.ac-board'), bx = board && board.dataset.by === by && box.dataset.id === cur.id ? board.scrollLeft : 0;
  box.dataset.id = cur.id;
  box.classList.toggle('as-cards', cards);
  box.innerHTML = `<div class="ai-title"><span class="ai-views" role="group" aria-label="See the action items as">${sx('list', '☰ List')}${sx('cards', '▦ Cards')}</span>${cards
    ? `<button type="button" class="ac-by" aria-label="Columns by ${C.GROUPS[by]}">By ${C.GROUPS[by].toLowerCase()} ▾</button><button type="button" class="ac-filter ${filtered ? 'on' : ''}">Filter ▾</button>` : ''}${key ? `<button type="button" class="ai-log"><span class="ai-ls">${esc(m.series || cur.project || 'Series')} </span>log</button>` : ''}</div>
    ${filtered ? `<div class="ai-fbar"><span class="ai-fcount">Showing ${[...oldS, ...freshS].filter((a) => a.text.trim()).length} of ${withText}</span>${filterChips(f).map(([k, t]) => `<button type="button" class="ai-fchip" data-clear="${k}" title="Take this filter off">${esc(t)} ✕</button>`).join('')}<button type="button" class="ai-fclear">Clear filters</button></div>` : ''}
    ${cards ? `${miss.length ? `<button type="button" class="ai-bring">↓ Bring in ${miss.length} open item${miss.length > 1 ? 's' : ''} from “${esc(noteTitle(prev))}”</button>` : ''}
    ${C.boardHTML(C.columns([...oldS, ...freshS].filter((a) => a.text.trim() || a.owner || a.note || a.due || a.files.length).map((a) => cardOf(a, no)), by, { today: todayISO(), week: plusDays(todayISO(), 7), me: (n) => +ownerKeys().has(nameKey(n)) }), by, { shut: cardShut, im, still: !!cur.agendaOf })}` : `${old.length || miss.length ? `<div class="ai-review">
      <div class="ai-sec"><b>Review first:</b> open items from earlier meetings${old.length ? ` <span>(${old.filter((a) => !a.done).length} open)</span>` : ''}</div>
      ${miss.length ? `<button type="button" class="ai-bring">↓ Bring in ${miss.length} open item${miss.length > 1 ? 's' : ''} from “${esc(noteTitle(prev))}”</button>` : ''}
      ${old.length ? head + (oldS.length ? oldS.map(row).join('') : none) : ''}
    </div>
    <div class="ai-sec ai-sec-new"><b>New action items</b></div>` : ''}
    ${fresh.length ? head + (freshS.length ? freshS.map(row).join('') : none) : ''}
    ${fresh.length ? '' : `<p class="ai-none">${old.length || miss.length ? 'No new action items yet.' : 'No action items yet.'}</p>`}
    <button type="button" class="ai-add">＋ Add action item</button>`}`;
  if (bx) box.querySelector('.ac-board').scrollLeft = bx;
  drawCard((cards || run) && cardOpen && acts.find((a) => a.id === cardOpen), row, no);
  // the bar: what's there, at a glance; tap it to drop the table down
  const pane = aiSideOn(), down = pane || isAiOpen(cur), olds = old.filter((a) => !a.done).length;
  const sum = [acts.some((a) => a.text.trim()) ? `${open} open` : 'none yet', olds ? `${olds} from earlier meetings` : '', miss.length ? `${miss.length} to bring in` : ''].filter(Boolean).join(' · ');
  aiFold.innerHTML = `<button type="button" class="aif-toggle" aria-expanded="${!pane && down}" ${pane ? 'disabled' : ''}><span class="aif-arrow">${pane ? '⇥' : down ? '▾' : '▸'}</span><b>Action items</b><span class="aif-sum">${esc(sum)}${pane ? ' · in the side pane' : ''}</span></button>` +
    (pane ? '<button type="button" class="aif-back">⇤ Back on the page</button>'
      : `<button type="button" class="aif-add" aria-label="Add an action item">＋ Add</button><button type="button" class="aif-side" aria-label="Open the action items in a side pane">⇥ Side pane</button>`);
  aiWrap.hidden = false;
  box.hidden = !down;
  placeActions();
  for (const t of [...$$('.ai-note', box), ...$$('.ai-note', acBox)]) { const a = actionOf(t), f = a ? getFmt(a, 'note') : []; if (f.length) R.enrich(t, f); }
  for (const t of [...$$('.ai-text, .ai-note, .ai-next, .ai-due, .ai-ndue', box), ...$$('.ai-text, .ai-note, .ai-next, .ai-due, .ai-ndue', acBox)]) fitCell(t);
  drawRun();
}

/** A new action item (after another one, or at the end), ready to write in. */
function addAction(afterId) {
  if (!cur) return;
  if (cardsOn()) {                                     // on the cards: write it where the open ones are
    if (!aiSideOn()) setAiOpen(cur, true);
    renderActions();
    const c = $('.ac-col:not([data-col="none"]) .ac-new', actionsBox), col = $('.ac-col[data-col="none"] .ac-new, .ac-col[data-col="open"] .ac-new', actionsBox) || c;
    if (col) focusNew(col.closest('.ac-col').dataset.col);
    return;
  }
  pushUndo();
  const acts = noteActions();
  if (!aiSideOn()) setAiOpen(cur, true);
  const after = afterId ? acts.find((x) => x.id === afterId) : null, kid = after && isKid(after, acts);
  const a = { id: uid('a'), text: '', owner: '', created: todayISO(), due: '', status: 'open', done: false, nextAct: '', nextDue: '', nextOwner: '', files: [],
    seq: kid ? 0 : Math.max(0, ...acts.filter((x) => !x.carried && !x.parent).map((x) => x.seq)) + 1, note: '',
    ...(kid ? { parent: after.parent, pnum: after.pnum, sub: nextSub(after.parent, cur) } : {}) };
  const i = after && (kid || !after.carried) ? acts.indexOf(after) : -1;
  acts.splice(i < 0 ? acts.length : i + 1, 0, a);
  save();
  renderActions();
  renderList();
  const t = $(`.ai-row[data-ai="${CSS.escape(a.id)}"] .ai-text`);
  if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest' }); }
}

/** Move an item (with its follow-ups) before or after another of its section; a follow-up moves among its item's. Numbers stay. */
function moveAction(id, targetId, after) {
  const acts = noteActions(), { old, fresh } = actionSections(acts);
  const sec = old.some((x) => x.id === id) ? old : fresh;
  const a = sec.find((x) => x.id === id), t = sec.find((x) => x.id === targetId);
  if (!a || !t || a === t) return false;
  const kid = (x) => isKid(x, sec);
  let block, rest, at;
  if (kid(a)) {
    if (t.id !== a.parent && t.parent !== a.parent) return false;
    block = [a]; rest = sec.filter((x) => x !== a);
    at = rest.indexOf(t) + (t.id === a.parent || after ? 1 : 0);
  } else {
    const tt = kid(t) ? sec.find((p) => p.id === t.parent) : t;
    if (tt === a) return false;
    block = [a, ...sec.filter((x) => x.parent === a.id)]; rest = sec.filter((x) => !block.includes(x));
    at = rest.indexOf(tt);
    if (after || kid(t)) { at++; while (at < rest.length && rest[at].parent === tt.id) at++; }
  }
  rest.splice(at, 0, ...block);
  if (rest.every((x, i) => x === sec[i])) return false;
  pushUndo();
  cur.meeting.actions = sec === old ? [...rest, ...fresh] : [...old, ...rest];
  save();
  renderActions();
  return true;
}
/** Alt+↑ / Alt+↓: an item up or down one. */
function nudgeAction(id, dir) {
  const { old, fresh } = actionSections(noteActions());
  const sec = old.some((x) => x.id === id) ? old : fresh, a = sec.find((x) => x.id === id);
  if (!a) return;
  const peers = isKid(a, sec) ? sec.filter((x) => x.parent === a.parent) : sec.filter((x) => !isKid(x, sec));
  const t = peers[peers.indexOf(a) + dir];
  if (t && moveAction(id, t.id, dir > 0)) {
    const f = $(`.ai-row[data-ai="${CSS.escape(id)}"] .ai-text`);
    if (f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest' }); }
  }
}
/** An item's next action, as its next action item now (1.02.01); it stays on the item too, for the record. */
function spinOff(a) {
  const note = a.nextAct.trim();
  if (!note) return;
  pushUndo();
  const acts = noteActions(), pid = a.parent || a.id;
  const k = { id: uid('a'), text: note, owner: nextOwnerOf(a), created: dayOf(meetingDate(cur)) || todayISO(), due: a.nextDue, status: 'open', done: false, seq: 0, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [],
    ...underOf(a), parent: pid, pnum: a.parent ? a.pnum : itemNum(a, meetingNo(cur)), sub: nextSub(pid, cur) };
  const sibs = acts.filter((x) => x.id === pid || x.parent === pid);
  acts.splice(sibs.length ? acts.indexOf(sibs[sibs.length - 1]) + 1 : acts.length, 0, k);
  save();
  renderActions();
  renderList();
  toast(`Now action item ${itemNum(k, meetingNo(cur))}`, 'Undo', undo);
}

/** Drag rows of a list by a handle, with a mouse, a finger or the Pencil: onDrop(row, onto, after). */
function dragRows(box, handle, rowSel, onDrop) {
  let d = null;
  const clear = () => { for (const r of box.querySelectorAll('.drop-before, .drop-after, .dragging')) r.classList.remove('drop-before', 'drop-after', 'dragging'); };
  const scroller = (x) => { for (; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowY; if ((o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight) return x; } return document.scrollingElement; };
  box.addEventListener('pointerdown', (e) => {
    const h = e.target.closest(handle);
    if (!h || !box.contains(h) || e.button > 0) return;
    const row = h.closest(rowSel);
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();                               // a move, not a scroll
    d = { row, y: e.clientY, pid: e.pointerId, on: false, to: null, after: false, sc: scroller(box) };
    try { h.setPointerCapture(e.pointerId); } catch { /* fine */ }
  });
  box.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.pid) return;
    if (!d.on) { if (Math.abs(e.clientY - d.y) < 5) return; d.on = true; }
    e.preventDefault();
    clear();
    d.row.classList.add('dragging');
    const over = (document.elementFromPoint(e.clientX, e.clientY) || box).closest(rowSel);
    d.to = over && over !== d.row && box.contains(over) ? over : null;
    if (d.to) { const b = d.to.getBoundingClientRect(); d.after = e.clientY > b.top + b.height / 2; d.to.classList.add(d.after ? 'drop-after' : 'drop-before'); }
    const r = d.sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : d.sc.getBoundingClientRect();
    if (e.clientY < r.top + 40) d.sc.scrollTop -= 14; else if (e.clientY > r.bottom - 40) d.sc.scrollTop += 14;
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.pid) return;
    const x = d;
    d = null;
    clear();
    if (x.on && x.to && e.type === 'pointerup') onDrop(x.row, x.to, x.after);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
}

const actionsEl = $('#note-actions');
/** What's done to an item works the same in the list and on an open card. */
const onItems = (type, fn) => { for (const b of [actionsEl, acBox]) b.addEventListener(type, fn); };
dragRows(actionsEl, '.ai-num', '.ai-row', (row, to, after) => moveAction(row.dataset.ai, to.dataset.ai, after));
const actionOf = (el) => { const row = el.closest('.ai-row, .ac-card'); return row && cur ? noteActions().find((x) => x.id === row.dataset.ai) : null; };
onItems('input', (e) => {
  const a = actionOf(e.target);
  if (!a) return;
  if (e.target.classList.contains('ai-text')) { pushUndo(true); a.text = e.target.value; fitCell(e.target); }
  else if (e.target.classList.contains('ai-owner-in')) { pushUndo(true); a.owner = e.target.value; if (rpPop && rpPop.dataset.ai === a.id) closeParties(); }
  else if (e.target.classList.contains('ai-nowner-in')) { pushUndo(true); a.nextOwner = e.target.value; if (rpPop && rpPop.dataset.ai === a.id) closeParties(); }
  else if (e.target.classList.contains('ai-note')) {
    if (!e.isComposing) { autoBullet(e.target); L.tidyLists(e.target); }
    pushUndo(!keyStep); keyStep = false;
    a.note = e.target.value; setFmt(a, R.fmtOf(e.target), 'note'); fitCell(e.target);
  }
  else if (e.target.classList.contains('ai-next')) {
    pushUndo(true); a.nextAct = e.target.value; fitCell(e.target);
    const b = $('.ai-spin', e.target.closest('.ai-row'));
    if (b) b.hidden = !a.nextAct.trim();
  }
  else if (e.target.classList.contains('ai-due') || e.target.classList.contains('ai-ndue')) { fitCell(e.target); return; }
  else return;
  save();
});
onItems('change', (e) => {
  if (e.target.classList.contains('ai-status')) {
    const a = actionOf(e.target);
    if (!a || a.status === e.target.value) return;
    pushUndo();
    setStatus(a, e.target.value);
    save();
    renderActions();
    renderList();
    return;
  }
  if (e.target.classList.contains('ai-created')) {
    const a = actionOf(e.target);
    if (!a) return;
    const v = parseTarget(e.target.value);              // a day, or it stays as it was
    if (isISODay(v) && v !== a.created) { pushUndo(); a.created = v; save(); }
    e.target.value = fmtDue(a.created);
    return;
  }
  if (e.target.classList.contains('ai-dpick')) return setTarget(actionOf(e.target), e.target.value);
  if (e.target.classList.contains('ai-ndpick')) return setNextTarget(actionOf(e.target), e.target.value);
  if (e.target.classList.contains('ai-ndue')) return setNextTarget(actionOf(e.target), parseTarget(e.target.value));
  if (e.target.classList.contains('ai-due')) return setTarget(actionOf(e.target), parseTarget(e.target.value));
  if (e.target.classList.contains('ai-owner-in') || e.target.classList.contains('ai-nowner-in')) {   // written: tidied to “Paul, Jane Doe”
    const a = actionOf(e.target), f = e.target.classList.contains('ai-owner-in') ? 'owner' : 'nextOwner';
    if (!a) return;
    a[f] = partiesOf(e.target.value).join(', ');
    e.target.value = a[f];
    if (f === 'owner') { const n = $('.ai-nowner-in', e.target.closest('.ai-row')); if (n) n.placeholder = a.owner || 'Responsible party'; }
    save();
  }
});
function setNextTarget(a, v) {
  if (!a) return;
  if (a.nextDue !== v) { pushUndo(); a.nextDue = v; save(); }
  const row = $(`.ai-row[data-ai="${CSS.escape(a.id)}"]`), t = row && $('.ai-ndue', row);
  if (!t) return;
  t.value = fmtDue(a.nextDue);
  fitCell(t);
  $('.ai-ndpick', row).value = isISODay(a.nextDue) ? a.nextDue : '';
}
/** The target menu: a date, prior to the next meeting, TBD, ASAP, Ongoing (or Clear). */
function targetMenu(btn, now) {
  const m = meetingOf(cur), nx = m.next ? fmtDue(dayOf(m.next)).replace(/\/\d+$/, '') : '';
  return menu(btn, [
    { note: 'Target' },
    { label: '📅 Pick a date…', value: 'date' },
    ...(nx ? [{ label: `Prior to ${nx} meeting`, value: `w:Prior to ${nx} meeting` }] : [{ label: 'Prior to next meeting', value: 'w:Prior to next meeting' }]),
    { label: 'TBD', value: 'w:TBD', checked: now === 'TBD' },
    { label: 'ASAP', value: 'w:ASAP', checked: now === 'ASAP' },
    { label: 'Ongoing', value: 'w:Ongoing', checked: now === 'Ongoing' },
    ...(isISODay(now) && now >= todayISO() ? ['-', { label: '📅 Put it on my calendar', value: 'cal' }] : []),
    { note: 'Or write it: 12/3, Prior to 12/8 call, 12/7 or 12/8' },
    ...(now ? ['-', { label: 'Clear', value: 'clear' }] : []),
  ]);
}
function setTarget(a, v) {
  if (!a) return;
  const row = $(`.ai-row[data-ai="${CSS.escape(a.id)}"]`);
  if (a.due !== v) { pushUndo(); a.due = v; save(); }
  if (!row) return;
  $('.ai-due', row).value = fmtDue(a.due);
  fitCell($('.ai-due', row));
  $('.ai-dpick', row).value = isISODay(a.due) ? a.due : '';
  row.classList.toggle('overdue', isOverdue(a));
}
/** Attach files to an action item (what was provided): linked where they are in the program, kept otherwise. */
async function attachToAction(a, items) {
  if (!a || !items || !items.length) return;
  const n = cur, add = [];
  for (const it of items) {
    if (it.folder) { toast('A folder can’t be attached: attach the files in it.'); continue; }
    try {
      const h = it.handle ? await it.handle : null;
      if (h && h.kind === 'directory') continue;
      const rec = await F.recordOf(it);
      add.push({ id: uid('f'), media: rec.id, name: rec.name });
    } catch (e) { toast(`${(it.file && it.file.name) || 'A file'}: ${(e && e.message) || e}`); }
  }
  if (!add.length || cur !== n) return;
  askPersist();
  pushUndo();
  a.files.push(...add);
  aiNotesOpen.add(cur.id + ':' + a.id);
  save();
  renderActions();
  toast(add.length > 1 ? `${add.length} files attached to ${itemNum(a, meetingNo(cur))}` : `Attached to ${itemNum(a, meetingNo(cur))}`);
}
/** The notes are a bulleted list: an empty box starts with a bullet, and “- ” or “* ” at the start of a line makes one. */
const BULLET = L.listItem(0, 'bullet', 1, '');
function autoBullet(ta) {
  const v = ta.value, s = ta.selectionStart, ls = v.lastIndexOf('\n', s - 1) + 1;
  const m = /^([\u00a0 ]*)[-*] $/.exec(v.slice(ls, s));
  if (!m) return;
  const lvl = Math.floor(m[1].length / 4);
  ta.setRangeText(L.listItem(lvl, 'bullet', 1, ''), ls, s, 'end');
}
onItems('focusin', (e) => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('ai-note') || t.readOnly || t.value || R.isSwapping()) return;
  t.value = BULLET;
  t.setSelectionRange(BULLET.length, BULLET.length);
});
onItems('focusout', (e) => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('ai-note') || t.value.trim() !== BULLET.trim() || R.isSwapping()) return;
  t.value = '';
  const a = actionOf(t);
  if (a && a.note) { a.note = ''; save(); }
});
// Enter: the next bullet · Tab: a sub-bullet · Shift+Tab: back out · ⌫ after a bullet: takes it off
onItems('keydown', (e) => {
  const t = e.target;
  if (!t.classList || !t.classList.contains('ai-note') || t.readOnly || e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) { if (nextItem(t)) e.preventDefault(); }
  else if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const go = R.carryLook(t);
    if (e.shiftKey) L.listShift(t, -1);
    else if (!L.listShift(t, +1)) { L.listToggle(t, 'bullet'); }
    go();
  }
  else if (e.key === 'Backspace') { if (L.listBackspace(t)) e.preventDefault(); }
});
onItems('keydown', (e) => {
  // Enter in an action item: the next action item
  if (e.key === 'Enter' && !e.shiftKey && e.target.classList.contains('ai-text')) { e.preventDefault(); enterItem(e.target); }
  else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.target.closest('.ai-row')) { e.preventDefault(); nudgeAction(e.target.closest('.ai-row').dataset.ai, e.key === 'ArrowUp' ? -1 : 1); }
  else if (e.key === 'Enter' && (e.target.classList.contains('ai-due') || e.target.classList.contains('ai-ndue'))) { e.preventDefault(); e.target.blur(); }
});
onItems('click', async (e) => {
  if (e.target.closest('.ai-add')) return addAction();
  const vb = e.target.closest('.ai-views [data-view]');
  if (vb) return showAs(vb.dataset.view);
  const fhb = e.target.closest('.ai-fh');
  if (fhb) return filterMenu(fhb);
  const chip = e.target.closest('.ai-fchip');
  if (chip) return setFilter(chip.dataset.clear, '');
  if (e.target.closest('.ai-fclear')) { aiFilters.delete(cur.id); renderActions(); return; }
  const nb = e.target.closest('.ai-notes-btn');
  if (nb) {
    const id = nb.closest('.ai-row').dataset.ai, k = cur.id + ':' + id;
    if (aiNotesOpen.has(k)) aiNotesOpen.delete(k); else aiNotesOpen.add(k);
    renderActions();
    const t = aiNotesOpen.has(k) && $(`.ai-row[data-ai="${CSS.escape(id)}"] .ai-note`);
    if (t && kbdOn()) t.focus({ preventScroll: true });
    return;
  }
  if (e.target.closest('.ai-log')) return seriesLog(cur);
  if (e.target.closest('.ai-bring')) {
    const miss = missingCarry(cur);
    if (!miss.length) return;
    pushUndo();
    const acts = noteActions();
    cur.meeting.actions = [...acts.filter((x) => x.carried), ...miss, ...acts.filter((x) => !x.carried)];
    save();
    renderActions();
    renderList();
    return;
  }
  const a = actionOf(e.target);
  if (!a) return;
  if (e.target.closest('.ai-spin')) return spinOff(a);
  if (e.target.closest('.ai-check')) {
    pushUndo();
    setStatus(a, a.done ? 'open' : 'closed');
    save();
    renderActions();
    renderList();
    if (cardsOn()) toast(`${itemNum(a, meetingNo(cur))} is ${a.done ? 'closed' : 'open again'}`, 'Undo', undo);
  } else if (e.target.closest('.ai-del')) {
    pushUndo();
    const kept = noteActions().filter((x) => x.id !== a.id);
    cur.meeting.actions = kept;
    if (a.carried && !cur.meeting.dropped.includes(a.id)) cur.meeting.dropped.push(a.id);    // not offered again
    save();
    renderActions();
    renderList();
    toast(a.carried ? 'Taken off this meeting (it stays in the earlier minutes)' : 'Action item deleted', 'Undo', undo);
  } else if (e.target.closest('[data-rec]')) {
    const n = all.find((x) => x.id === e.target.closest('[data-rec]').dataset.rec);
    if (n) recordDialog(n);
  } else if (e.target.closest('[data-log]')) {
    recordDialog(null, { type: e.target.closest('[data-log]').dataset.log, project: projectOf(cur), title: tidy(a.text), who: partiesOf(noBrackets(a.owner))[0] || '', due: isISODay(a.due) && a.due >= todayISO() ? a.due : '', from: { note: cur.id, ai: a.id, label: cameOf(cur) } });
  } else if (e.target.closest('.ai-attach')) {
    attachToAction(a, await F.pickFiles());
  } else if (e.target.closest('.ai-fopen') || e.target.closest('.ai-fdel')) {
    const f = a.files.find((x) => x.id === e.target.closest('.ai-file').dataset.f);
    if (!f) return;
    if (e.target.closest('.ai-fopen')) return openFile(f);
    pushUndo();
    a.files = a.files.filter((x) => x !== f);
    save();
    renderActions();
    toast(`${f.name} taken off`, 'Undo', undo);
  } else if (e.target.closest('.ai-pick') || e.target.closest('.ai-npick')) {
    const f = e.target.closest('.ai-npick') ? 'nextOwner' : 'owner';
    if (rpPop && rpPop.dataset.ai === a.id && rpPop.dataset.f === f) closeParties(); else openParties(a, f);
  } else if (e.target.closest('.ai-tpick') || e.target.closest('.ai-ntpick')) {
    const nxt = !!e.target.closest('.ai-ntpick');
    const v = await targetMenu(e.target.closest('.ai-tpick, .ai-ntpick'), nxt ? a.nextDue : a.due);
    if (!v) return;
    if (v === 'cal') toCalendar(itemEvent(cur, a, nxt));
    else if (v === 'date') {
      const d = $(`.ai-row[data-ai="${CSS.escape(a.id)}"] ${nxt ? '.ai-ndpick' : '.ai-dpick'}`);
      try { d.showPicker(); } catch { d.focus(); d.click(); }
    } else (nxt ? setNextTarget : setTarget)(a, v === 'clear' ? '' : v.slice(2));
  }
});
onItems('focusin', (e) => {          // the meeting's people come up as you go to write who's responsible
  if (!e.target.classList.contains('ai-owner-in') && !e.target.classList.contains('ai-nowner-in')) return;
  const a = actionOf(e.target), f = e.target.classList.contains('ai-owner-in') ? 'owner' : 'nextOwner';
  if (a && !(rpPop && rpPop.dataset.ai === a.id && rpPop.dataset.f === f)) openParties(a, f);
});

// ---------- the action items as cards ----------
// The same items, in columns (by status, by person or by target), as an option beside the list. A card opens with everything
// on it; on a computer or a tablet it can be dragged to another column. Nothing about the items, or the minutes, changes.

const cardsOn = () => pref('aiView', 'list') === 'cards';
const cardsBy = () => { const g = pref('aiBy', 'status'); return C.GROUPS[g] ? g : 'status'; };
const cardFolds = new Map();     // in one list (a phone, the side pane): the columns folded up. What's closed starts folded.
const cardShut = (k) => (cardFolds.has(k) ? cardFolds.get(k) : k === 'closed');
/** An item, with what its card says. */
function cardOf(a, no) {
  const h = a.carried ? itemHistory(a.id, cur) : [];
  return { a, num: itemNum(a, no), from: a.carried && a.from ? a.from : 0, parties: partiesOf(a.owner), late: isOverdue(a), due: isISODay(a.due) && a.due.slice(0, 4) === todayISO().slice(0, 4) ? fmtDue(a.due).replace(/\/\d+$/, '') : a.due && fmtDue(a.due), next: a.status === 'closed' ? '' : a.nextAct.trim().split('\n')[0],
    notes: h.filter((e) => e.note).length + (a.note.trim() ? 1 : 0), clips: a.files.length + h.reduce((k, e) => k + e.files.length, 0) };
}
function showAs(v) {
  if (v === pref('aiView', 'list')) return;
  setPref('aiView', v === 'cards' ? 'cards' : 'list');
  cardOpen = null;
  renderActions();
}
/** An open card: its row, with its notes, files and next action, over the page. */
function drawCard(a, row, no) {
  if (!a) { cardOpen = null; if (!acBox.hidden) { acBox.hidden = true; acBody.innerHTML = ''; } return; }
  const was = !acBox.hidden, top = acBody.scrollTop, label = seriesLabel(cur) || noteTitle(cur);
  $('.cs-name', acBox).textContent = `Action item ${itemNum(a, no)}`;
  $('.cs-sub', acBox).textContent = a.carried && a.from ? `${label} · from #${a.from}` : label;
  acBody.innerHTML = row(a);
  acBox.hidden = false;
  acBody.scrollTop = was ? top : 0;
}
function openCard(id) {
  cardOpen = id;
  closeParties();
  renderActions();
  if (!acBox.hidden) $('.acp', acBox).focus({ preventScroll: true });
}
function closeCard() {
  const id = cardOpen;
  if (!id) return;
  if (acBox.contains(document.activeElement)) document.activeElement.blur();     // what's being written is kept
  closeParties();
  cardOpen = null;
  renderActions();
  const c = $(`.ac-card[data-ai="${CSS.escape(id)}"] .ac-open`, actionsBox);
  if (c && c.offsetParent) c.focus({ preventScroll: true });
}
acBox.addEventListener('click', (e) => { if (e.target === acBox || e.target.closest('.acp-close')) closeCard(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || acBox.hidden || document.querySelector('.menu, .rp-pop, dialog[open], .file-viewer, .viewer')) return;
  e.preventDefault(); closeCard();
});
/** Enter in an item's words: the next item; on a card, they're done. */
function enterItem(t) { if (t.closest('#ai-card')) t.blur(); else addAction(t.closest('.ai-row').dataset.ai); }

// writing a new one at the foot of a column: it's an item as it's written; Enter starts the next
const newCardAt = () => { const t = document.activeElement; return t && t.classList && t.classList.contains('ac-new') && t.isConnected ? { col: t.closest('.ac-col').dataset.col, text: t.dataset.ai ? '' : t.value, sel: t.selectionStart } : null; };
function focusNew(col, text = '', sel = 0) {
  const t = $(`.ac-col[data-col="${CSS.escape(col)}"] .ac-new`, actionsBox);
  if (!t) return;
  if (text) { t.value = text; fitCell(t); }
  t.focus({ preventScroll: true });
  try { t.setSelectionRange(sel, sel); } catch { /* fine */ }
  t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function writeCard(t) {
  const acts = noteActions(), text = t.value, a = t.dataset.ai && acts.find((x) => x.id === t.dataset.ai);
  fitCell(t);
  if (a) { pushUndo(true); a.text = text; save(); return; }
  if (!text.trim()) return;
  pushUndo();
  const b = { id: uid('a'), text, owner: t.closest('.ac-col').dataset.name || '', created: todayISO(), due: '', status: 'open', done: false, nextAct: '', nextDue: '', nextOwner: '', files: [],
    seq: Math.max(0, ...acts.filter((x) => !x.carried && !x.parent).map((x) => x.seq)) + 1, note: '' };
  acts.push(b);
  t.dataset.ai = b.id;
  save();
}
/** What was written becomes its card (`again`: ready for the next one). */
function addedCard(t, again) {
  const id = t.dataset.ai, col = t.closest('.ac-col').dataset.col, there = t.isConnected;
  if (!id) return;
  const a = noteActions().find((x) => x.id === id);
  if (a && !a.text.trim()) cur.meeting.actions = noteActions().filter((x) => x !== a);      // it was all rubbed out
  else if (a && a.text !== a.text.trim()) a.text = a.text.trim();
  Reflect.deleteProperty(t.dataset, 'ai');
  t.value = '';
  save();
  if (there) renderActions();
  renderList();
  if (again) focusNew(col);
}
let tapUp = 0, tapped = false;
document.addEventListener('pointerdown', () => { tapped = true; }, { capture: true, passive: true });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { tapped = false; tapUp = performance.now(); }, { capture: true, passive: true });
/** After the tap that's going on has done what it does (drawing again under it would lose it). */
function afterTap(run) { const go = () => { if (tapped || performance.now() - tapUp < 120) setTimeout(go, 60); else run(); }; go(); }
actionsBox.addEventListener('input', (e) => { if (e.target.classList.contains('ac-new')) writeCard(e.target); });
actionsBox.addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('ac-new') || e.isComposing) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); addedCard(e.target, true); }
  else if (e.key === 'Escape') { e.preventDefault(); e.target.blur(); }
});
actionsBox.addEventListener('focusout', (e) => {
  const t = e.target, n = cur;
  if (t.classList && t.classList.contains('ac-new') && t.dataset.ai) afterTap(() => { if (cur === n && document.activeElement !== t) addedCard(t); });
});
actionsBox.addEventListener('click', async (e) => {
  if (!cardsOn() || !cur) return;
  const o = e.target.closest('.ac-open'), h = e.target.closest('.ac-h');
  if (o) return openCard(o.closest('.ac-card').dataset.ai);
  if (h) {
    const c = h.closest('.ac-col'), k = c.dataset.col, v = !c.classList.contains('shut');
    cardFolds.set(k, v);
    c.classList.toggle('shut', v);
    h.setAttribute('aria-expanded', !v);
    $('.ac-arrow', h).textContent = v ? '▸' : '▾';
    return;
  }
  const b = e.target.closest('.ac-by'), f = e.target.closest('.ac-filter');
  if (b) {
    const v = await menu(b, [{ note: 'Columns' }, ...Object.entries(C.GROUPS).map(([k, l]) => ({ label: `By ${l.toLowerCase()}`, value: k, checked: cardsBy() === k }))]);
    if (v) { setPref('aiBy', v); renderActions(); }
  } else if (f) {
    const on = filterOf();
    const v = await menu(f, [{ note: 'Show only' }, ...[['owner', 'Responsible party…', 'owner'], ['target', 'Target…', 'target'], ['created', 'Created…', 'created'], ['item', 'Status or words…', 'status', 'q']].map(([k, label, ...x]) => ({ label, value: k, checked: x.some((y) => on[y]) }))]);
    const at = v && $('.ac-filter', actionsBox);
    if (at) filterMenu(at, v);
  }
});

// a card, dragged to another column (or up and down its own): with a mouse or the Pencil at once, with a finger after holding it
let cd = null;
function cardOver(x, y) {
  const at = document.elementFromPoint(x, y), col = at && at.closest('.ac-col'), card = at && at.closest('.ac-card');
  return { col: col && actionsBox.contains(col) ? col : null, card: card && actionsBox.contains(card) ? card : null };
}
function clearCardDrag() {
  if (!cd) return;
  clearTimeout(cd.hold); cancelAnimationFrame(cd.raf);
  if (cd.ghost) cd.ghost.remove();
  for (const x of $$('.ac-col.drop-here, .ac-card.dragging, .ac-card.drop-before, .ac-card.drop-after', actionsBox)) x.classList.remove('drop-here', 'dragging', 'drop-before', 'drop-after');
  document.body.classList.remove('dragging-card');
  cd = null;
}
function liftCard() {
  if (!cd || cd.on) return;
  cd.on = true;
  drag = null;                                         // (the page stays still)
  const b = cd.card.getBoundingClientRect(), g = cd.card.cloneNode(true);
  cd.dx = cd.x - b.left; cd.dy = cd.y - b.top;
  g.classList.add('ac-ghost');
  g.style.width = b.width + 'px';
  document.body.append(g);
  cd.ghost = g;
  cd.card.classList.add('dragging');
  document.body.classList.add('dragging-card');
  try { cd.card.setPointerCapture(cd.pid); } catch { /* fine */ }
  overCard();
  const roll = () => {                                 // near an edge, what's past it comes into view
    if (!cd || !cd.on) return;
    const sc = aiSideOn() ? aiSideBody : $('#note-scroll'), r = sc.getBoundingClientRect(), bd = $('.ac-board', actionsBox), q = bd && bd.getBoundingClientRect();
    if (cd.y < r.top + 40) sc.scrollTop -= 10; else if (cd.y > r.bottom - 40) sc.scrollTop += 10;
    if (q) { if (cd.x < Math.max(q.left, r.left) + 36) bd.scrollLeft -= 10; else if (cd.x > Math.min(q.right, r.right) - 36) bd.scrollLeft += 10; }
    cd.raf = requestAnimationFrame(roll);
  };
  cd.raf = requestAnimationFrame(roll);
}
function overCard() {
  cd.ghost.style.transform = `translate(${cd.x - cd.dx}px, ${cd.y - cd.dy}px) rotate(1.5deg)`;
  const { col, card } = cardOver(cd.x, cd.y), by = cardsBy();
  for (const x of $$('.ac-col.drop-here, .ac-card.drop-before, .ac-card.drop-after', actionsBox)) x.classList.remove('drop-here', 'drop-before', 'drop-after');
  cd.to = null; cd.at = null;
  if (!col) return;
  if (col !== cd.col) {
    const a = JSON.parse(JSON.stringify(cd.a));        // would it change anything there?
    if (!C.moveTo(a, partiesOf(a.owner), by, cd.col.dataset.col, col.dataset.col, col.dataset.name || '', setStatus)) return;
    cd.to = col; col.classList.add('drop-here');
  } else if (card && card !== cd.card && by !== 'target' && col.dataset.col !== 'closed') {
    const { old } = actionSections(noteActions()), isOld = (id) => old.some((x) => x.id === id);
    if (isOld(card.dataset.ai) !== isOld(cd.a.id)) return;      // those from earlier meetings stay first
    const b = card.getBoundingClientRect();
    cd.at = card; cd.after = cd.y > b.top + b.height / 2;
    card.classList.add(cd.after ? 'drop-after' : 'drop-before');
  }
}
function dropCard() {
  const { to, at, after, col } = cd, a = noteActions().find((x) => x.id === cd.a.id);
  clearCardDrag();
  if (!a) return;
  if (at) return moveAction(a.id, at.dataset.ai, after);
  if (!to) return;
  pushUndo();
  C.moveTo(a, partiesOf(a.owner), cardsBy(), col.dataset.col, to.dataset.col, to.dataset.name || '', setStatus);
  save();
  renderActions();
  renderList();
  const num = itemNum(a, meetingNo(cur)), k = to.dataset.col;
  toast(k === 'closed' ? `${num} is closed` : k === 'hold' ? `${num} is on hold` : k === 'open' ? `${num} is open` : to.dataset.name ? `${num} is ${to.dataset.name}’s` : cardsBy() === 'target' ? `${num} has no set date` : `${num} has no one yet`, 'Undo', undo);
}
let cardDropT = -Infinity, cardSlid = false;             // (a scroll that starts on a card, or a tap that stops one, doesn't open it)
actionsBox.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.ac-card');
  cardSlid = !!glide;
  if (cd || !card || e.button > 0 || !e.isPrimary || e.target.closest('.ai-check') || !cur || cur.agendaOf) return;
  const a = actionOf(card);
  if (!a) return;
  cd = { card, a, col: card.closest('.ac-col'), x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pid: e.pointerId, on: false, to: null, at: null,
    held: e.pointerType === 'touch' || (e.pointerType === 'pen' && !!card.closest('#ai-side')) };
  if (cd.held) cd.hold = setTimeout(liftCard, 380);
});
document.addEventListener('pointermove', (e) => {
  if (!cd || e.pointerId !== cd.pid) return;
  const far = Math.hypot(e.clientX - cd.x0, e.clientY - cd.y0);
  cd.x = e.clientX; cd.y = e.clientY;
  if (!cd.on) {
    if (far < (cd.held ? 9 : 6)) return;
    if (cd.held) { cardSlid = true; return clearCardDrag(); }      // it's scrolling
    liftCard();
  }
  overCard();
});
document.addEventListener('pointerup', (e) => { if (!cd || e.pointerId !== cd.pid) return; if (!cd.on) return clearCardDrag(); cardDropT = performance.now(); dropCard(); });
document.addEventListener('pointercancel', (e) => { if (cd && e.pointerId === cd.pid) clearCardDrag(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && cd && cd.on) { e.preventDefault(); e.stopPropagation(); cardDropT = performance.now(); clearCardDrag(); } }, true);
actionsBox.addEventListener('touchmove', (e) => { if (cd && cd.on && e.cancelable) e.preventDefault(); }, { passive: false });
actionsBox.addEventListener('contextmenu', (e) => { if (e.target.closest('.ac-card') && (cd || performance.now() - cardDropT < 600)) e.preventDefault(); });
actionsBox.addEventListener('click', (e) => {
  const t = performance.now(), off = t - cardDropT < 350 || (cardSlid && t - tapUp < 400 && e.target.closest('.ac-card'));
  cardDropT = -Infinity; cardSlid = false;
  if (off) { e.preventDefault(); e.stopPropagation(); }
}, true);

// ---------- responsible parties: the meeting's attendees (and the project's people), one or more ----------
let rpPop = null;
function closeParties() { if (rpPop) { rpPop.remove(); rpPop = null; } }
function openParties(a, f = 'owner') {
  closeParties();
  const row = $(`.ai-row[data-ai="${CSS.escape(a.id)}"]`);
  if (!row || !cur) return;
  const people = meetingOf(cur).attendees;
  const more = projectPeople(cur.project).filter((p) => !people.some((x) => personKey(x) === personKey(p)));
  const me = ownerName(), meToo = me && ![...people, ...more].some((p) => ownerKeys().has(nameKey(p.name)));   // you can always pick yourself
  const pop = el('<div class="rp-pop" role="group" aria-label="Responsible parties"></div>');
  pop.dataset.ai = a.id;
  pop.dataset.f = f;
  const sel = f === 'owner' ? '.ai-owner' : '.ai-nown', inSel = f === 'owner' ? '.ai-owner-in' : '.ai-nowner-in';
  const draw = () => {
    const on = new Set(partiesOf(a[f]).map((x) => x.toLowerCase()));
    const chip = (p) => `<button type="button" class="rp-chip" data-name="${esc(p.name)}" aria-pressed="${on.has(p.name.toLowerCase())}">${on.has(p.name.toLowerCase()) ? '✓ ' : ''}${esc(p.name)}${p.company ? ` <i>${esc(p.company)}</i>` : ''}</button>`;
    pop.innerHTML = (people.length ? `<div class="rp-label">Attendees</div><div class="rp-chips">${people.map(chip).join('')}</div>` : '') +
      (more.length ? `<div class="rp-label">Also on ${esc(cur.project)}</div><div class="rp-chips">${more.map(chip).join('')}</div>` : '') +
      (meToo ? `<div class="rp-label">You</div><div class="rp-chips">${chip({ name: me })}</div>` : '') +
      (!people.length && !more.length ? '<p class="rp-none">Add the meeting’s attendees to pick them here.</p><button type="button" class="rp-att">＋ Attendees…</button>' : '') +
      `<div class="rp-foot"><span>${f === 'owner' ? 'Pick one or more, or write names with commas' : `For the next action${a.owner ? ` (left empty: ${esc(a.owner)})` : ''}`}</span>` + '<button type="button" class="rp-done">Done</button></div>';
  };
  draw();
  document.body.append(pop);
  const r = $(sel, row).getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
  pop.style.width = w + 'px';
  pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  pop.style.top = r.bottom + 4 + 'px';
  requestAnimationFrame(() => { const h = pop.offsetHeight; if (r.bottom + 4 + h > innerHeight - 8) pop.style.top = Math.max(8, r.top - h - 4) + 'px'; });
  pop.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });   // the field keeps the cursor
  pop.addEventListener('click', (e) => {
    if (e.target.closest('.rp-done')) return closeParties();
    if (e.target.closest('.rp-att')) { closeParties(); return editInfo('meeting'); }
    const c = e.target.closest('[data-name]');
    if (!c) return;
    const names = partiesOf(a[f]), k = names.findIndex((x) => x.toLowerCase() === c.dataset.name.toLowerCase());
    if (k < 0) names.push(c.dataset.name); else names.splice(k, 1);
    pushUndo();
    a[f] = names.join(', ');
    const inp = $(`.ai-row[data-ai="${CSS.escape(a.id)}"] ${inSel}`);
    if (inp) inp.value = a[f];
    if (f === 'owner') { const n = $(`.ai-row[data-ai="${CSS.escape(a.id)}"] .ai-nowner-in`); if (n) n.placeholder = a.owner || 'Responsible party'; }
    save();
    draw();
  });
  rpPop = pop;
}
document.addEventListener('pointerdown', (e) => {
  if (rpPop && !rpPop.contains(e.target) && !e.target.closest(`.ai-row[data-ai="${CSS.escape(rpPop.dataset.ai)}"] ${rpPop.dataset.f === 'owner' ? '.ai-owner' : '.ai-nown'}`)) closeParties();
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && rpPop) { closeParties(); e.stopPropagation(); } }, true);
addEventListener('resize', closeParties);
document.addEventListener('focusin', (e) => {        // gone on to another field: the list goes too
  if (rpPop && !rpPop.contains(e.target) && !e.target.closest(`.ai-row[data-ai="${CSS.escape(rpPop.dataset.ai)}"] ${rpPop.dataset.f === 'owner' ? '.ai-owner' : '.ai-nown'}`)) closeParties();
});
$('#note-scroll').addEventListener('scroll', closeParties, { passive: true });
$('#note-meeting').addEventListener('click', (e) => {
  const p = e.target.closest('[data-att]'), all_ = e.target.closest('.mt-all');
  const cal = e.target.closest('[data-cal]');
  if (cal) return toCalendar(cal.dataset.cal === 'when' ? meetingEvent(cur) : nextEvent(cur));
  if (!p && !all_) { editInfo('meeting'); return; }
  if (!cur || !isMeeting(cur)) return;
  pushUndo();
  cur.meeting = meetingOf(cur);
  if (all_) for (const a of cur.meeting.attendees) a.at = a.at || 'present';
  else { const a = cur.meeting.attendees[+p.dataset.att]; if (!a) return; const nx = ATTEND_NEXT[a.at || '']; if (nx) a.at = nx; else delete a.at; }
  save();
  renderMeeting();
  const again = p && $(`#note-meeting [data-att="${p.dataset.att}"]`);
  if (again) again.focus({ preventScroll: true });
});

// ---------- running a meeting (js/run.js) ----------
// One topic at a time, over the same page: the rest of it steps aside, and what's written goes where it always does.
// `cur.run` says when it was started (and ended), so it can be picked up again, on any device.

let run = null, runT = 0, runLock = null;       // { id, step }: step 0 is who's here, then the topics, then wrapping up
const runTop = $('#run-top'), runNav = $('#run-nav'), runAdd = $('#run-add');
const RUN_HOURS = 12;
/** Started, and not finished (or forgotten). */
const runLive = (n) => !!(n && n.run && n.run.at && !n.run.end && Date.now() - Date.parse(n.run.at) < RUN_HOURS * 36e5);
/** ▶ on the page: for today's meetings, and an agenda that isn't minutes yet. Any other can be run from ⋯. */
function runButton() {
  const b = $('#run-btn'), d = cur && isMeeting(cur) && !cur.agendaOf ? dayOf(meetingDate(cur)) : '', live = runLive(cur), agenda = d && typeOf(cur).id === 'agenda';
  b.hidden = !live && !(d && !(cur.run && cur.run.end) && (d === todayISO() || (agenda && (d < todayISO() || !meetingOf(cur).when))));
  b.textContent = live ? '▶ Back to the meeting' : '▶ Run the meeting';
}
/** The topics gone over, one at a time: its sections (or the whole page, if it has none). */
function runTopics() {
  const secs = sectionsOf(cur.blocks), first = secs.length ? secs[0].start : cur.blocks.length, loose = cur.blocks.slice(0, first);
  const own = !secs.length || loose.some((b) => b.type !== 'text' || b.text.trim()) ? [{ b: null, head: secs.length ? 'Notes' : 'The meeting', start: 0, end: first }] : [];
  return [...own, ...secs.map((s) => ({ ...s, head: s.b.head }))];
}
const runTopic = () => (run ? runTopics()[run.step - 1] || null : null);
const underTopic = (a, t) => !!(t && t.b && a.topic && (a.topic === topicOf(t.b) || (a.under && headKey(a.under) === headKey(t.b.head))));
/** The items that come up with a topic (`null`: those that are under none). */
function runItems(t) {
  const ts = runTopics(), acts = noteActions().filter((a) => a.text.trim()), anchor = actionsAnchor(cur), loose = (a) => !ts.some((x) => underTopic(a, x));
  return acts.filter((a) => (t ? underTopic(a, t) || (loose(a) && (t.b ? t.b === anchor : ts.length === 1)) : loose(a) && !anchor));
}
async function startRun() {
  if (!cur || !isMeeting(cur) || cur.agendaOf) return;
  const n = cur;
  if (typeOf(n).id === 'agenda') {
    const r = await dialog({ title: 'Start the meeting?', body: '<p class="dlg-p">The agenda becomes the minutes, and a copy of it is kept as it was.</p>', buttons: [{ label: 'Cancel', value: 'cancel' }, { label: '▶ Start', value: 'ok', primary: true }] });
    if (r.value !== 'ok' || cur !== n) return;
    await toMinutes(true);
    if (cur !== n) return;
  }
  if (!runLive(n)) { n.run = { at: now() }; save(); }
  run = { id: n.id, step: 0, base: hist.undo.length };
  syncUndo();
  closeStylePanel(); closeParties();
  document.body.classList.add('running');
  $('#run-name').textContent = seriesLabel(n) || noteTitle(n);
  runNav.hidden = runTop.hidden = false;
  clearInterval(runT);
  runT = setInterval(() => { const c = $('.rn-clock', runTop); if (c && cur && cur.run) c.textContent = runClock(); }, 15000);
  lockRun();
  toStep(0);
}
/** The screen stays on, where the device allows it. */
async function lockRun() { try { if (navigator.wakeLock && run && !runLock) { runLock = await navigator.wakeLock.request('screen'); runLock.addEventListener('release', () => { runLock = null; }); if (!run) runLock.release(); } } catch { runLock = null; } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && run) lockRun(); });
const runClock = () => { const c = RN.clock(cur.run.at); return /started/.test(c) ? c : `${c} in`; };
function leaveRun(draw = true) {
  if (!run) return;
  closeRunAdd();
  tidyTopic();
  run = null;
  syncUndo();
  clearInterval(runT);
  if (runLock) runLock.release().catch(() => {});
  document.body.classList.remove('running', 'run-topic');
  runNav.hidden = runTop.hidden = true; runTop.innerHTML = '';
  if (acBox.contains(document.activeElement)) document.activeElement.blur();
  cardOpen = null;
  if (draw && cur) { renderInfo(); renderBlocks(); $('#note-scroll').scrollTop = 0; }
}
/** Which blocks are the topic's (the others step aside). */
function markRun() {
  const t = runTopic(), ids = new Set(t ? cur.blocks.slice(t.start, t.end).map((b) => b.id) : []);
  for (const e of $$('#blocks > .blk')) e.classList.toggle('run-off', !!run && !ids.has(e.dataset.id));
}
function toStep(k) {
  if (!run || !cur) return;
  const ts = runTopics();
  closeRunAdd(); closeCard();
  const f = document.activeElement; if (f && f.closest && f.closest('#note-page')) f.blur();      // what's being written is kept
  tidyTopic();
  run.step = Math.max(0, Math.min(ts.length + 1, k));
  document.body.classList.toggle('run-topic', !!runTopic());
  drawRun();
  renderBlocks();
  const t = runTopic(), last = t && cur.blocks.slice(t.start, t.end).filter((b) => b.type === 'text').pop();
  lastFocus = last ? { id: last.id, s: last.text.length, e: last.text.length } : null;       // a photo or a file goes into this topic
  $('#note-scroll').scrollTop = 0;
}
function drawRun() {
  if (!run || !cur || cur.id !== run.id) return;
  const ts = runTopics(), m = meetingOf(cur), no = meetingNo(cur);
  run.step = Math.min(run.step, ts.length + 1);
  const t = runTopic(), step = run.step === 0 ? 'start' : t ? 'topic' : 'end', mine = (a) => { const x = ts.find((y) => underTopic(a, y)); return x ? x.head : ''; };
  const say = (a) => ({ id: a.id, num: itemNum(a, no), text: a.text.trim(), owner: tidy(a.owner), due: a.due && a.status !== 'closed' ? (isOverdue(a) ? `due ${fmtDue(a.due)}, late` : isISODay(a.due) ? `due ${fmtDue(a.due)}` : a.due) : '', late: isOverdue(a), done: a.status === 'closed', hold: a.status === 'hold', note: tidy(a.note.split('\n').map((x) => x.replace(/^\s*[•◦▪‣·]\s*/, '').trim()).filter(Boolean).join(' · ')).slice(0, 160), topic: mine(a) });
  const acts = noteActions().filter((a) => a.text.trim()), its = step === 'topic' ? runItems(t) : step === 'start' ? acts.filter((a) => a.carried || !mine(a)) : acts;
  const closed = acts.filter((a) => a.carried && a.status === 'closed').length, nobody = acts.filter((a) => !a.carried && a.status !== 'closed' && !tidy(a.owner)).length, key = seriesKey(cur), list = key ? seriesMeetings(key) : [], usual = step === 'end' && !m.next ? usualNext(key, list) : '';
  const topics = ts.map((x) => x.head), title = (k) => (k === 0 ? 'Start' : k === ts.length + 1 ? 'Wrap up' : topics[k - 1] || '');
  const past = t && t.b ? sectionHistory(cur, t.b) : [];
  const html = RN.topHTML({ past: past.length ? past[0].no : 0, down: !!(t && t.b && pastOpen.has(cur.id + ':' + t.b.id)), photo: !PENCIL, step, k: run.step, of: ts.length, clock: runClock(), steps: Array.from({ length: ts.length + 2 }, (_, k) => (k === run.step ? 'on' : k < run.step ? 'past' : '')),
    head: step === 'start' ? seriesLabel(cur) || noteTitle(cur) : step === 'end' ? 'Before everyone leaves' : t.head,
    people: m.attendees.map((a) => ({ ...a, said: a.at ? ATTEND[a.at] : '' })), old: its.filter((a) => a.carried).map(say), fresh: its.filter((a) => !a.carried).map(say),
    next: m.next ? localInput(m.next) : '', usual: usual ? `The usual time: ${fmtCreated(usual)}` : '',
    sum: [closed && `${closed} item${closed === 1 ? '' : 's'} closed today`, nobody && `${nobody} new ${nobody === 1 ? 'item has' : 'items have'} nobody responsible yet`, `${openActions(cur)} open in all`].filter(Boolean).join(' · ') });
  if (runTop.dataset.html !== html) { runTop.innerHTML = html; runTop.dataset.html = html; }
  const nav = RN.navHTML({ step, prev: run.step > 0 ? title(run.step - 1) : '', next: title(run.step + 1) });
  if (runNav.dataset.html !== nav) { runNav.innerHTML = nav; runNav.dataset.html = nav; }
}
runTop.addEventListener('click', async (e) => {
  if (!run || !cur) return;
  const li = e.target.closest('.rn-i'), a = li && noteActions().find((x) => x.id === li.dataset.ai), b = e.target.closest('button');
  if (!b) return;
  if (b.matches('.rn-jump')) {
    const ts = runTopics(), v = await menu(b, [{ label: 'Start: who’s here', value: '0', checked: run.step === 0 }, ...ts.map((t, k) => ({ label: `${k + 1}. ${t.head}${t.b && t.b.closed ? ' (closed)' : ''}`, value: String(k + 1), checked: run.step === k + 1 })), { label: 'Wrap up', value: String(ts.length + 1), checked: run.step === ts.length + 1 }, '-', { label: '＋ Add a topic…', value: 'add' }]);
    if (v === 'add') { const name = await askSectionName('Add a topic'); if (name && run) { const at = (runTopic() || { end: cur.blocks.length }).end; addSection(name, run.step === 0 ? cur.blocks.length : at); const k = runTopics().findIndex((t) => t.head === name); if (k >= 0) { toStep(k + 1); runNote(); } } } else if (v) toStep(+v);
  } else if (b.matches('.rn-check') && a) {
    pushUndo(); setStatus(a, a.status === 'closed' ? 'open' : 'closed'); save(); renderActions(); renderList();
  } else if (b.matches('.rn-open') && a) openCard(a.id);
  else if (b.matches('.rn-place') && a) {
    const ts = runTopics().filter((t) => t.b), v = await menu(b, [{ note: 'Its topic' }, ...ts.map((t, k) => ({ label: t.head, value: String(k), checked: underTopic(a, t) })), ...(a.topic ? ['-', { label: 'None', value: 'none' }] : [])]);
    if (!v || !run) return;
    pushUndo();
    if (v === 'none') { delete a.topic; delete a.under; } else { a.topic = topicOf(ts[+v].b); a.under = ts[+v].b.head; }
    save(); drawRun();
  } else if (b.dataset.att || b.matches('.rn-all')) {
    pushUndo();
    cur.meeting = meetingOf(cur);
    if (b.matches('.rn-all')) for (const p of cur.meeting.attendees) p.at = p.at || 'present';
    else { const p = cur.meeting.attendees[+b.dataset.att], nx = p && ATTEND_NEXT[p.at || '']; if (nx) p.at = nx; else if (p) delete p.at; }
    save(); drawRun();
  } else if (b.matches('.rn-past')) {
    const t = runTopic(), k = t && t.b && cur.id + ':' + t.b.id;
    if (k) { if (pastOpen.has(k)) pastOpen.delete(k); else pastOpen.add(k); drawRun(); renderBlocks(); }
  } else if (b.matches('.rn-photo')) $('#add-photo').click();
  else if (b.matches('.rn-people')) { await editInfo('meeting'); drawRun(); }
  else if (b.matches('.rn-usual')) { const m = meetingOf(cur), u = usualNext(seriesKey(cur), seriesMeetings(seriesKey(cur))); if (u) { pushUndo(); cur.meeting = { ...m, next: u }; save(); drawRun(); } }
});
runTop.addEventListener('change', (e) => {
  if (!run || !e.target.matches('.rn-next')) return;
  const d = new Date(e.target.value); pushUndo();
  cur.meeting = { ...meetingOf(cur), next: isNaN(d) ? '' : d.toISOString() }; save(); drawRun();
});
runNav.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) e.preventDefault(); });      // (the keyboard stays up, and the buttons stay where they were tapped)
runNav.addEventListener('click', (e) => {
  const b = e.target.closest('[data-run]'), v = b && b.dataset.run;
  if (!v || !run) return;
  if (v === 'prev' || v === 'next') toStep(run.step + (v === 'next' ? 1 : -1));
  else if (v === 'note') runNote();
  else if (v === 'finish') finishRun();
  else openRunAdd(v);
});
$('#run-exit').addEventListener('click', () => leaveRun());
const runText = () => { const t = runTopic(); return (t && cur.blocks.slice(t.start, t.end).filter((x) => x.type === 'text').pop()) || null; };
const noEmptyEnd = (v) => v.replace(/(^|\n)[^\S\n]*•\s*$/, '').replace(/\s+$/, '');
/** A bullet started and left empty isn't kept. */
function tidyTopic() {
  const b = run && cur && cur.id === run.id ? runText() : null;
  if (!b || !/(^|\n)[^\S\n]*•\s*$/.test(b.text)) return;
  const was = noEmptyEnd(b.text), fmt = cutFmt(getFmt(b), 0, was.length);
  b.text = was; setFmt(b, fmt); save();
}
/** ＋ Note: a new bullet at the end of the topic's notes, ready to write on. `said`: written there for you (“Decision: …”). */
function runNote(said = '') {
  const b = runText();
  if (!b) return;
  const was = noEmptyEnd(b.text), line = { text: BULLET + said, fmt: said ? [[BULLET.length, BULLET.length + 9, { b: 1 }]] : [] };
  const j = joinTexts([...(was ? [{ text: was, fmt: cutFmt(getFmt(b), 0, was.length) }] : []), line]);
  if (j.text !== b.text) { pushUndo(); b.text = j.text; setFmt(b, j.fmt); renderBlocks(); save(); }
  lastFocus = { id: b.id, s: b.text.length, e: b.text.length };
  const e = $(`.blk-text[data-id="${CSS.escape(b.id)}"]`), sc = $('#note-scroll').getBoundingClientRect();
  if (!said) focusText(b.id, b.text.length);
  const lines = Math.max(1, b.text.split('\n').length), y = e.getBoundingClientRect().top + lines * lineHeight();      // the new line is in view
  if (y > sc.bottom - 40) $('#note-scroll').scrollTop += y - sc.bottom + sc.height / 2;
}
function openRunAdd(kind) {
  const t = runTopic(), m = meetingOf(cur), me = ownerName(), people = [...m.attendees.filter((a) => a.at !== 'absent').map((a) => a.name)];
  if (me && !people.some((p) => ownerKeys().has(nameKey(p)))) people.push(me);
  const nx = m.next ? dayOf(m.next) : '';
  runAdd.innerHTML = RN.addHTML({ kind, head: t ? t.head : '', people: people.slice(0, 16), dues: [nx ? [`Next meeting, ${fmtDue(nx)}`, nx] : ['Next meeting', 'Prior to next meeting'], ['1 week', plusDays(todayISO(), 7)], ['2 weeks', plusDays(todayISO(), 14)], ['ASAP', 'ASAP']] });
  runAdd.dataset.kind = kind;
  $('#toast').hidden = true;
  runAdd.hidden = false;
  const ta = $('.rn-text', runAdd);
  setInputMode(ta);
  ta.focus({ preventScroll: true });
}
function closeRunAdd() { if (runAdd.hidden) return; runAdd.hidden = true; runAdd.innerHTML = ''; }
function addFromRun() {
  const text = $('.rn-text', runAdd).value.trim(), kind = runAdd.dataset.kind;
  if (!text) return $('.rn-text', runAdd).focus();
  if (kind === 'decision') { const who = $$('.rn-own [aria-pressed="true"]', runAdd).map((x) => x.dataset.own).join(', '); closeRunAdd(); runNote(DC.decisionText({ text, who }, ownDay(cur))); toast('The decision is in the notes', 'Undo', undo); return; }
  const date = $('.rn-date input', runAdd).value, due = $('.rn-dues [data-due][aria-pressed="true"]', runAdd), t = runTopic(), acts = noteActions();
  pushUndo();
  const a = { id: uid('a'), text, owner: $$('.rn-own [aria-pressed="true"]', runAdd).map((x) => x.dataset.own).join(', '), created: todayISO(), due: isISODay(date) ? date : due ? due.dataset.due : '', status: 'open', done: false, nextAct: '', nextDue: '', nextOwner: '', files: [], note: '',
    seq: Math.max(0, ...acts.filter((x) => !x.carried && !x.parent).map((x) => x.seq)) + 1, ...(t && t.b ? { topic: topicOf(t.b), under: t.b.head } : {}) };
  acts.push(a);
  closeRunAdd();
  save(); renderActions(); renderList();
  toast(`Action item ${itemNum(a, meetingNo(cur))} added`, 'Undo', undo);
}
runAdd.addEventListener('click', (e) => {
  if (e.target === runAdd || e.target.closest('.rn-x')) return closeRunAdd();
  const o = e.target.closest('[data-own]'), d = e.target.closest('[data-due]');
  if (o) { const on = o.getAttribute('aria-pressed') !== 'true'; o.setAttribute('aria-pressed', String(on)); }
  else if (d) { const on = d.getAttribute('aria-pressed') !== 'true'; for (const x of $$('[data-due]', runAdd)) x.setAttribute('aria-pressed', String(on && x === d)); $('.rn-date input', runAdd).value = ''; $('.rn-date span', runAdd).textContent = 'Date…'; $('.rn-date', runAdd).classList.remove('on'); }
  else if (e.target.closest('.rn-add')) addFromRun();
});
runAdd.addEventListener('change', (e) => { if (e.target.type !== 'date') return; for (const x of $$('[data-due]', runAdd)) x.setAttribute('aria-pressed', 'false'); $('.rn-date', runAdd).classList.toggle('on', !!e.target.value); $('.rn-date span', runAdd).textContent = e.target.value ? fmtDue(e.target.value) : 'Date…'; });
runAdd.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.matches('.rn-text')) { e.preventDefault(); addFromRun(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRunAdd(); } });
function finishRun() {
  const n = cur, took = RN.clock(n.run.at);
  n.run = { ...n.run, end: now() };
  save();
  leaveRun();
  toast(/started/.test(took) ? 'The meeting is finished. These are its minutes' : `Finished: ${took}. These are its minutes`, 'Go back to it', () => { if (cur === n) { delete n.run.end; startRun(); } }, 9000);
}

// ---------- Clue tracker ----------
// A detective's notepad for the board game: who holds which card, worked out as far as your marks, the
// number of cards in each hand and the suggestions allow. Players are in seating order, you first.

const CLUE_ROOMS = ['Kitchen', 'Ballroom', 'Conservatory', 'Dining Room', 'Billiard Room', 'Library', 'Lounge', 'Hall', 'Study'];
const CLUE_SETS = {
  classic: { label: 'Classic', who: ['Miss Scarlet', 'Colonel Mustard', 'Mrs. White', 'Mr. Green', 'Mrs. Peacock', 'Professor Plum'],
    what: ['Candlestick', 'Knife', 'Lead Pipe', 'Revolver', 'Rope', 'Wrench'], where: CLUE_ROOMS },
  modern: { label: 'Since 2016', who: ['Miss Scarlet', 'Colonel Mustard', 'Dr. Orchid', 'Mr. Green', 'Mrs. Peacock', 'Professor Plum'],
    what: ['Candlestick', 'Dagger', 'Lead Pipe', 'Revolver', 'Rope', 'Wrench'], where: CLUE_ROOMS },
  uk: { label: 'Cluedo (UK)', who: ['Miss Scarlett', 'Colonel Mustard', 'Mrs White', 'Reverend Green', 'Mrs Peacock', 'Professor Plum'],
    what: ['Candlestick', 'Dagger', 'Lead Piping', 'Revolver', 'Rope', 'Spanner'], where: CLUE_ROOMS },
};
const CLUE_CATS = [['who', 'Who', 'Suspects'], ['what', 'What', 'Weapons'], ['where', 'Where', 'Rooms']];
const clueKey = (cat, name) => `${cat}:${name}`;
const handOf = (v) => (v === null || v === undefined || String(v).trim() === '' || !Number.isFinite(+v) ? null : Math.max(0, Math.round(+v)));
/** Cards in each hand when they deal out evenly; null when some players get one more (you set those). */
function clueDefaultHand(cards, players) {
  const total = cards.who.length + cards.what.length + cards.where.length - 3;
  return players > 0 && total % players === 0 ? total / players : null;
}
/** A note's Clue game, tidied: { set, cards: { who, what, where }, players: [{ name, hand }], marks, log }. */
function clueOf(n) {
  const c = (n && n.clue) || {};
  const set = CLUE_SETS[c.set] ? c.set : c.cards ? 'custom' : 'classic';
  const base = CLUE_SETS[set] || CLUE_SETS.classic;
  const list = (k) => [...new Set((c.cards && Array.isArray(c.cards[k]) && c.cards[k].length ? c.cards[k] : base[k]).map((s) => String(s).trim()).filter(Boolean))];
  const cards = { who: list('who'), what: list('what'), where: list('where') };
  const raw = Array.isArray(c.players) && c.players.length >= 2 ? c.players.slice(0, 6) : [{ name: 'Me' }, { name: 'Player 2' }, { name: 'Player 3' }];
  const dh = clueDefaultHand(cards, raw.length);
  const players = raw.map((p, i) => ({ name: String((p && p.name) || (i ? `Player ${i + 1}` : 'Me')), hand: p && 'hand' in p ? handOf(p.hand) : dh }));
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const lists = (o) => Object.fromEntries(Object.entries(obj(o)).map(([k, v]) => [k, clueThoughts(v)]).filter(([, l]) => l.length));
  return { set, cards, players, marks: obj(c.marks),
    notes: Object.fromEntries(Object.entries(obj(c.notes)).map(([k, m]) => [k, lists(m)]).filter(([, m]) => Object.keys(m).length)),  // a box's: notes[card][player]
    rowNotes: lists(c.rowNotes),  // a card's own: rowNotes[card]
    log: Array.isArray(c.log) ? c.log.filter((e) => e && typeof e === 'object') : [] };
}
/** A note is a list of thoughts, in the order added: [{ id, text, at, turn }]. (It used to be one line of text.) */
function clueThoughts(v) {
  return (Array.isArray(v) ? v : typeof v === 'string' ? [{ text: v }] : [])
    .filter((t) => t && typeof t.text === 'string' && t.text.trim())
    .map((t, i) => ({ id: String(t.id || 't' + i), text: t.text, at: typeof t.at === 'string' ? t.at : '', turn: Number.isFinite(t.turn) ? t.turn : null }));
}
/** Every note's text, for search. */
function clueTexts(cl) {
  return [...Object.values(cl.rowNotes || {}), ...Object.values(cl.notes || {}).flatMap((x) => Object.values(x || {}))]
    .flatMap((v) => (Array.isArray(v) ? v.map((t) => (t && t.text) || '') : [String(v)]));
}

/**
 * What the marks prove. K[card][player] is 'v' (has it) or 'x' (doesn't); solution[cat] is the card in
 * the envelope once it's certain; conflicts are cards whose marks can't all be true.
 */
function deduce(c) {
  const P = c.players.length;
  const cards = CLUE_CATS.flatMap(([cat]) => c.cards[cat].map((name) => ({ key: clueKey(cat, name), cat, name })));
  const K = {}, conflicts = new Set(), solution = {}, constraints = [];
  const set = (key, p, v) => {
    const now = K[key][p];
    if (now === v) return false;
    if (now) { conflicts.add(key); return false; }
    K[key][p] = v;
    return true;
  };
  for (const cd of cards) {
    K[cd.key] = {};
    const m = c.marks[cd.key] || {};
    for (let p = 0; p < P; p++) if (m[p] === 'v' || m[p] === 'x') set(cd.key, p, m[p]);
  }
  // the suggestions: who passed has none of the three; who showed has one of them (or the one you saw)
  for (const e of c.log) {
    const keys = [clueKey('who', e.who), clueKey('what', e.what), clueKey('where', e.where)].filter((k) => K[k]);
    for (let i = 1; i < P; i++) {
      const p = (e.by + i) % P;
      if (p === e.shown) break;
      for (const k of keys) set(k, p, 'x');
    }
    if (e.shown != null && e.shown < P) {
      const seen = e.card && keys.find((k) => k.slice(k.indexOf(':') + 1) === e.card);
      if (seen) set(seen, e.shown, 'v');
      else if (keys.length) constraints.push({ p: e.shown, keys });
    }
  }
  const players = [...Array(P).keys()];
  for (let changed = true, guard = 0; changed && guard < 60; guard++) {
    changed = false;
    // a card someone has: nobody else has it
    for (const cd of cards) {
      const h = players.find((p) => K[cd.key][p] === 'v');
      if (h !== undefined) for (const p of players) if (p !== h) changed = set(cd.key, p, 'x') || changed;
    }
    // showed one of three: when two are ruled out, it's the third
    for (const con of constraints) {
      if (con.keys.some((k) => K[k][con.p] === 'v')) continue;
      const open = con.keys.filter((k) => K[k][con.p] !== 'x');
      if (open.length === 1) changed = set(open[0], con.p, 'v') || changed;
      else if (!open.length) for (const k of con.keys) conflicts.add(k);
    }
    // cards in hand: all known, the rest are not theirs; just enough left, they're all theirs
    for (const p of players) {
      const hand = c.players[p].hand;
      if (hand == null) continue;
      const has = cards.filter((cd) => K[cd.key][p] === 'v').length;
      const open = cards.filter((cd) => !K[cd.key][p]);
      if (has > hand) { for (const cd of cards) if (K[cd.key][p] === 'v') conflicts.add(cd.key); continue; }
      if (has === hand) for (const cd of open) changed = set(cd.key, p, 'x') || changed;
      else if (has + open.length === hand) for (const cd of open) changed = set(cd.key, p, 'v') || changed;
    }
    // the envelope: a card nobody has, or the only one of its kind nobody is known to have
    for (const [cat] of CLUE_CATS) {
      const cs = cards.filter((cd) => cd.cat === cat);
      const held = (cd) => players.some((p) => K[cd.key][p] === 'v');
      let sol = cs.find((cd) => players.every((p) => K[cd.key][p] === 'x'));
      if (!sol) { const free = cs.filter((cd) => !held(cd)); if (free.length === 1) sol = free[0]; }
      if (!sol) continue;
      if (solution[cat] && solution[cat] !== sol.key) conflicts.add(sol.key);
      solution[cat] = sol.key;
      for (const p of players) changed = set(sol.key, p, 'x') || changed;
      for (const cd of cs) {
        if (cd === sol || held(cd)) continue;
        const open = players.filter((p) => K[cd.key][p] !== 'x');      // someone has it: if only one player could, they do
        if (open.length === 1) changed = set(cd.key, open[0], 'v') || changed;
        else if (!open.length) conflicts.add(cd.key);
      }
    }
  }
  return { K, solution, conflicts, cards };
}
const clueHolder = (d, key, P) => { for (let p = 0; p < P; p++) if (d.K[key][p] === 'v') return p; return -1; };
const clueName = (key) => key.slice(key.indexOf(':') + 1);
const clueThe = (key) => (key.startsWith('who:') ? '' : 'the ') + clueName(key);
const clueList = (l, word = 'or') => (l.length > 1 ? `${l.slice(0, -1).join(', ')} ${word} ${l[l.length - 1]}` : l[0] || '');

/**
 * The suggestions, read against everything known now. Each has its number (T1, T2…), its cards, who was asked
 * in turn (chain: [player, 'x' passed or 'v' showed]) and what it tells you (kind):
 *   none      nobody could show a card
 *   seen      you saw the card
 *   solved    only one of the three can be the card shown: worked out
 *   known     whoever showed is known to have one of them: nothing more to learn from it
 *   open      unresolved: they have one of two or three, and which isn't known yet
 *   conflict  the marks say they have none of them
 *   mine      you showed a card (seen: the one you showed, when you noted it)
 */
function clueRead(c, d) {
  const P = c.players.length;
  return c.log.map((e, i) => {
    const keys = [clueKey('who', e.who), clueKey('what', e.what), clueKey('where', e.where)].filter((k) => d.K[k]);
    const chain = [];
    for (let j = 1; j < P; j++) {
      const p = (e.by + j) % P;
      chain.push([p, p === e.shown ? 'v' : 'x']);
      if (p === e.shown) break;
    }
    const x = { id: String(e.id || 'i' + i), n: i + 1, e, keys, chain, by: e.by, shown: e.shown == null || e.shown >= P ? null : e.shown, has: [], open: [], seen: null, kind: 'none' };
    if (x.shown == null) return x;
    x.seen = (e.card && keys.find((k) => clueName(k) === e.card)) || null;
    if (x.shown === 0) { x.kind = 'mine'; return x; }
    x.has = keys.filter((k) => d.K[k][x.shown] === 'v');
    x.open = keys.filter((k) => d.K[k][x.shown] !== 'x');
    x.kind = x.seen ? 'seen' : !x.open.length ? 'conflict' : x.open.length === 1 ? 'solved' : x.has.length ? 'known' : 'open';
    return x;
  });
}
const clueUnresolved = (x) => x.kind === 'open' || x.kind === 'conflict';
/** What a suggestion tells you, in words. */
function clueResult(c, x) {
  const pn = (i) => (c.players[i] || {}).name || '?';
  switch (x.kind) {
    case 'none': return x.by === 0 ? 'Nobody else has any of them' : `Nobody but ${pn(x.by)} has any of them`;
    case 'seen': return `${pn(x.shown)} showed you ${clueThe(x.seen)}`;
    case 'mine': return x.seen ? `You showed ${pn(x.by)} ${clueThe(x.seen)}` : `You showed ${pn(x.by)} a card`;
    case 'solved': return `${pn(x.shown)} showed ${clueThe(x.open[0])} (worked out)`;
    case 'known': return `${pn(x.shown)} has ${clueList(x.has.map(clueThe), 'and')}: that explains it`;
    case 'open': return `${pn(x.shown)} has ${clueList(x.open.map(clueThe))}`;
    default: return `That can’t be: ${pn(x.shown)} has none of them`;
  }
}

/** Short names for tight spots: a first letter, or two where players share one. */
function clueInitials(c) {
  const first = c.players.map((p) => (p.name.trim()[0] || '?').toUpperCase());
  return c.players.map((p, i) => (first.filter((f) => f === first[i]).length > 1 ? p.name.trim().slice(0, 2) : first[i]));
}

/** What each player has shown, and to whom; when they couldn't; and who has seen each of your cards. */
function cluePlayersHTML(c, d, R) {
  const pn = (i) => esc((c.players[i] || {}).name || '?'), the = (k) => esc(clueThe(k));
  const list = (ks, w) => esc(clueList(ks.map(clueThe), w));
  return c.players.map((pl, p) => {
    const showed = R.filter((x) => x.shown === p);
    const passed = R.filter((x) => x.chain.some(([q, v]) => q === p && v === 'x'));
    const known = d.cards.filter((cd) => d.K[cd.key][p] === 'v');
    const to = (x) => (x.by === 0 ? 'you' : pn(x.by));
    const items = showed.map((x) => {
      const what = p === 0 ? (x.seen ? `showed ${pn(x.by)} ${the(x.seen)}` : `showed ${pn(x.by)} a card <i>(which one wasn’t noted)</i>`)
        : x.seen ? `showed you ${the(x.seen)}`
        : x.kind === 'solved' ? `showed ${to(x)} ${the(x.open[0])} <i>(worked out)</i>`
        : x.kind === 'known' ? `showed ${to(x)} one of ${list(x.keys)} <i>(has ${list(x.has, 'and')})</i>`
        : x.kind === 'open' ? `showed ${to(x)} ${list(x.open)}`
        : `showed ${to(x)} a card, but has none of ${list(x.keys, 'and')}`;
      return `<li class="cl-pitem k-${x.kind}${x.id === clueFocus ? ' on' : ''}" data-entry="${esc(x.id)}"><button type="button" class="cl-pbtn" aria-pressed="${x.id === clueFocus}">` +
        `<span class="cl-turn">T${x.n}</span><span class="cl-pwhat">${what}</span></button></li>`;
    }).join('');
    const yours = p ? '' : `<div class="cl-yours"><span class="cl-yk">Your cards, and who has seen them</span>${known.length ? known.map((cd) => {
      const who = [...new Set(R.filter((x) => x.kind === 'mine' && x.seen === cd.key).map((x) => x.by))];
      return `<span class="cl-yc"><b>${esc(cd.name)}</b> ${who.length ? who.map(pn).join(', ') : '<i>nobody yet</i>'}</span>`;
    }).join('') : '<i class="cl-pnone">Mark your cards ✓ in your column</i>'}</div>`;
    return `<div class="cl-pblock" data-p="${p}"><div class="cl-ph"><b>${p ? pn(p) : 'You'}</b><span>` +
      `${showed.length ? `showed ${showed.length}` : 'nothing shown yet'}${passed.length ? ` · couldn’t ${passed.length}` : ''} · ${known.length}${pl.hand != null ? ' of ' + pl.hand : ''} cards known</span></div>` +
      (items ? `<ul class="cl-plist">${items}</ul>` : '') +
      (passed.length ? `<p class="cl-ppass">Couldn’t show a card on ${passed.map((x) => 'T' + x.n).join(', ')}</p>` : '') + yours + '</div>';
  }).join('');
}

function clueMeta(n) {
  if (typeOf(n).id !== 'clue') return '';
  const s = deduce(clueOf(n)).solution, k = CLUE_CATS.filter(([cat]) => s[cat]).length;
  return k === 3 ? ' · Solved!' : ` · ${k} of 3 found`;
}
function clueSummary(n) {
  const c = clueOf(n), d = deduce(c), pn = (i) => (c.players[i] || {}).name || '?';
  return {
    answer: CLUE_CATS.map(([cat, label]) => `${label}: ${d.solution[cat] ? clueName(d.solution[cat]) : '?'}`),
    log: clueRead(c, d).map((x) => `T${x.n}. ${pn(x.by)}: ${x.e.who} · ${x.e.what} · ${x.e.where} → ` +
      `${x.kind === 'none' ? 'nobody could show a card' : x.chain.map(([p, v]) => `${pn(p)} ${v === 'v' ? '✓' : '✗'}`).join(', ')}. ${clueResult(c, x)}.`),
    notes: d.cards.flatMap((cd) => [
      ...(c.rowNotes[cd.key] || []).map((t) => `${cd.name}: ${t.text}`),
      ...Object.entries(c.notes[cd.key] || {}).flatMap(([p, l]) => l.map((t) => `${cd.name}, ${pn(+p)}: ${t.text}`)),
    ]),
  };
}

function renderClue() {
  const box = $('#note-clue');
  if (!cur || typeOf(cur).id !== 'clue') { box.hidden = true; box.innerHTML = ''; hideSide(); return; }
  const c = clueOf(cur), d = deduce(c), P = c.players.length;
  if (clueFocusNote !== cur.id) { clueFocus = null; clueLogView = 'all'; clueFocusNote = cur.id; }
  if (side && side.note !== cur.id) hideSide();
  const R = clueRead(c, d);
  clueView = R.map((x) => ({ id: x.id, open: clueUnresolved(x) }));
  const F = (clueFocus && R.find((x) => x.id === clueFocus)) || null;      // the suggestion lit up on the grid
  if (!F) clueFocus = null;
  const fkeys = new Set(F ? F.keys : []);
  const pn = (i) => esc((c.players[i] || {}).name || '?');
  // who showed what, on the grid: a suggestion's turn in the boxes of whoever showed a card (only the card,
  // once it's known which); in your column, who has seen the card you showed them
  const tags = {}, ini = clueInitials(c);
  const tag = (k, p, t) => { const m = tags[k] || (tags[k] = {}); (m[p] || (m[p] = [])).push(t); };
  for (const x of R) {
    if (x.shown == null) continue;
    if (x.kind === 'mine') { if (x.seen) tag(x.seen, 0, { by: x.by }); continue; }
    const got = x.seen || (x.kind === 'solved' ? x.open[0] : null);
    if (got) tag(got, x.shown, { n: x.n, cls: 'got' });
    else if (x.kind === 'known') for (const k of x.has) tag(k, x.shown, { n: x.n, cls: 'known' });
    else for (const k of x.kind === 'conflict' ? x.keys : x.open) tag(k, x.shown, { n: x.n, cls: x.kind === 'conflict' ? 'bad' : 'open' });
  }
  const answer = CLUE_CATS.map(([cat, label]) => {
    const sol = d.solution[cat];
    const left = c.cards[cat].filter((nm) => clueHolder(d, clueKey(cat, nm), P) < 0);
    return `<div class="cl-ans ${sol ? 'found' : ''}"><span class="cl-ans-k">${label}</span>` +
      (sol ? `<b>${esc(clueName(sol))}</b>` : `<b>${left.length} left</b>${left.length && left.length <= 4 ? `<i>${left.map(esc).join(' · ')}</i>` : ''}`) + '</div>';
  }).join('');
  const notesMode = clueMode === 'notes';
  const head = `<tr><th></th>${c.players.map((p, i) => {
    const known = d.cards.filter((cd) => d.K[cd.key][i] === 'v').length;
    return `<th class="${i ? '' : 'me'}">${esc(p.name)}<small>${known}${p.hand != null ? '/' + p.hand : ''}</small></th>`;
  }).join('')}<th class="cl-rn-h">Notes</th></tr>`;
  const SYM = { v: '✓', x: '✗', q: '?' }, SAY = { v: 'has it', x: "doesn't have it", q: 'maybe' };
  const rows = CLUE_CATS.map(([cat, , plural]) => `<tr class="cl-cat"><th colspan="${P + 2}">${plural}</th></tr>` + c.cards[cat].map((nm) => {
    const key = clueKey(cat, nm), m = c.marks[key] || {};
    const cls = (d.conflicts.has(key) ? 'cl-conflict' : d.solution[cat] === key ? 'cl-sol' : clueHolder(d, key, P) >= 0 ? 'cl-held' : '') + (fkeys.has(key) ? ' cl-focus' : '');
    const cells = c.players.map((pl, p) => {
      const user = m[p] || '', auto = d.K[key][p] || '';
      const show = user === 'v' || user === 'x' ? user : auto || user;
      const kind = show && show === user ? 'mine' : show ? 'auto' : '';
      const th = (c.notes[key] || {})[p] || [], last = th.length ? th[th.length - 1].text : '';     // its thoughts: the latest shows
      const more = th.length > 1 ? `<span class="cl-count" aria-hidden="true">${th.length}</span>` : '';
      const said = th.length ? `, ${th.length} note${th.length > 1 ? 's' : ''}: ${last}` : '';
      const sel = side && side.key === key && side.p === p ? ' cl-sel' : '';                         // open on the side
      const tdc = (p ? '' : 'me') + (F && F.shown === p && fkeys.has(key) ? ' cl-fshow' : '');     // who showed, outlined
      const tg = (tags[key] || {})[p] || [], saw = p ? [] : [...new Set(tg.map((t) => t.by))];
      const tagged = !tg.length ? '' : `<span class="cl-tags" aria-hidden="true">${p ? tg.map((t) => `<i class="${t.cls}">T${t.n}</i>`).join('') : saw.map((b) => `<i class="saw">${esc(ini[b])}</i>`).join('')}</span>`;
      const told = !tg.length ? '' : p ? `, showed a card on ${tg.map((t) => 'T' + t.n).join(', ')}` : `, seen by ${saw.map((b) => c.players[b].name).join(', ')}`;
      if (notesMode) {
        // tap to open the box's notes on the side (its mark shows faintly behind)
        return `<td class="${tdc} cl-ncell"><button type="button" class="cl-nbox${sel}" data-key="${esc(key)}" data-p="${p}" aria-label="Notes: ${esc(nm)}, ${esc(pl.name)}${esc(told + said)}">` +
          `<span class="cl-bg ${show}" aria-hidden="true">${SYM[show] || ''}</span>${tagged}${last ? `<span class="cl-note">${esc(last)}</span>` : ''}${more}</button></td>`;
      }
      return `<td class="${tdc}"><button type="button" class="cl-cell ${show} ${kind} ${th.length ? 'has-note' : ''}${sel}" data-key="${esc(key)}" data-p="${p}" aria-label="${esc(nm)}, ${esc(pl.name)}: ${SAY[show] || 'unknown'}${esc(told + said)}">` +
        `${tagged}<span class="cl-sym">${SYM[show] || ''}</span>${last ? `<span class="cl-note">${esc(last)}</span>` : ''}${more}</button></td>`;
    }).join('');
    const rn = c.rowNotes[key] || [], rsel = side && side.key === key && side.p == null ? ' cl-sel' : '';
    return `<tr class="${cls}"><th>${d.solution[cat] === key ? '★ ' : ''}${esc(nm)}</th>${cells}` +
      `<td class="cl-rn"><button type="button" class="cl-rownote${rsel}" data-key="${esc(key)}" aria-label="Notes on ${esc(nm)}${rn.length ? `: ${rn.length}` : ''}">` +
      (rn.length ? `<span class="cl-rn-text">${esc(rn[rn.length - 1].text)}</span>${rn.length > 1 ? `<span class="cl-count" aria-hidden="true">${rn.length}</span>` : ''}`
        : '<span class="cl-rn-add" aria-hidden="true">＋</span>') + '</button></td></tr>';
  }).join('')).join('');
  // the suggestions: each turn, who was asked, and what it tells you now
  const nOpen = R.filter(clueUnresolved).length;
  const log = clueLogView === 'players' ? '' : R.filter((x) => clueLogView !== 'open' || clueUnresolved(x)).map((x) => {
    const e = x.e, res = clueResult(c, x), on = x.id === clueFocus;
    const chain = x.chain.map(([p, v]) => `<span class="cl-c ${v}">${pn(p)} ${v === 'v' ? '✓' : '✗'}</span>`).join('<span class="cl-dot"> · </span>');
    const said = `T${x.n}: ${(c.players[x.by] || {}).name || '?'} suggested ${e.who}, ${e.what}, ${e.where}. ${res}.`;
    return `<li class="cl-entry k-${x.kind}${on ? ' on' : ''}" data-entry="${esc(x.id)}">` +
      `<button type="button" class="cl-ent-main" aria-pressed="${on}" aria-label="${esc(said)} ${on ? 'On the grid' : 'Show it on the grid'}">` +
      `<span class="cl-turn">T${x.n}</span><span class="cl-ent-body"><span class="cl-q"><b>${pn(x.by)}:</b> ${[e.who, e.what, e.where].map(esc).join(' · ')}</span>` +
      `<span class="cl-a">${chain} <span class="cl-res">→ ${esc(res)}</span></span></span></button>` +
      `<button type="button" class="cl-ent-btn" data-edit="${esc(x.id)}" aria-label="Edit suggestion T${x.n}">✎</button>` +
      `<button type="button" class="chip-x" data-unlog="${esc(x.id)}" aria-label="Delete suggestion T${x.n}">×</button></li>`;
  }).join('');
  const fbar = F ? `<div class="cl-focusbar"><button type="button" data-fstep="-1" aria-label="Previous suggestion" ${clueStep(-1) ? '' : 'disabled'}>‹</button>` +
    `<span><b>T${F.n}</b> ${pn(F.by)}: ${F.keys.map((k) => esc(clueName(k))).join(' · ')} ${F.shown != null ? `<i>· ${pn(F.shown)} ✓</i>` : '<i class="none">· nobody showed</i>'}</span>` +
    `<button type="button" data-fstep="1" aria-label="Next suggestion" ${clueStep(1) ? '' : 'disabled'}>›</button>` +
    `<button type="button" data-unfocus aria-label="Take T${F.n} off the grid">×</button></div>` : '';
  box.innerHTML = `<div class="cl-bar"><b>Detective notes</b>
      <span class="cl-mode" role="group" aria-label="Tapping a box">
        <button type="button" data-mode="marks" aria-pressed="${!notesMode}">✓ Marks</button><button type="button" data-mode="notes" aria-pressed="${notesMode}">✎ Notes</button></span>
      <button type="button" class="cl-log-btn">＋ Log a suggestion</button>
      <button type="button" class="cl-setup">Players &amp; cards</button>
      <button type="button" class="cl-new">New game</button></div>
    <div class="cl-answer">${answer}</div>
    ${d.conflicts.size ? '<p class="cl-warn">Some marks can’t all be true (the red rows). Check them, or undo the last change.</p>' : ''}
    ${fbar}<div class="cl-wrap"><table class="cl-grid"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
    <p class="cl-legend">${notesMode
      ? 'Notes: tap a box to open its notes on the side. Write a thought and tap Add, as many as you like. Each card’s Notes open the same way. Switch back to Marks to mark the boxes.'
      : 'Tap a box: ✗ doesn’t have it · ✓ has it · ? maybe. Faint marks are worked out for you, from your marks, the cards in each hand and the suggestions. Switch to Notes to write about a box; a card’s Notes open on the side.'}
      ${R.some((x) => x.shown != null) ? ' <b>T2</b> in a box: that player showed a card on T2, maybe this one (green: it was). Letters in your column: who has seen your card.' : ''}</p>
    <div class="cl-log"><div class="cl-log-head"><div class="ai-title"><b>Suggestions</b><span class="ai-count">${R.length || ''}</span></div>
      ${R.length ? `<span class="cl-logview" role="group" aria-label="Which suggestions"><button type="button" data-logview="all" aria-pressed="${clueLogView === 'all'}">All</button>` +
        `<button type="button" data-logview="open" aria-pressed="${clueLogView === 'open'}">Unresolved${nOpen ? ` <span class="cl-n">${nOpen}</span>` : ''}</button>` +
        `<button type="button" data-logview="players" aria-pressed="${clueLogView === 'players'}">By player</button></span>` : ''}
      <button type="button" class="cl-log-btn2">＋ Log</button></div>
      ${clueLogView === 'players' && R.length ? `<div class="cl-players-view">${cluePlayersHTML(c, d, R)}</div>`
        : log ? `<ol class="cl-entries">${log}</ol>` : `<p class="ai-none">${R.length ? 'Nothing unresolved: every suggestion is worked out.' : 'None logged yet. After each suggestion, tap ＋ Log.'}</p>`}
      ${R.length ? `<p class="cl-legend">${clueLogView === 'players' ? 'Tap one to see it on the grid.' : 'Tap one to see it on the grid. Unresolved: someone showed a card, and which one isn’t known yet.'}</p>` : ''}</div>`;
  box.hidden = false;
  renderSide();
}

/** Players (seating order, cards in hand) and the cards of the edition you play. */
async function clueSetup(isNew) {
  if (!cur) return;
  const c = clueOf(cur);
  const names = c.players.map((p) => p.name), hands = c.players.map((p) => (p.hand == null ? '' : String(p.hand)));
  let count = names.length;
  const rows = () => Array.from({ length: count }, (_, i) => `<div class="cl-prow"><span class="cl-pnum">${i + 1}</span>
      <input name="pname${i}" class="info-input" value="${esc(names[i] || (i ? `Player ${i + 1}` : 'Me'))}" placeholder="${i ? `Player ${i + 1}` : 'You'}" autocomplete="off" inputmode="text" aria-label="Player ${i + 1}">
      <input name="phand${i}" class="info-input cl-hand" type="number" min="0" max="30" inputmode="numeric" value="${esc(hands[i] ?? '')}" placeholder="cards" aria-label="Cards in player ${i + 1}'s hand"></div>`).join('');
  const r = await dialog({
    title: isNew ? 'New Clue game' : 'Players and cards',
    cls: 'dlg-wide info-dlg clue-dlg',
    body: `<div class="lbl">Players, in seating order: you first, then going round the table</div>
      <div class="cl-seg cl-count" role="group" aria-label="Number of players">${[2, 3, 4, 5, 6].map((k) => `<button type="button" data-count="${k}" aria-pressed="${k === count}">${k} players</button>`).join('')}</div>
      <div class="cl-players">${rows()}</div>
      <p class="cl-hint">Cards in hand: count yours; for the others, see how the cards were dealt. Leave it empty if you’re not sure.</p>
      <div class="lbl">Cards</div>
      <div class="cl-seg cl-sets">${Object.entries(CLUE_SETS).map(([k, s]) => `<button type="button" data-set="${k}" aria-pressed="${k === c.set}">${esc(s.label)}</button>`).join('')}<button type="button" data-set="custom" aria-pressed="${c.set === 'custom'}">Your own</button></div>
      <div class="cl-lists">${CLUE_CATS.map(([cat, , plural]) => `<label><span class="lbl">${plural}, one per line</span><textarea name="${cat}" class="info-input cl-list" rows="9" inputmode="text">${esc(c.cards[cat].join('\n'))}</textarea></label>`).join('')}</div>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: isNew ? 'Start' : 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const form = d.querySelector('form'), el = (n) => form.elements.namedItem(n);
      const lists = () => Object.fromEntries(CLUE_CATS.map(([cat]) => [cat, el(cat).value.split('\n').map((s) => s.trim()).filter(Boolean)]));
      d.querySelector('.cl-count').addEventListener('click', (e) => {
        const b = e.target.closest('[data-count]');
        if (!b) return;
        for (let i = 0; i < count; i++) names[i] = el('pname' + i).value;
        count = +b.dataset.count;
        const dh = clueDefaultHand(lists(), count);
        for (let i = 0; i < count; i++) hands[i] = dh == null ? '' : String(dh);
        d.querySelector('.cl-players').innerHTML = rows();
        for (const x of d.querySelectorAll('[data-count]')) x.setAttribute('aria-pressed', String(x === b));
      });
      d.querySelector('.cl-sets').addEventListener('click', (e) => {
        const b = e.target.closest('[data-set]');
        if (!b) return;
        const s = CLUE_SETS[b.dataset.set];
        if (s) for (const [cat] of CLUE_CATS) el(cat).value = s[cat].join('\n');
        for (const x of d.querySelectorAll('[data-set]')) x.setAttribute('aria-pressed', String(x === b));
      });
      for (const [cat] of CLUE_CATS) {
        el(cat).addEventListener('input', () => { for (const x of d.querySelectorAll('[data-set]')) x.setAttribute('aria-pressed', String(x.dataset.set === 'custom')); });
      }
    },
  });
  if (r.value !== 'ok') return;
  const f = r.form.elements;
  const players = Array.from({ length: count }, (_, i) => ({
    name: f.namedItem('pname' + i).value.replace(/\s+/g, ' ').trim() || (i ? `Player ${i + 1}` : 'Me'),
    hand: handOf(f.namedItem('phand' + i).value),
  }));
  const cards = Object.fromEntries(CLUE_CATS.map(([cat]) => {
    const l = [...new Set(f.namedItem(cat).value.split('\n').map((s) => s.trim()).filter(Boolean))];
    return [cat, l.length ? l : c.cards[cat]];
  }));
  const pressed = r.form.querySelector('[data-set][aria-pressed="true"]');
  const set = pressed ? pressed.dataset.set : 'custom';
  // keep the marks and suggestions that still fit
  const keys = new Set(CLUE_CATS.flatMap(([cat]) => cards[cat].map((nm) => clueKey(cat, nm))));
  const marks = {};
  for (const [k, m] of Object.entries(c.marks)) {
    if (!keys.has(k) || !m) continue;
    const mm = {};
    for (const [p, v] of Object.entries(m)) if (+p < count) mm[p] = v;
    marks[k] = mm;
  }
  const log = c.log.filter((e) => e.by < count && (e.shown == null || e.shown < count) &&
    keys.has(clueKey('who', e.who)) && keys.has(clueKey('what', e.what)) && keys.has(clueKey('where', e.where)));
  const notes = {}, rowNotes = {};
  for (const [k, m] of Object.entries(c.notes)) {
    if (!keys.has(k) || !m) continue;
    const mm = {};
    for (const [p, v] of Object.entries(m)) if (+p < count && v.length) mm[p] = v;
    if (Object.keys(mm).length) notes[k] = mm;
  }
  for (const [k, v] of Object.entries(c.rowNotes)) if (keys.has(k) && v.length) rowNotes[k] = v;
  pushUndo();
  cur.clue = { set, cards, players, marks, notes, rowNotes, log };
  save();
  renderClue();
  renderList();
}

/**
 * Log a suggestion: who made it, the three cards, and who showed one (the first who could, going round).
 * With `id` (a logged one's), edit that one in place.
 */
async function logSuggestion(id = null) {
  if (!cur) return;
  const c = clueOf(cur), P = c.players.length;
  const at = id ? c.log.findIndex((x, j) => String(x.id || 'i' + j) === id) : -1, old = at >= 0 ? c.log[at] : null;
  if (id && !old) return;
  const last = c.log[c.log.length - 1];
  const by0 = old ? old.by : last ? ((+last.by || 0) + 1) % P : 0;      // the next player, going round
  const known = deduce(c).K, name = (p) => (c.players[p] || {}).name || '?';
  // the answers, going round: ans[player] is 'x' (couldn't show a card) or 'v' (showed one). Nothing is assumed.
  let ans = {};
  if (old && old.shown == null) c.players.forEach((_, p) => { if (p !== old.by) ans[p] = 'x'; });
  else if (old) ans[old.shown] = 'v';
  let seenSel = (old && old.card) || '', seenTouched = !!old;
  const chips = (name, items, sel) => items.map(([v, label]) => `<label class="type-chip"><input type="radio" name="${name}" value="${esc(v)}" ${String(v) === String(sel) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('');
  const r = await dialog({
    title: old ? `Edit suggestion T${at + 1}` : 'Log a suggestion',
    cls: 'dlg-wide info-dlg clue-dlg',
    body: `<div class="lbl">Who made it?</div><div class="type-chips">${chips('by', c.players.map((p, i) => [i, p.name]), by0)}</div>
      ${CLUE_CATS.map(([cat, label]) => `<div class="lbl">${label}</div><div class="type-chips">${chips(cat, c.cards[cat].map((x) => [x, x]), old ? old[cat] : '')}</div>`).join('')}
      <div class="lbl">Asked in turn, going round <span class="opt">tap ✓ by who showed a card</span></div>
      <div class="cl-asked"></div>
      <button type="button" class="cl-nobody" aria-pressed="false">Nobody could show a card</button>
      <div class="cl-seen-sec" hidden><div class="lbl cl-seen-lbl"></div><div class="type-chips cl-seen"></div></div>
      <p class="field-err" data-err="pick" hidden>Pick who, what and where.</p>
      <p class="field-err" data-err="shown" hidden>Who showed a card? Tap ✓ by their name, or Nobody could.</p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: old ? 'Save' : 'Log it', value: 'ok', primary: true }],
    onOpen: (d) => {
      const form = d.querySelector('form');
      const val = (n) => (form.querySelector(`input[name="${n}"]:checked`) || {}).value;
      const orderOf = () => { const by = +val('by'); return Array.from({ length: P - 1 }, (_, i) => (by + 1 + i) % P); };
      // each player in turn: ✗ couldn't, ✓ showed; before whoever showed, they couldn't; after, nobody was asked
      const drawAsked = () => {
        const order = orderOf(), vAt = order.findIndex((q) => ans[q] === 'v'), nobody = vAt < 0 && order.every((q) => ans[q] === 'x');
        d.querySelector('.cl-asked').innerHTML = order.map((p, i) => {
          const st = vAt >= 0 ? (i < vAt ? 'x' : i === vAt ? 'v' : '-') : ans[p] === 'x' ? 'x' : '';
          return `<div class="cl-arow${st === '-' ? ' skip' : ''}${st === 'v' ? ' showed' : ''}" data-p="${p}"><span class="cl-an">${esc(name(p))}${p === 0 ? ' <i>(you)</i>' : ''}</span>` +
            (st === '-' ? '<span class="cl-askip">not asked</span>'
              : `<span class="cl-aseg" role="group" aria-label="${esc(name(p))}"><button type="button" data-ans="x" aria-pressed="${st === 'x'}">✗ No card</button>` +
                `<button type="button" data-ans="v" aria-pressed="${st === 'v'}">✓ Showed</button></span>`) + '</div>';
        }).join('');
        d.querySelector('.cl-nobody').setAttribute('aria-pressed', String(nobody));
        if (vAt >= 0 || nobody) d.querySelector('[data-err="shown"]').hidden = true;
      };
      // the card: the one you saw (you asked), or the one you showed (you were asked)
      const drawSeen = () => {
        const by = +val('by'), order = orderOf(), sv = order.find((q) => ans[q] === 'v'), shower = sv === undefined ? null : sv;
        const picks = CLUE_CATS.map(([cat]) => [cat, val(cat)]).filter(([, v]) => v);
        const iAsked = by === 0 && shower != null, iShowed = shower === 0, sec = d.querySelector('.cl-seen-sec');
        sec.hidden = !(iAsked || iShowed) || !picks.length;
        if (sec.hidden) return;
        d.querySelector('.cl-seen-lbl').textContent = iAsked ? `Which card did ${name(shower)} show you?` : `Which card did you show ${name(by)}?`;
        // only your cards can be shown; one they've seen from you before gives nothing away
        const opts = picks.map(([cat, nm]) => {
          const k = clueKey(cat, nm), kn = known[k] || {};
          return { nm, mine: iShowed && kn[0] === 'v', off: iShowed && kn[0] === 'x',
            before: iShowed && c.log.some((e) => e !== old && e.shown === 0 && e.by === by && e.card === nm) };
        });
        if (!opts.some((o) => o.nm === seenSel && !o.off)) seenSel = '';
        if (iShowed && !seenTouched && !seenSel) { const mine = opts.filter((o) => o.mine); if (mine.length === 1) seenSel = mine[0].nm; }
        d.querySelector('.cl-seen').innerHTML = [{ nm: '', label: 'Not sure' }, ...opts.map((o) => ({ ...o, label: o.nm + (o.before ? ` · ${name(by)} has seen it` : '') }))]
          .map((o) => `<label class="type-chip"><input type="radio" name="seen" value="${esc(o.nm)}" ${o.nm === seenSel ? 'checked' : ''} ${o.off ? 'disabled' : ''}><span>${esc(o.label)}</span></label>`).join('');
      };
      d.querySelector('.cl-asked').addEventListener('click', (e) => {
        const b = e.target.closest('[data-ans]');
        if (!b) return;
        const p = +b.closest('[data-p]').dataset.p, order = orderOf(), i = order.indexOf(p);
        if (b.dataset.ans === 'v') { ans = {}; order.forEach((q, j) => { if (j < i) ans[q] = 'x'; }); ans[p] = 'v'; }
        else order.forEach((q, j) => { if (j <= i) ans[q] = 'x'; });      // couldn't: nor could anyone asked before
        drawAsked();
        drawSeen();
      });
      d.querySelector('.cl-nobody').addEventListener('click', () => { ans = {}; for (const q of orderOf()) ans[q] = 'x'; drawAsked(); drawSeen(); });
      form.addEventListener('change', (e) => {
        if (e.target.name === 'seen') { seenSel = e.target.value; seenTouched = true; return; }
        drawAsked();
        drawSeen();
      });
      form.addEventListener('submit', (e) => {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        const order = orderOf(), okCards = CLUE_CATS.every(([cat]) => val(cat));
        const okShown = order.some((q) => ans[q] === 'v') || order.every((q) => ans[q] === 'x');
        d.querySelector('[data-err="pick"]').hidden = okCards;
        d.querySelector('[data-err="shown"]').hidden = okShown;
        if (!okCards || !okShown) e.preventDefault();
      });
      drawAsked();
      drawSeen();
    },
  });
  if (r.value !== 'ok') return;
  const val = (n) => (r.form.querySelector(`input[name="${n}"]:checked`) || {}).value;
  const by = +val('by'), sv = Array.from({ length: P - 1 }, (_, i) => (by + 1 + i) % P).find((q) => ans[q] === 'v');
  const entry = { id: (old && old.id) || uid('s'), by, who: val('who'), what: val('what'), where: val('where'), shown: sv === undefined ? null : sv, card: '' };
  if ((by === 0 && entry.shown != null) || entry.shown === 0) entry.card = val('seen') || '';
  pushUndo();
  cur.clue = clueOf(cur);
  const log = cur.clue.log, i = old ? log.findIndex((x, j) => String(x.id || 'i' + j) === id) : -1;
  if (i >= 0) log[i] = entry; else log.push(entry);
  if (old && clueFocus === id) clueFocus = entry.id;
  save();
  renderClue();
  renderList();
  // what it tells you
  const c2 = clueOf(cur), x = clueRead(c2, deduce(c2)).find((y) => y.id === entry.id);
  if (x) toast(`T${x.n} ${old ? 'saved' : 'logged'}: ${clueResult(c2, x)}`);
}

/** New game: a fresh sheet (a new document), with the same players and cards. */
async function newClueGame() {
  const c = clueOf(cur);
  await createNote('clue', { title: `Clue game, ${new Date().toLocaleDateString([], { dateStyle: 'medium' })}`, project: cur.project || '', created: now() });
  cur.clue = { set: c.set, cards: c.cards, players: c.players, marks: {}, notes: {}, rowNotes: {}, log: [] };
  save();
  renderClue();
  renderList();
  toast('New game: same players and cards');
}

const clueEl = $('#note-clue');
let clueMode = 'marks';          // what tapping a box does: mark it, or write a note in it
let clueFocus = null, clueFocusNote = null;   // the suggestion lit up on the grid (its id), and in which note
let clueLogView = 'all';         // the log: all the suggestions, the unresolved ones, or by player
let clueView = [];               // the suggestions as last drawn: [{ id, open }]
/** The suggestion before (-1) or after (1) the one on the grid, in the log as it's filtered; or null. */
function clueStep(dir) {
  const i = clueView.findIndex((x) => x.id === clueFocus);
  if (i < 0) return null;
  for (let j = i + dir; j >= 0 && j < clueView.length; j += dir) if (clueLogView !== 'open' || clueView[j].open) return clueView[j].id;
  return null;
}
/** Bring the lit-up rows into view under the banner: all three, centred, when they fit. */
function clueShowFocus() {
  const rows = [...clueEl.querySelectorAll('tr.cl-focus')];
  if (!rows.length) return;
  const sc = $('#note-scroll'), s = sc.getBoundingClientRect(), bar = clueEl.querySelector('.cl-focusbar');
  const barH = bar ? bar.offsetHeight + 8 : 0;
  const top = rows[0].getBoundingClientRect().top - s.top, bottom = rows[rows.length - 1].getBoundingClientRect().bottom - s.top;
  const seen = (!sideEl.hidden && sideEl.classList.contains('sheet') ? Math.min(s.bottom, sideEl.getBoundingClientRect().top) : s.bottom) - s.top;   // above the notes sheet
  if (top >= barH && bottom <= seen) return;                          // all in view already
  const room = seen - barH, off = bottom - top <= room - 16 ? (room - (bottom - top)) / 2 : 8;
  stopGlide();
  sc.scrollTo({ top: Math.max(0, sc.scrollTop + top - barH - off), behavior: 'smooth' });
}

// ---------- the Clue tracker: a box's notes, on the side ----------
// A box (a card and a player), or a card's own Notes, opens here: its thoughts in the order added, and Add for
// another. Beside the page on iPad; from the bottom on iPhone, and on an iPad page too narrow to share.

const sideEl = $('#clue-side'), sideIn = $('.cs-input', sideEl), sideList = $('.cs-list', sideEl);
const sideRef = $('.cs-ref', sideEl), sideClear = $('.cs-clear', sideEl);
let side = null;            // what's open: { note, key, p } (p null: the card's own notes)
let sideRefId = null;       // the suggestion shown for reference (the last one)
let padMark = null, sidePrev = '';    // the writing pad's cursor, and its text before the last change
let sideEditing = null;     // the thought being changed (its id)
let sideLast = null;        // what the side last showed (to start a new one at its newest thought)
const sideOf = (c, s = side) => (s.p == null ? c.rowNotes[s.key] || [] : (c.notes[s.key] || {})[s.p] || []);

/**
 * Beside the page on an iPad held sideways, otherwise from the bottom. Beside a page that would be left too
 * narrow, the notes list steps aside while it's open (and comes back with Done).
 */
function sideLayout() {
  if (sideEl.hidden) return;
  const dock = innerWidth >= 1000, was = sideEl.classList.contains('dock'), body = document.body;
  if (!dock) body.classList.remove('side-list-away');
  const width = (w) => Math.round(Math.max(280, Math.min(360, w * 0.36)));
  let w = $('#note-pane').clientWidth;
  if (dock && !body.classList.contains('list-hidden') && !body.classList.contains('side-list-away') && w - width(w) < 640) {
    body.classList.add('side-list-away');          // the page gets the whole width
    w = innerWidth;
  }
  const sw = width(w);
  sideEl.classList.toggle('dock', dock);
  sideEl.classList.toggle('sheet', !dock);
  sideEl.style.width = dock ? sw + 'px' : '';
  $('#side-room').style.height = dock ? '' : sideEl.offsetHeight + 'px';      // room to scroll the grid clear of the sheet
  if (dock !== was) requestAnimationFrame(() => { if (cur) renderBlocks(); });  // the page changed width
}
new ResizeObserver(() => sideLayout()).observe($('#note-pane'));

function openSide(key, p) {
  if (!cur) return;
  if (side && (side.key !== key || side.p !== p)) sideCommit();      // what was written goes where it was written
  side = { note: cur.id, key, p };
  sideEl.hidden = false;
  sideEl.classList.toggle('write', !kbdOn());                        // writing by hand: a ruled pad at the bottom
  sideLayout();
  renderClue();                                                      // the box is outlined, and the side drawn
  sizeSideIn();
  if (!kbdOn() || !sideOf(clueOf(cur)).length) sideIn.focus({ preventScroll: true });   // ready to write in
  requestAnimationFrame(sideShowBox);
}
/** Put the side away. */
function hideSide() {
  if (sideEl.hidden && !side) return;
  const dock = !sideEl.hidden && sideEl.classList.contains('dock');
  side = null;
  sideEditing = null;
  sideLast = null;
  if (sideEl.contains(document.activeElement)) document.activeElement.blur();
  sideEl.hidden = true;
  sideEl.classList.remove('dock', 'sheet');
  document.body.classList.remove('side-list-away');   // the notes list comes back
  $('#side-room').style.height = '';
  if (dock) requestAnimationFrame(() => { if (cur) renderBlocks(); });
}
/** Keep what's being written on the side: a changed thought is saved, and one not added yet is added. */
function sideCommit() {
  if (!side || !cur || cur.id !== side.note) return;
  const ed = sideEditing && $('.cs-edit', sideEl);
  if (ed) saveThought(sideEditing, ed.value);
  if (sideIn.value.trim()) addThought();
}
function closeSide() {
  sideCommit();
  hideSide();
  renderClue();
}

function renderSide() {
  if (!side) return;
  if (!cur || cur.id !== side.note || typeOf(cur).id !== 'clue') return hideSide();
  const c = clueOf(cur), d = deduce(c), P = c.players.length, isBox = side.p != null;
  if (!d.K[side.key] || (isBox && side.p >= P)) return hideSide();      // that card or player has gone
  const nm = clueName(side.key), pl = isBox ? c.players[side.p].name : '';
  let state;
  if (isBox) {
    const m = (c.marks[side.key] || {})[side.p] || '', auto = d.K[side.key][side.p] || '';
    const k = m === 'v' || m === 'x' ? m : auto;
    state = k ? `${k === 'v' ? 'has it' : 'doesn’t have it'}${k !== m ? ' (worked out)' : ''}` : m === 'q' ? 'maybe' : 'not known yet';
    $('.cs-marks', sideEl).innerHTML = [['x', '✗', 'Doesn’t have it'], ['v', '✓', 'Has it'], ['q', '?', 'Maybe']].map(([v, s, say]) =>
      `<button type="button" data-mark="${v}" aria-pressed="${m === v}" class="${!m && auto === v ? 'auto' : ''}" aria-label="${say}">${s}</button>`).join('');
  } else {
    const h = clueHolder(d, side.key, P), cat = side.key.slice(0, side.key.indexOf(':'));
    state = d.solution[cat] === side.key ? 'in the envelope' : h >= 0 ? `${c.players[h].name} has it` : 'nobody is known to have it yet';
  }
  $('.cs-marks', sideEl).hidden = !isBox;
  $('.cs-name', sideEl).textContent = nm;
  $('.cs-sub', sideEl).textContent = isBox ? `${pl}: ${state}` : `The card: ${state}`;
  sideEl.setAttribute('aria-label', `Notes: ${nm}${isBox ? ', ' + pl : ''}`);
  // the thoughts, oldest first (one being changed keeps what's typed in it)
  const list = sideOf(c), at = side.key + '|' + side.p, fresh = at !== sideLast;
  sideLast = at;
  if (sideEditing && !list.some((t) => t.id === sideEditing)) sideEditing = null;
  const ed0 = sideEditing && $('.cs-edit', sideEl), draft = ed0 ? ed0.value : null, hadFocus = !!ed0 && document.activeElement === ed0;
  const top = sideList.scrollTop;
  sideList.innerHTML = list.length ? list.map((t) => t.id === sideEditing
    ? `<li class="cs-item editing" data-t="${esc(t.id)}"><textarea class="cs-edit" rows="3" aria-label="Change this note" autocomplete="off" autocapitalize="sentences" enterkeyhint="done">${esc(draft ?? t.text)}</textarea>` +
      `<div class="cs-meta"><span></span><button type="button" class="cs-btn" data-tcancel>Cancel</button><button type="button" class="cs-btn cs-save" data-tsave="${esc(t.id)}">Save</button></div></li>`
    : `<li class="cs-item" data-t="${esc(t.id)}"><div class="cs-text">${esc(t.text)}</div>` +
      `<div class="cs-meta"><span>${esc(thoughtWhen(t))}</span><button type="button" class="cs-icon" data-tedit="${esc(t.id)}" aria-label="Change this note">✎</button>` +
      `<button type="button" class="cs-icon" data-tdel="${esc(t.id)}" aria-label="Delete this note">×</button></div></li>`).join('')
    : '<li class="cs-none">Nothing yet. Write a thought below and tap Add, then keep adding.</li>';
  sideList.scrollTop = fresh ? sideList.scrollHeight : top;
  const ed = $('.cs-edit', sideEl);
  if (ed) { setInputMode(ed); if (hadFocus) ed.focus({ preventScroll: true }); }
  const write = !kbdOn();
  sideEl.classList.toggle('write', write);
  sideIn.placeholder = write ? (list.length ? 'Write another note here…' : 'Write your note here…') : list.length ? 'Another thought…' : 'Add a thought…';
  setInputMode(sideIn);
  // the last suggestion, for reference while writing (what's in it from this box is underlined)
  const R = clueRead(c, d), last = R[R.length - 1];
  sideRefId = last ? last.id : null;
  sideRef.hidden = !last;
  if (last) {
    const e = last.e, pn = (i) => (c.players[i] || {}).name || '?', res = clueResult(c, last);
    const hit = (on) => (on ? ' class="hit"' : '');
    sideRef.className = `cs-ref k-${last.kind}`;
    sideRef.innerHTML = '<span class="cs-ref-k">Last suggestion · tap to see it on the grid</span>' +
      `<span class="cs-ref-q"><b>T${last.n}</b> <span${hit(last.by === side.p)}>${esc(pn(last.by))}</span>: ` +
      [['who', e.who], ['what', e.what], ['where', e.where]].map(([cat, nm]) => `<span${hit(clueKey(cat, nm) === side.key)}>${esc(nm)}</span>`).join(' · ') + '</span>' +
      `<span class="cs-ref-a">${last.chain.map(([p, v]) => `<span class="cl-c ${v}${p === side.p ? ' hit' : ''}">${esc(pn(p))} ${v === 'v' ? '✓' : '✗'}</span>`).join(' · ')}` +
      ` <span class="cl-res">→ ${esc(res)}</span></span>`;
    sideRef.setAttribute('aria-label', `Last suggestion, T${last.n}: ${pn(last.by)} suggested ${e.who}, ${e.what}, ${e.where}. ${res}. Show it on the grid`);
  }
}
/** When a thought was added: the time (the date too, another day), and after which suggestion. */
function thoughtWhen(t) {
  const d = t.at ? new Date(t.at) : null;
  const when = !d || isNaN(d) ? '' : d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return [when, t.turn ? `after T${t.turn}` : ''].filter(Boolean).join(' · ');
}

function addThought() {
  if (!side || !cur) return;
  const text = sideIn.value.trim();
  if (!text) return;
  pushUndo();
  cur.clue = clueOf(cur);
  const c = cur.clue, t = { id: uid('t'), text, at: now(), turn: c.log.length };
  if (side.p == null) (c.rowNotes[side.key] || (c.rowNotes[side.key] = [])).push(t);
  else { const m = c.notes[side.key] || (c.notes[side.key] = {}); (m[side.p] || (m[side.p] = [])).push(t); }
  clearPad();
  save();
  renderClue();
  sideList.scrollTop = sideList.scrollHeight;          // the newest, just above the field
}
/** Change the open list's thought `id` with fn(list, index). */
function changeThought(id, fn) {
  if (!sideOf(clueOf(cur)).some((t) => t.id === id)) return false;
  pushUndo();
  cur.clue = clueOf(cur);
  const list = sideOf(cur.clue);
  fn(list, list.findIndex((t) => t.id === id));
  if (!list.length) {                                  // no empty lists left behind
    if (side.p == null) delete cur.clue.rowNotes[side.key];
    else { const m = cur.clue.notes[side.key]; delete m[side.p]; if (!Object.keys(m).length) delete cur.clue.notes[side.key]; }
  }
  save();
  renderClue();
  return true;
}
function delThought(id) {
  if (sideEditing === id) sideEditing = null;
  if (changeThought(id, (l, i) => l.splice(i, 1))) toast('Note deleted', 'Undo', undo);
}
function saveThought(id, text) {
  const t0 = sideOf(clueOf(cur)).find((t) => t.id === id);
  sideEditing = null;
  text = String(text || '').trim();
  if (!t0 || t0.text === text) return renderSide();
  if (!text) return delThought(id);
  changeThought(id, (l, i) => { l[i] = { ...l[i], text }; });
}
function sideMark(v) {
  pushUndo();
  cur.clue = clueOf(cur);
  const marks = cur.clue.marks, m = marks[side.key] || (marks[side.key] = {});
  if (m[side.p] === v) delete m[side.p]; else m[side.p] = v;
  save();
  renderClue();
  renderList();
}
/** Keep the open box in sight: clear of the sheet, and sideways in a grid wider than the page. */
function sideShowBox() {
  const b = clueEl.querySelector('.cl-sel');
  if (!b || !side) return;
  const sc = $('#note-scroll'), s = sc.getBoundingClientRect(), r = b.getBoundingClientRect();
  const bottom = sideEl.classList.contains('sheet') ? Math.min(s.bottom, sideEl.getBoundingClientRect().top) : s.bottom;
  stopGlide();
  if (r.bottom > bottom - 10) sc.scrollTop += r.bottom - bottom + 24;
  else if (r.top < s.top + 10) sc.scrollTop -= s.top + 10 - r.top + 24;
  const wrap = b.closest('.cl-wrap'), w = wrap && wrap.getBoundingClientRect();
  if (w && r.right > w.right) wrap.scrollLeft += r.right - w.right + 8;
  else if (w && r.left < w.left) wrap.scrollLeft -= w.left - r.left + 8;
}
/** The field grows with what's in it (between the heights its look allows). */
function sizeSideIn() {
  if (sideEl.hidden) return;
  sideIn.style.height = 'auto';
  sideIn.style.height = sideIn.scrollHeight + 2 + 'px';
}
function clearPad() {
  sideIn.value = '';
  sidePrev = '';
  padMark = null;
  sideClear.hidden = true;
  sizeSideIn();
}

sideEl.addEventListener('click', (e) => {
  if (!side || !cur) return;
  if (e.target.closest('.cs-close')) return closeSide();
  if (e.target.closest('.cs-ref')) {                   // the last suggestion: light it up on the grid
    if (sideRefId) { clueFocus = sideRefId; renderClue(); clueShowFocus(); }
    return;
  }
  const mk = e.target.closest('[data-mark]');
  if (mk) return sideMark(mk.dataset.mark);
  const ed = e.target.closest('[data-tedit]');
  if (ed) {
    sideEditing = ed.dataset.tedit;
    renderSide();
    const ta = $('.cs-edit', sideEl);
    if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
    return;
  }
  if (e.target.closest('[data-tcancel]')) { sideEditing = null; renderSide(); return; }
  const sv = e.target.closest('[data-tsave]');
  if (sv) return saveThought(sv.dataset.tsave, ($('.cs-edit', sideEl) || {}).value);
  const del = e.target.closest('[data-tdel]');
  if (del) return delThought(del.dataset.tdel);
});
// Add keeps the field, and the keyboard, ready for the next thought
const sideAdd = $('.cs-add-btn', sideEl);
sideAdd.addEventListener('pointerdown', (e) => { e.preventDefault(); addThought(); });
sideAdd.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
sideAdd.addEventListener('click', (e) => { if (e.detail === 0) addThought(); });     // a keyboard or VoiceOver
sideClear.addEventListener('pointerdown', (e) => { e.preventDefault(); clearPad(); });
sideClear.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
sideClear.addEventListener('click', (e) => { if (e.detail === 0) clearPad(); });
// handwriting (Scribble) goes where the cursor is, on the same line, as on the page; Enter or Add adds it
sideIn.addEventListener('input', (e) => {
  const page = caretMark;                             // the page keeps its own cursor
  caretMark = padMark;
  placeAtCursor(sideIn, { text: sidePrev }, e);
  if (keysJustNow()) markCaret(sideIn);
  padMark = caretMark;
  caretMark = page;
  sidePrev = sideIn.value;
  sideClear.hidden = !sideIn.value;
  sizeSideIn();
});
for (const t of ['click', 'keyup']) sideIn.addEventListener(t, () => { padMark = { ta: sideIn, s: sideIn.selectionStart, e: sideIn.selectionEnd }; });
sideEl.addEventListener('keydown', (e) => {
  const t = e.target, cl = t.classList || { contains: () => false };
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    if (cl.contains('cs-input')) { e.preventDefault(); addThought(); return; }
    if (cl.contains('cs-edit')) { e.preventDefault(); saveThought(sideEditing, t.value); return; }
  }
  if (e.key === 'Escape') { if (cl.contains('cs-edit')) { sideEditing = null; renderSide(); } else closeSide(); }
});

clueEl.addEventListener('click', (e) => {
  if (!cur) return;
  const md = e.target.closest('[data-mode]');
  if (md) {
    clueMode = md.dataset.mode;
    renderClue();
    if (clueMode === 'notes') toast('Tap a box to open its notes');
    return;
  }
  const nb = e.target.closest('.cl-nbox, .cl-rownote');      // a box (in Notes) or a card's Notes: open on the side
  if (nb) { openSide(nb.dataset.key, nb.classList.contains('cl-rownote') ? null : +nb.dataset.p); return; }
  const cell = e.target.closest('.cl-cell');
  if (cell) {
    pushUndo();
    cur.clue = clueOf(cur);
    const marks = cur.clue.marks, m = marks[cell.dataset.key] || (marks[cell.dataset.key] = {});
    const next = { '': 'x', x: 'v', v: 'q', q: '' }[m[cell.dataset.p] || ''];
    if (next) m[cell.dataset.p] = next; else delete m[cell.dataset.p];
    save();
    renderClue();
    renderList();
    return;
  }
  if (e.target.closest('.cl-log-btn, .cl-log-btn2')) return logSuggestion();
  if (e.target.closest('.cl-setup')) return clueSetup(false);
  if (e.target.closest('.cl-new')) return newClueGame();
  const lv = e.target.closest('[data-logview]');
  if (lv) { clueLogView = lv.dataset.logview; renderClue(); return; }
  const ed = e.target.closest('[data-edit]');
  if (ed) return logSuggestion(ed.dataset.edit);
  if (e.target.closest('[data-unfocus]')) { clueFocus = null; renderClue(); return; }
  const st = e.target.closest('[data-fstep]');
  if (st) {
    const id = clueStep(+st.dataset.fstep);
    if (id) { clueFocus = id; renderClue(); clueShowFocus(); }
    return;
  }
  const ent = e.target.closest('.cl-ent-main, .cl-pbtn');
  if (ent) {              // tap a suggestion: light it up on the grid (tap again to put it away)
    const id = ent.closest('[data-entry]').dataset.entry;
    clueFocus = clueFocus === id ? null : id;
    renderClue();
    if (clueFocus) clueShowFocus();
    return;
  }
  const x = e.target.closest('[data-unlog]');
  if (x) {
    pushUndo();
    cur.clue = clueOf(cur);
    cur.clue.log = cur.clue.log.filter((en, i) => String(en.id || 'i' + i) !== x.dataset.unlog);
    save();
    renderClue();
    renderList();
    toast('Suggestion deleted', 'Undo', undo);
  }
});


const zz = (v) => String(v).padStart(2, '0');
/** An ISO date as the value of a datetime-local field (local time, to the minute). */
const localInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${zz(d.getMonth() + 1)}-${zz(d.getDate())}T${zz(d.getHours())}:${zz(d.getMinutes())}`; };

/**
 * The document info form. Title, type and date created are required; the project is optional,
 * and a project typed here is kept, to be picked next time.
 * Resolves to { title, type, project, created } or null (cancelled).
 */
async function infoForm({ title = '', type = 'note', project = '', created = now(), updated = null, isNew = false, meeting = null, id = null, focus = '' }) {
  const mt = meeting || emptyMeeting();
  const att = mt.attendees.map((a) => ({ ...a }));
  const im = 'text';      // a form: tapping a field brings up the keyboard (the Pencil still writes in it)
  const typeChips = (sel) => allTypes().filter((t) => (!t.game && !t.hidden) || t.id === sel).map((t) => `<label class="type-chip"><input type="radio" name="doctype" value="${esc(t.id)}" ${t.id === sel ? 'checked' : ''}><span>${esc(t.label)}</span>` +
    (t.custom && !typeInUse(t.id) ? `<button type="button" class="chip-x" data-remove="${esc(t.id)}" aria-label="Remove the type ${esc(t.label)}">×</button>` : '') + '</label>').join('');
  const projChips = (typed) => {
    const list = allProjects();
    if (!list.length) return '<p class="proj-hint">Projects you type here are kept, to pick next time.</p>';
    const q = typed.trim().toLowerCase();
    const exact = list.some((x) => x.toLowerCase() === q);
    const shown = (q && !exact ? list.filter((x) => x.toLowerCase().includes(q)) : list).slice(0, 12);
    return shown.map((x) => `<span class="proj-chip-wrap"><button type="button" class="proj-chip ${x.toLowerCase() === q ? 'on' : ''}" data-project="${esc(x)}">${esc(x)}</button>` +
      (projectInUse(x) ? '' : `<button type="button" class="chip-x" data-forget="${esc(x)}" aria-label="Forget the project ${esc(x)}">×</button>`) + '</span>').join('');
  };
  let sideSaid = false;      // internal or external was picked here (it's the whole series')
  const r = await dialog({
    title: isNew ? 'New document' : 'Document info',
    cls: 'dlg-wide info-dlg',
    body: `<label class="lbl" for="info-title">Title <span class="req">Required</span></label>
      <div class="field"><input id="info-title" name="doctitle" class="info-input" value="${esc(title)}" placeholder="e.g. OAC meeting #12" autocomplete="off" inputmode="${im}">
        <button type="button" class="clear-x" data-clear="doctitle" aria-label="Clear the title">×</button></div>
      <p class="field-err" data-err="doctitle" hidden>Add a title. Every document needs one (for the export, too).</p>
      <div class="lbl">Type <span class="req">Required</span></div>
      <div class="type-chips">${typeChips(type)}</div>
      <div class="add-type"><input name="newtype" class="info-input" placeholder="Add a type, e.g. Punch list" autocomplete="off" inputmode="${im}">
        <button type="button" class="add-type-btn">＋ Add</button></div>
      <label class="lbl" for="info-project">Project <span class="opt">Optional</span></label>
      <div class="field"><input id="info-project" name="project" class="info-input" value="${esc(project)}" placeholder="Type a project, or pick one below" autocomplete="off" inputmode="${im}">
        <button type="button" class="clear-x" data-clear="project" aria-label="Clear the project">×</button></div>
      <div class="project-chips">${projChips(project)}</div>
      <label class="lbl" for="info-created">Date created <span class="req">Required</span></label>
      <input id="info-created" name="created" type="datetime-local" class="info-input" value="${localInput(created)}">
      <p class="field-err" data-err="created" hidden>Pick the date the document was created.</p>
      <section class="meeting-sec" ${type === 'meeting' || type === 'agenda' ? '' : 'hidden'}>
        <div class="sec-title">Meeting</div>
        <div class="ser-row">
          <div><label class="lbl" for="info-series">Series <span class="opt">Optional</span></label>
            <input id="info-series" name="series" class="info-input" value="${esc(mt.series)}" placeholder="e.g. OAC Meeting" autocomplete="off" inputmode="${im}"></div>
          <div><label class="lbl" for="info-number">Meeting #</label>
            <input id="info-number" name="number" type="number" min="1" step="1" class="info-input" value="${mt.number || ''}"></div>
        </div>
        <div class="series-chips"></div>
        <p class="ser-hint" hidden></p>
        <div class="ser-side" role="radiogroup" aria-label="Who it’s with" hidden>${sideChips(false)}</div>
        <label class="lbl" for="info-when">Meeting date and time <span class="opt">Optional</span></label>
        <input id="info-when" name="when" type="datetime-local" class="info-input" value="${mt.when ? localInput(mt.when) : ''}">
        <div class="lbl">Attendees <span class="opt">Optional</span></div>
        <ul class="att-list"></ul>
        <div class="att-add">
          <input name="attname" class="info-input" placeholder="Name" autocomplete="off" inputmode="${im}" aria-label="Attendee's name">
          <input name="attco" class="info-input" placeholder="Company or role" autocomplete="off" inputmode="${im}" aria-label="Attendee's company or role">
          <button type="button" class="att-add-btn">＋ Add</button>
        </div>
        <div class="att-suggest"></div>
        <button type="button" class="att-all" hidden></button>
        <button type="button" class="att-copy" hidden></button>
        <label class="lbl" for="info-purpose">Purpose <span class="opt">Optional</span></label>
        <input id="info-purpose" name="purpose" class="info-input" value="${esc(mt.purpose)}" placeholder="e.g. Weekly OAC meeting" autocomplete="off" inputmode="${im}">
        <label class="lbl" for="info-location">Location <span class="opt">Optional</span></label>
        <input id="info-location" name="location" class="info-input" value="${esc(mt.location)}" placeholder="e.g. Site trailer, or Teams" autocomplete="off" inputmode="${im}">
        <label class="lbl" for="info-next">Next meeting <span class="opt">Optional</span></label>
        <input id="info-next" name="next" type="datetime-local" class="info-input" value="${mt.next ? localInput(mt.next) : ''}">
        <button type="button" class="att-copy next-usual" hidden></button>
      </section>
      ${updated ? `<p class="info-edited">Last edited ${esc(fmtCreated(updated))}</p>` : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: isNew ? 'Create' : 'Done', value: 'ok', primary: true }],
    onOpen: (d) => {
      const form = d.querySelector('form'), el = (n) => form.elements.namedItem(n);
      const tbox = d.querySelector('.type-chips'), pbox = d.querySelector('.project-chips');
      const add = el('newtype'), proj = el('project');
      const picked = () => (d.querySelector('input[name="doctype"]:checked') || {}).value || type;
      const doAdd = () => { const id = addType(add.value); if (!id) return; add.value = ''; tbox.innerHTML = typeChips(id); };
      const okBtn = () => d.querySelector('button[value="ok"]');
      d.querySelector('.add-type-btn').addEventListener('click', doAdd);
      add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); doAdd(); } });
      for (const n of ['doctitle', 'project']) {
        el(n).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); okBtn().click(); } });
      }
      tbox.addEventListener('click', (e) => {          // × on a type no document uses
        const x = e.target.closest('[data-remove]');
        if (!x) return;
        e.preventDefault();
        e.stopPropagation();
        const keep = picked() === x.dataset.remove ? type : picked();
        removeType(x.dataset.remove);
        tbox.innerHTML = typeChips(allTypes().some((t) => t.id === keep) ? keep : 'note');
      });
      proj.addEventListener('input', () => { pbox.innerHTML = projChips(proj.value); });
      pbox.addEventListener('click', (e) => {
        const f = e.target.closest('[data-forget]'), c = e.target.closest('[data-project]');
        if (f) forgetProject(f.dataset.forget);
        else if (c) proj.value = c.dataset.project;
        else return;
        pbox.innerHTML = projChips(proj.value);
      });
      d.addEventListener('click', (e) => {             // × in a field: clear it
        const c = e.target.closest('[data-clear]');
        if (!c) return;
        el(c.dataset.clear).value = '';
        if (c.dataset.clear === 'project') pbox.innerHTML = projChips('');
        el(c.dataset.clear).focus();
      });
      // required: a title and a date created
      form.addEventListener('submit', (e) => {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        const cv = el('created').value;
        const bad = { doctitle: !el('doctitle').value.trim(), created: !cv || isNaN(new Date(cv)) };
        for (const [n, on] of Object.entries(bad)) {
          d.querySelector(`[data-err="${n}"]`).hidden = !on;
          el(n).classList.toggle('invalid', on);
        }
        const first = Object.keys(bad).find((n) => bad[n]);
        if (first) { e.preventDefault(); el(first).focus(); }
      });
      // meeting minutes: attendees, picked from earlier meetings or added one by one
      const sec = d.querySelector('.meeting-sec'), list = d.querySelector('.att-list');
      const sug = d.querySelector('.att-suggest'), copy = d.querySelector('.att-copy:not(.next-usual)'), allBtn = d.querySelector('.att-all');
      const nameIn = el('attname'), coIn = el('attco');
      const has = (a) => att.some((x) => personKey(x) === personKey(a));
      const drawAtt = () => {
        list.innerHTML = att.length
          ? att.map((a, i) => `<li data-i="${i}"><span class="att-grip" title="Drag to move" aria-hidden="true">⠿</span><b>${esc(a.name)}</b>${a.company ? `<span>${esc(a.company)}</span>` : ''}` +
            `<span class="att-move"><button type="button" data-attup="${i}" aria-label="Move ${esc(a.name)} up" ${i ? '' : 'disabled'}>▲</button><button type="button" data-attdown="${i}" aria-label="Move ${esc(a.name)} down" ${i < att.length - 1 ? '' : 'disabled'}>▼</button></span>` +
            `<button type="button" class="chip-x" data-unatt="${i}" aria-label="Remove ${esc(a.name)}">×</button></li>`).join('')
          : '<li class="att-none">No attendees yet</li>';
        const q = nameIn.value.trim().toLowerCase(), pname = proj.value.replace(/\s+/g, ' ').trim();
        const match = (a) => !q || a.name.toLowerCase().includes(q) || a.company.toLowerCase().includes(q);
        const roster = projectPeople(pname), inRoster = (a) => roster.some((r) => personKey(r) === personKey(a));
        const mine = roster.filter((a) => !has(a) && match(a));
        const others = q ? knownPeople(att).filter((a) => match(a) && !inRoster(a)).slice(0, 8) : [];
        const chip = (a, x) => `<span class="proj-chip-wrap"><button type="button" class="proj-chip" data-person="${esc(a.name)}" data-co="${esc(a.company)}">＋ ${esc(personLabel(a))}</button>` +
          (x ? `<button type="button" class="chip-x" data-unroster="${esc(a.name)}" data-co="${esc(a.company)}" aria-label="Take ${esc(a.name)} off ${esc(pname)}">×</button>` : '') + '</span>';
        sug.innerHTML = (mine.length ? `<div class="sug-label">${esc(pname)} people</div>` + mine.map((a) => chip(a, true)).join('') : '') +
          (others.length ? `<div class="sug-label">${mine.length ? 'Others' : 'People from earlier meetings'}</div>` + others.map((a) => chip(a, false)).join('') : '');
        const left = roster.filter((a) => !has(a));
        allBtn.hidden = q !== '' || left.length < 2;
        allBtn.textContent = `＋ Add everyone on ${pname} (${left.length})`;
        const last = lastMeeting(pname, id);
        copy.hidden = !last || meetingOf(last).attendees.every(has);
        if (last) copy.textContent = `＋ Same people as “${noteTitle(last)}”`;
      };
      const addAtt = (a) => {
        const p = { name: String(a.name || '').replace(/\s+/g, ' ').trim().slice(0, 80), company: String(a.company || '').replace(/\s+/g, ' ').trim().slice(0, 80) };
        if (p.name && !has(p)) att.push(p);
      };
      d.querySelector('.att-add-btn').addEventListener('click', () => {
        addAtt({ name: nameIn.value, company: coIn.value });
        nameIn.value = ''; coIn.value = '';
        drawAtt();
        nameIn.focus();
      });
      for (const i of [nameIn, coIn]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('.att-add-btn').click(); } });
      nameIn.addEventListener('input', drawAtt);
      proj.addEventListener('input', drawAtt);
      const moveAtt = (i, j) => { if (i === j || j < 0 || j >= att.length) return; const [p] = att.splice(i, 1); att.splice(j, 0, p); drawAtt(); };
      list.addEventListener('click', (e) => {
        const x = e.target.closest('[data-unatt]');
        if (x) { att.splice(+x.dataset.unatt, 1); drawAtt(); return; }
        const u = e.target.closest('[data-attup]'), w = e.target.closest('[data-attdown]');
        if (u) moveAtt(+u.dataset.attup, +u.dataset.attup - 1);
        else if (w) moveAtt(+w.dataset.attdown, +w.dataset.attdown + 1);
      });
      dragRows(list, '.att-grip', 'li[data-i]', (row, to, after) => {
        const i = +row.dataset.i, t = +to.dataset.i;
        moveAtt(i, t - (i < t ? 1 : 0) + (after ? 1 : 0));
      });
      sug.addEventListener('click', (e) => {
        const x = e.target.closest('[data-unroster]');
        if (x) { forgetProjectPerson(proj.value, { name: x.dataset.unroster, company: x.dataset.co }); drawAtt(); return; }
        const c = e.target.closest('[data-person]');
        if (!c) return;
        addAtt({ name: c.dataset.person, company: c.dataset.co });
        nameIn.value = '';
        drawAtt();
      });
      copy.addEventListener('click', () => { const last = lastMeeting(proj.value.trim(), id); if (last) meetingOf(last).attendees.forEach(addAtt); drawAtt(); });
      allBtn.addEventListener('click', () => { projectPeople(proj.value).forEach(addAtt); drawAtt(); });
      // an agenda's meeting: the one its project's last meeting set, until you pick a date
      const whenIn = el('when');
      let whenSet = !!mt.when;
      whenIn.addEventListener('input', () => { whenSet = true; });
      const suggestWhen = () => {
        if (whenSet || picked() !== 'agenda') return;
        const nx = nextMeetingOf(proj.value.replace(/\s+/g, ' ').trim(), id, tidy(el('series').value));
        whenIn.value = nx ? localInput(nx) : '';
      };
      proj.addEventListener('input', suggestWhen);
      pbox.addEventListener('click', suggestWhen);
      tbox.addEventListener('change', () => { sec.hidden = picked() !== 'meeting' && picked() !== 'agenda'; suggestWhen(); });
      // the series: its meetings are numbered, and each one starts with the open items of the one before
      const serIn = el('series'), numIn = el('number'), titleIn = el('doctitle');
      const sbox = d.querySelector('.series-chips'), hint = d.querySelector('.ser-hint');
      let numSet = !!mt.number || !isNew, autoTitle = isNew && !title ? '' : null;
      const fkey = () => { const p = rosterKey(proj.value), sr = rosterKey(serIn.value); return p || sr ? p + '|' + sr : ''; };
      // the next meeting, as often as its kind meets: offered, to tap
      const nextIn = el('next'), usual = d.querySelector('.next-usual');
      const drawUsual = () => {
        const key = fkey(), su = key && setupOf(key, ''), at = su && su.every && !nextIn.value && picked() === 'meeting' && whenIn.value && !isNaN(new Date(whenIn.value)) ? K.usualNext(new Date(whenIn.value).toISOString(), su.every) : '';
        usual.hidden = !at; usual.dataset.at = at ? localInput(at) : '';
        if (at) usual.textContent = `＋ The usual time: ${new Date(at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
      };
      usual.addEventListener('click', () => { nextIn.value = usual.dataset.at; drawUsual(); });
      for (const i of [nextIn, whenIn]) i.addEventListener('input', () => drawUsual());
      const drawSeries = () => {
        const p = rosterKey(proj.value), names = [];
        for (const n of [...all].sort((a, b) => (b.created > a.created ? 1 : -1))) {
          const sr = meetingOf(n).series;
          if (n.id !== id && isMeeting(n) && sr && rosterKey(n.project) === p && !names.some((x) => x.toLowerCase() === sr.toLowerCase())) names.push(sr);
        }
        const has = new Set(names.map(rosterKey)), q = rosterKey(serIn.value), others = [...kindNames()].filter(([k, x]) => !has.has(k) && (!q || rosterKey(x).includes(q))).map(([, x]) => x);
        const chip = (x) => `<button type="button" class="proj-chip ${rosterKey(x) === q ? 'on' : ''}" data-series="${esc(x)}">${esc(x)}</button>`;
        sbox.innerHTML = names.slice(0, 8).map(chip).join('') + (others.length && isNew ? `${names.length ? '<div class="sug-label">Your other kinds of meetings</div>' : ''}${others.slice(0, 8).map(chip).join('')}` : '');
        const key = fkey(), list = seriesMeetings(key).filter((n) => n.id !== id);
        if (!numSet) numIn.value = key ? nextNumber(key, id) : '';
        if (autoTitle !== null && titleIn.value.trim() === autoTitle && tidy(serIn.value)) {
          autoTitle = `${tidy(serIn.value)}${numIn.value ? ' #' + numIn.value : ''}`;
          titleIn.value = autoTitle;
        }
        const sd = d.querySelector('.ser-side');
        sd.hidden = !tidy(serIn.value);
        if (!sd.hidden && !sideSaid) sd.querySelector(`input[value="${setupOf(key, tidy(serIn.value)).ext ? 'ex' : 'in'}"]`).checked = true;
        const last = isNew && list.length ? list[list.length - 1] : null, cf = last ? carryFrom(last) : [], k = cf.length;
        const f = cf.filter((a) => a.from === meetingNo(last) && a.parent).length;
        const su = isNew && !last && tidy(serIn.value) ? setupOf(key, tidy(serIn.value)) : null;
        hint.hidden = !last && !(su && su.agenda.length);
        if (!hint.hidden && !last) hint.textContent = `Starts with its standard agenda: ${su.agenda.join(', ')}.`;
        drawUsual();
        if (last) hint.textContent = `Follows “${noteTitle(last)}”` + (k ? `: its ${k} open action item${k > 1 ? 's' : ''} will be carried over${f ? ` (${f} from next actions, numbered under their items)` : ''}, to review first.` : '. It has no open action items.');
      };
      d.querySelector('.ser-side').addEventListener('change', () => { sideSaid = true; });
      serIn.addEventListener('input', () => { drawSeries(); suggestWhen(); });
      numIn.addEventListener('input', () => { numSet = !!numIn.value; drawSeries(); });
      titleIn.addEventListener('input', () => { if (autoTitle !== null && titleIn.value.trim() !== autoTitle) autoTitle = null; });
      proj.addEventListener('input', drawSeries);
      pbox.addEventListener('click', drawSeries);
      sbox.addEventListener('click', (e) => { const c = e.target.closest('[data-series]'); if (!c) return; serIn.value = c.dataset.series; drawSeries(); suggestWhen(); });
      suggestWhen();
      drawSeries();
      drawAtt();
      if (focus === 'meeting' && !sec.hidden) { sec.scrollIntoView({ block: 'start' }); nameIn.focus({ preventScroll: true }); }
      else if (isNew) el('doctitle').focus();
    },
  });
  if (r.value !== 'ok') return null;
  const el = (n) => r.form.elements.namedItem(n);
  const cv = el('created').value;
  const proj = el('project').value.replace(/\s+/g, ' ').trim();
  const result = {
    title: el('doctitle').value.trim(),
    type: (r.form.querySelector('input[name="doctype"]:checked') || {}).value || type,
    project: proj ? rememberProject(proj) : '',
    created: cv === localInput(created) ? created : new Date(cv).toISOString(),   // unchanged: keep it to the second
    meeting: (() => {
      // a name written but not added yet still counts
      const nm = el('attname').value.replace(/\s+/g, ' ').trim(), co = el('attco').value.replace(/\s+/g, ' ').trim();
      if (nm && !att.some((x) => personKey(x) === personKey({ name: nm, company: co }))) att.push({ name: nm, company: co });
      const nv = el('next').value, wv = el('when').value;
      const nb = Math.floor(+el('number').value || 0);
      return {
        series: tidy(el('series').value), number: nb > 0 ? nb : 0,
        location: el('location').value.replace(/\s+/g, ' ').trim(),
        purpose: el('purpose').value.replace(/\s+/g, ' ').trim(),
        when: !wv || isNaN(new Date(wv)) ? '' : mt.when && wv === localInput(mt.when) ? mt.when : new Date(wv).toISOString(),
        next: !nv || isNaN(new Date(nv)) ? '' : mt.next && nv === localInput(mt.next) ? mt.next : new Date(nv).toISOString(),
        attendees: att,
        actions: mt.actions || [],
        dropped: mt.dropped || [],
        actionsAt: mt.actionsAt || '',
      };
    })(),
  };
  if (sideSaid && (result.type === 'meeting' || result.type === 'agenda') && result.meeting.series) saveSetup(seriesKey(result), { ext: r.form.querySelector('input[name="mside"]:checked').value === 'ex' });
  // the attendees are saved to the project, for its next meetings
  if ((result.type === 'meeting' || result.type === 'agenda') && result.project) rememberProjectPeople(result.project, result.meeting.attendees);
  return result;
}

async function editInfo(focus) {
  if (!cur || J.isOutline(cur)) return;
  if (RL.isRecord(cur)) return recordDialog(cur);
  const v = await infoForm({ title: cur.title || autoTitle(cur), type: typeOf(cur).id, project: cur.project || '', created: cur.created, updated: cur.updated,
    meeting: meetingOf(cur), id: cur.id, focus: focus === 'meeting' ? 'meeting' : '' });
  if (!v) return;
  if (v.title === (cur.title || '') && v.type === typeOf(cur).id && v.project === (cur.project || '') && v.created === cur.created &&
    JSON.stringify(v.meeting) === JSON.stringify(meetingOf(cur))) return;
  pushUndo();
  Object.assign(cur, v);
  $('#note-title').value = cur.title;
  renderInfo();
  save();
  renderList();
}

/** ＋ New: a document of a type, with its info (a title is required). Cancel: nothing is made. */
async function newDocument(type, o = {}) {
  const v = await infoForm({ type, ...o, isNew: true, title: type === 'clue' ? `Clue game, ${new Date().toLocaleDateString([], { dateStyle: 'medium' })}` : '' });
  if (!v) return;
  const key = (v.type === 'meeting' || v.type === 'agenda') && (rosterKey(v.project) || rosterKey(v.meeting.series)) ? rosterKey(v.project) + '|' + rosterKey(v.meeting.series) : '';
  const list = seriesMeetings(key), last = list[list.length - 1];
  if (key) {                 // as its kind is set up, and as the last one left it
    const ns = startWith(key, last);
    if (ns.blocks.length) v.blocks = normalize(ns.blocks);
    if (!v.meeting.attendees.length) v.meeting.attendees = ns.attendees;
    if (!v.meeting.location) v.meeting.location = ns.location;
  }
  if (last) {
    v.meeting.actions = carryFrom(last);
    if (!v.meeting.number) v.meeting.number = nextNumber(key);
  }
  await createNote(v.type, v);
  if (last && v.meeting.actions.length) toast(`${v.meeting.actions.length} open item${v.meeting.actions.length > 1 ? 's' : ''} from “${noteTitle(last)}” carried over, to review first`);
  if (v.type === 'clue') clueSetup(true);
}
$('#note-info').addEventListener('click', editInfo);
$('#note-project').addEventListener('click', () => { if (cur && cur.project) goProject(cur.project); });

// ---------- opening a note ----------

function openNote(id) {
  leaveProject();
  leaveMeetings();
  leavePages();
  leaveCompany();
  leaveBrief();
  closeBig();
  sideCommit();
  hideSide();
  if (run && run.id !== id) tidyTopic();
  if (cur && saveT) flush();
  pad.close();
  const n = all.find((x) => x.id === id);
  if (n && n.early && n !== cur) freshen(n);
  const left = cur;
  if (!n || cardJump !== n.id) drawCard(null);          // an open card closes
  cardJump = '';
  cur = n || null;
  dayView = null;
  if (cur) { dayInProject(cur); nowIn(projectOf(cur)); }
  if (left && J.isOutline(left) && left !== cur && (J.isPage(left) || left.day !== J.dayKey()) && !J.journalLines(left).length) dropEmptyDays();
  hist = { undo: [], redo: [], lastT: 0 };
  lastFocus = null;
  syncUndo();
  document.body.classList.toggle('show-note', !!cur);
  document.body.classList.toggle('no-note', !cur);
  $('#new-day').toggleAttribute('aria-current', !!cur && J.isJournal(cur) && cur.day === J.dayKey());
  closeStylePanel();
  if (run && (!cur || cur.id !== run.id)) leaveRun(false); else if (run) run.base = 0;      // (come from another device: it's drawn again)
  if (!cur) { renderList(); return; }
  cur.blocks = normalize(cur.blocks);
  followMoments();
  $('#note-title').value = cur.title || '';
  renderInfo();
  applyStyle();
  renderBlocks();
  renderList();
  $('#note-scroll').scrollTop = 0;
  // a new, empty note: ready to write in
  if (J.isOutline(cur)) {
    if (!J.journalLines(shownDay()).length && IS_DESKTOP) requestAnimationFrame(() => { if (J.isPage(cur) && !cur.title) $('.jn-title').focus(); else journalUI.focusEnd(); });
    return;
  }
  if (!cur.title && cur.blocks.length === 1 && !cur.blocks[0].text) requestAnimationFrame(() => { const ta = $('.tb-ta'); if (ta && matchMedia('(pointer: fine)').matches) ta.focus(); });
}

function route() {
  const p = /^#\/p\/(.+)$/.exec(location.hash);
  if (p) { let name = ''; try { name = decodeURIComponent(p[1]); } catch { /* not one of ours */ } return name.trim() ? openProject(name) : openNote(null); }
  if (location.hash === '#/meetings') return openMeetings();
  const pg = /^#\/pages(?:\/(map|kind\/(.+)))?$/.exec(location.hash);
  if (pg) { let kind = ''; try { kind = decodeURIComponent(pg[2] || ''); } catch { /* not one of ours */ } return openPages(pg[1] === 'map' ? 'map' : kind ? 'k:' + kind : ''); }
  const c = /^#\/c(?:\/(.+))?$/.exec(location.hash);
  if (c) { let name = ''; try { name = decodeURIComponent(c[1] || ''); } catch { /* not one of ours */ } return openCompany(name); }
  const br = /^#\/brief\/(.+)$/.exec(location.hash);
  if (br) { let key = ''; try { key = decodeURIComponent(br[1]); } catch { /* not one of ours */ } return key ? openBrief(key) : openNote(null); }
  const m = /^#\/n\/(.+)$/.exec(location.hash);
  const id = m ? decodeURIComponent(m[1]) : null;
  if (cur && id === cur.id) return;  // already open
  openNote(id);
}
let cameFrom = '';          // the page before this one ('' for the list)
addEventListener('hashchange', (e) => { cameFrom = (e.oldURL || '').split('#')[1] || ''; route(); });
const projectHash = (name) => '#/p/' + encodeURIComponent(name);
/** From a project's document to its project: where it's kept. */
function backToProject(name) {
  const from = /^\/p\/(.+)$/.exec(cameFrom);
  let was = ''; try { was = from ? decodeURIComponent(from[1]) : ''; } catch { /* not one of ours */ }
  if (was && rosterKey(was) === rosterKey(name)) history.back(); else location.replace(projectHash(name));
}
$('#back').addEventListener('click', () => {
  const its = projApart() && cur ? projectOf(cur) : '';
  if (its && !cameFrom) return backToProject(its);          // opened from the list, or just made: it isn't in the list
  if (history.length > 1 && location.hash) history.back(); else location.hash = ''; });

$('#note-title').addEventListener('input', (e) => {
  if (!cur) return;
  pushUndo(true);
  cur.title = e.target.value;
  save();
});
$('#note-title').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); const ta = $('.tb-ta'); if (ta) { ta.focus(); ta.setSelectionRange(0, 0); } }
});

// ---------- blocks ----------

const pastOpen = new Set();     // the sections whose earlier notes are dropped down (cur.id:block id)
function textBlockEl(b, i) {
  const only = cur.blocks.length === 1, meet = b.head && isMeeting(cur);
  const h = meet ? sectionHistory(cur, b) : [], down = h.length && pastOpen.has(cur.id + ':' + b.id);
  const ph = b.head ? b.hint || '' : only ? (IS_DESKTOP ? 'Type here, or drop files on the page' : PENCIL ? 'Write here with Apple Pencil, or type' : 'Type here') : '';
  return el(`<div class="blk blk-text${b.head ? ' has-head' : ''}${meet && b.closed ? ' closed' : ''}" data-id="${esc(b.id)}">
    ${b.head ? `<div class="tb-head"><button type="button" class="tb-head-btn" aria-label="Section: ${esc(b.head)}. Section options">${esc(b.head)}</button>${meet ? `<button type="button" class="tb-state" aria-pressed="${!!b.closed}" title="${b.closed ? 'Closed: left off the next meeting. Tap to reopen' : 'Open: on the next meeting too. Tap to close'}">${b.closed ? '✓ Closed' : 'Open'}</button>` : ''}${h.length ? `<button type="button" class="tb-pastbtn" aria-expanded="${!!down}">${down ? '▾' : '▸'} Earlier notes <span>(${h.length})</span></button>` : ''}</div>` : ''}
    <div class="tb">
      <textarea class="tb-ta" rows="1" autocapitalize="sentences" autocomplete="off" spellcheck="true"
        aria-label="${b.head ? esc(b.head) : 'Text'}" ${ph ? `placeholder="${esc(ph)}"` : ''}>${esc(b.text)}</textarea>
      <div class="caret" aria-hidden="true" hidden></div>
    </div>
    ${down ? `<div class="tb-past">${h.slice(0, NOTES_SHOWN).map((e) => `<div class="tp-e"><div class="tp-h"><b>#${e.no}</b>${e.date ? ' · ' + esc(fmtDue(dayOf(e.date))) : ''}${e.closed ? ' · <span class="tp-closed">Closed</span>' : ''}<button type="button" class="tp-open" data-open="${esc(e.id)}">Open #${e.no} →</button></div>${e.text ? `<div class="tp-t">${richText(e.text, e.fmt)}</div>` : ''}</div>`).join('')}<div class="tp-foot"><span>${h.length > NOTES_SHOWN ? `The last ${NOTES_SHOWN} of ${h.length} meetings` : ''}</span><button type="button" class="tp-all">☰ Every meeting on this topic →</button></div></div>` : ''}
  </div>`);
}

function inkBlockEl(b) {
  const lp = lineHeight() * (SIZES[b.size] || SIZES.m);
  return el(`<div class="blk blk-ink" data-id="${esc(b.id)}">
    <button type="button" class="ink-view" aria-label="Handwriting${PENCIL ? '. Tap to edit' : ''}" data-lp="${lp}">${inkSVG(b, lp, { rules: false })}</button>
    ${b.recognized ? `<div class="ink-text" title="Text for search">Aa ${esc(b.recognized)}</div>` : ''}
    <button type="button" class="blk-more" aria-label="Handwriting options">⋯</button>
  </div>`);
}

/** How wide a photo is on the page: the size it was given (a share of the page), or as wide as fits, at most 60% of the screen tall. */
const photoWidth = (b) => (b.pct ? b.pct + '%' : `min(100%, calc(60vh / ${(b.h && b.w) ? b.h / b.w : 0.75}))`);
const gripLabel = (b) => `Photo size: ${b.pct ? b.pct + '%' : 'auto'}. Drag to resize, or tap for sizes`;
function photoBlockEl(b, k = 0) {
  const e = el(`<figure class="blk blk-photo" data-id="${esc(b.id)}">
    <div class="ph-frame" style="width:${photoWidth(b)}">
      <button type="button" class="ph-open" aria-label="Open photo"><img alt="${esc(b.desc || 'Photo')}" style="aspect-ratio:${b.w || 4} / ${b.h || 3}"></button>
      <button type="button" class="blk-more" aria-label="Photo options">⋯</button>
      <button type="button" class="ph-grip" aria-label="${esc(gripLabel(b))}"></button>
    </div>
    <figcaption>${k ? `<b class="ph-num">Photo ${k}</b>` : ''}<button type="button" class="ph-desc ${b.desc ? '' : 'empty'}">${esc(b.desc || 'Add a description')}</button></figcaption>
  </figure>`);
  const img = e.querySelector('img');
  img.addEventListener('load', () => snapBlock(e));
  media.load(b.media).then(() => { img.src = media.url(b.media) || ''; });
  return e;
}

let blkLastId = null;
function renderBlocks() {
  // the same note again (a topic's earlier notes dropped down, closed, a section moved…): the page stays where it is
  // (while it's drawn again it's briefly shorter, and the browser would scroll it up)
  const same = cur && blkLastId === cur.id, sc = $('#note-scroll'), top = sc.scrollTop;
  blkLastId = cur ? cur.id : null;
  try { renderBlocks_(); freezePage(); } finally {
    if (same && sc.scrollTop !== top) sc.scrollTop = top;
  }
}
function renderBlocks_() {
  const box = $('#blocks');
  if (box.contains(aiWrap)) $('#note-meeting').after(aiWrap);
  const active = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('tb-ta') && document.activeElement.closest('.blk-text');
  const keep = active && { id: active.dataset.id, s: document.activeElement.selectionStart, e: document.activeElement.selectionEnd };
  // Files already on the page stay put while they're in the same order: moved, a PDF would load again.
  const old = new Map($$(':scope > .blk-file', box).map((n) => [n.dataset.id, n]));
  const wanted = cur.blocks.filter((b) => b.type === 'file' && old.has(b.id)).map((b) => b.id);
  const stay = new Set([...old.keys()].filter((id) => wanted.includes(id)).join('\n') === wanted.join('\n') ? wanted : []);
  for (const n of [...box.children]) if (!stay.has(n.dataset.id)) n.remove();
  let at = box.firstElementChild, pk = 0;
  cur.blocks.forEach((b, i) => {
    if (stay.has(b.id)) { const n = old.get(b.id); n.dataset.view = fileView(b); at = n.nextElementSibling; return; }
    box.insertBefore(b.type === 'text' ? textBlockEl(b, i) : b.type === 'ink' ? inkBlockEl(b) : b.type === 'file' ? fileBlockEl(b) : photoBlockEl(b, ++pk), at);
  });
  forgetFiles();
  markRun();
  measureLines();
  hangFiles();
  for (const b of cur.blocks) {              // what's formatted shows it; plain text stays in a plain box
    const f = b.type === 'text' ? getFmt(b) : [], ta = f.length && $(`.blk-text[data-id="${CSS.escape(b.id)}"] .tb-ta`, box);
    if (ta) R.enrich(ta, f);
  }
  for (const ta of $$('.tb-ta', box)) { setInputMode(ta); autosize(ta); }
  lineUpBlocks();
  showFiles();
  placeActions();
  if (keep) focusText(keep.id, keep.s, keep.e);
}

/**
 * Like a page in a notebook: every block is a whole number of lines tall, so the text after it
 * still sits on the page's lines. Handwriting is moved so its lines fall on the page's rules.
 */
function lineUpBlocks() {
  const box = $('#blocks'), lt = lineHeight();
  const rule = (parseFloat(box.style.getPropertyValue('--b0')) || lt * 0.7) + 4.5;
  const bx = parseFloat($('#note-pane').style.getPropertyValue('--box')) || 0, big = bx > lt + 1, edge = box.getBoundingClientRect().top + box.clientTop;
  for (const b of $$('.blk-ink, .blk-photo, .blk-file, .tb-past', box)) {
    const v = b.querySelector('.ink-view');
    if (v) {
      const lp = parseFloat(v.dataset.lp) || lt, step = big ? bx : lt, from = big ? Math.round((b.getBoundingClientRect().top - edge) / lt) * lt : 0;      // (boxes bigger than a line: down to the next one)
      v.style.marginTop = (((rule - from - 0.78 * lp) % step) + step) % step + 'px';
      const svg = bx && v.querySelector('svg'), d = bx && blockById(b.dataset.id);
      v.style.marginLeft = svg && d ? ((((svg.viewBox.baseVal.x * lp) / (d.lineHeight || 64) - 4) % bx) + bx) % bx + 'px' : '';
    }
    snapBlock(b);
  }
}
function snapBlock(node) {
  const lt = lineHeight();
  node.style.paddingBottom = '0px';
  const h = node.getBoundingClientRect().height, ink = node.classList.contains('blk-ink'), d = Math.ceil(h / lt - (ink ? 0.3 : 0.02)) * lt - h;      // (there's nothing just under a drawing's last line)
  node.style.paddingBottom = Math.max(0, d) + 'px';
  if (ink) node.style.marginBottom = d < 0 ? d + 'px' : '';
}

function focusText(id, s = 0, e = s) {
  const ta = $(`.blk-text[data-id="${CSS.escape(id)}"] .tb-ta`);
  if (!ta) return;
  ta.focus({ preventScroll: true });
  ta.setSelectionRange(s, e);
  if (kbdOn()) keepCaretInView(ta); else drawCaret(ta);
}

/** Insert blocks where the caret was (splitting its text), or at the end. Returns the inserted blocks. */
function insertBlocks(newBlocks, afterId) {
  pushUndo();
  let i, after = null;
  if (afterId) {
    i = cur.blocks.findIndex((b) => b.id === afterId) + 1;
    cur.blocks.splice(i, 0, ...newBlocks);
  } else {
    const t = lastFocus && blockById(lastFocus.id);
    if (t) {
      i = cur.blocks.indexOf(t);
      const v = t.text, s = Math.min(lastFocus.s, v.length), e = Math.min(lastFocus.e, v.length);
      const before = dropEmptyItem(v.slice(0, s).replace(/\n$/, '')), rest = v.slice(e).replace(/^\n/, '');
      const pre = before ? hangOf(before.split('\n').pop()) : '';
      for (const b of newBlocks) if (b.type === 'file' && pre) b.pre = pre;
      const fmt = getFmt(t);
      t.text = before;
      setFmt(t, cutFmt(fmt, 0, before.length));
      after = { id: uid('b'), type: 'text', text: rest };
      if (t.side) { const side = t.side; PP.setSide(t, PP.cut(side, v, 0, before.length)); PP.setSide(after, PP.cut(side, v, v.length - rest.length)); }
      setFmt(after, cutFmt(fmt, v.length - rest.length));
      cur.blocks.splice(i + 1, 0, ...newBlocks, after);
    } else {
      cur.blocks.push(...newBlocks);
    }
  }
  cur.blocks = normalize(cur.blocks);
  renderBlocks();
  save();
  // carry on writing after what was inserted
  const last = newBlocks[newBlocks.length - 1];
  const j = cur.blocks.indexOf(last);
  const next = cur.blocks[j + 1];
  if (next && next.type === 'text') lastFocus = { id: next.id, s: 0, e: 0 };
  const node = $(`.blk[data-id="${CSS.escape(last.id)}"]`);
  if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return newBlocks;
}

function removeBlock(b) {
  cur.blocks = normalize(cur.blocks.filter((x) => x !== b));
  renderBlocks();
  save();
}

/** A name for a section (a form: the keyboard comes up). */
async function askSectionName(title, value = '') {
  const r = await dialog({
    title, cls: 'info-dlg',
    body: `<input name="name" class="info-input" value="${esc(value)}" placeholder="Section name" maxlength="60" autocomplete="off" autocapitalize="words" inputmode="text" aria-label="Section name">`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'OK', value: 'ok', primary: true }],
    onOpen: (d) => {
      const i = d.querySelector('input');
      i.focus();
      i.select();
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
    },
  });
  const name = r.value === 'ok' ? r.form.elements.name.value.replace(/\s+/g, ' ').trim() : '';
  return name || null;
}
/** Add a section at `at` in the blocks (at the end, by default), ready to write in. */
function addSection(name, at = cur.blocks.length) {
  pushUndo();
  const nb = { id: uid('b'), type: 'text', text: '', head: name };
  cur.blocks.splice(at, 0, nb);
  cur.blocks = normalize(cur.blocks);
  renderBlocks();
  save();
  focusText(nb.id, 0);
  const node = $(`.blk[data-id="${CSS.escape(nb.id)}"]`);
  if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function moveSection(k, d) {
  const secs = sectionsOf(cur.blocks), a = secs[Math.min(k, k + d)], b = secs[Math.max(k, k + d)];
  if (!a || !b || a === b) return;
  pushUndo();
  const bl = cur.blocks;
  cur.blocks = normalize([...bl.slice(0, a.start), ...bl.slice(b.start, b.end), ...bl.slice(a.start, a.end), ...bl.slice(b.end)]);
  renderBlocks();
  save();
  const node = $(`.blk[data-id="${CSS.escape(secs[k].b.id)}"]`);
  if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function deleteSection(k) {
  const s = sectionsOf(cur.blocks)[k];
  if (!s) return;
  const part = cur.blocks.slice(s.start, s.end), photos = part.filter((x) => x.type === 'photo').length, files = part.filter((x) => x.type === 'file').length;
  const more = [photos && `${photos} photo${photos > 1 ? 's' : ''}`, files && `${files} file${files > 1 ? 's' : ''}`].filter(Boolean).join(' and ');
  if (part.some((x) => x.type !== 'text' || x.text.trim()) &&
    !(await confirmBox(`Delete the section “${s.b.head}”, and what’s written in it${more ? ` (and ${more})` : ''}? Undo brings it back.`))) return;
  pushUndo();
  cur.blocks = normalize([...cur.blocks.slice(0, s.start), ...cur.blocks.slice(s.end)]);
  renderBlocks();
  save();
  toast('Section deleted', 'Undo', undo);
}
/** Tap a heading: rename, add another below, move, or remove the section. */
/** A topic closed (dealt with: left off the next meeting of the series) or open again. */
function setTopicClosed(b, closed) {
  pushUndo();
  if (closed) b.closed = true; else delete b.closed;
  save();
  renderBlocks();
  toast(closed ? `“${b.head}” closed: it’s left off the next meeting` : `“${b.head}” is open again`, 'Undo', undo);
}
async function sectionMenu(b, anchor) {
  const secs = sectionsOf(cur.blocks), k = secs.findIndex((s) => s.b === b);
  if (k < 0) return;
  const v = await menu(anchor, [
    { note: b.head },
    { label: '✎ Rename…', value: 'rename' },
    { label: '＋ Add a section below…', value: 'add' },
    '-',
    { label: '↑ Move up', value: 'up', disabled: k === 0 },
    { label: '↓ Move down', value: 'down', disabled: k === secs.length - 1 },
    '-',
    ...(isMeeting(cur) && !cur.agendaOf ? [b.closed ? { label: '↺ Reopen this topic', value: 'reopen' } : { label: '✓ Close this topic (left off the next meeting)', value: 'close' }, '-'] : []),
    ...(isMeeting(cur) ? (actionsAnchor(cur) === b ? [{ label: '↥ Move the action items to the top', value: 'acts-top' }]
      : [{ label: '☑ Put the action items here', value: 'acts-here' }]) : []),
    '-',
    { label: 'Remove the heading (keep the writing)', value: 'unhead' },
    { label: '🗑 Delete the section', value: 'delete', danger: true },
  ]);
  if (v === 'rename') {
    const name = await askSectionName('Rename the section', b.head);
    if (!name || name === b.head) return;
    pushUndo();
    b.head = name;
    delete b.hint;
    renderBlocks();
    save();
  } else if (v === 'add') {
    const name = await askSectionName('Add a section');
    if (name) addSection(name, secs[k].end);
  } else if (v === 'up' || v === 'down') moveSection(k, v === 'up' ? -1 : 1);
  else if (v === 'close' || v === 'reopen') setTopicClosed(b, v === 'close');
  else if (v === 'acts-here' || v === 'acts-top') {
    pushUndo();
    cur.meeting = { ...meetingOf(cur), actionsAt: v === 'acts-top' ? 'top' : b.id };
    save();
    renderActions();
    aiWrap.scrollIntoView({ block: 'nearest' });
  } else if (v === 'unhead') {
    pushUndo();
    delete b.head;
    delete b.hint;
    cur.blocks = normalize(cur.blocks);
    renderBlocks();
    save();
  } else if (v === 'delete') deleteSection(k);
}

function moveBlock(b, d) {
  pushUndo();
  const others = cur.blocks.filter((x) => x.type !== 'text');
  const k = others.indexOf(b), target = others[k + d];
  const i = cur.blocks.indexOf(b);
  cur.blocks.splice(i, 1);
  if (target) {
    const j = cur.blocks.indexOf(target);
    cur.blocks.splice(d < 0 ? j : j + 1, 0, b);
  } else if (d < 0) cur.blocks.unshift(b);
  else cur.blocks.push(b);
  cur.blocks = normalize(cur.blocks);
  renderBlocks();
  save();
  const node = $(`.blk[data-id="${CSS.escape(b.id)}"]`);
  if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

// ---------- text blocks: ruled lines, the caret, the keyboard ----------

function lineHeight() {
  return parseFloat(getComputedStyle($('#blocks')).getPropertyValue('--lt')) || 32;
}

let mirror;
/** Where the text up to `upto` ends in the box: x, and the y of its baseline. */
function caretPos(ta, upto) {
  if (!mirror) {
    mirror = document.createElement('div');
    mirror.setAttribute('aria-hidden', 'true');
    document.body.append(mirror);
  }
  const cs = getComputedStyle(ta);
  for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing',
    'paddingLeft', 'paddingRight', 'paddingTop', 'tabSize']) mirror.style[k] = cs[k];
  Object.assign(mirror.style, {
    position: 'absolute', left: '-9999px', top: '0', visibility: 'hidden', border: '0',
    whiteSpace: 'pre-wrap', overflowWrap: 'break-word', boxSizing: 'border-box', width: ta.clientWidth + 'px',
  });
  if (ta.rich && (upto == null || ta.value.startsWith(upto))) ta.fillTo(mirror, upto == null ? ta.selectionEnd : upto.length);
  else mirror.textContent = upto ?? ta.value.slice(0, ta.selectionEnd);
  const mark = document.createElement('span');
  mark.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  mirror.append(mark);
  return { x: mark.offsetLeft, y: mark.offsetTop };
}

function measureLines() {
  const ta = $('.tb-ta');
  if (!ta) return;
  const b0 = caretPos(ta, '').y;
  $('#blocks').style.setProperty('--b0', Math.round(b0) + 'px');
}

/**
 * A text box is as tall as its text. The last one also covers all the empty paper below it,
 * so writing anywhere there with Apple Pencil (Scribble) lands in the note as text.
 */
function autosize(ta) {
  // Measuring shrinks the box for a moment; if the page is scrolled down, that would snap it back up.
  // Put the scroll back in the same moment, so nothing moves under the pen.
  const sc = $('#note-scroll'), keepTop = sc.scrollTop, was = ta.style.height;
  ta.style.height = 'auto';
  let h = ta.scrollHeight;
  const all = $$(run ? '.blk:not(.run-off) .tb-ta' : '.tb-ta', blocksEl);
  if (ta === all[all.length - 1]) {
    const sc = $('#note-scroll'), lt = lineHeight();
    const top = ta.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    const toPageEnd = Math.ceil((sc.clientHeight * 1.25 - top) / lt) * lt;    // down past the bottom of the screen
    const below = Math.ceil((sc.clientHeight * 0.6) / lt) * lt;              // and always room under the writing
    h = Math.max(h + below, toPageEnd, lt * 4);
  } else {
    const next = ta.closest('.blk') && ta.closest('.blk').nextElementSibling;
    const lt = lineHeight(), n = Math.round(h / lt);
    if (Math.abs(n * lt - h) <= 1) h = n * lt;                               // (the browser rounds it: graph paper's lines can be half a pixel more)
    if (next && next.classList.contains('has-head')) h += lt;               // a line free before the next section
  }
  ta.style.height = h + 'px';
  if (sc.scrollTop !== keepTop) sc.scrollTop = keepTop;
  placeCues(ta);
  // a drawing under it, on boxes bigger than a line
  if (was && was !== ta.style.height && cur && ['graph1', 'graph2'].includes(noteStyle(cur).paper) && $('.blk-ink', blocksEl)) requestAnimationFrame(() => { if (cur) lineUpBlocks(); });
}

// ---------- the Meeting pad: a few words in the column on the left of each line ----------

const cuesOn = () => !!cur && noteStyle(cur).paper === 'cue';
/** The boxes of the column, one beside each line of a text. They're there to write in with the Pencil, or to type in. */
function placeCues(ta) {
  const tb = ta.closest('.tb'), blk = ta.closest('.blk'), b = blk && cuesOn() && blockById(blk.dataset.id);
  let col = tb && tb.querySelector('.cues');
  if (!b || !tb) { if (col) col.remove(); const h = blk && $('.cue-in.of-head', blk); if (h) h.remove(); return; }
  if (!col) { col = el('<div class="cues"></div>'); tb.append(col); }
  let top = $('.cue-in.of-head', blk);
  if (b.head && !top) { top = el('<input class="cue-in of-head" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="next" maxlength="60">'); setInputMode(top); top.readOnly = ta.readOnly; blk.append(top); }
  if (top) { if (top !== document.activeElement) top.value = b.sideHead || ''; top.setAttribute('aria-label', `Beside the heading “${b.head}”`); }
  const lt = lineHeight(), tops = PP.lineTops(ta, lt), side = PP.sideOf(b), rows = ta.value.split('\n');
  while (col.children.length > tops.length) col.lastChild.remove();
  while (col.children.length < tops.length) { const i = el('<input class="cue-in" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="next" maxlength="60">'); setInputMode(i); i.readOnly = ta.readOnly; col.append(i); }
  [...col.children].forEach((c, i) => {
    c.style.top = tops[i] + 'px';
    c.dataset.i = i;
    const v = side[i] || '', line = (rows[i] || '').replace(/^[\s\u00a0•◦▪–-]+/, '').slice(0, 40);
    if (c.value !== v && c !== document.activeElement) c.value = v;
    c.setAttribute('aria-label', 'Beside ' + (line ? `“${line}”` : `line ${i + 1}`));
    c.title = v.length > 14 ? v : '';
  });
}
let blinkT;
function drawCaret(ta, typing) {
  const caret = ta.parentElement.querySelector('.caret');
  if (document.activeElement !== ta || ta.selectionStart !== ta.selectionEnd) { caret.hidden = true; return; }
  const fs = parseFloat(getComputedStyle(ta).fontSize);
  const p = caretPos(ta), h = Math.round(fs * 1.05);
  caret.style.height = h + 'px';
  caret.style.left = ta.offsetLeft + p.x - 1 + 'px';
  caret.style.top = ta.offsetTop + p.y - h + Math.round(fs * 0.22) + 'px';
  caret.hidden = false;
  if (typing) {
    caret.classList.add('typing');
    clearTimeout(blinkT);
    blinkT = setTimeout(() => caret.classList.remove('typing'), 600);
  }
}

/** The caret's line and a blank line under it stay in view, above the key bar and the keyboard. */
function keepCaretInView(ta) {
  requestAnimationFrame(() => {
    if (document.activeElement !== ta) return;
    // writing with the Pencil: the page stays still under the pen (just draw the caret)
    if (performance.now() - lastPenT < 2500) { drawCaret(ta, true); return; }
    const sc = $('#note-scroll'), lt = lineHeight();
    const p = caretPos(ta);
    const r = ta.getBoundingClientRect(), sr = sc.getBoundingClientRect();
    const y = r.top + p.y;                      // the caret's baseline on screen
    const bottom = Math.min(sr.bottom, $('#bottombar').getBoundingClientRect().top);
    if (y + lt * 1.5 > bottom) sc.scrollTop += y + lt * 1.5 - bottom;
    else if (y - lt * 1.5 < sr.top) sc.scrollTop -= sr.top - (y - lt * 1.5);
    drawCaret(ta, true);
  });
}

// The page only scrolls to follow the caret when you type with keys (on-screen keyboard, a keyboard,
// or the key bar). Writing with a pen (Scribble) never moves the page.
let lastKeyT = -Infinity;
document.addEventListener('keydown', () => { lastKeyT = performance.now(); }, { capture: true, passive: true });
const typingWithKeys = () => kbdOn() || performance.now() - lastKeyT < 600;

// Pencil first: on iPad the on-screen keyboard never comes up by itself, only with ⌨.
// Write into any text field with Apple Pencil (Scribble). An iPhone has no Pencil, so it keeps its keyboard.
const IS_PAD = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);      // (in a narrow window too)
const IS_PHONE = /iPhone|iPod/.test(navigator.userAgent) || (!IS_PAD && matchMedia('(max-width: 599px) and (pointer: coarse)').matches);
// a computer (Windows, a Mac, a Chromebook), touch screen or not: its keyboard is always there
const IS_DESKTOP = IS_COMPUTER;
// What each is for: a phone, typing and recording; a tablet, writing with the Pencil; a computer, typing.
const PENCIL = !IS_PHONE && !IS_DESKTOP;
document.documentElement.classList.toggle('phone', IS_PHONE);
document.documentElement.classList.toggle('no-pencil', !PENCIL);
document.documentElement.classList.toggle('desktop', IS_DESKTOP);
document.documentElement.classList.toggle('program', F.IN_PROGRAM);     // the Windows program
const kbdOn = () => !PENCIL || !!kbdPref;
const TEXT_FIELDS = '.tb-ta, #note-title, #search';
function setInputMode(ta) { ta.setAttribute('inputmode', kbdOn() ? 'text' : 'none'); }
function syncKbdKey() {
  $('#kbd-key').setAttribute('aria-pressed', String(kbdOn()));
  for (const f of $$('#note-title, #search, .cue-in, .rn-text, .ai-text, .ai-owner-in, .ai-nowner-in, .cs-input, .cs-edit')) setInputMode(f);
  if (side) { renderSide(); sideLayout(); sizeSideIn(); }
}

function setKeyboard(on) {
  kbdPref = on;
  syncKbdKey();
  const active = document.activeElement;
  for (const ta of $$('.tb-ta')) setInputMode(ta);
  // iOS reads inputmode only when a field gets the focus
  if (active && active.matches && active.matches('#note-title, #search, .cs-input, .cs-edit')) { active.blur(); active.focus({ preventScroll: true }); return; }
  let ta = active && active.classList && active.classList.contains('tb-ta') ? active : null;
  if (!ta && lastFocus) ta = $(`.blk-text[data-id="${CSS.escape(lastFocus.id)}"] .tb-ta`);
  if (!ta) ta = $$('.tb-ta').pop();
  if (!ta) return;
  const s = ta.selectionStart, e = ta.selectionEnd;
  ta.blur();
  ta.focus({ preventScroll: true });
  if (lastFocus && !active) ta.setSelectionRange(lastFocus.s, lastFocus.e); else ta.setSelectionRange(s, e);
}

const blocksEl = $('#blocks');
// ---------- handwriting goes where the cursor is ----------
// Scribble puts converted writing where it was written, adding new lines to get there. Here it goes
// where the blinking cursor is, on the same line: only Enter starts a new line. The cursor is where you
// put it (a tap, a key, typing) or where the last writing ended; writing elsewhere doesn't move it.

let caretMark = null;                              // { ta, s, e }
const markCaret = (ta) => { caretMark = { ta, s: ta.selectionStart, e: ta.selectionEnd }; };
const keysJustNow = () => performance.now() - lastKeyT < 600;

/** Text that arrived without keys (Scribble, dictation): put it at the cursor, on the same line. */
function placeAtCursor(ta, b, e) {
  if (!(e instanceof InputEvent) || keysJustNow()) return false;
  const kind = e.inputType || '';
  if (!kind.startsWith('insert') || /Paste|Drop|Replacement|Composition/.test(kind)) return false;
  const old = b.text, now = ta.value;
  if (now.length <= old.length) return false;
  let pre = 0;
  while (pre < old.length && old[pre] === now[pre]) pre++;
  let suf = 0;
  while (suf < old.length - pre && old[old.length - 1 - suf] === now[now.length - 1 - suf]) suf++;
  if (pre + suf !== old.length) return false;      // something was replaced, not just added: leave it
  const added = now.slice(pre, now.length - suf);
  if (!/[\r\n]/.test(added) && !added.trim()) return false;   // just a space (Scribble's split-a-word line): where it was drawn
  const mark = caretMark && caretMark.ta === ta && caretMark.s === caretMark.e && caretMark.s <= old.length ? caretMark.s : null;
  const at = mark ?? pre;
  let text = added.replace(/[\r\n]+/g, ' ').trim() ? added.replace(/^[\r\n]+/, '').replace(/[\r\n]+/g, ' ') : '';
  if (at === pre && text === added) { markCaret(ta); return false; }   // already at the cursor, on its line
  const before = old.slice(0, at), after = old.slice(at);
  if (text) {
    // spaced as if written straight on from the cursor
    text = text.replace(/^[  ]+/, '');
    const prev = before.slice(-1);
    if (prev && !/[\s(\[{"“‘]/.test(prev) && !/^[.,;:!?)\]}'"”’…]/.test(text)) text = ' ' + text;
  }
  if (ta.rich) {                                   // each letter keeps its formatting
    const look = ta.lastPut;
    ta.setContent(old, getFmt(b), at);
    ta.setRangeText(text, at, at, 'end', look);
  } else ta.value = before + text + after;
  const pos = at + text.length;
  ta.setSelectionRange(pos, pos);
  caretMark = { ta, s: pos, e: pos };
  return true;
}

/** The text box something on the page is in (in one with formatting, what's clicked is a piece of its text). */
const boxAt = (t) => (t && t.closest ? t.closest('.tb-ta') : null);
blocksEl.addEventListener('input', (e) => {
  const ta = e.target;
  if (!ta.classList.contains('tb-ta')) return;
  const b = blockById(ta.closest('.blk').dataset.id);
  if (!b) return;
  placeAtCursor(ta, b, e);
  if (!e.isComposing) { autoBullet(ta); L.tidyLists(ta); }
  if (b.text === ta.value && sameFmt(getFmt(b), R.fmtOf(ta))) { autosize(ta); return; }
  pushUndo(!keyStep);
  keyStep = false;
  if (b.side) PP.setSide(b, PP.follow(b.side, b.text, ta.value));
  b.text = ta.value;
  setFmt(b, R.fmtOf(ta));
  autosize(ta);
  rememberFocus(ta);
  if (keysJustNow()) markCaret(ta);
  if (typingWithKeys()) keepCaretInView(ta); else drawCaret(ta, true);
  save();
});
// the Meeting pad's column
blocksEl.addEventListener('input', (e) => {
  const c = e.target.closest('.cue-in'), b = c && blockById(c.closest('.blk').dataset.id);
  if (!b) return;
  pushUndo(true);
  if (c.classList.contains('of-head')) { if (c.value.trim()) b.sideHead = c.value.trim(); else delete b.sideHead; save(); return; }
  const side = [...PP.sideOf(b)];
  while (side.length <= +c.dataset.i) side.push('');
  side[+c.dataset.i] = c.value.trim();
  PP.setSide(b, side);
  save();
});
blocksEl.addEventListener('keydown', (e) => {
  const c = e.target.closest('.cue-in');
  if (!c) return;
  const i = +c.dataset.i || 0, ta = c.closest('.blk').querySelector('.tb-ta'), all = $$('.cue-in', blocksEl).map((x) => [x.getBoundingClientRect().top, x]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), k = all.indexOf(c);
  if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {          // on to the line beside it
    e.preventDefault(); e.stopImmediatePropagation();
    const at = ta.value.split('\n').slice(0, i + 1).join('\n').length;
    ta.focus(); ta.setSelectionRange(at, at);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const to = all[k + (e.key === 'ArrowDown' ? 1 : -1)];
    if (to) { e.preventDefault(); to.focus(); }
  }
});

const rememberFocus = (ta) => {
  const blk = ta.closest('.blk');
  if (blk) lastFocus = { id: blk.dataset.id, s: ta.selectionStart, e: ta.selectionEnd };
};
for (const t of ['click', 'keyup', 'focusin']) {
  blocksEl.addEventListener(t, (e) => {
    const ta = boxAt(e.target);
    if (!ta || R.isSwapping()) return;
    if (t === 'focusin') startBullet(ta);
    rememberFocus(ta);
    if (t === 'click' || t === 'keyup') markCaret(ta);     // you put the cursor here
    if (t === 'keyup' || kbdOn()) keepCaretInView(ta); else drawCaret(ta, true);
    document.body.classList.add('typing');
  });
}
/** A section's notes are bullets: an empty one starts with one (taken off again if nothing's written after it). */
function startBullet(ta) {
  const blk = ta.closest('.blk'), b = blk && blockById(blk.dataset.id);
  if (!b || !b.head || ta.value || ta.readOnly) return;
  ta.value = b.text = BULLET;
  ta.setSelectionRange(BULLET.length, BULLET.length);
  autosize(ta);
}
blocksEl.addEventListener('focusout', (e) => {
  if (!e.target.classList.contains('tb-ta') || R.isSwapping()) return;
  const ob = blockById(e.target.closest('.blk').dataset.id);
  if (ob && ob.head && e.target.value.trim() === BULLET.trim()) { e.target.value = ob.text = ''; autosize(e.target); save(); }
  rememberFocus(e.target);
  drawCaret(e.target);
  setTimeout(() => { if (!(document.activeElement && document.activeElement.classList.contains('tb-ta'))) document.body.classList.remove('typing'); }, 0);
});
document.addEventListener('selectionchange', () => {
  const ta = document.activeElement;
  if (ta && ta.classList && ta.classList.contains('tb-ta')) { rememberFocus(ta); drawCaret(ta, true); }
});
blocksEl.addEventListener('keydown', (e) => {
  const ta = e.target;
  if (!ta.classList.contains('tb-ta') || ta.readOnly || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  keyStep = true;
  if (e.key === 'Tab') { e.preventDefault(); e.shiftKey ? KEYS.outdent(ta) : KEYS.tab(ta); }
  else if (e.key === 'Enter' && !e.shiftKey) { if (nextItem(ta)) e.preventDefault(); }
  else if (e.key === 'Backspace') { if (L.listBackspace(ta)) e.preventDefault(); }
  keyStep = false;
});

// remember that a Pencil is used (fingers then scroll the handwriting pad), and when it last touched
let lastPenT = -Infinity;   // no Pencil yet
for (const t of ['pointerdown', 'pointermove']) {
  document.addEventListener(t, (e) => {
    if (e.pointerType !== 'pen') return;
    lastPenT = performance.now();
    if (!penSeen()) notePen();
  }, { capture: true, passive: true });
}

// ---------- scrolling the page: fingers only ----------
// The page doesn't scroll by itself (touch-action: none), so the Pencil never moves it while you write.
// One finger scrolls it here instead, with a flick that glides on.

const scroller = $('#note-scroll');
let drag = null, glide = 0;
function inScrollingFile(t) {
  for (let n = t && t.closest ? t.closest('.xl-holder, .fl-view') : null; n; n = n.parentElement && n.parentElement.closest('.xl-holder, .fl-view')) {
    if (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) return true;
  }
  return false;
}
function stopGlide() { cancelAnimationFrame(glide); glide = 0; }
scroller.addEventListener('pointerdown', (e) => {
  stopGlide();                                     // any touch, Pencil too, stops a glide
  if (e.pointerType !== 'touch') return;          // the Pencil writes, never scrolls
  if (!e.isPrimary) { drag = null; return; }       // a second finger: a tap gesture, not a scroll
  if (inScrollingFile(e.target)) { drag = null; return; }   // a file on the page that scrolls: it scrolls itself
  drag = { id: e.pointerId, y: e.clientY, top: scroller.scrollTop, moving: false, v: 0, lastY: e.clientY, lastT: e.timeStamp };
}, { passive: true });
scroller.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dy = e.clientY - drag.y;
  if (!drag.moving && Math.abs(dy) < 8) return;   // a tap, so far
  drag.moving = true;
  scroller.scrollTop = drag.top - dy;
  const dt = e.timeStamp - drag.lastT;
  if (dt > 0) drag.v = 0.8 * ((drag.lastY - e.clientY) / dt) + 0.2 * drag.v;   // px per ms, smoothed
  drag.lastY = e.clientY;
  drag.lastT = e.timeStamp;
}, { passive: true });
function endDrag(e) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  drag = null;
  if (!d.moving || e.timeStamp - d.lastT > 80) return;  // held still before lifting: no glide
  let v = Math.max(-6, Math.min(6, d.v)), t = performance.now();
  const step = (now) => {
    const dt = Math.min(32, now - t);
    t = now;
    scroller.scrollTop += v * dt;
    v *= Math.pow(0.95, dt / 16);
    if (Math.abs(v) > 0.02) glide = requestAnimationFrame(step); else glide = 0;
  };
  glide = requestAnimationFrame(step);
}
scroller.addEventListener('pointerup', endDrag, { passive: true });
scroller.addEventListener('pointercancel', endDrag, { passive: true });
// a mouse or trackpad wheel still scrolls normally
scroller.addEventListener('wheel', stopGlide, { passive: true });

// ---------- two fingers tap: undo · three fingers tap: redo ----------

const tap = { on: false };
function gestureBlocked() {
  return !cur || !!document.querySelector('.viewer, .photo-editor, .file-viewer, dialog[open], .style-panel, .menu');
}
function showGesture(text) { toast(text, null, null, 900); }
// Only fingertips that land together and lift quickly count. A pen, a palm (a large touch), or a finger
// that comes down late never does. All of this only listens (passive), so it can't delay writing.
const isPen = (t) => t.touchType === 'stylus';
const isPalm = (t) => Math.max(t.radiusX || 0, t.radiusY || 0) > 50;
document.addEventListener('touchstart', (e) => {
  const now = performance.now();
  // a new set of fingers (none were down): start over, whatever happened before
  if (!tap.on || e.touches.length === e.changedTouches.length) {
    Object.assign(tap, { on: true, t0: now, max: 0, moved: false, start: new Map(),
      skip: gestureBlocked() || !e.target.closest || !e.target.closest('#note-pane') });
  } else if (now - tap.t0 > 250) tap.skip = true;     // fingers of a tap land together
  for (const t of e.changedTouches) {
    tap.start.set(t.identifier, [t.clientX, t.clientY]);
    if (isPen(t)) { lastPenT = now; tap.skip = true; }
    if (isPalm(t)) tap.skip = true;
  }
  tap.max = Math.max(tap.max, e.touches.length);
}, { capture: true, passive: true });
document.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) if (isPen(t)) lastPenT = performance.now();
  if (!tap.on) return;
  for (const t of e.changedTouches) {
    const s = tap.start.get(t.identifier);
    if (s && Math.hypot(t.clientX - s[0], t.clientY - s[1]) > 14) tap.moved = true;  // a scroll or a pinch
  }
}, { capture: true, passive: true });
function tapEnd(e) {
  if (!tap.on) return;
  if (e.type === 'touchcancel') tap.skip = true;
  if (e.touches.length) return;
  tap.on = false;
  const quick = performance.now() - tap.t0 < 600;
  const nearPen = performance.now() - lastPenT < 1000;  // a hand resting while writing is not a tap
  if (tap.skip || tap.moved || !quick || nearPen || tap.max < 2) return;
  if (tap.max === 2) {
    if (pad.isOpen) { if (pad.undo()) showGesture('↶ Undo'); return; }
    if (hist.undo.length) { undo(); showGesture('↶ Undo'); } else showGesture('Nothing to undo');
  } else if (tap.max === 3) {
    if (pad.isOpen) { if (pad.redo()) showGesture('↷ Redo'); return; }
    if (hist.redo.length) { redo(); showGesture('↷ Redo'); } else showGesture('Nothing to redo');
  }
}
document.addEventListener('touchend', tapEnd, { capture: true, passive: true });
document.addEventListener('touchcancel', tapEnd, { capture: true, passive: true });

// ---------- keys ----------

/** Enter in a list: the next item, going on in the same style. */
function nextItem(ta) { const go = R.carryLook(ta), did = L.listEnter(ta); if (did) go(); return did; }
const KEYS = {
  bksp: (ta) => L.listBackspace(ta) || L.backspace(ta),
  tab: (ta) => { const go = R.carryLook(ta); if (!L.listShift(ta, +1)) L.tab(ta); go(); },
  outdent: (ta) => { const go = R.carryLook(ta); if (!L.listShift(ta, -1)) L.outdent(ta); go(); },
  enter: (ta) => { if (nextItem(ta)) return; const go = R.carryLook(ta); L.enter(ta); go(); },
  space: (ta) => L.space(ta),
  bullets: (ta) => L.listToggle(ta, 'bullet'),
  numbers: (ta) => L.listToggle(ta, 'number'),
  bold: (ta) => formatText(ta, 'b'),
  italic: (ta) => formatText(ta, 'i'),
  underline: (ta) => formatText(ta, 'u'),
  link: (ta) => linkKey(ta),
};

function keyTarget() {
  const a = document.activeElement;
  if (a && a.classList && a.classList.contains('tb-ta')) return a;
  // not focused: go back to where the caret was
  const ta = (lastFocus && $(`.blk-text[data-id="${CSS.escape(lastFocus.id)}"] .tb-ta`)) || $$(run ? '#blocks .blk:not(.run-off) .tb-ta' : '.tb-ta').pop();
  if (!ta) return null;
  ta.focus({ preventScroll: true });
  if (lastFocus) ta.setSelectionRange(lastFocus.s, lastFocus.e);
  return ta;
}

// ---------- formatting: Word's keys, copy and paste ----------
// Ctrl+B, I, U… in the page's text and an action item's notes (⌘ on a Mac or an iPad's keyboard). What's copied goes
// to Word and email as it looks here, and what's pasted from them keeps its formatting. Ctrl+Shift+V: only the text.

const FORMATTED = '.tb-ta, .ai-note';
const formattedAt = (t) => { const x = t && t.closest ? t.closest(FORMATTED) : null; return x && x.closest('#note-page, #ai-side') ? x : null; };
/** Do something to a box as one step to undo; `fn` gives back the box (another one, once it has formatting). */
function boxStep(ta, fn) {
  lastKeyT = performance.now();
  keyStep = true;
  let box;
  try { box = fn(ta) || ta; } finally { keyStep = false; }
  if (box.classList.contains('tb-ta')) { rememberFocus(box); markCaret(box); drawCaret(box, true); }
  syncLook();
  return box;
}
function formatText(ta, what, val) { if (!ta.readOnly) boxStep(ta, (x) => R.format(x, what, val)); }
/** Copy a formatting (Ctrl+Alt+C) to give it to other text (Ctrl+Alt+V). */
let brush = null;
function paintText(ta) {
  if (!brush || ta.readOnly) return;
  boxStep(ta, (x) => { const box = R.enrich(x), s = box.selectionStart, e = box.selectionEnd; if (s === e) box.put = JSON.stringify(brush); else if (box.restyle(s, e, (k) => ({ ...brush, a: k.a }))) box.dispatchEvent(new Event('input', { bubbles: true })); return box; });
}
/** The B, I and U keys show what the text at the cursor has. */
function syncLook() {
  const a = document.activeElement, look = a && a.rich ? a.look : {};
  for (const [k, n] of [['bold', 'b'], ['italic', 'i'], ['underline', 'u']]) $(`#keybar [data-key="${k}"]`).setAttribute('aria-pressed', String(!!look[n]));
}
for (const t of ['selectionchange', 'focusin', 'keyup']) document.addEventListener(t, syncLook);
let plainPasteT = -Infinity;
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.isComposing) return;
  const ta = formattedAt(e.target), k = e.key.toLowerCase(), alt = e.altKey, sh = e.shiftKey;
  if (k === 'v' && sh) { plainPasteT = performance.now(); return; }
  if (!ta) { if (!alt && !sh && /^[biu]$/.test(k) && e.target.closest && e.target.closest('#note-page, #ai-side') && !e.target.closest('#journal')) e.preventDefault(); return; }
  const is = (code, ch) => k === ch || e.code === code;
  const run = !alt && !sh && /^[biu]$/.test(k) ? () => formatText(ta, k)
    : !alt && sh && k === 'x' ? () => formatText(ta, 's')
    : !alt && !sh && e.code === 'Space' ? () => formatText(ta, 'clear')
    : !alt && ((!sh && k === ']') || (sh && (k === '>' || k === '.'))) ? () => formatText(ta, 'z', 1)
    : !alt && ((!sh && k === '[') || (sh && (k === '<' || k === ','))) ? () => formatText(ta, 'z', -1)
    : !alt && sh && (k === 'l' || e.code === 'Digit8') ? () => { if (!ta.readOnly) boxStep(ta, (x) => { KEYS.bullets(x); return x; }); }
    : !alt && sh && e.code === 'Digit7' ? () => { if (!ta.readOnly) boxStep(ta, (x) => { KEYS.numbers(x); return x; }); }
    : alt && !sh && is('KeyH', 'h') ? () => formatText(ta, 'h', ta.rich && ta.look.h ? null : '#ffff00')
    : alt && !sh && is('KeyC', 'c') ? () => { brush = ta.rich ? { ...ta.look, a: undefined } : {}; toast('Formatting copied: select text and press Ctrl+Alt+V', null, null, 2500); }
    : alt && !sh && is('KeyV', 'v') ? () => paintText(ta) : null;
  if (!run) return;
  e.preventDefault();
  e.stopPropagation();
  run();
}, true);
/** The font copied text goes to Word and email in: the note's, if it's one for documents; else Calibri, as they start with. */
const DOC_FONTS = { serif: 'Georgia,serif', times: "'Times New Roman',serif", baskerville: "'Baskerville Old Face',Baskerville,serif", sans: 'Arial,Helvetica,sans-serif' };
const clipFont = () => DOC_FONTS[noteStyle(cur).font] || 'Calibri,Arial,sans-serif';
for (const t of ['copy', 'cut']) {
  document.addEventListener(t, (e) => {
    const ta = cur && formattedAt(e.target);
    if (!ta || !e.clipboardData) return;
    if (ta.readOnly && ta.rich && getSelection().toString().trim().length > ta.selectionEnd - ta.selectionStart) return;   // more of the page than this box: as the browser copies it
    if (!R.copyTo(ta, e.clipboardData, clipFont())) return;
    e.preventDefault();
    if (t === 'cut' && !ta.readOnly) boxStep(ta, (x) => { x.setRangeText('', x.selectionStart, x.selectionEnd, 'end'); L.tidyLists(x); x.dispatchEvent(new Event('input', { bubbles: true })); return x; });
  });
}
document.addEventListener('paste', (e) => {
  const ta = cur && formattedAt(e.target);
  if (!ta || ta.readOnly || !e.clipboardData) return;
  const plain = performance.now() - plainPasteT < 1000;
  plainPasteT = -Infinity;
  let did = null;
  boxStep(ta, (x) => (did = R.paste(x, e.clipboardData, plain)));
  if (did) e.preventDefault();
});

let repeatT = null;
const stopRepeat = () => { clearTimeout(repeatT); repeatT = null; };
function runKey(k) {
  if (k === 'kbd') return setKeyboard(!kbdOn());
  const f = document.activeElement;
  // a field of its own (an action item, the Clue notes, the title): the key works there
  const inField = f && f.closest && (f.rich ? f.classList.contains('ai-note') : /^(TEXTAREA|INPUT)$/.test(f.tagName)) && f.type !== 'date' && f.type !== 'number' &&
    (f.closest('#note-actions, #clue-side, #ai-side, #ai-card, #run-add') || (f.id === 'note-title' && (k === 'space' || k === 'bksp')));
  if (inField && f.classList.contains('ai-note') && KEYS[k] && k !== 'kbd') {
    lastKeyT = performance.now();
    KEYS[k](f);
    return;
  }
  if (inField) {
    lastKeyT = performance.now();
    if (k === 'enter' && f.classList.contains('ai-text')) enterItem(f);
    else if (k === 'enter' && f.classList.contains('ac-new')) addedCard(f, true);
    else if (k === 'enter' && f.classList.contains('rn-text')) addFromRun();
    else if (k === 'enter' && f.classList.contains('cs-input')) addThought();
    else if (k === 'enter' && f.classList.contains('cs-edit')) saveThought(sideEditing, f.value);
    else if (k === 'space') {
      f.setRangeText(' ', f.selectionStart, f.selectionEnd, 'end');
      f.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (k === 'bksp') {
      const s = f.selectionStart, e = f.selectionEnd;
      if (s !== e) f.setRangeText('', s, e, 'end');
      else if (s > 0) f.setRangeText('', s - 1, s, 'end');
      f.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return;
  }
  const ta = keyTarget();
  if (!ta) return;
  lastKeyT = performance.now();
  if (lk && k === 'enter' && lk.list.length) return lkPick(lk.sel);
  keyStep = true;
  KEYS[k](ta);
  keyStep = false;
  markCaret(document.activeElement && document.activeElement.classList.contains('tb-ta') ? document.activeElement : ta);
}
const keybar = $('#keybar');
keybar.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-key]');
  if (!b) return;
  e.preventDefault();                  // the text box keeps the focus, and the keyboard stays as it is
  runKey(b.dataset.key);
  if (b.dataset.key === 'bksp') {      // hold ⌫ to repeat
    const rep = () => { runKey('bksp'); repeatT = setTimeout(rep, 70); };
    repeatT = setTimeout(rep, 420);
  }
});
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) keybar.addEventListener(t, stopRepeat);
keybar.addEventListener('click', (e) => {
  const b = e.target.closest('[data-key]');
  if (b && e.detail === 0) runKey(b.dataset.key);   // a hardware keyboard or VoiceOver
});
keybar.addEventListener('touchstart', (e) => { if (e.target.closest('[data-key]')) e.preventDefault(); }, { passive: false });

// ---------- handwriting ----------

$('#add-ink').addEventListener('click', async () => {
  if (!cur) return;
  const r = await pad.open(null);
  if (!r || !r.strokes.length) return;
  const b = { id: uid('b'), type: 'ink', created: now(), ...r };
  insertBlocks([b]);
});

async function editInk(b) {
  const r = await pad.open(b);
  if (!r) return;
  pushUndo();
  if (!r.strokes.length) { removeBlock(b); return; }
  Object.assign(b, r);
  renderBlocks();
  save();
}

async function convertInk(b) {
  const lp = Math.min(lineHeight() * 1.6, 56);
  const r = await dialog({
    title: 'Turn this into text',
    cls: 'dlg-wide',
    body: `<div class="convert-ink">${inkSVG(b, lp)}</div>
      <label class="lbl" for="conv-ta">${PENCIL ? 'Write it again with Apple Pencil, or type it' : 'Type what it says'}</label>
      <textarea id="conv-ta" class="ruled" rows="4" name="text" inputmode="${kbdOn() ? 'text' : 'none'}">${esc(b.recognized || '')}</textarea>`,
    buttons: [
      { label: 'Cancel', value: 'cancel' },
      { label: 'Keep handwriting, add as search text', value: 'keep' },
      { label: 'Replace with text', value: 'replace', primary: true },
    ],
    onOpen: (d) => d.querySelector('textarea').focus(),
  });
  const text = r.form.elements.text.value.trim();
  if (r.value === 'keep') {
    pushUndo();
    b.recognized = text;
    renderBlocks();
    save();
  } else if (r.value === 'replace' && text) {
    pushUndo();
    const i = cur.blocks.indexOf(b);
    cur.blocks.splice(i, 1, { id: uid('b'), type: 'text', text });
    cur.blocks = normalize(cur.blocks);
    renderBlocks();
    save();
    toast('Converted to text', 'Undo', undo);
  }
}

// ---------- photos ----------

let pickResolve = null;
const photoInput = $('#photo-input');
function pickPhotos() {
  return new Promise((res) => {
    pickResolve = res;
    photoInput.value = '';
    photoInput.click();
  });
}
photoInput.addEventListener('change', () => {
  const files = [...photoInput.files];
  if (pickResolve) pickResolve(files);
  pickResolve = null;
});
photoInput.addEventListener('cancel', () => { if (pickResolve) pickResolve([]); pickResolve = null; });

async function addPhotos(files, afterId) {
  if (!files.length) return [];
  toast(files.length > 1 ? `Adding ${files.length} photos…` : 'Adding photo…');
  const blocks = [];
  for (const f of files) {
    try {
      const rec = await photoFromFile(f);
      blocks.push({ id: uid('b'), type: 'photo', media: rec.id, name: rec.name, desc: '', taken: rec.taken, added: rec.added, w: rec.w, h: rec.h });
    } catch (e) {
      toast(`${f.name || 'A photo'}: ${e.message}`);
    }
  }
  if (!blocks.length) return [];
  $('#toast').hidden = true;
  insertBlocks(blocks, afterId);
  if (blocks.length === 1 && pref('askDesc', 'true') === 'true') await describe(blocks[0], true);
  return blocks;
}

// 📷 at the top of a day or page, on a phone or iPad: under the line being written, or on a new one
let photoLine = null;
for (const b of $$('#photo-top, #note-menu')) b.addEventListener('pointerdown', () => { photoLine = cur && J.isOutline(cur) && journalUI.editing ? journalUI.editing.id : null; });
$('#photo-top').addEventListener('click', () => { if (cur && J.isOutline(cur)) pickLinePhotos(photoLine); });
$('#add-photo').addEventListener('click', async () => {
  if (!cur) return;
  const files = await pickPhotos();
  await addPhotos(files);
});

/** The description dialog. `asking`: right after adding, with "Don't ask" offered. */
async function describe(b, asking = false) {
  const desc = await askDescription(b, asking);
  if (desc === null) return;
  pushUndo();
  b.desc = desc;
  renderBlocks();
  save();
}
/** What it says now, or null when it's left as it was. */
async function askDescription(b, asking = false) {
  await media.load(b.media);
  const r = await dialog({
    title: asking ? 'Describe this photo' : 'Description',
    body: `<div class="desc-dlg"><img src="${esc(media.thumbUrl(b.media) || '')}" alt="">
      <textarea name="desc" rows="4" placeholder="e.g. Rebar at grid B-3 before the pour" inputmode="${kbdOn() ? 'text' : 'none'}">${esc(b.desc || '')}</textarea></div>
      ${asking ? '<label class="check-row"><input type="checkbox" name="dontask"> Don\'t ask when I add photos</label>' : ''}`,
    buttons: [{ label: asking ? 'Skip' : 'Cancel', value: 'cancel' }, { label: 'Done', value: 'ok', primary: true }],
    onOpen: (d) => { const t = d.querySelector('textarea'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); },
  });
  if (asking && r.form.elements.dontask && r.form.elements.dontask.checked) {
    setPref('askDesc', 'false');
    toast('Turn it back on in ⋯ › Ask for photo descriptions');
  }
  const desc = r.value === 'ok' ? r.form.elements.desc.value.trim() : b.desc || '';
  return desc === (b.desc || '') ? null : desc;
}

async function markupPhoto(b) {
  const r = await openPhotoEditor(b);
  if (!r) return;
  pushUndo();
  b.media = r.media;
  b.w = r.w; b.h = r.h;
  if (r.orig) { b.orig = r.orig; b.marks = r.marks; } else { delete b.orig; delete b.marks; }
  renderBlocks();
  save();
}

async function deletePhoto(b) {
  if (!(await confirmBox('Delete this photo? Undo brings it back.'))) return false;
  pushUndo();
  removeBlock(b);
  toast('Photo deleted', 'Undo', undo);
  return true;
}

function viewPhoto(b) {
  const list = () => (cur ? cur.blocks.filter((x) => x.type === 'photo') : []);
  openViewer({
    list, index: list().indexOf(b),
    onDescribe: (x) => describe(x),
    onMarkup: (x) => markupPhoto(x),
    onDelete: (x) => deletePhoto(x),
    onShare: (file) => shareFile(file),
    onAdd: async (x) => { const files = await pickPhotos(); const nb = await addPhotos(files, x.id); return nb[0]; },
  });
}

// clicks on blocks
let penDown = false;
blocksEl.addEventListener('pointerdown', (e) => { penDown = e.pointerType === 'pen'; }, true);
/** On the field book's squares, beside the writing. */
function onSquares(e) {
  if ($('#note-pane').dataset.sheet !== 'field' || innerWidth < 600 || cur.agendaOf) return false;
  const r = blocksEl.getBoundingClientRect();
  return e.clientX > r.left + r.width * 0.58;
}
/** What's put in next goes after the line that's at this height. */
function besideLine(y) {
  const tas = $$('.tb-ta', blocksEl).filter((t) => t.offsetParent), ta = tas.filter((t) => t.getBoundingClientRect().top <= y).pop() || tas[0], blk = ta && ta.closest('.blk'), b = blk && blockById(blk.dataset.id);
  if (!b) { lastFocus = null; return; }
  const tops = PP.lineTops(ta, lineHeight()), at = y - ta.getBoundingClientRect().top, rows = ta.value.split('\n');
  let i = 0; while (i + 1 < tops.length && tops[i + 1] <= at) i++;
  const s = rows.slice(0, i + 1).join('\n').length;
  lastFocus = { id: b.id, s, e: s };
}
blocksEl.addEventListener('click', async (e) => {
  if (e.target.closest('#ai-wrap')) return;          // the action items, in a section: their own
  const blk = e.target.closest('.blk');
  if (!blk) {
    if (e.target === blocksEl) {
      if (penDown && onSquares(e)) { besideLine(e.clientY); $('#add-ink').click(); return; }
      const ta = $$('.tb-ta', blocksEl).pop();
      if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); keepCaretInView(ta); }
    }
    return;
  }
  const b = blockById(blk.dataset.id);
  if (!b) return;
  if (e.target.closest('.tb-state')) { if (!cur.agendaOf) setTopicClosed(b, !b.closed); return; }
  if (e.target.closest('.tb-pastbtn')) {
    const k = cur.id + ':' + b.id;
    if (pastOpen.has(k)) pastOpen.delete(k); else pastOpen.add(k);
    renderBlocks();
    return;
  }
  if (e.target.closest('.tp-all')) return topicLog(cur, topicMatch(b), b.head);
  const op = e.target.closest('.tp-open');
  if (op) { location.hash = '#/n/' + op.dataset.open; return; }
  const head = e.target.closest('.tb-head-btn');
  if (head) return sectionMenu(b, head);
  if (e.target.closest('.ink-view')) return PENCIL ? editInk(b) : undefined;
  if (e.target.closest('.ph-open')) return viewPhoto(b);
  if (e.target.closest('.ph-desc')) return describe(b);
  const grip = e.target.closest('.ph-grip');
  if (grip) { if (performance.now() - gripT > 250) pickSize(b, await menu(grip, photoSizeItems(b))); return; }
  if (b.type === 'file') {
    if (e.target.closest('.fl-toggle')) return setFileView(b, fileView(b) === 'name' ? b.open || 'm' : 'name');
    if (e.target.closest('.fl-name')) return openFile(b);
    if (e.target.closest('.fl-big')) return openBig(b);
    if (e.target.closest('.fl-path')) return revealFile(b);
    if (e.target.closest('.fl-allow')) return allowFile(b);
    if (e.target.closest('.fl-find')) return relinkFile(b);
    if (e.target.closest('.fl-shield')) { blk.classList.add('fl-on'); return; }    // a PDF: now it scrolls and zooms
  }
  const more = e.target.closest('.blk-more');
  if (!more) return;
  const others = cur.blocks.filter((x) => x.type !== 'text');
  const k = others.indexOf(b);
  const items = b.type === 'ink'
    ? [...(PENCIL ? [{ label: '✎ Edit handwriting', value: 'edit' }] : []), { label: 'Aa Convert to text…', value: 'convert' }]
    : b.type === 'file' ? await fileItems(b)
    : [{ label: '⤢ Open', value: 'open' }, { label: '✎ Description…', value: 'desc' }, { label: '✏︎ Markup', value: 'markup' }, '-', ...photoSizeItems(b)];
  items.push('-',
    { label: '↑ Move up', value: 'up', disabled: k === 0 && cur.blocks.indexOf(b) <= 1 },
    { label: '↓ Move down', value: 'down', disabled: k === others.length - 1 && cur.blocks.indexOf(b) >= cur.blocks.length - 2 },
    '-', { label: b.type === 'file' ? '🗑 Take it off the page' : '🗑 Delete', value: 'delete', danger: true });
  const v = await menu(more, items);
  pickSize(b, v);
  pickFileItem(b, v);
  if (v === 'edit') editInk(b);
  else if (v === 'convert') convertInk(b);
  else if (v === 'open') viewPhoto(b);
  else if (v === 'desc') describe(b);
  else if (v === 'markup') markupPhoto(b);
  else if (v === 'up') moveBlock(b, -1);
  else if (v === 'down') moveBlock(b, 1);
  else if (v === 'delete') {
    if (b.type === 'photo') deletePhoto(b);
    else if (b.type === 'file') { pushUndo(); removeBlock(b); toast('Taken off the page (the file itself isn’t touched)', 'Undo', undo); }
    else { pushUndo(); removeBlock(b); toast('Handwriting deleted', 'Undo', undo); }
  }
});

// ---------- files: dropped in from the computer, shown on the page, kept up to date ----------
// A file shows on the page where it was dropped: in an agenda, under its item. In Edge or Chrome it's linked:
// each time the file is saved (in Excel, Word, Bluebeam…), the page shows the new version within seconds.

const FILE_VIEWS = [['Small', 's'], ['Medium', 'm'], ['Large', 'l'], ['Folded: just its name', 'name']];
/** A file starts folded (just its name, like a drop-down): ▸ opens its preview, at the size it was last open. */
const fileView = (b) => (FILE_VIEWS.some((v) => v[1] === b.view) ? b.view : 'name');
const filePvs = new Map();      // what each file's box shows: node → { key, viewKey, free, state, busy, pending, flash }
let bigFile = null;             // the file open big: { b, el }

function fileBlockEl(b) {
  const e = el(`<div class="blk blk-file" data-id="${esc(b.id)}" data-view="${fileView(b)}" data-kind="${F.kindOf(b.name)}">
    <div class="fl-card">
      <div class="fl-bar">
        <button type="button" class="fl-toggle" aria-label="Show or hide the preview" title="Show or hide the preview"></button>
        <span class="fl-badge" aria-hidden="true">${esc(F.badge(b.name))}</span>
        <button type="button" class="fl-name" title="${F.IN_PROGRAM ? `Open in ${esc(F.appFor(b.name))}` : 'Open it big'}">${esc(b.name)}</button>
        <span class="fl-meta"></span>
        <button type="button" class="fl-big" aria-label="Open ${esc(b.name)} big" title="Open it big">⤢</button>
        <button type="button" class="blk-more" aria-label="File options">⋯</button>
      </div>
      <div class="fl-where" hidden><button type="button" class="fl-path" title="Show in its folder"></button></div>
      <div class="fl-ask" hidden></div>
      <div class="fl-view"></div>
    </div>
  </div>`);
  e.addEventListener('pointerleave', () => e.classList.remove('fl-on'));   // a PDF: the wheel scrolls the page again
  return e;
}

/** When a file was saved: just the time, if it was today. */
function fileWhen(t) {
  const d = new Date(t);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

/** Show a file in its box (on the page, or open big) as it is now. Drawn again only if it changed. */
function showFile(b, node, force = false) {
  let pv = filePvs.get(node);
  if (!pv) filePvs.set(node, (pv = { key: null, viewKey: null, free: null, state: {}, busy: Promise.resolve(), pending: false, flash: 0 }));
  if (pv.pending && !force) return pv.busy;          // still at it: the next look comes soon enough
  pv.pending = true;
  pv.busy = pv.busy.then(() => drawFile(b, node, pv, force)).catch((e) => console.warn('file', e)).finally(() => { pv.pending = false; });
  return pv.busy;
}
async function drawFile(b, node, pv, force) {
  if (!node.isConnected) return;
  const rec = await media.load(b.media), r = await F.latest(rec), big = node.classList.contains('file-viewer');
  // gone for a moment (Excel and Word write a file anew when saving it): what's shown stays, unless it's still gone in a few seconds
  if (rec && (rec.handle || rec.path) && (r.why === 'missing' || r.why === 'busy') && pv.key && !force) {
    pv.goneT ||= Date.now();
    if (Date.now() - pv.goneT < 4000) return;
  } else pv.goneT = 0;
  // the version shown: the file itself, or the copy kept of it (the same version, the same key)
  const key = r.file ? `${r.file.size}|${r.live ? r.file.lastModified : rec.modified}` : '';
  if (r.live && pv.key && key !== pv.key) pv.flash = Date.now() + 6000;          // just saved: say so for a moment
  if (r.live && (rec.modified !== r.file.lastModified || rec.size !== r.file.size || (rec.handle && !rec.blob && r.file.size <= F.CACHE_MAX))) await F.remember(rec, r.file);
  fileSays(node, rec, r, pv);
  if (!big && F.kindOf(b.name) === 'audio') putSaid(b, node);
  const viewKey = big || fileView(b) !== 'name' ? key : '-';
  pv.key = key;
  if (!force && pv.viewKey === viewKey) return;
  pv.viewKey = viewKey;
  const view = node.querySelector('.fl-view');
  if (viewKey === '-' || !r.file) {
    if (pv.free) pv.free();
    pv.free = null;
    view.replaceChildren();
  } else {
    const was = fileScroller(view), top = was.scrollTop, left = was.scrollLeft;
    const free = await F.drawPreview(view, r.file, b.name, pv.state);
    if (free.retry) pv.viewKey = null;              // it couldn't be read just now: again at the next look
    if (free.kept) return;                          // and the last version stays up meanwhile
    if (pv.free) pv.free();
    pv.free = free;
    if (!node.isConnected) { free(); return; }
    // a PDF on the page: the wheel scrolls the page until you click into it (and files dropped on it come to the page)
    if (!big && view.querySelector('iframe')) view.append(el('<button type="button" class="fl-shield" aria-label="Scroll and zoom the PDF"><span>Click to scroll and zoom</span></button>'));
    const now = fileScroller(view);                // a new version: still where you were in it
    now.scrollTop = top;
    now.scrollLeft = left;
    if (!big) for (const m of view.querySelectorAll('img, video')) m.addEventListener(m.tagName === 'IMG' ? 'load' : 'loadedmetadata', () => snapBlock(node), { once: true });
  }
  if (!big) snapBlock(node);
}

/** What scrolls in a file's box: the box, or a workbook's sheet (its tabs stay put). */
const fileScroller = (view) => view.querySelector('.xl-holder') || view;

/** The line beside a file's name, and what it needs from you: to let Notesmith open it, or to find where it went. */
function fileSays(node, rec, r, pv) {
  const meta = node.querySelector('.fl-meta'), ask = node.querySelector('.fl-ask');
  const size = r.file ? F.fmtSize(r.file.size) : '', fresh = r.live && Date.now() < pv.flash;
  let m = '', say = '', btn = '';
  const find = '<button type="button" class="fl-find">Find it…</button>';
  const where = node.querySelector('.fl-where');
  if (where) {
    const p = rec && rec.path ? rec.path : '';
    where.hidden = !p;
    const pb = where.firstElementChild;
    if (pb.textContent !== p) { pb.textContent = p; pb.title = p ? `${p}\nShow in its folder` : ''; }
  }
  if (!rec) { say = 'This file isn’t on this device.'; btn = find; }
  else if (r.why === 'program') { say = 'This file is linked in the Notesmith program on a computer: open this note there to see it.'; }
  else if (rec.path && r.why === 'missing') { say = 'Can’t find this file where it was: it was moved, renamed or deleted.'; btn = find; }
  else if (r.live) m = `${fresh ? 'Updated' : 'Live · saved'} ${fileWhen(r.file.lastModified)} · ${size}`;
  else if (r.why === 'copy') {
    m = r.file ? `${rec.linked ? 'A copy, from another computer' : 'A copy'} · ${size}` : '';
    if (!r.file) { say = rec.linked ? 'This file is linked on another computer. It was too big to come with the backup.' : 'This file is missing.'; btn = find; }
  } else if (r.why === 'ask' || r.why === 'denied') {
    m = r.file ? `The copy from ${fileWhen(rec.modified)}` : '';
    say = r.why === 'ask' ? 'To show this file as it is now, let Notesmith open it.' : 'Notesmith isn’t allowed to open this file.';
    btn = `<button type="button" class="fl-allow">${r.why === 'ask' ? 'Allow' : 'Try again'}</button>`;
  } else if (r.why === 'missing') {
    m = r.file ? `The copy from ${fileWhen(rec.modified)}` : '';
    say = 'Can’t find this file: it was moved, renamed or deleted.';
    btn = find;
  } else m = r.file ? `Can’t read it right now · the copy from ${fileWhen(rec.modified)}` : 'Can’t read it right now';
  if (meta.textContent !== m) meta.textContent = m;
  meta.classList.toggle('fl-new', fresh);
  const html = say ? `<span>${esc(say)}</span>${btn}` : '';
  if (ask.dataset.html !== html) { ask.dataset.html = html; ask.innerHTML = html; }
  ask.hidden = !say;
}

/** Show the files on the page, and the one open big, as they are now. */
function showFiles(force = false) {
  if (!cur) return;
  for (const node of $$(':scope > .blk-file', blocksEl)) { const b = blockById(node.dataset.id); if (b) showFile(b, node, force); }
  if (bigFile) showFile(bigFile.b, bigFile.el, force);
}
/** Free what was shown of files that are off the page now. */
function forgetFiles() {
  for (const [node, pv] of filePvs) if (!node.isConnected) { if (pv.free) pv.free(); filePvs.delete(node); }
}
// Has a file been saved since? A look every second and a half, and as soon as you come back to Notesmith.
setInterval(() => { if (!document.hidden && cur && (bigFile || cur.blocks.some((b) => b.type === 'file'))) showFiles(); }, 1500);
addEventListener('focus', () => showFiles());
document.addEventListener('visibilitychange', () => { if (!document.hidden) showFiles(); });

/** Add picked or dropped files to the note: where they were dropped (`t`), or at the cursor. */
async function addFiles(items, t = null) {
  if (!cur || !items || !items.length) return [];
  const n = cur, blocks = [];
  let copies = 0, folders = items.filter((x) => x.folder).length;
  for (const it of items) {
    if (it.folder) continue;
    try {
      const h = it.handle ? await it.handle : null;
      if (h && h.kind === 'directory') { folders++; continue; }
      const rec = await F.recordOf(it);
      if (!rec.handle && !rec.path) copies++;
      blocks.push({ id: uid('b'), type: 'file', media: rec.id, name: rec.name });
    } catch (e) {
      toast(`${(it.file && it.file.name) || 'A file'}: ${(e && e.message) || e}`);
    }
  }
  if (folders) toast('A folder can’t go on the page: drop the files in it instead.');
  if (!blocks.length || cur !== n) return [];
  askPersist();
  if (t && t.split) splitInsert(t.split, blocks);
  else if (t && t.index != null) insertAt(blocks, t.index);
  else insertBlocks(blocks);
  if (copies && IS_DESKTOP && !F.CAN_LINK && pref('copyTold', '') !== 'yes') {
    setPref('copyTold', 'yes');
    toast('This browser keeps a copy of each file. In Edge or Chrome, files stay linked and show each change by themselves.', null, null, 9000);
  }
  return blocks;
}
/** Put blocks at a place in the note, with a line to write on after them. */
function insertAt(newBlocks, index) {
  pushUndo();
  placeAt({ index }, newBlocks);
  afterInsert(newBlocks);
}
/** Put blocks in a text, between two of its paragraphs (`at`: where the second one starts). */
function splitInsert({ id, at }, newBlocks) {
  const tb = blockById(id);
  if (!tb || tb.type !== 'text') { insertBlocks(newBlocks); return; }
  pushUndo();
  placeAt({ split: { id, at } }, newBlocks);
  afterInsert(newBlocks);
}
// A file hangs under the line it's put after: in line with a list item's text (• Open items on the G703…),
// or a step in from a plain line. `pre` is that line's indent and marker, measured on the page in its font.
const HANG = /^([\t \u00a0]*)((?:[•–›]|\d+\.|[a-z]{1,4}\.)[ \u00a0])?/;
const isEmptyItem = (ln) => { const m = HANG.exec(ln || ''); return !!m[2] && !ln.slice(m[0].length).trim(); };
function hangOf(line) {
  if (!line || !line.trim()) return '';
  const m = HANG.exec(line);
  return m[2] ? m[0] : m[1] + L.INDENT;
}
/** What's before a place in a text, without an empty list item at its end (a file put there takes its place). */
const dropEmptyItem = (v) => { const ls = v.split('\n'); if (isEmptyItem(ls[ls.length - 1])) ls.pop(); return ls.join('\n'); };
/** Put blocks (files…) in the note, where `t` says: { split: { id, at } } in a text, or { index }. No undo, no drawing. */
function placeAt(t, newBlocks) {
  let pre = '';
  if (t.split) {
    const tb = blockById(t.split.id), v = tb.text, k = Math.max(0, Math.min(t.split.at, v.length));
    let head = dropEmptyItem(v.slice(0, k).replace(/\n$/, '')), rest = v.slice(k);
    const first = rest.split('\n')[0];
    if (isEmptyItem(first)) rest = rest.slice(first.length + 1);
    const fmt = getFmt(tb), after = { id: uid('b'), type: 'text', text: rest };
    tb.text = head;
    if (tb.side) { const side = tb.side; PP.setSide(tb, PP.cut(side, v, 0, head.length)); PP.setSide(after, PP.cut(side, v, v.length - rest.length)); }
    setFmt(tb, cutFmt(fmt, 0, head.length));
    setFmt(after, cutFmt(fmt, v.length - rest.length));
    const i = cur.blocks.indexOf(tb);
    pre = head ? hangOf(head.split('\n').pop()) : tb.head ? '' : hangBefore(i);
    cur.blocks.splice(i + 1, 0, ...newBlocks, after);
  } else {
    const i = Math.max(0, Math.min(t.index, cur.blocks.length));
    pre = hangBefore(i);
    cur.blocks.splice(i, 0, ...newBlocks, { id: uid('b'), type: 'text', text: '' });
  }
  for (const b of newBlocks) if (b.type === 'file') { if (pre) b.pre = pre; else delete b.pre; }
  cur.blocks = normalize(cur.blocks);
}
/** Files put right after another hanging file hang with it. */
function hangBefore(i) {
  for (let j = i - 1; j >= 0; j--) {
    const b = cur.blocks[j];
    if (b.type === 'file') return b.pre || '';
    if (b.type !== 'text' || b.text || b.head) return b.type === 'text' && !b.head ? hangOf(b.text.split('\n').pop()) : '';
  }
  return '';
}
/** Move a file on the page to a new place (dragged by its badge): it hangs under the line it's put after. */
function moveFile(b, t) {
  if (!t || !cur.blocks.includes(b)) return;
  pushUndo();
  const ph = { id: uid('b'), type: 'file' };
  placeAt(t, [ph]);
  b.pre = ph.pre;
  if (!ph.pre) delete b.pre;
  cur.blocks.splice(cur.blocks.indexOf(b), 1);
  cur.blocks[cur.blocks.indexOf(ph)] = b;
  cur.blocks = normalize(cur.blocks);
  renderBlocks();
  save();
}
/** How far in each file hangs: the width of its line's indent and marker, in the page's font. */
const hangW = new Map();
function hangFiles() {
  const ta = $('.tb-ta', blocksEl), font = ta ? getComputedStyle(ta).font : '';
  for (const n of $$(':scope > .blk-file', blocksEl)) {
    const b = blockById(n.dataset.id), pre = (b && b.pre) || '';
    let w = 0;
    if (pre && ta) {
      const k = font + '|' + pre;
      if (!hangW.has(k)) hangW.set(k, Math.max(0, caretPos(ta, pre).x - caretPos(ta, '').x));
      w = hangW.get(k);
    }
    n.style.marginLeft = w ? Math.round(w) + 'px' : '';
    n.classList.toggle('hang', !!w);
  }
}
function afterInsert(newBlocks) {
  renderBlocks();
  save();
  const last = newBlocks[newBlocks.length - 1], next = cur.blocks[cur.blocks.indexOf(last) + 1];
  if (next && next.type === 'text') lastFocus = { id: next.id, s: 0, e: 0 };
  const node = $(`.blk[data-id="${CSS.escape(newBlocks[0].id)}"]`);
  if (node) node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

/** The Windows program: open the file in its own program (Word, Excel, Bluebeam…), to change it and save it where it is. */
async function openFile(b) {
  const rec = await media.load(b.media);
  if (!F.IN_PROGRAM || !rec || !rec.path) return openBig(b);
  const err = await window.notesmithDesktop.open(rec.path);
  if (err === 'missing') { toast('Can’t find this file where it was: it was moved, renamed or deleted.', 'Find it…', () => relinkFile(b), 8000); return; }
  if (err) { toast(`${b.name} didn’t open: ${err}`); return; }
  if (pref('openTold', '') !== 'yes') {
    setPref('openTold', 'yes');
    toast(`Opening in ${F.appFor(b.name)}. Save it there: the page shows the new version in a moment.`, null, null, 7000);
  }
}
async function revealFile(b) {
  const rec = await media.load(b.media);
  if (F.IN_PROGRAM && rec && rec.path) window.notesmithDesktop.reveal(rec.path);
}
async function allowFile(b) {
  const rec = await media.load(b.media);
  if (!rec || !rec.handle) return;
  if (await F.askAccess(rec)) showFiles();
  else toast('Notesmith can only show the copy it kept.');
}
/** Link the box to another file (or, for a copy, put in a newer one). It stays where it is on the page. */
async function relinkFile(b) {
  const home = !cur && all.find((n) => !n.agendaOf && mediaOf(n).includes(b.media));
  if (home) { openNote(home.id); location.hash = '#/n/' + home.id; }
  const [it] = await F.pickFiles(false);
  if (!it || !cur) return;
  try {
    const rec = (await media.load(b.media)) || { id: b.media, kind: 'file' };
    await F.relink(rec, it);
    b.name = rec.name;
    for (const n of $$(`.blk-file[data-id="${CSS.escape(b.id)}"]`)) n.remove();    // drawn again from scratch
    renderBlocks();
    save();
    if (bigFile && bigFile.b === b) openBig(b);
  } catch (e) {
    toast('That file couldn’t be opened: ' + ((e && e.message) || e));
  }
}
async function saveFileCopy(b) {
  const r = await F.latest(await media.load(b.media));
  if (!r.file) { toast('There’s no copy of this file here to save.'); return; }
  await shareFile(new File([r.file], b.name, { type: r.file.type || 'application/octet-stream' }));
}
async function fileItems(b) {
  const rec = await media.load(b.media), v = fileView(b), linked = F.IN_PROGRAM && rec && rec.path;
  return [...(linked ? [{ label: `↗ Open in ${F.appFor(b.name)}`, value: 'f-app' }, { label: '📂 Show in its folder', value: 'f-reveal' },
    { label: '⧉ Copy where it is', value: 'f-copypath' }] : []),
    { label: '⤢ Open big', value: 'f-open' },
    '-', { note: 'On the page' }, ...FILE_VIEWS.map(([label, x]) => ({ label, value: 'fv:' + x, checked: v === x })),
    '-', b.pre ? { label: '⇤ Line up with the margin', value: 'f-unhang' } : { label: '⇥ Indent under the line above', value: 'f-hang' },
    { note: 'Or drag it by its badge to another line' },
    '-', rec && (rec.handle || rec.path) ? { label: '🔗 Link to a different file…', value: 'f-relink' } : { label: '⟳ Replace with a newer version…', value: 'f-relink' },
    { label: '⇪ Save a copy…', value: 'f-save' }];
}
function pickFileItem(b, v) {
  if (typeof v !== 'string') return;
  if (v.startsWith('fv:')) setFileView(b, v.slice(3));
  else if (v === 'f-open') openBig(b);
  else if (v === 'f-app') openFile(b);
  else if (v === 'f-reveal') revealFile(b);
  else if (v === 'f-copypath') media.load(b.media).then((r) => navigator.clipboard.writeText(r.path)).then(() => toast('Copied where it is'), () => toast('Could not copy'));
  else if (v === 'f-relink') relinkFile(b);
  else if (v === 'f-unhang' || v === 'f-hang') {
    const pre = v === 'f-hang' ? hangBefore(cur.blocks.indexOf(b)) || L.INDENT : '';
    pushUndo();
    if (pre) b.pre = pre; else delete b.pre;
    hangFiles();
    lineUpBlocks();
    save();
  }
  else if (v === 'f-save') saveFileCopy(b);
}
function setFileView(b, v) {
  if (fileView(b) === v) return;
  pushUndo();
  if (v === 'name') delete b.view; else b.view = b.open = v;
  renderBlocks();
  save();
}

/** A file open big, over the whole window (Esc closes it). It keeps up with the file too. */
function openBig(b) {
  closeBig();
  const v = el(`<div class="file-viewer" role="dialog" aria-label="${esc(b.name)}" data-kind="${F.kindOf(b.name)}">
    <div class="fv-top">
      <span class="fl-badge" aria-hidden="true">${esc(F.badge(b.name))}</span>
      <b class="fv-name">${esc(b.name)}</b>
      <span class="fl-meta"></span>
      <button type="button" class="fv-close" aria-label="Close">✕ Close</button>
    </div>
    <div class="fl-ask" hidden></div>
    <div class="fl-view"></div>
  </div>`);
  document.body.append(v);
  bigFile = { b, el: v };
  v.addEventListener('click', (e) => {
    if (e.target.closest('.fv-close')) closeBig();
    else if (e.target.closest('.fl-allow')) allowFile(b);
    else if (e.target.closest('.fl-find')) relinkFile(b);
  });
  v.querySelector('.fv-close').focus({ preventScroll: true });
  showFile(b, v, true);
}
function closeBig() {
  if (!bigFile) return;
  const pv = filePvs.get(bigFile.el);
  if (pv && pv.free) pv.free();
  filePvs.delete(bigFile.el);
  bigFile.el.remove();
  bigFile = null;
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && bigFile) { e.preventDefault(); closeBig(); } });

$('#add-file').addEventListener('click', async () => { if (cur) addFiles(await F.pickFiles()); });

// ---------- recording sound: it goes on the page as an audio file that plays there ----------
for (const b of $$('#add-rec, #rec-top')) b.addEventListener('click', (e) => { if (e.detail) b.blur(); if (recording()) stopRecording(); else startRec(); });          // (not left on it: Enter would start another)
async function startRec() {
  if (!cur && !curProject) { toast('Open a note, then record: the recording goes on its page'); return; }
  if (cur && cur.agendaOf) return;
  if (!canRecord()) { toast('This browser can’t record sound'); return; }
  try {
    await startRecording({ ...(cur ? { noteId: cur.id, title: noteTitle(cur) } : { noteId: FOR_PROJECT + curProject, title: curProject }), onDone: placeRecording, onChange: recButton });
    localStorage.removeItem(LIVE);
    followMoments();
  } catch (e) {
    toast(e && e.name === 'NotAllowedError' ? (F.IN_PROGRAM ? 'Notesmith can’t use the microphone: allow it in Windows Settings › Privacy › Microphone' : 'Notesmith isn’t allowed to use the microphone: allow it in Settings')
      : e && e.name === 'NotFoundError' ? 'No microphone was found' : 'The recording couldn’t start: ' + ((e && e.message) || e), null, null, 8000);
  }
}
function recButton() {
  const b = $('#add-rec'), on = recording();
  b.classList.toggle('on', on);
  b.innerHTML = on ? `■<span class="btn-text"> ${recClock()}</span>` : '🎙<span class="btn-text"> Record</span>';
  b.setAttribute('aria-label', on ? 'Stop recording' : 'Record sound');
  const t = $('#rec-top');                 // the iPad's, at the top
  t.classList.toggle('on', on);
  t.textContent = on ? '■' : '🎙';
  t.setAttribute('aria-label', on ? 'Stop recording' : 'Record sound');
}
/** The recording, on the page of the note it was made for (in the program: saved in Documents › Notesmith › Recordings, linked). */
async function placeRecording(file, noteId, { ms = 0, at = 0 } = {}) {
  let item = { file };
  if (F.IN_PROGRAM) {
    try { const p = await window.notesmithDesktop.saveRecording(file.name, await file.arrayBuffer()); if (p) item = { path: p }; }
    catch (e) { toast('The recording couldn’t be saved in Documents: it’s kept in Notesmith instead'); }
  }
  let n = all.find((x) => x.id === noteId);
  if (!n && String(noteId).startsWith(FOR_PROJECT)) n = await projectNote(noteId.slice(FOR_PROJECT.length), `Recording, ${new Date(at || Date.now()).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`);
  if (!n) { await openDay(); n = all.find((x) => J.isJournal(x) && x.day === J.dayKey()); }      // its page is gone: on today's
  if (n && (!cur || cur.id !== n.id)) { location.hash = '#/n/' + n.id; openNote(n.id); }
  if (J.isOutline(cur)) {
    const rec = await F.newRecord(item), time = new Date(at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    askPersist();
    claimMoments(rec.id, noteId);
    journalUI.addSound(rec.id, `Recording ${time}${ms ? ' · ' + clock(ms) : ''}`);
    H.typeSoon();
    toast(item.path ? 'Recording saved in Documents › Notesmith › Recordings, and here' : 'Recording saved here: tap ▶ to play it', item.path ? 'Show' : null, () => window.notesmithDesktop.reveal(item.path), 8000);
    return;
  }
  const blocks = await addFiles([item]);
  if (!blocks.length) throw new Error('it couldn’t be saved');
  blocks[0].view = 's'; if (ms) blocks[0].ms = Math.round(ms);      // open: the player shows
  claimMoments(blocks[0].media, noteId);
  renderBlocks(); save();
  H.typeSoon();
  if (blocks.length) toast(item.path ? 'Recording saved in Documents › Notesmith › Recordings, and on the page' : 'Recording saved on the page: it plays there', item.path ? 'Show' : null, () => window.notesmithDesktop.reveal(item.path), 8000);
}
// ---------- recordings: what was said in them (typed out by the Windows program), and which line was written when ----------
let moments = null;                // the open document's lines, and when they were written
const LIVE = 'recWrote';           // what was written in the recording going on: kept, as the recording is, in case it's cut short
const liveWrote = () => { try { return JSON.parse(localStorage.getItem(LIVE)) || {}; } catch { return {}; } };
function followMoments() { const w = liveWrote(); moments = cur && !cur.agendaOf ? new SD.Moments(cur, w.note === cur.id ? w.wrote : []) : null; }
/** The open document was changed: each line written while recording gets its moment, and a line changed since keeps its own. */
function keepMoments() {
  if (!moments || !cur) return;
  const live = recording() && recordingNote() === cur.id, had = Object.entries(cur.said || {}).filter(([, s]) => s.wrote);
  if (!live && !had.length && !liveWrote().wrote) return;
  if (!moments.update(cur, live ? recSeconds() : null)) return;
  const got = moments.all();
  if (got.live) try { localStorage.setItem(LIVE, JSON.stringify({ note: cur.id, wrote: got.live })); } catch { /* it's still in `moments` */ }
  for (const id of new Set([...had.map((x) => x[0]), ...Object.keys(got)])) {
    if (id === 'live' || JSON.stringify((cur.said[id] || {}).wrote) === JSON.stringify(got[id])) continue;
    const { wrote, ...rest } = cur.said[id] || {};
    cur.said = { ...cur.said, [id]: got[id] ? { ...rest, wrote: got[id] } : rest };
  }
  clearTimeout(keepMoments.t);
  keepMoments.t = setTimeout(() => SD.drawSaid(), 700);
}
/** The recording is on its page: what was written during it goes with it. */
function claimMoments(id, noteId) {
  const w = liveWrote(), wrote = (moments && moments.all().live) || (w.note === noteId ? w.wrote : null);
  localStorage.removeItem(LIVE);
  if (!cur || !wrote || !wrote.length) return;
  cur.said = { ...(cur.said || {}), [id]: { ...((cur.said || {})[id] || {}), wrote } };
  followMoments();
}
/** The words of recordings that have been gone for a while go too. */
function tidySaid() {
  const used = new Set(all.flatMap(mediaOf));
  for (const n of all) {
    if (!n.said || n === cur || Date.now() - Date.parse(n.updated || 0) < 7 * 864e5) continue;
    const gone = Object.keys(n.said).filter((id) => !used.has(id) && Object.keys(n.said[id]).length);
    if (!gone.length) continue;
    for (const id of gone) n.said[id] = {};
    noteStore.put(JSON.parse(JSON.stringify(n)));
  }
}
/** Recordings, where each is: [{ id, n, at, ours }] (`ours`: made in Notesmith, so it's typed out by itself). */
function recordings() {
  const out = [];
  for (const n of all) {
    if (n.agendaOf) continue;
    if (J.isOutline(n)) for (const it of n.items || []) for (const s of J.soundsIn(it.text)) out.push({ id: s.id, n, at: J.isJournal(n) ? n.day + 'T12' : n.updated || n.created, ours: true });
    else for (const b of n.blocks || []) if (b.type === 'file' && F.kindOf(b.name) === 'audio') out.push({ id: b.media, n, at: n.created || '', ours: !!b.ms });
  }
  return out;
}
const typeAsked = new Set(), whoAsked = new Set(), typesOn = () => pref('typeOut', '') === 'on';
/** The document that keeps what was said in a recording (a saved agenda has a copy of it: not that one, if there's another). */
function saidNote(id) {
  const has = (n) => !!(n && n.said && n.said[id] && n.said[id].words);
  return has(cur) && !cur.agendaOf ? cur : all.find((n) => !n.agendaOf && has(n)) || (has(cur) ? cur : all.find(has)) || null;
}
/** Something about what's kept of a recording, changed by you. */
function saidPut(id, change) {
  const n = saidNote(id);
  if (!n) return;
  n.said = { ...n.said, [id]: { ...n.said[id], ...change } };
  if (n === cur) save(); else { noteStore.put(JSON.parse(JSON.stringify(n))); syncSoon(); }
  SD.drawSaid(id);
}
const hearing = {
  on: typesOn, hold: () => recording(),
  next(skip) {
    const asked = (id) => typeAsked.has(id) || whoAsked.has(id), x = recordings().filter((r) => (r.ours || asked(r.id)) && !skip(r.id) && (asked(r.id) || !SD.wordsOf(SD.saidIn(all, r.id)))).sort((a, b) => asked(b.id) - asked(a.id) || (a.at < b.at ? 1 : -1))[0];
    return x && { id: x.id, blob: async () => { const rec = await media.load(x.id).catch(() => null); return rec ? (await F.latest(rec)).file || null : null; } };
  },
  words(id, lines, parts) {
    const again = typeAsked.delete(id), asked = whoAsked.delete(id), r = recordings().find((x) => x.id === id);
    if (!r) return;                                // deleted meanwhile
    const n = (asked && saidNote(id)) || r.n, was = (n.said || {})[id] || {}, keep = asked && !again && !!was.words, told = !!parts && parts.length > 0;
    if (keep && !told) return toast('The voices in it couldn’t be told apart');
    const { who, names, ...rest } = was, got = told ? SD.withVoices(parts, was, keep) : { words: lines };
    n.said = { ...(n.said || {}), [id]: { ...rest, ...got, at: now() } };
    noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
    syncSoon();
    if (asked) { const k = new Set(got.who.map((x) => x[1])).size; toast(k > 1 ? `${k} voices: tap one to say who it is` : 'Only one voice is heard in it'); }
  },
  say: (id) => SD.drawSaid(id),
};
/** Under a recording in a document: what was said (folded with it). */
function putSaid(b, node) {
  const card = $('.fl-card', node), on = fileView(b) !== 'name', box = $('.sd', card);
  if (!on) { if (box) box.remove(); } else if (!box || box.dataset.rec !== b.media) { if (box) box.remove(); card.append(SD.saidBox(b.media)); }
}
/** A recording's player, where it's shown. */
const playerOf = (id, box = null) => {
  const at = box && box.closest('.jn-sound, .fl-card, [data-sound]');
  if (at) return $('audio', at);
  if (cur && J.isOutline(cur)) return journalUI.player(id);
  const b = cur && cur.blocks.find((x) => x.media === id), e = b && $(`#blocks > .blk[data-id="${CSS.escape(b.id)}"]`);
  return e ? $('audio', e) : null;
};
const LEAD = 5;                    // what you write comes a little after what was said: it plays from a few seconds before
function hearAt(id, sec, { box = null, toggle = true, wrote = true } = {}) {
  const a = playerOf(id, box), from = Math.max(0, wrote ? sec - LEAD : sec), same = `${id}|${sec}|${wrote}`;
  if (!a || !(a.currentSrc || a.src)) return toast(SD.saidIn(all, id) && !a ? 'Open the recording to hear it (its ▸)' : 'This recording isn’t on this device yet: it comes when it has synced.');
  if (toggle && !a.paused && hearAt.at === same) { a.pause(); return; }
  hearAt.at = same;
  const go = () => { try { a.currentTime = from; } catch { /* from the start, then */ } };
  if (a.readyState >= 1) go(); else a.addEventListener('loadedmetadata', go, { once: true });
  for (const x of $$('audio')) if (x !== a && !x.paused) x.pause();
  a.play().catch(() => {});
}
/** ▶ 4:12 at the line the cursor's on, if it was written while recording: tap it to hear that moment. */
const momGo = el('<button type="button" class="ln-go mom-go" hidden></button>');
document.body.append(momGo);
function momentAt(ta) {
  momGo.hidden = true;
  if (!moments || !ta || ta.value === undefined || ta.selectionStart !== ta.selectionEnd) return;
  const blk = ta.closest('.blk-text'), ai = ta.closest('[data-ai]'), i = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
  const m = blk ? moments.at('t:' + blk.dataset.id, i) : ai && ta.matches('.ai-text') ? moments.at('a:' + ai.dataset.ai) : ai && ta.matches('.ai-note') ? moments.at('n:' + ai.dataset.ai, i) : ai && ta.matches('.ai-next') ? moments.at('x:' + ai.dataset.ai) : null;
  if (!m || !playerOf(m.rec)) return;
  const b = ta.getBoundingClientRect(), y = blk ? b.top + caretPos(ta, ta.value.slice(0, ta.selectionStart)).y - lineHeight() * 0.95 : b.top;
  momGo.textContent = `▶ ${SD.clockOf(m.sec)}`;
  momGo.m = m;
  momGo.setAttribute('aria-label', `Hear the recording when this was written, ${SD.clockOf(m.sec)}`);
  momGo.hidden = false;
  momGo.style.left = Math.min(innerWidth - momGo.offsetWidth - 8, b.right - momGo.offsetWidth) + 'px';
  momGo.style.top = Math.max(8, y) + 'px';
}
let momT = 0;                      // (the page scrolls when a keyboard comes up: it's back by its line after)
$('#note-scroll').addEventListener('scroll', () => { clearTimeout(momT); momT = setTimeout(() => { const t = formattedAt(document.activeElement); if (t) momentAt(t); }, 250); }, { passive: true });
momGo.addEventListener('pointerdown', (e) => e.preventDefault());
momGo.addEventListener('click', () => hearAt(momGo.m.rec, momGo.m.sec));

SD.wireSaid({
  said: (id) => { const n = saidNote(id); return n ? n.said[id] : SD.saidIn(all, id); },
  wrote(id) {
    const names = allProjects().filter(PR.canTag), untag = (t) => { const p = PR.lineProject(t, names); return p ? PR.untag(t, p) : t; };
    const plain = (t) => lineText(untag(t)).replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/`|<\/?u>/g, ''), got = moments && moments.all()[id];
    return (got || (SD.saidIn(all.filter((n) => n.said && n.said[id] && n.said[id].wrote), id) || {}).wrote || []).map(([s, k, t]) => [s, k, plain(t)]).filter((x) => x[2].trim());
  },
  status(id, has) {
    const e = H.engine, r = recordings().find((x) => x.id === id);
    if (!r) return null;
    if (!F.IN_PROGRAM) return has || !S.signedIn() || !r.ours ? null : { say: 'Notesmith on your laptop can type this out: the words come here by themselves.' };
    if (!e.can) return null;
    if (H.now && H.now.id === id) return { say: H.now.step === 'voices' || (whoAsked.has(id) && !typeAsked.has(id)) ? `Telling the voices apart… ${H.now.step !== 'voices' && H.now.long ? Math.min(90, Math.round((H.now.upTo / H.now.long) * 90)) : 90}%` : `Typing it out… ${H.now.long ? Math.min(99, Math.round((H.now.upTo / H.now.long) * 100)) : 0}%` };
    const asked = typeAsked.has(id) || whoAsked.has(id);
    if (has && !asked) return e.tells && e.ready && typesOn() && !(SD.saidIn(all, id) || {}).who ? { btn: [['who', '👥 Tell who said what']] } : null;
    if (e.getting) { const p = Math.floor((e.getting.done / (e.getting.total || 1)) * 100); return e.getting.step === 'unpack' ? { say: `Unpacking the speech files… ${p}%` } : { say: `${e.ready ? 'Getting what tells voices apart' : 'Getting the speech files'}… ${p}% of ${Math.round((e.getting.total || e.size) / 1e6)} MB`, btn: [['stopget', 'Stop']] }; }
    if (!e.ready || !typesOn()) return { btn: [['setup', '📝 Type out what was said']] };
    if (H.whyNot(id)) return { say: `It couldn’t be typed out: ${H.whyNot(id)}.`, btn: [['type', 'Try again']] };
    return r.ours || asked ? { say: has ? 'It’s next.' : recording() ? 'It’s typed out when this recording is over.' : 'It’s typed out next.' } : { btn: [['type', '📝 Type out what was said']] };
  },
  acts(id, box) {
    const more = ['more', '⋯', 'More'];
    if (!cur || cur.agendaOf || box.closest('#note-proj')) return [['copy', 'Copy'], more];
    if (J.isOutline(cur)) return [['todo', '＋ To-do'], ['note', '＋ Note'], more];
    return [...(isMeeting(cur) ? [['item', '＋ Action item']] : []), ['topic', '＋ Notes'], more];
  },
  act: saidAct, resized: (box) => { const n = box.closest('.blk-file'); if (n) snapBlock(n); },
  play: (id, l, box, again) => hearAt(id, l.sec, { box, toggle: again, wrote: !!l.mine }),
});
const copyText = async (t, what) => { try { await navigator.clipboard.writeText(t); toast(what); } catch { toast('It couldn’t be copied here'); } };
/** The buttons under what was said, for the line picked. */
async function saidAct(what, id, l, btn, box) {
  const n = cur;
  if (what === 'setup') return typeOutSetup();
  if (what === 'stopget') return H.stopGetting();
  if (what === 'type') { typeAsked.add(id); H.typeSoon(id); return SD.drawSaid(id); }
  if (what === 'who') return tellWho(id);
  if (what === 'name') return nameVoice(id, l, btn, box);
  if (what === 'copyall') return copyText(SD.asText(id), 'Copied, with the times');
  if (!l) return;
  if (what === 'copy') return copyText(byName(l.text, l.who), 'Copied');
  if (what === 'whose') return saidByOther(id, l, btn);
  if (what === 'more') {
    const own = !l.mine && cur && box.closest('#note-proj') === null, v = await menu(btn, [{ label: 'Copy this line', value: 'copy' }, { label: 'Copy it all', value: 'copyall' }, ...(own ? [{ label: 'Fix the words…', value: 'fix' }] : []), ...(own && l.who ? [{ label: 'Someone else said this…', value: 'whose' }] : []), ...(F.IN_PROGRAM && H.engine.ready ? ['-', { label: 'Type it out again', value: 'again' }, { label: 'Stop typing out recordings on this computer…', value: 'off' }] : [])]);
    if (v === 'fix') return fixWords(id, l);
    if (v === 'again') { setPref('typeOut', 'on'); return saidAct('type', id, l, btn, box); }
    if (v === 'off') return typeOutOff();
    return v ? saidAct(v, id, l, btn, box) : undefined;
  }
  if (what === 'todo' || what === 'note') {        // under the recording, on its day or page
    const i = n.items.findIndex((x) => J.soundsIn(x.text).some((s) => s.id === id));
    if (i < 0) return;
    let k = i + 1;
    while (k < n.items.length && n.items[k].indent > n.items[i].indent) k++;
    pushUndo();
    n.items.splice(k, 0, J.newItem(what === 'todo' ? 'TODO ' + l.text : byName(l.text, l.who), n.items[i].indent + 1));
    stayPut(box, () => renderDay());
    save();
    return toast(what === 'todo' ? 'A to-do, under the recording' : 'A note, under the recording', 'Undo', undo);
  }
  if (what === 'item') {
    pushUndo();
    const acts = noteActions(), a = { id: uid('a'), text: l.text, owner: '', created: todayISO(), due: '', status: 'open', done: false, nextAct: '', nextDue: '', nextOwner: '', files: [], note: '', seq: Math.max(0, ...acts.filter((x) => !x.carried && !x.parent).map((x) => x.seq)) + 1 };
    acts.push(a);
    save();
    stayPut(box, () => { renderActions(); renderList(); });
    return toast(`Action item ${itemNum(a, meetingNo(n))} added: say who has it, and by when`, 'Show', () => openAction(n.id, a.id), 8000);
  }
  if (what === 'topic') {
    const tops = n.blocks.filter((b) => b.type === 'text' && b.head), texts = n.blocks.filter((b) => b.type === 'text');
    const at = n.blocks.findIndex((b) => b.media === id), after = n.blocks.slice(at + 1).find((b) => b.type === 'text');
    const v = tops.length ? await menu(btn, [{ note: 'Add it to the notes under' }, ...tops.map((b) => ({ label: b.head, value: b.id }))]) : (after || texts[texts.length - 1] || {}).id, b = v && cur === n && blockById(v);
    if (!b) return;
    pushUndo();
    const end = b.text.replace(/[\s\u00a0•]+$/, '');
    if (end !== b.text) setFmt(b, cutFmt(getFmt(b), 0, end.length));
    b.text = `${end}${end ? '\n' : ''}${tops.length || /^[\u00a0 ]*•/m.test(end) ? BULLET : ''}${byName(l.text, l.who)}`;
    stayPut(box, () => renderBlocks());
    save();
    return toast(b.head ? `Added to ${b.head}` : 'Added to the notes', 'Undo', undo);
  }
}
/** What you tapped stays where it is on the screen, while something above it grows. */
function stayPut(box, fn) {
  const sc = $('#note-scroll'), y = box.getBoundingClientRect().top;
  fn();
  const b = box.isConnected ? box : null;
  if (b) sc.scrollTop += b.getBoundingClientRect().top - y;
}
/** A line that wasn't heard right: put right, and the same mistake in its other lines. */
async function fixWords(id, l) {
  const r = await dialog({ title: 'Fix the words', body: `<textarea id="fx-text" class="info-input fx-text" rows="4" aria-label="What was said">${esc(l.text)}</textarea>
      <label class="fx-all"><input type="checkbox" id="fx-all" checked> Fix the same mistake in the rest of this recording</label>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Fix', value: 'ok', primary: true }], onOpen: (d) => d.querySelector('#fx-text').focus() });
  const t = r.value === 'ok' ? r.form.querySelector('#fx-text').value.replace(/\s+/g, ' ').trim() : l.text, every = r.value === 'ok' && r.form.querySelector('#fx-all').checked;
  const n = saidNote(id);
  if (t === l.text || !n) return;
  const [was, put] = SD.changedWords(l.text, t), re = every && was.length > 2 && put ? new RegExp(`(^|[^\\p{L}\\p{N}])${was.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu') : null;
  let k = 0;
  const words = SD.wordsOf(n.said[id]).flatMap(([s, x]) => { if (s === l.sec && x === l.text) return t ? [[s, t]] : []; const y = re ? x.replace(re, (_, a) => a + put) : x; if (y !== x) k++; return [[s, y]]; });
  n.said = { ...n.said, [id]: { ...n.said[id], words } };
  if (n === cur) save(); else { noteStore.put(JSON.parse(JSON.stringify(n))); syncSoon(); }
  SD.drawSaid(id);
  toast(k ? `Fixed here and in ${k} other line${k === 1 ? '' : 's'}` : 'Fixed');
}
/** People who could be talking: who came to the meeting, then the project's, and you. → [{ name, company }] */
function couldBe(id) {
  const r = recordings().find((x) => x.id === id), n = r ? r.n : cur, it = n && J.isOutline(n) && (n.items || []).find((x) => J.soundsIn(x.text).some((s) => s.id === id));
  const project = (n && n.project) || (it && PR.lineProject(it.text, allProjects().filter(PR.canTag))) || '', me = ownerName(), out = [];
  for (const p of [...(n && isMeeting(n) ? meetingOf(n).attendees : []), ...(me ? [{ name: me, company: '' }] : []), ...(project ? projectPeople(project) : [])]) if (p.name && !out.some((x) => nameKey(x.name) === nameKey(p.name))) out.push(p);
  return out;
}
/** Another person's name, typed. → '' if not */
async function whoElse(title) {
  const r = await dialog({ title, body: '<input id="who-name" class="info-input" type="text" autocapitalize="words" autocomplete="off" placeholder="Name" aria-label="Name">',
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'OK', value: 'ok', primary: true }], onOpen: (d) => d.querySelector('#who-name').focus() });
  return r.value === 'ok' ? r.form.querySelector('#who-name').value.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
}
/** A voice was tapped: who it is, in all of this recording. */
async function nameVoice(id, v, btn, box) {
  const s = (saidNote(id) || { said: {} }).said[id], voices = SD.voicesOf(s), x = voices.find((y) => y.v === v);
  if (!x) return;
  const taken = new Set(voices.filter((y) => y.v !== v && y.name).map((y) => nameKey(y.name))), people = couldBe(id).sort((a, b) => taken.has(nameKey(a.name)) - taken.has(nameKey(b.name))).slice(0, 12);
  const at = btn.getBoundingClientRect(), pick = await menu({ getBoundingClientRect: () => ({ top: at.top, bottom: at.bottom, right: at.left + 280 }) }, [{ note: x.name ? `${x.name}, in all of this recording` : `Who’s ${x.label}?` }, { label: '▶ Hear them', value: 'hear' }, '-',
    ...people.map((p, i) => ({ label: p.name + (p.company ? ` · ${p.company}` : ''), value: 'p' + i, checked: !!x.name && nameKey(p.name) === nameKey(x.name) })), ...(people.length ? ['-'] : []),
    { label: '✎ Someone else…', value: 'else' }, ...(x.name ? [{ label: '✕ Take the name off', value: 'none' }] : [])]);
  if (!pick) return;
  if (pick === 'hear') return hearAt(id, x.best[0], { box, toggle: false, wrote: false });
  const name = pick === 'none' ? '' : pick === 'else' ? await whoElse(`Who’s ${x.label}?`) : people[+pick.slice(1)].name;
  if (!name && pick !== 'none') return;
  const names = { ...(s.names || {}) };
  if (name) names[v] = name; else delete names[v];
  saidPut(id, { names });
  if (name) toast(`${name}, in all of this recording`);
}
/** One line that was put down to the wrong person. */
async function saidByOther(id, l, btn) {
  const s = (saidNote(id) || { said: {} }).said[id], voices = SD.voicesOf(s).filter((x) => !l.who || x.label !== l.who.label), names = new Set(SD.voicesOf(s).map((x) => nameKey(x.label)));
  const people = couldBe(id).filter((p) => !names.has(nameKey(p.name))).slice(0, 10), seen = new Set();
  const pick = await menu(btn, [{ note: 'Who said this line?' }, ...voices.filter((x) => !seen.has(x.label) && seen.add(x.label)).map((x) => ({ label: x.label, value: 'v' + x.v })), ...(people.length ? ['-'] : []), ...people.map((p, i) => ({ label: p.name + (p.company ? ` · ${p.company}` : ''), value: 'p' + i })), '-', { label: '✎ Someone else…', value: 'else' }]);
  if (!pick) return;
  const name = pick[0] === 'v' ? '' : pick === 'else' ? await whoElse('Who said this line?') : people[+pick.slice(1)].name;
  if (pick[0] !== 'v' && !name) return;
  const same = name && SD.voicesOf(s).find((x) => nameKey(x.name) === nameKey(name)), v = pick[0] === 'v' ? +pick.slice(1) : same ? same.v : SD.nextVoice(s);
  saidPut(id, { who: SD.nowSaidBy(s, l.sec, v), ...(name && !same ? { names: { ...(s.names || {}), [v]: name } } : {}) });
}
/** A recording that was typed out before voices could be told apart (or without their files): who said what in it. */
async function tellWho(id) {
  if (!H.engine.voices) {
    const r = await dialog({ title: 'Tell who said what?', body: `<p>Notesmith tells the voices in a recording apart, here on this computer: the sound isn’t sent anywhere. You name each voice once, and the whole recording shows who was talking.</p>
        <p>It needs one more download, ${Math.round(H.engine.size / 1e6)} MB. After that, new recordings have it by themselves.</p><p class="dlg-hint">It can mix people up when they talk over each other.</p>`,
      buttons: [{ label: 'Not now', value: 'cancel' }, { label: 'Download', value: 'ok', primary: true }] });
    if (r.value !== 'ok') return;
    whoAsked.add(id);
    const why = await H.getFiles();
    if (why) { whoAsked.delete(id); SD.drawSaid(id); if (why !== 'stopped') toast(`It couldn’t be downloaded: ${why}.`, 'Try again', () => tellWho(id), 15000); }
    return;
  }
  whoAsked.add(id);
  H.typeSoon(id);
  SD.drawSaid(id);
}
/** Asked once on each computer: then recordings are typed out by themselves. */
async function typeOutSetup() {
  const mb = Math.round(H.engine.size / 1e6), r = H.engine.ready ? { value: 'ok' } : await dialog({ title: 'Type out recordings on this computer?',
    body: `<p>Notesmith types out what’s said in your recordings, ${H.engine.tells ? 'and tells the voices apart, ' : ''}here on this computer: the sound isn’t sent anywhere. It does the ones from your phone and tablet too, as they arrive, and the words show under each recording on every device.</p>
      <p>It needs one download, ${mb} MB, and about 700 MB of disk space.</p><p class="dlg-hint">It can get names and trade terms wrong: check it before it goes in the minutes.</p>`,
    buttons: [{ label: 'Not now', value: 'cancel' }, { label: 'Download', value: 'ok', primary: true }] });
  if (r.value !== 'ok') return;
  setPref('typeOut', 'on');
  const why = await H.getFiles();
  if (why) { if (why !== 'stopped') toast(`${H.engine.ready ? 'What tells voices apart' : 'The speech files'} couldn’t be downloaded: ${why}.`, 'Try again', typeOutSetup, 15000); } else toast('Ready: recordings are typed out here from now on');
}
async function typeOutOff() {
  if (!(await confirmBox('Stop typing out recordings on this computer, and delete the speech files (about 700 MB)? The words that are typed out stay.', 'Stop'))) return;
  setPref('typeOut', '');
  await H.dropFiles();
  toast('Recordings aren’t typed out on this computer any more');
}

addEventListener('beforeunload', (e) => { if (recording() && !F.IN_PROGRAM) { e.preventDefault(); e.returnValue = ''; } });
/** A recording cut short last time (the app closed, the iPad slept): offered to keep. */
function offerLeftover() {
  leftover().then((l) => {
    if (!l) return;
    const m = Math.round(l.ms / 60000);
    toast(`A recording was cut short${m ? ` (${m} min)` : ''}: keep what was recorded?`, 'Keep it', async () => { try { await placeRecording(l.file, l.noteId, l); dropLeftover(); } catch (e) { toast('The recording couldn’t be saved: ' + ((e && e.message) || e) + '. It’s still kept.', null, null, 9000); } }, 20000);
  });
}

// a file on the page, dragged by its badge (mouse, finger or Pencil) to another line: it hangs under that line
let fileDrag = null;
blocksEl.addEventListener('pointerdown', (e) => {
  const h = e.target.closest('.blk-file .fl-badge');
  if (!h || !cur || e.button > 0) return;
  const node = h.closest('.blk-file'), b = blockById(node.dataset.id);
  if (!b) return;
  e.preventDefault();
  e.stopPropagation();                                 // a move, not a scroll
  fileDrag = { b, node, y: e.clientY, pid: e.pointerId, on: false, t: null };
  try { h.setPointerCapture(e.pointerId); } catch { /* fine */ }
});
blocksEl.addEventListener('pointermove', (e) => {
  const d = fileDrag;
  if (!d || e.pointerId !== d.pid) return;
  if (!d.on) { if (Math.abs(e.clientY - d.y) < 6) return; d.on = true; d.node.classList.add('fl-moving'); }
  e.preventDefault();
  d.node.style.pointerEvents = 'none';               // what's under the pointer, not the file itself
  const t = dropTarget(e);
  d.node.style.pointerEvents = '';
  // on itself (or right around it): it stays
  const i = cur.blocks.indexOf(d.b), nb = cur.blocks[i + 1], pb = cur.blocks[i - 1];
  const still = !t || (t.index != null && (t.index === i || t.index === i + 1)) ||
    (t.split && ((nb && t.split.id === nb.id && t.split.at === 0) || (pb && t.split.id === pb.id && t.split.at >= pb.text.length && (d.b.pre || '') === hangOf(t.under || ''))));
  d.t = still ? null : t;
  showDrop(d.t);
  const sc = $('#note-scroll'), r = sc.getBoundingClientRect();
  if (e.clientY < r.top + 40) sc.scrollTop -= 14; else if (e.clientY > r.bottom - 40) sc.scrollTop += 14;
});
const endFileDrag = (e) => {
  const d = fileDrag;
  if (!d || e.pointerId !== d.pid) return;
  fileDrag = null;
  d.node.classList.remove('fl-moving');
  showDrop(null);
  if (d.on && d.t && e.type === 'pointerup') moveFile(d.b, d.t);
};
blocksEl.addEventListener('pointerup', endFileDrag);
blocksEl.addEventListener('pointercancel', endFileDrag);

// ---------- dropping files on the page ----------
// Drag files from the computer onto the page: a line shows where they'll go (between paragraphs, or
// before or after a photo or file), and which section or agenda item they'll be in.

const dropLine = el('<div class="drop-line" hidden><span></span></div>'), dropSec = el('<div class="drop-sec" hidden></div>');
$('#note-page').append(dropSec, dropLine);
let dropAt = null, dropStops = new Map(), dropT = 0, dragDepth = 0, innerDrag = false;
const draggingFiles = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
// a drag that starts on the page (a picture, say: the browser offers it as a file) is never a file dropped in
document.addEventListener('dragstart', () => { innerDrag = true; }, true);
document.addEventListener('dragend', () => { innerDrag = false; }, true);
const dropOK = (e) => !!cur && !!e.target && !!e.target.closest && !!e.target.closest('#note-pane') && !gestureBlocked();

/** Where in a text files can go: before its first line, between its paragraphs, after its last line (y from its top). */
function textStops(ta) {
  const c = dropStops.get(ta);
  if (c && c.v === ta.value) return c.stops;
  const v = ta.value, lt = lineHeight(), base = caretPos(ta, '').y, stops = [{ at: 0, y: v ? 0 : lt }];   // empty: it keeps its line
  for (let i = v.indexOf('\n'); i >= 0; i = v.indexOf('\n', i + 1)) stops.push({ at: i + 1, y: caretPos(ta, v.slice(0, i)).y - base + lt });
  if (v && !v.endsWith('\n')) stops.push({ at: v.length, y: caretPos(ta, v).y - base + lt });
  dropStops.set(ta, { v, stops });
  return stops;
}
function dropTarget(e) {
  const nodes = $$(':scope > .blk', blocksEl);
  if (!nodes.length) return null;
  const y = e.clientY, hit = document.elementFromPoint(e.clientX, y);
  let node = hit && hit.closest ? hit.closest('#blocks > .blk') : null;
  if (!node) node = nodes.filter((n) => n.getBoundingClientRect().top <= y).pop() || nodes[0];
  const b = blockById(node.dataset.id);
  if (!b) return null;
  const i = cur.blocks.indexOf(b), sec = sectionsOf(cur.blocks).find((s) => i >= s.start && i < s.end) || null;
  if (b.type === 'text') {
    const ta = node.querySelector('.tb-ta'), top = ta.getBoundingClientRect().top;
    let best = null;
    for (const s of textStops(ta)) if (!best || Math.abs(top + s.y - y) < Math.abs(top + best.y - y)) best = s;
    const above = dropEmptyItem(b.text.slice(0, best.at).replace(/\n$/, '')).split('\n').pop();
    return { split: { id: b.id, at: best.at }, y: top + best.y, sec, under: hangOf(above) ? above : '' };
  }
  const r = node.getBoundingClientRect(), before = y < r.top + r.height / 2;
  return { index: before ? i : i + 1, y: before ? r.top : r.bottom, sec };
}
function showDrop(t) {
  dropAt = t;
  if (!t) { dropLine.hidden = true; dropSec.hidden = true; return; }
  const pr = $('#note-page').getBoundingClientRect();
  dropLine.style.top = Math.round(t.y - pr.top) + 'px';
  const under = t.under ? t.under.replace(HANG, '').trim() : '';
  dropLine.firstElementChild.textContent = under ? `Under “${under.length > 48 ? under.slice(0, 46) + '…' : under}”` : t.sec ? `Add to “${t.sec.b.head}”` : 'Add here';
  dropLine.hidden = false;
  const nodeOf = (k) => cur.blocks[k] && $(`#blocks > .blk[data-id="${CSS.escape(cur.blocks[k].id)}"]`);
  const a = t.sec && nodeOf(t.sec.start), z = t.sec && nodeOf(t.sec.end - 1);
  dropSec.hidden = !(a && z);
  if (a && z) {
    const top = a.getBoundingClientRect().top - pr.top;
    dropSec.style.top = Math.round(top) + 'px';
    dropSec.style.height = Math.round(z.getBoundingClientRect().bottom - pr.top - top) + 'px';
  }
}
function endDrop() {
  clearTimeout(dropT);
  dragDepth = 0;
  showDrop(null);
  dropStops = new Map();
  document.body.classList.remove('dragging-files');
  lightUp(null);
  for (const x of $$('.ai-notes.drop-here, .ac-card.drop-here')) x.classList.remove('drop-here');
}
document.addEventListener('dragenter', (e) => {
  if (!draggingFiles(e) || innerDrag) return;
  dragDepth++;
  document.body.classList.add('dragging-files');
  for (const n of $$('.blk-file.fl-on')) n.classList.remove('fl-on');    // a PDF's cover comes back: drops land on the page
});
document.addEventListener('dragover', (e) => {
  if (noFile(e) && mailPlace(e)) { e.preventDefault(); return; }
  if (!draggingFiles(e)) return;
  e.preventDefault();                  // a file dropped anywhere in Notesmith must never open in its place
  const onItem = !innerDrag && cur && !cur.agendaOf && e.target.closest && e.target.closest('.ai-row .ai-notes, .ac-card');
  for (const x of $$('.ai-notes.drop-here, .ac-card.drop-here')) if (x !== onItem) x.classList.remove('drop-here');
  if (onItem) {
    onItem.classList.add('drop-here');
    e.dataTransfer.dropEffect = 'copy';
    showDrop(null);
    clearTimeout(dropT);
    dropT = setTimeout(endDrop, 1500);
    return;
  }
  const ok = !innerDrag && dropOK(e), mp = innerDrag ? null : mailPlace(e);
  lightUp(mp && mp.on);
  e.dataTransfer.dropEffect = ok || mp ? 'copy' : 'none';
  showDrop(ok && !J.isOutline(cur) ? dropTarget(e) : null);
  clearTimeout(dropT);
  dropT = setTimeout(endDrop, 1500);   // in case the window never hears it was dragged away
});
// dragged away, out of the window (or Esc): every element entered has been left
document.addEventListener('dragleave', (e) => {
  if (!draggingFiles(e) || innerDrag) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) endDrop();
});
document.addEventListener('drop', (e) => {
  if (noFile(e) && mailPlace(e)) { e.preventDefault(); toast('This Outlook didn’t hand over the email. Drag it to your desktop first, then from there to the project.', null, null, 9000); return; }
  if (!draggingFiles(e)) return;
  e.preventDefault();
  const onItem = !innerDrag && cur && !cur.agendaOf && e.target.closest && e.target.closest('.ai-row .ai-notes, .ac-card');
  if (onItem) {                        // on an action item's notes: attached to it
    endDrop();
    attachToAction(actionOf(onItem), F.droppedItems(e.dataTransfer));
    return;
  }
  const t = dropAt, ok = dropOK(e), mp = innerDrag ? null : mailPlace(e), came = mp ? F.droppedItems(e.dataTransfer) : [], mails = came.filter((x) => ML.isMail(x.file));
  endDrop();
  if (innerDrag) return;               // a picture on the page, dragged: it stays where it was
  if (mails.length) { takeMails(mails.map((x) => x.file), mp.name); if (mails.length < came.length) toast('Only the emails were added: drop other files on a note or meeting'); return; }
  if (mp && !mp.also) { toast('Emails can be dropped here. Drop other files on a note or meeting: they’re kept on its page'); return; }
  if (ok && J.isOutline(cur)) {        // a page or a day: links to the files (in the program), not copies
    const files = [...e.dataTransfer.files], pics = files.filter((f) => /^image\//.test(f.type) || /\.hei[cf]$/i.test(f.name));
    if (pics.length && pics.length === files.length) addLinePhotos(pics, journalUI.lineAt(e.clientX, e.clientY));
    else if (F.IN_PROGRAM) dropLinks(e); else toast('Photos can be dropped here. Other files: in the Notesmith program on your computer, where they’re linked, and open from the page');
    return;
  }
  if (!ok && F.droppedItems(e.dataTransfer).some((x) => ML.isMail(x.file))) { toast('Drop the email on a project’s name in the list, or on its page'); return; }
  if (!ok) { toast(cur ? 'Drop files on the page' : 'Open a note, then drop files on its page'); return; }
  addFiles(F.droppedItems(e.dataTransfer), t);     // read now: what was dropped is only there during the event
});

// ---------- emails (js/mail.js): dropped on a project, each becomes a note there ----------

const mailDay = (iso) => fmtCreated(iso), mailFrom = (n) => (n.mail && n.mail.from ? tidy(n.mail.from.name || n.mail.from.email) : '');
const PICTURE = /\.(jpe?g|png|gif|webp|bmp|heic|heif|tiff?)$/i, LOGO = 150000;          // (px: a picture in an email's words that's smaller is a signature's logo)
/** What came with an email, one by one: an email inside it is its words, and its own files. */
function* mailFiles(m) {
  for (const f of m.files) {
    if (!f.mail) { yield f; continue; }
    yield { name: `${ML.bareSubject(f.mail.subject) || f.name || 'Email'}.txt`, type: 'text/plain', data: new TextEncoder().encode(ML.mailAsText(f.mail)) };
    for (const x of mailFiles(f.mail)) if (!x.inline) yield x;
  }
}
/** An email's note: who sent it, to whom and when over its words; its files and pictures; then the messages it answers. Returns the files left out. */
async function mailNote(m, project, whole) {
  const n = newNote('email'), blocks = [], left = [], say = (text, head = '') => { const { text: t, links } = ML.withLinks(text), b = { id: uid('b'), type: 'text', text: t, ...(head ? { head } : {}) }; if (links.length) setFmt(b, links.map(([s, e, u]) => [s, e, { a: u }])); blocks.push(b); };
  delete n.folder;
  n.title = ML.bareSubject(m.subject) || (tidy(m.from.name) ? `Email from ${tidy(m.from.name)}` : 'Email');
  n.project = project ? rememberProject(project) : '';
  n.mail = ML.keptOf(m);
  if (m.sent) n.created = m.sent;
  say(m.text);
  const keep = async (f) => { const r = await F.recordOf({ file: new File([f.data], f.name, { type: f.type || '', lastModified: Date.parse(m.sent) || Date.now() }) }, ['Emails', n.project]); blocks.push({ id: uid('b'), type: 'file', media: r.id, name: r.name }); };
  for (const f of mailFiles(m)) {
    if (!f.data.length) continue;
    if (ML.unsafe(f.name)) { left.push(f.name); continue; }
    if (/^image\/(?!svg|vnd)/.test(f.type) || PICTURE.test(f.name)) {
      try {
        const r = await photoFromFile(new File([f.data], f.name, { type: f.type || '', lastModified: Date.parse(m.sent) || Date.now() }));
        if (f.inline && r.w * r.h < LOGO) await media.delete(r.id); else blocks.push({ id: uid('b'), type: 'photo', media: r.id, name: r.name, desc: '', taken: r.taken, added: r.added, w: r.w, h: r.h });
        continue;
      } catch { if (f.inline) continue; }
    }
    await keep(f);
  }
  if (!m.text && !m.before && whole) await keep({ name: whole.name, type: whole.type, data: new Uint8Array(await whole.arrayBuffer()) });          // (nothing to read in it: the email itself)
  if (m.before) say(m.before, 'Earlier in this thread');
  n.blocks = normalize(blocks);
  return { n, left };
}
/** Emails dropped on a project, or picked: a note for each. One that's there already isn't added again. */
async function takeMails(files, project = '', open = false) {
  const made = [], had = [], left = [], wrong = [];
  toast(files.length > 1 ? `Reading ${files.length} emails…` : 'Reading the email…');
  for (const f of files) {
    try {
      const m = await ML.readMail(f), twin = all.find((n) => n.mail && rosterKey(n.project) === rosterKey(project) && (m.id ? n.mail.id === m.id : n.mail.sent === m.sent && n.mail.subject === m.subject && !!m.sent));
      if (twin) { had.push(twin); continue; }
      const r = await mailNote(m, project, f);
      all.unshift(r.n); made.push(r.n); left.push(...r.left);
      putNote(r.n);
    } catch (e) { wrong.push(`${f.name}: ${(e && e.message) || e}`); }
  }
  if (made.length) askPersist();
  drawProject(); drawPages();
  const n = made[0] || had[0], where = project ? `in ${project}` : 'in your notes', go = () => { location.hash = '#/n/' + n.id; }, out = left.length ? ` Left out, as Outlook does: ${clip(left.join(', '), 60)}.` : '';
  if (!n) return void toast(`That couldn’t be read. ${clip(wrong[0] || '', 120)}`, null, null, 9000);
  if (open && made.length === 1) { go(); if (out) toast(out.trim(), null, null, 9000); else $('#toast').hidden = true; return; }
  const many = made.length > 1 ? `${made.length} emails are ${where}` : made.length ? `“${clip(noteTitle(n), 48)}” is ${where}` : files.length > 1 ? `Those emails are ${where} already` : `That email is ${where} already`;
  toast(many + (made.length && had.length ? `. ${had.length === 1 ? 'One was' : `${had.length} were`} there already` : '') + (wrong.length ? `. ${wrong.length} couldn’t be read` : '') + (out && '.' + out), made.length > 1 ? null : 'Open', go, 9000);
}
/** From a file: one saved from Outlook or Mail (.msg, .eml). */
async function pickMails(project) {
  const files = [];
  for (const it of await F.pickFiles()) { try { files.push(await F.asFile(it)); } catch (e) { toast((e && e.message) || 'That file can’t be read'); } }
  const mails = files.filter(ML.isMail);
  if (mails.length) takeMails(mails, project, true); else if (files.length) toast('Pick an email saved as a file: its name ends in .msg or .eml');
}
/** Where an email dropped here goes: { name (the project), on (what lights up) }. A project in the list, a project's page, a day, a page. */
function mailPlace(e) {
  const t = e.target && e.target.closest ? e.target : null, row = t && t.closest('[data-open-project]');
  if (row) return { name: row.dataset.openProject, on: row };
  if (!t || !t.closest('#note-pane')) return null;
  if (curProject) return { name: curProject, on: projBox };
  if (cur && J.isOutline(cur)) return { name: J.isJournal(cur) ? dayProject() : projectOf(cur), on: null, also: true };          // (other files go on its lines)
  return !cur && (atPages || atMeetings) ? { name: focusProject(), on: null } : null;
}
const lightUp = (el) => { for (const x of $$('.mail-here')) if (x !== el) x.classList.remove('mail-here'); if (el) el.classList.add('mail-here'); };
// an Outlook that only hands over its own list, not the email
const noFile = (e) => !!e.dataTransfer && !draggingFiles(e) && [...(e.dataTransfer.types || [])].some((t) => /maillist|mailrow|outlook|x-moz-message/i.test(t));

// ---------- installing on a computer (Edge, Chrome) ----------

let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
addEventListener('appinstalled', () => { installPrompt = null; });
async function installApp() {
  const p = installPrompt;
  if (!p) return;
  installPrompt = null;
  p.prompt();
  const r = await p.userChoice.catch(() => null);
  if (r && r.outcome === 'accepted') toast('Installed: Notesmith opens in its own window, like any app on the computer');
}

/**
 * The next meeting of a series (Procore's "create follow-up meeting"): an agenda numbered one on from the last meeting,
 * for the date that meeting set, with its people, place, purpose and agenda items, and its open action items to review first.
 */
/** What the meeting after `last` is called. */
function nextTitle(last, no) {
  const s = meetingOf(last).series;
  return s ? `${s} #${no}` : /#\s*\d+/.test(last.title || '') ? last.title.replace(/#\s*\d+/, '#' + no) : `${noteTitle(last)} #${no}`;
}
async function nextInSeries(src) {
  if (!src || !isMeeting(src)) return;
  await flush();
  let key = seriesKey(src);
  if (!key) {                                   // no project or series yet: name the series first
    const r = await dialog({ title: 'Start a series', body: `<label class="lbl" for="ns-name">Series name</label>
      <input id="ns-name" name="sname" class="info-input" placeholder="e.g. OAC Meeting" autocomplete="off" value="${esc((src.title || '').replace(/\s*#\s*\d+\s*$/, ''))}">`,
      buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Next meeting', value: 'ok', primary: true }],
      onOpen: (d) => d.querySelector('input').select() });
    const nm = r.value === 'ok' ? tidy(r.form.elements.namedItem('sname').value) : '';
    if (!nm) return;
    src.meeting = { ...meetingOf(src), series: nm };
    await flush(src);
    key = seriesKey(src);
  }
  const early = seriesMeetings(key).find((x) => x.early && x !== src);
  if (early) {                                  // started already, by a line sent to it
    freshen(early); openNote(early.id); location.hash = '#/n/' + early.id;
    return toast(`The agenda for #${meetingNo(early)} was started already, with what you sent to it`);
  }
  const { n, no, carried, closed } = buildNext(key);
  all.unshift(n);
  openNote(n.id);
  location.hash = '#/n/' + n.id;
  await flush(n);
  toast(`Agenda for #${no}${carried ? `: ${carried} open item${carried > 1 ? 's' : ''} carried over, to review first` : ''}${closed ? ` · ${closed} closed topic${closed > 1 ? 's' : ''} left off` : ''}`, 'Details', () => editInfo('meeting'), 7000);
}
/** The next meeting of a series, as an agenda (not kept yet): { n, no, carried (how many open items), closed (topics left off) }. */
function buildNext(key) {
  const list = seriesMeetings(key), last = list[list.length - 1], lm = meetingOf(last), no = nextNumber(key);
  const n = newNote('agenda'), ns = startWith(key, last);
  if (ns.blocks.length) n.blocks = normalize(ns.blocks);
  n.title = nextTitle(last, no);
  n.project = last.project || '';
  if (last.folder) n.folder = last.folder; else delete n.folder;
  const carried = carryFrom(last), lastAt = actionsAnchor(last);
  const at = lastAt && lm.actionsAt === lastAt.id ? n.blocks.find((b) => b.head === lastAt.head) : null;
  n.meeting = { ...emptyMeeting(), ...(at ? { actionsAt: at.id } : lm.actionsAt === 'top' ? { actionsAt: 'top' } : {}), series: lm.series, number: no, location: ns.location, purpose: lm.purpose,
    when: lm.next && Date.parse(lm.next) > Date.now() - 864e5 ? lm.next : usualNext(key, list),
    attendees: ns.attendees, actions: carried };
  return { n, no, carried: carried.length, closed: ns.closed };
}
/** An agenda that was started by a line sent to it (early) keeps up with the last minutes, until it's written on itself. */
function freshen(x) {
  const list = seriesMeetings(seriesKey(x)), last = list[list.indexOf(x) - 1];
  if (!last) return false;
  const m = meetingOf(x), lm = meetingOf(last), when = lm.next && Date.parse(lm.next) > Date.now() - 864e5 ? lm.next : m.when;
  const meeting = { ...m, when, actions: [...carryFrom(last).filter((a) => !m.dropped.includes(a.id)), ...m.actions.filter((a) => !a.carried)] };
  const next = meetingOf({ ...x, meeting });
  if (JSON.stringify(next) === JSON.stringify(m)) return false;
  x.meeting = next;
  putNote(x);
  return true;
}
/** One that isn't open was changed: kept, listed and synced. */
function putNote(n) { n.updated = now(); noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message)); renderList(); syncSoon(); }

// ---------- every meeting on one page ----------
// 👥 Meetings (#/meetings): each series of each project, with its next meeting, whether its last minutes went out, and
// what's open. A kind of meeting is internal or external, and has a short name (meetKinds: series key → { ext, code }).
// Minutes are marked as sent on the document itself: sent, the day.

const meetsBox = $('#note-meets');
let atMeetings = false, meetsHTML = '', meetsTop = 0, meetsOld = false;
const isMinutes = (n) => !!n && typeOf(n).id === 'meeting';
/** The day minutes were sent ('' if they weren't). */
const sentOn = (n) => (isMinutes(n) && isISODay(n.sent) ? n.sent : '');
function markSent(n, on) {
  n = all.find((x) => x.id === n.id);      // (as it is now: another device may have changed it, or deleted it)
  if (!n) return;
  if (on) n.sent = todayISO(); else delete n.sent;
  n.updated = now();
  if (n === cur) save(); else noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
  renderList();
  toast(on ? 'Marked as sent' : 'Marked as not sent', 'Undo', () => markSent(n, !on));
}
/** What a series is called: its name, or its last meeting's title without the number and the day. */
function seriesName(list) {
  const last = list[list.length - 1], t = noteTitle(last);
  return meetingOf(last).series || t.replace(/[\s,–—-]*\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\s*$/, '').replace(/\s*#\s*\d+.*$/, '').trim() || t;
}
/** A series' name as it's kept ('' when it has none): the kind of meeting it is, the same on every project. */
const kindIn = (key) => (key.includes('|') ? key.slice(key.indexOf('|') + 1) : '');
/**
 * How a series is set up: { ext, said (internal or external was said, not guessed), code, agenda, num, every, mins, where, who, also }.
 * What's the kind's own is kept under '|name', for every project; the rest under the series.
 */
function setupOf(key, name, map = readMap('meetKinds')) {
  const s = kindIn(key), own = map[key] || {}, from = [own, ...(s ? [map['|' + s] || {}, ...Object.entries(map).filter(([k]) => k.endsWith('|' + s)).map(([, v]) => v)] : [])];
  const get = (k, is) => (from.find((x) => x && is(x[k])) || {})[k], e = K.cleanSetup(own), ext = get('ext', (v) => typeof v === 'boolean');
  return { ext: ext ?? MT.looksExternal(name), said: typeof ext === 'boolean', code: tidy(get('code', tidy)).slice(0, 5).toUpperCase() || MT.shortName(name), agenda: get('agenda', (v) => Array.isArray(v) && v.length) || [], num: !!get('num', (v) => v === true),
    every: e.every || '', mins: e.mins || 60, where: e.where || '', who: e.who || null, also: e.also || '' };
}
/** Keep what was set: for the kind (every project's: one said for a single project gives way), and for this series. */
function saveSetup(key, o) {
  const map = readMap('meetKinds'), s = kindIn(key), home = s ? '|' + s : key, pick = (l) => Object.fromEntries(l.filter((k) => k in o).map((k) => [k, o[k]])), kind = pick(K.OF_KIND);
  if (s) for (const k of Object.keys(map)) if (k !== home && k.endsWith('|' + s)) { map[k] = { ...map[k] }; for (const f of Object.keys(kind)) delete map[k][f]; }
  map[home] = { ...map[home], ...kind };
  map[key] = { ...map[key], ...pick(K.OF_SERIES) };
  for (const k of new Set([home, key])) { const name = map[k].name; map[k] = { ...K.cleanSetup(map[k]), ...(name ? { name } : {}) }; }
  for (const k of Object.keys(map)) if (!Object.keys(map[k]).length) delete map[k];
  setPref('meetKinds', JSON.stringify(map));
  syncSoon();
  drawMeetings(); drawProject();
}
/** “OAC ” before its item numbers, for a kind that has them that way (OAC 15.01). */
let numWas = '', numMap = {};
function numTag(n) {
  const key = seriesKey(n);
  if (!key) return '';
  const raw = localStorage.getItem('meetKinds') || '';
  if (raw !== numWas) { numWas = raw; numMap = readMap('meetKinds'); }
  if (!Object.values(numMap).some((x) => x && x.num)) return '';
  const su = setupOf(key, meetingOf(n).series || noteTitle(n), numMap);
  return su.num ? su.code + ' ' : '';
}
const sideChips = (ext) => `<div class="type-chips">${[['in', '🔒 Internal: your team', !ext], ['ex', 'External: others come too', ext]].map(([v, l, on]) => `<label class="type-chip"><input type="radio" name="mside" value="${v}" ${on ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
/** When a series usually meets next (its setup says how often): after the last one held, an ISO time, or ''. Not once it has stopped for two months. */
function usualNext(key, list, su = setupOf(key, '')) {
  const held = su.every && [...list].reverse().find((n) => meetingOf(n).when && Date.parse(meetingOf(n).when) <= Date.now());
  return held && Date.now() - Date.parse(meetingOf(held).when) < 60 * 864e5 ? K.usualNext(meetingOf(held).when, su.every) : '';
}
/** What the next meeting of a series (or its first) starts with, by its setup and the last one: { blocks, closed, attendees, location }. */
function startWith(key, last) {
  const list = seriesMeetings(key), su = setupOf(key, last ? seriesName(list) : ''), ns = last ? nextSections(last) : { blocks: [], closed: 0 }, lm = last ? meetingOf(last) : emptyMeeting();
  let blocks = ns.blocks;
  if (su.agenda.length) {      // a standard topic that was closed when it was last gone over stays off
    const topics = list.length ? seriesTopics(list) : [], off = (h) => topics.some((t) => t.match.heads.has(headKey(h)) && t.entries.length && t.entries[t.entries.length - 1].closed);
    blocks = K.withStandard(blocks.map((b) => b.head), su.agenda, (a, b) => headKey(a) === headKey(b), off).map(([h, i]) => (i >= 0 ? ns.blocks[i] : sectionBlocks([[h]])[0]));
  }
  const people = projectPeople(last ? last.project : key.split('|')[0]);
  return { blocks, closed: ns.closed, location: su.where || lm.location, attendees: (su.who || lm.attendees).map((a) => asKnown(people, { name: a.name, company: a.company || '' })) };
}
/** Who a meeting's minutes go to: { to: the addresses, none: the names of those with no address yet }. */
function recipients(n) {
  const key = seriesKey(n), su = key ? setupOf(key, '') : { who: null, also: '' }, c = contacts(), book = new Map(), to = [], none = [], me = ownerKeys();
  for (const x of Object.values(c)) for (const k of [nameKey(x.name || ''), ...alsoKeys(x)]) if (k && x.email) book.set(k, x.email);
  for (const a of su.who || meetingOf(n).attendees) { if (a.off || me.has(nameKey(a.name))) continue; const e = (c[nameKey(a.name)] || {}).email || book.get(nameKey(a.name)); if (e) to.push(...FU.addresses(e)); else none.push(a.name); }
  for (const e of FU.addresses(su.also)) to.push(e);
  return { to: [...new Map(to.map((e) => [e.toLowerCase(), e])).values()], none };
}

/** The setup of a series (`key`), or of a kind on every project (key '|name'). Resolves to true when something was saved. */
async function seriesSetup(key, list = seriesMeetings(key), o = {}) {
  const kind = kindIn(key), map = readMap('meetKinds'), home = kind ? '|' + kind : key, all_ = key === home && !!kind, project = !all_ && list.length ? tidy(list[list.length - 1].project) : '';
  const name = o.name || (list.length ? seriesName(list) : (map[home] || {}).name || kind), su = setupOf(key, name), last = list[list.length - 1], c = contacts();
  const start = K.starterFor(name, su.code), lastTopics = last ? sectionsOf(last.blocks).filter((x) => !x.b.closed).map((x) => x.b.head) : [];
  const addr = (a) => a.email ?? ((c[nameKey(a.name)] || {}).email || '');
  const agenda = [...(su.agenda.length ? su.agenda : o.starter && start ? start.agenda : [])], who = (su.who || (last ? meetingOf(last).attendees : [])).map((a) => ({ name: a.name, company: a.company || '', off: !!a.off, email: undefined }));
  let whoSaid = !!su.who;
  const users = kind ? [...allSeries()].filter(([k]) => kindIn(k) === kind) : [], where = (k) => tidy((users.find(([x]) => x === k) || [, [{}]])[1][0].project) || 'No project';
  const opts = (l, v) => l.map(([x, t]) => `<option value="${esc(x)}" ${String(x) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const r = await dialog({
    title: name, cls: 'dlg-wide kind-dlg',
    body: `${all_ ? '' : `<div class="sec-title">${project ? 'On ' + esc(project) : 'This meeting'}</div>
      <div class="kd-two"><div><label class="lbl" for="mk-every">How often</label><select id="mk-every" name="every" class="info-input">${opts(K.EVERY, su.every)}</select></div>
        <div><label class="lbl" for="mk-mins">How long</label><select id="mk-mins" name="mins" class="info-input">${opts(K.LENGTHS, su.mins)}</select></div></div>
      <p class="kd-say kd-next" role="status"></p>
      <label class="lbl" for="mk-where">Where</label><input id="mk-where" name="where" class="info-input" value="${esc(su.where || (last ? meetingOf(last).location : ''))}" placeholder="e.g. Site trailer, or Teams" autocomplete="off" inputmode="text">
      <div class="lbl">Who comes, and who gets the minutes</div><ul class="kd-who" role="list"></ul>
      <div class="att-add"><input name="wname" class="info-input" placeholder="Name" aria-label="Name" autocomplete="off" inputmode="text"><input name="wco" class="info-input" placeholder="Company or role" aria-label="Company or role" autocomplete="off" inputmode="text"><button type="button" class="att-add-btn">＋ Add</button></div>
      <div class="att-suggest kd-sug"></div>
      <label class="lbl" for="mk-also">Also send the minutes to <span class="opt">Optional</span></label><input id="mk-also" name="also" class="info-input" value="${esc(su.also)}" placeholder="Email addresses, with commas" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email">`}
      <div class="sec-title">${!kind ? 'Its kind' : all_ ? 'On every project' : `Every ${esc(name)}, on every project`}</div>
      ${sideChips(su.ext)}<p class="mt-say kd-side"></p>
      <div class="kd-two">${kind ? `<div><label class="lbl" for="mk-name">Name</label><input id="mk-name" name="kname" class="info-input" value="${esc(name)}" maxlength="80" autocomplete="off" inputmode="text"></div>` : ''}
        <div><label class="lbl" for="mk-code">Short name</label><input id="mk-code" name="code" class="info-input mk-code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(su.code)}"></div></div>
      <div class="lbl">Standard agenda</div><ol class="kd-ag" role="list"></ol><p class="kd-say kd-none"></p>
      <div class="kd-add"><input name="topic" class="info-input" placeholder="Add a topic" aria-label="Add a topic" maxlength="120" autocomplete="off" inputmode="text"><button type="button" class="att-add-btn kd-plus">＋ Add</button></div>
      <label class="kd-num"><input type="checkbox" name="num" ${su.num ? 'checked' : ''}><span></span></label>
      ${all_ && users.length ? `<div class="sec-title">Where it’s held</div><ul class="kd-used" role="list">${users.map(([k, l]) => `<li><button value="series:${esc(k)}"><b>${esc(where(k))}</b><i>${l.length} meeting${l.length === 1 ? '' : 's'} · how often, where and who</i><span aria-hidden="true">›</span></button></li>`).join('')}</ul>` : ''}
      <p class="kd-err" role="alert"></p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, ...(all_ && !users.length && map[home] ? [{ label: 'Remove', value: 'remove', danger: true }] : []), { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const f = d.querySelector('form'), x = (n) => f.elements.namedItem(n), ag = d.querySelector('.kd-ag'), wl = d.querySelector('.kd-who'), same = (a, b) => headKey(a) === headKey(b), err = (t) => { d.querySelector('.kd-err').textContent = t; };
      const drawAgenda = () => {
        ag.innerHTML = agenda.map((h, i) => `<li data-i="${i}"><span class="att-grip" title="Drag to move" aria-hidden="true">⠿</span><b>${i + 1}.</b><span>${esc(h)}</span><span class="att-move"><button type="button" data-up="${i}" aria-label="Move ${esc(h)} up" ${i ? '' : 'disabled'}>▲</button><button type="button" data-down="${i}" aria-label="Move ${esc(h)} down" ${i < agenda.length - 1 ? '' : 'disabled'}>▼</button></span><button type="button" class="chip-x" data-off="${i}" aria-label="Take ${esc(h)} off">×</button></li>`).join('');
        d.querySelector('.kd-none').innerHTML = agenda.length ? 'Every meeting has these, and any topic still open from the last one. A topic you close stays off.' : `Not set: each meeting starts with the topics of the one before.${lastTopics.length ? ' <button type="button" class="linkish" data-fill="last">Use the last meeting’s</button>' : ''}${start ? ` <button type="button" class="linkish" data-fill="start">Use the usual ones</button>` : ''}`;
      };
      const drawWho = () => {
        if (!wl) return;
        wl.innerHTML = who.map((a, i) => `<li data-i="${i}"><div class="kd-p"><b>${esc(a.name)}</b>${a.company ? `<span>${esc(a.company)}</span>` : ''}</div><input class="info-input" data-mail="${i}" value="${esc(addr(a))}" placeholder="Email address" aria-label="${esc(a.name)}’s email address" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email">
          <label class="kd-get"><input type="checkbox" data-get="${i}" ${a.off ? '' : 'checked'}><span>Minutes</span></label><button type="button" class="chip-x" data-out="${i}" aria-label="Take ${esc(a.name)} off">×</button></li>`).join('') || '<li class="att-none">Nobody yet</li>';
        const has = (a) => who.some((y) => personKey(y) === personKey({ name: a.name, company: a.company || '' })), rest = projectPeople(project).filter((a) => !has(a)).slice(0, 12);
        d.querySelector('.kd-sug').innerHTML = rest.length ? `<div class="sug-label">${esc(project)} people</div>${rest.map((a) => `<span class="proj-chip-wrap"><button type="button" class="proj-chip" data-person="${esc(a.name)}" data-co="${esc(a.company)}">＋ ${esc(personLabel(a))}</button></span>`).join('')}` : '';
      };
      const say = () => {
        const ext = x('mside').value === 'ex', code = tidy(x('code').value).toUpperCase() || su.code, no = last && seriesKey(last) ? nextNumber(key) : 1;
        d.querySelector('.kd-side').textContent = ext ? 'The Meetings page shows whether its minutes were sent.' : 'Its PDF and web page say “Internal, not for distribution”.';
        d.querySelector('.kd-num span').textContent = `Start its item numbers with ${code} (${code} ${no}.01), so items of different meetings aren’t mixed up`;
        if (all_) return;
        const at = x('every').value && last ? usualNext(key, list, { every: x('every').value }) : '', e = d.querySelector('.kd-next');
        e.textContent = at ? `The next one is usually ${new Date(at).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. It’s suggested, and you can change it.` : x('every').value ? 'The next date is suggested once there’s a meeting with a date.' : '';
      };
      const addTopic = () => { const t = tidy(x('topic').value); if (t && !agenda.some((h) => same(h, t))) agenda.push(t); x('topic').value = ''; drawAgenda(); };
      const addWho = (a) => { a = { name: tidy(a.name).slice(0, 80), company: tidy(a.company).slice(0, 80) }; if (a.name && !who.some((y) => personKey(y) === personKey(a))) { who.push({ ...a, off: false }); whoSaid = true; } drawWho(); };
      const addTyped = () => { if (!wl) return; addWho({ name: x('wname').value, company: x('wco').value }); x('wname').value = x('wco').value = ''; };
      const move = (i, j) => { if (i === j || j < 0 || j >= agenda.length) return; const [t] = agenda.splice(i, 1); agenda.splice(j, 0, t); drawAgenda(); };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || b.type !== 'button') return;
        const q = b.dataset;
        if (q.up) move(+q.up, +q.up - 1); else if (q.down) move(+q.down, +q.down + 1); else if (q.off) { agenda.splice(+q.off, 1); drawAgenda(); }
        else if (q.fill) { agenda.push(...(q.fill === 'last' ? lastTopics : start.agenda)); drawAgenda(); }
        else if (q.out) { who.splice(+q.out, 1); whoSaid = true; drawWho(); }
        else if (q.person) addWho({ name: q.person, company: q.co });
        else if (b.matches('.kd-plus')) { addTopic(); x('topic').focus(); }
        else if (b.matches('.att-add-btn')) { addTyped(); x('wname').focus(); }
      });
      dragRows(ag, '.att-grip', 'li[data-i]', (row, to, after) => { const i = +row.dataset.i, t = +to.dataset.i; move(i, t - (i < t ? 1 : 0) + (after ? 1 : 0)); });
      d.addEventListener('input', (e) => { const q = e.target.dataset; if (q.mail) who[+q.mail].email = tidy(e.target.value); else if (q.get) { who[+q.get].off = !e.target.checked; whoSaid = true; } err(''); say(); });
      d.addEventListener('change', say);
      for (const [n, go] of [['topic', addTopic], ['wname', addTyped], ['wco', addTyped]]) if (x(n)) x(n).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (tidy(x(n).value)) go(); x(n === 'wco' ? 'wname' : n).focus(); } });
      f.addEventListener('submit', (e) => {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        addTopic(); addTyped();                  // typed and not added yet: counts too
        const nm = kind ? tidy(x('kname').value) : name, bad = who.findIndex((a) => a.email && !FU.isEmail(a.email));
        const no = !nm ? [x('kname'), 'It needs a name.'] : rosterKey(nm) !== kind && kind && kindNames().has(rosterKey(nm)) ? [x('kname'), `There’s a meeting called “${nm}” already.`]
          : bad >= 0 ? [wl.querySelector(`[data-mail="${bad}"]`), `That isn’t an email address: ${who[bad].email}`] : x('also') && tidy(x('also').value) && !FU.isEmail(x('also').value) ? [x('also'), 'One of those isn’t an email address.'] : null;
        if (no) { e.preventDefault(); err(no[1]); no[0].focus(); }
      });
      for (const i of f.querySelectorAll('input.info-input:not([name="topic"]):not([name="wname"]):not([name="wco"])')) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
      wl && wl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.mail) { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
      drawAgenda(); drawWho(); say();
    },
  });
  if (r.value && r.value.startsWith('series:')) return seriesSetup(r.value.slice(7));
  if (r.value === 'remove') { const m = readMap('meetKinds'); delete m[home]; setPref('meetKinds', JSON.stringify(m)); syncSoon(); return true; }
  if (r.value !== 'ok') return false;
  const v = (n) => { const e = r.form.elements.namedItem(n); return e ? tidy(e.value) : ''; }, ext = v('mside') === 'ex', num = r.form.elements.namedItem('num').checked, code = v('code').toUpperCase();
  const was = JSON.stringify(readMap('meetKinds'));
  saveSetup(key, { ext, ...(code !== su.code || all_ ? { code } : {}), agenda, num,
    ...(all_ ? {} : { every: v('every'), mins: +v('mins'), where: v('where'), also: v('also'), ...(whoSaid ? { who: who.map(({ name, company, off }) => ({ name, company, off })) } : {}) }) });
  if (all_ || !list.length) { const m = readMap('meetKinds'); m[home] = { ...m[home], name: v('kname') || name }; setPref('meetKinds', JSON.stringify(m)); }
  const c2 = contacts(), had = JSON.stringify(c2);
  for (const a of who) if (a.email !== undefined) { const k = nameKey(a.name), e = { name: a.name, also: '', ...c2[k], email: a.email }; if (hasContact(e)) c2[k] = e; else delete c2[k]; }
  if (JSON.stringify(c2) !== had) saveContacts(c2);
  if (project && whoSaid) rememberProjectPeople(project, who);
  if (kind && v('kname') !== name) renameKind(kind, v('kname'));
  return JSON.stringify(readMap('meetKinds')) !== was;
}
/** The kinds of meetings there are, by name: those held, and those set up. key → the name */
function kindNames() {
  const out = new Map(), map = readMap('meetKinds');
  for (const [key, list] of allSeries()) if (kindIn(key) && !out.has(kindIn(key))) out.set(kindIn(key), seriesName(list));
  for (const [k, v] of Object.entries(map)) if (k[0] === '|' && k.length > 1 && v && v.name && !out.has(k.slice(1))) out.set(k.slice(1), tidy(v.name));
  return out;
}
/** A kind by another name: its meetings are in it under that name, on every project, and its setup goes along. Their titles stay. */
function renameKind(kind, name) {
  const to = rosterKey(name), map = readMap('meetKinds');
  for (const n of all) if (isMeeting(n) && rosterKey(meetingOf(n).series) === kind) { n.meeting = { ...n.meeting, series: name }; n.updated = now(); noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message)); }
  if (to !== kind) for (const k of Object.keys(map)) if (k.endsWith('|' + kind)) { map[k.slice(0, -kind.length) + to] = map[k]; delete map[k]; }
  if (map['|' + to]) map['|' + to].name = name;
  setPref('meetKinds', JSON.stringify(map));
  syncSoon(); renderList(); drawMeetings(); drawProject();
  if (cur && isMeeting(cur)) renderInfo();
}
/** Every kind of meeting: set one up, or add one. */
async function kindsDialog() {
  const names = kindNames(), by = new Map(), map = readMap('meetKinds');
  for (const [key, list] of allSeries()) if (kindIn(key)) { const e = by.get(kindIn(key)) || by.set(kindIn(key), { meets: 0, projects: new Set() }).get(kindIn(key)); e.meets += list.length; e.projects.add(rosterKey(list[0].project)); }
  const rows = [...names].map(([k, name]) => ({ k, name, su: setupOf('|' + k, name, map), ...(by.get(k) || { meets: 0, projects: new Set() }) })).sort((a, b) => b.meets - a.meets || a.name.localeCompare(b.name));
  const many = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`, left = K.STARTERS.filter((s) => !names.has(rosterKey(s.name)) && !rows.some((x) => x.su.code === s.code));
  const r = await dialog({
    title: 'Kinds of meetings', cls: 'dlg-wide kinds-dlg',
    body: `<p class="dlg-hint">Set a kind up once, and every meeting of it starts filled in.</p>
      ${rows.length ? `<ul class="kd-used" role="list">${rows.map((x) => `<li><button value="kind:${esc(x.k)}">${MT.badge({ ext: x.su.ext, code: x.su.code })}<b>${esc(x.name)}</b><i>${[x.su.ext ? 'External' : 'Internal', x.meets ? `${many(x.meets, 'meeting')}${x.projects.size > 1 ? ` on ${x.projects.size} projects` : ''}` : 'not held yet', x.su.agenda.length ? many(x.su.agenda.length, 'topic') : 'no standard agenda yet'].join(' · ')}</i><span aria-hidden="true">›</span></button></li>`).join('')}</ul>` : ''}
      <label class="lbl" for="kd-new">Add a kind</label><div class="kd-add"><input id="kd-new" name="kname" class="info-input" placeholder="e.g. Owner walk-through" maxlength="80" autocomplete="off" inputmode="text"><button value="new" class="att-add-btn">＋ Add</button></div>
      ${left.length ? `<div class="rp-chips kd-start">${left.map((s) => `<button value="start:${esc(s.name)}" class="rp-chip">＋ ${esc(s.name)}</button>`).join('')}</div>` : ''}`,
    buttons: [{ label: 'Close', value: 'cancel', primary: true }],
    onOpen: (d) => { const i = d.querySelector('#kd-new'); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="new"]').click(); } }); d.querySelector('form').addEventListener('submit', (e) => { if (e.submitter && e.submitter.value === 'new' && !tidy(i.value)) { e.preventDefault(); i.focus(); } }); },
  });
  const v = r.value || '', name = v === 'new' ? tidy(r.form.elements.namedItem('kname').value) : v.startsWith('start:') ? v.slice(6) : '';
  if (v.startsWith('kind:')) await seriesSetup('|' + v.slice(5), []);
  else if (name) await seriesSetup('|' + rosterKey(name), [], { name: names.get(rosterKey(name)) || name, starter: !names.has(rosterKey(name)) });
  else return;
  kindsDialog();
}
/** The next meeting of a series: { n (its agenda, if it's started), at ('' no day yet), no, ahead (every one that's still to come) }, or null. */
function seriesNext(list) {
  const today = todayISO(), last = list[list.length - 1], agenda = (n) => typeOf(n).id === 'agenda', one = !seriesKey(last);
  const ahead = list.filter((n) => { const w = meetingOf(n).when; return w ? (agenda(n) ? dayOf(w) >= today : Date.parse(w) > Date.now()) : agenda(n) && n === last; })
    .sort((a, b) => (Date.parse(meetingOf(a).when) || Infinity) - (Date.parse(meetingOf(b).when) || Infinity) || 0);
  if (ahead.length) return { n: ahead[0], at: meetingOf(ahead[0]).when, no: one ? 0 : meetingNo(ahead[0], list), ahead };
  const nx = meetingOf(last).next;
  const set = nx && dayOf(nx) >= today && Date.parse(nx) > (Date.parse(meetingDate(last)) || 0), at = set ? nx : one ? '' : usualNext(seriesKey(last), list);
  return at ? { n: null, at, no: one ? 0 : Math.max(...list.map((n) => meetingNo(n, list))) + 1, ahead, usual: !set } : null;
}
/** Dec 22, Tue, Jan 5 (with its year, when it's far off). */
const sayDay = (iso, o = {}) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', ...o, ...(Math.abs(new Date(iso) - Date.now()) > 300 * 864e5 ? { year: 'numeric' } : {}) });
/** Every series (and a meeting on its own), for the page: the soonest first, then those with no day, the last held first. */
function meetingRows() {
  const today = todayISO(), long = dayOf(new Date(Date.now() - 60 * 864e5).toISOString()), by = allSeries(), count = new Map();
  for (const n of all) if (isMeeting(n) && !n.agendaOf && !seriesKey(n)) by.set('n:' + n.id, [n]);
  for (const { a, n } of standingItems()) {
    if (a.status === 'closed') continue;
    const k = seriesKey(n) || 'n:' + n.id, c = count.get(k) || count.set(k, { open: 0, late: 0 }).get(k);
    c.open++; if (isOverdue(a)) c.late++;
  }
  return [...by].map(([key, list]) => {
    const name = seriesName(list), nx = seriesNext(list), held = [...list].reverse().find((n) => !nx || !nx.ahead.includes(n)), no = held && seriesKey(held) ? meetingNo(held, list) : 0;
    const su = setupOf(key, name), c = count.get(key) || { open: 0, late: 0 }, day = nx && nx.at ? dayOf(nx.at) : '', was = held ? meetingDate(held) : '';
    const state = !held ? null : !isMinutes(held) ? { text: 'No minutes yet', cls: 'wait' } : sentOn(held) ? { text: 'Minutes sent', cls: 'ok', act: true } : su.ext ? { text: 'Minutes not sent', cls: 'wait', act: true } : { text: 'Internal only', cls: 'none', act: true };
    return { key, name, project: tidy(list[list.length - 1].project), ...su, ...c, held, was, at: day && nx.at, nx, state, old: !nx && !c.open && dayOf(was) < long,
      next: nx ? { day, brief: !!day && daysTo(day) >= 0 && daysTo(day) <= 7, text: `${nx.no ? `#${nx.no} · ` : ''}${day ? (day === today ? 'Today' : sayDay(nx.at, { weekday: 'short' })) : 'no date yet'}`, small: day ? new Date(nx.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + (nx.usual ? ', as usual' : '') : '', cal: day && Date.parse(nx.at) > Date.now() ? calState(meetUid(key, nx.no, nx.n), nx.at) || 'off' : '' } : { day: '', text: 'Next date not set', small: '' },
      last: held ? `${no ? `#${no} on ` : ''}${sayDay(was)}` : 'First one' };
  }).sort((a, b) => (Date.parse(a.at) || Infinity) - (Date.parse(b.at) || Infinity) || (a.was < b.was ? 1 : a.was > b.was ? -1 : a.name.localeCompare(b.name)));
}
function meetingsData() {
  const rows = meetingRows(), side = pref('meetSide', 'all'), by = pref('meetBy', 'project'), old = rows.filter((x) => x.old && (side === 'all' || x.ext === (side === 'ex')));
  const shown = rows.filter((x) => (side === 'all' || x.ext === (side === 'ex')) && (meetsOld || !x.old)), groups = [];
  const put = (id, name, x, o = {}) => { let g = groups.find((y) => y.id === id); if (!g) groups.push(g = { id, name, rows: [], ...o }); g.rows.push(x); };
  if (by === 'date') {
    const d = new Date(), end = (k) => dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + k - d.getDay(), 12).toISOString()), one = end(6), two = end(13);      // a week ends on Saturday
    for (const x of shown) { const k = x.next.day, w = !k ? 'No date yet' : k <= one ? 'This week' : k <= two ? 'Next week' : 'Later'; put(w, w, x); }
  } else {
    for (const x of shown) put(rosterKey(x.project), x.project || 'No project', x, { project: x.project });
    groups.sort((a, b) => !a.project - !b.project || a.name.localeCompare(b.name));
  }
  return { groups, side, by, total: rows.length, old: old.length, showOld: meetsOld };
}
function openMeetings() {
  if (atMeetings) return drawMeetings();
  openNote(null);                        // what was open is saved and closed
  atMeetings = true;
  titleBlock();
  document.body.classList.add('show-note');
  document.body.classList.remove('no-note', 'frozen');
  $('#note-pane').dataset.type = 'meetings';
  $('#new-meets').setAttribute('aria-current', 'page');
  applyStyle();
  meetsBox.hidden = false;
  drawMeetings();
  $('#note-scroll').scrollTop = meetsTop;
}
function leaveMeetings() {
  if (!atMeetings) return;
  meetsTop = $('#note-scroll').scrollTop;
  atMeetings = false; meetsHTML = '';
  meetsBox.hidden = true; meetsBox.innerHTML = '';
  $('#new-meets').removeAttribute('aria-current');
  delete $('#note-pane').dataset.type;
}
function drawMeetings() {
  if (!atMeetings) return;
  const html = MT.meetingsHTML(meetingsData());
  if (html === meetsHTML) return;
  const f = document.activeElement, was = f && meetsBox.contains(f) && f.dataset.do ? `[data-do="${CSS.escape(f.dataset.do)}"]${f.dataset.key ? `[data-key="${CSS.escape(f.dataset.key)}"]` : ''}` : '';
  meetsHTML = html;
  meetsBox.innerHTML = html;
  const again = was && $(was, meetsBox);
  if (again) again.focus({ preventScroll: true });
}
/** ＋ New meeting: the next one of a series (its agenda, with what's open), or a new one. */
async function newMeeting(anchor, project = '') {
  const rows = meetingRows().filter((x) => !x.old && (!project || rosterKey(x.project) === rosterKey(project)) && seriesKey(x.held || x.nx.n) && !(x.nx && x.nx.n)).slice(0, 14);
  const v = !rows.length ? 'new' : await menu(anchor, [{ note: 'The next meeting of' },
    ...rows.map((x) => ({ label: `${x.name} #${nextNumber(x.key)}${x.project && !project ? ' · ' + x.project : ''}`, value: 's:' + x.key })), '-', { label: '＋ A new kind of meeting…', value: 'new' }]);
  if (v === 'new') return newDocument('agenda', project ? { project } : {});
  if (v) nextInSeries(seriesMeetings(v.slice(2)).pop());
}
meetsBox.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'), r = e.target.closest('.mt-r');
  if (!b && !r) return;
  const [what, arg] = b ? b.dataset.do.split(':') : ['log'], row = r && meetingRows().find((x) => x.key === r.dataset.key);
  if (what === 'side' || what === 'by') { setPref(what === 'side' ? 'meetSide' : 'meetBy', arg); drawMeetings(); }
  else if (what === 'old') { meetsOld = !meetsOld; drawMeetings(); }
  else if (what === 'project') goProject(b.dataset.project);
  else if (what === 'new') newMeeting(b);
  else if (what === 'kinds') kindsDialog();
  else if (!row) drawMeetings();
  else if (what === 'brief') goBrief(row.key);
  else if (what === 'cal') toCalendar(rowEvent(row));
  else if (what === 'sent') {
    const n = row.held, on = sentOn(n), v = await menu(b, [{ note: on ? `Sent ${fmtDue(on)}` : noteTitle(n) }, { label: on ? 'Mark as not sent' : '✓ Mark as sent', value: 'sent' }, { label: 'Open the minutes', value: 'open' }, '-', { label: row.ext ? '🔒 It’s an internal meeting' : 'It’s an external meeting', value: 'side' }]);
    if (v === 'sent') markSent(n, !on); else if (v === 'side') saveSetup(row.key, { ext: !row.ext }); else if (v === 'open') location.hash = '#/n/' + n.id;
  }
  else { const n = row.held || row.nx.n; if (seriesKey(n)) seriesLog(n); else location.hash = '#/n/' + n.id; }
});

// ---------- brief me (js/brief.js) ----------
// #/brief/<series key>, or #/brief/n:<id> for a meeting on its own: what to know before the next one.

const brBox = $('#note-brief');
let briefKey = '', briefHTML_ = '', briefAll = new Set(), briefNow = null;
const goBrief = (key) => { location.hash = '#/brief/' + encodeURIComponent(key); };
/** The meetings of a key: a series, or one on its own. */
const meetsOf = (key) => (key.startsWith('n:') ? all.filter((n) => 'n:' + n.id === key && isMeeting(n)) : seriesMeetings(key));
const daysTo = (day) => Math.round((Date.parse(day + 'T12:00Z') - Date.parse(todayISO() + 'T12:00Z')) / 864e5);
/** What's known for it, or null when the meeting isn't there any more. */
function briefData(key) {
  const row = meetingRows().find((x) => x.key === key), list = meetsOf(key);
  if (!row || !list.length) return null;
  const { held, nx, project } = row, k = rosterKey(project), me = ownerKeys(), today = todayISO(), at = row.at || '', agenda = nx && nx.n, src = agenda || held, day = at ? dayOf(at) : '', by = day > today ? day : today;
  const here = (n) => (k ? rosterKey(n.project) === k : (seriesKey(n) || 'n:' + n.id) === key), ours = (n) => (seriesKey(n) || 'n:' + n.id) === key;
  const standing = [...standingItems(), ...recordItems()].filter((x) => here(x.n)), past = list.filter((n) => !nx || !nx.ahead.includes(n)), sides = new Map();
  const inner = (n) => { const s = seriesKey(n) || 'n:' + n.id; if (!sides.has(s)) sides.set(s, RL.isRecord(n) || !isMeeting(n) ? false : !setupOf(s, meetingOf(n).series || noteTitle(n)).ext); return sides.get(s); };
  const times = (a) => past.filter((n) => (n.meeting.actions || []).some((y) => y && y.id === a.id)).length;
  // where it's from, when that isn't this meeting; an internal meeting's says so, so it isn't brought up with others there
  const from = (x) => (ours(x.n) ? esc(x.num) : `${esc(RL.isRecord(x.n) ? x.num : `${x.num.replace(/^\D+ /, '')} · ${seriesName([x.n])}`)}${row.ext && inner(x.n) ? ' 🔒' : ''}`);
  const late = (x) => FU.daysLate(x.due, today), hold = (x) => (x.a.status === 'hold' ? '<b>On hold</b>' : ''), again = (x) => { const c = ours(x.n) ? times(x.a) : 0; return c > 2 ? `at ${c} meetings so far` : ''; };
  const open = (x) => (RL.isRecord(x.n) ? { do: 'record', note: x.n.id } : { do: 'item', note: x.n.id, ai: x.a.id });
  const right = (x) => { const d = late(x); return d ? `${d} day${d > 1 ? 's' : ''} late` : x.due === today ? 'Due today' : fmtDue(x.due); };
  const mine = itemsFor(me, standing).filter((x) => x.a.status !== 'closed'), used = new Set(mine.map((x) => mineKey(x.n, x.a)));
  const inDay = new Map(), filed = (n, it) => { if (!inDay.has(n)) inDay.set(n, DV.filedIds(J.itemsOf(n), project)); return inDay.get(n).has(it.id); };
  const todos = PR.canTag(project) && !J.isDayName(project) ? J.openTasksBefore(all, plusDays(today, 1)).filter((x) => filed(x.note, x.item)) : [];
  const you = [...mine.map((x) => ({ attrs: open(x), text: x.only ? x.next : tidy(x.a.text), small: [from(x), x.only && 'next action', again(x), hold(x), x.next && !x.only && `next: ${esc(x.next)}`].filter(Boolean).join(' · '), right: right(x), bad: late(x) > 0 })),
    ...todos.map(({ note, item }) => ({ attrs: { do: 'line', note: note.id, line: item.id }, text: lineText(wordsFor(J.taskOf(item.text).rest, project).text), small: `to-do · ${esc(J.dayWords(note.day))}`, right: '', bad: false }))];
  // everyone else's: a line for each item, with who
  const theirs = new Map();
  for (const p of waitingOn(true)) { if ([...p.keys].some((x) => me.has(x))) continue; for (const x of p.items) { const id = mineKey(x.n, x.a) + (x.only ? '>' : ''); if (here(x.n) && !used.has(mineKey(x.n, x.a))) (theirs.get(id) || theirs.set(id, { x, who: [] }).get(id)).who.push(p); } }
  const others = [...theirs.values()].sort((p, q) => (pressing(p.x) < pressing(q.x) ? -1 : 1)), theirRow = ({ x, who }) => ({ attrs: open(x), text: x.only ? x.next : tidy(x.a.text), small: [`<b>${esc(FU.names(who.map((p) => p.name)))}</b>`, from(x), again(x), hold(x)].filter(Boolean).join(' · '), right: right(x), bad: late(x) > 0 });
  const isLate_ = (e) => late(e.x) > 0, isDue = (e) => !isLate_(e) && isISODay(e.x.due) && e.x.due <= by, shown = new Set([...used, ...others.filter((e) => isLate_(e) || isDue(e)).map((e) => mineKey(e.x.n, e.x.a))]);
  const back = standing.filter((x) => x.a.status !== 'closed' && ours(x.n) && !shown.has(mineKey(x.n, x.a)) && times(x.a) > 2).map((x) => ({ x, c: times(x.a) })).sort((p, q) => q.c - p.c)
    .map(({ x, c }) => ({ attrs: open(x), text: tidy(x.a.text), small: [esc(tidy(x.a.owner) || 'Nobody yet'), from(x), hold(x)].filter(Boolean).join(' · '), right: `${c} meetings`, bad: false }));
  // what's new since the last one (the first time: in the last two weeks)
  const since = held ? dayOf(meetingDate(held)) : plusDays(today, -14), moment = held ? new Date(meetingDate(held)).toISOString() : since, fresh = [], put = (on, attrs, text, small) => { if (on && on <= today) fresh.push({ attrs, text, small, right: sayDay(on + 'T12:00'), bad: false, on }); };
  for (const x of standing) if (x.a.status === 'closed' && (x.a.shut || '') > since) put(x.a.shut, open(x), tidy(x.a.text), ['<b class="br-ok">Closed</b>', esc(tidy(x.a.owner)), from(x)].filter(Boolean).join(' · '));
  for (const n of all) {
    if (!here(n) || n.agendaOf || J.isJournal(n) || !k) continue;
    if (RL.isRecord(n)) {
      const r = RL.recOf(n), s = RL.say(n, today, isMe, fmtDue), what = [esc(RL.label(n)), s.price && esc(s.price)].filter(Boolean).join(' · '), a = { do: 'record', note: n.id }, end = RL.isChange(n) ? r.state && r.decided : r.done, came = RL.isChange(n) ? r.asked : (r.moves[0] || {}).at || '';
      if (end && end > since) put(end, a, s.title, `<b class="br-ok">${esc(RL.isChange(n) ? s.pill : r.result || 'Closed')}</b> · ${what}`); else if (came > since) put(came, a, s.title, `New · ${what}`);
    } else if (isMeeting(n)) {
      const w = meetingDate(n), c = keptActions(n).filter((x) => !x.carried && x.text.trim()).length;
      if (!ours(n) && isMinutes(n) && w > moment && Date.parse(w) <= Date.now()) put(dayOf(w), { do: 'open', note: n.id }, noteTitle(n), [c ? `${c} new item${c === 1 ? '' : 's'}` : 'Meeting', row.ext && inner(n) ? '🔒 internal' : ''].filter(Boolean).join(' · '));
    } else if (!J.isPage(n) && n.created > moment) { const ph = (n.blocks || []).filter((b) => b.type === 'photo').length; put(dayOf(n.created), { do: 'open', note: n.id }, noteTitle(n), esc([n.mail ? 'Email' : typeOf(n).label, n.mail && mailFrom(n), ph && !n.mail && `${ph} photo${ph === 1 ? '' : 's'}`].filter(Boolean).join(' · '))); }
  }
  if (k) {
    const said = [...decisionsOf(project).map((x) => ({ ...x, mark: 'Decision', who: x.who })), ...delaysOf(project).map((x) => ({ ...x, mark: 'Delay', who: [x.cause, x.days !== null && DL.daysText(x.days)].filter(Boolean).join(', ') }))].filter((x) => x.on > since), marked = new Set(said.map((x) => x.at && x.at.item).filter(Boolean));
    for (const x of said) put(x.on, { do: 'said', note: x.id, at: JSON.stringify(x.at || null) }, x.text, [`<b>${x.mark}</b>`, esc(x.who)].filter(Boolean).join(' · '));
    const days = new Map();
    for (const l of PR.filedLines(all, project).lines) if (J.isJournal(l.note) && l.note.day > since && l.done !== false && !marked.has(l.item.id)) (days.get(l.note) || days.set(l.note, []).get(l.note)).push(l);
    for (const [n, l] of days) put(n.day, { do: 'line', note: n.id, line: l[0].item.id }, lineText(l[0].text), `${esc(n.day === today ? 'Today' : 'Your notes')}${l.length > 1 ? ` · and ${l.length - 1} more line${l.length === 2 ? '' : 's'}` : ''}`);
  }
  fresh.sort((x, y) => (x.on < y.on ? 1 : x.on > y.on ? -1 : 0));
  const no = held && seriesKey(held) ? meetingNo(held, list) : 0, title = agenda ? noteTitle(agenda) : nx && nx.no ? nextTitle(held, nx.no) : row.name, who = (setupOf(key, '').who || meetingOf(src).attendees).filter((x) => !me.has(nameKey(x.name)));
  return { title, project, sub: [at && new Date(at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), meetingOf(src).location || setupOf(key, '').where].filter(Boolean).join(' · ') || 'The next date isn’t set yet', soon: at ? BR.soon(at, daysTo(day)) : '', cal: row.next.cal, event: nx ? rowEvent(row) : null,
    next: agenda ? { do: 'open', note: agenda.id, label: 'Open the agenda' } : seriesKey(held) ? { do: 'agenda', note: held.id, label: '＋ Start the agenda' } : { do: 'open', note: held.id, label: 'Open the minutes' },
    mine: me.size > 0, you, late: others.filter(isLate_).map(theirRow), due: others.filter(isDue).map(theirRow), again: back, fresh, freshSince: held ? `New since ${no ? `#${no}, ` : ''}${sayDay(since + 'T12:00')}` : 'New in the last two weeks', people: who.map((x) => personLabel(x)).join(', '), all: briefAll };
}
function openBrief(key) {
  if (briefKey === key) return drawBrief();
  openNote(null);                        // what was open is saved and closed
  briefKey = key;
  const b = meetsOf(key)[0]; if (b) nowIn(projectOf(b));          // (Today is this project's next)
  document.body.classList.add('show-note');
  document.body.classList.remove('no-note', 'frozen');
  $('#note-pane').dataset.type = 'brief';
  applyStyle();
  brBox.hidden = false;
  drawBrief();
  renderList();
  $('#note-scroll').scrollTop = 0;
}
function leaveBrief() {
  if (!briefKey) return;
  briefKey = ''; briefHTML_ = ''; briefAll = new Set(); briefNow = null;
  brBox.hidden = true; brBox.innerHTML = '';
  delete $('#note-pane').dataset.type;
}
function drawBrief() {
  if (!briefKey) return;
  briefNow = briefData(briefKey);
  const html = briefNow ? BR.briefHTML(briefNow) : '<div class="pp-top"><h1>Brief</h1></div><p class="pp-sub">That meeting isn’t here any more.</p>';
  if (html !== briefHTML_) { briefHTML_ = html; brBox.innerHTML = html; }
}
brBox.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || !briefKey || !briefNow) return;
  const [what, arg] = b.dataset.do.split(':'), n = all.find((x) => x.id === b.dataset.note);
  if (what === 'all') { if (!briefAll.delete(arg)) briefAll.add(arg); drawBrief(); }
  else if (what === 'copy') copyTable(BR.briefText(briefNow));
  else if (what === 'owner') ownerDialog().then(drawBrief);
  else if (what === 'project') goProject(briefNow.project);
  else if (what === 'cal') { if (briefNow.event) toCalendar(briefNow.event); }
  else if (!n) drawBrief();
  else if (what === 'agenda') nextInSeries(n);
  else if (what === 'item') openAction(n.id, b.dataset.ai);
  else if (what === 'record') recordDialog(n);
  else if (what === 'line') openLine(n.id, b.dataset.line);
  else if (what === 'said') openAt(n.id, JSON.parse(b.dataset.at));
  else location.hash = '#/n/' + n.id;
});
/** The meetings of today and tomorrow, for the top of Today; when it's one project's, tomorrow's are only that one's. */
function soonMeets(project) {
  const k = rosterKey(project), last = plusDays(todayISO(), 1), now_ = Date.now() - 30 * 6e4;
  return meetingRows().filter((x) => x.at && dayOf(x.at) <= last && Date.parse(x.at) > now_ && (!k || rosterKey(x.project) === k || dayOf(x.at) === todayISO())).slice(0, 3)
    .map((x) => ({ key: x.key, name: (x.nx.no ? `${x.name} #${x.nx.no}` : x.name) + ((k && rosterKey(x.project) === k) || !x.project || x.name.toLowerCase().includes(x.project.toLowerCase()) ? '' : `, ${x.project}`), when: `${dayOf(x.at) === todayISO() ? 'today' : 'tomorrow'} at ${new Date(x.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` }));
}

// ---------- your own calendar ----------
// 📅 puts a meeting or a due date on the calendar you use: as a file (Outlook on a computer), in the Outlook app, in Google
// Calendar, or in the phone's own. What was put there, and for when, is remembered (calPut: uid → { at, rev }), so a date
// that has changed since can say so. js/calendar.js makes the event.

const IOS = IS_PAD || /iPhone|iPod/.test(navigator.userAgent);
const calendars = () => (IS_COMPUTER ? [['file', F.IN_PROGRAM ? 'Outlook on this computer' : 'Outlook on this computer (a calendar file to open)'], ['outlook', 'Outlook on the web'], ['google', 'Google Calendar']]
  : [...(IOS ? [['phone', IS_PAD ? 'The iPad’s own calendar' : 'The iPhone’s own calendar']] : [['file', 'The phone’s calendar']]), ['app', 'The Outlook app'], ['google', 'Google Calendar'], ['outlook', 'Outlook on the web']]);
/** '' (not put there), 'on', or 'moved' (its date changed since). */
function calState(uid, at) { const e = readMap('calPut')[uid]; return !e ? '' : e.at === at ? 'on' : 'moved'; }
const meetUid = (key, no, n) => (key && !key.startsWith('n:') && no ? `${key.replace(/[^\p{L}\p{N}]+/gu, '-')}-${no}` : n ? n.id : key);
const nextUid = (n) => meetUid(seriesKey(n), seriesKey(n) ? meetingNo(n) + 1 : 0, { id: n.id + '-next' });
const itemUid = (a, next = false) => `item-${a.id}${next ? '-next' : ''}`;
const calButton = (what, at, uid) => { if (!at || Date.parse(at) < Date.now()) return ''; const s = calState(uid, at), say = s === 'on' ? 'On my calendar' : s === 'moved' ? 'The date changed: update my calendar' : 'Put it on my calendar'; return `<button type="button" class="mt-all mt-mycal${s === 'on' ? ' on' : ''}${s === 'moved' ? ' moved' : ''}" data-cal="${what}" aria-label="${say}" title="${say}">📅<span> ${say}</span></button>`; };
/** What's said on a meeting's event: how much there is to go over. */
function openWords(n) { const l = n ? keptActions(n).filter((a) => a.text.trim() && a.status !== 'closed') : [], late = l.filter(isOverdue).length; return l.length ? `${l.length} open item${l.length === 1 ? '' : 's'}${late ? `, ${late} late` : ''}` : ''; }
const withProject = (title, project) => (project && !title.toLowerCase().includes(project.toLowerCase()) ? `${title} · ${project}` : title);
function meetingEvent(n) {
  const m = meetingOf(n), key = seriesKey(n);
  return { uid: meetUid(key, meetingNo(n), n), title: withProject(noteTitle(n), n.project), at: m.when, mins: setupOf(key || 'n:' + n.id, '').mins, where: m.location, notes: openWords(n) };
}
/** The next meeting that minutes set: its agenda, if it's been started. */
function nextEvent(n) {
  const key = seriesKey(n), no = key ? meetingNo(n) + 1 : 0, su = setupOf(key || 'n:' + n.id, ''), m = meetingOf(n);
  return { uid: nextUid(n), title: withProject(key ? nextTitle(n, no) : noteTitle(n), n.project), at: m.next, mins: su.mins, where: su.where || m.location, notes: openWords(n) };
}
function rowEvent(row) {
  const n = row.nx.n;
  if (n) return meetingEvent(n);
  const last = row.held, su = setupOf(row.key, row.name);
  return { uid: meetUid(row.key, row.nx.no, last && { id: last.id + '-next' }), title: withProject(row.nx.no ? nextTitle(last, row.nx.no) : row.name, row.project), at: row.nx.at, mins: su.mins, where: su.where || meetingOf(last).location, notes: openWords(last) };
}
function itemEvent(n, a, next = false) {
  if (RL.isRecord(n)) return { uid: itemUid(a), title: `Due: ${RL.label(n)} ${tidy(a.text)}`.slice(0, 160), day: a.due, where: '', notes: n.project };
  const num = numTag(n) + itemNum(a, seriesKey(n) ? meetingNo(n) : 0), who = tidy(next ? nextOwnerOf(a) : a.owner);
  return { uid: itemUid(a, next), title: `Due: ${tidy(next ? a.nextAct : a.text).slice(0, 140)}`, day: next ? a.nextDue : a.due, where: '', notes: [`${num} · ${meetingName(n)}`, who && `Responsible: ${who}`].filter(Boolean).join('\n') };
}
async function pickCalendar() {
  const now_ = pref('calendar', ''), r = await dialog({ title: 'Which calendar do you use?', cls: 'cal-dlg', body: `<div class="cal-l">${calendars().map(([v, l]) => `<button value="cal:${v}"${v === now_ ? ' class="on"' : ''}>${esc(l)}</button>`).join('')}</div><p class="dlg-hint">It’s remembered on this ${IS_COMPUTER ? 'computer' : 'device'}. You save the event there.</p>`, buttons: [{ label: 'Cancel', value: 'cancel' }] });
  const v = (r.value || '').startsWith('cal:') ? r.value.slice(4) : '';
  if (v) setPref('calendar', v);
  return v;
}
async function toCalendar(e, ask = false) {
  if (!e || !(e.at || e.day)) return;
  let to = pref('calendar', '');
  if (ask || !calendars().some(([v]) => v === to)) to = await pickCalendar();
  if (!to) return;
  const put = readMap('calPut'), at = e.at || e.day, had = put[e.uid], ev = { ...e, rev: had ? (had.rev || 0) + 1 : 0, say: e.day ? longDay(e.day + 'T12:00') : fmtCreated(e.at) };
  const old = Date.now() - 90 * 864e5;
  for (const [k, v] of Object.entries(put)) if (!v || !(Date.parse(v.at) > old)) delete put[k];
  put[e.uid] = { at, rev: ev.rev };
  const ics = CAL.icsOf(ev), name = safeName(e.title.replace(/ · /g, ', ')), file = () => new File([ics], name + '.ics', { type: 'text/calendar' });
  const other = ['Other calendar…', () => toCalendar(e, true)], again = had ? ' If the old one is still there, delete it.' : '';
  let slow = null, done = 'Save it there, and your calendar reminds you.';
  if (to === 'file') {
    if (F.IN_PROGRAM && window.notesmithDesktop.calendar) { const r = await window.notesmithDesktop.calendar(name, ics).catch(() => 'folder'); done = r === 'open' ? 'Opening it in your calendar: save it there.' : 'The calendar file is in the Notesmith folder in Documents: open it to add it.'; }
    else { if (!(await shareFile(file()))) return; done = IS_COMPUTER ? 'Open the file to add it to your calendar.' : done; }
  } else if (to === 'google' || to === 'outlook') window.open(to === 'google' ? CAL.googleLink(ev) : CAL.outlookWebLink(ev), '_blank', 'noopener');
  else { slow = leaving().slow; openLink(to === 'app' ? CAL.outlookAppLink(ev) : CAL.safariLink(new URL('.', location.href).href, ev, ics)); }
  setPref('calPut', JSON.stringify(put));
  syncSoon();
  if (cur && isMeeting(cur) && !J.isOutline(cur)) { const t = document.activeElement; if (!$('#note-meeting').contains(t) || t.dataset.cal) renderCal(); }
  drawMeetings(); drawProject(); drawBrief();
  toast(done + again, ...other, 9000);
  if (slow && await slow) toast(to === 'app' ? 'Outlook didn’t open? It may not be on this device' : 'Safari didn’t open?', to === 'app' ? other[0] : 'Share the file instead', to === 'app' ? other[1] : () => shareFile(file()), 9000);
}
/** The 📅 in a meeting's details, as it is now. */
function renderCal() {
  const m = meetingOf(cur);
  for (const b of $$('#note-meeting [data-cal]')) { const t = el(calButton(b.dataset.cal, b.dataset.cal === 'when' ? m.when : m.next, b.dataset.cal === 'when' ? meetUid(seriesKey(cur), meetingNo(cur), cur) : nextUid(cur)) || '<span></span>'); b.replaceWith(t); }
}

// ---------- my action items ----------
// The notebook's owner: a name (⋯ › Notebook owner), and other ways it's written. The open action items they're
// responsible for, at any meeting, are on today's page as they stand now: nothing is copied, so an item given to
// someone else goes, and one ticked there is closed in its meeting.

const nameKey = (s) => tidy(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\./g, ' ')).toLowerCase();
const ownerName = () => tidy(pref('ownerName', ''));
const ownerKeys = (name = ownerName(), also = pref('ownerAlso', '')) => new Set([name, ...String(also).split(/[,;]/)].map(nameKey).filter(Boolean));
/** Is one of `keys` a responsible party (“Paul & Jane Doe (ACME)”)? */
const isNamed = (owner, keys) => [owner, ...partiesOf(String(owner || '').replace(/\([^)]*\)/g, ' ')), ...String(owner || '').replace(/\([^)]*\)/g, ' ').split(/[,;&/+\n]|\s+and\s+/i)].some((x) => keys.has(nameKey(x)));

/** Every action item as it stands now: { a, n (the last meeting of its series it's in), num }, but those taken off since. */
function standingItems() {
  const groups = allSeries(), out = [];
  for (const n of all) if (isMeeting(n) && !n.agendaOf && !seriesKey(n)) groups.set(n.id, [n]);
  for (const list of groups.values()) {
    const at = new Map();
    for (const n of list) {
      const no = seriesKey(n) ? meetingNo(n, list) : 0, acts = keptActions(n), tag = numTag(n);
      for (const id of n.meeting.dropped) at.delete(id);
      for (const a of acts) { if (a.text.trim()) at.set(a.id, { a, n, num: tag + itemNum(a, no) }); else at.delete(a.id); }
    }
    out.push(...at.values());
  }
  return out;
}
/** Ticked on today's page: shown struck through (to untick) until the page is drawn again. note id : item id → the status it had. */
const mineTicked = new Map();
const mineKey = (n, a) => n.id + ':' + a.id;
/** The next action written on an item, while it isn't an action item of its own yet. */
function pendingNext(n, a) {
  const t = tidy(a.nextAct);
  return a.status !== 'closed' && t && !n.meeting.actions.some((x) => x.parent === (a.parent || a.id) && !x.carried && tidy(x.text) === t) ? t : '';
}
/** What `keys` is responsible for: { a, n, num, due, next } (`only`: just the next action of someone else's item), the most pressing first. */
function itemsFor(keys, standing = null) {
  if (!keys.size) return [];
  const out = [];
  for (const { a, n, num } of standing || [...standingItems(), ...recordItems()]) {
    if (a.status === 'closed' && !mineTicked.has(mineKey(n, a))) continue;
    const next = pendingNext(n, a);
    if (isNamed(a.owner, keys)) out.push({ a, n, num, due: a.due, next });
    else if (next && isNamed(nextOwnerOf(a), keys)) out.push({ a, n, num, due: a.nextDue, next, only: true });
  }
  return out.map((x) => [pressing(x), x]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((x) => x[1]);
}
/** To sort by target: days, the oldest first (ASAP: as if today), then the rest; on hold at the end. */
const pressing = (x) => ((mineTicked.get(mineKey(x.n, x.a)) || x.a.status) === 'hold' ? '2' : isISODay(x.due) ? '0' + x.due : /^asap\b/i.test(x.due) ? '0' + todayISO() : '1') +
  ' ' + x.num.replace(/^\D+/, '').split('.').map((y) => y.padStart(6, '0')).join('.');
/** The names on the open action items, those on the most first: [[name, how many]]. */
function partyNames() {
  const by = new Map();
  for (const { a } of standingItems()) if (a.status !== 'closed') for (const p of partiesOf(a.owner.replace(/\([^)]*\)/g, ' '))) { const k = nameKey(p), e = by.get(k); if (e) e[1]++; else by.set(k, [p, 1]); }
  return [...by.values()].sort((x, y) => y[1] - x[1]);
}
/** A meeting, by name, with its project if that isn't in it. */
function meetingName(n) {
  if (RL.isRecord(n)) return n.project;
  const s = meetingOf(n).series ? seriesLabel(n) : noteTitle(n);
  return n.project && !s.toLowerCase().includes(n.project.toLowerCase()) ? `${n.project} · ${s}` : s;
}
/** What a project's Today leaves out, and the way to it. */
const elsewhere = (k, late) => (k ? `<button type="button" class="my-else">${k} more in other projects${late ? ` <span class="my-late">${late} overdue</span>` : ''} ›</button>` : '');
/** The cards on today's page: one's own action items, and other people's. */
function drawMine() { drawMyItems(); drawWaiting(); }
function drawMyItems() {
  const box = $('.jn-mine', journalBox);
  if (!box) return;
  const name = ownerName();
  if (!name) {               // not said yet: asked here, once there are items with someone's name
    const names = pref('ownerAsk', 'on') === 'on' ? partyNames().slice(0, 8) : [];
    box.innerHTML = names.length ? `<div class="jn-carry my-ask"><b>Whose notebook is this?</b><p>Pick your name, and the action items you’re responsible for show here every day.</p>
      <div class="rp-chips">${names.map(([p, k]) => `<button type="button" class="rp-chip" data-me="${esc(p)}">${esc(p)} <i>${k}</i></button>`).join('')}<button type="button" class="rp-chip my-other">Another name…</button></div>
      <button type="button" class="my-later">Don’t show this</button></div>` : '';
    return;
  }
  const p = dayProject(), every = itemsFor(ownerKeys()), list = p ? every.filter((x) => rosterKey(x.n.project) === rosterKey(p)) : every, away = every.filter((x) => !list.includes(x)), done = (x) => !x.only && x.a.status === 'closed', late = (x) => isOverdue({ done: done(x), due: x.due });
  const k = list.filter((x) => !done(x)).length, lk = list.filter(late).length;
  const others = elsewhere(away.filter((x) => !done(x)).length, away.filter(late).length);
  if (!list.length) { box.innerHTML = partyNames().length ? `<p class="my-none">No open action items for ${esc(name)}${p ? ` in ${esc(p)}` : ''}. ${others} <button type="button" class="my-other">Change the name</button></p>` : ''; return; }
  box.innerHTML = `<details class="jn-carry" ${pref('mineOpen', 'on') === 'on' ? 'open' : ''}><summary>My action items <span class="jn-count">${k}</span>${lk ? ` <span class="my-late">${lk} overdue</span>` : ''}</summary><ul role="list">${list.map((x) => {
    const { a, n, num } = x, own = tidy(a.nextOwner) && nameKey(nextOwnerOf(a)) !== nameKey(a.owner) ? nextOwnerOf(a) : '';
    return `<li class="my-i${done(x) ? ' jn-ticked' : ''}${late(x) ? ' my-over' : ''}" data-note="${esc(n.id)}" data-ai="${esc(a.id)}">
      ${x.only || RL.isRecord(n) ? '<span class="my-arrow" aria-hidden="true">→</span>' : `<button type="button" class="my-box" aria-pressed="${done(x)}" aria-label="Closed: ${esc(num)}"></button>`}
      <div class="my-w"><button type="button" class="my-t" title="Open it in its meeting">${esc(x.only ? x.next : a.text.trim())}</button>
        <div class="my-m">${x.only ? `Next action on ${esc(num)} ${esc(tidy(a.text))}` : esc(num)} · ${esc(meetingName(n))}${a.status === 'hold' ? ' · <b>On hold</b>' : ''}</div>
        ${x.next && !x.only ? `<div class="my-m my-n">Next: ${esc(x.next)}${nextWhoWhen(own, a.nextDue)}</div>` : ''}</div>
      ${isISODay(x.due) && !late(x) && !done(x) ? `<button type="button" class="my-d my-cal" aria-haspopup="menu" aria-label="Due ${esc(fmtDue(x.due))}: put it on my calendar">${esc(fmtDue(x.due))}</button>` : `<span class="my-d"${late(x) ? ' title="Overdue"' : ''}>${esc(fmtDue(x.due))}</span>`}</li>`;
  }).join('')}</ul>${others}</details>`;
}
/** Tick one (closed in its meeting), or untick it. */
function tickMine(id, aid) {
  const n = all.find((x) => x.id === id), a = n && keptActions(n).find((x) => x.id === aid);
  if (!a) return drawMine();
  const k = mineKey(n, a), closing = a.status !== 'closed';
  if (closing) mineTicked.set(k, a.status);
  setStatus(a, closing ? 'closed' : mineTicked.get(k) || 'open');
  if (!closing) mineTicked.delete(k);
  n.updated = now();
  noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
  renderList();
  drawMine();
  if (closing) toast(`${numTag(n) + itemNum(a, meetingNo(n))} is closed in ${meetingName(n)}`, 'Undo', () => { if (a.status === 'closed') tickMine(id, aid); });
}
/** Open a meeting at one of its action items. */
function openAction(id, aid) {
  const n = all.find((x) => x.id === id);
  if (!n) return;
  if (RL.isRecord(n)) return recordDialog(n);
  if (!aiSideOn()) setAiOpen(n, true);
  aiFilters.delete(n.id);
  if (cardsOn()) { cardOpen = aid; cardJump = n.id; }
  openNote(n.id);
  location.hash = '#/n/' + n.id;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const row = $(`#note-actions [data-ai="${CSS.escape(aid)}"]`);
    if (row && row.offsetParent) { row.scrollIntoView({ block: 'center' }); row.classList.add('ai-flash'); }
  }));
}
function setOwner(name, also = pref('ownerAlso', '')) {
  setPref('ownerName', tidy(name)); setPref('ownerAlso', tidy(also));
  renderOwner(); drawMine();
}
/** The owner's name on the notebook's label. */
function renderOwner() { const b = $('#owner-name'), name = ownerName(); b.textContent = name; b.hidden = !name; }
async function ownerDialog() {
  const names = partyNames().slice(0, 8);
  const r = await dialog({
    title: 'Whose notebook is this?',
    cls: 'owner-dlg',
    body: `<p class="own-p">Your name goes on the notebook, and the action items you’re responsible for, at any meeting, show on your Today page.</p>
      <label class="own-l" for="own-name">Your name</label><input id="own-name" name="owner" class="info-input" value="${esc(ownerName())}" placeholder="As it’s written on action items" autocomplete="off" inputmode="text">
      ${names.length ? `<div class="rp-chips">${names.map(([p, k]) => `<button type="button" class="rp-chip" data-me="${esc(p)}">${esc(p)} <i>${k}</i></button>`).join('')}</div>` : ''}
      <label class="own-l" for="own-also">Also written as (optional)</label><input id="own-also" name="also" class="info-input" value="${esc(pref('ownerAlso', ''))}" placeholder="Other ways it’s written, with commas" autocomplete="off" inputmode="text">
      <p class="own-n" role="status"></p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const name = d.querySelector('#own-name'), also = d.querySelector('#own-also');
      const count = () => { const k = itemsFor(ownerKeys(name.value, also.value)).filter((x) => x.a.status !== 'closed').length; d.querySelector('.own-n').textContent = name.value.trim() ? `${k} open action item${k === 1 ? '' : 's'}` : ''; };
      d.addEventListener('input', count);
      d.addEventListener('click', (e) => { const c = e.target.closest('[data-me]'); if (c) { e.preventDefault(); name.value = c.dataset.me; count(); } });
      for (const i of [name, also]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
      count(); name.focus();
    },
  });
  if (r.value === 'ok') setOwner(r.form.elements.namedItem('owner').value, r.form.elements.namedItem('also').value);
}
$('#owner-name').addEventListener('click', ownerDialog);
journalBox.addEventListener('click', (e) => { const b = e.target.closest('.jn-brief'); if (b) goBrief(b.dataset.brief); });
journalBox.addEventListener('click', (e) => {
  const me = e.target.closest('.jn-mine');
  if (!me) return;
  const li = e.target.closest('.my-i'), c = e.target.closest('[data-me]');
  if (c) setOwner(c.dataset.me);
  else if (e.target.closest('.my-else')) showAllProjects();
  else if (e.target.closest('.my-other')) ownerDialog();
  else if (e.target.closest('.my-later')) { setPref('ownerAsk', 'off'); drawMine(); }
  else if (li && e.target.closest('.my-cal')) {
    const n = all.find((x) => x.id === li.dataset.note), rec = n && RL.isRecord(n), a = rec ? recordItems().filter((x) => x.n === n).map((x) => x.a)[0] : n && keptActions(n).find((x) => x.id === li.dataset.ai), next = !rec && !!$('.my-arrow', li);
    if (!a) return drawMine();
    menu(e.target.closest('.my-cal'), [{ note: `Due ${fmtDue(next ? a.nextDue : a.due)}` }, { label: calState(itemUid(a, next), next ? a.nextDue : a.due) === 'on' ? '📅 Put it on my calendar again' : '📅 Put it on my calendar', value: 'cal' }, { label: rec ? 'Open it' : 'Open it in its meeting', value: 'open' }]).then((v) => { if (v === 'cal') toCalendar(itemEvent(n, a, next)); else if (v) openAction(n.id, a.id); });
  }
  else if (li && e.target.closest('.my-box')) tickMine(li.dataset.note, li.dataset.ai);
  else if (li && e.target.closest('.my-t, .my-arrow')) openAction(li.dataset.note, li.dataset.ai);
});
journalBox.addEventListener('toggle', (e) => { if (e.target.closest('.jn-mine')) setPref('mineOpen', e.target.open ? 'on' : 'off'); }, true);

// ---------- waiting on others ----------
// The open action items other people are responsible for, at any meeting, by person or by project, on today's page under
// one's own. ✉ Follow up writes an email with what someone owes. Kept beside the notes (and synced): people's addresses
// and the other ways their names are written, and the day each item was last followed up.

const readMap = (k) => { try { const r = JSON.parse(localStorage.getItem(k) || 'null'); return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; } catch { return {}; } };
/** name key → { name, email, also (other ways it's written, with commas), phone, company (when it's said here) } */
const contacts = () => readMap('contacts');
const hasContact = (e) => !!(e.email || e.also || e.phone || e.company);
function saveContacts(c) { setPref('contacts', JSON.stringify(c)); syncSoon(); }
/** action item's id → the day it was last followed up */
const chased = () => readMap('chased');
function saveChased(c) {
  const old = plusDays(todayISO(), -400);
  setPref('chased', JSON.stringify(Object.fromEntries(Object.entries(c).filter(([, d]) => isISODay(d) && d > old)))); syncSoon();
}
const alsoKeys = (c) => String((c && c.also) || '').split(/[,;]/).map(nameKey).filter(Boolean);
const noBrackets = (s) => String(s || '').replace(/\([^)]*\)/g, ' ');
const NOBODY = /^(tbd|tba|n\/?a|none|\?+|-+)$/i;
/** The names in a responsible party. “Paul and Ana” is two when one of them is a `known` name; “Smith and Sons” isn't. */
const namesIn = (owner, known) => partiesOf(noBrackets(owner)).flatMap((p) => {
  const parts = p.split(/\s*[/+]\s*|\s+and\s+/i).map(tidy).filter(Boolean);
  return parts.length > 1 && parts.some((x) => known.has(nameKey(x))) ? parts : [p];
}).filter((p) => !NOBODY.test(p));
/** Everyone else with open action items: { key, name, email, company, person (they come to meetings), keys, items (as itemsFor gives them) }, the latest first. */
function waitingOn(anyone = false) {
  const me = ownerKeys();
  if (!me.size && !anyone) return [];
  const who = contacts(), root = new Map(), known = new Set([...me, ...Object.keys(who)]), people = new Map(), attend = new Map();
  for (const [k, c] of Object.entries(who)) for (const x of alsoKeys(c)) { root.set(x, k); known.add(x); }
  const meet = (a) => { const k = nameKey(a && a.name); if (k) { known.add(k); if (!attend.get(k)) attend.set(k, tidy(a.company || '')); } };
  const list = [...standingItems().filter((x) => x.a.status !== 'closed'), ...recordItems()];
  for (const x of list) { if (!RL.isRecord(x.n)) for (const a of x.n.meeting.attendees) meet(a); for (const p of partiesOf(noBrackets(x.a.owner))) if (!/[/+]|\sand\s/i.test(p)) known.add(nameKey(p)); }
  for (const e of Object.values(loadRosters() || {})) if (e && Array.isArray(e.people)) e.people.forEach(meet);
  for (const { a, n } of list) for (const p of [...namesIn(a.owner, known), ...(pendingNext(n, a) ? namesIn(nextOwnerOf(a), known) : [])]) {
    const k = nameKey(p), r = root.get(k) || k;
    if (!k || me.has(k) || me.has(r)) continue;
    const e = people.get(r) || people.set(r, { key: r, name: (who[r] && who[r].name) || p, email: (who[r] && who[r].email) || '', keys: new Set([r, ...alsoKeys(who[r])]) }).get(r);
    e.keys.add(k);
  }
  return [...people.values()].map((p) => ({ ...p, items: itemsFor(p.keys, list), person: [...p.keys].some((k) => attend.has(k)), company: tidy((who[p.key] || {}).company) || [...p.keys].map((k) => attend.get(k)).find(Boolean) || '' }))
    .filter((p) => p.items.length).sort((x, y) => (pressing(x.items[0]) < pressing(y.items[0]) ? -1 : pressing(x.items[0]) > pressing(y.items[0]) ? 1 : y.items.length - x.items.length));
}
let waitLate = false, waitAll = false;
const WAIT_MAX = 6;            // this many people (or projects) at first
const isLate = (x) => isOverdue({ done: false, due: x.due });
function drawWaiting() {
  if (curProject) return drawProject();
  if (curCompany !== null) return drawCompany();
  if (briefKey) return drawBrief();
  const box = $('.jn-wait', journalBox);
  if (!box) return;
  const its = dayProject(), k0 = rosterKey(its), of = (f) => waitingOn().map((p) => ({ ...p, items: p.items.filter(f) })).filter((p) => p.items.length), everyone = its ? of((x) => rosterKey(x.n.project) === k0) : waitingOn();
  const count = (l, f) => new Set(l.flatMap((p) => p.items.filter(f).map((x) => mineKey(x.n, x.a)))).size, ids = (f) => count(everyone, f), away = its ? of((x) => rosterKey(x.n.project) !== k0) : [], others = elsewhere(count(away, () => true), count(away, isLate));
  if (!everyone.length) { box.innerHTML = others ? `<p class="my-none">Nobody owes anything in ${esc(its)}. ${others}</p>` : ''; return; }
  const k = ids(() => true), lk = ids(isLate), today = todayISO(), done = chased(), by = its ? 'person' : pref('waitBy', 'person');
  if (!lk) waitLate = false;
  const people = everyone.map((p) => ({ ...p, items: waitLate ? p.items.filter(isLate) : p.items })).filter((p) => p.items.length);
  const row = (x, names = '') => {
    const late = FU.daysLate(x.due, today), own = x.next && !x.only && nameKey(nextOwnerOf(x.a)) !== nameKey(x.a.owner) ? nextOwnerOf(x.a) : '';
    return `<li class="wt-i${late ? ' my-over' : ''}" data-note="${esc(x.n.id)}" data-ai="${esc(x.a.id)}"><div class="my-w"><button type="button" class="my-t" title="Open it in its meeting">${esc(x.only ? x.next : x.a.text.trim())}</button>
      <div class="my-m">${x.only ? `Next action on ${esc(x.num)} ${esc(tidy(x.a.text))}` : esc(x.num)} · ${esc(meetingName(x.n))}${x.a.status === 'hold' ? ' · <b>On hold</b>' : late ? ` · <b class="wt-late">${late} day${late > 1 ? 's' : ''} late</b>` : x.due === today ? ' · <b>Due today</b>' : ''}</div>
      ${x.next && !x.only ? `<div class="my-m my-n">Next: ${esc(x.next)}${nextWhoWhen(own, x.a.nextDue)}</div>` : ''}${done[x.a.id] ? `<div class="my-m wt-done">✓ Followed up ${esc(FU.shortDay(done[x.a.id], today))}</div>` : ''}${names}</div>
      <span class="my-d"${late ? ' title="Overdue"' : ''}>${esc(fmtDue(x.due))}</span></li>`;
  };
  const counts = (l) => { const o = l.filter(isLate).length; return `${l.length} open${o && !waitLate ? ` · <b class="wt-late">${o} overdue</b>` : ''}`; };
  let groups;
  if (by === 'project') {
    const g = new Map();
    for (const p of people) for (const x of p.items) {
      const name = tidy(x.n.project) || 'No project', e = g.get(name) || g.set(name, new Map()).get(name), id = mineKey(x.n, x.a) + (x.only ? '>' : '');
      (e.get(id) || e.set(id, { x, who: [] }).get(id)).who.push(p);
    }
    groups = [...g].map(([name, e]) => [name, [...e.values()].sort((a, b) => (pressing(a.x) < pressing(b.x) ? -1 : 1))]).sort((a, b) => (pressing(a[1][0].x) < pressing(b[1][0].x) ? -1 : 1))
      .map(([name, l]) => `<section class="wt-p"><div class="wt-h">${projectNamed(name) ? `<button type="button" class="wt-who" data-proj="${esc(name)}" title="Open the project’s page">` : '<div class="wt-who">'}${esc(name)} <small>${counts(l.map((e) => e.x))}</small>${projectNamed(name) ? '</button>' : '</div>'}</div><ul role="list">${l.map((e) => row(e.x, `<div class="wt-names">${e.who.map((p) =>
        `<button type="button" class="wt-chip" data-who="${esc(p.key)}" data-project="${esc(name)}" title="Follow up on this project">✉ ${esc(p.name)}</button>`).join('')}</div>`)).join('')}</ul></section>`);
  } else groups = people.map((p) => `<section class="wt-p"><div class="wt-h"><button type="button" class="wt-who" data-who="${esc(p.key)}" title="Their email address, and other ways the name is written">${esc(p.name)} <small>${p.company && nameKey(p.company) !== nameKey(p.name) ? esc(p.company) + ' · ' : ''}${counts(p.items)}</small></button>
      <button type="button" class="wt-mail" data-who="${esc(p.key)}"${its ? ` data-project="${esc(its)}"` : ''} aria-label="Follow up with ${esc(p.name)}">✉ Follow up</button></div><ul role="list">${p.items.map((x) => row(x)).join('')}</ul></section>`);
  const more = waitAll ? 0 : groups.length - WAIT_MAX, tab = (v, label, on) => `<button type="button" data-wt="${v}" aria-pressed="${on}">${label}</button>`;
  box.innerHTML = `<details class="jn-carry" ${pref('waitOpen', 'on') === 'on' ? 'open' : ''}><summary>Waiting on others <span class="jn-count">${k}</span>${lk ? ` <span class="my-late">${lk} overdue</span>` : ''}</summary>
    <div class="wt-tabs" role="group" aria-label="How they’re listed">${its ? '' : tab('person', 'By person', by !== 'project') + tab('project', 'By project', by === 'project')}${lk ? tab('late', 'Overdue only', waitLate) : ''}</div>
    ${(more > 0 ? groups.slice(0, WAIT_MAX) : groups).join('')}${more > 0 ? `<button type="button" class="wt-more">Show ${more} more</button>` : ''}${others}</details>`;
}
/** Who someone is: their address, and the other ways their name is written (two names on the list can be one person). */
async function personDialog(key, name = '', company = '') {
  const list = waitingOn(true), c = contacts(), mine = c[key] || {}, p = list.find((x) => x.key === key) || (name ? { key, name, company } : null);
  if (!p) return;
  const co = tidy(mine.company) || p.company || company, at = curCompany === null && co && CO.coKey(co) !== CO.coKey(p.name) ? companyNamed(co) : null;
  const others = list.filter((x) => x.key !== key).map((x) => x.name);
  const r = await dialog({
    title: p.name, cls: 'owner-dlg',
    body: `<label class="own-l" for="wp-email">Email address</label><input id="wp-email" name="email" class="info-input" value="${esc(mine.email || '')}" placeholder="name@company.com" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email">
      <div class="rl-two"><label class="rl-f1"><span class="own-l">Phone (optional)</span><input name="phone" class="info-input" value="${esc(mine.phone || '')}" type="tel" autocomplete="off" inputmode="tel"></label>
        <label class="rl-f1"><span class="own-l">Company (optional)</span><input name="company" class="info-input" value="${esc(co)}" autocomplete="off" inputmode="text"></label></div>
      <label class="own-l" for="wp-also">Also written as (optional)</label><input id="wp-also" name="also" class="info-input" value="${esc(mine.also || '')}" placeholder="Other ways it’s written, with commas" autocomplete="off" inputmode="text">
      ${others.length ? `<p class="own-l">The same person as one of these? Tap it to put them together.</p><div class="rp-chips">${others.slice(0, 20).map((x) => `<button type="button" class="rp-chip" data-same="${esc(x)}">${esc(x)}</button>`).join('')}</div>` : ''}
      <p class="own-n" role="status"></p>${at ? `<div class="rl-more"><button value="company" formnovalidate>Everything about ${esc(at.name)} ›</button></div>` : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const email = d.querySelector('#wp-email'), also = d.querySelector('#wp-also');
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-same]'); if (b) { e.preventDefault(); also.value = [...String(also.value).split(/[,;]/).map(tidy).filter((x) => x && x !== b.dataset.same), b.dataset.same].join(', '); b.hidden = true; } });
      checkEmail(d, email);
      for (const i of [email, also]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
    },
  });
  if (r.value === 'company') return goCompany(at.name);
  if (r.value !== 'ok') return;
  const v = (k) => tidy(r.form.elements.namedItem(k).value), next = { name: p.name, email: v('email'), also: v('also'), ...(v('phone') ? { phone: v('phone') } : {}), ...(v('company') && (mine.company || v('company') !== co) ? { company: v('company') } : {}) };
  for (const k of alsoKeys(next)) if (k !== key && c[k]) {      // what was kept under the other name comes along
    next.email = next.email || c[k].email || '';
    for (const x of ['phone', 'company']) if (!next[x] && c[k][x]) next[x] = c[k][x];
    next.also = [...new Set([...next.also.split(/[,;]/), ...String(c[k].also || '').split(/[,;]/)].map(tidy).filter(Boolean))].join(', ');
    delete c[k];
  }
  if (hasContact(next)) c[key] = next; else delete c[key];
  saveContacts(c);
  drawWaiting();
}
/** An address that isn't one: said in the dialog, before anything is saved or opened. */
function checkEmail(d, input) {
  d.querySelector('form').addEventListener('submit', (e) => {
    if (!e.submitter || /^(cancel|company)$/.test(e.submitter.value) || !input.value.trim() || FU.isEmail(input.value)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    d.querySelector('.own-n').textContent = 'That doesn’t look like an email address.'; input.focus();
  });
}
/** An email to someone with what they owe, to look over and change; then a draft in Outlook. Nothing is sent from here. */
async function followUp(key, project = null, late = waitLate) {
  const p = typeof key === 'object' ? key : waitingOn(true).find((x) => x.key === key), today = todayISO();      // (or a company: js/company.js)
  if (!p) return;
  key = p.key;
  const all_ = p.items.filter((x) => (project === null || rosterKey(tidy(x.n.project) || 'No project') === rosterKey(project)) && (!late || isLate(x)));
  const live = all_.filter((x) => x.a.status !== 'hold'), items = live.length ? live : all_, held = all_.length - items.length;
  if (!items.length) return;
  const list = items.map((x) => ({ num: x.num, text: x.only ? x.next : x.a.text, due: x.due, project: x.n.project }));
  const program = F.IN_PROGRAM && !!window.notesmithDesktop.draft, touch = !IS_DESKTOP;
  const read = (f) => ({ to: FU.addresses(f.elements.namedItem('to').value).join('; '), subject: tidy(f.elements.namedItem('subject').value) || 'Open items', text: f.elements.namedItem('text').value.trim() });
  const mark = () => { const was = chased(), c = { ...was }; for (const x of items) c[x.a.id] = today; saveChased(c); drawWaiting(); return () => { const back = chased(); for (const x of items) if (was[x.a.id]) back[x.a.id] = was[x.a.id]; else delete back[x.a.id]; saveChased(back); drawWaiting(); }; };
  const keep = (m) => { const c = contacts(), e = { name: p.name, also: '', ...c[key], email: m.to }; if (hasContact(e)) c[key] = e; else delete c[key]; if (JSON.stringify(c) !== JSON.stringify(contacts())) saveContacts(c); };
  let sentTo = null;
  const r = await dialog({
    title: `Follow up with ${p.name}`, cls: 'dlg-wide owner-dlg fu-dlg',
    body: `<label class="own-l" for="fu-to">To</label><input id="fu-to" name="to" class="info-input" value="${esc(p.email)}" placeholder="Their email address" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email">
      <label class="own-l" for="fu-subject">Subject</label><input id="fu-subject" name="subject" class="info-input" value="${esc(FU.followSubject(list))}" autocomplete="off" inputmode="text">
      <label class="own-l" for="fu-text">Message</label><textarea id="fu-text" name="text" class="info-input fu-text" rows="12" inputmode="text">${esc(FU.followText(p.person ? p.name.split(' ')[0] : p.name, list, today))}</textarea>
      <p class="dlg-hint">${held ? `Left out: ${held} on hold. ` : ''}Nothing is sent until you press Send in ${program || touch ? 'Outlook' : 'your email'}.</p><p class="own-n" role="status"></p>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, ...(touch ? [{ label: 'Other email app', value: 'mail' }] : []), { label: program || touch ? '✉ Draft in Outlook' : '✉ Open in email', value: program ? 'draft' : touch ? 'outlook' : 'mail', primary: true }],
    onOpen: (d) => {
      const to = d.querySelector('#fu-to'), subject = d.querySelector('#fu-subject'), text = d.querySelector('#fu-text');
      checkEmail(d, to);
      to.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); subject.focus(); } });
      subject.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); text.focus(); } });
      // another app is only opened straight from the tap
      d.querySelector('form').addEventListener('submit', (e) => { const v = e.submitter && e.submitter.value; if (v === 'outlook' || v === 'mail') { sentTo = leaving(); openLink(FU.mailLink(v, read(e.target))); } });
      if (p.email) d.querySelector('button.primary').focus(); else to.focus();
    },
  });
  if (!['draft', 'outlook', 'mail'].includes(r.value)) return;
  const m = read(r.form);
  keep(m);
  const said = (words) => { const undoIt = mark(); toast(words, 'Undo', undoIt, 9000); };
  if (r.value === 'draft') {
    toast('Opening Outlook…', null, null, 60000);
    try {
      const o = await window.notesmithDesktop.draft({ to: m.to, subject: m.subject, html: FU.followHTML(m.text), text: m.text });
      if (o.how === 'folder') toast('Your email program couldn’t be opened: the email is in the Notesmith folder in Documents.', null, null, 9000);
      else said(o.how === 'outlook' ? 'The draft is open in Outlook. Marked as followed up today' : 'The draft is open in your email. Marked as followed up today');
    } catch (e) { toast('The email couldn’t be made: ' + ((e && e.message) || e)); }
    return;
  }
  const marked = 'Marked as followed up today';
  if (!touch) return said(marked);
  sentTo.slow.then((stuck) => { if (stuck) toast(r.value === 'outlook' ? 'Outlook didn’t open? It may not be on this device' : 'Your email app didn’t open?', r.value === 'outlook' ? 'Other email app' : null, () => openLink(FU.mailLink('mail', m)), 12000); });
  sentTo.left.then((ok) => ok && said(marked));
}
/** Open another app. */
function openLink(href) { const a = el(`<a hidden href="${esc(href)}">x</a>`); document.body.append(a); a.click(); a.remove(); }
/** Did another app come up? `left`: within a minute or so (the phone may ask first); `slow`: not within 4 seconds. */
function leaving() {
  let off = () => {}, gone = false;
  const left = new Promise((res) => {
    const f = () => { if (document.hidden) { gone = true; off(); res(true); } }, t = setTimeout(() => { off(); res(false); }, 75000);
    off = () => { clearTimeout(t); document.removeEventListener('visibilitychange', f); };
    document.addEventListener('visibilitychange', f);
  });
  return { left, slow: new Promise((res) => { setTimeout(() => res(!gone), 4000); }) };
}
journalBox.addEventListener('click', (e) => {
  if (!e.target.closest('.jn-wait')) return;
  if (e.target.closest('.my-else')) return showAllProjects();
  const tab = e.target.closest('[data-wt]'), mail = e.target.closest('.wt-mail, .wt-chip'), who = e.target.closest('button.wt-who'), li = e.target.closest('.wt-i');
  if (tab) { if (tab.dataset.wt === 'late') waitLate = !waitLate; else setPref('waitBy', tab.dataset.wt); drawWaiting(); }
  else if (mail) followUp(mail.dataset.who, mail.dataset.project ?? null);
  else if (who && who.dataset.proj) goProject(who.dataset.proj);
  else if (who) personDialog(who.dataset.who);
  else if (e.target.closest('.wt-more')) { waitAll = true; drawWaiting(); }
  else if (li && e.target.closest('.my-t')) openAction(li.dataset.note, li.dataset.ai);
});
journalBox.addEventListener('toggle', (e) => { if (e.target.closest('.jn-wait')) setPref('waitOpen', e.target.open ? 'on' : 'off'); }, true);

// ---------- a page for each project (js/project.js) ----------
// Nothing to set up: it's put together from the documents that have the project, and the lines filed under it. What's
// made from there (＋ New note, 📷, 🎙) is the project's. #/p/Maple%20St

const projBox = $('#note-proj');
const FOR_PROJECT = 'project:';          // a recording for a project, not a note of it: it gets a note of its own when it's done
const projKinds = new Set();      // kinds of meetings opened (or, where there's one kind, folded) on a project's page: kept until Notesmith is next opened
let curProject = '', projHTML = '', projAll = new Set(), projPhotos = [], projFiles = [], photoMax = 4, allProjs = false;
const projScroll = new Map();            // how far down each was, to come back to
const projPlayers = new Map();           // a recording being played there → its player (kept when the page is drawn again)
/** A project by its name, in any case; '' if there's none. */
function projectNamed(name) { const k = rosterKey(name); return k ? allProjects().find((x) => rosterKey(x) === k) || '' : ''; }
function goProject(name) {
  projScroll.delete(rosterKey(name));
  location.hash = '#/p/' + encodeURIComponent(name);
  if (curProject && rosterKey(curProject) === rosterKey(name)) $('#note-scroll').scrollTop = 0;
}
function openProject(raw) {
  const name = projectNamed(raw) || tidy(raw);
  if (curProject === name) return drawProject();
  openNote(null);                        // what was open is saved and closed
  curProject = name;
  nowIn(name);
  document.body.classList.add('show-note');
  document.body.classList.remove('no-note', 'frozen');
  $('#note-pane').dataset.type = 'project';
  applyStyle();
  projBox.hidden = false;
  drawProject();
  renderList();
  $('#note-scroll').scrollTop = projScroll.get(rosterKey(name)) || 0;
}
/** Another page is opened. */
function leaveProject() {
  if (!curProject) return;
  projScroll.set(rosterKey(curProject), $('#note-scroll').scrollTop);
  curProject = ''; projHTML = ''; projAll = new Set(); photoMax = 4; projTab = '';
  for (const p of projPlayers.values()) p.pause();
  projPlayers.clear();
  projBox.hidden = true; projBox.innerHTML = '';
  delete $('#note-pane').dataset.type;
}
// ---------- a page for each company (js/company.js) ----------
// Put together from who comes to the meetings (and a project's people), what they're responsible for, and its files.
// #/c/Apex%20Electric, and #/c for all of them.

const coBox = $('#note-co');
let curCompany = null, coHTML = '', coAll = new Set(), coFiles = [];        // null: not open; '': the list of them
const coScroll = new Map();
const goCompany = (name) => { location.hash = '#/c/' + encodeURIComponent(name); };
/** Every company: { key, name, people: Map(key → { key, name, email, phone, open, late }), items: Map, projects: Map, keys (the names it goes by) }. */
function companyBook() {
  const c = contacts(), me = ownerKeys(), root = new Map(), who = new Map(), book = new Map();
  for (const [k, x] of Object.entries(c)) for (const y of alsoKeys(x)) root.set(y, k);
  const meet = (a, project) => {
    const nk = nameKey(a && a.name), k = root.get(nk) || nk;
    if (!k || me.has(k) || me.has(nk)) return;
    const e = who.get(k) || who.set(k, { name: (c[k] && c[k].name) || tidy(a.name), co: '', projects: new Set(), keys: new Set([k, ...alsoKeys(c[k])]) }).get(k);
    e.co = tidy((c[k] || {}).company) || PD.personOf(a).co || e.co;      // the last one written
    e.keys.add(nk);
    if (project) e.projects.add(project);
  };
  for (const e of Object.values(loadRosters() || {})) if (e && Array.isArray(e.people)) for (const a of e.people) meet(a, tidy(e.name));
  for (const n of all.filter((x) => isMeeting(x) && !x.agendaOf).sort(meetingOrder)) for (const a of meetingOf(n).attendees) meet(a, tidy(n.project));
  const at = (co) => { const k = CO.coKey(co); if (!k) return null; return book.get(k) || book.set(k, { key: k, name: tidy(co), people: new Map(), items: new Map(), projects: new Map(), keys: new Set([nameKey(co), k]) }).get(k); };
  const on = (b, p) => { if (p) b.projects.set(rosterKey(p), projectNamed(p) || p); }, person = (b, key, name) => b.people.get(key) || b.people.set(key, { key, name, email: (c[key] || {}).email || '', phone: (c[key] || {}).phone || '', open: 0, late: 0 }).get(key);
  for (const [k, e] of who) { const b = at(e.co); if (b) { if (CO.coKey(e.name) !== b.key) person(b, k, e.name); for (const x of e.keys) b.keys.add(x); for (const p of e.projects) on(b, p); } }
  for (const p of waitingOn(true)) {
    const said = tidy((c[p.key] || {}).company) || (who.get(p.key) || {}).co, b = said ? at(said) : book.get(CO.coKey(p.name));
    if (!b) continue;
    for (const x of p.keys) b.keys.add(x);
    for (const x of p.items) { b.items.set(mineKey(x.n, x.a) + (x.only ? '>' : ''), x); on(b, tidy(x.n.project)); }
    if (CO.coKey(p.name) !== b.key) Object.assign(person(b, p.key, p.name), { open: p.items.length, late: p.items.filter(isLate).length });
  }
  return book;
}
const companyNamed = (name) => companyBook().get(CO.coKey(name)) || null;
const companySum = (b) => ({ name: b.name, people: [...b.people.values()].map((p) => p.name), projects: [...b.projects.values()], open: b.items.size, late: [...b.items.values()].filter(isLate).length });
/** Searching: the companies with that name. */
function companyList(words) {
  if (words.join('').length < 2) return '';
  return CO.companyRows([...companyBook().values()].filter((b) => words.every((w) => b.name.toLowerCase().includes(w))).slice(0, 5).map(companySum));
}
function openCompany(raw) {
  const name = tidy(raw);
  if (curCompany === name) return drawCompany();
  openNote(null);                        // what was open is saved and closed
  curCompany = name;
  document.body.classList.add('show-note');
  document.body.classList.remove('no-note', 'frozen');
  $('#note-pane').dataset.type = 'company';
  applyStyle();
  coBox.hidden = false;
  drawCompany();
  renderList();
  $('#note-scroll').scrollTop = coScroll.get(CO.coKey(name)) || 0;
}
function leaveCompany() {
  if (curCompany === null) return;
  coScroll.set(CO.coKey(curCompany), $('#note-scroll').scrollTop);
  curCompany = null; coHTML = ''; coAll = new Set(); coFiles = [];
  coBox.hidden = true; coBox.innerHTML = '';
  delete $('#note-pane').dataset.type;
}
function companyData(b) {
  const items = companyItems(b), today = todayISO(), done = chased(), groups = new Map(), c = contacts();
  for (const x of items) { const p = tidy(x.n.project), k = rosterKey(p), g = groups.get(k) || groups.set(k, { project: projectNamed(p) || p, items: [], late: 0 }).get(k); if (isLate(x)) g.late++;
    g.items.push({ note: x.n.id, ai: x.a.id, num: x.num, text: x.only ? x.next : tidy(x.a.text), owner: x.only ? nextOwnerOf(x.a) : tidy(x.a.owner), hold: x.a.status === 'hold', next: x.only ? '' : x.next, due: fmtDue(x.due), late: isLate(x), done: done[x.a.id] ? FU.shortDay(done[x.a.id], today) : '' }); }
  const theirs = (a) => { const k = nameKey(a.name), co = tidy((c[k] || {}).company) || PD.personOf(a).co; return co ? CO.coKey(co) === b.key : b.keys.has(k); };
  const meets = [], files = new Map(), put = (f, n, small, at) => files.set(f.media, { f, n, small, at });
  for (const n of all.filter((x) => isMeeting(x) && !x.agendaOf).sort(meetingOrder)) {
    const came = meetingOf(n).attendees.filter((a) => a.at !== 'absent' && theirs(a)).map((a) => a.name), held = dayOf(meetingDate(n)) <= today && (typeOf(n).id !== 'agenda' || runLive(n));
    if (came.length && held) meets.push({ note: n.id, title: noteTitle(n), small: [n.project, FU.names(came)].filter(Boolean).join(' · '), at: meetingDate(n) });
    for (const a of keptActions(n)) if ((a.files || []).length && isNamed(a.owner, b.keys)) for (const f of a.files) put(f, n, [n.project, `${numTag(n) + itemNum(a, meetingNo(n))} ${tidy(a.text)}`].filter(Boolean).join(' · '), meetingDate(n));
  }
  for (const n of all) if (!isMeeting(n) && Array.isArray(n.blocks)) {        // an RFI or submittal they've had, and a document with their name
    const had = RL.isRecord(n) ? RL.recOf(n).moves.some((m) => isNamed(m.who, b.keys)) : !J.isOutline(n) && b.key.length > 2 && CO.coKey(n.title || '').includes(b.key);
    if (had) for (const f of n.blocks) if (f.type === 'file' && F.kindOf(f.name) !== 'audio') put(f, n, [n.project, RL.isRecord(n) ? `${RL.label(n)} ${tidy(n.title)}` : noteTitle(n)].filter(Boolean).join(' · '), n.created);
  }
  const newest = (l) => l.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)), many = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  coFiles = newest([...files.values()]);
  const sum = companySum(b);
  return { name: b.name, all: coAll, call: !IS_DESKTOP, open: sum.open, late: sum.late, groups: [...groups.values()],
    sub: [sum.projects.length && many(sum.projects.length, 'project'), sum.projects.length > 0 && sum.projects.length < 5 && sum.projects.join(', ')].filter(Boolean).join(': '),
    people: [...b.people.values()].sort((x, y) => y.open - x.open || x.name.localeCompare(y.name)), meets: newest(meets).map((m) => ({ ...m, date: numDate(m.at) })),
    files: coFiles.map((x, i) => ({ i, name: x.f.name || 'File', small: x.small, date: numDate(x.at) })) };
}
function drawCompany() {
  if (curCompany === null) return;
  const book = companyBook(), b = curCompany && book.get(CO.coKey(curCompany));
  const html = b ? CO.companyHTML(companyData(b)) : curCompany ? `<div class="pp-top"><h1>${esc(curCompany)}</h1></div><p class="pp-sub">Nobody from ${esc(curCompany)} is in your meetings.</p><div class="pp-acts"><button type="button" data-do="list">All companies</button></div>` : CO.companiesHTML([...book.values()].map(companySum));
  if (html !== coHTML) { coHTML = html; coBox.innerHTML = html; }
}
coBox.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]'), d = b && b.dataset;
  if (!b || curCompany === null) return;
  const co = () => companyNamed(curCompany);
  if (d.do === 'item') openAction(d.note, d.ai);
  else if (d.do === 'open') location.hash = '#/n/' + d.note;
  else if (d.do === 'project') goProject(d.project);
  else if (d.do === 'company') goCompany(d.name);
  else if (d.do === 'list') location.hash = '#/c';
  else if (d.do === 'find') quickSearch(curCompany);
  else if (d.do === 'who') personDialog(d.who, d.name, curCompany);
  else if (d.do === 'mail') followUp(d.who, null, false);
  else if (d.do === 'mail-all') { const x = co(); if (x) { const key = nameKey(x.name), mine = (contacts()[key] || {}).email, its = [...x.people.values()].filter((p) => p.open && p.email).map((p) => p.email); followUp({ key, name: x.name, email: mine || [...new Set(its.flatMap(FU.addresses))].join('; '), person: false, items: companyItems(x) }, null, false); } }
  else if (d.do === 'file') { const x = coFiles[+d.i]; if (x) openFile(x.f); }
  else if (d.do === 'all') { if (coAll.delete(d.id)) b.closest('.pp-c').scrollIntoView({ block: 'nearest' }); else coAll.add(d.id); drawCompany(); }
});
const companyItems = (b) => [...b.items.values()].map((x) => [pressing(x), x]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((x) => x[1]);

// ---------- a project's logs: RFIs, submittals and changes (js/records.js) ----------
// Each is a document of its project, with its own page (notes, photos, files): it syncs, is found and is restored like any other.

/** Is it you? (“You”, or your name, however it's written.) */
const isMe = (who) => { const k = nameKey(who); return k === 'you' || (!!k && isNamed(who, ownerKeys())); };
const recordWords = () => ({ today: todayISO(), isMe, me: ownerName(), fmt: fmtDue });
const recordsOf = (project) => projectDocs(project).filter(RL.isRecord);
/** The RFIs and submittals still waiting, as action items of who has them now. */
function recordItems() {
  const out = [];
  for (const n of all) if (RL.isRecord(n) && !RL.isChange(n) && RL.isOpen(n)) {
    const r = RL.recOf(n), who = RL.holder(r).who, owner = nameKey(who) === 'you' ? ownerName() : who;
    if (owner) out.push({ n, num: RL.label(n), a: { id: n.id, text: tidy(n.title) || RL.KINDS[n.type].name, owner, status: 'open', done: false, due: r.due, note: '', nextAct: '', nextDue: '', nextOwner: '', files: [] } });
  }
  return out;
}
/** Where something was raised: “OAC #14”, or the document's title. */
function cameOf(n) {
  if (RL.isRecord(n)) return RL.label(n);
  if (!isMeeting(n)) return noteTitle(n);
  const key = seriesKey(n), no = meetingNo(n);
  return key && no ? `${setupOf(key, meetingOf(n).series).code} #${no}` : noteTitle(n);
}
const recordChips = (aid) => all.filter((n) => RL.isRecord(n) && n.rec && n.rec.from && n.rec.from.ai === aid).map((n) => `<button type="button" class="ai-rec" data-rec="${esc(n.id)}" title="${esc(tidy(n.title))}">${esc(RL.label(n))}${RL.isOpen(n) ? '' : ' ✓'}</button>`).join('');
/** On its page, under the title: how it stands. A tap changes it. */
function renderRecord() {
  const box = $('#note-record');
  box.classList.toggle('is-mail', !!(cur && cur.mail)); box.classList.toggle('is-check', CK.isCheck(cur));
  if (CK.isCheck(cur)) return drawCheck(box);
  if (cur && cur.mail) { box.innerHTML = ML.mailHTML(cur.mail, mailDay); box.hidden = !box.innerHTML; return; }
  if (!cur || !RL.isRecord(cur)) { box.hidden = true; box.innerHTML = ''; return; }
  const r = RL.recOf(cur), row = (k, v) => `<div class="mt-row"><span class="mt-k">${esc(k)}</span><span class="mt-v">${v}</span></div>`, past = RL.history(r, isMe, fmtDue);
  box.innerHTML = RL.facts(cur, recordWords()).map(([k, v]) => row(k, r.from && (r.from.note || r.from.rec) && /^(Raised at|From)$/.test(k) ? `<button type="button" class="mt-all rl-from">${esc(v)} ›</button>` : `<span>${esc(v)}</span>`)).join('') +
    (past.length > 1 ? row('History', `<span class="rl-h">${past.map(esc).join('<br>')}</span>`) : '') + '<button type="button" class="mt-all rl-edit">✎ Change</button>';
  box.hidden = false;
}
$('#note-record').addEventListener('click', (e) => { if (CK.isCheck(cur)) return tapCheck(e.target.closest('button')); if (!cur || !RL.isRecord(cur)) return; if (e.target.closest('.rl-from')) openSource(RL.recOf(cur)); else recordDialog(cur); });
/** Where it came from, opened: the meeting (at the item), the RFI, the note. */
function openSource(r) {
  const n = r.from && all.find((x) => x.id === (r.from.rec || r.from.note));
  if (!n) return toast('What it came from isn’t here any more');
  if (r.from.ai && isMeeting(n) && keptActions(n).some((a) => a.id === r.from.ai)) openAction(n.id, r.from.ai); else location.hash = '#/n/' + n.id;
}
/** The line being written (or last written on) in the open document, without its bullet. */
function lineHere() {
  const b = lastFocus && blockById(lastFocus.id);
  if (!b || b.type !== 'text' || !b.text) return '';
  const at = Math.min(lastFocus.s, b.text.length), from = b.text.lastIndexOf('\n', at - 1) + 1, to = b.text.indexOf('\n', at);
  return plainLine(b.text.slice(from, to < 0 ? undefined : to).replace(/^\s*(?:[•◦▪‣·*\-–—☐☑✓]|\d+(?:\.\d+)*[.)]|[a-z][.)])\s+/i, ''));
}
/** An RFI, submittal or change, from the line you're on. */
function logLine() {
  if (!cur || J.isOutline(cur) || RL.isRecord(cur)) return;
  recordDialog(null, { project: projectOf(cur), title: lineHere().slice(0, 160), from: { note: cur.id, label: cameOf(cur) } });
}
const copyLog = (project, which) => copyTable(RL.logTable(recordsOf(project), project, which, recordWords()));
async function copyTable(t) {
  const blob = (x, type) => new Blob([x], { type });
  try {
    if (window.ClipboardItem && navigator.clipboard.write) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob(t.text, 'text/plain'), 'text/html': blob(t.html, 'text/html') })]); else await navigator.clipboard.writeText(t.text);
    toast('Copied. Paste it in Excel, Word or an email');
  } catch { toast('Could not copy'); }
}
/** One of them: changed, or (no `n`) a new one: `o` is what's known already { type, project, title, who, due, from }. */
async function recordDialog(n, o = {}) {
  const today = todayISO(), r = RL.recOf(n || { rec: { from: o.from, due: o.due } }), was = RL.holder(r), fresh = !n, project = n ? n.project : projectNamed(o.project) || tidy(o.project);
  let type = n ? n.type : RL.KINDS[o.type] ? o.type : 'rfi', res = r.done ? r.result || 'Closed' : '', state = r.state, numbered = false, dated = false;
  const people = (p) => { const out = [], seen = new Set(), add = (name, company = '') => { const k = nameKey(name); if (k && !seen.has(k) && !isMe(name)) { seen.add(k); out.push([name, company]); } }; for (const x of recordsOf(p)) for (const m of RL.recOf(x).moves) add(m.who); for (const a of projectPeople(p)) add(a.name, a.company); for (const x of projectDocs(p).filter(isMeeting).sort(meetingOrder).reverse()) for (const a of meetingOf(x).attendees) add(a.name, a.company); return out.slice(0, 12); };
  const where = (d) => tidy(d.querySelector('[name="project"]') ? d.querySelector('[name="project"]').value : project);
  const day = (name, label, v, more = '') => `<label class="rl-f1"><span class="own-l">${label}</span><input type="date" name="${name}" class="info-input" value="${esc(v)}">${more}</label>`;
  const dlg = await dialog({
    title: n ? RL.label(n) : 'New', cls: 'owner-dlg rl-dlg',
    body: `${fresh ? `<div class="rl-kinds" role="group" aria-label="What is it">${Object.entries(RL.KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" aria-pressed="${k === type}">${v.name}</button>`).join('')}</div>` : ''}
      ${fresh && !project ? `<label class="own-l" for="rl-project">Project</label><input id="rl-project" name="project" class="info-input" autocomplete="off" inputmode="text" placeholder="Which project?"><div class="rp-chips rl-projs">${allProjects().slice(0, 8).map((p) => `<button type="button" class="rp-chip" data-p="${esc(p)}">${esc(p)}</button>`).join('')}</div>` : ''}
      <label class="own-l" for="rl-title">What it’s about</label><input id="rl-title" name="title" class="info-input" value="${esc(n ? n.title : o.title || '')}" autocomplete="off" inputmode="text" maxlength="200">
      <div class="rl-two"><label class="rl-f1"><span class="own-l">Number</span><input name="no" class="info-input" value="${esc(r.no)}" autocomplete="off" inputmode="text" maxlength="20"></label>
        <label class="rl-f1" data-for="asks"><span class="own-l rl-refl"></span><input name="ref" class="info-input" value="${esc(r.ref)}" autocomplete="off" inputmode="text" maxlength="60"></label>
        <label class="rl-f1" data-for="change"><span class="own-l">Price</span><input name="price" class="info-input" value="${r.price === null ? '' : esc(RL.money(r.price))}" placeholder="No price yet" autocomplete="off" inputmode="text"></label></div>
      <div data-for="asks"><label class="own-l" for="rl-who">Who has it now</label><input id="rl-who" name="who" class="info-input" value="${esc(n ? was.who : o.who || '')}" placeholder="e.g. the architect" autocomplete="off" inputmode="text"><div class="rp-chips rl-who"></div>
        <div class="rl-two">${day('since', 'Since', n && was.at ? was.at : today)}${day('due', 'Answer due', r.due, '')}</div><div class="rp-chips rl-in">${[7, 10, 14].map((k) => `<button type="button" class="rp-chip" data-in="${k}">${k} days</button>`).join('')}</div>
        <span class="own-l">When the answer is in</span><div class="rp-chips rl-res"></div></div>
      <div data-for="change"><div class="rl-two">${day('asked', 'Asked', r.asked || today)}<span class="rl-f1"></span></div><span class="own-l">Is it decided?</span><div class="rp-chips rl-state"><button type="button" class="rp-chip" data-state="approved">✓ Approved</button><button type="button" class="rp-chip" data-state="declined">Not going ahead</button></div></div>
      <div class="rl-on" hidden>${day('on', 'On', r.done || r.decided || today)}</div>
      <label class="own-l" for="rl-from">Where it came up <i>optional</i></label><input id="rl-from" name="from" class="info-input" value="${esc(r.from ? r.from.label : '')}" placeholder="e.g. OAC #14" autocomplete="off" inputmode="text" maxlength="120">
      ${n && r.moves.length > 1 ? `<span class="own-l">History</span><p class="rl-h">${RL.history(r, isMe, fmtDue).map(esc).join('<br>')}</p>` : ''}
      <p class="own-n" role="status"></p>
      <div class="rl-more"><button value="page">${n ? 'Its page: notes, photos, files ›' : 'Save, and open its page ›'}</button>${n && !RL.isChange(n) ? '<button value="change">＋ A change from this</button>' : ''}${n ? '<button value="delete" class="danger" formnovalidate>Delete</button>' : ''}</div>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: n ? 'Save' : 'Add', value: 'ok', primary: true }],
    onOpen: (d) => {
      const f = d.querySelector('form'), q = (x) => d.querySelector(x), el_ = (k) => f.elements.namedItem(k), say = (t, at) => { q('.own-n').textContent = t; q('.own-n').scrollIntoView({ block: 'nearest' }); if (at) at.focus(); };
      const chips = () => { q('.rl-who').innerHTML = ['You', ...people(where(d)).map(([name]) => name)].map((x) => `<button type="button" class="rp-chip${nameKey(x) === nameKey(el_('who').value) || (x === 'You' && isMe(el_('who').value)) ? ' on' : ''}" data-who="${esc(x)}">${esc(x)}</button>`).join(''); };
      const number = () => { if (fresh && !numbered) el_('no').value = type === 'change' ? '' : RL.nextNo(where(d) ? recordsOf(where(d)) : [], type); };
      const show = () => {
        const v = RL.KINDS[type], ch = type === 'change';
        if (fresh) q('h2').textContent = `New ${type === 'rfi' ? 'RFI' : v.name.toLowerCase()}${project ? `, ${project}` : ''}`;
        for (const x of d.querySelectorAll('[data-for]')) x.hidden = (x.dataset.for === 'change') !== ch;
        for (const x of d.querySelectorAll('[data-kind]')) x.setAttribute('aria-pressed', String(x.dataset.kind === type));
        el_('title').placeholder = v.eg; el_('no').placeholder = ch ? 'Optional' : '';
        if (!ch) { q('.rl-refl').textContent = v.ref; el_('ref').placeholder = v.refEg; }
        q('.rl-res').innerHTML = [...(v.done || []), ...(type === 'submittal' ? [RL.AGAIN] : [])].map((x) => `<button type="button" class="rp-chip${res === x ? ' on' : ''}" data-res="${esc(x)}" aria-pressed="${res === x}">${esc(x)}</button>`).join('');
        for (const x of d.querySelectorAll('[data-state]')) { x.classList.toggle('on', x.dataset.state === state); x.setAttribute('aria-pressed', String(x.dataset.state === state)); }
        q('.rl-on').hidden = ch ? !state : !res || res === RL.AGAIN;
      };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button[type="button"]'); if (!b) return;
        const x = b.dataset;
        if (x.kind) { type = x.kind; res = ''; state = ''; show(); number(); }
        else if (x.p) { el_('project').value = x.p; number(); chips(); }
        else if (x.who) { el_('who').value = x.who === 'You' ? ownerName() || 'You' : x.who; if (!dated) el_('since').value = n && nameKey(el_('who').value) === nameKey(was.who) ? was.at || today : today; chips(); }
        else if (x.in) { const from = RL.recOf({ rec: { asked: el_('since').value } }).asked || today; el_('due').value = plusDays(from, +x.in); }
        else if (x.res) { const back = res === RL.AGAIN; res = res === x.res ? '' : x.res; if (res === RL.AGAIN) { el_('who').value = ''; if (!dated) el_('since').value = today; chips(); say('Who has it now?', el_('who')); } else if (back) { el_('who').value = was.who; chips(); } show(); }
        else if (x.state) { state = state === x.state ? '' : x.state; show(); }
      });
      d.addEventListener('input', (e) => { const k = e.target.name; if (k === 'no') numbered = true; if (k === 'since') dated = true; if (k === 'project') number(); if (k === 'who') { if (!dated) el_('since').value = nameKey(el_('who').value) === nameKey(was.who) ? was.at || today : today; chips(); } });
      d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); q('button[value="ok"]').click(); } });
      f.addEventListener('submit', (e) => {
        const v = e.submitter && e.submitter.value; if (!v || v === 'cancel' || v === 'delete') return;
        const stop = (t, at) => { e.preventDefault(); e.stopImmediatePropagation(); say(t, at); }, no = tidy(el_('no').value), p = where(d);
        if (!p) return stop('Which project is it for?', el_('project'));
        if (!tidy(el_('title').value)) return stop('What is it about?', el_('title'));
        const same = no && recordsOf(p).find((x) => x !== n && x.type === type && RL.recOf(x).no.toLowerCase() === no.toLowerCase());
        if (same) return stop(`There’s ${type === 'rfi' ? 'an' : 'a'} ${RL.label(same)} already: ${tidy(same.title)}.`, el_('no'));
        if (type === 'change' && Number.isNaN(RL.readPrice(el_('price').value))) return stop('The price isn’t a number. Leave it empty if there isn’t one yet.', el_('price'));
        if (res === RL.AGAIN && !tidy(el_('who').value)) return stop('Who has it now?', el_('who'));
      }, true);
      show(); number(); chips();
      if (fresh && !(o.title || '')) el_('title').focus(); else q('button.primary').focus();
    },
  });
  const v = dlg.value;
  if (v === 'delete') return deleteRecord(n);
  if (!['ok', 'page', 'change'].includes(v) || (n && !all.includes(n))) return;
  const g = (k) => { const x = dlg.form.elements.namedItem(k); return x ? tidy(x.value) : ''; }, day_ = (k, or = '') => (isISODay(g(k)) ? g(k) : or), p = n ? n.project : rememberProject(project || g('project'));
  const label = g('from'), from = label ? { ...(r.from && r.from.label === label ? r.from : { note: '', ai: '', rec: '', ...(r.from && r.from.note ? r.from : {}) }), label } : null, base = { no: g('no'), from };
  let rec;
  if (type === 'change') { const price = RL.readPrice(g('price')); rec = { ...base, price, asked: day_('asked', today), state, decided: state ? day_('on', today) : '' }; }
  else {
    const who = g('who'), at = day_('since', today), moves = r.moves.map((m) => ({ ...m })), last = moves[moves.length - 1], again = res === RL.AGAIN, closed = !!res && !again;
    if (!last ? who : nameKey(who) !== nameKey(last.who) || again) moves.push({ id: uid('m'), who, at: last && at < last.at ? last.at : at, ...(again ? { note: RL.AGAIN } : {}) });
    else if (last) Object.assign(last, { at, who });
    rec = { ...base, ref: g('ref'), due: day_('due'), moves, done: closed ? day_('on', today) : '', result: closed ? res : '' };
  }
  const was_ = n ? JSON.stringify([n.title, n.rec]) : '', title = g('title');
  let it = n;
  if (!n) {
    it = { ...newNote(type), title, project: p, rec };
    delete it.folder;
    all.unshift(it);
  } else if (was_ !== JSON.stringify([title, rec])) {
    if (n === cur) pushUndo();
    n.title = title; n.rec = rec; n.updated = now();
  }
  keepRecord(it);
  if (v === 'page') { location.hash = '#/n/' + it.id; return; }
  if (v === 'change') return recordDialog(null, { type: 'change', project: p, title: it.title, from: { rec: it.id, label: RL.label(it) } });
  if (!n && rosterKey(curProject) !== rosterKey(p)) toast(`${RL.KINDS[type].name}${rec.no ? ' ' + rec.no : ''} is in ${p}’s log`, 'See the log', () => goProject(p));
}
/** Saved, and shown wherever it's shown. */
function keepRecord(n) {
  noteStore.put(JSON.parse(JSON.stringify(n))).catch((e) => toast('Could not save: ' + e.message));
  if (n === cur) { $('#note-title').value = cur.title || ''; renderInfo(); } else if (cur && isMeeting(cur)) renderActions();
  renderList();
  if (cur && J.isJournal(cur)) drawMine();
  syncSoon();
}
async function deleteRecord(n) {
  if (!(await confirmBox(`Delete “${noteTitle(n)}”?`)) || !all.includes(n)) return;
  const open = n === cur;
  if (open) { clearTimeout(saveT); saveT = null; }
  all = all.filter((x) => x !== n);
  await noteStore.delete(n.id);
  if (open) backToProject(n.project); else { renderList(); if (cur && isMeeting(cur)) renderActions(); if (cur && J.isJournal(cur)) drawMine(); }
  toast(`${RL.label(n)} deleted`, 'Undo', async () => { all.push(n); keepRecord(n); });
}
/** A project's documents (an agenda kept as it was isn't one), and the page with its name. */
const projectDocs = (name, k = rosterKey(name)) => all.filter((n) => !n.agendaOf && !J.isJournal(n) && (rosterKey(n.project) === k || (J.isPage(n) && rosterKey(n.title) === k)));
const numDate = (iso) => fmtDue(dayOf(iso));
const fromWhere = (n) => (J.isJournal(n) ? 'From ' + (n.day === todayISO() ? 'Today' : J.dayDate(n.day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })) : `On ${noteTitle(n)}`);

/** Its next meeting: an agenda for today or later; or the day its last meeting set, with no agenda yet; or an agenda with no day. */
function projectNext(meets) {
  const today = todayISO(), out = [], agenda = (n) => typeOf(n).id === 'agenda', k = (c) => `${c} open item${c === 1 ? '' : 's'} to review`;
  const info = (at, where, c) => [at && new Date(at).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }), where, c && k(c)].filter(Boolean).join(' · ');
  const of = (n) => ({ n, at: meetingOf(n).when, id: n.id, title: noteTitle(n), label: agenda(n) ? 'Open agenda' : 'Open minutes', info: info(meetingOf(n).when, meetingOf(n).location, openActions(n)) || 'No day yet' });
  for (const n of meets) { const w = meetingOf(n).when; if (w && (agenda(n) ? dayOf(w) >= today : Date.parse(w) > Date.now())) out.push(of(n)); }
  const lasts = [...new Set(meets.map(seriesKey))].map((key) => ({ key, last: seriesMeetings(key).pop() })).filter((x) => x.last && !out.some((o) => seriesKey(o.n) === x.key));
  for (const { key, last } of lasts) {
    const own = meetingOf(last).next, nx = own && Date.parse(own) > Date.now() ? own : usualNext(key, seriesMeetings(key));
    if (!agenda(last) && nx) out.push({ at: nx, key, from: last.id, title: nextTitle(last, nextNumber(key)), label: '＋ Start agenda', info: info(nx, setupOf(key, '').where || meetingOf(last).location, openActions(last)) });
  }
  if (out.length) return out.sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  const latest = lasts.map((x) => x.last).sort((a, b) => (meetingDate(a) < meetingDate(b) ? 1 : -1)), undated = latest.find((n) => agenda(n) && !meetingOf(n).when);
  if (undated) return of(undated);
  return latest.length ? { none: true, from: latest[0].id, title: 'No next meeting set', label: '＋ Next meeting', info: `The last one was ${noteTitle(latest[0])}, ${numDate(meetingDate(latest[0]))}` } : null;
}
/** The event of the meeting at the top of a project's page. */
function nextCard(x) { const n = x.n || all.find((y) => y.id === x.from); return x.n ? meetingEvent(n) : { ...nextEvent(n), at: x.at }; }
/** Who's on it: its people, and anyone else with open items on it; those with the most first. `meets`: to say which kinds of meetings they're in. */
function projectPersons(name, items, meets = []) {
  const at = new Map();
  for (const n of meets) { const su = setupOf(seriesKey(n), meetingOf(n).series || noteTitle(n)); for (const a of meetingOf(n).attendees) { const x = nameKey(a.name); (at.get(x) || at.set(x, new Set()).get(x)).add(su.code); } }
  const inAt = (keys) => [...new Set([...keys].flatMap((x) => [...(at.get(x) || [])]))].sort().slice(0, 4);
  const k = rosterKey(name), me = ownerKeys(), used = new Set(), late = (l) => l.filter(isLate).length;
  const owing = waitingOn(true).map((p) => ({ ...p, items: p.items.filter((x) => rosterKey(x.n.project) === k) })).filter((p) => p.items.length);
  const mine = me.size ? itemsFor(me, items).filter((x) => x.a.status !== 'closed') : [], who = (p) => ({ key: p.key, name: p.name, company: p.company, open: p.items.length, late: late(p.items), owes: true, at: inAt(p.keys) });
  const out = [];
  for (const a of projectPeople(name)) {
    const ak = nameKey(a.name), p = owing.find((x) => x.keys.has(ak)), id = p ? p.key : me.has(ak) ? '·me' : ak;
    if (used.has(id)) continue;
    used.add(id);
    out.push(p ? { ...who(p), on: PD.personOf(a), company: a.company || p.company } : me.has(ak) ? { on: PD.personOf(a), key: ak, name: a.name, company: a.company, you: true, open: mine.length, late: late(mine), at: inAt([ak]) } : { on: PD.personOf(a), key: ak, name: a.name, company: a.company, open: 0, late: 0, at: inAt([ak]) });
  }
  for (const p of owing) if (!used.has(p.key)) out.push(who(p));
  return out.sort((a, b) => b.open - a.open);
}
let projDecided = [], projDelays = [], projTab = '', projTabOf = '';
/** When a line's photo was taken, as the other dates are written. */
const photoAt = (p) => { const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(p.at), d = m && new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]); return d && !isNaN(d) ? d.toISOString() : ''; };
const STAMPED = / – recording \d{4}-\d\d-\d\d (\d\d)\.(\d\d)/;          // how a recording's file is named (js/record.js)
/** Everything on a project's page (js/project.js draws it). */
function projectData(name) {
  const k = rosterKey(name), docs = projectDocs(name), meets = docs.filter(isMeeting), filed = PR.filedLines(all, name), me = ownerKeys();
  const newest = (l) => l.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const items = standingItems().filter((x) => x.a.status !== 'closed' && rosterKey(x.n.project) === k).map((x) => ({ ...x, due: x.a.due })).map((x) => [pressing(x), x]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((x) => x[1]);
  const several = new Set(items.map((x) => seriesKey(x.n))).size > 1, dayIn = (n) => (J.isJournal(n) ? n.day + 'T12:00:00' : n.updated || n.created);
  const next = projectNext(meets), many = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
  const photos = [], files = [], recs = [];
  for (const n of docs) for (const b of n.blocks || []) {
    if (b.type === 'photo') photos.push({ b, n, at: b.taken || b.added || n.created });
    else if (b.type === 'file' && F.kindOf(b.name) === 'audio') {
      const t = STAMPED.exec(b.name || ''), at = t ? new Date(2000, 0, 1, +t[1], +t[2]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
      recs.push({ id: b.media, note: n.id, title: t ? noteTitle(n) : b.name.replace(/\.[a-z0-9]{1,5}$/i, ''), small: [t ? at : fromWhere(n), b.ms && `${clock(b.ms)} long`].filter(Boolean).join(' · '), at: n.created });
    } else if (b.type === 'file') files.push({ f: b, n, small: fromWhere(n), at: n.created });
  }
  for (const p of filed.photos) photos.push({ b: { ...p, media: p.id, name: fromWhere(p.note) }, n: p.note, line: p.item.id, at: photoAt(p) || dayIn(p.note) });
  for (const n of docs) if (J.isPage(n)) for (const p of J.photosOn(n)) photos.push({ b: { ...p, media: p.id, name: noteTitle(n) }, n, line: p.item, at: photoAt(p) || n.created });
  // what's attached to an action item goes with it from meeting to meeting: shown once, where it is now
  const att = new Map();
  for (const n of [...meets].sort(meetingOrder)) for (const a of keptActions(n)) for (const f of a.files || []) att.set(f.media, { f, n, small: `${numTag(n) + itemNum(a, meetingNo(n))} · ${noteTitle(n)}`, at: meetingDate(n) });
  files.push(...att.values());
  for (const s of filed.sounds) {
    const long = / · (\d+(?::\d\d)+)$/.exec(s.name);
    recs.push({ id: s.id, note: s.note.id, line: s.item.id, title: (long ? s.name.slice(0, long.index) : s.name) || 'Recording', small: [fromWhere(s.note), long && `${long[1]} long`].filter(Boolean).join(' · '), at: dayIn(s.note) });
  }
  projPhotos = newest(photos); projFiles = newest(files);
  const pics = (n) => n.blocks.filter((b) => b.type === 'photo').length, dated = (l) => newest(l).map((x) => ({ ...x, date: numDate(x.at) }));
  const notes = [...docs.filter((n) => !isMeeting(n) && !RL.isRecord(n) && !J.isPage(n) && !n.mail && !CK.isCheck(n)).map((n) => ({ note: n.id, title: noteTitle(n), small: [typeOf(n).label, pics(n) && many(pics(n), 'photo')].filter(Boolean).join(' · '), at: n.created })),
    ...filed.lines.map((l) => ({ note: l.note.id, line: l.item.id, title: lineText(l.text), done: l.done, small: fromWhere(l.note), at: dayIn(l.note) }))];
  const came = (n) => { const p = meetingOf(n).attendees, m = p.filter((a) => a.at); return m.length ? `${m.filter((a) => a.at !== 'absent').length} attended` : p.length ? many(p.length, 'person').replace('persons', 'people') : ''; };
  const held = (n) => { const c = openActions(n); return { note: n.id, title: noteTitle(n), small: [typeOf(n).id === 'agenda' ? 'Agenda' : 'Minutes', came(n), typeOf(n).id === 'agenda' && c && `${c} open`, sentOn(n) && `sent ${fmtDue(sentOn(n))}`].filter(Boolean).join(' · '), at: meetingDate(n), copy: (agendaCopyOf(n) || {}).id || '' }; };
  // each kind of meeting: when it's next, what's open, and its meetings, the latest first
  const kinds = !meets.length ? [] : meetingRows().filter((x) => rosterKey(x.project) === k).map((x) => {
    const list = x.key.startsWith('n:') ? [x.held || x.nx.n] : seriesMeetings(x.key);
    return { key: x.key, on: projKinds.has(x.key), name: x.name, ext: x.ext, code: x.code, open: x.open, late: x.late, count: list.length, next: x.next.day || (x.nx && x.nx.no) ? `next is ${x.next.text}` : x.old ? `last held ${sayDay(x.was)}` : 'next date not set',
      meets: [...list].reverse().filter((n) => !next || n.id !== next.id).map(held).map((m) => ({ ...m, date: numDate(m.at) })) };
  });
  const series = new Set(meets.map(seriesKey)).size, last = [...docs.map((n) => n.updated || n.created), ...filed.lines.map((l) => dayIn(l.note))].sort().pop();
  const people = projectPersons(name, items, kinds.length > 1 ? meets : []), book = contacts();
  for (const p of people) { const x = p.on || PD.split(p.company); p.role = x.role; p.company = tidy((book[p.key] || {}).company) || x.co; }
  const count = docs.length + filed.lines.length, plain = docs.filter((n) => !RL.isRecord(n)).length;
  return {
    logs: count ? [...RL.cards(docs.filter(RL.isRecord), { all: projAll, ...recordWords() })] : [], said: count ? [DC.card(projDecided = decisionsOf(name), { all: projAll.has('decisions'), fmt: fmtDue }), DL.card(projDelays = delaysOf(name), { all: projAll.has('delays'), fmt: fmtDue })] : [],
    name, all: projAll, next: next && next.at ? { ...next, brief: next.key || (next.n ? seriesKey(next.n) || 'n:' + next.n.id : ''), cal: calState(nextCard(next).uid, next.at) || 'off' } : next, hasMeetings: meets.length > 0, bare: !count && projectBare(name), left: leftOut(name).length, late: items.filter(isLate).length,
    sub: count ? [last && `Last activity ${numDate(last)}`, series && many(series, 'meeting series').replace('seriess', 'series'), plain && many(plain, 'document')].filter(Boolean).join(' · ')
      : 'Nothing here yet. Start a note here, or pick this project in a document’s info (tap its type or date).',
    items: items.map((x) => { const names = partiesOf(noBrackets(x.a.owner)); return { note: x.n.id, ai: x.a.id, num: x.num, text: x.a.text.trim(), owner: tidy(x.a.owner) || 'Nobody yet', you: names.length > 0 && names.every((p) => me.has(nameKey(p))), hold: x.a.status === 'hold',
      where: several ? tidy(meetingOf(x.n).series) || noteTitle(x.n) : '', next: pendingNext(x.n, x.a), due: fmtDue(x.due), late: isLate(x) }; }),
    photoCount: photos.length, photos: projPhotos.slice(0, projAll.has('photos') ? photoMax : 4).map((p, i) => ({ i, media: p.b.media, desc: p.b.desc || (p.line && lineText(wordsFor(((p.n.items || []).find((x) => x.id === p.line) || {}).text || '', name).text)) || '' })),
    checks: count ? CK.card(docs.filter(CK.isCheck).sort((p, q) => (q.created > p.created ? 1 : -1)).map((n) => ({ note: n.id, title: noteTitle(n), items: CK.checkOf(n).items, date: numDate(n.created) })), projAll.has('checks')) : '',
    pages: count && dated(docs.filter(J.isPage).map((n) => ({ note: n.id, title: noteTitle(n), small: clip(J.journalLines(n).map((l) => lineText(l.trim().replace(/^- /, ''))).filter(FS.notFact).join(' · ').replace(/\[\[|\]\]/g, ''), 90) || 'Nothing written yet', at: n.updated || n.created }))), notes: dated(notes), canDrop: F.IN_PROGRAM,
    mails: dated(docs.filter((n) => n.mail).map((n) => { const k = n.blocks.filter((b) => b.type === 'file' || b.type === 'photo').length; return { note: n.id, title: noteTitle(n), small: [mailFrom(n), k && many(k, 'file')].filter(Boolean).join(' · '), at: n.created }; })), recordings: dated(recs), kinds, people, companies: [...new Map(people.filter((p) => !p.you && p.company).sort((a, b) => b.company.length - a.company.length).map((p) => [CO.coKey(p.company), p.company])).values()].sort((a, b) => a.localeCompare(b)),
    files: projFiles.map((x, i) => ({ i, name: x.f.name || 'File', small: x.small, date: numDate(x.at) })),
  };
}
function drawProject() {
  if (!curProject) return;
  if (projTabOf !== curProject) { projTabOf = curProject; projTab = ''; }
  const site = LK.look() === 'site', d = projectData(curProject), asks = site ? projectDocs(curProject).filter((n) => RL.isRecord(n) && !RL.isChange(n) && RL.isOpen(n)) : [];
  if (!site) projTab = '';
  else Object.assign(d, { tab: projTab, nums: { late: d.late, open: d.items.length, asks: asks.length, asksLate: asks.some((n) => RL.isLate(n, J.dayKey())), days: projDelays.reduce((s, x) => s + (x.days || 0), 0) } });
  const html = PR.projectHTML(d);
  if (html === projHTML) return;                  // as it was: what's playing, and where you are, stay
  const f = document.activeElement, was = f && projBox.contains(f) && f.dataset.do;
  projHTML = html;
  projBox.innerHTML = html;
  titleBlock();
  const only = PR.tabCards(projTab);
  if (only) { for (const c of $$('.pp-c[data-card]', projBox)) c.hidden = !only.includes(c.dataset.card); for (const x of $$('.pp-next, .pp-nums, .pp-left', projBox)) x.hidden = true; $('.pp-grid', projBox).classList.add('one'); }
  for (const [id, p] of projPlayers) { const li = $(`[data-sound="${CSS.escape(id)}"]`, projBox); if (li) showPlayer(li, p); else { p.pause(); projPlayers.delete(id); } }
  projectThumbs();
  if (was) { const again = $(`[data-do="${CSS.escape(was)}"]`, projBox); if (again) again.focus({ preventScroll: true }); }
}
/** The photos' pictures (`id`: just that one, which has come from another device). */
function projectThumbs(id = '') {
  for (const img of $$('img[data-media]', projBox)) if (!id || img.dataset.media === id) media.load(img.dataset.media).then(ensureThumb).then(() => { img.src = media.thumbUrl(img.dataset.media) || ''; }).catch(() => {});
}
/** ▶ by a recording: its player, under its name, playing. */
async function playProject(li) {
  const id = li.dataset.sound, p = projPlayers.get(id);
  if (p) { if (p.paused) p.play().catch(() => {}); else p.pause(); return; }
  const a = el('<audio controls playsinline preload="metadata"></audio>');
  projPlayers.set(id, a);
  const url = await soundURL(id).catch(() => null);
  if (projPlayers.get(id) !== a) return;
  if (!url) { projPlayers.delete(id); toast('This recording isn’t on this device yet: it comes when it has synced.'); return; }
  a.src = url;
  for (const e of ['play', 'pause', 'ended']) a.addEventListener(e, () => playSign(id));
  a.addEventListener('play', () => { for (const x of projPlayers.values()) if (x !== a) x.pause(); });
  const at = $(`[data-sound="${CSS.escape(id)}"]`, projBox);
  if (at) showPlayer(at, a);
  a.play().catch(() => {});              // (an iPhone may want a tap on the player itself)
}
function showPlayer(li, a) { li.append(a); if (SD.saidIn(all, li.dataset.sound)) li.append(SD.saidBox(li.dataset.sound)); playSign(li.dataset.sound); }
function playSign(id) {
  const b = $(`[data-sound="${CSS.escape(id)}"] .pp-play`, projBox), p = projPlayers.get(id), on = !!p && !p.paused && !p.ended;
  if (b) { b.textContent = on ? '❚❚' : '▶'; b.classList.toggle('on', on); b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/^\w+/, on ? 'Pause' : 'Play')); }
}
/** A new note of a project, open. */
async function projectNote(project, title) {
  await createNote('note', { title, project: rememberProject(project), created: now() });
  return cur;
}
/** 📷: photos onto the project's photo note of the day (made with the first ones). */
async function projectAddPhotos(project) {
  const files = await pickPhotos();
  if (!files.length) return;
  const title = `Photos, ${new Date().toLocaleDateString([], { dateStyle: 'medium' })}`, n = projectDocs(project).find((x) => x.type === 'note' && x.title === title);
  if (n) { openNote(n.id); location.hash = '#/n/' + n.id; } else await projectNote(project, title);
  await addPhotos(files);
}
function projectPhoto(i) {
  const list = projPhotos.map((p) => p.b), of = new Map(projPhotos.map((p) => [p.b, p]));
  openViewer({ list: () => list, index: i, onShare: (file) => shareFile(file), onOpen: (b) => { const p = of.get(b); if (p.line) openAt(p.n.id, { item: p.line }); else showBlock(p.n, b); } });
}
/** A document, at one of its photos or files. */
function showBlock(n, b) {
  if (!n || !all.includes(n)) return;
  openNote(n.id);
  location.hash = '#/n/' + n.id;
  requestAnimationFrame(() => requestAnimationFrame(() => { const x = $(`#blocks > .blk[data-id="${CSS.escape(b.id)}"]`); if (x) x.scrollIntoView({ block: 'center' }); }));
}
/** The project's directory: who's on it, changed in place (`open`: the one to start with, by name). Phone, email and other names are kept with the contacts. */
async function peopleDialog(project, open = '') {
  const book = contacts(), me = ownerKeys(), at = (name) => { const k = nameKey(name); return book[k] ? k : Object.keys(book).find((x) => alsoKeys(book[x]).includes(k)) || k; }, blank = () => ({ name: '', role: '', co: '', phone: '', email: '', also: '', was: [], from: null, isNew: true });
  const full = (a) => { const x = PD.personOf(a), c = book[at(a.name)] || {}; return { ...x, co: x.co || tidy(c.company), phone: c.phone || '', email: c.email || '', also: c.also || '' }; };
  const list = projectPeople(project).map((a) => ({ ...full(a), was: a.was || [], from: { ...full(a), key: personKey(a) } })), isYou = (p) => me.has(nameKey(p.name));
  // who else there is: at its meetings or with something to do here (offered), and anyone in the notebook (found by name)
  const known = new Map(), near = new Map(), put = (m, a) => { const k = nameKey(a && a.name); if (k && !NOBODY.test(k) && !m.has(k)) m.set(k, full(a)); };
  for (const n of projectDocs(project).filter(isMeeting).sort(meetingOrder).reverse()) for (const a of meetingOf(n).attendees) put(near, a);
  for (const p of waitingOn(true)) if (p.items.some((x) => rosterKey(x.n.project) === rosterKey(project))) put(near, { name: p.name, company: p.company });
  for (const a of near.values()) known.set(nameKey(a.name), a);
  for (const e of Object.values(loadRosters() || {})) if (e && Array.isArray(e.people)) for (const a of e.people) put(known, a);
  for (const c of Object.values(book)) put(known, { name: c.name, company: c.company || '' });
  const rest = () => [...near.values()].filter((a) => !list.some((p) => [p.name, ...String(p.also).split(/[,;]/), ...(p.from ? [p.from.name] : [])].some((x) => nameKey(x) === nameKey(a.name)))).slice(0, 12);
  const cos = [...new Map([...[...known.values()].map((a) => a.co), ...list.map((p) => p.co)].map(tidy).filter(Boolean).map((x) => [x.toLowerCase(), x])).values()].sort((a, b) => a.localeCompare(b));
  let on = open ? list.findIndex((p) => nameKey(p.name) === nameKey(open)) : -1;
  const r = await dialog({
    title: 'Project directory', cls: 'owner-dlg pd-dlg',
    body: `<p class="pd-sub">${esc(project)}<span></span></p><ul class="pd-l" role="list"></ul><button type="button" class="pd-add" data-pd="add">＋ Add someone</button><div class="pd-near"></div>
      <p class="dlg-hint">To add a whole list, copy it from Excel or an email, tap ＋ Add someone, and paste it in the name box. They’re offered as attendees at this project’s meetings.</p>
      <datalist id="pd-names">${[...known.values()].map((a) => `<option value="${esc(a.name)}">`).join('')}</datalist><datalist id="pd-cos">${cos.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`,
    buttons: [{ label: '⧉ Copy', value: 'copy' }, { label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const ul = d.querySelector('.pd-l'), near_ = d.querySelector('.pd-near'), f = d.querySelector('form'), box = () => ul.querySelector('.pd-e');
      const draw = (focus = '') => {
        ul.innerHTML = PD.rows(list, on, isYou); const k = list.filter((p) => tidy(p.name)).length, more = rest();
        d.querySelector('.pd-sub span').textContent = k ? ` · ${k === 1 ? '1 person' : `${k} people`}` : ''; d.querySelector('button[value="copy"]').hidden = !k;
        near_.innerHTML = more.length ? `<span class="own-l">Also in this project’s meetings and items</span><div class="rp-chips">${more.map((a) => `<button type="button" class="rp-chip" data-near="${esc(nameKey(a.name))}">＋ ${esc(a.name)}</button>`).join('')}</div>` : '';
        const x = focus && ul.querySelector(`[data-k="${focus}"]`); if (x) x.focus();
      };
      // the one that's open is put away (what has no name isn't kept); false: its email address isn't one
      const shut = () => { const p = list[on]; if (!p) return true; if (tidy(p.email) && !FU.isEmail(p.email)) { const x = box(); x.querySelector('.kd-err').textContent = 'That doesn’t look like an email address.'; x.querySelector('[data-k="email"]').focus(); return false; } delete p.isNew; if (!tidy(p.name)) { if (p.from) p.name = p.from.name; else list.splice(on, 1); } on = -1; return true; };
      const join = (p) => { const i = list.findIndex((x) => x !== list[on] && nameKey(x.name) === nameKey(p.name)); if (i < 0) list.push({ ...blank(), ...p, isNew: undefined }); else for (const k of ['role', 'co', 'phone', 'email']) if (p[k]) list[i][k] = p[k]; };
      const fill = (p) => { const a = known.get(nameKey(p.name)); if (a && !p.from && !['role', 'co', 'phone', 'email', 'also'].some((k) => tidy(p[k]))) { Object.assign(p, { ...a, name: p.name }); for (const k of ['role', 'co', 'phone', 'email', 'also']) box().querySelector(`[data-k="${k}"]`).value = p[k]; } };
      d.addEventListener('input', (e) => { const k = e.target.dataset.k, p = list[on]; if (!k || !p) return; p[k] = e.target.value; box().querySelector('.kd-err').textContent = ''; if (k === 'name' && e.inputType !== 'insertText' && e.inputType !== 'deleteContentBackward') fill(p); });
      d.addEventListener('change', (e) => { if (e.target.dataset.k === 'name' && list[on]) fill(list[on]); });
      d.addEventListener('paste', (e) => {
        const t = e.target.dataset && e.target.dataset.k === 'name' && e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (!/[\n\t]/.test(t.trim())) return;
        const got = PD.parse(t); if (!got.length) return;
        e.preventDefault();
        if (got.length === 1 && !tidy(list[on].name)) { Object.assign(list[on], { ...got[0] }); return draw('name'); }
        if (!shut()) return;
        got.forEach(join); draw(); toast(`${got.length} people from what you pasted. Save keeps them`);
      });
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pd], [data-near]'); if (!b) return;
        const li = b.closest('li'), to = li && list[+li.dataset.i], what = b.dataset.pd;
        if (what === 'off') { const p = list[on]; on = -1; list.splice(list.indexOf(p), 1); return draw(); }
        if (b.dataset.near) { const p = near.get(b.dataset.near); if (shut()) { join(p); draw(); } return; }
        if (!shut()) return;
        if (what === 'add') { list.push(blank()); on = list.length - 1; draw('name'); box().scrollIntoView({ block: 'nearest' }); }
        else if (what === 'open') { on = list.indexOf(to); draw(); const x = box(); if (IS_DESKTOP) x.querySelector(`[data-k="${to.role ? 'name' : 'role'}"]`).focus(); x.scrollIntoView({ block: 'nearest' }); }
        else draw();
      });
      d.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.isComposing || !e.target.dataset.k) return; e.preventDefault(); const was = list[on]; if (shut()) { draw(); if (was && !was.from && list.includes(was)) ul.parentElement.querySelector('.pd-add').focus(); } });
      f.addEventListener('submit', (e) => { const v = e.submitter && e.submitter.value; if (v === 'cancel') return; if (!shut()) { e.preventDefault(); e.stopImmediatePropagation(); } else if (v === 'copy') { e.preventDefault(); e.stopImmediatePropagation(); draw(); copyTable(PD.table(list, project)); } }, true);
      draw(); const x = box(); if (x) x.scrollIntoView({ block: 'nearest' });
    },
  });
  if (r.value !== 'ok') return;
  const all_ = loadRosters() || {}, c = contacts(), people = [], had = JSON.stringify(c);
  for (const p of list) {
    for (const k of ['name', 'role', 'co', 'phone', 'email', 'also']) p[k] = tidy(p[k]);
    const a = { name: p.name, company: PD.label(p.role, p.co), role: p.role, co: p.co }, f = p.from, was = [...new Set([...p.was, ...(f && f.key !== personKey(a) ? [f.key] : [])])].filter((x) => x !== personKey(a));
    if (people.some((b) => personKey(b) === personKey(a))) continue;
    people.push({ ...a, ...(was.length ? { was } : {}) });
    // how to reach them, by name, wherever they are; a name that's changed is still found on what's been written
    const key = at(p.name), old = f ? at(f.name) : key, e = { ...(c[old] || {}), ...(c[key] || {}) };
    if (old !== key) { p.also = [...new Set([...p.also.split(/[,;]/).map(tidy), f.name].filter((x) => x && nameKey(x) !== key))].join(', '); delete c[old]; }
    if (f && old === key && ['role', 'co', 'phone', 'email', 'also'].every((k) => p[k] === f[k])) continue;
    Object.assign(e, { name: key === nameKey(p.name) ? p.name : e.name || p.name, email: p.email, also: p.also }); for (const [k, v] of [['phone', p.phone], ['company', p.co]]) if (v) e[k] = v; else delete e[k];
    if (hasContact(e)) c[key] = e; else delete c[key];
  }
  all_[rosterKey(project)] = { name: project, people };
  saveRosters(all_);
  if (JSON.stringify(c) !== had) saveContacts(c);
  // agendas for meetings still to come show them as they are now; minutes stay as they were written
  for (const n of projectDocs(project)) if (typeOf(n).id === 'agenda' && !n.agendaOf) { const m = meetingOf(n), l = m.attendees.map((a) => asKnown(people, a)); if (JSON.stringify(l) !== JSON.stringify(m.attendees)) { n.meeting = { ...m, attendees: l }; putNote(n); } }
  syncSoon();
  drawProject();
}
projBox.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || !curProject) return;
  const [what, arg] = b.dataset.do.split(':'), name = curProject, n = b.dataset.note && all.find((x) => x.id === b.dataset.note);
  if (what === 'tab') { projTab = arg; if (arg) projAll.add(arg); drawProject(); }
  else if (what === 'note') newDocument('note', { project: name });
  else if (what === 'page') newPageIn(name);
  else if (what === 'mail-in') pickMails(name);
  else if (what === 'photos-add') projectAddPhotos(name);
  else if (what === 'rec') { if (recording()) stopRecording(); else startRec(); }
  else if (what === 'find') quickSearch('', name);
  else if (what === 'agenda') nextInSeries(n);
  else if (what === 'bring') bringIn(name);
  else if (what === 'skip') { setPref('leftSkip', JSON.stringify([...JSON.parse(pref('leftSkip', '[]')), ...leftOut(name).map((x) => x.id)].slice(-500))); drawProject(); }
  else if (what === 'first') newMeeting(b, name);
  else if (what === 'kinds') kindsDialog();
  else if (what === 'brief') goBrief(b.dataset.key);
  else if (what === 'cal') { const x = projectNext(projectDocs(name).filter(isMeeting)); if (x && x.at) toCalendar(nextCard(x)); }
  else if (what === 'kind') { const k = b.dataset.key; if (!projKinds.delete(k)) projKinds.add(k); drawProject(); }
  else if (what === 'series') { const l = seriesMeetings(b.dataset.key); if (l.length) seriesLog(l[l.length - 1]); }
  else if (what === 'record') { if (n) recordDialog(n); }
  else if (what === 'record-new') { const t = arg || await menu(b, [{ label: 'RFI', value: 'rfi' }, { label: 'Submittal', value: 'submittal' }]); if (t) recordDialog(null, { type: t, project: name }); }
  else if (what === 'record-copy') copyLog(name, arg);
  else if (what === 'decide') newMark('decision', name);
  else if (what === 'delay-new') newMark('delay', name);
  else if (what === 'check-run') runCheck({ project: name });
  else if (what === 'decision' || what === 'delay') { const x = (what === 'delay' ? projDelays : projDecided)[+b.dataset.i]; if (x) openAt(x.id, x.at); }
  else if (what === 'delay-copy') copyTable(DL.table(projDelays, name, { fmt: fmtDue, today: todayISO() }));
  else if (what === 'decision-copy') copyTable(DC.table(projDecided, name, { fmt: fmtDue, today: todayISO() }));
  else if (what === 'rename') renameProject(name);
  else if (what === 'remove') removeProject(name);
  else if (what === 'open' && b.dataset.line) openLine(b.dataset.note, b.dataset.line);
  else if (what === 'open') { if (n) location.hash = '#/n/' + n.id; }
  else if (what === 'item') openAction(b.dataset.note, b.dataset.ai);
  else if (what === 'photo') projectPhoto(+b.dataset.i);
  else if (what === 'file') { const x = projFiles[+b.dataset.i]; if (x) openFile(x.f); }
  else if (what === 'play') playProject(b.closest('.pp-rec'));
  else if (what === 'who') personDialog(b.dataset.who);
  else if (what === 'company') goCompany(b.dataset.name);
  else if (what === 'mail') followUp(b.dataset.who, name, false);
  else if (what === 'people') peopleDialog(name);
  else if (what === 'person') peopleDialog(name, b.dataset.who);
  else if (what === 'photos') { photoMax += 24; drawProject(); }
  else if (what === 'all') { if (projAll.delete(arg)) { b.closest('.pp-c').scrollIntoView({ block: 'nearest' }); } else projAll.add(arg); photoMax = projAll.has('photos') ? Math.max(photoMax, 24) : 4; drawProject(); }
});
/** The projects, for the list: { name, open, late }, the one last worked on (or added here) first. One that was added shows with nothing in it yet. */
function projectsInUse() {
  const by = new Map(), at = (n) => n.updated || n.created || '', add = (name, when) => { const k = rosterKey(name), e = by.get(k); if (!e) by.set(k, { name, when, open: 0, late: 0, docs: 0 }); else if (when > e.when) e.when = when; };
  for (const n of all) if (n.project && !n.agendaOf) add(n.project, at(n));
  const bare = savedProjects().filter((p) => !by.has(rosterKey(p))), added = projAddedAt(), rest = new Set(bare.filter(PR.canTag).map(rosterKey));      // (lines can be filed under these)
  for (const p of abc(bare)) add(p, added[rosterKey(p)] || '');
  if (rest.size) for (const n of all) if (J.isOutline(n)) for (const it of J.itemsOf(n)) if (it.text.includes('[[')) for (const m of it.text.matchAll(/\[\[([^\]]+)\]\]/g)) if (rest.has(rosterKey(m[1]))) add(projectNamed(m[1]), at(n));
  if (!by.size) return [];
  for (const n of all) { const e = !n.agendaOf && !RL.isRecord(n) && by.get(rosterKey(projectOf(n))); if (e) e.docs++; }
  for (const { a, n } of standingItems()) { const e = a.status !== 'closed' && by.get(rosterKey(n.project)); if (e) { e.open++; if (isOverdue(a)) e.late++; } }
  return [...by.values()].sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : 0));
}
const PROJECTS_SHOWN = 5;
/** The projects above the documents (when searching: those with that name). */
function projectList(words, inFolders) {
  if (!words.length && inFolders && here) return '';
  const list = projectsInUse().filter((p) => words.every((w) => p.name.toLowerCase().includes(w)));
  if (!list.length && words.length) return '';
  const open = curProject || (projApart() ? projectOf(cur) : ''), on = list.findIndex((p) => rosterKey(p.name) === rosterKey(open));       // the one that's open (or whose document is) is always among them
  if (!allProjs && on >= PROJECTS_SHOWN) list.splice(PROJECTS_SHOWN - 1, 0, ...list.splice(on, 1));
  return PR.projectRows(list, { on: open, folded: !words.length && pref('projFold', 'off') === 'on', max: allProjs || words.length ? 0 : list.length === PROJECTS_SHOWN + 1 ? 0 : PROJECTS_SHOWN });
}
/** When a project was added on this device: { key: time }. */
function projAddedAt() { try { const o = JSON.parse(pref('projAt', '{}')); return o && typeof o === 'object' ? o : {}; } catch { return {}; } }
/** A project's name, asked for. '' if it was cancelled. */
async function askProjectName(title, value = '') {
  const r = await dialog({
    title,
    body: `<input name="newproject" class="info-input" placeholder="e.g. 45 Maple St" autocomplete="off" inputmode="text" maxlength="80" aria-label="The project’s name" value="${esc(value)}">${value ? '' : '<p class="dlg-hint">Its page collects every note, meeting, photo and recording that has this project.</p>'}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: value ? 'Rename' : 'Add', value: 'ok', primary: true }],
    onOpen: (d) => {
      const i = d.querySelector('input');
      i.focus(); i.select();
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } });
    },
  });
  return r.value === 'ok' ? tidy(r.form.elements.namedItem('newproject').value).slice(0, 80) : '';
}
/** ＋ Add: a project, before it has anything. */
async function addProject() {
  const typed = await askProjectName('New project');
  if (!typed) return;
  const have = projectNamed(typed);
  if (have && projectsInUse().some((p) => rosterKey(p.name) === rosterKey(have))) return toast(`${have} is already one of your projects`, 'Open', () => goProject(have));
  const name = rememberProject(have || typed);
  setPref('projAt', JSON.stringify({ ...projAddedAt(), [rosterKey(name)]: now() }));
  if (pref('projFold', 'off') === 'on') setPref('projFold', 'off');
  syncSoon();
  renderList();
  $('#note-list').scrollTop = 0;
  toast(`${name} is added`, 'Open', () => goProject(name));
}
/** Does nothing have this project yet (no document, no line)? Then it can be renamed, or taken away. */
const projectBare = (name) => !projectDocs(name).length && !all.some((n) => n.agendaOf && rosterKey(n.project) === rosterKey(name)) && !PR.filedLines(all, name).lines.length;
async function renameProject(name) {
  const to = await askProjectName('Rename project', name);
  if (!to || to === name || !projectBare(name)) return;
  const have = projectNamed(to);
  if (have && rosterKey(have) !== rosterKey(name)) return toast(`There’s already a project called ${have}`);
  const people = loadRosters() || {}, at = projAddedAt(), k = rosterKey(name), k2 = rosterKey(to), e = people[k], t = at[k] || now();
  if (e) { Reflect.deleteProperty(people, k); people[k2] = { ...e, name: to }; saveRosters(people); }
  Reflect.deleteProperty(at, k); at[k2] = t;
  setPref('projAt', JSON.stringify(at));
  setSavedProjects(savedProjects().map((p) => (rosterKey(p) === k ? to : p)));
  nowIn(to);
  syncSoon();
  curProject = to; projHTML = '';
  history.replaceState(null, '', '#/p/' + encodeURIComponent(to));
  drawProject();
  renderList();
}
function removeProject(name) {
  if (!projectBare(name)) return;
  const was = savedProjects(), people = loadRosters() || {}, k = rosterKey(name), e = people[k];
  setSavedProjects(was.filter((p) => rosterKey(p) !== k));
  if (e) { Reflect.deleteProperty(people, k); saveRosters(people); }
  syncSoon();
  location.hash = '';
  renderList();
  toast(`${name} is removed`, 'Undo', () => {
    setSavedProjects([name, ...savedProjects()]);
    if (e) saveRosters({ ...(loadRosters() || {}), [k]: e });
    syncSoon();
    renderList();
  });
}
/** Put documents in a project ('' takes them out), a kept agenda with its minutes. Returns what undoes it. */
function putIn(list, project) {
  const copies = all.filter((n) => n.agendaOf && list.some((m) => m.id === n.agendaOf) && !list.includes(n)), before = [...list, ...copies].map((n) => [n, n.project || '', n.updated]), t = now();
  const set = (n, p, at) => { if (p || !J.isPage(n)) n.project = p; else delete n.project; if (n === cur) save(); n.updated = at; if (n !== cur) noteStore.put(JSON.parse(JSON.stringify(n))); };
  const draw = () => { if (cur) renderInfo(); renderList(); drawProject(); };
  if (project) rememberProject(project);
  for (const [n] of before) set(n, project, t);
  draw();
  return () => { for (const [n, p, at] of before) set(n, p, at); draw(); };
}
/** Pick a project for a document, from a menu under `anchor`. */
async function moveToProject(anchor, n) {
  const on = rosterKey(n.project), names = abc(allProjects());
  const v = await menu(anchor, [{ note: 'Move to a project' }, ...names.slice(0, 60).map((x) => ({ label: x, value: 'p:' + x, checked: rosterKey(x) === on })), '-', { label: '＋ New project…', value: 'new' }, ...(on ? [{ label: `Take it out of ${n.project}`, value: 'out' }] : [])]);
  if (!v) return;
  let to = v.startsWith('p:') ? v.slice(2) : '';
  if (v === 'new') { const typed = await askProjectName('New project'); if (!typed) return; to = projectNamed(typed) || typed; }
  if (rosterKey(to) === on) return;
  const was = n.project, undo = putIn([n], to);
  toast(to ? `It’s in ${to} now` : `Taken out of ${was}`, 'Undo', undo);
}
/** Documents that left a folder together (it was deleted): changed at the same moment, and in no folder. [[documents]], the latest first. */
function leftTogether() {
  const list = all.filter((n) => !n.folder && !J.isJournal(n) && n.updated).sort((a, b) => (a.updated < b.updated ? 1 : -1)), out = [];
  for (const n of list) { const g = out[out.length - 1]; if (g && Math.abs(Date.parse(g[g.length - 1].updated) - Date.parse(n.updated)) < 500) g.push(n); else out.push([n]); }
  return out.filter((g) => g.length > 1);
}
/** Is the project's name in this title? (“45 Malta site visit”) */
function namesProject(title, k) { const t = rosterKey(title), i = k.length > 2 ? t.indexOf(k) : -1; return i >= 0 && !/[\p{L}\p{N}]/u.test((t[i - 1] || '') + (t[i + k.length] || '')); }
/** Those with no project that seem to be this one's: their folder had its documents too, or its name is in their title. */
function seemsIts(project) {
  const k = rosterKey(project), left = new Set(leftTogether().filter((g) => g.some((n) => rosterKey(n.project) === k)).flat());
  return all.filter((n) => !projectOf(n) && !J.isJournal(n) && !n.agendaOf && (left.has(n) || namesProject(n.title, k)));
}
/** …which weren't turned down. */
function leftOut(project) { const skip = new Set(JSON.parse(pref('leftSkip', '[]'))); return seemsIts(project).filter((n) => !skip.has(n.id)); }
/**
 * Documents to put in a project: the ones that were in a deleted folder with its own first, then the rest, then the deleted
 * ones still in Drive's bin. `project` '': just those, to bring back.
 */
async function bringIn(project = '') {
  const k = rosterKey(project), mine = (n) => !!k && (rosterKey(n.project) === k || (J.isPage(n) && rosterKey(n.title) === k));
  const free = project ? all.filter((n) => !J.isJournal(n) && !n.agendaOf && !mine(n)).sort((a, b) => ((a.updated || '') < (b.updated || '') ? 1 : -1)) : [];
  const sets = project ? leftTogether() : [], its = project ? seemsIts(project) : [], first = free.filter((n) => its.includes(n) || sets.some((g) => g.includes(n) && g.some(mine)));
  const others = sets.filter((g) => !g.some((n) => mine(n) || n.project)).map((g) => g.filter((n) => free.includes(n))).filter((g) => g.length > 1), rest = free.filter((n) => !first.includes(n) && !others.some((g) => g.includes(n)));
  const row = (id, n, on, kind) => `<li><label><input type="checkbox" value="${esc(id)}" ${on ? 'checked' : ''}><span><b>${esc(noteTitle(n))}</b><small>${esc([kind || (J.isPage(n) ? 'Page' : typeOf(n).label), n.project && rosterKey(n.project) !== k ? n.project : '', numDate(n.updated || n.created)].filter(Boolean).join(' · '))}</small></span></label></li>`;
  const part = (id, title, rows) => `<div class="br-h"><h3>${esc(title)}</h3><button type="button" data-all="${id}">Select all</button></div><ul class="br-l" data-part="${id}">${rows.join('')}</ul>`;
  let gone = [];
  const r = await dialog({
    title: project ? `Add documents to ${project}` : 'Recently deleted',
    cls: 'dlg-wide br-dlg',
    body: `${first.length ? part('left', 'In its folder before, or with its name', first.map((n) => row(n.id, n, !n.project))) : ''}
      ${others.map((g, i) => part('set' + i, 'Were in a folder together', g.map((n) => row(n.id, n, false)))).join('')}
      ${rest.length ? part('rest', first.length || others.length ? 'Other documents' : 'Not in this project', rest.map((n) => row(n.id, n, false))) : ''}
      <div class="br-bin"></div>`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: project ? 'Add' : 'Restore', value: 'ok', primary: true }],
    onOpen: (d) => {
      const okay = d.querySelector('button[value="ok"]'), bin = d.querySelector('.br-bin'), say = project ? 'Add' : 'Restore';
      const count = () => {
        const c = $$('.br-l input:checked', d).length;
        okay.textContent = c ? `${say} ${c}` : say;
        okay.disabled = !c;
        for (const b of $$('[data-all]', d)) b.textContent = $$(`[data-part="${b.dataset.all}"] input`, d).every((x) => x.checked) ? 'Select none' : 'Select all';
      };
      d.addEventListener('change', count);
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-all]');
        if (!b) return;
        const l = $$(`[data-part="${b.dataset.all}"] input`, d), on = !l.every((x) => x.checked);
        for (const x of l) x.checked = on;
        count();
      });
      count();
      const note = (t) => { bin.innerHTML = `<div class="br-h"><h3>Deleted notes</h3></div><p class="br-say" role="status">${esc(t)}</p>`; };
      if (!S.signedIn()) { note('Sign in to sync (☁) and Notesmith can look for deleted notes in your Google Drive.'); return; }
      note(`Looking in ${S.words().place}…`);
      S.deletedNotes().then((l) => {
        if (!d.isConnected) return;
        if (!l) return note(`A deleted note stays in ${S.words().place}’s recycle bin for a while. Restore it there, and it comes back here by itself.`);
        gone = l;
        if (!l.length) return note(`None in ${S.words().place}’s trash. A note stays there for 30 days after it’s deleted.`);
        const its = (x) => rosterKey(x.doc.project) === k || (!x.doc.project && namesProject(x.doc.title, k)) || (x.doc.folder || '').split('/').some((f) => rosterKey(f) === k);
        const left = k ? [...all.filter((n) => mine(n) && !n.folder), ...l.filter((x) => its(x) && !x.doc.folder)].map((n) => Date.parse(n.updated)) : [];      // left a folder with them, then was deleted
        const was = (x) => !!k && (its(x) || (!x.doc.project && !x.doc.folder && left.some((t) => Math.abs(t - Date.parse(x.updated)) < 500)));
        bin.innerHTML = part('bin', `Deleted, still in ${S.words().place}’s trash`, [...l].sort((a, b) => was(b) - was(a)).map((x) => row('bin:' + x.key, { ...x.doc, updated: x.updated }, was(x), x.key.startsWith('page-') ? 'Page' : x.doc.agendaOf ? 'Agenda as it was' : '')));
        count();
      }).catch((e) => { if (d.isConnected) note(`Couldn’t look in ${S.words().place}: ${e.message || 'try again'}`); });
    },
  });
  if (r.value !== 'ok') return;
  const ids = new Set($$('.br-l input:checked', r.form).map((x) => x.value)), back = gone.filter((x) => ids.has('bin:' + x.key));
  const put = all.filter((n) => ids.has(n.id)), undo = project && put.length ? putIn(put, project) : null;
  let bad = null;
  const came = [];
  if (back.length) toast(`Bringing back ${back.length} note${back.length === 1 ? '' : 's'}…`, null, null, 60000);
  for (const x of back) { try { came.push(await S.bringBack(x, (doc) => { if (project) doc.project = project; if (doc.folder && !allFolders().includes(doc.folder)) delete doc.folder; })); } catch (e) { bad = e; } }
  if (cur) renderInfo();
  renderList();
  drawProject();
  syncSoon(500);
  const c = put.length + came.length;
  if (bad) return toast(`${came.length} of ${back.length} brought back. ${bad.message || 'Try again'}`, 'Try again', () => bringIn(project), 12000);
  if (!c) return;
  toast(project ? `${c} document${c === 1 ? ' is' : 's are'} in ${project}` : `${c} note${c === 1 ? '' : 's'} restored`, came.length ? null : 'Undo', came.length ? null : undo);
}
/** A whole day filed under a project: every line of it that isn't under one. */
function fileDay(n, project) {
  const list = J.itemsOf(n);
  let k = 0;
  for (const it of list) if (!DV.blank(it.text) && !projectAt(n, it.id)) { it.text = PR.tagged(it.text, project); k++; }          // (what's under it goes with it)
  return k;
}
/** A day that was put in a project (before 1.66): its lines are filed under it instead, so that a day can have several projects'. */
function dayInProject(n) {
  if (!J.isJournal(n) || !n.project) return;
  const p = projectNamed(n.project);
  delete n.project;
  if (PR.canTag(p)) fileDay(n, p);
  save();
}
async function pickDayProject(btn, n) {
  const names = allProjects().filter(PR.canTag);
  const v = await menu(btn, [{ note: 'File every line of this day that isn’t in a project under' }, ...names.slice(0, 40).map((x) => ({ label: x, value: x }))]);
  if (!v || cur !== n) return;
  journalUI.done();
  pushUndo();
  const k = fileDay(n, v);
  renderDay(); save();
  toast(k ? `${k} line${k === 1 ? '' : 's'} filed under ${v}` : 'Every line of this day is in a project already', k ? 'Undo' : null, undo);
}
/** ＋ Project, on a line of a day or page: what's on the line (and under it) shows on the project's page. */
async function tagLine(btn, itemId) {
  const n = cur, find = () => (cur === n && n ? J.itemsOf(n).find((x) => x.id === itemId) : null), view = n && J.isJournal(n) ? dayProject() : '';
  if (!find()) { if (view) toast('Write something on the line first: then it can go to another project'); return; }
  const names = allProjects().filter(PR.canTag), on = PR.lineProject(find().text, names);
  const v = await menu(btn, [{ note: 'File this line under' }, ...names.slice(0, 40).map((x) => ({ label: x, value: 'p:' + x, checked: x === on })), ...(on ? ['-', { label: `Take it off ${on}`, value: 'off' }] : [])]);
  const it = find();
  if (!v || !it || v === 'p:' + on) return;
  journalUI.done();
  pushUndo();
  const was = it.text;
  it.text = v === 'off' ? PR.untag(it.text, on) : PR.tagged(it.text, v.slice(2), on);
  renderDay();
  save();
  const shown = IS_DESKTOP && $(`.jn-item[data-id="${CSS.escape(itemId)}"] .jn-md`, journalBox);
  if (shown) shown.focus({ preventScroll: true });           // (Enter goes on writing it)
  const gone = view && !shownDay().items.some((x) => x.id === itemId) ? () => { const x = n.items.find((y) => y.id === itemId); if (!x || cur !== n) return; pushUndo(); x.text = was; renderDay(); save(); } : null;          // (it isn't on this project's day any more)
  if (v === 'off' && gone) toast(`Taken off ${on}: it’s under All projects`, 'Undo', gone);
  else if (v !== 'off') toast(`Filed under ${v.slice(2)}`, gone ? 'Undo' : 'Open', gone || (() => goProject(v.slice(2))));
}

// ---------- a line of a day or page, sent to a meeting ----------
// → Meeting on the line: it's on that meeting's next agenda, as an action item or a topic, with the lines under it as its
// notes. What was made remembers the line ({ src: { n, i } }), so the line says where it went: → OAC #15.

/** Where lines were sent: Map(line id → { n (the meeting), at (where on it), say }). */
function sentMap() {
  const out = new Map(), put = (src, n, at) => { if (src && src.i) out.set(src.i, { n, at, say: `→ ${cameOf(n)}` }); };
  for (const n of all) {
    if (!n.meeting || n.agendaOf) continue;
    for (const a of n.meeting.actions || []) if (a && a.src) put(a.src, n, { ai: a.id });
    for (const b of n.blocks || []) if (b.src) put(b.src, n, { blk: b.id, k: -1 });
  }
  return out;
}
/** The meetings a line can go to, the soonest first: [{ key, n (the agenda, if it's started), label }]. */
function meetsAhead(project) {
  return meetingRows().filter((x) => !x.old && (!project || rosterKey(x.project) === rosterKey(project)) && ((x.nx && x.nx.n) || !x.key.startsWith('n:'))).slice(0, 8).map((x) => {
    const n = (x.nx && x.nx.n) || null, no = n ? x.nx.no : x.key.startsWith('n:') ? 0 : nextNumber(x.key), at = x.nx && x.nx.at;
    return { key: x.key, n, label: [`${x.name}${no ? ` #${no}` : ''}${!project && x.project ? `, ${x.project}` : ''}`, at ? sayDay(at, { weekday: 'short' }) : ''].filter(Boolean).join(' · ') };
  });
}
/** A line in plain words, for a meeting: { text, due (a day it's linked to, at its end) }. */
function wordsFor(raw, project) {
  const tk = J.taskOf(raw);
  let t = J.noSounds(PR.untag(tk ? tk.rest : raw, project)).replace(/^(#{1,3}|>)\s+/, ''), due = '';
  t = t.replace(/\s*(?:\bby\s+)?\[\[(\d{4}-\d\d-\d\d)\]\]\s*([.!]?)$/i, (m, d, end) => { if (!J.isDayName(d)) return m; due = d; return end; });
  return { text: tidy(lineText(t).replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/`|<\/?u>/g, '')), due };
}
async function sendLine(btn, itemId) {
  const n = cur, list = () => (cur === n ? J.itemsOf(n) : []), line = () => list().find((x) => x.id === itemId);
  if (!line() || DV.blank(line().text)) return toast('Write something on the line first: then it can go to a meeting');
  const project = projectAt(n, itemId) || (J.isJournal(n) ? dayProject() : ''), meets = meetsAhead(project), was = sentMap().get(itemId);
  if (!meets.length) return toast(project ? `${project} has no meetings yet: start an agenda for it first` : 'There are no meetings yet: start an agenda first', 'New agenda', () => newDocument('agenda', project ? { project } : {}), 8000);
  const v = await menu(btn, [...(was ? [{ label: `Open it on ${cameOf(was.n)}`, value: 'open' }, '-'] : []),
    { note: 'As an action item on' }, ...meets.map((x, i) => ({ label: x.label, value: 'item:' + i })), '-', { note: 'As a topic on' }, ...meets.map((x, i) => ({ label: x.label, value: 'topic:' + i }))]);
  if (v === 'open') return openAt(was.n.id, was.at);
  if (!v || !line()) return;
  const [as, i] = v.split(':'), to = meets[+i], its = list(), at = its.findIndex((x) => x.id === itemId), under = [];
  for (let k = at + 1; k < its.length && its[k].indent > its[at].indent; k++) { const w = wordsFor(its[k].text, project), text = [w.text, w.due && fmtDue(w.due)].filter(Boolean).join(' '); if (text) under.push({ text, lvl: its[k].indent - its[at].indent - 1 }); }
  const pics = [];          // (its photos go too: under the topic, or attached to the action item)
  for (let k = at; k < its.length && (k === at || its[k].indent > its[at].indent); k++) pics.push(...J.photosIn(its[k].text));
  const meta = await Promise.all(pics.map((p) => media.load(p.id).catch(() => null)));
  const w = wordsFor(its[at].text, project), bullets = under.map((x) => L.listItem(Math.min(2, Math.max(0, x.lvl)), 'bullet', 1, '') + x.text).join('\n'), src = { n: n.id, i: itemId };
  const { t, made } = await agendaFor(to);
  let undoIt;
  if (as === 'item') undoIt = putItem(t, { text: w.text, due: w.due, files: pics.map((p, k) => ({ id: uid('f'), media: p.id, name: `${p.desc || 'Photo'}${k && !p.desc ? ' ' + (k + 1) : ''}.jpg` })), note: bullets, src });
  else {
    const text = [w.text, w.due && fmtDue(w.due)].filter(Boolean).join(' '), long = text.length > 100, b = { id: uid('b'), type: 'text', head: long ? clip(text, 80) : text, text: [...(long ? [BULLET + text] : []), ...(bullets ? [bullets] : [])].join('\n'), src };
    const last = t.blocks.findIndex((x) => x.type === 'text' && x.head && /^(next meeting|adjourn|closing)/i.test(x.head));          // (these stay last)
    const ph = pics.map((p, k) => { const r = meta[k] || {}; return { id: uid('b'), type: 'photo', media: p.id, name: r.name || 'Photo.jpg', desc: p.desc, taken: photoAt(p) || r.taken, added: r.added || now(), w: r.w || Math.round(p.ratio * 1000), h: r.h || 1000, ...(p.orig && r.marks ? { orig: p.orig, marks: r.marks } : {}) }; }), made = new Set([b, ...ph].map((x) => x.id));
    t.blocks.splice(last < 0 ? t.blocks.length : last, 0, b, ...ph);
    undoIt = () => { t.blocks = t.blocks.filter((x) => !made.has(x.id)); };
  }
  putNote(t);
  journalUI.done(); renderDay();
  toast(`${as === 'item' ? 'An action item' : 'A topic'} on ${cameOf(t)}${made ? ', and its agenda is started' : ''}`, 'Undo', async () => {
    if (!all.includes(t)) return;
    await takeBack(t, made, undoIt);
    if (cur === n) renderDay();
  }, 8000);
}
/** The agenda a line goes on: the one there is, or the series' next one, started (`made`). */
async function agendaFor(to) {
  let t = to.n && all.includes(to.n) ? to.n : seriesMeetings(to.key).find((x) => x.early) || null, made = null;
  if (!t) { await flush(); t = made = buildNext(to.key).n; made.early = 1; all.unshift(made); }
  return { t, made };
}
/** A new action item, last on a meeting. Returns what takes it off again. */
function putItem(t, o) {
  const m = meetingOf(t), a = { id: uid('a'), text: '', owner: '', created: todayISO(), due: '', status: 'open', done: false, nextAct: '', nextDue: '', nextOwner: '', files: [], note: '', seq: Math.max(0, ...m.actions.filter((x) => !x.carried && !x.parent).map((x) => x.seq)) + 1, ...o };
  t.meeting = { ...m, actions: [...m.actions, a] };
  return () => { const x = meetingOf(t); t.meeting = { ...x, actions: x.actions.filter((y) => y.id !== a.id) }; };
}
/** Undo of a line sent: off again, and the agenda it started goes if nothing else is on it. */
async function takeBack(t, made, undoIt) {
  undoIt();
  if (made && t === made && t.early && !meetingOf(t).actions.some((a) => !a.carried) && !t.blocks.some((b) => b.src)) { all = all.filter((x) => x !== t); await noteStore.delete(t.id); renderList(); syncSoon(); } else putNote(t);
}

// ---------- checklists you reuse ----------
// A list is written once and kept with the settings (checklists: key → { name, text }, the same on each device), with three to
// start with. Each time one is run, a document of its own is made, with the list as it is that day: n.check (js/check.js).
// ✓ or ✕ on each line; what didn't pass becomes an action item on a meeting, or a to-do on Today.

/** Your lists, the last one used first: [{ key, name, text }]. */
function checklists() {
  const used = new Map(), map = { ...Object.fromEntries(CK.STARTERS.map((s) => ['s:' + rosterKey(s.name), s])), ...readMap('checklists') };
  for (const n of all) if (CK.isCheck(n)) { const k = CK.checkOf(n).list; if (!(used.get(k) > n.created)) used.set(k, n.created); }
  return Object.entries(map).filter(([, v]) => v && !v.gone && tidy(v.name)).map(([key, v]) => ({ key, name: tidy(v.name), text: String(v.text || '') })).sort((a, b) => (used.get(b.key) || '').localeCompare(used.get(a.key) || ''));
}
function setChecklist(key, v) { const map = readMap('checklists'); if (v) map[key] = v; else if (key.startsWith('s:')) map[key] = { gone: 1 }; else delete map[key]; setPref('checklists', JSON.stringify(map)); syncSoon(); }
/** A list, written or changed (`key`). Returns its key, 'gone' when it's removed, or null. */
async function checklistDialog(key = '') {
  const was = checklists().find((x) => x.key === key) || { name: '', text: '' };
  const r = await dialog({
    title: key ? 'Change the list' : 'New checklist', cls: 'owner-dlg rl-dlg ck-dlg',
    body: `<label class="own-l" for="cl-name">What it’s called</label><input id="cl-name" name="name" class="info-input" value="${esc(was.name)}" placeholder="e.g. Roof walk" autocomplete="off" inputmode="text" maxlength="60">
      <label class="own-l" for="cl-text">What to check, a line each</label><textarea id="cl-text" name="text" class="info-input" rows="11" autocapitalize="sentences" placeholder="Before:&#10;Drains clear&#10;Flashing in place">${esc(was.text)}</textarea>
      <p class="ck-hint">End a line with : to make it a heading.${key ? ' Lists you’ve already run stay as they were.' : ''}</p><p class="kd-err" role="alert"></p>${key ? '<div class="rl-more"><button value="off" class="danger" formnovalidate>Remove this list</button></div>' : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const name = d.querySelector('#cl-name'), text = d.querySelector('#cl-text'), err = d.querySelector('.kd-err');
      for (const x of [name, text]) setInputMode(x);
      d.addEventListener('input', () => { err.textContent = ''; });
      d.querySelector('form').addEventListener('submit', (e) => {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        const no = !tidy(name.value) ? [name, 'What is it called?'] : !CK.readList(text.value).some((x) => !x.head) ? [text, 'Write at least one line to check.'] : checklists().some((x) => x.key !== key && rosterKey(x.name) === rosterKey(name.value)) ? [name, 'There’s a list with that name already.'] : null;
        if (no) { e.preventDefault(); e.stopImmediatePropagation(); err.textContent = no[1]; no[0].focus(); }
      }, true);
      (key ? text : name).focus(); text.setSelectionRange(0, 0); text.scrollTop = 0;
    },
  });
  if (r.value === 'off') { setChecklist(key, null); toast(`“${was.name}” is removed. What you’ve run stays`, 'Undo', () => setChecklist(key, { name: was.name, text: was.text })); return 'gone'; }
  if (r.value !== 'ok') return null;
  const k = key || uid('l');
  setChecklist(k, { name: tidy(r.form.elements.namedItem('name').value), text: r.form.elements.namedItem('text').value.trim() });
  return k;
}
/** ☑ Run a checklist: which, on which project, and for what. Makes it, open. o: { project, list (its key) } */
async function runCheck({ project = '', list = '' } = {}) {
  let p = projectNamed(project) || tidy(project), pick = list, what = '';
  for (;;) {
    const lists = checklists();
    if (!lists.some((x) => x.key === pick)) pick = lists.length ? lists[0].key : '';
    const r = await dialog({
      title: 'Run a checklist', cls: 'owner-dlg rl-dlg ck-dlg',
      body: `<div class="ck-pick" role="radiogroup" aria-label="Which list">${lists.map((x) => { const k = CK.readList(x.text).filter((y) => !y.head).length; return `<div class="ck-l"><label><input type="radio" name="list" value="${esc(x.key)}"${x.key === pick ? ' checked' : ''}><span><b>${esc(x.name)}</b><small>${k} line${k === 1 ? '' : 's'}</small></span></label><button value="edit:${esc(x.key)}" formnovalidate aria-label="Change ${esc(x.name)}">✎</button></div>`; }).join('')}<button value="new" class="ck-new" formnovalidate>＋ Write a new list</button></div>
        <label class="own-l" for="cr-what">What it’s for <i>optional</i></label><input id="cr-what" name="what" class="info-input" value="${esc(what)}" placeholder="e.g. 3rd floor slab" autocomplete="off" inputmode="text" maxlength="80">
        <label class="own-l" for="cr-project">Project</label><input id="cr-project" name="project" class="info-input" value="${esc(p)}" autocomplete="off" inputmode="text" placeholder="Which project?"><div class="rp-chips">${allProjects().slice(0, 8).map((x) => `<button type="button" class="rp-chip" data-p="${esc(x)}">${esc(x)}</button>`).join('')}</div>`,
      buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Start', value: 'ok', primary: true }],
      onOpen: (d) => {
        const at = d.querySelector('#cr-project'), light = () => { for (const b of d.querySelectorAll('[data-p]')) b.classList.toggle('on', rosterKey(b.dataset.p) === rosterKey(at.value)); };
        for (const x of [at, d.querySelector('#cr-what')]) setInputMode(x);
        d.addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) { at.value = rosterKey(at.value) === rosterKey(b.dataset.p) ? '' : b.dataset.p; light(); } });
        at.addEventListener('input', light); light();
        d.querySelector('button.primary').disabled = !lists.length; d.querySelector('button.primary').focus();
      },
    });
    const g = (k) => r.form.elements.namedItem(k), v = r.value || '';
    what = tidy(g('what').value); p = tidy(g('project').value); pick = lists.length ? new FormData(r.form).get('list') || pick : '';
    if (v === 'new' || v.startsWith('edit:')) { const k = await checklistDialog(v.slice(5)); if (k && k !== 'gone') pick = k; continue; }
    const l = lists.find((x) => x.key === pick);
    if (v !== 'ok' || !l) return;
    return startCheck({ list: l.key, name: l.name, items: CK.readList(l.text) }, p, what);
  }
}
async function startCheck(c, project, what = '') {
  const n = newNote('checklist');
  n.title = [c.name, what].filter(Boolean).join(', '); n.project = project ? rememberProject(project) : '';
  n.check = { list: c.list, name: c.name, items: c.items.map((x) => ({ id: uid('k'), text: x.text, ...(x.head ? { head: true } : { st: '' }) })) };
  all.unshift(n);
  openNote(n.id);
  location.hash = '#/n/' + n.id;
  await flush(n); syncSoon();
}
/** Where the action item made from a line is: { text, done, n, at }, the latest meeting it's on, or its line on a day. */
function wentTo(x) {
  let hit = null;
  for (const n of all) if (n.meeting && !n.agendaOf) for (const a of n.meeting.actions || []) if (a && a.src && a.src.i === x.id && (!hit || meetingDate(n) > meetingDate(hit.n))) hit = { n, a };
  if (hit) { const a = meetingOf(hit.n).actions.find((y) => y.id === hit.a.id) || hit.a, done = a.status === 'closed'; return { done, n: hit.n, at: { ai: a.id }, text: [done ? '✓ Closed' : `Action item${a.owner ? ` for ${a.owner}` : ''}${a.due ? `, due ${fmtDue(a.due)}` : ''}`, cameOf(hit.n)].join(' · ') }; }
  const l = x.go && lineById(x.go), tk = l && J.taskOf(l.item.text);
  return tk ? { done: tk.done, n: l.note, at: { item: l.item.id }, text: tk.done ? '✓ Done' : `To-do on ${J.isJournal(l.note) ? J.dayWords(l.note.day) : noteTitle(l.note)}` } : null;
}
function drawCheck(box = $('#note-record')) {
  const f = document.activeElement, was = f && box.contains(f) && f.closest('li') && [f.closest('li').dataset.id, f.dataset.st ? `[data-st="${f.dataset.st}"]` : '.ck-m'];
  box.innerHTML = CK.pageHTML(CK.checkOf(cur), wentTo); box.hidden = false;
  const b = was && $(`li[data-id="${CSS.escape(was[0])}"] ${was[1]}`, box);
  if (b) b.focus({ preventScroll: true });
}
/** A line of the list that's open, changed (null: taken off). */
function setCheck(id, change) {
  const c = CK.checkOf(cur);
  pushUndo();
  cur.check = { ...c, items: change ? c.items.map((x) => (x.id === id ? { ...x, ...change } : x)) : c.items.filter((x) => x.id !== id) };
  drawCheck(); save(); renderList();
}
function flashCheck(id, ck) {
  const li = cur && cur.id === id && $(`#note-record li[data-id="${CSS.escape(ck)}"]`);
  if (!li) return;
  li.scrollIntoView({ block: 'center' }); li.classList.add('ck-lit'); setTimeout(() => li.classList.remove('ck-lit'), 2200);
}
async function tapCheck(b) {
  if (!b) return;
  const n = cur, c = CK.checkOf(n), li = b.closest('li'), x = li && c.items.find((y) => y.id === li.dataset.id), here = () => cur === n && CK.checkOf(n).items.find((y) => y.id === x.id);
  if (b.dataset.ck === 'add') return addCheckLine();
  if (b.dataset.ck === 'again') return runCheck({ project: projectOf(n), list: c.list });
  if (b.dataset.ck === 'edit') { if (!checklists().some((y) => y.key === c.list)) return toast('That list has been removed. This one stays as it is'); if (await checklistDialog(c.list)) toast('Changed for the next time it’s run'); return; }
  if (!x) return;
  if (b.dataset.st) { const st = x.st === b.dataset.st ? '' : b.dataset.st; setCheck(x.id, { st }); if (st === 'bad' && !wentTo(x)) failDialog(n, x.id); return; }
  if (b.matches('.ck-add')) return failDialog(n, x.id);
  if (b.matches('.ck-go')) { const w = wentTo(x); if (w) openAt(w.n.id, w.at); return; }
  const v = await menu(b, [...(x.head ? [] : [{ label: x.st === 'na' ? 'It does apply' : 'Doesn’t apply here', value: 'na' }, { label: x.note ? '✎ Change the note…' : '✎ Add a note…', value: 'note' }]), { label: 'Change the words…', value: 'text' }, '-', { label: 'Take it off this one', value: 'off', danger: true }]);
  if (!v || !here()) return;
  if (v === 'na') setCheck(x.id, { st: x.st === 'na' ? '' : 'na' });
  else if (v === 'off') { setCheck(x.id, null); toast('Taken off', 'Undo', undo); }
  else { const t = await askLine(v === 'note' ? 'Note' : 'The line', (v === 'note' ? x.note : x.text) || '', v === 'note'); if (t !== null && here() && (t || v === 'note')) setCheck(x.id, { [v]: t }); }
}
async function askLine(title, value, empty = false) {
  const r = await dialog({ title, cls: 'owner-dlg', body: `<textarea name="t" class="info-input" rows="2" aria-label="${esc(title)}" autocapitalize="sentences">${esc(value)}</textarea>`, buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => { const t = d.querySelector('textarea'); setInputMode(t); t.focus(); t.setSelectionRange(t.value.length, t.value.length); t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); d.querySelector('button[value="ok"]').click(); } }); } });
  const t = r.value === 'ok' ? tidy(r.form.elements.namedItem('t').value) : null;
  return t || (empty ? t : null);
}
/** ＋ Add a line: to this one, and to the list for next time if that's ticked. */
async function addCheckLine() {
  const n = cur, c = CK.checkOf(n), l = checklists().find((x) => x.key === c.list);
  const r = await dialog({ title: 'Add a line', cls: 'owner-dlg ck-dlg', body: `<input name="t" class="info-input" aria-label="What to check" placeholder="What to check" autocomplete="off" inputmode="text" maxlength="200">${l ? `<label class="ck-keep"><input type="checkbox" name="keep"> Keep it on “${esc(l.name)}” for next time</label>` : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Add', value: 'ok', primary: true }], onOpen: (d) => { const t = d.querySelector('[name="t"]'); setInputMode(t); t.focus(); } });
  const [x] = r.value === 'ok' ? CK.readList(r.form.elements.namedItem('t').value) : [], keep = r.form.elements.namedItem('keep');
  if (!x || cur !== n) return;
  pushUndo();
  const now_ = CK.checkOf(n); cur.check = { ...now_, items: [...now_.items, { id: uid('k'), ...x, ...(x.head ? {} : { st: '' }) }] };
  drawCheck(); save(); renderList();
  if (keep && keep.checked) setChecklist(l.key, { name: l.name, text: `${l.text.trim()}\n${x.text}${x.head ? ':' : ''}` });
}
/** What didn't pass: what's wrong, who puts it right and by when, and which meeting it goes on (or your to-do list). */
async function failDialog(n, id) {
  const find = () => CK.checkOf(n).items.find((y) => y.id === id), x = find(), project = projectOf(n), meets = meetsAhead(project), names = ['You', ...(project ? approvers(null, project) : [])].filter((w, i, l) => l.findIndex((y) => nameKey(y) === nameKey(w)) === i && (w === 'You' || !isMe(w))).slice(0, 9);
  let to = meets.length ? '0' : 'day';
  const r = await dialog({
    title: 'Didn’t pass', cls: 'owner-dlg rl-dlg ck-dlg',
    body: `<p class="ck-what">${esc(x.text)}</p>
      <label class="own-l" for="cf-note">What’s wrong</label><textarea id="cf-note" name="note" class="info-input" rows="2" autocapitalize="sentences" placeholder="e.g. Missing at stair B">${esc(x.note || '')}</textarea>
      <label class="own-l" for="cf-who">Who puts it right</label><input id="cf-who" name="who" class="info-input" autocomplete="off" inputmode="text" maxlength="80"><div class="rp-chips">${names.map((w) => `<button type="button" class="rp-chip" data-who="${esc(w)}">${esc(w)}</button>`).join('')}</div>
      <label class="own-l" for="cf-due">By when</label><div class="ck-due"><input type="date" id="cf-due" name="due" class="info-input">${[[0, 'Today'], [1, 'Tomorrow'], [7, '1 week']].map(([k, w]) => `<button type="button" class="rp-chip" data-in="${k}">${w}</button>`).join('')}</div>
      <span class="own-l">Where it goes</span><div class="rp-chips">${meets.slice(0, 5).map((m, i) => `<button type="button" class="rp-chip" data-to="${i}">${esc(m.label)}</button>`).join('')}<button type="button" class="rp-chip" data-to="day">My to-dos, on Today</button></div>`,
    buttons: [{ label: 'Not now', value: 'later' }, { label: 'Add action item', value: 'ok', primary: true }],
    onOpen: (d) => {
      const q = (s) => d.querySelector(s), who = q('#cf-who'), due = q('#cf-due'), me = (w) => w === 'You';
      for (const y of [q('#cf-note'), who]) setInputMode(y);
      const on = (s, f) => { for (const b of d.querySelectorAll(s)) { const v = f(b.dataset); b.classList.toggle('on', v); b.setAttribute('aria-pressed', String(v)); } };
      const light = () => { on('[data-who]', (y) => (me(y.who) ? isMe(who.value) : nameKey(y.who) === nameKey(who.value))); on('[data-in]', (y) => due.value === plusDays(todayISO(), +y.in)); on('[data-to]', (y) => y.to === to); q('button[value="ok"]').textContent = to === 'day' ? 'Add to-do' : 'Add action item'; };
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button[type="button"]'); if (!b) return;
        const y = b.dataset, had = b.classList.contains('on');
        if (y.who) who.value = had ? '' : me(y.who) ? ownerName() || 'You' : y.who; else if (y.in) due.value = had ? '' : plusDays(todayISO(), +y.in); else if (y.to) to = y.to;
        light();
      });
      d.addEventListener('input', light);
      q('#cf-note').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); who.focus(); } });
      light(); q('#cf-note').focus();
    },
  });
  const g = (k) => tidy(r.form.elements.namedItem(k).value), note = g('note'), who = g('who'), due = isISODay(g('due')) ? g('due') : '';
  if (!all.includes(n) || !find()) return;
  const keep = (o) => { if (cur === n) setCheck(id, o); else { const c = CK.checkOf(n); n.check = { ...c, items: c.items.map((y) => (y.id === id ? { ...y, ...o } : y)) }; putNote(n); } };
  if (note !== (x.note || '')) keep({ note });
  if (r.value !== 'ok') return;
  const text = note ? `${x.text}: ${note}` : `${x.text}: didn’t pass`, came = `${noteTitle(n)}, ${numDate(n.created)}`;
  if (to === 'day') {
    const it = addToday(`TODO ${text}${who && !isMe(who) ? ` (${who})` : ''}${due ? ` [[${due}]]` : ''}`, project);
    keep({ go: it.id });
    toast('It’s on Today, as a to-do');
    return;
  }
  const { t, made } = await agendaFor(meets[+to]), off = putItem(t, { text, owner: who, due, note: `${BULLET}From ${came}`, src: { n: n.id, i: id } });
  putNote(t);
  if (cur === n) drawCheck();
  toast(`An action item on ${cameOf(t)}${made ? ', and its agenda is started' : ''}`, 'Undo', async () => { if (!all.includes(t)) return; await takeBack(t, made, off); if (cur === n) drawCheck(); }, 8000);
}

// ---------- decisions ----------
// A line that says “Decision: …” (js/decide.js). ＋ › Decision on a line of a day or page, ◆ in a document's ⋯, ＋ Decision
// while running a meeting: each asks who approved it, and when.

/** The day a document is about: what a decision on it was made on, unless its line says another. */
const ownDay = (n) => (J.isJournal(n) ? n.day : J.isPage(n) ? '' : isMeeting(n) ? dayOf(meetingDate(n)) : dayOf(n.created));
/** A project's lines that start with a word (“Decision: …”), as `of` reads them, the latest first. */
function saidLines(project, word, of) {
  const re = new RegExp(word + '[*]*:', 'i'), out = [];
  const some = (n) => [...(n.items || []).map((x) => x.text), ...(n.blocks || []).map((b) => b.text), ...((n.meeting && n.meeting.actions) || []).flatMap((a) => [a.text, a.note])].some((t) => re.test(t || ''));
  for (const d of findDocs(project, some)) {
    const n = all.find((x) => x.id === d.id), lines = J.isOutline(n) ? new Map(J.itemsOf(n).map((x) => [x.id, x])) : null;
    for (const p of d.passages) {
      if (p.kind === 'said' || p.kind === 'file' || p.weak) continue;
      const it = lines && p.at && lines.get(p.at.item), tk = it && J.taskOf(it.text), x = of(it ? (tk ? tk.rest : it.text) : p.text);
      if (x) out.push({ ...x, text: it ? wordsFor(x.text, project).text : x.text, on: x.on || ownDay(n) || dayOf(n.updated || n.created), from: J.isJournal(n) ? J.dayWords(n.day) : cameOf(n), own: J.isJournal(n) && (!x.on || x.on === n.day), id: n.id, at: p.at });
    }
  }
  return out.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0)).map((x, i) => ({ ...x, i }));
}
const decisionsOf = (project) => saidLines(project, 'decision', DC.decisionOf), delaysOf = (project) => saidLines(project, 'delay', DL.delayOf);
/** Who may have approved something: who was at the meeting, or is on the project. */
function approvers(n, project) {
  const out = [], seen = new Set(), add = (name) => { const k = nameKey(name); if (k && !seen.has(k)) { seen.add(k); out.push(tidy(name)); } };
  if (n && isMeeting(n)) for (const a of meetingOf(n).attendees) if (a.at !== 'absent') add(a.name);
  for (const x of project ? decisionsOf(project) : []) if (x.who) add(x.who);
  for (const a of projectPeople(project)) add(a.name);
  if (project) for (const x of projectDocs(project).filter(isMeeting).sort(meetingOrder).reverse().slice(0, 6)) for (const a of meetingOf(x).attendees) add(a.name);
  const some = out.slice(0, 10);
  return [...some, ...['Owner', 'Architect'].filter((x) => !some.some((y) => nameKey(y) === nameKey(x)))];
}
/** What was decided, who approved it, and when: { text, who, on }, 'off' (it isn't a decision), or null. */
async function decisionDialog(was, { people, own, edit = false }) {
  const r = await dialog({
    title: 'Decision', cls: 'owner-dlg rl-dlg dc-dlg',
    body: `<label class="own-l" for="dc-text">What was decided</label><textarea id="dc-text" name="text" class="info-input" rows="2" autocapitalize="sentences">${esc(was.text || '')}</textarea>
      <label class="own-l" for="dc-who">Who approved it</label><input id="dc-who" name="who" class="info-input" value="${esc(was.who || '')}" autocomplete="off" inputmode="text" maxlength="80">
      <div class="rp-chips">${people.map((x) => `<button type="button" class="rp-chip${nameKey(x) === nameKey(was.who || '') ? ' on' : ''}" data-who="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <label class="own-l" for="dc-on">When</label><input type="date" id="dc-on" name="on" class="info-input dc-on" value="${esc(was.on || own || todayISO())}">${edit ? '<div class="rl-more"><button value="off" formnovalidate>It isn’t a decision</button></div>' : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: edit ? 'Save' : 'Add', value: 'ok', primary: true }],
    onOpen: (d) => {
      const text = d.querySelector('#dc-text'), who = d.querySelector('#dc-who'), ok_ = d.querySelector('button[value="ok"]');
      for (const x of [text, who]) setInputMode(x);
      const light = () => { for (const b of d.querySelectorAll('[data-who]')) b.classList.toggle('on', nameKey(b.dataset.who) === nameKey(who.value)); };
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-who]'); if (b) { who.value = nameKey(who.value) === nameKey(b.dataset.who) ? '' : b.dataset.who; light(); } });
      who.addEventListener('input', light);
      d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.matches('#dc-text, #dc-who')) { e.preventDefault(); ok_.click(); } });
      d.querySelector('form').addEventListener('submit', (e) => { if (e.submitter && e.submitter.value === 'ok' && !tidy(text.value)) { e.preventDefault(); e.stopImmediatePropagation(); text.focus(); } }, true);
      (text.value ? who : text).focus();
    },
  });
  if (r.value === 'off') return 'off';
  const g = (k) => r.form.elements.namedItem(k).value;
  return r.value === 'ok' ? { text: tidy(g('text')), who: tidy(g('who')).replace(/[()]/g, ''), on: isISODay(g('on')) ? g('on') : own || todayISO() } : null;
}
/** What held the job up, why, and for how long: { text, cause, days, on }, 'off' (it isn't a delay), or null. */
async function delayDialog(was, { own, edit = false }) {
  const r = await dialog({
    title: 'Delay', cls: 'owner-dlg rl-dlg dc-dlg',
    body: `<label class="own-l" for="dl-text">What held the job up</label><textarea id="dl-text" name="text" class="info-input" rows="2" autocapitalize="sentences">${esc(was.text || '')}</textarea>
      <label class="own-l" for="dl-cause">The cause</label><input id="dl-cause" name="cause" class="info-input" value="${esc(was.cause || '')}" placeholder="Pick one, or write your own" autocomplete="off" inputmode="text" maxlength="40">
      <div class="rp-chips">${DL.CAUSES.map((x) => `<button type="button" class="rp-chip" data-cause="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="dl-two"><div><label class="own-l" for="dl-days">Days lost</label><input id="dl-days" name="days" class="info-input" value="${was.days ?? ''}" placeholder="If known" autocomplete="off" inputmode="decimal" maxlength="6"></div>
        <div><label class="own-l" for="dl-on">When it started</label><input type="date" id="dl-on" name="on" class="info-input" value="${esc(was.on || own || todayISO())}"></div></div><p class="kd-err" role="alert"></p>${edit ? '<div class="rl-more"><button value="off" formnovalidate>It isn’t a delay</button></div>' : ''}`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: edit ? 'Save' : 'Add', value: 'ok', primary: true }],
    onOpen: (d) => {
      const q = (s) => d.querySelector(s), text = q('#dl-text'), cause = q('#dl-cause'), days = q('#dl-days'), same = (a, b) => tidy(a).toLowerCase() === tidy(b).toLowerCase();
      for (const x of [text, cause]) setInputMode(x);
      const light = () => { for (const b of d.querySelectorAll('[data-cause]')) b.classList.toggle('on', same(b.dataset.cause, cause.value)); };
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-cause]'); if (b) { cause.value = same(b.dataset.cause, cause.value) ? '' : b.dataset.cause; light(); } });
      d.addEventListener('input', () => { light(); q('.kd-err').textContent = ''; });
      d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && e.target.matches('#dl-text, #dl-cause, #dl-days')) { e.preventDefault(); q('button[value="ok"]').click(); } });
      q('form').addEventListener('submit', (e) => {
        if (!e.submitter || e.submitter.value !== 'ok') return;
        const no = !tidy(text.value) ? [text, ''] : Number.isNaN(lostDays(days.value)) ? [days, 'Write the days as a number, like 2 or 0.5.'] : null;
        if (no) { e.preventDefault(); e.stopImmediatePropagation(); q('.kd-err').textContent = no[1]; no[0].focus(); }
      }, true);
      light(); (text.value ? cause : text).focus();
    },
  });
  if (r.value === 'off') return 'off';
  const g = (k) => r.form.elements.namedItem(k).value;
  return r.value === 'ok' ? { text: tidy(g('text')), cause: tidy(g('cause')), days: lostDays(g('days')), on: isISODay(g('on')) ? g('on') : own || todayISO() } : null;
}
/** Days as they're typed: a number, null for nothing, NaN for what isn't one. */
const lostDays = (s) => { const t = tidy(s).replace(/\s*days?$/i, '').replace(',', '.'); return !t ? null : /^(\d+(\.\d+)?|\.\d+)$/.test(t) && +t > 0 && +t < 1000 ? Math.round(+t * 10) / 10 : NaN; };
/** The two kinds of line: how one is read, asked about and written. */
const MARKS = {
  decision: { of: DC.decisionOf, write: DC.decisionText, ask: (was, n, project, edit) => decisionDialog(was, { people: approvers(n, project), own: n ? ownDay(n) : todayISO(), edit }), lead: 'Decision:', list: 'decisions', as: 'Marked as a decision' },
  delay: { of: DL.delayOf, write: DL.delayText, ask: (was, n, project, edit) => delayDialog(was, { own: n ? ownDay(n) : todayISO(), edit }), lead: 'Delay:', list: 'delays', as: 'Marked as a delay' },
};
/** A line of a day or page: made a decision (or a delay), or the one it is, changed. */
async function decideLine(itemId, kind = '') {
  const n = cur, line = () => (cur === n ? J.itemsOf(n).find((x) => x.id === itemId) : null), it = line();
  if (!it) return;
  const project = projectAt(n, itemId) || (J.isJournal(n) ? dayProject() : ''), tk = J.taskOf(it.text), raw = tk ? tk.rest : it.text, M = MARKS[kind || (DL.delayOf(raw) ? 'delay' : 'decision')], x = M.of(raw), at = raw.search(/(?:\s*\[\[[^\]]+\]\])+\s*$/), g = x ? x.tags : at > 0 ? ' ' + raw.slice(at).trim() : '';
  const r = await M.ask(x || { text: (at > 0 ? raw.slice(0, at) : raw).replace(/^(#{1,3}|>)\s+/, '').trim() }, n, project, !!x);
  if (!r || !line()) return;
  journalUI.done(); pushUndo();
  line().text = (r === 'off' ? x.text : M.write(r, ownDay(n))) + g;
  renderDay(); save();
}
/** In a document: the line you're on, or a new one under it. */
async function decideHere(kind = 'decision') {
  const n = cur, M = MARKS[kind], b0 = lastFocus && blockById(lastFocus.id), b = b0 && b0.type === 'text' ? b0 : n.blocks.filter((x) => x.type === 'text').pop();
  if (!b) return;
  const at = b === b0 ? Math.min(lastFocus.s, b.text.length) : b.text.length, from = b.text.lastIndexOf('\n', at - 1) + 1, z = b.text.indexOf('\n', at), to = z < 0 ? b.text.length : z, line = b.text.slice(from, to), had = b.text, said = b === b0 ? lineHere() : '', x = M.of(line);
  const r = await M.ask(x || { text: said }, n, projectOf(n), !!x);
  if (!r || cur !== n || b.text !== had) return;
  const pre = said ? /^[\s\u00a0]*(?:(?:[•◦▪‣·*–—☐☑✓-]|\d+(?:\.\d+)*[.)])[\s\u00a0]+)?/.exec(line)[0] : BULLET, text = r === 'off' ? x.text : M.write(r, ownDay(n)), fmt = getFmt(b);
  pushUndo();
  const j = joinTexts([...(said ? (from ? [{ text: b.text.slice(0, from - 1), fmt: cutFmt(fmt, 0, from - 1) }] : []) : b.text.trim() ? [{ text: b.text.slice(0, to), fmt: cutFmt(fmt, 0, to) }] : []),
    { text: pre + text, fmt: r === 'off' ? [] : [[pre.length, pre.length + M.lead.length, { b: 1 }]] }, ...(to < b.text.length ? [{ text: b.text.slice(to + 1), fmt: cutFmt(fmt, to + 1, b.text.length) }] : [])]);
  b.text = j.text; setFmt(b, j.fmt);
  renderBlocks(); save();
  toast(r === 'off' ? 'It’s a plain line again' : projectOf(n) ? `In ${projectOf(n)}’s ${M.list}` : M.as, 'Undo', undo);
}
/** ＋ on a project's page: on Today, filed under it. */
async function newMark(kind, project) {
  const M = MARKS[kind], r = await M.ask({}, null, project, false);
  if (!r || r === 'off') return;
  addToday(M.write(r, todayISO()), project);
  drawProject();
  toast('It’s on Today, and in the log');
}
/** A line added to today's page from somewhere else, filed under a project. Returns it. */
function addToday(text, project = '') {
  let n = all.find((x) => J.isJournal(x) && x.day === J.dayKey());
  if (!n) { n = newNote('journal'); n.day = J.dayKey(); n.items = [J.newItem()]; all.unshift(n); }
  const list = J.itemsOf(n), last = list[list.length - 1], ed = n === cur && journalUI.editing, at = ed && ed.ta.selectionStart, had = ed && ed.ta === document.activeElement, t = PR.canTag(project) && rosterKey(PR.lineProject(text, [project])) !== rosterKey(project) ? PR.tagged(text, project) : text;
  if (ed) journalUI.done();
  if (n === cur) pushUndo();
  const it = J.newItem(t);
  if (last && !last.text.trim() && !(ed && ed.id === last.id)) list.splice(list.length - 1, 0, it); else list.push(it);
  if (n === cur) { renderDay(); save(); if (had && J.itemsOf(shownDay()).some((x) => x.id === ed.id)) journalUI.edit(ed.id, at); } else putNote(n);
  return it;
}

// ---------- a quick note from any program (the Windows program: desktop/quick.js) ----------

const quickly = F.IN_PROGRAM && window.notesmithDesktop.quick;
let quickKey = '';
if (quickly) {
  const known = (i) => { quickKey = i.key && !i.taken ? i.key : ''; return i; };
  quickly.info().then(known).catch(() => {});
  quickly.onAsk(() => { const on = dayProject() || (PR.canTag(focusProject()) ? focusProject() : ''), names = projectsInUse().map((x) => x.name).filter(PR.canTag); return { project: on, projects: [...names.filter((x) => x === on), ...names.filter((x) => x !== on)].slice(0, 30) }; });
  quickly.onLine(async ({ text, project, task }) => {
    const p = projectNamed(project) || '', it = addToday((task ? 'TODO ' : '') + tidy(text), p);
    await flush(all.find((n) => J.isJournal(n) && n.day === J.dayKey()));
    return { ok: !!it, say: `${task ? 'A task' : 'It’s'} on Today${p ? `, ${p}` : ''}` };
  });
  quickSetup.known = known;
}
async function quickSetup() {
  let i = quickSetup.known(await quickly.info());
  await dialog({
    title: 'Quick note from any program', cls: 'owner-dlg qn-dlg',
    body: `<p class="dlg-hint">In Bluebeam, Outlook or on a call, press the shortcut. Type one line, press Enter, and it’s on Today for the project you were last in.</p>
      <span class="own-l">Shortcut</span><div class="rp-chips qn-keys"></div><p class="own-n" role="status"></p>
      <label class="qn-stay"><input type="checkbox" name="stay"${i.stay ? ' checked' : ''}> <span><b>Also when Notesmith is closed</b><small>It starts with Windows and waits by the clock. To close it for good, right-click it there.</small></span></label>`,
    buttons: [{ label: 'Done', value: 'ok', primary: true }],
    onOpen: (d) => {
      const draw = () => { d.querySelector('.qn-keys').innerHTML = [...i.keys.map((k) => [k, k]), ['', 'Off']].map(([v, l]) => `<button type="button" class="rp-chip${v === i.key ? ' on' : ''}" data-key="${esc(v)}" aria-pressed="${v === i.key}">${esc(l)}</button>`).join(''); d.querySelector('.own-n').textContent = i.taken ? `Another program uses ${i.key}. Pick a different one.` : ''; };
      d.addEventListener('click', async (e) => { const b = e.target.closest('[data-key]'); if (b) { i = quickSetup.known(await quickly.set({ key: b.dataset.key })); draw(); } });
      d.querySelector('[name="stay"]').addEventListener('change', async (e) => { i = quickSetup.known(await quickly.set({ stay: e.target.checked })); });
      draw();
    },
  });
  if (cur && J.isJournal(cur) && !journalUI.editing) renderDay();
}

/** A series at a glance: its meetings, and every action item with where it stands now and where it came from. */
async function seriesLog(n) {
  const key = seriesKey(n);
  if (!key) return;
  await flush();
  const list = seriesMeetings(key), m = meetingOf(n);
  const name = m.series || n.project || 'Meetings';
  // each item as it stands at the last meeting it was in
  const items = new Map();
  for (const x of list) {
    const no = meetingNo(x, list);
    for (const a of meetingOf(x).actions) {
      if (!a.text.trim()) continue;
      const e = items.get(a.id) || { raised: no, raisedDate: meetingDate(x) };
      items.set(a.id, { ...e, a, num: itemNum(a, no), last: no, lastId: x.id });
    }
  }
  const nk = (e) => e.num.split('.').map((x) => x.padStart(6, '0')).join('.');
  const its = [...items.values()].sort((x, y) => (nk(x) < nk(y) ? -1 : nk(x) > nk(y) ? 1 : 0));
  const openOnes = its.filter((e) => e.a.status !== 'closed');
  const td = (e) => `<tr class="${e.a.status} ${isOverdue(e.a) ? 'overdue' : ''} ${e.a.parent ? 'sub' : ''}"><td>${esc(e.num)}</td><td>${esc(e.a.text)}${e.a.note ? `<div class="sl-note">#${e.last}: ${noteLines(e.a)}</div>` : ''}${e.a.nextAct.trim() ? `<div class="sl-note">Next action: ${esc(e.a.nextAct)}${nextWhoWhen(e.a.nextOwner.trim() ? nextOwnerOf(e.a) : '', e.a.nextDue)}</div>` : ''}</td><td>${esc(e.a.owner)}</td><td>${esc(fmtDue(e.a.created))}</td><td class="sl-due">${esc(fmtDue(e.a.due))}</td><td>${STATUSES[e.a.status]}</td>` +
    `<td><button value="open:${esc(e.lastId)}" class="sl-link">#${e.last}</button></td></tr>`;
  const table = (rows) => rows.length ? `<table class="sl-items"><tr><th>#</th><th>Action item</th><th>Responsible party</th><th>Created</th><th>Target</th><th>Status</th><th>Last at</th></tr>${rows.map(td).join('')}</table>` : '<p class="ai-none">None.</p>';
  const topics = seriesTopics(list), su = setupOf(key, seriesName(list)), nx = seriesNext(list), ready = nx && nx.n && nx.n !== cur ? nx.n : null;      // the next one's agenda, started already
  const r = await dialog({
    title: `${name}${n.project && m.series ? ' · ' + n.project : ''}`,
    cls: 'dlg-wide series-dlg',
    body: `<p class="sl-kind">${MT.sidePill(su.ext)}<button value="setup" class="linkish">⚙ Set up this meeting</button></p>${[K.EVERY.find(([v]) => v === su.every && v), su.where].some(Boolean) ? `<p class="mt-say">${esc([su.every && K.EVERY.find(([v]) => v === su.every)[1], su.where].filter(Boolean).join(' · '))}</p>` : ''}
      <div class="sec-title">Meetings (${list.length})</div>
      <ul class="sl-meetings">${list.map((x) => { const xm = meetingOf(x), k = openActions(x); return `<li><button value="open:${esc(x.id)}" class="${x === n ? 'on' : ''}">
        <b>#${meetingNo(x, list)}</b><span>${esc(noteTitle(x))}</span><i>${esc(typeOf(x).label)} · ${esc(fmtCreated(xm.when || x.created))}${k ? ` · ${k} open` : ''}${sentOn(x) ? ` · sent ${esc(fmtDue(sentOn(x)))}` : ''}</i></button>${agendaCopyOf(x) ? `<button value="open:${esc(agendaCopyOf(x).id)}" class="sl-agenda">📄 Agenda, as it was</button>` : ''}</li>`; }).join('')}</ul>
      <div class="sec-title">Open action items (${openOnes.length})</div>${table(openOnes)}
      <details class="sl-closed"><summary>Closed (${its.length - openOnes.length})</summary>${table(its.filter((e) => e.a.status === 'closed'))}</details>
      ${topics.length ? `<div class="sec-title">Topics: the notes of every meeting (${topics.length})</div><ul class="sl-topics">${topics.map((t, i) => { const w = t.entries.filter((e) => e.text).length, last = t.entries[t.entries.length - 1]; return `<li><button value="topic:${i}"><b>${esc(t.name)}</b><i>${w ? `notes at ${w} meeting${w > 1 ? 's' : ''}` : 'nothing written yet'}${last && last.closed ? ` · closed at #${last.no}` : ''}</i></button></li>`; }).join('')}</ul>` : ''}`,
    buttons: [{ label: 'Close', value: 'cancel' }, ready ? { label: `Open ${typeOf(ready).id === 'agenda' ? 'agenda' : 'minutes'}${meetingNo(ready, list) ? ' #' + meetingNo(ready, list) : ''}`, value: 'open:' + ready.id, primary: true } : { label: '＋ Next meeting', value: 'next', primary: true }],
  });
  if (r.value === 'setup') { await seriesSetup(key, list); seriesLog(n); }
  else if (r.value === 'next') nextInSeries(list[list.length - 1] || n);
  else if (r.value && r.value.startsWith('topic:')) { const t = topics[+r.value.slice(6)]; if (t) topicLog(n, t.match, t.name); }
  else if (r.value && r.value.startsWith('open:')) location.hash = '#/n/' + r.value.slice(5);
}

/** An agenda, after the meeting: the same document becomes the minutes (its items, notes, files and people stay). */
async function toMinutes(quiet = false) {
  if (!cur || typeOf(cur).id !== 'agenda' || cur.agendaOf) return;
  const n = cur, was = agendaCopyOf(n);
  await flush();
  // the agenda as it was sent: kept, read-only, beside the minutes (converted again: the newest one)
  if (was) dropNote(was);
  const copy = { ...JSON.parse(JSON.stringify(n)), id: uid('n'), agendaOf: n.id, keptAt: now(), updated: now() };
  all.unshift(copy);
  await noteStore.put(JSON.parse(JSON.stringify(copy))).catch((e) => toast('Could not save: ' + e.message));
  if (cur !== n) return;
  pushUndo();
  cur.type = 'meeting';
  renderInfo();
  save();
  renderList();
  if (!quiet) toast('Now meeting minutes. The agenda is kept as it was (📄 above)', 'Undo', () => { if (cur === n) undo(); dropNote(copy); renderInfo(); renderList(); }, 7000);
}
/** The agenda kept when a document became the minutes, or null. */
const agendaCopyOf = (n) => (n ? all.find((x) => x.agendaOf === n.id) || null : null);
function dropNote(n) {
  all = all.filter((x) => x !== n);
  noteStore.delete(n.id).catch(() => {});
}
/** A kept agenda can't be changed: what's on its page only reads. */
function freezePage() {
  const on = !!(cur && cur.agendaOf);
  document.body.classList.toggle('frozen', on);
  $('#note-title').readOnly = on;
  if (!on) return;
  for (const f of $$('#note-page textarea, #note-page .rich, #note-page input, #ai-side textarea, #ai-side .rich, #ai-side input, #ai-card textarea, #ai-card .rich, #ai-card input')) f.readOnly = true;
  for (const f of $$('#note-page select, #ai-side select, #ai-card select')) f.disabled = true;
}

// ---------- photo sizes ----------

/** Give a photo a size: a share of the page's width (20 to 100%), or null: as wide as fits. */
function setPhotoSize(b, pct) {
  pct = pct ? Math.max(20, Math.min(100, Math.round(pct))) : null;
  if ((b.pct || null) !== pct) {
    pushUndo();
    if (pct) b.pct = pct; else delete b.pct;
    save();
  }
  const fig = $(`.blk-photo[data-id="${CSS.escape(b.id)}"]`);
  if (!fig) return;
  fig.querySelector('.ph-frame').style.width = photoWidth(b);
  fig.querySelector('.ph-grip').setAttribute('aria-label', gripLabel(b));
  snapBlock(fig);
}
const PHOTO_SIZES = [['Small (⅓ of the page)', 33], ['Medium (½)', 50], ['Large (¾)', 75], ['Full width', 100]];
function photoSizeItems(b) {
  const own = b.pct && !PHOTO_SIZES.some(([, p]) => p === b.pct);
  return [{ note: 'Size (or drag the ⤡ corner)' },
    ...PHOTO_SIZES.map(([label, p]) => ({ label, value: 'sz:' + p, checked: b.pct === p })),
    ...(own ? [{ label: `${b.pct}%, as you sized it`, value: 'sz:' + b.pct, checked: true }] : []),
    { label: 'Auto (fits on the screen)', value: 'sz:auto', checked: !b.pct }];
}
function pickSize(b, v) { if (typeof v === 'string' && v.startsWith('sz:')) setPhotoSize(b, v === 'sz:auto' ? null : +v.slice(3)); }

// drag a photo's ⤡ corner to resize it, with a finger or the Pencil (a tap offers the sizes)
let gripT = -Infinity;      // when a drag last ended: the click that comes with it isn't a tap
blocksEl.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.ph-grip');
  if (!grip || !cur) return;
  e.stopPropagation();                                   // a resize, not a scroll
  if (e.pointerType === 'mouse') e.preventDefault();
  const fig = grip.closest('.blk-photo'), frame = grip.parentElement, b = blockById(fig.dataset.id);
  if (!b) return;
  const colW = fig.clientWidth || 1, w0 = frame.getBoundingClientRect().width, ar = (b.w || 4) / (b.h || 3);
  const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
  let pct = null;
  try { grip.setPointerCapture(id); } catch {}
  const tip = el('<span class="ph-tip" aria-hidden="true"></span>');
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    const dx = ev.clientX - x0, dy = (ev.clientY - y0) * ar;           // down the photo counts as across it
    if (pct == null && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;   // a tap, so far
    if (pct == null) { frame.append(tip); fig.classList.add('resizing'); }
    pct = Math.max(20, Math.min(100, Math.round((w0 + (Math.abs(dx) >= Math.abs(dy) ? dx : dy)) / colW * 100)));
    for (const s of [25, 33, 50, 67, 75, 100]) if (Math.abs(pct - s) <= 2) pct = s;    // the usual sizes hold on a little
    frame.style.width = pct + '%';
    tip.textContent = pct + '%';
    snapBlock(fig);
  };
  const end = (ev) => {
    if (ev.pointerId !== id) return;
    grip.removeEventListener('pointermove', move);
    grip.removeEventListener('pointerup', end);
    grip.removeEventListener('pointercancel', end);
    tip.remove();
    fig.classList.remove('resizing');
    if (pct == null) return;                             // a tap: the sizes come with the click
    gripT = performance.now();
    setPhotoSize(b, pct);
  };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
});

$('#undo').addEventListener('click', undo);
// Ctrl+Z undoes and Ctrl+Y (or Ctrl+Shift+Z) redoes, in the page as on the ↶ ↷ buttons (⌘ on a Mac or an iPad's keyboard).
// Writing in the page is one step at a time, like the buttons; fields outside the page (search, a dialog) keep their own.
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase(), back = k === 'z' && !e.shiftKey, fwd = (k === 'z' && e.shiftKey) || (k === 'y' && !e.shiftKey);
  if (!back && !fwd) return;
  const t = e.target;
  if (document.querySelector('dialog[open]') || !$('#pad').hidden) return;
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.closest('#note-page, #ai-side')) return;
  e.preventDefault();
  e.stopPropagation();
  // nothing of this page to undo, but something just deleted (a note, say): bring it back
  const tb = $('#toast:not([hidden]) button');
  if (back && (!cur || !hist.undo.length) && tb && tb.textContent === 'Undo') { tb.click(); return; }
  if (!cur) return;
  if (back) undo(); else redo();
}, true);
$('#redo').addEventListener('click', redo);

// ---------- the Style panel ----------

let stylePanel = null;

function closeStylePanel() {
  if (!stylePanel) return;
  stylePanel.panel.remove();
  stylePanel.scrim.remove();
  stylePanel = null;
  $('#style-btn').setAttribute('aria-expanded', 'false');
}

function syncStylePanel() {
  if (!stylePanel || !cur) return;
  const st = noteStyle(cur), { plain } = shownStyle(st);
  for (const [k, sel] of [['font', '[data-font]'], ['size', '[data-fs]'], ['color', '[data-ink]'], ['paper', '[data-paper]'], ['lines', '[data-lines]'], ['spacing', '[data-spacing]']]) {
    for (const b of $$(sel, stylePanel.panel)) b.setAttribute('aria-pressed', String(Object.values(b.dataset)[0] === (plain(k) ? '' : String(st[k]))));
  }
  $('.sp-size', stylePanel.panel).textContent = st.size + ' pt';
  $('.sp-lines', stylePanel.panel).hidden = !!PP.kindOf(st.paper);       // (a lined or graph paper has its own)
  $('.sp-real', stylePanel.panel).hidden = !PP.GRAPH[st.paper];
}

/** A paper to pick, as it looks. */
const paperSwatch = (k, pp, c = PP.SHEETS[k] ? PP.colorsOf(k, LK.look(), agedColor) : LK.isPro() ? LK.paperFor(pp) : { bg: agedColor(pp.bg, 'paper'), rule: agedColor(pp.rule, 'rule'), margin: agedColor(pp.margin, 'margin') }) => `<button type="button" class="sp-paper" data-paper="${k}"${PP.kindOf(k) ? ` data-sheet="${PP.kindOf(k)}"` : ''} aria-label="${esc(pp.say || pp.label)}" title="${esc(pp.say || pp.label)}"
    style="--pbg:${c.bg};--prule:${c.rule};--pmargin:${c.margin};--psmall:${c.small || ''};--pband:${c.band || ''};--pheavy:${c.heavy || ''};--pbox:${pp.box ? pp.box * 40 : 0}px"><span>${esc(pp.label)}</span></button>`;
function openStylePanel() {
  if (stylePanel) return closeStylePanel();
  const pro = LK.isPro(), its = LK.LOOKS[LK.look()].label, shade = (c) => (pro ? LK.readable(c) : agedColor(c, 'ink'));
  const panel = el(`<div class="style-panel" role="dialog" aria-label="Style">
    <div class="sp-head"><b>Style</b><button type="button" class="sp-close" aria-label="Close">Done</button></div>
    <div class="sp-sec"><h3>Font</h3><div class="sp-fonts">${pro ? `<button type="button" data-font="" style="font-family:${LK.OWN_FONT}">${its}’s own</button>` : ''}${Object.entries(FONTS).map(([k, f]) =>
      `<button type="button" data-font="${k}" style="font-family:${esc(f.css)}">${esc(f.label)}</button>`).join('')}</div></div>
    <div class="sp-sec"><h3>Font size</h3>
      <div class="sp-stepper"><button type="button" data-step="-1" aria-label="Smaller">A−</button>
        <span class="sp-size" aria-live="polite"></span>
        <button type="button" data-step="1" aria-label="Bigger">A+</button></div>
      <div class="sp-sizes">${FONT_SIZES.map((n) => `<button type="button" data-fs="${n}">${n}</button>`).join('')}</div></div>
    <div class="sp-sec"><h3>Ink color</h3><div class="sp-inks">${pro ? `<button type="button" class="swatch" data-ink="" style="--c:${LK.ownInk()}" aria-label="${its}’s own" title="${its}’s own"></button>` : ''}${INKS.map(([c, n]) =>
      `<button type="button" class="swatch" data-ink="${c}" style="--c:${shade(c)}" aria-label="${n}" title="${n}"></button>`).join('')}</div></div>
    <div class="sp-sec"><h3>Lined paper</h3><div class="sp-papers">${Object.keys(PP.LINED).map((k) => paperSwatch(k, PAPERS[k])).join('')}</div></div>
    <div class="sp-sec"><h3>Graph paper</h3><div class="sp-papers sp-graphs">${Object.keys(PP.GRAPH).map((k) => paperSwatch(k, PAPERS[k])).join('')}</div><p class="sp-real" hidden>The boxes are their real size. <button type="button" class="sp-ruler">Check with a ruler…</button></p></div>
    <div class="sp-sec"><h3>Colors</h3><div class="sp-papers">${pro ? paperSwatch('', { label: its + '’s own' }, LK.paperFor(null, true)) : ''}${TINTS.map((k) => paperSwatch(k, PAPERS[k])).join('')}</div></div>
    <div class="sp-sec sp-lines"><h3>Lines</h3><div class="sp-seg">${Object.entries(LINES).map(([k, l]) =>
      `<button type="button" data-lines="${k}">${l}</button>`).join('')}</div></div>
    <div class="sp-sec"><h3>Line spacing</h3><div class="sp-seg">${Object.entries(SPACINGS).map(([k, [l]]) =>
      `<button type="button" data-spacing="${k}">${l}</button>`).join('')}</div></div>
    <p class="sp-note">New notes start with the look you pick here.</p>
  </div>`);
  const scrim = el('<div class="menu-scrim"></div>');
  document.body.append(scrim, panel);
  stylePanel = { panel, scrim };
  $('#style-btn').setAttribute('aria-expanded', 'true');
  // beside the button on iPad; a sheet at the bottom on iPhone
  if (innerWidth >= 600) {
    const r = $('#style-btn').getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, r.left)) + 'px';
    panel.style.bottom = Math.max(8, innerHeight - r.top + 8) + 'px';
  } else panel.classList.add('sheet');
  scrim.addEventListener('pointerdown', (e) => { e.preventDefault(); closeStylePanel(); });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('sp-close')) return closeStylePanel();
    if (b.classList.contains('sp-ruler')) { closeStylePanel(); PP.rulerDialog(() => { applyStyle(); renderBlocks(); }); return; }
    const d = b.dataset;
    if ('font' in d) setStyle({ font: d.font || null });
    else if (d.fs) setStyle({ size: Number(d.fs) });
    else if (d.step) {
      const now = noteStyle(cur).size, up = Number(d.step) > 0;
      const next = up ? FONT_SIZES.find((n) => n > now) : [...FONT_SIZES].reverse().find((n) => n < now);
      if (next) setStyle({ size: next });
    }
    else if ('ink' in d) setStyle({ color: d.ink || null });
    else if ('paper' in d) setStyle({ paper: d.paper || null });
    else if (d.lines) setStyle({ lines: d.lines });
    else if (d.spacing) setStyle({ spacing: d.spacing });
    syncStylePanel();
  });
  syncStylePanel();
}
$('#style-btn').addEventListener('click', () => { if (cur) openStylePanel(); });

// ---------- hiding the notes list (iPad) ----------

function applyListHidden() {
  const hidden = pref('listHidden', 'false') === 'true';
  document.body.classList.toggle('list-hidden', hidden);
  const b = $('#side-btn');
  b.setAttribute('aria-pressed', String(hidden));
  b.setAttribute('aria-label', hidden ? 'Show notes list' : 'Hide notes list');
  b.title = b.getAttribute('aria-label');
}
$('#side-btn').addEventListener('click', () => {
  if (document.body.classList.contains('side-list-away')) { closeSide(); return; }   // the list stepped aside for the notes
  setPref('listHidden', pref('listHidden', 'false') === 'true' ? 'false' : 'true');
  applyListHidden();
  requestAnimationFrame(() => { if (cur) renderBlocks(); });   // the page changed width
});

// ---------- notebook covers (the list) ----------

const COVERS = {
  navy: ['Navy', '#26344f'], red: ['Red', '#7c2323'], green: ['Green', '#25472f'],
  brown: ['Brown leather', '#5a3b26'], black: ['Black', '#26262a'], purple: ['Purple', '#4a2c5e'],
};
const coverKey = () => pref('cover', isAged() ? 'brown' : 'navy');
function applyCover() {
  const c = COVERS[coverKey()] || COVERS.navy;
  document.documentElement.style.setProperty('--cover', c[1]);
}

// ---------- export, backup ----------

const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});
const safeName = (s) => s.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120) || 'Note';
/**
 * The name an export is saved under: the meeting's date (or the day it was made), the project, and the title,
 * as in “2026.12.09 - 45 Malta - Weekly Team Check-In”. A title that starts with the project doesn't say it twice.
 */
function exportName(n) {
  const day = dayOf((isMeeting(n) && meetingOf(n).when) || n.created).replace(/-/g, '.');
  const title = noteTitle(n), p = tidy(n.project);
  const t = p && title.toLowerCase().startsWith(p.toLowerCase()) ? title.slice(p.length).replace(/^[\s\-–—:·|]+/, '') || title : title;
  return [day, p && t !== title ? p : p && !title.toLowerCase().includes(p.toLowerCase()) ? p : '', t].filter(Boolean).join(' - ');
}

/** A hanging file, in the export: about as far in as its line's text. */
const hangStyle = (b) => (b.pre ? ` style="margin-left:${[...b.pre].reduce((w, c) => w + (c === '\t' ? 2 : /[ \u00a0]/.test(c) ? 0.3 : 0.6), 0).toFixed(1)}em"` : '');
function noteText(n) {
  let actStart = 0, actLines = null;
  const out = [noteTitle(n), [typeOf(n).label, n.project, fmtCreated(n.created)].filter(Boolean).join(' · ')];
  if (RL.isRecord(n)) out.push(...RL.facts(n, recordWords()).map(([k, v]) => `${k}: ${v}`));
  if (n.mail) out.push(...ML.mailWords(n.mail, mailDay).map(([k, v]) => `${k}: ${v}`));
  if (CK.isCheck(n)) { const c = CK.checkOf(n); out.push(CK.tally(c.items).text, ...CK.words(c, wentTo).map((w) => w.head || `  ${w.mark} ${w.text}${w.more ? ` (${w.more})` : ''}`)); }
  if (isMeeting(n)) {
    const m = meetingOf(n), no = meetingNo(n), sl = seriesLabel(n);
    if (sl) out.push('Meeting: ' + sl);
    if (onlyInside(n)) out.push('Internal, not for distribution');
    if (m.when) out.push('When: ' + fmtCreated(m.when));
    if (m.purpose) out.push('Purpose: ' + m.purpose);
    if (m.location) out.push('Location: ' + m.location);
    if (m.attendees.length) out.push('Attendees: ' + m.attendees.map((a) => personLabel(a) + (a.at ? ` – ${ATTEND[a.at]}` : '')).join(', '));
    if (m.next) out.push('Next meeting: ' + fmtCreated(m.next));
    actStart = out.length;
    const tag = numTag(n), line = (a) => `${tag + itemNum(a, no)}. ${a.text}${a.owner ? ' — ' + a.owner : ''}${a.created ? ' — created ' + fmtDue(a.created) : ''}${a.due ? ' — target ' + fmtDue(a.due) : ''}${a.status !== 'open' ? ` (${STATUSES[a.status].toLowerCase()})` : ''}`;
    const sec = actionSections(m.actions), old = sec.old.filter((a) => a.text.trim()), fresh = sec.fresh.filter((a) => a.text.trim());
    const ind = (a) => (isKid(a, m.actions) ? '   ' : '');
    if (old.length) {
      out.push('Open items from earlier meetings:');
      for (const a of old) {
        out.push(ind(a) + line(a));
        if (a.note.trim()) out.push('   This meeting:\n      ' + a.note.trim().replace(/\n/g, '\n      '));
        if (a.nextAct.trim()) out.push('   Next action: ' + a.nextAct.trim() + nextWhoWhen(a.nextOwner.trim() ? nextOwnerOf(a) : '', a.nextDue, true));
        const p = pastOf(a, n);
        if (p.raised) out.push('   ' + p.raised);
        if (p.any && !a.note.trim() && !a.nextAct.trim() && !a.files.length && typeOf(n).id !== 'agenda') out.push('   No update at this meeting');
        for (const e of p.list) out.push(`   Previous meeting ${e.when}${e.status === 'hold' ? ' (on hold)' : ''}:${e.note ? '\n      ' + e.note.replace(/\n/g, '\n      ') : ''}${e.files.length ? '\n      Files: ' + e.files.join(', ') : ''}`);
        if (p.before) out.push('   ' + p.before);
      }
    }
    if (fresh.length) {
      out.push(old.length ? 'New action items:' : 'Action items:');
      for (const a of fresh) { out.push(ind(a) + line(a)); if (a.note.trim()) out.push('   Notes: ' + a.note.trim().replace(/\n/g, '\n          ')); if (a.nextAct.trim()) out.push('   Next action: ' + a.nextAct.trim() + nextWhoWhen(a.nextOwner.trim() ? nextOwnerOf(a) : '', a.nextDue, true)); }
    }
    const anchor = actionsAnchor(n);
    if (anchor) actLines = out.splice(actStart);
  }
  if (typeOf(n).id === 'clue') {
    const s = clueSummary(n);
    out.push(...s.answer);
    if (s.log.length) out.push('Suggestions:', ...s.log);
    if (s.notes.length) out.push('Notes:', ...s.notes);
  }
  out.push('');
  if (J.isOutline(n)) return out.concat(J.journalLines(n)).join('\n').trim() + '\n';
  const empty = emptySections(n.blocks), agenda = typeOf(n).id === 'agenda';
  let pk = 0, item = 0;
  for (const b of n.blocks) {
    if (b.type === 'text') {
      const here = actLines && actLines.length && b === actionsAnchor(n);
      if (b.head && (agenda || !empty.has(b.id) || here)) out.push('', agenda ? `${++item}. ${b.head}` : b.head.toUpperCase());
      if (here) out.push(...actLines);
      const side = !isMeeting(n) && noteStyle(n).paper === 'cue' ? PP.sideOf(b) : [];
      if (b.text.trim()) out.push(b.text.replace(/\u00a0/g, ' ').split('\n').map((l, i) => (side[i] ? `${l}  [${side[i]}]` : l)).join('\n'));
    } else if (b.type === 'ink') out.push(b.recognized ? b.recognized : '[Handwriting]');
    else if (b.type === 'file') out.push(`${(b.pre || '').replace(/[^\t]/g, ' ')}[File: ${b.name}]`);
    else out.push(`[Photo ${++pk}${b.desc ? ': ' + b.desc : ''}]`);
  }
  return out.join('\n').trim() + '\n';
}

async function exportHTML(n) {
  const { html } = await noteHTML(n);
  if (await shareFile(new File([html], safeName(exportName(n)) + '.html', { type: 'text/html' })) && isMinutes(n) && !sentOn(n)) toast('Did that send the minutes?', 'Mark as sent', () => markSent(n, true), 9000);
}
// ---------- the minutes (and agenda) as a document: landscape Letter, your letterhead, a clear action items table ----------

/** Your letterhead for minutes and agendas: { logo (an image, as a data: URL), company, tagline }. Kept on this device only. */
function letterhead() {
  try { const v = JSON.parse(pref('letterhead', '')); if (v && typeof v === 'object') return { logo: String(v.logo || ''), company: String(v.company || ''), tagline: String(v.tagline || '') }; } catch {}
  return { logo: '', company: '', tagline: '' };
}
/** Set the letterhead: a logo (made no bigger than it needs to be), the company's name and a tagline. */
async function letterheadDialog() {
  const lh = letterhead();
  let logo = lh.logo;
  const r = await dialog({
    title: 'Letterhead for minutes and agendas',
    cls: 'lh-dlg',
    body: `<p>At the top of minutes and agendas saved as a PDF, emailed or exported. Kept on this ${F.IN_PROGRAM ? 'computer' : 'device'} only.</p>
      <div class="lh-prev"></div>
      <div class="lh-btns"><button type="button" class="lh-pick">Choose a logo…</button><button type="button" class="lh-clear">Remove the logo</button><input type="file" accept="image/*" hidden></div>
      <label class="lbl" for="lh-co">Company (at the foot of each page)</label><input id="lh-co" name="company" class="info-input" value="${esc(lh.company)}" placeholder="Your company" autocomplete="off">
      <label class="lbl" for="lh-tg">Tagline under the logo</label><input id="lh-tg" name="tagline" class="info-input" value="${esc(lh.tagline)}" placeholder="Optional" autocomplete="off">`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save', value: 'ok', primary: true }],
    onOpen: (d) => {
      const prev = $('.lh-prev', d), inp = $('input[type=file]', d);
      const show = () => {
        prev.innerHTML = logo ? `<img src="${esc(logo)}" alt="Logo">` : '<span>No logo</span>';
        const t = $('#lh-tg', d).value.trim();
        if (t) prev.append(el(`<div class="lh-tag">${esc(t)}</div>`));
        $('.lh-clear', d).hidden = !logo;
      };
      $('#lh-tg', d).addEventListener('input', show);
      $('.lh-pick', d).addEventListener('click', () => inp.click());
      $('.lh-clear', d).addEventListener('click', () => { logo = ''; show(); });
      inp.addEventListener('change', async () => {
        const f = inp.files[0];
        if (!f) return;
        try { logo = await logoURL(f); show(); } catch { toast('That picture couldn’t be read'); }
      });
      show();
    },
  });
  if (r.value !== 'ok') return;
  setPref('letterhead', JSON.stringify({ logo, company: tidy(r.form.elements.company.value), tagline: tidy(r.form.elements.tagline.value) }));
  toast('Letterhead saved: it’s on the next minutes you save or email');
}
/** A logo picture, at most 900 px wide, as a PNG data: URL (kept small, it lives in the settings). */
function logoURL(file) {
  return new Promise((res, rej) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 900 / img.naturalWidth), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      res(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('image')); };
    img.src = u;
  });
}
/** Text with the app's bullets and numbers (• – ›, 1. a. i.) as lists with hanging indents, in its formatting; other lines as they are. */
function richText(text, fmt = []) {
  const t = String(text || '').replace(/\s+$/, '');
  return stepLevels(linesOf(t, fmt)).map((l) => l.kind ? `<div class="li" style="--l:${l.lvl}"><span class="mk">${esc(l.mark)}</span><span>${l.html}</span></div>`
    : l.text.trim() ? `<div class="ln" style="--l:${l.lvl}">${l.html.trim()}</div>` : '<div class="gap"></div>').join('');
}
const longDay = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); };
const timeOf = (iso) => { const d = new Date(iso); return isNaN(d) || !/T\d/.test(iso) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
const PILL = { open: 'o', hold: 'h', closed: 'c' };
/** What goes at the foot of each page of a meeting's PDF (the program prints it, with the page number). */
function minutesFoot(n) {
  const title = noteTitle(n), proj = n.project && !title.toLowerCase().includes(n.project.toLowerCase()) ? n.project + ' · ' : '';
  return { left: proj + title + ' · ' + (typeOf(n).id === 'agenda' ? 'Agenda' : 'Minutes'), company: letterhead().company };
}
/** A file in the minutes, as a card: in a PDF from the program, a click opens (or saves) the copy kept in the PDF. */
function fileCard(name, p, att, style = '') {
  const i = p ? att.files.push(p) - 1 : -1;
  const href = i < 0 || att.mail ? '' : att.embed ? `https://notesmith.attach/${i}` : fileURL(p);
  const how = att.mail && p ? 'Attached to the email' : i < 0 ? 'Attached in Notesmith' : att.embed ? 'Saved in this PDF · opens in Acrobat or Bluebeam' : esc(F.folderOf(p));
  return `${href ? `<a class="card" href="${esc(href)}"` : '<div class="card"'} title="${esc(name)}"${style}><span class="bdg b-${F.kindOf(name)}">${esc(F.badge(name))}</span><span><span class="fn">${esc(name)}</span><span class="how">📎 ${how}</span></span>${href ? '</a>' : '</div>'}`;
}
/** The action items, for the minutes: in two groups (from earlier meetings, then new), status, notes, next action, files, and under each what earlier meetings said. */
function minutesActions(n, att) {
  const m = meetingOf(n), no = meetingNo(n);
  const sec = actionSections(m.actions), old = sec.old.filter((a) => a.text.trim()), now_ = sec.fresh.filter((a) => a.text.trim());
  if (!old.length && !now_.length) return '';
  const all_ = [...old, ...now_], tally = Object.keys(STATUSES).map((k) => [k, all_.filter((a) => a.status === k).length]).filter(([, c]) => c);
  const card = (f) => fileCard(f.name, att && att.paths.get(f.media), att);
  const when = meetingTag(no, meetingDate(n)), agenda = typeOf(n).id === 'agenda', tag = numTag(n);
  // an item: what's new at this meeting beside it; what was written at earlier ones in a gray band under it, by meeting
  const item = (a) => {
    const p = pastOf(a, n);
    const said = [a.note.trim() ? richText(a.note, getFmt(a, 'note')) : '',
      a.nextAct.trim() ? `<div class="next"><b>Next action</b>${nextWhoWhen(a.nextOwner.trim() ? nextOwnerOf(a) : '', a.nextDue)}: ${esc(a.nextAct.trim())}</div>` : '',
      a.files.map(card).join('')].join('');
    const notes = said ? (p.any ? `<div class="now"><b>This meeting</b> ${esc(when)}</div>` : '') + said : p.any && !agenda ? '<div class="none">No update at this meeting</div>' : '';
    const past = p.list.map((e) => `<div class="pe"><div class="pw">${esc(e.when)}${e.status === 'hold' ? '<br><span class="pill h">On hold</span>' : ''}</div><div>${e.note ? richText(e.note, e.noteFmt) : ''}${e.files.length ? `<div class="pf">📎 ${e.files.map(esc).join(', ')}</div>` : ''}</div></div>`).join('');
    // a long one may go on to the next page; the rest are kept in one piece
    const tall = p.list.reduce((k, e) => k + 1 + e.note.split('\n').length, 0) > 16;
    return `<tbody class="item${tall ? ' tall' : ''}"><tr class="${isKid(a, m.actions) ? 'kid' : ''} ${a.status}${past ? ' more' : ''}"><td class="n">${tag ? `<span class="kd">${esc(tag.trim())}</span> ` : ''}${esc(itemNum(a, no))}</td><td class="it">${esc(a.text)}${p.raised ? `<div class="rz">${esc(p.raised)}</div>` : ''}</td><td>${esc(a.owner)}</td><td>${esc(fmtDue(a.created))}</td><td>${esc(fmtDue(a.due))}</td><td><span class="pill ${PILL[a.status]}">${STATUSES[a.status]}</span></td><td class="nt">${notes}</td></tr>
${past ? `<tr class="past"><td></td><td colspan="6"><div class="pb"><div class="ph">Previous meetings</div>${past}${p.before ? `<div class="pf">${esc(p.before)}</div>` : ''}</div></td></tr>` : ''}</tbody>`;
  };
  const grp = (t) => `<tbody class="gh"><tr class="grp"><td colspan="7">${t}</td></tr></tbody>`;
  return `<section class="acts"><div class="acts-top"><h2>Action items</h2><div class="tally">${tally.map(([k, c]) => `<span class="pill ${PILL[k]}">${c} ${STATUSES[k].toLowerCase()}</span>`).join('')}</div></div>
<table class="ai"><colgroup><col style="width:7%"><col style="width:23%"><col style="width:11%"><col style="width:7%"><col style="width:9%"><col style="width:8%"><col></colgroup>
<thead><tr><th>#</th><th>Action item</th><th>Responsible</th><th>Created</th><th>Target</th><th>Status</th><th>Notes &amp; attachments</th></tr></thead>
${old.length ? grp('Open items from earlier meetings') + old.map(item).join('') : ''}${now_.length ? (old.length ? grp('New action items') : '') + now_.map(item).join('') : ''}</table></section>`;
}
const MINUTES_CSS = `
@page{size:letter landscape;margin:.5in .55in .6in}
:root{--red:#AD2230;--ink:#1d2330;--mute:#5d6472;--rule:#d9dce3;--soft:#f4f5f8;--band:#2a3142;--o:#1f5fbf;--ob:#e7effb;--h:#9a6200;--hb:#fdf1d8;--c:#1d7a46;--cb:#e3f4ea}
*{box-sizing:border-box}html{background:#fff}
body{margin:0 auto;max-width:10in;padding:24px 16px 40px;background:#fff;color:var(--ink);font:12.5px/1.45 Calibri,"Segoe UI",Carlito,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media print{body{max-width:none;padding:0}}
a{color:#1a56db;text-decoration:none}
.stamp{text-align:center;margin:0 0 6px}.stamp img{max-width:2.1in;max-height:.95in;display:block;margin:0 auto}
.stamp .tg{font-family:"Times New Roman",Times,serif;font-style:italic;color:var(--red);font-size:13px;margin-top:2px}
.kind{text-align:center;font:700 10.5px/1 "Segoe UI",Arial,sans-serif;letter-spacing:.32em;color:var(--red);margin:8px 0 5px}.inside{text-align:center;font:600 11.5px/1.3 "Segoe UI",Arial,sans-serif;color:var(--mute);margin:0 0 4px}
h1{text-align:center;font:600 23px/1.2 "Segoe UI",Calibri,Arial,sans-serif;margin:0}
.when{text-align:center;color:var(--mute);margin:3px 0 12px;font-size:13px}
.facts{display:grid;grid-template-columns:repeat(var(--k),1fr);border:1px solid var(--rule);border-radius:6px;margin:0 0 10px;break-inside:avoid}
.facts div{padding:6px 12px;border-left:1px solid var(--rule)}.facts div:first-child{border-left:0}
.cap,.facts b{display:block;font:700 9px/1.2 "Segoe UI",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--mute);margin-bottom:2px}
.purpose{margin:0 0 12px;padding:7px 12px;background:var(--soft);border-left:3px solid var(--red);border-radius:0 6px 6px 0;break-inside:avoid}
.cols{display:grid;grid-template-columns:3.1in 1fr;gap:22px;align-items:start}
.cols.one{grid-template-columns:1fr}
h3{font:700 10.5px/1.2 "Segoe UI",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:var(--band);margin:0 0 6px;padding-bottom:4px;border-bottom:1px solid var(--rule);break-after:avoid}
.people{border-collapse:collapse;width:100%}.people td{padding:3px 6px;border-bottom:1px solid #eceef2;vertical-align:top}
.people td:last-child{text-align:right;white-space:nowrap;font-weight:600}.people .co{color:var(--mute);font-size:11px}
.present{color:var(--c)}.absent{color:#a23a3a}.remote{color:var(--mute)}
.sec{margin:0 0 10px}.sec h4{font-size:13.5px;margin:0 0 2px;break-after:avoid}.sec h4 .no{color:var(--red)}
.li{display:flex;gap:6px;margin-left:calc(var(--l) * 18px)}.li .mk{flex:none;min-width:12px;color:var(--mute)}.ln{margin-left:calc(var(--l) * 18px)}.gap{height:6px}
.att{margin:4px 0 8px}.att a{color:#1a56db}.att .where{font-size:11px;color:var(--mute)}
figure{margin:6px 0 12px;break-inside:avoid}figure img{display:block;max-width:100%;max-height:5in;height:auto;border-radius:6px}figcaption{font-size:12px;color:var(--mute);margin-top:4px}.ink svg{max-width:100%;height:auto}
.acts{margin-top:18px}.acts-top{display:flex;align-items:baseline;justify-content:space-between;margin:0 0 6px;break-after:avoid}
.acts h2{font:600 17px/1.2 "Segoe UI",Arial,sans-serif;margin:0}.tally{display:flex;gap:6px}
.pill{display:inline-block;padding:2px 9px;border-radius:999px;font:600 10px/1.5 "Segoe UI",Arial,sans-serif;white-space:nowrap}
.pill.o{background:var(--ob);color:var(--o)}.pill.h{background:var(--hb);color:var(--h)}.pill.c{background:var(--cb);color:var(--c)}
.ai{border-collapse:collapse;width:100%;table-layout:fixed;font-size:11.5px}
.ai th{font:700 9px/1.2 "Segoe UI",Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);text-align:left;padding:6px 7px;border-bottom:1.5px solid var(--band);background:#fafbfc}
.ai td{padding:6px 7px;border-bottom:1px solid var(--rule);vertical-align:top;overflow-wrap:anywhere}
.ai tbody.item,.ai .grp{break-inside:avoid}.ai tr.more,.ai tbody.tall tr.more{break-inside:avoid;break-after:avoid}.ai tbody.tall,.ai tbody.tall .pe{break-inside:auto}.ai tbody.gh{break-after:avoid}.ai tr.more td{border-bottom:0}
.ai tr.grp td{font:700 9.5px/1 "Segoe UI",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#fff;background:var(--band);padding:6px 10px}
.ai .n{font-weight:700;white-space:nowrap}.ai .kd{display:block;font-size:9px;letter-spacing:.06em;color:var(--mute)}
.ai tr.kid td.it{padding-left:22px;position:relative}.ai tr.kid td.it::before{content:"↳";position:absolute;left:8px;color:var(--mute)}
.ai tr.closed td.it{color:var(--mute)}
.next{margin-top:4px;padding:3px 8px;background:var(--ob);border-radius:5px;font-size:11px}.next b{color:var(--o)}
.rz{margin-top:2px;font-size:10px;color:var(--mute)}
.now{margin-bottom:3px;font-size:10px;color:var(--o)}.now b{margin-right:3px}
.none{font-size:11px;font-style:italic;color:var(--mute)}
.ai tr.past td{padding-top:0;padding-bottom:9px}.ai tr.past td:first-child{padding:0}
.pb{-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:6px 10px 7px;background:var(--soft);border-left:3px solid #c3c9d6;border-radius:0 6px 6px 0;font-size:11px;color:#454c5b}
.ph{font:700 8.5px/1.2 "Segoe UI",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--mute)}
.pe{display:grid;grid-template-columns:88px 1fr;gap:10px;margin-top:4px;break-inside:avoid}.pe+.pe{margin-top:6px;padding-top:6px;border-top:1px solid var(--rule)}
.pw{font-weight:700;color:var(--ink);white-space:nowrap}.pw .pill{margin-top:2px}.pb .gap{height:3px}.pf{color:var(--mute);margin-top:2px}
.card{display:flex;gap:8px;align-items:flex-start;margin-top:5px;padding:5px 8px;border:1px solid var(--rule);border-radius:7px;background:#fff;color:inherit;break-inside:avoid}
.bdg{flex:none;font:700 8.5px/1 "Segoe UI",Arial,sans-serif;color:#fff;background:#5d6472;border-radius:4px;padding:4px 5px;margin-top:1px}
.b-pdf{background:#c0392b}.b-sheet,.b-csv{background:#1d7a46}.b-doc{background:#2b579a}.b-image{background:#7b4fa0}
.card .fn{display:block;font-weight:600;color:#1a56db;overflow-wrap:anywhere}.card .how{display:block;font-size:10px;color:var(--mute);margin-top:1px}
.plog{margin-top:16px}.plog ul{list-style:none;padding:0;margin:0}.plog li{margin:0 0 4px}
.lfoot{margin-top:18px;padding-top:6px;border-top:1px solid var(--rule);display:flex;justify-content:space-between;font-size:10px;color:var(--mute)}
@media print{.lfoot{display:none}}`;
/** A meeting's minutes (or agenda) as a page to print or save as a PDF: `parts` are its sections, files and photos, in order. */
/** A kind that was set as internal: its exports say so. */
const onlyInside = (n) => { const key = isMeeting(n) ? seriesKey(n) || 'n:' + n.id : '', su = key && setupOf(key, ''); return !!su && su.said && !su.ext; };
function minutesDoc(n, parts, photos, acts) {
  const m = meetingOf(n), lh = letterhead(), agenda = typeOf(n).id === 'agenda';
  const title = noteTitle(n), h1 = n.project && !title.toLowerCase().includes(n.project.toLowerCase()) ? `${n.project} — ${title}` : title;
  const when = m.when ? [longDay(m.when), timeOf(m.when)].filter(Boolean).join(' · ') : longDay(n.created);
  const facts = [['Project', n.project], ['Meeting', meetingNo(n) && title.includes('#' + meetingNo(n)) ? '' : seriesLabel(n)], ['Location', m.location], ['Next meeting', m.next ? [longDay(m.next).replace(/^(\w{3})\w*,/, '$1,'), timeOf(m.next)].filter(Boolean).join(' · ') : '']].filter(([, v]) => v);
  const people = m.attendees.length ? `<div><h3>Attendees</h3><table class="people">${m.attendees.map((a) => `<tr><td>${esc(a.name)}${a.company ? `<div class="co">${esc(a.company)}</div>` : ''}</td><td class="${a.at || ''}">${a.at ? ATTEND[a.at] : ''}</td></tr>`).join('')}</table></div>` : '';
  const disc = parts.length ? `<div class="disc"><h3>${agenda ? 'Agenda' : 'Discussion'}</h3>${parts.join('\n')}</div>` : '';
  const foot = minutesFoot(n);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${MINUTES_CSS}</style></head><body>
${lh.logo || lh.tagline ? `<div class="stamp">${lh.logo ? `<img src="${esc(lh.logo)}" alt="${esc(lh.company || 'Logo')}">` : ''}${lh.tagline ? `<div class="tg">${esc(lh.tagline)}</div>` : ''}</div>` : ''}
<div class="kind">${agenda ? 'AGENDA' : 'MEETING MINUTES'}</div>${onlyInside(n) ? '<div class="inside">Internal, not for distribution</div>' : ''}<h1>${esc(h1)}</h1>${when ? `<div class="when">${esc(when)}</div>` : ''}
${facts.length ? `<div class="facts" style="--k:${facts.length}">${facts.map(([k, v]) => `<div><b>${k}</b>${esc(v)}</div>`).join('')}</div>` : ''}
${m.purpose ? `<p class="purpose"><span class="cap">Purpose</span>${esc(m.purpose)}</p>` : ''}
${people || disc ? `<div class="cols${people && disc ? '' : ' one'}">${people}${disc}</div>` : ''}
${acts}
${photos.length ? `<section class="plog"><h3>Photo log</h3><ul>${photos.map((b, i) => `<li><b>Photo ${i + 1}</b>${b.desc ? ' — ' + esc(b.desc) : ''}${b.taken ? ` · <span class="co">${esc(fmtCreated(b.taken))}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
<div class="lfoot"><span>${esc(foot.left)}</span><span>${esc(foot.company)}</span></div>
</body></html>`;
}

/** A file's place on the computer as a link: C:\\Jobs\\a b.pdf → file:///C:/Jobs/a%20b.pdf (\\\\server\\share → file://server/share). */
function fileURL(p) {
  const s = String(p).replace(/\\/g, '/');
  const enc = (x) => x.split('/').map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
  return s.startsWith('//') ? 'file://' + enc(s.slice(2)) : 'file:///' + enc(s.replace(/^\/+/, ''));
}
/**
 * The note as a web page (`print`: plain, for a PDF to send: white paper, no margin line, dark ink).
 * In the Windows program a file's name links to the file where it is, the line under it to its folder, and
 * with `embed` the 📎 is a placeholder link the program turns into a copy of the file kept in the PDF.
 */
async function noteHTML(n, print = false, embed = false, mail = false) {
  const files = [];
  const parts = [], empty = emptySections(n.blocks), photos = [], agenda = typeOf(n).id === 'agenda';
  const doc = isMeeting(n) && !J.isOutline(n), att = { paths: await actionFilePaths(n), files, embed, mail };
  const linePics = new Map();          // (a day's or page's: under their lines)
  for (const p of J.photosOn(n)) { const r = linePics.has(p.id) ? null : await media.load(p.id); if (r && r.blob) linePics.set(p.id, await blobToDataURL(r.blob)); }
  const anchor = J.isOutline(n) || doc ? null : actionsAnchor(n), acts = doc ? '' : actionsHTML(n, att);
  let item = 0;
  const onPad = !doc && !isMeeting(n) && PP.kindOf(noteStyle(n).paper) === 'cue';
  for (const b of n.blocks) {
    if (doc && b.type === 'text') {          // a section: its heading (numbered), then its lines, with real bullets
      const show = b.head && (agenda || !empty.has(b.id));
      if (show) parts.push(`<div class="sec"><h4><span class="no">${++item}.</span> ${esc(b.head)}${b.closed ? ' <span class="pill c">Closed</span>' : ''}</h4>${b.text.trim() ? richText(b.text, getFmt(b)) : ''}</div>`);
      else if (b.text.trim()) parts.push(`<div class="sec nohead">${richText(b.text, getFmt(b))}</div>`);
      continue;
    }
    if (b.type === 'text') {
      if (b.head && (agenda || !empty.has(b.id) || (b === anchor && acts))) parts.push(`<h2 class="sec">${agenda ? `${++item}. ` : ''}${esc(b.head)}</h2>`);
      if (b === anchor) parts.push(acts.replace(/<h2>/g, '<h3>').replace(/<\/h2>/g, '</h3>'));
      if (b.text.trim() && onPad && PP.sideOf(b).some(Boolean)) {
        const side = PP.sideOf(b), fmt = getFmt(b); let at = 0;
        parts.push(`<div class="t cl">${b.text.split('\n').map((l, i) => { const h = inlineHTML(l, cutFmt(fmt, at, at + l.length)); at += l.length + 1; return `<i>${esc(side[i] || '')}</i><span>${h || '&#8203;'}</span>`; }).join('')}</div>`);
      } else if (b.text.trim()) parts.push(`<p class="t">${inlineHTML(b.text, getFmt(b))}</p>`);
    }
    else if (b.type === 'ink') {
      parts.push(`<figure class="ink">${inkSVG(b, 30 * (SIZES[b.size] || 1.4))}${b.recognized ? `<figcaption>${esc(b.recognized)}</figcaption>` : ''}</figure>`);
    } else if (b.type === 'file' && doc) {       // a file on the page: a card under its line
      const rec = F.IN_PROGRAM ? await media.load(b.media) : null;
      parts.push(fileCard(b.name, rec && rec.path, att, ' style="max-width:4.2in"'));
    } else if (b.type === 'file') {
      const rec = F.IN_PROGRAM ? await media.load(b.media) : null;
      if (rec && rec.path) {
        const i = files.push(rec.path) - 1, dir = F.folderOf(rec.path);
        parts.push(`<p class="att"${hangStyle(b)}>${embed ? `<a class="clip" href="https://notesmith.attach/${i}" title="Open the copy kept in this PDF">📎</a>` : '📎'} ` +
          `<a href="${esc(fileURL(rec.path))}">${esc(b.name)}</a>${dir ? `<br><a class="where" href="${esc(fileURL(dir))}">${esc(dir)}</a>` : ''}</p>`);
      } else parts.push(`<p class="att"${hangStyle(b)}>📎 ${esc(b.name)}</p>`);
    } else {
      const rec = await media.load(b.media);
      const src = rec && rec.blob ? await blobToDataURL(rec.blob) : '';
      photos.push(b);
      parts.push(`<figure class="ph"><img src="${src}" alt="${esc(b.desc || b.name || 'Photo')}"${b.pct ? ` style="width:${b.pct}%"` : ''}>` +
        `<figcaption><b>Photo ${photos.length}</b>${b.desc ? ' — ' + esc(b.desc) : ''}</figcaption></figure>`);
    }
  }
  const title = noteTitle(n);
  if (doc) return { title, html: minutesDoc(n, parts, photos, minutesActions(n, att)), files, foot: minutesFoot(n) };
  const st = noteStyle(n), pp = PAPERS[st.paper];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>
html{background:${pp.bg}}
body{font:18px/1.7 ${FONTS[st.font].css};color:${st.color};background:${pp.bg};max-width:760px;margin:0 auto;padding:24px 16px 48px 56px;
  background-image:linear-gradient(90deg,transparent 36px,${pp.margin} 36px,${pp.margin} 38px,transparent 38px)}
h1{font-size:30px;line-height:1.2;margin:0 0 4px}.d{color:#6b6b70;font-size:14px;margin:0 0 24px}
.ai{border-collapse:collapse;width:100%;margin:8px 0 24px;font-size:16px}.ai th,.ai td{border:1px solid rgba(0,0,0,.25);padding:6px 8px;text-align:left;vertical-align:top}.ai th{font-size:12px;letter-spacing:.06em;text-transform:uppercase}.ai .hist{margin-top:4px;font-size:13px;opacity:.65}.ai tr.sub td:nth-child(2){padding-left:22px}h3{font-size:15px;margin:12px 0 2px}h2{font-size:20px;margin:28px 0 4px}
.m{border-collapse:collapse;margin:0 0 24px;font-size:16px}.m th{text-align:left;vertical-align:top;padding:4px 18px 4px 0;font-size:12px;letter-spacing:.06em;text-transform:uppercase;opacity:.7;white-space:nowrap}.m td{padding:4px 0}
.t{white-space:pre-wrap;margin:0 0 16px}figure{margin:0 0 20px}.ph img{display:block;max-width:100%;height:auto;border-radius:8px}
.ink svg{max-width:100%;height:auto}figcaption{font-size:16px;margin-top:6px}.att{margin:0 0 12px;font-size:16px;line-height:1.4}.att a{color:#1a56db}.att .clip{text-decoration:none}.att .where{font-size:12px;color:#6b6b70;padding-left:1.6em}.afiles{margin-top:4px}.afiles a{color:#1a56db}.afiles .clip{text-decoration:none}.pl{list-style:none;padding:0;margin:0 0 24px;font-size:16px}.pl li{margin:0 0 6px}.pl span{color:#6b6b70;font-size:14px}
@media print{body{padding:0 0 0 56px}figure{break-inside:avoid}}
${PP.kindOf(st.paper) && !J.isOutline(n) ? PP.pageCSS(st.paper, { fs: print ? 15 : 18 }) : ''}
${print && PP.GRAPH[st.paper] && !J.isOutline(n) ? '.ai,.m,.att,.pl{font-size:14px}' : print ? 'html,body{background:#fff;background-image:none;color:#1c1c1e}body{padding:0!important;max-width:none;font-size:15px;line-height:1.55}h1{font-size:26px}h2{font-size:17px;margin-top:20px}.ai,.m,.att,.pl{font-size:14px}tr{break-inside:avoid}h2{break-after:avoid}' : ''}
${J.isOutline(n) ? J.JOURNAL_CSS : ''}</style></head><body><h1>${esc(title)}</h1><p class="d">${esc([typeOf(n).label, n.project, fmtCreated(n.created)].filter(Boolean).join(' · '))}</p>${meetingHTML(n)}
${J.isOutline(n) ? J.journalHTML(n, (id) => linePics.get(id) || '') : parts.join('\n')}
${anchor ? '' : acts}
${photos.length ? `<h2>Photo log</h2><ul class="pl">${photos.map((b, i) => `<li><b>Photo ${i + 1}</b>${b.desc ? ' — ' + esc(b.desc) : ''}${b.taken ? ` <span>· ${esc(fmtCreated(b.taken))}</span>` : ''}</li>`).join('')}</ul>` : ''}
${typeOf(n).id === 'clue' ? (() => { const s = clueSummary(n); return `<h2>Detective notes</h2><p>${s.answer.map(esc).join('<br>')}</p>${s.log.length ? `<ol>${s.log.map((l) => `<li>${esc(l.replace(/^T\d+\. /, ''))}</li>`).join('')}</ol>` : ''}${s.notes.length ? `<h3>Notes</h3><ul>${s.notes.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`; })() : ''}
</body></html>`;
  return { title, html, files };
}

// ---------- the Windows program: a PDF, and email with the files attached ----------

async function savePDF(n) {
  await flush();
  const { html, files, foot } = await noteHTML(n, true, true);
  try {
    const p = await window.notesmithDesktop.pdf(html, exportName(n), files, foot ? { landscape: true, foot } : null);
    if (p) toast('Saved as a PDF', 'Show', () => window.notesmithDesktop.reveal(p));
  } catch (e) { toast('The PDF couldn’t be made: ' + ((e && e.message) || e)); }
}
/** The files on a note's page that are links (by where they are): attached as they are now. */
async function linkedPaths(n) {
  const out = [];
  for (const b of n.blocks) if (b.type === 'file') { const r = await media.load(b.media); if (r && r.path) out.push(r.path); }
  for (const p of (await actionFilePaths(n)).values()) if (!out.includes(p)) out.push(p);
  return out;
}
/** A new email: the minutes (or agenda) as a PDF, every file on its page attached, a short note, and your signature. */
async function emailNote(n) {
  await flush();
  const { title, html, foot } = await noteHTML(n, true, false, true);
  const m = meetingOf(n), agenda = typeOf(n).id === 'agenda', what = agenda ? 'Agenda' : 'Minutes';
  const files = await linkedPaths(n), copies = n.blocks.filter((b) => b.type === 'file').length - files.length;
  const when = m.when ? fmtCreated(m.when) : '';
  const subject = `${exportName(n)} – ${what}`, pdfName = exportName(n);
  const names = [pdfName + '.pdf', ...files.map(F.baseName)];
  const td = 'border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top';
  const body = `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt">
<p>Hi all,</p>
<p>${agenda ? `Attached is the agenda for ${esc(title)}${when ? ` on ${esc(when)}` : ''}${m.location ? ` (${esc(m.location)})` : ''}, with the documents we’ll go over.`
    : `Attached are the minutes from ${esc(title)}${when ? `, held ${esc(when)}` : ''}, with the documents we went over.`}</p>
${actionTables(n, td)}
${!agenda && m.next ? `<p>Next meeting: ${esc(fmtCreated(m.next))}</p>` : ''}
<p>Attached:</p><ul>${names.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
</div>`;
  toast(`Making the email…`);
  const who = recipients(n);
  try {
    const r = await window.notesmithDesktop.email({ to: who.to.join('; '), subject, html, body, name: pdfName, files, print: foot ? { landscape: true, foot } : null });
    const extra = [who.to.length && who.none.length ? `no address yet for ${FU.names(who.none)}` : '', r.missing.length ? `${r.missing.length} file${r.missing.length > 1 ? 's' : ''} couldn’t be found and ${r.missing.length > 1 ? 'aren’t' : 'isn’t'} attached` : '',
      copies ? `${copies} file${copies > 1 ? 's' : ''} kept in Notesmith (not linked) ${copies > 1 ? 'aren’t' : 'isn’t'} attached` : '',
      r.size > 20 * 1024 * 1024 ? `the attachments add up to ${F.fmtSize(r.size)}, more than most email allows` : ''].filter(Boolean).join('; ');
    if (r.how === 'outlook') toast(`The email is ready in Outlook${who.to.length ? `, to ${who.to.length} ${who.to.length === 1 ? 'person' : 'people'}: look it over and send.` : ': add who it’s to and send.'}${extra ? ' Note: ' + extra + '.' : ''}`, isMinutes(n) && !sentOn(n) ? 'Mark as sent' : null, () => markSent(n, true), 12000);
    else if (r.how === 'eml') toast(`The email opened in your email program.${extra ? ' Note: ' + extra + '.' : ''}`, 'Show files', () => window.notesmithDesktop.reveal(r.pdf), 9000);
    else toast('Your email program couldn’t be opened: the PDF and the email are in the Notesmith folder in Documents.', 'Show', () => window.notesmithDesktop.reveal(r.pdf), 12000);
  } catch (e) { toast('The email couldn’t be made: ' + ((e && e.message) || e)); }
}

/** The whole note on the clipboard: as text, and as it looks (its headings, lists and formatting, the action items as tables) for Word and email. */
async function copyNote(n) {
  const text = noteText(n);
  if (J.isOutline(n) || !window.ClipboardItem || !navigator.clipboard.write) return navigator.clipboard.writeText(text);
  const font = clipFont(), p = (h, st = 'margin:0') => `<p style="${st}">${h}</p>`, m = isMeeting(n) ? meetingOf(n) : null, out = [p(`<b>${esc(noteTitle(n))}</b>`)];
  if (m) for (const x of [m.when ? fmtCreated(m.when) : '', m.location, m.purpose, m.attendees.map((a) => a.name + (a.company ? ` (${a.company})` : '')).join(', ')]) if (x) out.push(p(esc(x)));
  for (const [k, v] of RL.isRecord(n) ? RL.facts(n, recordWords()) : n.mail ? ML.mailWords(n.mail, mailDay) : []) out.push(p(`${esc(k)}: ${esc(v)}`));
  if (CK.isCheck(n)) { const c = CK.checkOf(n); out.push(p(esc(CK.tally(c.items).text)), ...CK.words(c, wentTo).map((w) => (w.head ? p(`<b>${esc(w.head)}</b>`, 'margin:10pt 0 2pt') : p(`${esc(w.mark)}&nbsp; ${esc(w.text)}${w.more ? ` <i>(${esc(w.more)})</i>` : ''}`)))); }
  for (const b of n.blocks) {
    if (b.head) out.push(p(`<b>${esc(b.head)}</b>`, 'margin:10pt 0 2pt'));
    const t = b.type === 'text' ? b.text.replace(/\s+$/, '') : '';
    if (t.trim()) out.push(clipHTML(t, cutFmt(getFmt(b), 0, t.length), font).replace(/^<span/, '<p style="margin:0"><span').replace(/<\/span>$/, '</span></p>'));
    else if (b.type === 'file') out.push(p('📎 ' + esc(b.name)));
    else if (b.type === 'photo' && b.desc) out.push(p('📷 ' + esc(b.desc)));
    else if (b.type === 'ink' && b.recognized) out.push(p(esc(b.recognized)));
  }
  const html = `<div style="font-family:${esc(font)};font-size:11pt">${out.join('')}${m ? actionTables(n, 'border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top') : ''}</div>`;
  const blob = (s, type) => new Blob([s], { type });
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob(text, 'text/plain'), 'text/html': blob(html, 'text/html') })]); }
  catch { await navigator.clipboard.writeText(text); }
}

async function backupAll() {
  await flush();
  toast('Preparing backup…');
  const ids = new Set();
  for (const n of all) for (const id of mediaOf(n)) ids.add(id);
  const list = [];
  for (const id of ids) {
    const r = await media.load(id);
    if (!r) continue;
    list.push({ id: r.id, name: r.name, type: r.type, w: r.w, h: r.h, added: r.added, taken: r.taken,
      ...(r.kind === 'file' ? { kind: 'file', size: r.size, modified: r.modified, linked: !!(r.handle || r.linked || r.path), ...(r.path ? { path: r.path } : {}) } : {}),
      data: r.blob ? await blobToDataURL(r.blob) : null, thumb: r.thumb ? await blobToDataURL(r.thumb) : null });
  }
  const data = { app: 'Notesmith', format: 1, version: VERSION, exported: now(), notes: all, types: savedTypes(), projects: savedProjects(), folders: savedFolders(), projectPeople: loadRosters() || {}, templates: savedTemplates(), owner: { name: ownerName(), also: pref('ownerAlso', '') }, contacts: contacts(), chased: chased(), meetKinds: readMap('meetKinds'), factKinds: readMap('factKinds'), calPut: readMap('calPut'), checklists: readMap('checklists'), media: list };
  const d = new Date(), z = (v) => String(v).padStart(2, '0');
  const file = new File([JSON.stringify(data)], `Notesmith backup ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`, { type: 'application/json' });
  $('#toast').hidden = true;
  if (await shareFile(file)) {
    setPref('lastBackup', now());
    setPref('backupSnooze', '');
    syncBackupNag();
    toast('Backed up');
  }
}

// ---------- a reminder to back up ----------
// Notes are kept only on this device. When something has changed and the last backup is a week old
// (or there's never been one, once there's a day's notes), a note on the list says so.
const WEEK = 7 * 864e5;
const DEVICE = IS_DESKTOP ? 'computer' : /iPhone|iPod/.test(navigator.userAgent) ? 'iPhone'
  : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : 'device';
const lastBackupAt = () => Date.parse(pref('lastBackup', '')) || 0;
/** "today", "yesterday", "9 days ago", "3 weeks ago", a date; or "never". */
function sinceText(t) {
  if (!t) return 'never';
  const day = (x) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const days = Math.round((day(Date.now()) - day(t)) / 864e5);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : days < 60 ? `${Math.floor(days / 7)} weeks ago`
    : new Date(t).toLocaleDateString([], { dateStyle: 'medium' });
}
function backupDue() {
  if (pref('backupRemind', 'on') !== 'on' || !all.length) return false;
  if (Date.now() < (Date.parse(pref('backupSnooze', '')) || 0)) return false;
  if (S.signedIn() && Date.now() - S.lastSync() < 3 * 864e5) return false;       // it's all in Google Drive or OneDrive
  const last = lastBackupAt();
  if (!all.some((n) => (Date.parse(n.updated || n.created) || 0) > last)) return false;     // nothing new since
  if (last) return Date.now() - last >= WEEK;
  return Date.now() - Math.min(...all.map((n) => Date.parse(n.created) || Date.now())) >= 864e5;
}
function syncBackupNag() {
  const box = $('#backup-nag'), due = backupDue();
  box.hidden = !due;
  if (!due) return;
  $('.bn-when', box).textContent = lastBackupAt() ? `Last backup: ${sinceText(lastBackupAt())}.` : 'No backup yet.';
  $('.bn-where', box).textContent = `Your notes are only on this ${DEVICE}: ${IS_DESKTOP ? 'save a copy somewhere safe' : 'save a copy to Files'}.`;
}
$('#backup-nag').addEventListener('click', (e) => {
  if (e.target.closest('.bn-go')) backupAll();
  else if (e.target.closest('.bn-later')) { setPref('backupSnooze', new Date(Date.now() + 864e5).toISOString()); syncBackupNag(); }   // tomorrow
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncBackupNag(); });

async function restoreFrom(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { return toast('That file is not a Notesmith backup.'); }
  if (!data || data.app !== 'Notesmith' || !Array.isArray(data.notes)) return toast('That file is not a Notesmith backup.');
  toast('Restoring…');
  if (data.projectPeople && typeof data.projectPeople === 'object') {
    for (const [k, e] of Object.entries(data.projectPeople)) if (e && Array.isArray(e.people)) rememberProjectPeople(e.name || k, e.people.filter((a) => a && a.name));
  }
  for (const k of ['contacts', 'chased', 'meetKinds', 'factKinds', 'calPut', 'checklists']) if (data[k] && typeof data[k] === 'object' && !Array.isArray(data[k])) setPref(k, JSON.stringify({ ...data[k], ...readMap(k) }));
  if (data.owner && typeof data.owner.name === 'string' && !ownerName()) setOwner(data.owner.name, String(data.owner.also || ''));
  if (Array.isArray(data.projects)) setSavedProjects([...savedProjects(), ...data.projects.filter((x) => typeof x === 'string' && x.trim())]);
  if (Array.isArray(data.folders)) setSavedFolders([...savedFolders(), ...data.folders.map(cleanFolderPath).filter(Boolean)]);
  if (Array.isArray(data.types)) setSavedTypes([...savedTypes(), ...data.types.filter((x) => typeof x === 'string' && x.trim())]);
  if (data.templates && typeof data.templates === 'object') {     // sections for new documents, unless you've made your own here
    const t = savedTemplates();
    for (const [k, v] of Object.entries(data.templates)) if (Array.isArray(v) && !(k in t)) t[k] = v;
    setPref('templates', JSON.stringify(t));
  }
  for (const m of data.media || []) {
    if (!m || !m.id || await media.load(m.id)) continue;
    const blob = m.data ? await (await fetch(m.data)).blob() : null;
    if (!blob && m.kind !== 'file') continue;
    const thumb = m.thumb ? await (await fetch(m.thumb)).blob() : null;
    await media.put({ id: m.id, blob, thumb, name: m.name, type: m.type || 'image/jpeg', w: m.w, h: m.h, added: m.added, taken: m.taken,
      size: blob ? blob.size : m.size || 0, ...(m.kind === 'file' ? { kind: 'file', modified: m.modified || 0, linked: !!m.linked, ...(typeof m.path === 'string' && m.path ? { path: m.path } : {}) } : {}) });
  }
  let added = 0, updated = 0;
  for (const n of data.notes) {
    if (!n || !n.id || !Array.isArray(n.blocks)) continue;
    const have = all.find((x) => x.id === n.id);
    if (have && have.updated >= n.updated) continue;
    if (have) { Object.assign(have, n); updated++; } else { all.push(n); added++; }
    await noteStore.put(n);
  }
  renderList();
  if (cur) openNote(cur.id);
  // the backup restored from is a backup: the reminder counts from when it was made
  const made = Date.parse(data.exported) || 0;
  if (made > lastBackupAt()) { setPref('lastBackup', new Date(made).toISOString()); syncBackupNag(); }
  toast(`Restored: ${added} new note${added === 1 ? '' : 's'}${updated ? `, ${updated} updated` : ''}.`);
}
$('#restore-input').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) restoreFrom(f); });

// ---------- menus ----------

$('#app-menu').addEventListener('click', async (e) => {
  const fm = fingersMode();
  const v = await menu(e.currentTarget, [
    ...(installPrompt ? [{ label: '🖥 Install Notesmith on this computer', value: 'install' }, '-'] : []),
    { label: S.signedIn() ? `☁ Synced through ${S.words().place}…` : '☁ Sign in to sync…', value: 'sync' },
    '-',
    { label: '⇪ Back up all notes', value: 'backup' },
    { label: '⤓ Restore from a backup…', value: 'restore' },
    { label: '🗑 Recently deleted…', value: 'deleted' },
    { note: `Last backup: ${sinceText(lastBackupAt())}` },
    { label: 'Remind me to back up each week', value: 'remind', checked: pref('backupRemind', 'on') === 'on' },
    '-',
    { label: focusOpen() ? '🎧 Focus music: another video…' : '🎧 Focus music', value: 'focus' },
    { label: ownerName() ? `👤 Notebook owner: ${ownerName()}…` : '👤 Notebook owner: your name…', value: 'owner' },
    { label: '🏢 Companies', value: 'companies' },
    { label: '🏷 Letterhead for minutes…', value: 'letterhead' },
    '-',
    { label: 'Ask for photo descriptions', value: 'ask', checked: pref('askDesc', 'true') === 'true' },
    ...(IS_DESKTOP ? [{ label: 'Open on today’s journal', value: 'start-day', checked: pref('startDay', 'on') === 'on' }] : []),
    '-',
    ...(PENCIL ? [{ note: 'Fingers on the handwriting pad' },
      { label: 'Draw until a Pencil is used', value: 'f-auto', checked: fm === 'auto' },
      { label: 'Always scroll', value: 'f-scroll', checked: fm === 'scroll' },
      { label: 'Always draw', value: 'f-draw', checked: fm === 'draw' },
      '-'] : []),
    { label: `🎨 Look: ${LK.LOOKS[LK.look()].label}…`, value: 'look' },
    ...(LK.isPro() ? [] : ['-', { note: 'Notebook cover' }, ...Object.entries(COVERS).map(([k, c]) => ({ label: c[0], value: 'c-' + k, checked: coverKey() === k }))]),
    '-',
    ...(quickly ? [{ label: `⚡ Quick note from any program…`, value: 'quick' }] : []),
    ...(F.IN_PROGRAM ? [{ label: '📂 Open the minutes folder', value: 'minutes-folder' }, '-'] : []),
    { note: `Notesmith ${VERSION} · notes stay on this ${F.IN_PROGRAM ? 'computer' : 'device'}` },
  ]);
  if (v === 'install') installApp();
  else if (v === 'quick') quickSetup();
  else if (v === 'letterhead') letterheadDialog();
  else if (v === 'companies') location.hash = '#/c';
  else if (v === 'owner') ownerDialog();
  else if (v === 'focus') { if (focusOpen()) pickVideo(e.currentTarget); else openFocus(); }
  else if (v === 'minutes-folder') window.notesmithDesktop.info().then((i) => window.notesmithDesktop.reveal(i.minutesFolder));
  else if (v === 'backup') backupAll();
  else if (v === 'sync') syncDialog();
  else if (v === 'restore') $('#restore-input').click();
  else if (v === 'deleted') bringIn();
  else if (v === 'remind') { setPref('backupRemind', pref('backupRemind', 'on') === 'on' ? 'off' : 'on'); syncBackupNag(); }
  else if (v === 'start-day') setPref('startDay', pref('startDay', 'on') === 'on' ? 'off' : 'on');
  else if (v === 'ask') setPref('askDesc', pref('askDesc', 'true') === 'true' ? 'false' : 'true');
  else if (v && v.startsWith('f-')) setFingersMode(v.slice(2));
  else if (v && v.startsWith('c-')) { setPref('cover', v.slice(2)); applyCover(); }
  else if (v === 'look') LK.lookDialog((id) => { setPref('look', id); applyLook(); });
});

// 🎧 Focus music: a YouTube video playing in the corner while you work (again: the other videos kept)
$('#focus-btn').addEventListener('click', (e) => { if (focusOpen()) pickVideo(e.currentTarget); else openFocus(); });
$('#note-menu').addEventListener('click', async (e) => {
  if (!cur) return;
  const secs = sectionsOf(cur.blocks), tl = typeOf(cur).label, tpl = templateFor(cur.type), own = Array.isArray(savedTemplates()[cur.type]);
  const v = await menu(e.currentTarget, [
    { label: 'ⓘ Document info…', value: 'info' },
    ...(!J.isOutline(cur) && !cur.agendaOf && !RL.isRecord(cur) ? [{ label: '📋 Log an RFI, submittal or change…', value: 'record' }, { label: '◆ Mark a decision…', value: 'decide' }, { label: '⏱ Log a delay…', value: 'delay' }] : []),
    ...(J.isJournal(cur) ? (allProjects().some(PR.canTag) ? [{ label: '🏗 File the whole day under a project…', value: 'day-project' }] : []) : cur.agendaOf || RL.isRecord(cur) ? [] : [{ label: cur.project ? '🗂 Move to another project…' : '🗂 Move to a project…', value: 'project' }]),
    ...(RL.isRecord(cur) || (projApart() && projectOf(cur)) ? [] : [{ label: '📁 Move to folder…', value: 'move' }]),
    ...(typeOf(cur).id === 'agenda' && !cur.agendaOf ? [{ label: '✓ Turn into meeting minutes', value: 'to-minutes' }] : []),
    ...(cur.agendaOf && all.some((x) => x.id === cur.agendaOf) ? [{ label: '→ Open the minutes', value: 'open:' + cur.agendaOf }] : []),
    ...(agendaCopyOf(cur) ? [{ label: '📄 The agenda, as it was', value: 'open:' + agendaCopyOf(cur).id }] : []),
    ...(isMeeting(cur) && !cur.agendaOf ? [{ label: runLive(cur) ? '▶ Back to running the meeting' : '▶ Run the meeting', value: 'run' }] : []),
    ...(isMeeting(cur) ? [{ label: aiSideOn() ? '⇤ Action items back on the page' : '⇥ Action items in a side pane', value: 'ai-side' },
      { label: '☕ Brief me for the next one', value: 'brief' }, { label: '＋ Next meeting in this series', value: 'next-meeting' }, ...(seriesKey(cur) ? [{ label: '☰ Series log…', value: 'series-log' }] : [])] : []),
    '-',
    ...(J.isOutline(cur) ? [{ label: '📄 Paper…', value: 'paper' }, { label: '📷 Add a photo…', value: 'line-photo' }, ...(PENCIL ? [{ label: '✏︎ Add a sketch…', value: 'line-sketch' }] : [])] : [{ label: '📎 Add a file…', value: 'file-add' }]),
    ...(!cur.agendaOf ? [{ label: recording() ? '■ Stop recording' : '🎙 Record sound', value: 'rec' }] : []),
    ...(J.isOutline(cur) ? [] : [{ label: typeOf(cur).id === 'agenda' ? '＋ Add an agenda item…' : '＋ Add a section…', value: 'sec-add' }]),
    ...(tpl && tpl.length && !secs.length ? [{ label: `＋ Add the ${tl} sections`, value: 'sec-tpl' }] : []),
    ...(secs.length ? [{ label: `Start new “${tl}” with these sections`, value: 'sec-save' }] : []),
    ...(own ? [{ label: TEMPLATES[cur.type] ? `Start new “${tl}” with the usual sections` : `Start new “${tl}” with no sections`, value: 'sec-reset' }] : []),
    '-',
    ...(F.IN_PROGRAM && isMeeting(cur) ? [{ label: typeOf(cur).id === 'agenda' ? '✉ Email the agenda, with its files…' : '✉ Email the minutes, with their files…', value: 'email' }] : []),
    ...(F.IN_PROGRAM ? [{ label: '⇩ Save as a PDF…', value: 'pdf' }] : []),
    ...(isMinutes(cur) ? [{ label: sentOn(cur) ? `Sent ${fmtDue(sentOn(cur))}: mark as not sent` : '✓ Mark the minutes as sent', value: 'sent' }] : []),
    { label: '⇪ Export as a web page', value: 'html' },
    ...(J.isPage(cur) ? [{ label: '🗺 Show it on the map', value: 'on-map' }] : []),
    ...(J.isOutline(cur) ? [{ label: '⇩ Save as Markdown (.md)', value: 'md' }] : []),
    { label: J.isOutline(cur) ? '⧉ Copy as text' : '⧉ Copy the whole note', value: 'copy' },
    ...(isMeeting(cur) && recipients(cur).to.length ? [{ label: `⧉ Copy the addresses it goes to (${recipients(cur).to.length})`, value: 'copy-to' }] : []),
    '-',
    { label: '🗑 Delete note', value: 'delete', danger: true },
  ]);
  if (v === 'info') editInfo();
  else if (v === 'md') saveMarkdown(shownDay());
  else if (v === 'paper') pickPaper();
  else if (v === 'move') moveToFolder($('#note-menu'), cur);
  else if (v === 'project') moveToProject($('#note-menu'), cur);
  else if (v === 'day-project') pickDayProject($('#note-menu'), cur);
  else if (v === 'record') logLine();
  else if (v === 'brief') goBrief(seriesKey(cur) || 'n:' + cur.id);
  else if (v === 'decide') decideHere();
  else if (v === 'delay') decideHere('delay');
  else if (v === 'run') startRun();
  else if (v === 'to-minutes') toMinutes();
  else if (v && v.startsWith('open:')) location.hash = '#/n/' + v.slice(5);
  else if (v === 'next-meeting') nextInSeries(cur);
  else if (v === 'ai-side') setAiSide(!aiSideOn());
  else if (v === 'series-log') seriesLog(cur);
  else if (v === 'file-add') addFiles(await F.pickFiles());
  else if (v === 'on-map') showMapOf(cur);
  else if (v === 'line-photo') pickLinePhotos(photoLine);
  else if (v === 'line-sketch') sketchLine(photoLine);
  else if (v === 'rec') { if (recording()) stopRecording(); else startRec(); }
  else if (v === 'sec-add') { const name = await askSectionName(typeOf(cur).id === 'agenda' ? 'Add an agenda item' : 'Add a section'); if (name) addSection(name); }
  else if (v === 'sec-tpl') {
    pushUndo();
    cur.blocks = normalize([...cur.blocks, ...sectionBlocks(tpl)]);
    renderBlocks();
    save();
  } else if (v === 'sec-save') {
    const t = savedTemplates();
    t[cur.type] = secs.map((s) => [s.b.head, s.b.hint || '']);
    setPref('templates', JSON.stringify(t));
    toast(`New “${tl}” documents start with these sections`);
  } else if (v === 'sec-reset') {
    const t = savedTemplates();
    delete t[cur.type];
    setPref('templates', JSON.stringify(t));
    toast(TEMPLATES[cur.type] ? `New “${tl}” documents start with the usual sections` : `New “${tl}” documents start with no sections`);
  }
  else if (v === 'sent') markSent(cur, !sentOn(cur));
  else if (v === 'html') exportHTML(shownDay());
  else if (v === 'email') emailNote(cur);
  else if (v === 'pdf') savePDF(shownDay());
  else if (v === 'copy') {
    try { await copyNote(shownDay()); toast('Copied'); } catch { toast('Could not copy'); }
  } else if (v === 'copy-to') {
    const w = recipients(cur);
    try { await navigator.clipboard.writeText(w.to.join('; ')); toast(`Copied ${w.to.length} address${w.to.length === 1 ? '' : 'es'}${w.none.length ? `. None yet for ${FU.names(w.none)}` : ''}`, null, null, 6000); } catch { toast('Could not copy'); }
  } else if (v === 'delete') {
    const p = J.isJournal(cur) ? dayProject() : '', hid = p ? outside(p) : 0;
    if (!(await confirmBox(`Delete “${noteTitle(cur)}”?${hid > 0 ? ` All of the day goes: also ${hid} line${hid === 1 ? '' : 's'} outside ${p}.` : ''}`))) return;
    const n = cur, its = projApart() ? projectOf(n) : '';
    clearTimeout(saveT); saveT = null;
    all = all.filter((x) => x !== n);
    await noteStore.delete(n.id);
    if (cameFrom === '/meetings') history.back(); else if (its) backToProject(its); else location.hash = '';
    toast('Note deleted', 'Undo', async () => { all.push(n); await noteStore.put(n); location.hash = '#/n/' + n.id; });
  }
});

// ---------- the screen ----------

// keep the app inside the visible area, above the on-screen keyboard
function fitViewport() {
  const vv = visualViewport;
  const h = vv ? vv.height : innerHeight, top = vv ? vv.offsetTop : 0;
  document.documentElement.style.setProperty('--vvh', h + 'px');
  document.documentElement.style.setProperty('--vvt', top + 'px');
  document.documentElement.classList.toggle('kbd-up', innerHeight - h > 120);   // the on-screen keyboard is showing
  const ta = document.activeElement;
  if (ta && ta.classList && ta.classList.contains('tb-ta') && kbdOn()) keepCaretInView(ta);
}
if (window.visualViewport) {
  visualViewport.addEventListener('resize', fitViewport);
  visualViewport.addEventListener('scroll', fitViewport);
}
let resizeT, lastW = innerWidth;
addEventListener('resize', () => {
  fitViewport();
  placeTabs();
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (!cur) return;
    if (innerWidth !== lastW) { lastW = innerWidth; renderBlocks(); return; }
    const all = $$('.tb-ta', blocksEl);
    if (all.length) autosize(all[all.length - 1]);   // only the height changed: just refit the paper
  }, 150);
});

// ---------- start ----------

async function start() {
  syncKbdKey();
  syncSortLabel();
  applyLook();
  applyListHidden();
  fitViewport();
  syncKbdKey();
  try {
    all = await noteStore.all();
    loaded = true;
  } catch (e) {
    toast('Could not open the notes on this device: ' + e.message);
    all = [];
  }
  seedRosters();
  renderOwner();
  if (pref('lastProject', null) === null) {          // (new in 1.66: the one last worked in, to begin with)
    const n = all.filter((x) => projectOf(x)).sort((x, y) => ((x.updated || '') < (y.updated || '') ? 1 : -1))[0];
    if (n) setPref('lastProject', projectNamed(projectOf(n)));
  }
  dropEmptyDays();
  const back = await S.finishSignIn().catch((e) => 'error: ' + e.message);      // back from signing in to Microsoft
  if (back === 'in') setTimeout(setSynced, 0);
  else if (back && back !== 'error: sign-in') setTimeout(() => toast('Couldn’t sign in: ' + back.slice(7)), 0);
  if (S.signedIn() && back !== 'in') setTimeout(() => S.syncNow(), 0);
  else if (!back && !S.signedIn() && S.googlePending()) setTimeout(() => googleDialog(S.googlePending()).catch(signInFailed), 0);      // closed while Google's page was open: the same code
  if (!location.hash && IS_DESKTOP && pref('startDay', 'on') === 'on') { await openDay(); return finishStart(); }
  route();
  finishStart();
}
function finishStart() {
  syncBackupNag();
  setTimeout(offerLeftover, 1500);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (cur) renderBlocks(); });
  // photos no note refers to any more (kept 3 days so Undo can bring them back)
  const refs = new Set();
  for (const n of all) for (const id of mediaOf(n)) refs.add(id);
  if (loaded) setTimeout(() => { tidySaid(); H.wireHear(hearing); for (const n of all) for (const id of mediaOf(n)) refs.add(id); cleanMedia(refs); }, 4000);

  if (F.IN_PROGRAM) {
    // the program downloads a new version by itself; Update restarts into it (closing Notesmith does too)
    window.notesmithDesktop.onUpdate(() => toast(`A new version of Notesmith is ready`, 'Update', async () => { await flush(); window.notesmithDesktop.installUpdate(); }, 10 * 60 * 1000));
  } else if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // A new version downloads in the background; a note offers Update, and leaving the app also switches to it.
    const reg = navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => null);
    let hadController = !!navigator.serviceWorker.controller;
    let updateReady = false;
    const applyUpdate = async () => {
      if (!updateReady) return;
      updateReady = false;
      await flush();
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) { hadController = true; return; }   // the very first install: nothing to switch
      updateReady = true;
      if (document.hidden) { applyUpdate(); return; }
      // say so, and let you choose when (it also switches by itself the next time you leave the app)
      toast(`A new version of Notesmith is ready`, 'Update', applyUpdate, 10 * 60 * 1000);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (updateReady) applyUpdate(); return; }
      reg.then((r) => r && r.update()).catch(() => {});   // back in the app: look for a new version
    });
  }
}

// for tests
window.__notesmith = { get notes() { return all; }, get current() { return cur; }, get debug() { return { undo: hist.undo.length, redo: hist.redo.length, tap: { ...tap, start: undefined }, lastPenT, now: performance.now(), blocked: gestureBlocked(), active: document.activeElement && document.activeElement.className }; }, flush: () => flush(), sync: () => S.syncNow(), filesDone: () => S.filesDone(), mergeDocs: S.mergeDocs, get syncState() { return syncState; }, shown: agedColor, text: (id) => noteText(all.find((n) => n.id === id)), exportName: (id) => exportName(all.find((n) => n.id === id)), VERSION };

start();
