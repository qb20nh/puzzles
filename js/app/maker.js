// 문제 만들기. 일꾼(Web Worker)에서 만들어 화면이 멈추지 않게 한다. 일꾼을 쓸 수 없으면(파일로 직접 연 경우 등)
// 여기서 만든다. 푸는 동안 다음 스테이지를 미리 만들어 두어 '다음 스테이지'가 바로 뜨게 한다 (느린 휴대폰)
import { scriptURL } from './dom.js';
import { scriptsOf, urlOf } from './loader.js';

/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {{ key: string, job: number, resolve: (q: any) => void, local: () => void, promise: Promise<any>, ahead: boolean }} Job */

// 스테이지 번호는 1~PZ.BOARDS. 번호마다 미리 골라 둔 씨앗으로 만든다 (PZ.seedOf)

let worker = null, jobs = 0;
/** @type {Job | null} 일꾼이 지금 만드는 것 */
let pending = null;
/** @type {{ key: string, puzzle: any } | null} 미리 만들어 둔 다음 문제 */
let ready = null;

function startWorker() {
  try {
    worker = new Worker(scriptURL('js/worker.js'));
    worker.postMessage({ preload: [urlOf('common.js')] });
    worker.onmessage = ({ data }) => {
      if (!pending || data.job !== pending.job) return;
      const job = pending;
      pending = null;
      if (data.error) fail(job); else job.resolve(data.puzzle);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      worker = null;
      if (pending) { const job = pending; pending = null; fail(job); }
    };
  } catch (e) { worker = null; }
}
// 일꾼이 실패하면 여기서 만든다. 미리 만들기였다면 화면을 멈추지 않도록 그냥 버린다
const fail = (job) => { if (!job.ahead) job.local(); };

/**
 * @param {CatalogEntry} c  @param {Puzzle} p
 * @returns {Promise<any> | null} 미리 만들기(ahead)인데 일꾼을 쓸 수 없으면 null
 */
export function generate(c, p, mode, seed, ahead = false) {
  const key = `${p.id}/${mode}/${seed}`;
  if (ready && ready.key === key) { const q = ready.puzzle; ready = null; return Promise.resolve(q); }
  if (pending && pending.key === key) { pending.ahead = pending.ahead && ahead; return pending.promise; }
  if (pending) { worker.terminate(); worker = null; pending = null; } // 아직 만들던 문제는 버린다
  if (!worker) startWorker();
  if (!worker && ahead) return null;
  const { promise, resolve } = Promise.withResolvers();
  // '만드는 중'이 먼저 그려지도록 잠깐 미룬 뒤 만든다
  const st = PZ.stage(p.id, mode, seed);
  const local = () => setTimeout(() => resolve(PZ.build(p, mode, st)), 30);
  if (!worker) { local(); return promise; }
  pending = { key, job: ++jobs, resolve, local, promise, ahead };
  worker.postMessage({ job: jobs, id: p.id, mode, stage: st, scripts: ['common.js', ...scriptsOf(c)].map(urlOf) });
  return promise;
}

/**
 * 다음 스테이지를 미리 만든다. 다 만들었을 때 wanted(seed)가 참이어야 남겨 둔다 (그사이 다른 판으로 갔으면 버린다)
 * @returns {number | null} 미리 만드는 스테이지 번호
 */
export function makeAhead(c, p, mode, seed, wanted) {
  const key = `${p.id}/${mode}/${seed}`;
  const pr = generate(c, p, mode, seed, true);
  if (!pr) return null;
  pr.then((q) => { if (!(ready && ready.key === key) && wanted(seed)) ready = { key, puzzle: q }; });
  return seed;
}

// 화면이 뜬 뒤 한가할 때 일꾼을 미리 띄워 둔다 (첫 문제를 고를 때 일꾼 파일을 기다리지 않게)
/** @param {boolean} now 퍼즐 주소로 바로 열었으면 곧 쓰므로 바로 띄운다 */
export function warmUp(now) {
  if (now) { if (!worker && !pending) startWorker(); return; }
  (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { if (!worker && !pending) startWorker(); });
}
