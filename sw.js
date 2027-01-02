// Offline: the app's files are kept in a cache. Bump VERSION with every release (and in js/app.js).
const VERSION = '1.74.0';
const CACHE = 'notesmith-' + VERSION;
const FILES = [
  './', 'index.html', 'css/app.css', 'css/looks.css', 'css/papers.css', 'css/icons.woff2', 'manifest.webmanifest',
  'js/app.js', 'js/cloud.js', 'js/db.js', 'js/focus.js', 'js/follow.js', 'js/record.js', 'js/hear.js', 'js/said.js', 'js/decide.js', 'js/delay.js', 'js/check.js', 'js/people.js', 'js/looks.js', 'js/papers.js', 'js/brief.js', 'js/facts.js', 'js/graph.js', 'js/mail.js', 'js/files.js', 'js/find.js', 'js/pages.js', 'js/format.js', 'js/journal.js', 'js/dayview.js', 'js/sync.js', 'js/ink.js', 'js/lists.js', 'js/meetings.js', 'js/merge.js', 'js/photos.js', 'js/project.js', 'js/cards.js', 'js/kinds.js', 'js/calendar.js', 'js/records.js', 'js/run.js', 'js/company.js', 'js/rich.js', 'js/ui.js',
  'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('notesmith-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
    req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
