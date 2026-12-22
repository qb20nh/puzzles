// 서비스 워커: 한 번 받은 파일은 저장해 두고 먼저 내준다 (느린 네트워크·오프라인).
// 내준 뒤 뒤에서 새로 받아 보고, 바뀐 파일이 있으면 저장한 파일을 모두 새로 받아
// 다음 방문 때 옛 파일과 새 파일이 섞이지 않게 한다. 바뀌었으면 열린 화면에 알린다.
const CACHE = 'pz';
const APP = ['main', 'dom', 'store', 'loader', 'maker', 'toast', 'rules', 'menu', 'space', 'session'].map((m) => `js/app/${m}.js`);
const SHELL = ['./', 'style.css', 'js/boot.js', 'js/common.js', 'js/catalog.js', 'js/seeds.js', ...APP, 'js/worker.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// 화면이 빠른 연결이라고 알려 주면 아직 없는 파일만 뒤에서 받아 둔다
self.addEventListener('message', (e) => {
  const list = e.data && e.data.precache;
  if (!Array.isArray(list)) return;
  // 이 사이트 안의 js 파일만 받는다 (메시지로 온 주소를 그대로 믿지 않는다)
  const scope = self.registration.scope;
  if (!list.every((f) => typeof f === 'string' && new URL(f, scope).href.startsWith(scope + 'js/'))) return;
  e.waitUntil(caches.open(CACHE).then(async (cache) => {
    for (const f of list) {
      const key = new URL(f, self.registration.scope).href;
      if (await cache.match(key)) continue;
      try { const r = await fresh(key); if (r.ok) await cache.put(key, r); } catch (err) { return; } // 끊기면 그만둔다
    }
  }));
});

const fresh = (url) => fetch(url, { cache: 'no-cache' }); // HTTP 캐시를 건너뛰고 서버에 확인
let refreshing = null;
const refreshAll = (cache) =>
  (refreshing = refreshing || cache.keys()
    // 없어진 파일(404)은 저장한 것에서도 지운다 (옛 버전의 파일이 쌓이지 않게)
    .then((keys) => Promise.all(keys.map((k) => fresh(k.url).then((r) => (r.ok ? cache.put(k, r) : r.status === 404 && cache.delete(k))).catch(() => {}))))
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
        if (changed) {
          await refreshAll(cache);
          // 열린 화면에 알려 새 파일로 다시 열게 한다 (app.js가 푸는 중이 아닐 때 다시 읽는다)
          for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ updated: true });
        }
      }
      return res;
    });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {})); // 오프라인이면 저장한 것만으로 충분하다
    return hit;
  }));
});
