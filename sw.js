// 서비스 워커: 한 번 받은 파일은 저장해 두고 먼저 내준다 (느린 네트워크·오프라인).
// 배포한 사이트에서는 js와 CSS가 버전마다 다른 폴더(v/<버전>/, tests/site.js)에 있고, index.html이 어느 버전을 쓸지 정한다.
// 새 index.html을 보면 그 버전의 파일을 모두 갖춘 뒤에야 index.html을 바꿔 저장한다. 그래서 한 화면에는 늘 한 버전만 쓰인다.
// 로컬 서버처럼 버전 폴더가 없으면, 바뀐 파일이 있을 때 저장한 파일을 모두 새로 받는다
const CACHE = 'pz', SCOPE = self.registration.scope;
const HOME = /^v\/[0-9a-f]+\//; // 버전 폴더. 이 안의 파일은 내용이 바뀌지 않는다

const fresh = (url) => fetch(url, { cache: 'no-cache' }); // HTTP 캐시를 건너뛰고 서버에 확인
const homeOf = (path) => (HOME.exec(path) || [''])[0];
/** index.html이 쓰는 파일들 (버전 폴더째). 일꾼은 화면이 뜬 뒤에 부르므로 더한다 */
const shellOf = (html) => {
  const list = [...html.matchAll(/(?:src|href)="((?:v\/[0-9a-f]+\/)?(?:js\/[\w/-]+\.js|style\.css|icons\/[\w-]+\.svg))(?:#[^"]*)?"/g)].map((m) => m[1]);
  return [...new Set([...list, homeOf(list[0] || '') + 'js/worker.js'])];
};

/** 파일 목록(이름 → 내용 해시). 버전 폴더에만 있다 */
const filesOf = async (cache, home) => {
  const url = SCOPE + home + 'files.json';
  let r = await cache.match(url);
  if (!r) {
    r = await fetch(url);
    if (!r.ok) return {};
    await cache.put(url, r.clone());
  }
  return r.json();
};

/** 새 index.html의 버전을 갖춘다: 첫 화면 파일과 지금 저장해 둔 파일 모두. 하나라도 받지 못하면 던진다 (옛 버전을 계속 쓴다) */
async function adopt(cache, page, oldHome) {
  const html = await page.clone().text(), shell = shellOf(html), home = homeOf(shell[0]);
  if (home) {
    const [was, now] = await Promise.all([oldHome ? filesOf(cache, oldHome) : {}, filesOf(cache, home)]);
    const kept = (await cache.keys()).map((k) => k.url.slice(SCOPE.length)).filter((p) => p && homeOf(p) === oldHome).map((p) => p.slice(oldHome.length));
    const want = new Set([...shell.map((p) => p.slice(home.length)), ...kept.filter((f) => now[f])]);
    await Promise.all([...want].map(async (f) => {
      const url = SCOPE + home + f;
      if (await cache.match(url)) return;
      const same = was[f] && was[f] === now[f] && await cache.match(SCOPE + oldHome + f);
      // 내용이 같은 파일은 다시 받지 않고 옮겨 적는다. 새 Response로 만들어야 옛 주소가 딸려 오지 않는다 (모듈이 옛 폴더의 파일을 부르게 된다)
      const r = same ? new Response(await same.blob(), { headers: { 'content-type': same.headers.get('content-type') || '' } }) : await fetch(url);
      if (!r.ok) throw new Error(url);
      await cache.put(url, r);
    }));
  } else await Promise.all(shell.map(async (p) => { const r = await fresh(SCOPE + p); if (r.ok) await cache.put(SCOPE + p, r); }));
  await cache.put(SCOPE, page);
  // 지금 버전과 바로 앞 버전(열려 있는 화면이 쓴다)만 남긴다
  if (home) for (const k of await cache.keys()) {
    const p = k.url.slice(SCOPE.length);
    if (p && homeOf(p) !== home && homeOf(p) !== oldHome) await cache.delete(k);
  }
}
const tell = async () => { for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ updated: true }); };

let checking = null;
/** 서버의 index.html이 다른 버전이면 갈아탄다 */
const check = (cache) => (checking = checking || (async () => {
  const page = await fresh(SCOPE);
  if (!page.ok) return;
  const old = await cache.match(SCOPE), html = await page.clone().text(), was = old && await old.text();
  if (shellOf(html).length < 2) return; // 이 사이트의 화면이 아니다 (와이파이 로그인 화면 따위): 저장해 둔 것을 지킨다
  const home = homeOf(shellOf(html)[0]), oldHome = was ? homeOf(shellOf(was)[0]) : '';
  // 버전 폴더가 있으면 버전만 견준다 (index.html에는 지나는 서버가 그때그때 다른 것을 끼워 넣기도 한다)
  if (was && (home ? home === oldHome : was === html)) return;
  await adopt(cache, page, oldHome);
  if (was) await tell();
})().finally(() => (checking = null)));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(check).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// 화면이 미리 받아 두라고 한 파일 가운데 아직 없는 것만 뒤에서 받는다
self.addEventListener('message', (e) => {
  const list = e.data && e.data.precache;
  if (!Array.isArray(list)) return;
  // 이 사이트 안의 js 파일만 받는다 (메시지로 온 주소를 그대로 믿지 않는다)
  const ok = (f) => typeof f === 'string' && f.startsWith(SCOPE) && /^(v\/[0-9a-f]+\/)?js\/[\w/-]+\.js$/.test(f.slice(SCOPE.length));
  if (!list.every(ok)) return;
  e.waitUntil(caches.open(CACHE).then(async (cache) => {
    for (const url of list) {
      if (await cache.match(url)) continue;
      try { const r = await fetch(url); if (r.ok) await cache.put(url, r); } catch (err) { return; } // 끊기면 그만둔다
    }
  }));
});

let refreshing = null;
const refreshAll = (cache) =>
  (refreshing = refreshing || cache.keys()
    // 없어진 파일(404)은 저장한 것에서도 지운다 (옛 파일이 쌓이지 않게)
    .then((keys) => Promise.all(keys.map((k) => fresh(k.url).then((r) => (r.ok ? cache.put(k, r) : r.status === 404 && cache.delete(k))).catch(() => {}))))
    .finally(() => (refreshing = null)));

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;
  const at = url.origin + url.pathname, page = req.mode === 'navigate';
  if (page && at === SCOPE + 'draw/') { // 그리고 찢는 화면: 서버의 것을 먼저 쓰고, 오프라인이면 저장해 둔 것을 쓴다. 저장한 것은 버전이 바뀌면 adopt가 지운다
    e.respondWith(caches.open(CACHE).then(async (cache) => {
      try { const r = await fetch(req); if (r.ok) e.waitUntil(cache.put(at, r.clone()).catch(() => {})); return r; } catch (err) { const hit = await cache.match(at); if (hit) return hit; throw err; }
    }));
    return;
  }
  if (page && at !== SCOPE && at !== SCOPE + 'index.html') return; // 그림 따위를 바로 연 것: 첫 화면을 내주지 않는다
  const key = page ? SCOPE : at, inHome = HOME.test(key.slice(SCOPE.length));
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(key);
    if (page) {
      const done = check(cache).catch(() => {}); // 오프라인이거나 다 받지 못했으면 다음에 다시
      e.waitUntil(done);
      return hit || fetch(req);
    }
    if (inHome) { // 바뀌지 않는 파일
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) e.waitUntil(cache.put(key, r.clone()));
      return r;
    }
    const old = hit && hit.clone().text(); // 화면에 내주기 전에 복사해 둔다 (내준 뒤에는 복사할 수 없다)
    const net = fresh(key).then(async (res) => {
      if (res.ok) {
        const changed = old && (await old) !== (await res.clone().text());
        await cache.put(key, res.clone()).catch(() => {}); // 저장할 자리가 없어도 받은 것은 내준다
        if (changed) { await refreshAll(cache); await tell(); } // 열린 화면에 알려 새 파일로 다시 열게 한다
      }
      return res;
    });
    if (!hit) return net;
    e.waitUntil(net.catch(() => {})); // 오프라인이면 저장한 것만으로 충분하다
    return hit;
  }));
});
