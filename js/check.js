// Checklists you reuse: a list is written once (Concrete pour, Safety walk) and run on any project. Each time it's run is a
// document of its own, with its lines as they were that day: what was checked, and what didn't pass. What didn't pass
// becomes an action item on a meeting, or a to-do. js/app.js keeps them; what's read and shown is made here.
import { esc } from './ui.js';
import { card as box, ul, row, attr } from './project.js';

export const STARTERS = [
  { name: 'Concrete pour', text: `Before:
Pour card signed
Rebar inspected, photos taken
Forms braced, clean and wet down
Embeds, sleeves and dowels in place
Pump and trucks confirmed
Weather checked, covers on site
During:
Tickets checked against the mix
Slump, air and temperature taken
Cylinders made
After:
Curing started
Area cleaned, washout contained` },
  { name: 'Pre-installation meeting', text: `Submittals approved
Shop drawings on site, latest set
Materials delivered and checked
Mock-up approved
Work before it is done and accepted
Manufacturer’s instructions on site
Inspections and hold points agreed
Access, hoisting and storage agreed
Start date, and who to call` },
  { name: 'Safety walk', text: `Hard hats, glasses and vests
Guardrails and hole covers in place
Scaffolds tagged, ladders tied off
Cords and tools in good shape
Fire extinguishers charged and in reach
Walkways and stairs clear
Debris removed
Signs and barricades up
First aid kit stocked` },
];
export const STATES = { ok: 'Checked', bad: 'Didn’t pass', na: 'Doesn’t apply' };
const MARK = { ok: '✓', bad: '✕', na: 'N/A', '': '' }, line = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

export const isCheck = (n) => !!n && n.type === 'checklist';
/** What was typed as a list: a line each, without its bullet, number or box; one that ends with a colon is a heading. → [{ text, head }] */
export const readList = (text) => String(text || '').split('\n').map((t) => line(t.replace(/^[\s\u00a0]*(?:(?:[•◦▪‣·*–—☐☑✓-]|\[[ xX]?\]|\d+(?:\.\d+)*[.)])[\s\u00a0]+)+/, ''))).filter(Boolean)
  .map((t) => { const h = /^(.+?)\s*:$/.exec(t); return h ? { text: h[1], head: true } : { text: t }; });
/** What's kept of a run, whole, whatever a file or an older copy left out: { list (the list it's from), name, items }. */
export function checkOf(n) {
  const c = (n && n.check) || {};
  return { list: String(c.list || ''), name: line(c.name), items: (Array.isArray(c.items) ? c.items : []).filter((x) => x && x.id && line(x.text)).map((x) => ({
    id: String(x.id), text: line(x.text), ...(x.head ? { head: true } : { st: STATES[x.st] ? x.st : '' }), ...(line(x.note) ? { note: line(x.note) } : {}), ...(x.go ? { go: String(x.go) } : {}) })) };
}
/** How it stands: { all, done, bad, text: '3 of 5 checked' }. */
export function tally(items) {
  const l = items.filter((x) => !x.head), done = l.filter((x) => x.st).length, bad = l.filter((x) => x.st === 'bad').length;
  return { all: l.length, done, bad, text: done === l.length && done ? `All ${done} checked` : `${done} of ${l.length} checked` };
}
const didnt = (k) => `${k} didn’t pass`;

/** The list on its page. `went(x)`: where a line's action item is: { text, done }, or null. */
export function pageHTML(c, went) {
  const t = tally(c.items);
  return `<div class="ck-top"><b>${esc(t.text)}</b>${t.bad ? `<span class="ck-bad">${didnt(t.bad)}</span>` : ''}<i class="ck-bar" aria-hidden="true"><i style="width:${t.all ? Math.round((t.done / t.all) * 100) : 0}%"></i></i></div>
    <ul role="list">${c.items.map((x) => { if (x.head) return `<li class="ck-h" data-id="${esc(x.id)}"><span>${esc(x.text)}</span><button type="button" class="ck-m" aria-label="More for ${esc(x.text)}" aria-haspopup="menu">⋯</button></li>`;
      const w = went(x), b = (st) => `<button type="button" class="ck-b ${st}" data-st="${st}" aria-pressed="${x.st === st}" aria-label="${STATES[st]}: ${esc(x.text)}" title="${STATES[st]}">${MARK[st]}</button>`;
      return `<li class="ck-i ${x.st}" data-id="${esc(x.id)}">${b('ok')}${b('bad')}<div class="ck-t"><span>${esc(x.text)}</span>${x.st === 'na' ? '<small>Doesn’t apply</small>' : ''}${x.note ? `<small>${esc(x.note)}</small>` : ''}${w ? `<button type="button" class="ck-go${w.done ? ' done' : ''}">${esc(w.text)} ›</button>` : x.st === 'bad' ? '<button type="button" class="ck-add">＋ Action item</button>' : ''}</div><button type="button" class="ck-m" aria-label="More for ${esc(x.text)}" aria-haspopup="menu">⋯</button></li>`; }).join('')}</ul>
    <div class="ck-f"><button type="button" data-ck="add">＋ Add a line</button><button type="button" data-ck="again">↻ Run it again</button>${c.list ? '<button type="button" data-ck="edit">✎ Change the list</button>' : ''}</div>`;
}
/** A run's lines as words: [{ head } or { mark, text, more }]. */
export const words = (c, went) => c.items.map((x) => { const w = x.head ? null : went(x); return x.head ? { head: x.text } : { mark: MARK[x.st] || '–', text: x.text, more: [x.note, w && w.text].filter(Boolean).join(' · ') }; });
/** The same, as a table for an export. */
export function table(c, went) {
  const t = tally(c.items);
  return `<table class="m"><tr><th>Result</th><td><b>${esc(t.text)}</b>${t.bad ? `, ${didnt(t.bad)}` : ''}</td></tr>${words(c, went).map((w) => (w.head ? `<tr><th colspan="2" style="padding-top:10px">${esc(w.head)}</th></tr>` : `<tr><th>${esc(w.mark)}</th><td>${esc(w.text)}${w.more ? `<br><small>${esc(w.more)}</small>` : ''}</td></tr>`)).join('')}</table>`;
}
/** On a project's page: the lists run there, the latest first: [{ note, title, items, date }]. */
export function card(list, all) {
  const shown = all ? list : list.slice(0, 4);
  return box('checks', 'Checklists', { link: '＋ Run one', act: 'check-run' }, list.length ? ul(shown.map((x) => { const t = tally(x.items); return row(attr({ do: 'open', note: x.note }), esc(x.title), `${esc(t.text)}${t.bad ? ` · <b class="wt-late">${didnt(t.bad)}</b>` : ''}`, x.date); })) + (list.length > 4 ? `<button type="button" class="pp-l pp-foot" data-do="all:checks">${all ? 'Show less' : `All ${list.length}`}</button>` : '')
    : '<p class="pp-none">A list for a pour, a pre-installation meeting or a safety walk: write it once, run it here.</p>');
}
