// Recording sound: a meeting, a site walk, a thought. The recording goes on the page as an audio file that plays there
// (in the Windows program it's saved in Documents › Notesmith › Recordings, and goes with the minutes by email and in the PDF).
// While recording, what's recorded so far is kept every few seconds, so a recording cut short (the app closed, the iPad
// went to sleep) can be kept the next time Notesmith opens.
import { $, el, confirmBox, toast } from './ui.js';
import { media } from './db.js';

const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
const DRAFT = 'rec-draft';
export const canRecord = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
const pickType = () => TYPES.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
const extFor = (type) => (/webm/.test(type) ? 'weba' : /ogg/.test(type) ? 'ogg' : 'm4a');
export const clock = (ms) => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const safe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Recording';

let rec = null;
export const recording = () => !!rec;
export const recordingNote = () => (rec ? rec.noteId : null);
const elapsed = () => (rec ? (rec.pauseAt || Date.now()) - rec.started - rec.pausedMs : 0);

/** Start recording, for a note: `onDone(file, noteId, { ms, at })` gets the recording when it's stopped (how long, and when it began). Throws if the microphone can't be used. */
export async function startRecording({ noteId, title, onDone, onChange }) {
  if (rec) return;
  if (!canRecord()) throw new Error('This browser can’t record sound');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const want = pickType();
  let mr;
  try { mr = new MediaRecorder(stream, want ? { mimeType: want, audioBitsPerSecond: 64000 } : undefined); } catch { mr = new MediaRecorder(stream); }
  const type = (mr.mimeType || want || 'audio/mp4').split(';')[0];
  const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
  rec = { mr, stream, chunks: [], type, started: Date.now(), pausedMs: 0, pauseAt: 0, noteId, onDone, onChange: onChange || (() => {}),
    name: `${safe(title)} – recording ${stamp}.${extFor(type)}` };
  mr.addEventListener('dataavailable', (e) => { if (rec && e.data && e.data.size) rec.chunks.push(e.data); });
  mr.start(1000);
  rec.keepT = setInterval(keepDraft, 10000);
  wake();
  drawBar();
  meter();
  rec.onChange();
}
/** What's recorded so far, kept in case the recording is cut short. */
function keepDraft() {
  if (!rec || !rec.chunks.length) return;
  media.put({ id: DRAFT, kind: 'draft', blob: new Blob(rec.chunks, { type: rec.type }), name: rec.name, type: rec.type, noteId: rec.noteId, ms: elapsed(), t0: rec.started }).catch(() => {});
}
async function wake() {
  try { if (navigator.wakeLock && rec) rec.lock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (rec && !document.hidden && !rec.lock) wake(); else if (rec && document.hidden) { keepDraft(); rec.lock = null; } });
addEventListener('pagehide', keepDraft);

export function pauseRecording() {
  if (!rec) return;
  if (rec.mr.state === 'recording') { rec.mr.pause(); rec.pauseAt = Date.now(); keepDraft(); }
  else if (rec.mr.state === 'paused') { rec.mr.resume(); rec.pausedMs += Date.now() - rec.pauseAt; rec.pauseAt = 0; }
  drawBar();
}
/** Stop: the recording goes to `onDone`. */
export function stopRecording() {
  if (!rec) return Promise.resolve(null);
  const r = rec;
  return new Promise((res) => {
    let ms = 0;
    r.mr.addEventListener('stop', async () => {
      const blob = new Blob(r.chunks, { type: r.type }), file = new File([blob], r.name, { type: r.type, lastModified: Date.now() });
      if (rec === r) keepDraft();          // all of it, until it's on its page
      finish(r);
      try { await r.onDone(file, r.noteId, { ms, at: r.started }); media.delete(DRAFT).catch(() => {}); }
      catch (e) { toast(`The recording couldn’t be put on its page: ${(e && e.message) || e}. It’s kept, and offered when you next open Notesmith.`, null, null, 12000); }
      res(file);
    }, { once: true });
    if (r.pauseAt) { r.pausedMs += Date.now() - r.pauseAt; r.pauseAt = 0; }
    ms = Date.now() - r.started - r.pausedMs;
    r.mr.stop();
  });
}
/** Throw it away (asked first). */
export async function discardRecording() {
  if (!rec) return;
  if (!(await confirmBox(`Throw away this recording (${clock(elapsed())})?`, 'Throw away'))) return;
  const r = rec;
  try { r.mr.stop(); } catch {}
  finish(r);
  media.delete(DRAFT).catch(() => {});
}
function finish(r) {
  clearInterval(r.keepT);
  clearInterval(r.tick);
  cancelAnimationFrame(r.raf);
  for (const t of r.stream.getTracks()) t.stop();
  try { r.audio && r.audio.close(); } catch {}
  try { r.lock && r.lock.release(); } catch {}
  if (r.bar) r.bar.remove();
  document.documentElement.classList.remove('rec-on');
  if (rec === r) rec = null;
  r.onChange();
}

// ---------- the bar: the time, how loud, pause, stop ----------

function drawBar() {
  if (!rec) return;
  if (!rec.bar) {
    rec.bar = el(`<div id="rec-bar" class="rec" role="region" aria-label="Recording">
      <span class="rec-dot" aria-hidden="true"></span><b class="rec-time">0:00</b>
      <span class="rec-level" aria-hidden="true"><i></i></span>
      <span class="rec-what"></span>
      <button type="button" class="rec-pause"></button>
      <button type="button" class="rec-stop">■ Stop</button>
      <button type="button" class="rec-x" aria-label="Throw the recording away" title="Throw it away">✕</button>
    </div>`);
    document.body.append(rec.bar);
    rec.bar.addEventListener('click', (e) => {
      if (e.target.closest('.rec-pause')) pauseRecording();
      else if (e.target.closest('.rec-stop')) stopRecording();
      else if (e.target.closest('.rec-x')) discardRecording();
    });
    rec.tick = setInterval(() => { if (rec) $('.rec-time', rec.bar).textContent = clock(elapsed()); rec && rec.onChange(); }, 500);
    document.documentElement.classList.add('rec-on');
  }
  const paused = rec.mr.state === 'paused';
  rec.bar.classList.toggle('paused', paused);
  $('.rec-what', rec.bar).textContent = paused ? 'Paused' : 'Recording';
  const p = $('.rec-pause', rec.bar);
  p.textContent = paused ? '● Resume' : '⏸ Pause';
}
/** How loud it is: so you can see the microphone hears the room. */
function meter() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), src = ac.createMediaStreamSource(rec.stream), an = ac.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    rec.audio = ac;
    const buf = new Uint8Array(an.fftSize), bar = $('.rec-level i', rec.bar), r = rec;
    const step = () => {
      if (rec !== r) return;
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      bar.style.width = Math.min(100, Math.round((peak / 128) * 160)) + '%';
      r.raf = requestAnimationFrame(step);
    };
    step();
  } catch {}
}

/** A recording cut short last time (the app closed or the iPad slept): { file, noteId, ms }, or null. */
export async function leftover() {
  if (rec) return null;
  try {
    const d = await media.load(DRAFT);
    if (!d || !d.blob || !d.blob.size) return null;
    return { file: new File([d.blob], d.name || 'Recording.m4a', { type: d.type || d.blob.type }), noteId: d.noteId, ms: d.ms || 0, at: d.t0 || 0 };
  } catch { return null; }
}
export const dropLeftover = () => media.delete(DRAFT).catch(() => {});
export const recClock = () => clock(elapsed());
/** How far the recording is, in seconds. */
export const recSeconds = () => elapsed() / 1000;
