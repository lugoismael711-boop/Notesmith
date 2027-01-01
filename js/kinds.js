// The setup of a kind of meeting (an OAC meeting, a team check-in): what every meeting of it starts with. Some of it is the
// kind's own, on every project (internal or external, its short name, the standard agenda, its item numbers), and some is its
// own on each project (how often, where, who comes, who gets the minutes). Where it's kept, and the dialogs: js/app.js.

/** What's the same on every project. */
export const OF_KIND = ['ext', 'code', 'agenda', 'num'];
/** What's asked for each project. */
export const OF_SERIES = ['every', 'mins', 'where', 'who', 'also'];

export const EVERY = [['', 'As needed'], ['w1', 'Every week'], ['w2', 'Every 2 weeks'], ['w3', 'Every 3 weeks'], ['w4', 'Every 4 weeks'], ['m', 'Every month, the same weekday']];
export const LENGTHS = [[30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours']];

/** Kinds to start from: the topics usually gone over at each. */
export const STARTERS = [
  { name: 'OAC meeting', code: 'OAC', ext: true, agenda: ['Safety', 'Schedule', 'RFIs', 'Submittals', 'Change orders', 'Budget', 'New business'] },
  { name: 'Subcontractor coordination', code: 'SUB', ext: true, agenda: ['Safety', 'Three-week lookahead', 'Deliveries', 'Coordination issues', 'Manpower by trade', 'Cleanup'] },
  { name: 'Design team', code: 'DES', ext: true, agenda: ['Open RFIs', 'Drawing changes', 'Submittals in review', 'Long-lead items'] },
  { name: 'Pre-installation', code: 'PRE', ext: true, agenda: ['Scope', 'Approved submittals', 'Mockup', 'Inspections', 'Site access and storage', 'Warranty'] },
  { name: 'Team check-in', code: 'TEAM', ext: false, agenda: ['Last week’s items', 'Schedule', 'Budget and scope', 'Staffing', 'Risks'] },
  { name: 'Buyout and scope', code: 'BUY', ext: false, agenda: ['Bids received', 'Scope gaps', 'Leveling', 'Awards', 'Long-lead items'] },
];
/** The one to start from for a kind with this name, or short name. */
export const starterFor = (name, code = '') => STARTERS.find((s) => s.name.toLowerCase() === String(name || '').trim().toLowerCase()) || STARTERS.find((s) => s.code === code) || null;

/** The same weekday of a later month: the 2nd Tuesday, or the last one where there's no 5th. */
function monthOn(d, k) {
  const nth = Math.ceil(d.getDate() / 7), one = new Date(d.getFullYear(), d.getMonth() + k, 1, d.getHours(), d.getMinutes());
  one.setDate(1 + ((d.getDay() - one.getDay() + 7) % 7) + (nth - 1) * 7);
  if (one.getMonth() !== (d.getMonth() + k) % 12) one.setDate(one.getDate() - 7);
  return one;
}
/** When the next meeting usually is: after the last one (an ISO time), the first that's still to come. '' when there's no telling. */
export function usualNext(last, every, now = Date.now()) {
  const d = new Date(last || NaN);
  if (!every || isNaN(d)) return '';
  for (let k = 1; k < 60; k++) {
    const x = every === 'm' ? monthOn(d, k) : new Date(d.getFullYear(), d.getMonth(), d.getDate() + k * 7 * (+every.slice(1) || 1), d.getHours(), d.getMinutes());
    if (x.getTime() > now) return x.toISOString();
  }
  return '';
}

/**
 * The topics of a meeting with the standard ones that are missing put in, each after the one it follows on the standard
 * agenda. `have` and `standard` are headings, `skip(heading)` says which stay off. → [[heading, index in have or -1], …]
 */
export function withStandard(have, standard, same, skip = () => false) {
  const out = have.map((h, i) => [h, i]);
  let at = -1;                         // after this one comes the next
  for (const h of standard) {
    const i = out.findIndex(([x]) => same(x, h));
    if (i >= 0) { at = i; continue; }
    if (skip(h)) continue;
    out.splice(++at, 0, [h, -1]);
  }
  return out;
}

/** A setup as it's kept: known fields only, and only what was said. */
export function cleanSetup(s) {
  const o = {}, t = (v, k) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, k);
  if (typeof s.ext === 'boolean') o.ext = s.ext;
  if (t(s.code, 5)) o.code = t(s.code, 5).toUpperCase();
  if (Array.isArray(s.agenda)) { const l = s.agenda.map((x) => t(x, 120)).filter(Boolean); if (l.length) o.agenda = l; }
  if (s.num) o.num = true;
  if (EVERY.some(([v]) => v && v === s.every)) o.every = s.every;
  if (LENGTHS.some(([v]) => v === +s.mins) && +s.mins !== 60) o.mins = +s.mins;
  if (t(s.where, 200)) o.where = t(s.where, 200);
  if (Array.isArray(s.who)) o.who = s.who.filter((a) => a && t(a.name, 80)).map((a) => ({ name: t(a.name, 80), company: t(a.company, 80), ...(a.off ? { off: true } : {}) }));
  if (t(s.also, 400)) o.also = t(s.also, 400);
  return o;
}
