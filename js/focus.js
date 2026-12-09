// Focus: a YouTube video (music, rain, a focus timer…) playing in a small player in the corner while you work.
// It stays playing as you go from note to note; folded down, only its bar shows and the sound goes on.
import { $, el, dialog, menu, toast } from './ui.js';

export const DEFAULT_URL = 'https://www.youtube.com/watch?v=rFZHOHl-L8A';
const pref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch {} };

/** What a YouTube link plays: { id } for a video, { list } for a playlist (and its first video), or null. */
export function parseYouTube(url) {
  const s = String(url || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s };
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (/^youtube(-nocookie)?\.com$/.test(host)) {
    id = u.searchParams.get('v') || (/^\/(embed|shorts|live|v)\/([\w-]{11})/.exec(u.pathname) || [])[2] || '';
  } else return null;
  const list = u.searchParams.get('list') || '';
  if (!/^[\w-]{11}$/.test(id)) id = '';
  return id || list ? { ...(id ? { id } : {}), ...(list ? { list } : {}) } : null;
}
/** The player's address: the privacy-enhanced embed, looping, with its controls. */
export function embedURL(v, origin = '') {
  const p = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', autoplay: '1' });
  if (/^https?:/.test(origin)) p.set('origin', origin);
  if (v.list) { p.set('list', v.list); if (!v.id) return `https://www.youtube-nocookie.com/embed/videoseries?${p}`; }
  else { p.set('loop', '1'); p.set('playlist', v.id); }
  return `https://www.youtube-nocookie.com/embed/${v.id}?${p}`;
}

// the links kept: [{ url, title }], the one playing first
function saved() {
  try { const l = JSON.parse(pref('focusList', '')); if (Array.isArray(l) && l.length) return l.filter((x) => x && parseYouTube(x.url)); } catch {}
  return [{ url: DEFAULT_URL, title: '' }];
}
const keep = (l) => setPref('focusList', JSON.stringify(l.slice(0, 12)));

let box = null, frame = null, playing = false, title = '';
const send = (func, args = []) => { try { frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {} };

/** Open the player (or bring it up), playing the link given or the last one. */
export function openFocus(url) {
  const list = saved();
  if (url) {
    const i = list.findIndex((x) => x.url === url);
    const it = i >= 0 ? list.splice(i, 1)[0] : { url, title: '' };
    list.unshift(it);
    keep(list);
  }
  const v = parseYouTube(list[0].url);
  if (!box) build();
  box.hidden = false;
  box.classList.toggle('mini', false);
  setPref('focusMini', '');
  title = list[0].title || '';
  $('.fx-title', box).textContent = title || 'Focus';
  const src = embedURL(v, location.origin);
  if (frame.dataset.src !== src) { frame.dataset.src = src; frame.src = src; playing = false; paint(); }
  document.documentElement.classList.add('focus-on');
}
export function closeFocus() {
  if (!box) return;
  send('pauseVideo');
  frame.src = 'about:blank';
  frame.dataset.src = '';
  box.hidden = true;
  playing = false;
  document.documentElement.classList.remove('focus-on');
}
export const focusOpen = () => !!(box && !box.hidden);

function paint() {
  if (!box) return;
  const b = $('.fx-play', box);
  b.textContent = playing ? '⏸' : '▶';
  b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  box.classList.toggle('playing', playing);
}

function build() {
  box = el(`<div id="focus" class="fx" role="region" aria-label="Focus music" hidden>
    <div class="fx-bar">
      <span class="fx-eq" aria-hidden="true"><i></i><i></i><i></i></span>
      <b class="fx-title">Focus</b>
      <button type="button" class="fx-play" aria-label="Play">▶</button>
      <button type="button" class="fx-size" aria-label="Fold the player down (the sound goes on)" title="Fold down: the sound goes on">▾</button>
      <button type="button" class="fx-more" aria-label="Other videos">⋯</button>
      <button type="button" class="fx-close" aria-label="Stop and close">✕</button>
    </div>
    <div class="fx-frame"><iframe title="Focus music (YouTube)" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
  </div>`);
  document.body.append(box);
  frame = $('iframe', box);
  // the player says what it's doing (playing, paused) and what it's playing
  frame.addEventListener('load', () => { try { frame.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {} });
  addEventListener('message', (e) => {
    if (!frame || e.source !== frame.contentWindow || !/youtube/.test(e.origin)) return;
    let d;
    try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
    const info = d && (d.info || {});
    const st = d && d.event === 'onStateChange' ? d.info : info.playerState;
    if (st !== undefined && st !== null) { playing = st === 1 || st === 3; paint(); }
    const t = info.videoData && info.videoData.title;
    if (t && t !== title) {
      title = t;
      $('.fx-title', box).textContent = t;
      const l = saved();
      if (l[0] && l[0].title !== t) { l[0].title = t; keep(l); }
    }
  });
  box.addEventListener('click', async (e) => {
    if (e.target.closest('.fx-play')) { send(playing ? 'pauseVideo' : 'playVideo'); playing = !playing; paint(); }
    else if (e.target.closest('.fx-size') || (e.target.closest('.fx-title') && box.classList.contains('mini'))) {
      const mini = !box.classList.contains('mini');
      box.classList.toggle('mini', mini);
      setPref('focusMini', mini ? '1' : '');
      const s = $('.fx-size', box);
      s.textContent = mini ? '▴' : '▾';
      s.setAttribute('aria-label', mini ? 'Show the player' : 'Fold the player down (the sound goes on)');
    }
    else if (e.target.closest('.fx-close')) closeFocus();
    else if (e.target.closest('.fx-more')) pickVideo(e.target.closest('.fx-more'));
  });
}

/** The videos kept, to play another, or a new link. */
export async function pickVideo(anchor) {
  const list = saved();
  const v = await menu(anchor, [
    { note: 'Play' },
    ...list.map((x, i) => ({ label: x.title || x.url.replace(/^https?:\/\/(www\.)?/, ''), value: 'p' + i, checked: focusOpen() && i === 0 })),
    '-',
    { label: '＋ Another YouTube link…', value: 'add' },
    ...(list.length > 1 ? [{ label: 'Forget the one playing', value: 'forget' }] : []),
  ]);
  if (!v) return;
  if (v === 'add') return askLink();
  if (v === 'forget') { list.shift(); keep(list); return openFocus(list[0].url); }
  openFocus(list[+v.slice(1)].url);
}
export async function askLink() {
  const r = await dialog({
    title: 'Play a YouTube video',
    body: `<p>Paste a YouTube link: a video, a live stream or a playlist (focus music, rain, a timer…). It plays here, in the corner, while you work.</p>
      <input name="yt" type="url" placeholder="https://www.youtube.com/watch?v=…" autocomplete="off" style="width:100%">`,
    buttons: [{ label: 'Cancel', value: 'cancel' }, { label: 'Play', value: 'ok', primary: true }],
    onOpen: (d) => setTimeout(() => d.querySelector('input').focus(), 50),
  });
  if (r.value !== 'ok') return;
  const url = r.form.elements.yt.value.trim();
  if (!parseYouTube(url)) { toast('That isn’t a YouTube link'); return; }
  openFocus(url);
}
