// Delays: a line that says “Delay: …”, on a day or page, in the notes of a meeting, on an action item. What caused it and
// the days lost are at its end, in words anyone can read: (weather, 2 days, 12/22/26). The log on a project's page is read
// from those lines, as the decisions are (js/decide.js).
import { esc } from './ui.js';
import { leadRE, TAGS, logHTML } from './decide.js';

const LEAD = leadRE('Delay'), two = (k) => String(k).padStart(2, '0');
export const CAUSES = ['Weather', 'Design', 'Owner', 'Materials', 'Labor', 'Equipment', 'Inspection', 'Other trade'];
const DAYS = /^(?:about |~)?(\d+(?:\.\d+)?|half(?: a)?|½)\s*(?:work(?:ing)? |calendar )?days?(?: lost)?$/i, DAY = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d)$/;
const known = (s) => CAUSES.find((c) => c.toLowerCase() === s.toLowerCase());
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

/** “2 days”, “1 day”, “half a day”. */
export const daysText = (d) => (d === 0.5 ? 'half a day' : `${d} day${d === 1 ? '' : 's'}`);
/** What's in the brackets at a line's end: { cause, days, on }, or null when they say something else (“(at the north gate)”). */
function tail(s) {
  const out = { cause: '', days: null, on: '' }, rest = [];
  for (const p of s.split(',').map((x) => x.trim()).filter(Boolean)) {
    const d = DAYS.exec(p), t = DAY.exec(p);
    if (d && out.days === null) out.days = /^\d/.test(d[1]) ? +d[1] : 0.5;
    else if (t && !out.on && +t[1] >= 1 && +t[1] <= 12 && +t[2] >= 1 && +t[2] <= 31) out.on = `${t[3].length === 2 ? '20' + t[3] : t[3]}-${two(t[1])}-${two(t[2])}`;
    else rest.push(p);
  }
  if (rest.length > 1 || (rest.length && out.days === null && !out.on && !known(rest[0]))) return null;
  out.cause = rest.length ? known(rest[0]) || cap(rest[0]) : '';
  return out.cause || out.days !== null || out.on ? out : null;
}
/** What a line says held the job up: { text, cause, days (null: not said), on ('' or YYYY-MM-DD), pre (its bullet), tags (' [[Maple St]]') }, or null. */
export function delayOf(line) {
  const m = LEAD.exec(String(line || ''));
  if (!m || !m[2].trim()) return null;
  const g = TAGS.exec(m[2]), said = (g ? m[2].slice(0, g.index) : m[2]).trim(), b = /\s*\(([^()]+)\)$/.exec(said), t = b && tail(b[1]), text = (t ? said.slice(0, b.index) : said).trim();
  return text ? { text, cause: '', days: null, on: '', ...t, pre: m[1], tags: g ? ' ' + g[0].trim() : '' } : null;
}
/** The line, as it's written. The day isn't when it's the day of the meeting or the journal page (`own`). */
export function delayText({ text, cause, days, on }, own = '') {
  const [y, m, d] = String(on || '').split('-'), c = String(cause || '').replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
  const end = [known(c) ? known(c).toLowerCase() : c, days === null || days === undefined || days === '' ? '' : daysText(+days), on && on !== own ? `${+m}/${+d}/${y.slice(2)}` : ''].filter(Boolean);
  return `Delay: ${String(text).replace(/\s+/g, ' ').trim()}${end.length ? ` (${end.join(', ')})` : ''}`;
}
/** How many days in all, and for each cause, the most first: { days, unsaid (how many have none yet), by: [[cause, days]] }. */
export function sum(list) {
  const by = new Map(); let days = 0, unsaid = 0;
  for (const x of list) { if (x.days === null) { unsaid++; continue; } days += x.days; by.set(x.cause || 'No cause', (by.get(x.cause || 'No cause') || 0) + x.days); }
  return { days, unsaid, by: [...by].filter(([, d]) => d).sort((a, b) => b[1] - a[1]) };
}

/** The card on a project's page. `list`: [{ text, cause, days, on, from, own (written on the day it happened), i }], the latest first; `all`: show them all. */
export function card(list, { all, fmt }) {
  const shown = all ? list : list.slice(0, 5), s = sum(list);
  return `<section class="pp-c" data-card="delays" aria-label="Delays"><h2>Delays${list.length ? ` <span class="jn-count">${list.length}</span>` : ''}<button type="button" class="pp-l" data-do="delay-new" aria-haspopup="dialog">＋ Add</button></h2>${shown.length
    ? `<ul role="list">${shown.map((x) => `<li><button type="button" class="pp-r" data-do="delay" data-i="${x.i}"><span class="pp-g"><span class="pp-t">${esc(x.text)}</span><small>${[x.cause ? esc(x.cause) : '<i>What caused it?</i>', esc(fmt(x.on)), x.own ? '' : esc(x.from)].filter(Boolean).join(' · ')}</small></span><span class="pp-d">${x.days === null ? '<i>How long?</i>' : esc(daysText(x.days))}</span></button></li>`).join('')}</ul>
      ${s.days ? `<div class="rl-tot"><span>Logged so far${s.by.length > 1 ? `<small>${s.by.map(([c, d]) => `${esc(c)} ${d}`).join(' · ')}</small>` : ''}</span><b>${esc(daysText(s.days))}</b></div>` : ''}
      <div class="rl-f">${list.length > 5 ? `<button type="button" class="pp-l" data-do="all:delays">${all ? 'Show less' : `All ${list.length}`}</button>` : ''}<button type="button" class="pp-l" data-do="delay-copy" title="To paste in Excel, Word or an email">⧉ Copy the log</button></div>`
    : '<p class="pp-none">Start a line with “Delay:” in any notes of this project and it’s listed here, with the cause and the days lost.</p>'}</section>`;
}
/** The log to paste in Excel, Word or an email, the first one first, as a claim is read: { html, text }. */
export function table(list, name, { fmt, today }) {
  const s = sum(list), rows = [...list].reverse().map((x) => [fmt(x.on), x.text, x.cause, x.days === null ? '' : String(x.days), x.from]);
  return logHTML(`${name}: delays, ${fmt(today)}`, ['Date', 'What held the job up', 'Cause', 'Days lost', 'Where it’s written'], s.days ? [...rows, ['', 'Total', '', String(s.days), '']] : rows);
}
