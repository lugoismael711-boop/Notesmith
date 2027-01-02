// Fact sheets: the set facts of a page (maker, size, supplier, lead time), and every page of one kind in a table.
// A fact is a line of the page, “Maker:: Lochinvar”, and so is the page's kind, “Kind:: Equipment”: they sync, are found by
// searching, and go in a Markdown file, as its other lines do. js/app.js gathers them and keeps what's changed.
import { esc } from './ui.js';
import { attr } from './project.js';

const FACT = /^([A-Za-z][\w -]{0,30}?)::\s*(.*)$/s;
export const factKey = (name) => String(name || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
/** “Maker:: Lochinvar” → { name, key, value }, or null. */
export function factOf(text) { const m = FACT.exec(text || ''); return m ? { name: m[1].trim(), key: factKey(m[1]), value: m[2].trim() } : null; }
/** A line of a page that isn't one of its facts. */
export const notFact = (line) => !factOf(line);

/** The kinds there are to begin with, and what each has. */
export const STARTERS = {
  Equipment: ['Maker', 'Model', 'Size', 'Supplier', 'Lead time'],
  Material: ['Maker', 'Product', 'Color', 'Supplier', 'Lead time'],
  Room: ['Floor', 'Floor finish', 'Walls', 'Ceiling'],
  Trade: ['Company', 'Contact', 'Phone', 'Email'],
};
/** A page's facts, of its lines: { kind, facts: Map(key → { name, key, value, id }), ids (the lines they are) }. The first of each name counts. */
export function factsOf(items) {
  const facts = new Map(), ids = new Set();
  let kind = '';
  items.forEach((it, i) => {
    const f = it.indent ? null : factOf(it.text);
    if (!f || f.key === 'alias' || facts.has(f.key) || (items[i + 1] && items[i + 1].indent > 0)) return;
    ids.add(it.id);
    facts.set(f.key, { ...f, id: it.id });
    if (f.key === 'kind') kind = f.value;
  });
  facts.delete('kind');
  return { kind, facts, ids };
}
/** Changes one line of a page's: a fact's value, or ('') no such fact. `make(text)` makes a new line. Returns the lines. */
export function putFact(items, name, value, make) {
  const key = factKey(name), { ids } = factsOf(items), at = items.findIndex((x) => ids.has(x.id) && factOf(x.text).key === key), text = `${name}:: ${value}`;
  if (at >= 0) { if (value) items[at].text = text; else items.splice(at, 1); return items; }
  if (!value) return items;
  let last = -1;
  items.forEach((x, i) => { if (ids.has(x.id) || (!x.indent && /^alias::/i.test(x.text))) last = i; });
  items.splice(key === 'kind' ? 0 : last + 1, 0, make(text));
  return items;
}

/** At the top of a page: { kind, rows: [{ name, key, html, none }], count (pages of the kind) }. */
export function sheetHTML(d) {
  return `<section class="fs" aria-label="Facts"><div class="fs-top"><button type="button" class="fs-kind${d.kind ? '' : ' none'}" data-fs="kind" aria-haspopup="menu">${d.kind ? esc(d.kind) : 'Facts'} <i aria-hidden="true">▾</i></button>${d.kind ? `<button type="button" class="pp-l" data-fs="table">${d.count > 1 ? `All ${d.count} in a table` : 'As a table'} ›</button>` : ''}</div>
    <div class="fs-list">${d.rows.map((r) => `<div class="fs-f"><span class="fs-n">${esc(r.name)}</span><div class="fs-v${r.none ? ' none' : ''}" tabindex="0" role="button" ${attr({ key: r.key, name: r.name })} aria-label="${esc(r.name)}: change it">${r.none ? '＋' : r.html}</div></div>`).join('')}<button type="button" class="fs-add" data-fs="add">＋ Fact</button></div></section>`;
}

const num = (v) => v.replace(/^[^\d-]*?(?=[\d.]*\d)/, '');
/** In order of one column; what's empty is last either way. */
export function inOrder(rows, by, down) {
  const of = (r) => (by === 'title' ? r.title : by === 'project' ? r.project : r.vals[by] || ''), all = rows.map(of).filter(Boolean), digits = all.length && all.every((v) => /\d/.test(v) && /^[^\d]{0,3}[\d.,]+/.test(v));
  const cmp = (a, b) => (digits ? parseFloat(num(a).replace(/,/g, '')) - parseFloat(num(b).replace(/,/g, '')) : 0) || a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return [...rows].sort((x, y) => { const a = of(x), b = of(y); return !a || !b ? (!a && !b ? x.title.localeCompare(y.title) : a ? -1 : 1) : (down ? -cmp(a, b) : cmp(a, b)) || x.title.localeCompare(y.title); });
}
/** Every page of a kind: { kind, project, pick, cols: [{ name, key }], rows: [{ id, title, project, vals: { key: value }, html: { key } }], sort: { by, down }, q, total }. */
export function tableHTML(d) {
  const P = d.project, th = (by, name) => `<th scope="col" aria-sort="${d.sort.by === by ? (d.sort.down ? 'descending' : 'ascending') : 'none'}"><button type="button" ${attr({ do: 'by', by })}>${esc(name)}${d.sort.by === by ? `<i aria-hidden="true">${d.sort.down ? '▾' : '▴'}</i>` : ''}</button></th>`;
  const pick = d.pick ? `<div class="jn-for"><button type="button" class="jn-forb" data-do="project" aria-haspopup="menu"><span aria-hidden="true">🏗</span> ${esc(P || 'All projects')} <i aria-hidden="true">▾</i></button></div>` : '';
  const say = d.total ? `<p class="pp-none">Nothing in it with “${esc(d.q)}”.</p>` : `<p class="pp-none">No pages of this kind${P ? ` in ${esc(P)}` : ''} yet. Name one above, or open a page and tap ＋ Facts.</p>`;
  return `${pick}${d.rows.length ? `<div class="ft-wrap"><table class="ft"><thead><tr>${th('title', 'Name')}${d.cols.map((c) => th(c.key, c.name)).join('')}${P ? '' : th('project', 'Project')}</tr></thead>
    <tbody>${d.rows.map((r) => `<tr><th scope="row"><button type="button" ${attr({ do: 'open', note: r.id })}>${esc(r.title)}</button></th>${d.cols.map((c) => `<td tabindex="0" ${attr({ note: r.id, key: c.key, name: c.name })}${r.vals[c.key] ? '' : ' class="none"'}>${r.vals[c.key] ? r.html[c.key] : '–'}</td>`).join('')}${P ? '' : `<td class="ft-p">${esc(r.project)}</td>`}</tr>`).join('')}</tbody></table></div>` : say}
    <div class="ft-foot"><button type="button" class="pp-l" data-do="facts">Change the columns…</button>${d.rows.length ? '<button type="button" class="pp-l" data-do="copy">⧉ Copy the table</button>' : ''}</div>`;
}
/** The same, to paste in Excel, Word or an email. */
export function tableCopy(d, title) {
  const head = ['Name', ...d.cols.map((c) => c.name), ...(d.project ? [] : ['Project'])], rows = d.rows.map((r) => [r.title, ...d.cols.map((c) => r.vals[c.key] || ''), ...(d.project ? [] : [r.project])]);
  const cell = (c, tag) => `<${tag} style="border:1px solid #bbb;padding:4px 8px;text-align:left;vertical-align:top;mso-number-format:'\\@'">${esc(c)}</${tag}>`;
  return { text: [title, head.join('\t'), ...rows.map((r) => r.join('\t'))].join('\n'),
    html: `<div style="font-family:Calibri,Arial,sans-serif;font-size:11pt"><p style="margin:0 0 6pt"><b>${esc(title)}</b></p><table style="border-collapse:collapse"><tr>${head.map((c) => cell(c, 'th')).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => cell(c, 'td')).join('')}</tr>`).join('')}</table></div>` };
}
