// 판 번호 1~999를 미리 골라 둔 씨앗에 잇습니다 (js/seeds.js를 만듭니다).
//  bun tests/seeds.js grade <퍼즐id> <단계> <처음 씨앗> <끝 씨앗>
//      씨앗마다 판을 만들어 만든 시간과 사람 시간 추정(T)을 .cache/seeds/<퍼즐>.<단계>.jsonl에 덧붙입니다 (이미 잰 씨앗은 건너뜀)
//  bun tests/seeds.js pick [퍼즐id,...]
//      잰 씨앗 가운데 단계마다 999개를 골라 js/seeds.js를 다시 씁니다. 고르는 기준:
//        - 만드는 데 SLOW ms가 넘은 씨앗은 뺀다 (느린 휴대폰에서도 빨리 뜨게)
//        - 단계마다 T 순으로 이어진 999개를 고른다. 이웃 단계 사이 뒤집힘(아래 단계 판이 위 단계 판보다 오래 걸리는 짝)이
//          5% 이하이고 중간값 비가 1.8~3.2배인 조합 가운데, 단계 안 흩어짐(상위 10% ÷ 하위 10%)이 가장 작은 것
//  bun tests/seeds.js report [퍼즐id,...]   고른 999판의 흩어짐·뒤집힘·중간값 비를 보여 줍니다
const fs = require('fs');
const path = require('path');
const { PZ, get, humanT } = require('./grade.js');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'seeds');
const OUT = path.join(ROOT, 'js', 'seeds.js');
const LV = ['easy', 'normal', 'hard'];
const COUNT = 999, SLOW = +(process.env.SLOW || 1000), MAXINV = 0.05, STEP = [1.8, 3.2];
const now = () => Number(process.hrtime.bigint()) / 1e6;
const fileOf = (id, d) => path.join(CACHE, `${id}.${d}.jsonl`);
const readRows = (id, d) => (fs.existsSync(fileOf(id, d)) ? fs.readFileSync(fileOf(id, d), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

function grade(id, d, from, to) {
  fs.mkdirSync(CACHE, { recursive: true });
  const P = get(id), have = new Set(readRows(id, d).map((r) => r.seed));
  for (let seed = from; seed <= to; seed++) {
    if (have.has(seed)) continue;
    let t = now();
    const p = P.generate(d, PZ.rng(seed));
    const genMs = Math.round(now() - t);
    t = now();
    const T = humanT(id, p);
    fs.appendFileSync(fileOf(id, d), JSON.stringify({ seed, T: T == null ? null : Math.round(T), genMs, gradeMs: Math.round(now() - t) }) + '\n');
  }
}

const sortNum = (a) => Float64Array.from(a).sort();
// 정렬된 두 목록에서 lo[i] > hi[j]인 짝의 비율 (같으면 반)
function inversion(lo, hi) {
  let k = 0, j = 0, e = 0;
  for (const x of lo) {
    while (j < hi.length && hi[j] < x) j++;
    e = j;
    while (e < hi.length && hi[e] === x) e++;
    k += j + (e - j) / 2;
  }
  return k / (lo.length * hi.length);
}
const q = (s, f) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
const stats = (lists) => {
  const s = lists.map(sortNum), med = s.map((x) => q(x, 0.5));
  return {
    med, spread: s.map((x) => q(x, 0.9) / Math.max(1, q(x, 0.1))),
    step: [med[1] / med[0], med[2] / med[1]], inv: [inversion(s[0], s[1]), inversion(s[1], s[2])],
  };
};

// 단계마다 T 순으로 이어진 창(시작 위치)을 골라 조건을 맞춘다
function choose(id) {
  const pools = LV.map((d) => readRows(id, d).filter((r) => r.genMs <= SLOW).sort((a, b) => (a.T ?? 0) - (b.T ?? 0) || a.seed - b.seed));
  pools.forEach((p, i) => { if (p.length < COUNT) throw new Error(`${id} ${LV[i]}: 쓸 수 있는 씨앗 ${p.length}개 (${COUNT}개 필요)`); });
  if (pools[0][0].T == null) return pools.map((p) => p.slice(0, COUNT).map((r) => r.seed)); // 사람 시간 모형이 없는 퍼즐: 빨리 만들어지는 것만
  const Ts = pools.map((p) => p.map((r) => r.T));
  const starts = pools.map((p) => { const a = []; const n = p.length - COUNT, by = Math.max(1, Math.ceil(n / 60)); for (let s = 0; s <= n; s += by) a.push(s); if (a[a.length - 1] !== n) a.push(n); return a; });
  const win = (i, s) => Ts[i].slice(s, s + COUNT);
  const logSpread = (w) => Math.log(q(w, 0.9) / Math.max(1, q(w, 0.1)));
  const cache = LV.map((_, i) => new Map(starts[i].map((s) => [s, win(i, s)])));
  let best = null;
  for (const a of starts[0]) for (const b of starts[1]) {
    const A = cache[0].get(a), B = cache[1].get(b), r1 = q(B, 0.5) / q(A, 0.5);
    if (r1 < STEP[0] || r1 > STEP[1] || inversion(A, B) > MAXINV) continue;
    for (const c of starts[2]) {
      const C = cache[2].get(c), r2 = q(C, 0.5) / q(B, 0.5);
      if (r2 < STEP[0] || r2 > STEP[1] || inversion(B, C) > MAXINV) continue;
      const score = logSpread(A) + logSpread(B) + logSpread(C);
      if (!best || score < best.score) best = { score, s: [a, b, c] };
    }
  }
  if (!best) throw new Error(`${id}: 조건(뒤집힘 ${MAXINV * 100}% 이하, 단계 ${STEP.join('~')}배)을 맞추는 999판 조합이 없습니다. 씨앗을 더 재십시오`);
  // 스테이지 순서: 어림 시간이 짧은 판부터 (같으면 씨앗 순)
  return best.s.map((s, i) => pools[i].slice(s, s + COUNT).map((r) => r.seed));
}

// 씨앗 목록(스테이지 순) → 글자: 씨앗 하나를 64진 두 글자로 (씨앗은 4096 미만). js/common.js의 PZ.seedOf가 거꾸로 읽는다
const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const encode = (seeds) => seeds.map((s) => { if (s < 1 || s >= 4096) throw new Error('씨앗이 범위 밖: ' + s); return B64[s >> 6] + B64[s & 63]; }).join('');
const decode = (str) => Array.from({ length: str.length / 2 }, (_, i) => B64.indexOf(str[2 * i]) * 64 + B64.indexOf(str[2 * i + 1]));

// 판 지문: 단계마다 판 1~3번을 만들어 이은 문제(JSON)의 FNV-1a 해시. 생성기를 고쳐 판이 바뀌면 tests/check.js가 알아챈다
function boardsPrint(id, d, list) {
  const P = get(id);
  const s = list.slice(0, 3).map((seed) => JSON.stringify(P.generate(d, PZ.rng(seed)))).join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
function readOut() {
  if (!fs.existsSync(OUT)) return {};
  const m = fs.readFileSync(OUT, 'utf8').match(/PZ\.SEEDS = (\{[\s\S]*?\});/);
  return m ? JSON.parse(m[1]) : {};
}
function writeOut(table) {
  const fp = {};
  for (const id of Object.keys(table)) fp[id] = Object.fromEntries(LV.map((d) => [d, boardsPrint(id, d, decode(table[id][d]))]));
  const ids = PZ.catalog.map((c) => c.id).filter((id) => table[id]);
  const body = '{\n' + ids.map((id) => `  ${JSON.stringify(id)}: {\n` + LV.map((d) => `    ${JSON.stringify(d)}: ${JSON.stringify(table[id][d])}`).join(',\n') + '\n  }').join(',\n') + '\n}';
  fs.writeFileSync(OUT, [
    '// 판 번호 1~999에 잇는 씨앗 (tests/seeds.js pick이 만듭니다. 손으로 고치지 마십시오)',
    '// 단계마다 사람 시간 추정이 고르고(이웃 단계와 뒤집힘 5% 이하), 빨리 만들어지는 씨앗만 골라, 어림 시간이 짧은 것부터 스테이지 1~999로 늘어놓았습니다.',
    '// 글자: 씨앗 하나를 64진 두 글자로 이은 것',
    '(function () {',
    "  const G = typeof window !== 'undefined' ? window : globalThis;",
    `  G.PZ.SEEDS = ${body};`,
    '  // 판 1~3번의 지문 (tests/check.js가 생성기가 그대로인지 본다)',
    `  G.PZ.SEEDS_PRINT = ${JSON.stringify(fp)};`,
    '})();',
    '',
  ].join('\r\n'));
}

function report(table, ids) {
  for (const id of ids) {
    if (!table[id]) { console.log(`${id}: 표 없음`); continue; }
    const lists = LV.map((d) => {
      const T = new Map(readRows(id, d).map((r) => [r.seed, r]));
      return decode(table[id][d]).map((s) => T.get(s));
    });
    if (lists.some((l) => l.some((r) => !r))) { console.log(`${id}: 잰 기록에 없는 씨앗이 있음`); continue; }
    const gen = lists.map((l) => Math.max(...l.map((r) => r.genMs)));
    if (lists[0][0].T == null) { console.log(`${id}: 사람 시간 모형 없음, 만들기 최대 ${gen.join('/')}ms`); continue; }
    const st = stats(lists.map((l) => l.map((r) => r.T)));
    console.log(`${id.padEnd(11)} T ${st.med.map(Math.round).join('/')}s  단계 ${st.step.map((x) => x.toFixed(2) + '×').join(', ')}  흩어짐 ${st.spread.map((x) => x.toFixed(1) + '×').join('/')}  뒤집힘 ${st.inv.map((x) => (100 * x).toFixed(1) + '%').join(', ')}  만들기 최대 ${gen.join('/')}ms`);
  }
}

const [cmd, a1, a2, a3, a4] = process.argv.slice(2);
const idsOf = (s) => (s ? s.split(',') : PZ.catalog.map((c) => c.id));
if (cmd === 'grade') grade(a1, a2, +a3, +a4);
else if (cmd === 'pick') {
  const table = readOut();
  for (const id of idsOf(a1)) {
    const lists = choose(id);
    table[id] = Object.fromEntries(LV.map((d, i) => [d, encode(lists[i])]));
  }
  writeOut(table);
  report(table, idsOf(a1));
} else if (cmd === 'report') report(readOut(), idsOf(a1));
else if (require.main === module) console.log('쓰는 법: bun tests/seeds.js grade <id> <단계> <처음> <끝> | pick [ids] | report [ids]');

module.exports = { decode, boardsPrint };
