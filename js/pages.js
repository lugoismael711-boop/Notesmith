// Every page of the knowledge base on one screen: a page for anything worth keeping (a system, a trade, a decision).
// What's shown is gathered in js/app.js; the HTML is made here. A page itself is drawn in js/journal.js.
import { esc } from './ui.js';
import { card, ul, attr } from './project.js';

const row = (p, its = '') => `<li class="pg-r"><button type="button" class="pp-r" ${attr({ do: 'open', note: p.id })}><span class="pp-g"><span class="pp-t">${esc(p.title)}</span><small>${[p.project && p.project !== its && `<b>${esc(p.project)}</b>`, esc(p.kind), p.also && `also ${esc(p.also)}`, esc(p.say)].filter(Boolean).join(' · ') || 'Nothing written yet'}</small></span>
    <span class="pp-d">${p.links ? `<em title="Lines that link to it">${p.links} link${p.links === 1 ? '' : 's'}</em>` : ''}${esc(p.date)}</span></button><button type="button" class="pg-star" ${attr({ do: 'star', note: p.id })} aria-pressed="${p.star}" aria-label="Favorite: ${esc(p.title)}">${p.star ? '★' : '☆'}</button></li>`;
const SORTS = [['new', 'Latest'], ['az', 'A to Z'], ['links', 'Most linked']];

/**
 * { project (whose pages are shown; '': every project's), pick (there are projects to choose from), q (what's typed), exact (there's a page with that name),
 * stars, pages (each with `its`: the project's), total, wanted: [{ name, project, count }], sort, all }
 */
export function pagesHTML(d) {
  const P = d.project, count = (k) => ({ badge: ` <span class="jn-rcount">${k}</span>` }), rows = (l) => ul(l.map((x) => row(x, P)));
  const cut = (l) => (l.length > 60 && !d.all ? rows(l.slice(0, 60)) + `<button type="button" class="pp-l pp-foot" data-do="all">All ${l.length}</button>` : rows(l));
  const pick = d.pick ? `<div class="jn-for"><button type="button" class="jn-forb" data-do="project" aria-haspopup="menu"><span aria-hidden="true">🏗</span> ${esc(P || 'All projects')} <i aria-hidden="true">▾</i></button></div>` : '';
  const make = d.q && !d.exact ? `<button type="button" class="pg-make" data-do="make">＋ Make a page called <b>“${esc(d.q)}”</b>${P ? ` in ${esc(P)}` : ''}</button>` : '';
  if (d.q) return pick + make + (d.pages.length ? card('found', d.pages.length === 1 ? '1 page' : `${d.pages.length} pages`, {}, rows(d.pages.slice(0, 60))) : '') + `<button type="button" class="pp-l pg-find" data-do="find">🔍 Search ${P ? esc(P) : 'everything'} for “${esc(d.q)}”</button>`;
  const its = P ? d.pages.filter((x) => x.its) : d.pages, loose = P ? d.pages.filter((x) => !x.project) : [], others = P ? d.pages.length - its.length - loose.length : 0;
  const seg = (l) => (l.length > 1 ? `<div class="mt-seg" role="group" aria-label="In order of">${SORTS.map(([v, x]) => `<button type="button" data-do="sort:${v}" aria-pressed="${v === d.sort}">${x}</button>`).join('')}</div>` : '');
  const say = `<p class="pp-none">Make one for anything you want to remember: a system (Boilers), a trade, a product, a lesson learned. Type its name above. It starts with every line your meetings and notes already have about it${P ? ` in ${esc(P)}` : ''}.</p>`;
  const kinds = d.kinds.length ? card('kinds', 'Fact sheets', {}, `<div class="co-on">${d.kinds.map((x) => `<button type="button" class="co-chip" ${attr({ do: 'kind', kind: x.name })}>${esc(x.name)} <i>${x.count}</i></button>`).join('')}</div>`) : '';
  return pick + (d.stars.length ? card('stars', 'Favorites', {}, rows(d.stars)) : '') + kinds +
    (its.length ? card('all', P || 'All pages', count(its.length), seg(its) + cut(its)) : card('all', P ? `No pages in ${P} yet` : 'No pages yet', {}, say)) +
    (loose.length ? card('loose', 'For every project', count(loose.length), (its.length > 1 ? '' : seg(loose)) + cut(loose)) : '') +
    (others ? `<button type="button" class="pp-l pg-find" data-do="everything">${others} page${others === 1 ? '' : 's'} in other projects ›</button>` : '') +
    (d.wanted.length ? card('wanted', 'Linked to, but no page yet', {}, `<div class="co-on">${d.wanted.map((w) => `<button type="button" class="co-chip" ${attr({ do: 'want', name: w.name, project: w.project })}>${esc(w.name)} <i>${!P && w.project ? `${esc(w.project)} · ` : ''}${w.count}</i></button>`).join('')}</div>`) : '');
}
export const pagesHead = `<div class="pp-top"><h1>Pages</h1><button type="button" class="pg-map" data-do="map">🗺 Map</button></div><p class="pp-sub">What you know, one subject to a page. Each page also gathers every line about it, from every meeting and note.</p>
  <form class="pg-new"><input type="search" class="pg-in" placeholder="Find or make a page" aria-label="Find a page, or name a new one" autocomplete="off" enterkeyhint="go"><button type="submit">Open</button></form><div class="pg-list"></div>`;

/** The same screen, as a table of one kind of page, and as a map. */
export const kindHead = (kind) => `<div class="pp-top"><button type="button" class="pp-l pg-back" data-do="pages">‹ Pages</button><h1>${esc(kind)}</h1></div><form class="pg-new"><input type="search" class="pg-in" placeholder="Find or name one" aria-label="Find one, or name a new one" autocomplete="off" enterkeyhint="go"><button type="submit">＋ New</button></form><div class="pg-list"></div>`;
export const mapHead = `<div class="pp-top"><button type="button" class="pp-l pg-back" data-do="pages">‹ Pages</button><h1>Map</h1></div><div class="mp-bar"><div class="mp-pick"></div><input type="search" class="pg-in" placeholder="Find a page" aria-label="Find a page on the map" autocomplete="off"></div>
  <div class="mp-box"><div class="mp-zoom"><button type="button" data-do="zoom:in" aria-label="Closer">＋</button><button type="button" data-do="zoom:out" aria-label="Farther">−</button><button type="button" data-do="zoom:fit" aria-label="All of it">⤢</button></div></div><div class="pg-list"></div>`;
/** Under the map: what's picked, { id, title, small, near: [{ id, title, w }] }, or what the colors are. */
export const mapCard = (d) => (d.pick ? `<section class="mp-card"><div class="pp-g"><b>${esc(d.pick.title)}</b><small>${esc(d.pick.small)}</small></div><button type="button" class="wt-mail" ${attr({ do: 'open', note: d.pick.id })}>Open</button>${d.pick.near.length ? `<div class="co-on">${d.pick.near.map((x) => `<button type="button" class="co-chip" ${attr({ do: 'near', note: x.id })}>${esc(x.title)} <i>${x.w}</i></button>`).join('')}</div>` : '<p class="pp-none">Nothing is linked to it yet.</p>'}</section>`
  : `${d.legend.length ? `<div class="mp-key">${d.legend.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.name)}</span>`).join('')}</div>` : ''}<p class="mp-say">${d.say}</p>`);

/** Under a page: every line that says its name. { sum, kind, html, count, docs, names, title, project (the page's), more (lines elsewhere), wide (they're shown) } */
export const mentionsHTML = (d, chips) => `<h3>Mentioned in${d.project && !d.wide ? ` ${esc(d.project)}` : ''} ${d.count ? `<span class="jn-rcount">${d.count}</span>` : ''}${d.more > 0 || d.wide ? `<button type="button" class="pp-l bn-wide" data-wide aria-pressed="${!!d.wide}">${d.wide ? `Only ${esc(d.project)}` : `${d.more} more outside it ›`}</button>` : ''}</h3>${d.docs || d.kind ? `${chips ? `<div class="qs-ks" role="group" aria-label="Show only">${chips}</div>` : ''}<ul class="qs-list" role="list">${d.html}</ul>` : ''}
  <p class="bn-say">${d.docs ? 'Every line' : 'When a meeting or a note has a line'} with ${d.names.map((n) => `“${esc(n)}”`).join(' or ')}${d.docs ? ', the latest first.' : ', it shows here.'} <button type="button" class="pp-l" data-aka>${d.names.length > 1 ? 'Change the other names' : '＋ Other names'}</button></p>`;
