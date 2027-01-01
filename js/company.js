// A page for each company: everything about one sub or vendor, on every project. Nothing to set up: it's put together
// from who comes to the meetings, what they're responsible for and what's attached to it. js/app.js gathers it.
import { esc } from './ui.js';
import { card, ul, line, row, attr } from './project.js';

const many = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`;
/** A company however it's written: “Apex Electric, Inc.” is “Apex Electric”. */
export const coKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim().replace(/ (inc|incorporated|llc|l l c|corp|corporation|ltd|limited|pllc|llp)$/, '');

/** A company's page: { name, sub, groups (its open items by project), open, late, people, call (numbers can be called from here), meets, files, all (the cards that show everything) }. */
export function companyHTML(d) {
  const cut = (id, list, k) => (d.all.has(id) ? list : list.slice(0, k)), foot = (id, list, k) => (list.length > k ? `<button type="button" class="pp-l pp-foot" data-do="all" data-id="${esc(id)}">${d.all.has(id) ? 'Show less' : `All ${list.length}`}</button>` : '');
  const item = (i) => row(attr({ do: 'item', note: i.note, ai: i.ai }), esc(i.text), `${esc(i.num)} · ${esc(i.owner)}${i.hold ? ' · <b>On hold</b>' : ''}${i.next ? `<span class="pp-nx">Next: ${esc(i.next)}</span>` : ''}${i.done ? `<span class="pp-nx">✓ Followed up ${esc(i.done)}</span>` : ''}`, i.due, i.late);
  const items = card('items', 'Open items', { badge: d.open ? ` <span class="jn-count">${d.open}</span>${d.late ? ` <span class="my-late">${d.late} late</span>` : ''}` : '' }, d.groups.length ? d.groups.map((g) =>
    `<div class="co-g">${g.project ? `<button type="button" class="co-p" ${attr({ do: 'project', project: g.project })}>${esc(g.project)} ›</button>` : '<b class="co-p">No project</b>'}<span>${g.items.length} open${g.late ? ` · <b class="wt-late">${g.late} late</b>` : ''}</span></div>${ul(cut('p:' + g.project, g.items, 5).map(item))}${foot('p:' + g.project, g.items, 5)}`).join('') : '<p class="pp-none">Nothing open.</p>');
  const people = card('people', 'People', {}, d.people.length ? ul(cut('people', d.people, 8).map((p) => `<li class="pp-p"><button type="button" class="pp-r" ${attr({ do: 'who', who: p.key, name: p.name })} title="Their email address and phone number"><span class="pp-g"><span class="pp-t">${esc(p.name)}</span><small>${[p.phone && !d.call && esc(p.phone), p.email && esc(p.email), p.open && `${p.open} open`, p.late && `<b class="wt-late">${p.late} late</b>`].filter(Boolean).join(' · ') || 'Tap to add an email or phone number'}</small></span></button>
    ${p.phone && d.call ? `<a class="co-tel" href="tel:${esc(p.phone.replace(/[^\d+*#,;]/g, ''))}" aria-label="Call ${esc(p.name)}">📞 ${esc(p.phone)}</a>` : ''}${p.open ? `<button type="button" class="pp-mail" ${attr({ do: 'mail', who: p.key })} aria-label="Follow up with ${esc(p.name)}" title="Follow up">✉</button>` : ''}</li>`)) + foot('people', d.people, 8) : '<p class="pp-none">Nobody yet.</p>');
  const meets = card('meets', d.meets.length === 1 ? 'Last meeting' : 'Meetings they came to', d.meets.length ? { badge: ` <span class="co-n">${d.meets.length}</span>` } : {}, d.meets.length ? ul(cut('meets', d.meets, 4).map((m) => row(attr({ do: 'open', note: m.note }), esc(m.title), esc(m.small), m.date))) + foot('meets', d.meets, 4) : '<p class="pp-none">None yet.</p>');
  const files = d.files.length ? card('files', 'Files', { badge: ` <span class="co-n">${d.files.length}</span>` }, ul(cut('files', d.files, 6).map((f) => row(attr({ do: 'file', i: f.i }), esc(f.name), esc(f.small), f.date))) + foot('files', d.files, 6)) : '';
  return `<div class="pp-top"><h1>${esc(d.name)}</h1><span class="pp-pill co-pill">Company</span></div><p class="pp-sub">${esc(d.sub)}</p>
    <div class="pp-acts">${d.open ? '<button type="button" class="p" data-do="mail-all">✉ Follow up</button>' : ''}<button type="button" data-do="find">🔍 Search<span> for ${esc(d.name)}</span></button><button type="button" data-do="list">All companies</button></div>
    <div class="pp-grid"><div class="pp-col">${items}</div><div class="pp-col">${people}${meets}${files}</div></div>`;
}

const coRow = (c) => `<li>${line(attr({ do: 'company', name: c.name }), esc(c.name), esc([c.people.slice(0, 3).join(', ') + (c.people.length > 3 ? ` and ${c.people.length - 3} more` : ''), c.projects.length > 2 ? many(c.projects.length, 'project') : c.projects.join(', ')].filter(Boolean).join(' · ')), '').replace(/<\/button>$/, `<span class="pp-d">${c.late ? `<b class="late">${c.late} late</b>` : ''}${c.open ? `${c.open} open` : ''}</span></button>`)}</li>`;
/** All of them: those with something open first. */
export function companiesHTML(list) {
  const open = list.filter((c) => c.open).sort((a, b) => b.late - a.late || b.open - a.open || a.name.localeCompare(b.name)), rest = list.filter((c) => !c.open).sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="pp-top"><h1>Companies</h1></div><p class="pp-sub">${list.length ? 'From who comes to your meetings. A company shows up when it’s written next to someone’s name.' : 'None yet. Write a company next to someone’s name in a meeting’s attendees, and it gets a page.'}</p>
    ${open.length ? card('open', 'With open items', {}, ul(open.map(coRow))) : ''}${rest.length ? card('rest', open.length ? 'Nothing open' : 'All', {}, ul(rest.map(coRow))) : ''}`;
}
/** When searching: the companies with that name, above the documents. */
export const companyRows = (list) => (list.length ? `<li class="pl"><div class="pl-top"><span class="pl-h"><span>Companies</span></span></div>${list.map((c) => `<button type="button" class="pl-i" data-open-company="${esc(c.name)}"><b>${esc(c.name)}</b><span></span>${c.late ? `<em>${c.late} late</em>` : ''}${c.open ? `<i>${c.open} open</i>` : ''}</button>`).join('')}</li>` : '');
