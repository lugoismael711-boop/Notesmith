// A meeting or a due date for your own calendar: as a calendar file (.ics), and as the links that open a new event in
// Outlook or Google Calendar. Nothing is sent from here: js/app.js opens the one you pick.

const pad = (n) => String(n).padStart(2, '0');
const utc = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');      // 20270105T150000Z
const day = (d) => d.replace(/-/g, '');
const nextDay = (d) => { const x = new Date(d + 'T12:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const text = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** A line of the file, cut to 75 bytes a row as the format asks (never inside a character). */
function fold(l) {
  const enc = new TextEncoder(), out = [];
  let row = '', n = 0;
  for (const c of l) { const k = enc.encode(c).length; if (n + k > 74) { out.push(row); row = ' '; n = 1; } row += c; n += k; }
  return [...out, row].join('\r\n');
}
const endOf = (e) => new Date(Date.parse(e.at) + (e.mins || 60) * 60000).toISOString();

/**
 * The calendar file of one event: { uid, title, at (an ISO time) or day ('YYYY-MM-DD', the whole day), mins, where, notes, rev (how
 * many times it was put there) }. The same uid again with a higher rev: the same event, changed.
 */
export function icsOf(e, now = new Date().toISOString()) {
  const when = e.day ? [`DTSTART;VALUE=DATE:${day(e.day)}`, `DTEND;VALUE=DATE:${day(nextDay(e.day))}`, 'TRANSP:TRANSPARENT'] : [`DTSTART:${utc(e.at)}`, `DTEND:${utc(endOf(e))}`];
  const alarm = ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(e.title)}`, `TRIGGER:${e.day ? 'PT9H' : '-PT1H'}`, 'END:VALARM'];      // an hour before; on the day, 9 in the morning
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Notesmith//Notesmith//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${text(e.uid)}@notesmith`, `SEQUENCE:${e.rev || 0}`, `DTSTAMP:${utc(now)}`,
    ...when, `SUMMARY:${text(e.title)}`, ...(e.where ? [`LOCATION:${text(e.where)}`] : []), ...(e.notes ? [`DESCRIPTION:${text(e.notes)}`] : []), ...alarm, 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

const q = (o) => Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
const local = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`; };
/** A new event in Google Calendar. */
export const googleLink = (e) => 'https://calendar.google.com/calendar/render?' + q({ action: 'TEMPLATE', text: e.title, dates: e.day ? `${day(e.day)}/${day(nextDay(e.day))}` : `${utc(e.at)}/${utc(endOf(e))}`, location: e.where, details: e.notes });
/** A new event in Outlook on the web: `work` for a work or school account, otherwise outlook.com. */
export const outlookWebLink = (e, work = true) => `https://outlook.${work ? 'office' : 'live'}.com/calendar/deeplink/compose?` + q({ path: '/calendar/action/compose', rru: 'addevent', subject: e.title,
  startdt: e.day || utc2(e.at), enddt: e.day ? nextDay(e.day) : utc2(endOf(e)), allday: e.day ? 'true' : '', location: e.where, body: e.notes });
const utc2 = (iso) => new Date(iso).toISOString().replace(/\.\d+/, '');      // 2027-01-05T15:00:00Z
/** A new event in the Outlook app on a phone or tablet (a due date: 9 to 9:30 that morning). */
export const outlookAppLink = (e) => 'ms-outlook://events/new?' + q({ title: e.title, start: e.day ? `${e.day}T09:00:00` : local(e.at), end: e.day ? `${e.day}T09:30:00` : local(endOf(e)), location: e.where });
/** The page that hands the event to the phone's own calendar, in Safari. What's in it stays after the #: it isn't sent anywhere. */
export const safariLink = (base, e, ics) => base.replace(/^https/, 'x-safari-https') + 'calendar.html#' + q({ t: e.title, w: e.say, i: ics });
