// A page for each project: its next meeting, open items, notes, photos, meetings, recordings, people and files, put
// together from the documents that have the project, and the lines on days and pages that are filed under it ([[Maple St]]).
// What's shown is gathered in js/app.js; the lines and the page's HTML are made here.
import { esc } from './ui.js';
import * as J from './journal.js';
import { badge, calIcon } from './meetings.js';

/** A project's name as it's compared: in any case, however it's spaced. */
export const projKey = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
/** A line can be filed under it (a link's name can't have brackets in it). */
export const canTag = (name) => !!name && !/[[\]\n]/.test(name);
const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tagRE = (name) => new RegExp(`#?\\[\\[${safe(name)}\\]\\]|(^|\\s)#${safe(name)}(?=$|[\\s,.;:!?)])`, 'giu');
const LEADS = /(?:^|\s)(?:a|an|the|at|on|in|for|from|to|of|by|with|about|near|and|or|re:?|per)$/i;      // “Meet the super at [[Maple St]]”: its name is part of what's said

/** The project a line is filed under, of `names` (the first one on it), or ''. */
export function lineProject(text, names) {
  const at = names.map((n) => [String(text).search(tagRE(n)), n]).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0] || b[1].length - a[1].length);
  return at.length ? at[0][1] : '';
}
/** What a line says without the project on it: at its start or end the name goes, and in a sentence it stays, as words. */
function said(text, name) {
  return String(text).replace(tagRE(name), (_, a) => (a || '') + '\u0001').replace(/^\s*\u0001[\s:,–—-]*/, '')
    .replace(/\s*\u0001([.!?]?)\s*$/, (_, end, at, whole) => (LEADS.test(whole.slice(0, at)) ? ` ${name}${end}` : end)).replace(/\u0001/g, name);
}
/** A line taken off a project (a task stays a task). */
export function untag(text, name) {
  const t = J.taskOf(text), rest = t && text.endsWith(t.rest) ? t.rest : text;
  return text.slice(0, text.length - rest.length) + said(rest, name);
}
/** A line filed under a project (`old`: the one it was under). */
export const tagged = (text, name, old = '') => { const t = (old ? untag(text, old) : String(text)).trimEnd(); return t ? `${t} [[${name}]]` : `[[${name}]]`; };

/**
 * What's filed under a project on days and pages: { lines: [{ note, item, text, done }], sounds: [{ note, item, id, name }], photos: [{ note, item, id, desc, at… }] }.
 * A line that's only the project's name: the lines under it are what's filed.
 */
export function filedLines(all, name) {
  const lines = [], sounds = [], photos = [];
  if (!canTag(name)) return { lines, sounds, photos };
  for (const { note, lines: found } of J.linkedRefs(all, name, null)) for (const { item, sub } of found) {
    const say = (it) => { const t = J.noSounds(it.text).trim(), k = J.taskOf(t); return { text: said(k ? k.rest : t, name).trim(), done: k ? !!k.done : null }; };
    const top = Math.min(...sub.map((x) => x.indent));
    for (const it of say(item).text ? [item] : J.soundsIn(item.text).length || J.photosIn(item.text).length ? [] : sub.filter((x) => x.indent === top)) { const s = say(it); if (s.text) lines.push({ note, item: it, ...s }); }
    for (const it of [item, ...sub]) for (const s of J.soundsIn(it.text)) sounds.push({ note, item: it, ...s });
    for (const it of [item, ...sub]) for (const x of J.photosIn(it.text)) photos.push({ ...x, note, item: it });
  }
  return { lines, sounds, photos };
}

export const card = (id, title, { badge = '', link = '', act = '' } = {}, body = '') => `<section class="pp-c" data-card="${id}" aria-label="${esc(title)}"><h2>${esc(title)}${badge}${link ? `<button type="button" class="pp-l" data-do="${act}">${esc(link)}</button>` : ''}</h2>${body}</section>`;
export const ul = (rows) => `<ul role="list">${rows.join('')}</ul>`;
export const line = (attrs, title, small, date, late = false) => `<button type="button" class="pp-r" ${attrs}><span class="pp-g"><span class="pp-t">${title}</span>${small ? `<small>${small}</small>` : ''}</span>${date ? `<span class="pp-d${late ? ' late' : ''}"${late ? ' title="Overdue"' : ''}>${esc(date)}</span>` : ''}</button>`;
export const row = (...a) => `<li>${line(...a)}</li>`;
export const attr = (o) => Object.entries(o).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');

/** What a project's page shows at a time, in the look that has tabs: [the cards, what it's called]. */
export const TABS = [['', 'Overview'], ['items', 'Open items'], ['meetings', 'Meetings'], ['asks changes', 'RFIs and changes'], ['notes pages mails', 'Notes'], ['delays decisions', 'Delays and decisions'], ['checks', 'Checklists'], ['photos', 'Photos'], ['files recs', 'Files'], ['people', 'Directory']];
/** The cards a tab has (null: all of them). */
export const tabCards = (t) => (t ? (TABS.find(([ids]) => ids.split(' ').includes(t)) || [t])[0].split(' ') : null);

/**
 * The page's HTML, of what was gathered: { name, sub, next, items, late, photos, photoCount, notes, recordings, kinds (of meetings), logs (js/records.js), people, files,
 * and `all`: the cards that show everything }. Each list has all there is; here it's cut to the newest few.
 */
export function projectHTML(d) {
  const cut = (id, list, k) => (d.all.has(id) ? list : list.slice(0, k));
  const more = (id, list, k) => (list.length > k ? { link: d.all.has(id) ? 'Show less' : id === 'items' ? 'See all' : `All ${list.length}`, act: 'all:' + id } : {});
  const foot = (id, list, k) => (list.length > k ? `<button type="button" class="pp-l pp-foot" data-do="all:${id}">${d.all.has(id) ? 'Show less' : `All ${list.length}`}</button>` : '');
  const x = d.next, when = x && x.at ? new Date(x.at) : null;
  const next = !x ? '' : `<div class="pp-next${x.none ? ' none' : ''}">${x.none ? '' : `<div class="pp-date">${when ? `<i>${esc(when.toLocaleDateString([], { month: 'short' }))}</i>${when.getDate()}` : '<i>Date</i>?'}</div>`}
      <div class="pp-g"><b>${esc(x.title)}</b><small>${esc(x.info)}</small></div>${x.cal ? calIcon(x.cal, x.title) : ''}${x.brief ? `<button type="button" class="br-go" ${attr({ do: 'brief', key: x.brief })}>Brief me</button>` : ''}<button type="button" class="wt-mail" ${x.id ? attr({ do: 'open', note: x.id }) : attr({ do: 'agenda', note: x.from })}>${esc(x.label)}</button></div>`;
  const items = d.hasMeetings ? card('items', 'Open items', { badge: d.items.length ? ` <span class="jn-count">${d.items.length}</span>${d.late ? ` <span class="my-late">${d.late} overdue</span>` : ''}` : '', ...more('items', d.items, 5) },
    d.items.length ? ul(cut('items', d.items, 5).map((i) => row(attr({ do: 'item', note: i.note, ai: i.ai }), esc(i.text), `${esc(i.num)}${i.num ? ' · ' : ''}${i.you ? '<b>You</b>' : esc(i.owner)}${i.hold ? ' · <b>On hold</b>' : ''}${i.where ? ' · ' + esc(i.where) : ''}${i.next ? `<span class="pp-nx">Next: ${esc(i.next)}</span>` : ''}`, i.due, i.late)))
      : '<p class="pp-none">Nothing open.</p>') : '';
  const photos = d.photoCount ? card('photos', 'Photos', d.photoCount > 4 ? { link: d.all.has('photos') ? 'Show less' : `All ${d.photoCount}`, act: 'all:photos' } : {},
    `<div class="pp-ph">${d.photos.map((p) => `<button type="button" data-do="photo" data-i="${p.i}" aria-label="${esc(p.desc || 'Photo')}"><img alt="" data-media="${esc(p.media)}"><span>${esc(p.desc)}</span></button>`).join('')}</div>
    ${d.all.has('photos') && d.photos.length < d.photoCount ? '<button type="button" class="pp-l pp-foot" data-do="photos">Show more</button>' : ''}`) : '';
  const notes = card('notes', 'Notes', { link: '＋ New note', act: 'note' }, d.notes.length ? ul(cut('notes', d.notes, 5).map((n) => row(attr({ do: 'open', note: n.note, ...(n.line ? { line: n.line } : {}) }),
    `${n.done === null || n.done === undefined ? '' : n.done ? '☑ ' : '☐ '}${n.line ? `“${esc(n.title)}”` : esc(n.title)}`, esc(n.small), n.date))) + foot('notes', d.notes, 5) : '<p class="pp-none">None yet.</p>');
  const mails = d.mails.length || d.canDrop ? card('mails', 'Emails', { link: '＋ From a file', act: 'mail-in' }, d.mails.length ? ul(cut('mails', d.mails, 5).map((n) => row(attr({ do: 'open', note: n.note }), esc(n.title), esc(n.small), n.date))) + foot('mails', d.mails, 5) : '<p class="pp-none">Drag one here from Outlook: it’s kept with its files, and search finds it.</p>') : '';
  const pages = !d.pages ? '' : card('pages', 'Pages', { link: '＋ New page', act: 'page' }, d.pages.length ? ul(cut('pages', d.pages, 5).map((n) => row(attr({ do: 'open', note: n.note }), `📄 ${esc(n.title)}`, esc(n.small), n.date))) + foot('pages', d.pages, 5)
    : '<p class="pp-none">A page for anything worth keeping: a system, a trade, a decision. It gathers every line about it.</p>');
  const recs = d.recordings.length ? card('recs', 'Recordings', more('recs', d.recordings, 4), ul(cut('recs', d.recordings, 4).map((r) => `<li class="pp-rec" data-sound="${esc(r.id)}"><button type="button" class="pp-play" data-do="play" aria-label="Play ${esc(r.title)}">▶</button>
    ${line(attr({ do: 'open', note: r.note, ...(r.line ? { line: r.line } : {}) }), esc(r.title), esc(r.small), r.date)}</li>`))) : '';
  // its meetings by kind: a tap opens one's latest meetings in place (the only kind there is, is open)
  const one = d.kinds.length === 1, ms = (x) => `<ul role="list" class="pp-km">${x.meets.slice(0, 3).map((m) => row(attr({ do: 'open', note: m.note }), esc(m.title), esc(m.small), m.date) + (m.copy ? `<li class="pp-copy">${line(attr({ do: 'open', note: m.copy }), '↳ Its agenda, as it was', '', '')}</li>` : '')).join('')}
    ${x.key.startsWith('n:') ? '' : `<li><button type="button" class="pp-l pp-foot" ${attr({ do: 'series', key: x.key })}>${x.count > 1 ? `All ${x.count} meetings` : 'The series'}, items and topics ›</button></li>`}</ul>`;
  const kind = (x) => { const on = one !== x.on; return `<li class="pp-k"><button type="button" class="pp-r" ${attr({ do: 'kind', key: x.key })} aria-expanded="${on}">${badge(x)}<span class="pp-g"><span class="pp-t">${esc(x.name)}</span><small>${x.count} meeting${x.count === 1 ? '' : 's'} · ${esc(x.next)}</small></span><span class="pp-d">${x.late ? `<b class="late">${x.late} late</b>` : ''}${x.open ? `${x.open} open` : ''}</span><i aria-hidden="true">${on ? '▾' : '▸'}</i></button>${on ? ms(x) : ''}</li>`; };
  const meets = card('meetings', 'Meetings', { link: d.kinds.length ? '＋ New meeting' : '＋ New agenda', act: 'first' }, d.kinds.length ? ul(cut('meetings', d.kinds, 8).map(kind)) + foot('meetings', d.kinds, 8) : '<p class="pp-none">None yet.</p>');
  const people = card('people', 'Project directory', { link: d.people.length ? 'Edit' : '＋ Add', act: 'people' }, d.people.length ? ul(cut('people', d.people, 6).map((p) => `<li class="pp-p"><button type="button" class="pp-r" ${attr(p.on ? { do: 'person', who: p.on.name } : { do: 'who', who: p.key })} title="Change">
    <span class="pp-g"><span class="pp-t">${esc(p.name)}</span><small>${[p.role && esc(p.role), p.company && esc(p.company), p.at && p.at.length && `in ${esc(p.at.length > 1 ? `${p.at.slice(0, -1).join(', ')} and ${p.at[p.at.length - 1]}` : p.at[0])}`, p.you && '<b>You</b>', p.open && `${p.open} open`, p.late && `<b class="wt-late">${p.late} overdue</b>`].filter(Boolean).join(' · ') || 'Nothing open'}</small></span></button>
    ${p.owes ? `<button type="button" class="pp-mail" ${attr({ do: 'mail', who: p.key })} aria-label="Follow up with ${esc(p.name)}" title="Follow up">✉</button>` : ''}</li>`)) + foot('people', d.people, 6) + (d.companies.length ? `<div class="co-on"><span>Companies</span>${d.companies.map((c) => `<button type="button" class="rp-chip" ${attr({ do: 'company', name: c })}>${esc(c)} ›</button>`).join('')}</div>` : '') : '<p class="pp-none">The people on this job: they’re kept from its meetings too.</p>');
  const files = d.files.length ? card('files', 'Files', more('files', d.files, 4), ul(cut('files', d.files, 4).map((f) => row(attr({ do: 'file', i: f.i }), esc(f.name), esc(f.small), f.date)))) : '';
  // (the Jobsite look: its numbers across the top, and one kind of thing at a time)
  const n = d.nums, nums = !n ? '' : `<div class="pp-nums">${[['items', n.late, 'Overdue', n.late], ['items', n.open, 'Open items'], ['asks', n.asks, 'RFIs, submittals', n.asksLate], ['delays', n.days, 'Days lost']].map(([to, v, what, bad]) => `<button type="button" data-do="tab:${to}"${bad ? ' class="late"' : ''}><b>${v}</b>${what}</button>`).join('')}</div>`;
  const has = (ids) => ids.split(' ').some((id) => html.includes(`data-card="${id}"`)), html = [items, ...d.logs, ...d.said, d.checks, photos, pages, notes, mails, meets, recs, people, files].join('');
  const tabs = !n ? '' : `<div class="pp-tabs" role="group" aria-label="Show">${TABS.filter(([ids]) => !ids || has(ids)).map(([ids, label]) => `<button type="button" data-do="tab:${ids.split(' ')[0]}" aria-pressed="${(d.tab || '') === ids.split(' ')[0]}">${label}</button>`).join('')}</div>`;
  return `<div class="pp-top"><h1>${esc(d.name)}</h1><span class="pp-pill">Project</span></div><p class="pp-sub">${esc(d.sub)}</p>${tabs}${nums}
    <div class="pp-acts"><button type="button" class="p" data-do="note">＋ New note</button><button type="button" data-do="photos-add">📷 Photo</button><button type="button" data-do="rec">🎙 Record</button><button type="button" data-do="find" aria-label="Search this project">🔍<span> Search this project</span></button></div>
    ${d.left ? `<div class="pp-left" role="status"><span><b>${d.left === 1 ? '1 document' : `${d.left} documents`} may belong here.</b> ${d.left === 1 ? 'It was in this project’s folder, or has' : 'They were in this project’s folder, or have'} its name.</span><button type="button" class="p" data-do="bring">Add ${d.left === 1 ? 'it' : 'them'}…</button><button type="button" data-do="skip">Not now</button></div>` : ''}${next}<div class="pp-grid"><div class="pp-col">${items}${d.logs.length > 1 ? d.logs[0] : ''}${d.said[0] || ''}${d.checks}${photos}${pages}${notes}${mails}</div><div class="pp-col">${meets}${d.logs.length > 1 ? d.logs[1] : ''}${d.said[1] || ''}${recs}${people}${files}${d.logs.length === 1 ? d.logs[0] : ''}</div></div>
    <div class="pp-bare"><button type="button" data-do="bring">＋ Add documents, or restore deleted ones…</button>${d.bare ? '<button type="button" data-do="rename">Rename</button><button type="button" data-do="remove">Remove this project</button>' : ''}</div>`;
}

/** The projects, above the list of documents: [{ name, docs, open, late }], the one open `on`. ＋ Add is always there. */
export function projectRows(list, { on = '', folded = false, max = 0 } = {}) {
  const shown = max ? list.slice(0, max) : list;
  return `<li class="pl"><div class="pl-top"><button type="button" class="pl-h" data-projects="fold" aria-expanded="${!folded}" ${list.length ? '' : 'disabled'}><span>Projects</span><i>${!list.length ? '' : folded ? `▸ ${list.length}` : '▾'}</i></button><button type="button" class="pl-add" data-projects="add" aria-label="Add a project">＋ Add</button></div>${folded ? '' : shown.map((p) =>
    `<button type="button" class="pl-i${projKey(p.name) === projKey(on) ? ' current' : ''}" data-open-project="${esc(p.name)}"><b>${esc(p.name)}</b>${p.docs ? `<small>${p.docs} doc${p.docs === 1 ? '' : 's'}</small>` : ''}<span></span>${p.late ? `<em>${p.late} late</em>` : ''}${p.open ? `<i>${p.open} open</i>` : ''}</button>`).join('') +
    (shown.length < list.length ? `<button type="button" class="pl-i pl-more" data-projects="all">All ${list.length} projects</button>` : '')}</li>`;
}
