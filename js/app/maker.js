// 문제 만들기. 일꾼(Web Worker)에서 만들어 화면이 멈추지 않게 한다. 일꾼을 쓸 수 없으면(파일로 직접 연 경우 등)
// 여기서 만든다. 푸는 동안 다음 스테이지를 미리 만들어 두어 '다음 스테이지'가 바로 뜨게 한다 (느린 휴대폰)
import { HOME, scriptURL, useSpare } from './dom.js';
import { scriptsOf, urlOf } from './loader.js';

/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {{ key: string, job: number, resolve: (q: any) => void, local: () => void, ask: () => any, promise: Promise<any>, ahead: boolean }} Job */

// 스테이지 번호는 1~PZ.BOARDS. 번호마다 미리 골라 둔 씨앗으로 만든다 (PZ.seedOf)

let worker = /** @type {Worker | null} */ (null), jobs = 0, home = '';
/** @type {Job | null} 일꾼이 지금 만드는 것 */
let pending = null;
/** @type {{ key: string, puzzle: any } | null} 미리 만들어 둔 다음 문제 */
let ready = null;

function startWorker() {
  try {
    home = HOME;
    const me = worker = new Worker(scriptURL('js/worker.js'));
    worker.postMessage({ preload: [urlOf('common.js')] });
    worker.onmessage = ({ data }) => {
      if (!pending || data.job !== pending.job) return;
      const job = pending;
      pending = null;
      if (data.error) fail(job); else job.resolve(data.puzzle);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      if (worker !== me) return; // 이미 새 일꾼으로 바꾸었다
      worker = null;
      if (pending) { const job = pending; pending = null; fail(job); }
    };
  } catch (e) { worker = null; }
}
// 일꾼이 실패하면 여기서 만든다. 미리 만들기였다면 화면을 멈추지 않도록 그냥 버린다
const fail = (job) => { if (!job.ahead) job.local(); };
/** 일꾼의 파일이 매달려 대답이 없으면 사본으로 일꾼을 다시 띄우고, 그래도 없으면 여기서 만든다 @param {Job} job */
const hurry = (job) => {
  setTimeout(() => {
    if (pending !== job) return;
    worker?.terminate();
    worker = null;
    if (home !== HOME || useSpare()) startWorker();
    if (worker) { worker.postMessage(job.ask()); hurry(job); } else { pending = null; fail(job); }
  }, 5000);
};

/**
 * @param {CatalogEntry} c  @param {Puzzle} p
 * @returns {Promise<any> | null} 미리 만들기(ahead)인데 일꾼을 쓸 수 없으면 null
 */
export function generate(c, p, mode, seed, ahead = false) {
  const key = `${p.id}/${mode}/${seed}`;
  if (ready && ready.key === key) { const q = ready.puzzle; ready = null; return Promise.resolve(q); }
  if (pending && pending.key === key) { if (pending.ahead && !ahead) { pending.ahead = false; hurry(pending); } return pending.promise; }
  if (pending) { worker.terminate(); worker = null; pending = null; } // 아직 만들던 문제는 버린다
  if (worker && home !== HOME) { worker.terminate(); worker = null; } // 일꾼은 제 폴더의 파일만 받는다
  if (!worker) startWorker();
  if (!worker && ahead) return null;
  const { promise, resolve, reject } = Promise.withResolvers();
  // '만드는 중'이 먼저 그려지도록 잠깐 미룬 뒤 만든다
  const st = PZ.stage(p.id, mode, seed);
  const local = () => setTimeout(() => { try { resolve(PZ.build(p, mode, st)); } catch (e) { reject(e); } }, 30); // 만들지 못하면 js/app/main.js의 recover가 받는다
  if (!worker) { local(); return promise; }
  const job = ++jobs, ask = () => ({ job, id: p.id, mode, stage: st, scripts: ['common.js', ...scriptsOf(c)].map(urlOf) });
  pending = { key, job, resolve, local, ask, promise, ahead };
  if (!ahead) hurry(pending);
  worker.postMessage(ask());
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
  pr.then((q) => { if (!(ready && ready.key === key) && wanted(seed)) ready = { key, puzzle: q }; }, () => {}); // 만들지 못한 것은 그 판을 열 때 다시 만들며 알린다
  return seed;
}

// 화면이 뜬 뒤 한가할 때 일꾼을 미리 띄워 둔다 (첫 문제를 고를 때 일꾼 파일을 기다리지 않게)
/** @param {boolean} now 퍼즐 주소로 바로 열었으면 곧 쓰므로 바로 띄운다 */
export function warmUp(now) {
  if (now) { if (!worker && !pending) startWorker(); return; }
  (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { if (!worker && !pending) startWorker(); });
}
