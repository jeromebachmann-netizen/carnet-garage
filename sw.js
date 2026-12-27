// Service worker : met en cache les fichiers de l'appli pour un fonctionnement 100% hors-ligne.
// Les données (véhicules, entretiens, photos) ne passent JAMAIS par ici : elles vivent
// uniquement dans IndexedDB, sur l'appareil.
//
// Stratégie "réseau d'abord" : avec une connexion, on sert la dernière version
// publiée ; sans connexion (ou réseau trop lent), la copie en cache.

// Le préfixe évite d'effacer les caches d'autres sites hébergés sur le même domaine.
const CACHE_PREFIX = 'carnet-garage-';
const CACHE_NAME = CACHE_PREFIX + 'v3';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/db.js',
  './js/sync.js',
  './js/app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
];
const NETWORK_TIMEOUT = 4000;
// Module de lecture d'etiquettes : gros fichiers figes, gardes des le premier usage.
const OCR_CACHE = CACHE_PREFIX + 'ocr-6';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== OCR_CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Mise en cache au mieux : un cache plein ne doit pas faire échouer la requête.
async function store(cache, request, response) {
  if (response.status !== 200) return;
  try { await cache.put(request, response.clone()); } catch { /* espace insuffisant */ }
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const fromCache = () => cache.match(request, { ignoreSearch: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), NETWORK_TIMEOUT);
  try {
    const response = await fetch(request.url, { cache: 'no-cache', signal: controller.signal });
    if (!response.ok) return (await fromCache()) || response;
    await store(cache, request, response);
    return response;
  } catch {
    const cached = await fromCache();
    if (cached) return cached;
    return fetch(request);
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(OCR_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  await store(cache, request, response);
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const isOcr = new URL(request.url).pathname.includes('/js/ocr/');
  event.respondWith(isOcr ? cacheFirst(request) : networkFirst(request));
});
