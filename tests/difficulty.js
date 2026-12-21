// bun tests/difficulty.js [퍼즐id,...] [판수=8]  (판 번호 1번부터 판수까지. 999면 실제로 나가는 판 전부)
// 생성된 판의 "실제로 느끼는" 어려움을 서로 다른 방법으로 재서 쉬움 < 보통 < 어려움인지 봅니다.
//  기계  : 퍼즐 자체 풀이기가 답이 하나뿐인지 확인하는 데 든 시간 (ms)
//  추론  : 화면의 빨간 표시(evaluate)만 규칙으로 아는 사람 모형.
//          1단계 = 놓아 보자마자 틀리는 값을 지워 한 값만 남은 칸을 채움,
//          2단계 = "여기 이걸 두면?" 하고 1단계로 끝까지 밀어 보아 막히면 그 값을 지움.
//          L1 = 1단계만으로 푼 칸 비율, L2 = 2단계로 지운 값 수, 남음 = 2단계로도 못 푼 칸 비율 (찍어야 함)
//  시행  : 후보가 가장 적은 칸부터 두어 보고 빨간 표시가 나면 되돌리는 사람 모형. 둔 횟수와 그중 고른 (후보 둘 이상) 비율
//  일량  : 채워야 할 칸(결정) 수, 처음 주어진 정보 비율
//  수    : 최소 수가 있는 퍼즐(블록 밀기·기울이기)의 최소 수
const fs = require('fs');
const { PZ, get, ADAPT, PLAYERS, grader, deduce, trial, estT } = require('./grade.js');

const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[(b.length - 1) >> 1] : null; };
// 판마다 흩어짐: 단계마다 하위 10%~상위 10% 시간, 아래 단계 판이 위 단계 판보다 오래 걸리는 짝의 비율(뒤집힘)
const pct = (a, q) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; };
const inv = (lo, hi) => { let k = 0; for (const x of lo) for (const y of hi) k += x > y ? 1 : x === y ? 0.5 : 0; return k / (lo.length * hi.length); };
const spread = (Ts) => ['easy', 'normal', 'hard'].map((d) => `${d[0]} ${Math.round(pct(Ts[d], 0.1))}~${Math.round(pct(Ts[d], 0.9))}`).join('  ') +
  `   뒤집힘 쉬움>보통 ${(100 * inv(Ts.easy, Ts.normal)).toFixed(1)}%  보통>어려움 ${(100 * inv(Ts.normal, Ts.hard)).toFixed(1)}%`;
const ids = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : PZ.puzzles.map((x) => x.id);
const reps = +(process.argv[3] || 8);
const out = {};
for (const id of ids) {
  const P = get(id), a = ADAPT[id];
  out[id] = {};
  const Ts = {};
  for (const d of ['easy', 'normal', 'hard']) {
    const rows = [];
    for (let s = 1; s <= reps; s++) {
      const p = P.generate(d, PZ.rng(PZ.seedOf(id, d, s))); // 판 번호 1~판수
      const row = {};
      let t = process.hrtime.bigint();
      P.solveCount(p, 2);
      row.solveMs = Number(process.hrtime.bigint() - t) / 1e6;
      if (p.min != null) row.min = p.min;
      if (a) {
        const G = grader(P, a, p);
        row.cells = G.vars.length;
        row.given = 1 - G.vars.length / G.S0.length;
        const dd = deduce(G);
        Object.assign(row, { L1: dd.l1, L2: dd.l2, left: dd.left, dover: dd.over });
        const tr = trial(G);
        Object.assign(row, { placed: tr.placed, guess: tr.guess, tover: tr.over });
      }
      if (PLAYERS[id]) Object.assign(row, PLAYERS[id](P, p));
      else row.T = estT(row);
      if (process.env.VERBOSE) console.error(id, d, s, JSON.stringify(row));
      rows.push(row);
    }
    Ts[d] = rows.map((r) => r.T).filter((x) => x != null);
    const keys = Object.keys(rows[0]);
    out[id][d] = Object.fromEntries(keys.map((k) => [k, typeof rows[0][k] === 'boolean' ? rows.filter((r) => r[k]).length : med(rows.map((r) => r[k]))]));
  }
  const f = (v) => (v == null ? '-' : typeof v === 'number' ? (Math.abs(v) < 1 && v !== 0 ? v.toFixed(2) : Math.round(v * 10) / 10) : v);
  const T = ['easy', 'normal', 'hard'].map((d) => out[id][d].T);
  console.log(id + (T[0] ? `   T ${T.map((x) => Math.round(x)).join('/')}s  ratio 1 : ${(T[1] / T[0]).toFixed(1)} : ${(T[2] / T[0]).toFixed(1)}  (steps ${(T[1] / T[0]).toFixed(1)}×, ${(T[2] / T[1]).toFixed(1)}×)` : ''));
  if (T[0]) console.log('  ' + spread(Ts));
  for (const d of ['easy', 'normal', 'hard']) console.log('  ' + d.padEnd(7) + Object.entries(out[id][d]).map(([k, v]) => `${k} ${f(v)}`).join('  '));
}
if (process.env.JSON_OUT) fs.writeFileSync(process.env.JSON_OUT, JSON.stringify(out, null, 1));
