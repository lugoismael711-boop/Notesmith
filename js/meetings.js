// Every meeting on one page: each series (an OAC meeting, a team check-in), when its next one is, whether its last
// minutes went out, and what's open. What's shown is gathered in js/app.js; the names and the page's HTML are made here.
import { esc } from './ui.js';

const KNOWN = [[/\boac\b/i, 'OAC'], [/\bpre-?\s?(install|con)/i, 'PRE'], [/\bsub-?\s?contractors?\b|\bsubs\b/i, 'SUB'], [/\bdesign\b/i, 'DES'], [/\b(buy-?out|descope|scope)\b/i, 'BUY'],
  [/\bteam\b|\bstaff\b/i, 'TEAM'], [/\bcheck-?\s?in\b/i, 'CHK'], [/\bsafety\b/i, 'SAFE'], [/\bowners?\b|\bclient\b/i, 'OWN'], [/\bcoordination\b/i, 'CRD'], [/\bkick-?\s?off\b/i, 'KICK']];
const EXTERNAL = /\boac\b|\bowners?\b|\bclients?\b|\barchitects?\b|\bdesign\b|\bengineers?\b|\bsub-?\s?contractors?\b|\bsubs\b|\btrades?\b|\bvendors?\b|\bpre-?\s?(install|con)|\bcoordination\b|\blenders?\b|\bbank\b|\binspect|\bcommunity\b|\btenants?\b/i;
const SMALL = /^(the|a|an|and|of|for|with|on|at|in|weekly|biweekly|monthly|daily|meetings?|project)$/i;

/** A short name for a kind of meeting, from its name (until one is given): OAC meeting → OAC, Roof mockup review → RMR. */
export function shortName(name) {
  const k = KNOWN.find(([re]) => re.test(name));
  if (k) return k[1];
  const all = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Za-z0-9]+/).filter(Boolean), w = all.filter((x) => !SMALL.test(x));
  const l = w.length ? w : all;
  return (l.length > 1 ? l.slice(0, 4).map((x) => x[0]).join('') : (l[0] || 'MTG').slice(0, 4)).toUpperCase();
}
/** Is a meeting with this name held with people from outside? (Until it's said.) */
export const looksExternal = (name) => EXTERNAL.test(name || '');

export const badge = (x) => `<span class="mt-code${x.ext ? '' : ' in'}" aria-hidden="true">${esc(x.code)}</span>`;
export const sidePill = (ext) => `<span class="mt-pill ${ext ? 'ex' : 'in'}">${ext ? 'External' : '🔒 Internal'}</span>`;

/** 📅: the next meeting, on your own calendar (`state`: 'off', 'on', or 'moved' when its date changed since). */
export const calIcon = (state, name, more = '') => { const t = state === 'on' ? 'On my calendar' : state === 'moved' ? 'The date changed: update my calendar' : 'Put it on my calendar'; return `<button type="button" class="mt-cal ${state}" data-do="cal" ${more} title="${t}" aria-label="${esc(`${t}: ${name}`)}">📅</button>`; };
function row(x, by) {
  const small = [by === 'date' && x.project, x.ext ? 'External' : 'Internal'].filter(Boolean).join(' · ');
  const state = x.state ? (x.state.act ? `<button type="button" class="mt-pill ${x.state.cls} mt-sent" data-do="sent" data-key="${esc(x.key)}" aria-haspopup="menu" aria-label="${esc(x.state.text + ': ' + x.name)}">${esc(x.state.text)}</button>` : `<span class="mt-pill ${x.state.cls}">${esc(x.state.text)}</span>`) : '';
  return `<li class="mt-r" data-key="${esc(x.key)}">${badge(x)}
    <button type="button" class="mt-n" data-do="log" data-key="${esc(x.key)}"><b>${esc(x.name)}</b><small>${esc(small)}</small></button>
    ${x.next.brief ? `<button type="button" class="mt-brief" data-do="brief" data-key="${esc(x.key)}" aria-label="Brief me: ${esc(x.name)}">Brief me</button>` : ''}<div class="mt-x"><b${x.next.day ? '' : ' class="none"'}>${esc(x.next.text)}</b>${x.next.small ? `<small>${esc(x.next.small)}</small>` : ''}${x.next.cal ? calIcon(x.next.cal, x.name, `data-key="${esc(x.key)}"`) : ''}</div>
    <div class="mt-s">${state}<small>${esc(x.last)}</small></div>
    <div class="mt-c">${x.late ? `<span class="late">${x.late} late</span> ` : ''}<span>${x.open ? `${x.open} open` : 'Nothing open'}</span></div></li>`;
}
const seg = (name, label, items, on) => `<div class="mt-seg" role="group" aria-label="${label}">${items.map(([v, l]) => `<button type="button" data-do="${name}:${v}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`;

/**
 * The page's HTML: { groups: [{ name, rows }], side ('all', 'in' or 'ex'), by ('project' or 'date'), total, old (how many long-finished
 * ones are left out), showOld }.
 */
export function meetingsHTML(d) {
  const none = d.total ? `<p class="mt-none">No ${d.side === 'in' ? 'internal' : 'external'} meetings.</p>`
    : '<p class="mt-none">No meetings yet. <b>＋ New meeting</b> starts an agenda, and after the meeting it becomes the minutes.</p>';
  return `<div class="mt-top"><h1>Meetings</h1><button type="button" class="mt-kinds" data-do="kinds" aria-label="Kinds of meetings">⚙<span> Kinds</span></button><button type="button" class="mt-new" data-do="new" aria-haspopup="menu">＋ New meeting</button></div>
    ${d.total ? `<div class="mt-tools">${seg('side', 'Which meetings', [['all', 'All'], ['in', 'Internal'], ['ex', 'External']], d.side)}${seg('by', 'Grouped', [['project', 'By project'], ['date', 'By date']], d.by)}</div>` : ''}
    ${d.groups.map((g) => `<section class="mt-g"><h2>${g.project ? `<button type="button" data-do="project" data-project="${esc(g.project)}">${esc(g.name)}<span aria-hidden="true"> ›</span></button>` : esc(g.name)}</h2><ul role="list">${g.rows.map((x) => row(x, d.by)).join('')}</ul></section>`).join('') || none}
    ${d.old ? `<button type="button" class="mt-old" data-do="old">${d.showOld ? 'Hide finished meetings' : `Show finished meetings (${d.old})`}</button>` : ''}`;
}
