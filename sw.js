// 서비스 워커: 한 번 받은 파일은 저장해 두고 먼저 내준다 (느린 네트워크·오프라인).
// 내준 뒤 뒤에서 새로 받아 보고, 바뀐 파일이 있으면 저장한 파일을 모두 새로 받아
// 다음 방문 때 옛 파일과 새 파일이 섞이지 않게 한다.
const CACHE = 'pz';
const SHELL = ['./', 'style.css', 'js/common.js', 'js/catalog.js', 'js/app.js', 'js/worker.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const fresh = (url) => fetch(url, { cache: 'no-cache' }); // HTTP 캐시를 건너뛰고 서버에 확인
let refreshing = null;
const refreshAll = (cache) =>
  (refreshing = refreshing || cache.keys()
    .then((keys) => Promise.all(keys.map((k) => fresh(k.url).then((r) => r.ok && cache.put(k, r)).catch(() => {}))))
    .finally(() => (refreshing = null)));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const key = req.mode === 'navigate' ? new URL('./', self.registration.scope).href : url.origin + url.pathname;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(key);
    const old = hit && hit.clone().text(); // 화면에 내주기 전에 복사해 둔다 (내준 뒤에는 복사할 수 없다)
    const net = fresh(key).then(async (res) => {
      if (res.ok) {
        const changed = old && (await old) !== (await res.clone().text());
        await cache.put(key, res.clone());
        if (changed) await refreshAll(cache);
      }
      return res;
    });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {})); // 오프라인이면 저장한 것만으로 충분하다
    return hit;
  }));
});
