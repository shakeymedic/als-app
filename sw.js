// Service worker: lets the app be installed on a phone and keeps working offline.
// Pages and this site's own files are fetched from the network first, so an online user
// always gets the latest version; the cached copy is only used when the network fails
// or takes more than a few seconds. Fonts and libraries from other sites are served
// from the cache and refreshed in the background.
const CACHE_PREFIX = 'als-app-';
const CACHE = CACHE_PREFIX + 'v6';
// Without every one of these the app does not open offline, so a new version is not installed until all are stored
const SHELL = [
  "./",
  "index.html",
  "vendor/inter.css",
  "vendor/tailwind.css",
  "vendor/icons.js"
];
const OPTIONAL = [
  "manifest.webmanifest",
  "sw-register.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/emevidence-logo.png"
];
const NETWORK_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // If this fails the version already installed, and its cache, stay in use and the browser tries again later
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'no-cache' })))
        .then(() => Promise.all(OPTIONAL.map((url) =>
          cache.add(new Request(url, { cache: 'no-cache' })).catch(() => {})))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isCacheable(response) {
  return response && (response.ok || response.type === 'opaque');
}

function networkFirst(event) {
  const request = event.request;
  const network = fetch(request);
  // Keep the cached copy up to date whenever the network answers.
  event.waitUntil(network.then((response) => {
    if (response && response.ok) {
      const copy = response.clone();
      // "./" and "index.html" are the same page: keep both cached copies current, so the app
      // opens offline at the latest version whichever address it was started from.
      const path = new URL(request.url).pathname;
      const page = request.mode === 'navigate' && /\/(index\.html)?$/.test(path);
      const twin = page ? (path.endsWith('index.html') ? './' : 'index.html') : null;
      const twinCopy = twin ? response.clone() : null;
      return caches.open(CACHE).then((cache) => Promise.all([
        cache.put(request, copy),
        twin ? cache.put(new Request(twin), twinCopy) : null
      ]));
    }
  }).catch(() => {}));
  const cached = () => caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: request.mode === 'navigate' })
    .then((hit) => hit || (request.mode === 'navigate' ? cache.match('./') : undefined)));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn, value) => { if (!settled) { settled = true; fn(value); } };
    const timer = setTimeout(() => {
      cached().then((hit) => { if (hit) finish(resolve, hit); });
    }, NETWORK_TIMEOUT_MS);
    network.then((response) => {
      clearTimeout(timer);
      // The server answered with a fault of its own: a stored copy is better than an error page
      if (response.status >= 500) cached().then((hit) => finish(resolve, hit || response), () => finish(resolve, response));
      else finish(resolve, response);
    }, () => {
      clearTimeout(timer);
      cached().then((hit) => (hit ? finish(resolve, hit) : finish(reject, new Error('offline'))));
    });
  });
}

function staleWhileRevalidate(event) {
  const request = event.request;
  return caches.open(CACHE).then((cache) => cache.match(request).then((hit) => {
    const network = fetch(request).then((response) => {
      if (isCacheable(response)) cache.put(request, response.clone());
      return response;
    });
    if (hit) {
      event.waitUntil(network.catch(() => {}));
      return hit;
    }
    return network;
  }));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (url.origin === self.location.origin) {
    if (/^\/(\.netlify|api|__)\//.test(url.pathname)) return;
    event.respondWith(networkFirst(event));
    return;
  }
  // Other sites: only static files (fonts, stylesheets, scripts, images); never API calls.
  if (['style', 'font', 'script', 'image'].includes(request.destination)) {
    event.respondWith(staleWhileRevalidate(event));
  }
});
