// 테마의 해상도 조절(js/theme/scale.js의 governor)을 여러 기기로 흉내 내어 본다: bun tests/governor.js
// 한 장면에 드는 시간은 화소에 비례하는 것(paint)과 그렇지 않은 것(base)의 합이고, 화면은 1/60초마다만 바뀐다
import { governor, scaler } from '../js/theme/scale.js';

/** 기기 하나를 seconds초 동안 돌린다. load(t): 그 초에 그래픽이 몇 배 느린지. 배율을 바꾸면 두 장면은 그림을 새로 만드느라 느리다 */
const run = ({ scale = 1, least = .2, fixed = false, paint, base = 0, page = 2, work = 1, hz = 60, noise = 0, load = () => 1, seconds = 60, seed = 1 }) => {
  const g = governor(scale, least, fixed), step = 1000 / hz, log = [], gaps = []; let now = 0, slow = 0, a = seed;
  const rand = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  while (now < seconds * 1000) {
    const cost = Math.max((base + (g.still ? page * g.scale ** 2 : page + paint * g.scale ** 2)) * load(now / 1000) * (1 + noise * (rand() - .5)) * (slow-- > 0 ? 3 : 1) * (rand() < noise / 20 ? 3 : 1), work);
    let gap = cost > step ? cost : step; if (g.goal === 30) gap = Math.max(gap, 1000 / 30);
    now += gap; gaps.push([now / 1000, gap]); if (g.frame(gap, work, now)) { slow = 2; log.push([now / 1000, g.scale, g.still]); }
  }
  const fps = (from, to) => { const all = gaps.filter(([t]) => t >= from && t < to).map((x) => x[1]).sort((x, y) => x - y); return 1000 / all[all.length >> 1]; };
  return { g, log, fps, turns: log.length, end: fps(seconds * .7, seconds), at: (t) => { let v = [0, scale, fixed]; for (const x of log) if (x[0] <= t) v = x; return v; } };
};
let bad = 0;
const want = (what, r, ok) => { const good = ok(r); console.log(`${good ? '✓' : '✗'} ${what}: ${r.end.toFixed(0)}장, 배율 ${r.g.scale.toFixed(2)}${r.g.still ? ', 풍경 멈춤' : ''}, 바꾼 횟수 ${r.turns}`); if (!good) bad++; };
for (const hz of [48, 50, 60, 75, 90, 120, 144]) want(`빠른 기기는 그대로 둔다 (${hz}Hz)`, run({ paint: 5, hz, noise: .3 }), (r) => r.g.scale === 1 && !r.g.still && r.turns <= (hz < 55 ? 4 : 0));
want('조금 느리면 60장까지 낮춘다', run({ paint: 40 }), (r) => r.end > 52 && r.g.scale > .45 && r.g.scale < .72);
want('30장도 안 되면 풍경을 멈춘다', run({ paint: 2000, base: 5 }), (r) => r.g.still && r.end > 55);
want('스크립트가 느린 것이면 낮추지 않는다', run({ paint: 2, work: 60 }), (r) => r.g.scale === 1 && !r.turns);
want('낮춰도 빨라지지 않으면 되돌린다', run({ paint: 0, base: 25 }), (r) => r.g.scale === 1 && !r.g.still);
{ // 바깥의 부하: 40초에 네 배 느려졌다가 80초에 풀린다. 3초 안에 따라 내리고, 풀리면 도로 오른다
  const r = run({ paint: 11, noise: .2, seconds: 260, load: (t) => (t > 40 && t < 80 ? 4 : 1) });
  want('부하가 오면 3초 안에 내린다', r, () => r.at(39)[1] === 1 && r.at(43)[1] < .8 && r.fps(44, 79) > 45);
  want('부하가 풀리면 도로 올린다', r, () => r.g.scale > .9 && !r.g.still && r.turns < 25);
  const s = run({ paint: 11, noise: .2, seconds: 420, load: (t) => (t > 40 && t < 60 ? 60 : 1) });
  want('풍경을 멈출 만한 부하가 풀리면 다시 움직인다', s, () => s.at(59)[2] && !s.g.still && s.g.scale > .9);
}
{ // 저 혼자 오르내리지 않는지: 무작위 기기 600대를 한결같은 부하로 5분씩. 처음 1분은 자리를 잡는 시간이다
  let worst = 0, moves = 0, wide = 0, frozen = 0; const N = 600; let a = 7; const rand = () => (a = Math.imul(a, 48271) >>> 0 & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < N; i++) {
    const kind = { paint: 2 ** (rand() * 9), base: rand() < .5 ? 0 : rand() * 40, page: rand() * 12, hz: [48, 50, 60, 60, 75, 90, 120, 144][Math.floor(rand() * 8)], noise: rand() * .4, fixed: rand() < .3, seed: i, seconds: 300 };
    const r = run(kind), late = r.log.filter(([t]) => t > 60), flips = late.filter((x, j) => x[2] !== (j ? late[j - 1] : r.at(60))[2]).length;
    if (late.length > worst) { worst = late.length; if (process.env.SHOW) console.log(JSON.stringify(kind), late.map((x) => x[0].toFixed(0) + ':' + x[1].toFixed(2) + (x[2] ? '멈' : '')).join(' ')); }
    moves += late.length; frozen = Math.max(frozen, flips); const v = late.filter((x) => !x[2] || kind.fixed).map((x) => x[1]); if (v.length) wide = Math.max(wide, Math.max(...v) / Math.min(...v));
  }
  const good = worst <= 10 && moves / N < 4 && frozen <= 6; if (!good) bad++;
  console.log(`${good ? '✓' : '✗'} 저 혼자 오르내리지 않는다: 기기 ${N}대, 1~5분에 바꾼 횟수 평균 ${(moves / N).toFixed(1)}, 가장 많은 기기 ${worst}, 풍경을 멈췄다 움직인 횟수 최대 ${frozen}, 배율의 폭 최대 ${wide.toFixed(2)}배`);
}
// 처음 배율: 갤럭시 A01 Core(9.1 GFLOPS, 720×1480)와 흔한 기기
const first = (what, from, ok) => { const s = scaler(from), good = ok(s); console.log(`${good ? '✓' : '✗'} ${what}: 글 ${s.page}, 풍경 ${s.sky.toFixed(2)}${s.still ? ', 멈춤' : ''}`); if (!good) bad++; };
const a01 = { speed: 9.1, dots: 720 * 1480 };
first('아주 느린 기기의 무거운 테마', { ...a01, heavy: 7.2, scenery: true }, (s) => s.still && s.page === .75 && s.sky === .5);
first('아주 느린 기기의 풍경 없는 테마', { ...a01, heavy: 4.2, scenery: false }, (s) => !s.still && s.page === .75);
first('아주 느린 기기의 가벼운 테마는 글을 그대로 둔다', { ...a01, heavy: 1.6, scenery: true }, (s) => !s.still && s.page === 1 && s.sky < 1);
first('요즘 휴대폰은 그대로', { speed: 500, dots: 1080 * 2400, heavy: 7.2, scenery: true }, (s) => !s.still && s.page === 1 && s.sky === 1);
first('속도를 모르면 그대로', { dots: 1080 * 2400, heavy: 7.2, scenery: true }, (s) => !s.still && s.page === 1 && s.sky === 1);
console.log(bad ? `문제 ${bad}개` : '해상도 조절: 통과'); process.exit(bad ? 1 : 0);
