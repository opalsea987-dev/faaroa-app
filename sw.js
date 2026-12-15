/* Faaroa — service worker (coquille uniquement, pas d'offline-first).
   Les données viennent de Supabase : on ne les met JAMAIS en cache.
   Rôle : démarrage rapide + app utilisable avec un réseau qui saute. */

const VERSION = 'faaroa-v15';
const SHELL = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './config.js',
  './vendor/supabase.js',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // allSettled : un fichier manquant ne casse pas l'installation.
    await Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* ------------------------------------------------------------------ */
/* Notifications push                                                  */
/* ------------------------------------------------------------------ */
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Faaroa';
  const options = {
    body: data.body || '',
    icon: './icon-192.png',
    badge: './favicon-32.png',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || './' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // ⚠️ Base = le scope du service worker (…/faaroa-app/), jamais self.location.origin :
  // une URL relative résolue sur l'origine (…github.io/) tombait sur la racine du site
  // → 404. On accepte les deux formes : './?tab=x' ou une URL absolue.
  const scope = self.registration.scope;
  const cible = (event.notification.data && event.notification.data.url) || './';
  const target = new URL(cible, scope).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // On privilégie une fenêtre de l'app ; sinon on réutilise n'importe quelle
    // fenêtre du même site (elle sera simplement redirigée vers l'app).
    const same = wins.find((c) => c.url.startsWith(scope))
      || wins.find((c) => new URL(c.url).origin === self.location.origin);
    if (same) {
      await same.focus();
      try { if (same.navigate) await same.navigate(target); } catch (_) {}
      return;
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }

  // Cross-origin (Supabase, CDN éventuel) : réseau direct, jamais de cache.
  if (url.origin !== self.location.origin) return;
  // Requêtes partielles / range : on laisse passer.
  if (req.headers.has('range')) return;

  // Navigation : réseau d'abord (pour recevoir les mises à jour), sinon coquille.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(VERSION);
        cache.put('./index.html', fresh.clone());
        return fresh;
      } catch (_) {
        return (await caches.match('./index.html')) || (await caches.match('./')) ||
          new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      }
    })());
    return;
  }

  // Statique même origine : réseau d'abord (pas de JS périmé après un déploiement),
  // cache en secours quand le réseau manque.
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const cache = await caches.open(VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch (_) {
      const cached = await caches.match(req);
      return cached || new Response('', { status: 504 });
    }
  })());
});
