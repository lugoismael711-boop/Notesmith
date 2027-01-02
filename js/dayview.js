// A day as one project sees it. A day is one page for every project (that's how devices put it together): a line is filed under a
// project by its name on it, [[45 Maple St]], and the lines under it go with it. Here a day's lines for one project are taken out,
// without the name on each, and put back after they're changed, with everyone else's lines left as they were.
import { linkedRefs, taskOf } from './journal.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const lastTag = (name) => new RegExp(`(\\S\\s*) \\[\\[${esc(name)}\\]\\]$`, 'i');
// its name right up against a line's words (a recording deleted before 1.70.1 left it there, and the words were written on it)
const glued = (name) => new RegExp(`^\\[\\[${esc(name)}\\]\\](?=[\\p{L}\\p{N}])`, 'iu');
/** Only the name on it. */
const bare = (text, name) => text.trim().toLowerCase() === `[[${name}]]`.toLowerCase();
export const blank = (text) => { const t = taskOf(text); return !(t ? t.rest : text).trim(); };
/** What a line says without the name it's filed by, at its end (one that says nothing else is left as it is). */
export const plain = (text, name) => { const t = text.replace(lastTag(name), '$1'), g = t.replace(glued(name), ''); return blank(t) ? text : g; };
/** The lines filed under a project, of a day's or a page's: a Set of ids. */
export const filedIds = (items, name) => new Set(linkedRefs([{ type: 'journal', day: '', items }], name, null).flatMap((g) => g.lines.flatMap((l) => [l.item, ...l.sub])).map((x) => x.id));

/** For each line in `ids`: is it the first of its piece (not under another of them), and the piece's indent? Map(id → { root, base }). */
function pieces(items, ids) {
  const out = new Map();
  let base = -1;
  for (const it of items) {
    if (!ids.has(it.id)) { base = -1; continue; }
    const root = base < 0 || it.indent <= base;
    if (root) base = it.indent;
    out.set(it.id, { root, base });
  }
  return out;
}

/** The project's lines: [{ id, text, indent }], copies, without its name where a line only has it to be filed. */
export function take(items, name) {
  const p = pieces(items, filedIds(items, name));
  const mine = items.filter((it) => p.has(it.id));
  // (only its name, and nothing under it: an empty line)
  return mine.map((it, i) => ({ id: it.id, text: bare(plain(it.text, name), name) && !(mine[i + 1] && !p.get(mine[i + 1].id).root && mine[i + 1].indent > it.indent) ? '' : plain(it.text, name), indent: it.indent - p.get(it.id).base }));
}

/** Lines with nothing on them go, unless there's something under them. */
function written(list) {
  return list.filter((x, k) => {
    if (!blank(x.text)) return true;
    for (let i = k + 1; i < list.length && list[i].indent > x.indent; i++) if (!blank(list[i].text)) return true;
    return false;
  });
}

/**
 * The day's lines after the project's were changed to `mine`. `known`: the ids that were shown (one that was emptied, too).
 * Everyone else's lines keep their order and indent; a new line goes after the one it follows in `mine`.
 */
export function putBack(items, name, mine, known = new Set()) {
  if (items.every((it) => blank(it.text)) && mine.some((x) => !blank(x.text))) items = items.filter((it) => known.has(it.id));          // (a day with nothing on it yet: no empty line stays over the first one)
  const ids = filedIds(items, name);
  for (const it of items) if (known.has(it.id)) ids.add(it.id);
  const p = pieces(items, ids), others = [], at = new Map(), old = new Map(items.map((it) => [it.id, it]));
  for (const it of items) if (ids.has(it.id)) at.set(it.id, { at: others.length, off: p.get(it.id).root ? it.indent : 0 }); else others.push(it);
  const slots = Array.from({ length: others.length + 1 }, () => []);
  let here = at.size ? Math.min(...[...at.values()].map((x) => x.at)) : others.length;
  for (let i = 0; i < mine.length;) {
    let j = i + 1;
    while (j < mine.length && mine[j].indent > mine[i].indent) j++;
    const list = written(mine.slice(i, j));
    i = j;
    if (!list.length) continue;
    const base = list[0].indent, was = at.get(list[0].id);
    let k = Math.max(here, was ? was.at : 0);
    const off = was && was.at === k ? was.off : 0;
    if (!off) while (k < others.length && others[k].indent > 0) k++;          // (not in among what's under someone else's line)
    here = k;
    let filed = -1;          // the indent of a line over this one that has the project's name
    for (const x of list) {
      const o = old.get(x.id);
      let text = o && plain(o.text, name) === x.text ? o.text : x.text;
      if (filed >= 0 && x.indent <= filed) filed = -1;
      if (filed < 0 && !blank(x.text)) {
        if (!filedIds([{ id: 'x', text, indent: 0 }], name).size) text = `${x.text} [[${name}]]`;
        filed = x.indent;
      }
      slots[k].push(Object.assign(o || { id: x.id }, { text, indent: x.indent - base + off }));
    }
  }
  return slots.flatMap((s, k) => (k < others.length ? [...s, others[k]] : s));
}
