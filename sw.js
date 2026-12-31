// Bump the version whenever a precached asset changes; activate deletes this app's older caches.
const CACHE_NAME_STATIC = 'shnayim-static-v28';
const ASSETS_TO_CACHE = [
    './',
    './index.html',
    './manifest.json',
    './icon.png',
    './fonts/TaameyD-Shnayim.woff2',
    './data/marks-v1/genesis.json',
    './data/marks-v1/exodus.json',
    './data/marks-v1/leviticus.json',
    './data/marks-v1/numbers.json',
    './data/marks-v1/deuteronomy.json'
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME_STATIC).then((cache) => {
            return cache.addAll(ASSETS_TO_CACHE.map((url) => new Request(url, { cache: 'reload' })));
        })
    );
});

// Re-downloads the app shell, bypassing the HTTP cache; resolves true on success.
// Nothing is replaced unless everything downloaded, so versions are never mixed.
async function refreshAssets() {
    const responses = await Promise.all(ASSETS_TO_CACHE.map((url) => fetch(url, { cache: 'reload' })));
    if (!responses.every((response) => response.ok)) return false;
    const cache = await caches.open(CACHE_NAME_STATIC);
    await Promise.all(ASSETS_TO_CACHE.map((url, i) => cache.put(url, responses[i])));
    return true;
}

self.addEventListener('message', (event) => {
    if (event.data?.type !== 'refresh-assets') return;
    event.waitUntil(refreshAssets()
        .catch(() => false)
        .then((refreshed) => event.ports[0]?.postMessage({ refreshed })));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
    event.waitUntil(
        caches.keys().then((keyList) => {
            return Promise.all(keyList.map((key) => {
                // Other apps on the same github.io origin share this cache storage.
                if (key.startsWith('shnayim-static-') && key !== CACHE_NAME_STATIC) {
                    return caches.delete(key);
                }
            }));
        })
    );
});

self.addEventListener('fetch', (event) => {
    // Only handle static assets. API calls go directly to network (handled by client PersistentCache)
    const url = new URL(event.request.url);
    if (url.href.includes('sefaria.org/api')) {
        return; // Network only
    }

    // Cache-first: no background revalidation. Updates arrive via a new
    // CACHE_NAME_STATIC (service-worker replacement) or the explicit
    // refresh-assets message from the update button.
    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            if (cachedResponse) return cachedResponse;
            return fetch(event.request).then((networkResponse) => {
                if (networkResponse.ok) {
                    const copy = networkResponse.clone();
                    caches.open(CACHE_NAME_STATIC).then((cache) => cache.put(event.request, copy));
                }
                return networkResponse;
            });
        })
    );
});
