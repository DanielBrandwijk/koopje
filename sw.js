// Zorgt dat de app installeerbaar is en ook zonder internet opent.
const CACHE = 'koopje-v8';
const BESTANDEN = [
  './', './index.html', './styles.css', './config.js', './manifest.webmanifest',
  './js/app.js', './js/api.js', './js/hulp.js', './js/thema.js', './js/live.js', './js/meldingen.js', './js/kinderen.js', './js/kleding.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/badge-96.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});

// Alleen eigen oude versies opruimen: andere apps op hetzelfde adres hebben hun eigen opslag.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((k) => Promise.all(k.filter((n) => n.startsWith('koopje-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Eerst het netwerk, zodat updates direct doorkomen; na 4 seconden of zonder verbinding de bewaarde versie.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
    net.catch(() => { /* offline: hieronder opgevangen */ });
    try {
      const res = await Promise.race([net, new Promise((r) => setTimeout(r, 4000))]);
      if (res) return res;
    } catch (err) { /* offline */ }
    return (await cache.match(req, { ignoreSearch: true }))
      || (req.mode === 'navigate' ? await cache.match('./index.html') : null)
      || net;
  })());
});

// Pushmelding van de server tonen, ook als de app dicht is.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { tekst: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.titel || 'Koopje', {
    body: d.tekst || '', tag: d.tag || 'koopje', lang: 'nl',
    icon: './icons/icon-192.png', badge: './icons/badge-96.png',
    data: { url: d.url || '#/' }
  }));
});

// Tikken op de melding: Koopje openen op de juiste plek.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const doel = new URL('./' + (e.notification.data?.url || '#/'), self.registration.scope).href;
  e.waitUntil((async () => {
    const vensters = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = vensters.find((v) => v.url.startsWith(self.registration.scope));
    if (open) { await open.focus(); try { await open.navigate(doel); } catch (err) { /* niet gekoppeld: alleen naar voren */ } return; }
    await self.clients.openWindow(doel);
  })());
});
