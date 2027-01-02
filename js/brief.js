// Brief me: one short page to read on the way in to a meeting. What you said you'd do, what's late from others, what's due
// by then, what keeps coming back, and what's new since the last one. Put together from the notebook as it is now: nothing
// is kept. js/app.js gathers it.
import { esc } from './ui.js';
import { card, ul, row, attr } from './project.js';
import { calIcon } from './meetings.js';

/** “in 40 min”, “in 3 hours”, “today”, “tomorrow”, “in 3 days”; '' when it has been. `days`: how many days from today it is. */
export function soon(at, days, now = Date.now()) {
  const m = Math.round((Date.parse(at) - now) / 6e4);
  if (!(m > -60)) return '';
  if (days === 0) return m < 1 ? 'now' : m < 60 ? `in ${m} min` : m < 720 ? `in ${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'}` : 'today';
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
const SHOW = { you: 8, late: 6, due: 5, again: 4, fresh: 8 };
const TITLES = { you: 'You said you’d', late: 'Late from others', due: 'Due by this meeting', again: 'Keeps coming back' };

/**
 * The page: { title, project, sub, soon, next ({ do, note, label } the agenda's button), cal, mine (whose notebook it is, is said),
 * you, late, due, again, fresh: [{ attrs, text, small (HTML), right, bad }], freshSince, people, first (no meeting was held yet), all }.
 */
export function briefHTML(d) {
  const r = (x) => row(attr(x.attrs), esc(x.text), x.small, x.right, !!x.bad);
  const part = (id, title, none = '') => { const l = d[id], k = SHOW[id], on = d.all.has(id);
    return !l.length && !none ? '' : card(id, title, l.length > k ? { badge: ` <span class="br-n">${l.length}</span>`, link: on ? 'Show less' : `All ${l.length}`, act: 'all:' + id } : { badge: l.length ? ` <span class="br-n">${l.length}</span>` : '' }, l.length ? ul((on ? l : l.slice(0, k)).map(r)) : `<p class="pp-none">${none}</p>`); };
  const you = d.mine ? part('you', TITLES.you, 'Nothing open with your name on it.') : card('you', TITLES.you, {}, '<p class="pp-none">Say whose notebook this is, and what you said you’d do shows here. <button type="button" class="linkish" data-do="owner">Set my name</button></p>');
  const quiet = !d.late.length && !d.due.length;
  return `<div class="pp-top"><h1>${esc(d.title)}</h1><span class="pp-pill br-pill">Brief</span></div>
    <p class="br-when">${d.soon ? `<b>${esc(d.soon[0].toUpperCase() + d.soon.slice(1))}</b> · ` : ''}${esc(d.sub)}${d.cal ? ' ' + calIcon(d.cal, d.title) : ''}</p>
    <div class="pp-acts"><button type="button" class="p" ${attr({ do: d.next.do, note: d.next.note })}>${esc(d.next.label)}</button><button type="button" data-do="copy">⧉ Copy</button>${d.project ? `<button type="button" data-do="project">🏗 ${esc(d.project)}</button>` : ''}</div>
    ${you}${part('late', TITLES.late)}${part('due', TITLES.due)}${quiet ? card('late', TITLES.late, {}, '<p class="pp-none">Nobody is late.</p>') : ''}${part('again', TITLES.again)}
    ${part('fresh', d.freshSince, 'Nothing new.')}${d.people ? `<p class="br-who"><b>Who comes</b> ${esc(d.people)}</p>` : ''}`;
}
/** The same, as words: { text, html }. */
export function briefText(d) {
  const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '’').replace(/&amp;/g, '&');
  const parts = [...Object.entries(TITLES).map(([k, t]) => [t, d[k]]), [d.freshSince, d.fresh]].filter(([, l]) => l.length), li = (x) => [x.text, [plain(x.small), x.right].filter(Boolean).join(' · ')].filter(Boolean).join(' — ');
  const head = [d.title, d.project && !d.title.toLowerCase().includes(d.project.toLowerCase()) ? d.project : '', d.sub].filter(Boolean).join(' · ');
  return { text: [head, ...parts.flatMap(([t, l]) => ['', t, ...l.map((x) => '• ' + li(x))]), ...(d.people ? ['', 'Who comes: ' + d.people] : [])].join('\n'),
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt"><p><b>${esc(head)}</b></p>${parts.map(([t, l]) => `<p style="margin:8pt 0 2pt"><b>${esc(t)}</b></p><ul style="margin:0">${l.map((x) => `<li>${esc(x.text)}${x.small || x.right ? ` <span style="color:#555">${esc([plain(x.small), x.right].filter(Boolean).join(' · '))}</span>` : ''}</li>`).join('')}</ul>`).join('')}${d.people ? `<p><b>Who comes:</b> ${esc(d.people)}</p>` : ''}</div>` };
}
/** The line on Today when a meeting is today or tomorrow: [{ key, name, when }]. */
export const soonHTML = (list) => list.map((x) => `<button type="button" class="jn-brief" data-brief="${esc(x.key)}"><span>👥 <b>${esc(x.name)}</b> ${esc(x.when)}</span><em>Brief me ›</em></button>`).join('');
