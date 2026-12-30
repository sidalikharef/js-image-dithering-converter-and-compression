// Generated configuration supplies exact content digests for one static build.
const config = /*__DITHERRUNE_CONFIG__*/ null;
const scope = new URL(self.registration.scope);
const prefix = 'ditherrune-shell:' + scope.pathname + ':';
const cacheName = prefix + config.version;
const absolute = path => new URL(path, scope).href;
const entries = new Map(config.assets.map(({path, sha256}) => [absolute(path), sha256]));
const editorURL = absolute('editor.html');
const navigationPaths = new Set(config.navigationPaths.map(path => new URL(path, scope).pathname));

async function verifiedResponse(url, expected) {
  const response = await fetch(url, {cache: 'reload', credentials: 'same-origin', redirect: 'error'});
  if (!response.ok || response.type === 'opaque') throw new Error('Offline asset unavailable');
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  if (actual !== expected) throw new Error('Offline asset version mismatch');
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      // Limit concurrent downloads. Commit activation only after every asset verifies.
      const list = [...entries];
      for (let i=0; i<list.length; i+=6) {
        const batch = list.slice(i, i+6);
        const verified = await Promise.all(batch.map(async ([url,digest]) => [url,await verifiedResponse(url,digest)]));
        for (const [url,response] of verified) await cache.put(url,response);
      }
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin) return;
  let key = url.href;
  if (request.mode === 'navigate') {
    if (!navigationPaths.has(url.pathname) || (url.search && url.search !== '?sample=1')) return;
    key = editorURL;
  } else if (!entries.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(key)) || fetch(request);
  })());
});
// No forced activation, reload, dynamic URL cache, or storage of users' images.

// Report actual cache completeness, not merely the existence of a worker.
self.addEventListener('message', event => {
  if (event.data !== 'DITHERRUNE_OFFLINE_STATUS' || !event.ports[0]) return;
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(cacheName);
      const keys = new Set((await cache.keys()).map(request => request.url));
      event.ports[0].postMessage([...entries.keys()].every(url=>keys.has(url)));
    } catch { event.ports[0].postMessage(false); }
  })());
});
