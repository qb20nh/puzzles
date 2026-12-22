// 판 번호 1~999를 미리 골라 둔 씨앗에 잇습니다 (js/seeds.js를 만듭니다).
//  bun tests/seeds.js grade <퍼즐id> <단계> <처음 씨앗> <끝 씨앗>
//      씨앗마다 .cache/seeds/<퍼즐>.<단계>.jsonl에 덧붙입니다 (이미 잰 씨앗은 건너뜀):
//        - 답 수를 끝까지 세며 만들고(PZ.record), 어림과 어긋난 횟수가 있으면 { miss }만 적는다 (표에 못 쓰는 씨앗)
//        - 어긋남이 없으면 앱처럼 어림으로 만든 시간(genMs), 퍼즐이 표에 적어 둘 값(hint), 사람 시간 추정(T)
//  bun tests/seeds.js pick [퍼즐id,...]
//      잰 씨앗 가운데 단계마다 999개를 골라 js/seeds.js를 다시 씁니다. 고르는 기준:
//        - 어긋남이 있거나 어림으로 만드는 데 SLOW ms(기본 70)가 넘은 씨앗은 뺀다 (같은 판도 잴 때마다 25~45%씩 달라 100ms보다 넉넉히 낮게)
//        - 단계마다 T 순으로 이어진 999개를 고른다. 이웃 단계 사이 뒤집힘(아래 단계 판이 위 단계 판보다 오래 걸리는 짝)이
//          5% 이하이고 중간값 비가 1.8~3.2배인 조합 가운데, 단계 안 흩어짐(상위 10% ÷ 하위 10%)이 가장 작은 것
//  bun tests/seeds.js report [퍼즐id,...]   고른 999판의 흩어짐·뒤집힘·중간값 비를 보여 줍니다
//  bun tests/seeds.js time [퍼즐id,...]     표의 모든 스테이지를 앱처럼(PZ.build) 만들어 100ms를 넘지 않는지와, 끝까지 세어 만든 판과 같은지 봅니다
//      (퍼즐을 나눠 물리 코어 수보다 적게 함께 돌려도 됩니다)
// 시간은 Windows 절전 모드에 터보를 끈 채(최대 프로세서 상태 99%) 잽니다: 이 PC(i7-10700K)에서 기본 속도의 30%쯤
const fs = require('fs');
const path = require('path');
const { PZ, get, humanT } = require('./grade.js');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'seeds');
const OUT = path.join(ROOT, 'js', 'seeds.js');
const LV = ['easy', 'normal', 'hard'];
const COUNT = 999, SLOW = +(process.env.SLOW || 70), LIMIT = 100, MAXINV = 0.05, STEP = [1.8, 3.2];
const now = () => Number(process.hrtime.bigint()) / 1e6;
const fileOf = (id, d) => path.join(CACHE, `${id}.${d}.jsonl`);
const readRows = (id, d) => (fs.existsSync(fileOf(id, d)) ? fs.readFileSync(fileOf(id, d), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);

// 씨앗 하나 재기. withT가 거짓이면 사람 시간(T)은 재지 않는다 (느린 씨앗에 오래 들이지 않으려고)
function measure(id, d, seed, withT = true) {
  const P = get(id);
  PZ.record = true; PZ.misses = 0;
  let p;
  try { p = P.generate(d, PZ.rng(seed)); } finally { PZ.record = false; }
  if (PZ.misses) return { seed, miss: PZ.misses };
  const hint = P.hint ? P.hint(p, d) : undefined;
  if (hint !== undefined && !(hint >= 0 && hint < 64)) return { seed, miss: -1 };
  let t = now();
  const q = PZ.build(P, d, { seed, hint, table: true });
  const genMs = Math.round((now() - t) * 10) / 10;
  if (JSON.stringify(q) !== JSON.stringify(p)) return { seed, miss: -2 }; // 어림으로 만든 판이 다르다 (어긋남을 못 잡은 곳이 있다)
  const row = { seed, genMs };
  if (hint !== undefined) row.hint = hint;
  if (withT) {
    t = now();
    const T = humanT(id, p);
    row.T = T == null ? null : Math.round(T);
    row.gradeMs = Math.round(now() - t);
  }
  return row;
}
function grade(id, d, from, to) {
  fs.mkdirSync(CACHE, { recursive: true });
  const have = new Set(readRows(id, d).map((r) => r.seed));
  for (let seed = from; seed <= to; seed++) if (!have.has(seed)) fs.appendFileSync(fileOf(id, d), JSON.stringify(measure(id, d, seed)) + '\n');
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
  const pools = LV.map((d) => readRows(id, d).filter((r) => !r.miss && r.genMs <= SLOW && r.T !== undefined).sort((a, b) => (a.T ?? 0) - (b.T ?? 0) || a.seed - b.seed));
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
// 수 BOARDS개 → 표의 글자열 (PZ.unpack의 반대): 가장 큰 수가 드는 비트 수(씨앗은 적어도 12비트 = 두 글자)로 이어 붙인다
const encode = (vals, min = 12) => {
  let b = min;
  while (Math.max(...vals) >= 2 ** b) b++;
  if (vals.some((s) => s < 0 || !Number.isInteger(s))) throw new Error('표에 넣을 수 없는 값');
  let bits = vals.map((s) => s.toString(2).padStart(b, '0')).join('');
  bits = bits.padEnd(Math.ceil(bits.length / 6) * 6, '0');
  const t = Array.from({ length: bits.length / 6 }, (_, i) => B64[parseInt(bits.slice(6 * i, 6 * i + 6), 2)]).join('');
  if (Math.floor((t.length * 6) / COUNT) !== b) throw new Error('비트 수를 글자 수로 되찾을 수 없음: ' + b);
  return t;
};
const decode = (str) => PZ.unpack(str).slice();

// 판 지문: 단계마다 판 1~3번을 만들어 이은 문제(JSON)의 FNV-1a 해시. 생성기를 고쳐 판이 바뀌면 tests/check.js가 알아챈다
function boardsPrint(id, d, list) {
  const P = get(id);
  const s = list.slice(0, 3).map((seed) => JSON.stringify(P.generate(d, PZ.rng(seed)))).join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
function readOut() {
  const src = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  const m = src.match(/PZ\.SEEDS = (\{[\s\S]*?\});/), h = src.match(/PZ\.HINTS = (\{[\s\S]*?\});/);
  const table = m ? JSON.parse(m[1]) : {};
  // 표에 적어 둔 값(PZ.HINTS)은 퍼즐 목록과 섞이지 않게 숨은 칸에
  Object.defineProperty(table, 'hints', { value: h ? JSON.parse(h[1]) : {}, enumerable: false });
  return table;
}
function writeOut(table) {
  const fp = {};
  for (const id of Object.keys(table)) fp[id] = Object.fromEntries(LV.map((d) => [d, boardsPrint(id, d, decode(table[id][d]))]));
  const ids = PZ.catalog.map((c) => c.id).filter((id) => table[id]);
  const body = '{\n' + ids.map((id) => `  ${JSON.stringify(id)}: {\n` + LV.map((d) => `    ${JSON.stringify(d)}: ${JSON.stringify(table[id][d])}`).join(',\n') + '\n  }').join(',\n') + '\n}';
  fs.writeFileSync(OUT, [
    '// 판 번호 1~999에 잇는 씨앗 (tests/seeds.js pick이 만듭니다. 손으로 고치지 마십시오)',
    '// 단계마다 사람 시간 추정이 고르고(이웃 단계와 뒤집힘 5% 이하), 빨리 만들어지는 씨앗만 골라, 어림 시간이 짧은 것부터 스테이지 1~999로 늘어놓았습니다.',
    '// 글자: 씨앗 하나를 64진 두 글자(4096 이상이 있는 단계는 세 글자)로 이은 것',
    '(function () {',
    "  const G = typeof window !== 'undefined' ? window : globalThis;",
    `  G.PZ.SEEDS = ${body};`,
    '  // 판마다 미리 재어 둔 값 (64진 한 글자, 스테이지 순). 퍼즐의 hint가 주고 생성기가 PZ.hint로 받는다',
    `  G.PZ.HINTS = ${JSON.stringify(table.hints || {})};`,
    '  // 판 1~3번의 지문 (tests/check.js가 생성기가 그대로인지 본다)',
    `  G.PZ.SEEDS_PRINT = ${JSON.stringify(fp)};`,
    '})();',
    '',
  ].join('\r\n'));
}

// 표의 모든 스테이지를 앱처럼 만들어 시간을 잰다. 끝까지 세어 만든 판과 다르면 알린다
// 시간을 먼저 다 재고 판은 그다음에 견준다 (끝까지 세는 일이 사이에 끼면 앱보다 느리게 재어진다).
// 100ms를 넘은 판은 다섯 번 더 재어 가운뎃값으로 본다 (한 번 튄 것과 늘 느린 것을 가른다)
function timeAll(ids) {
  let bad = 0, over = 0, worst = 0;
  for (const id of ids) {
    const P = get(id);
    for (const d of LV) {
      const run = (st) => { const t0 = now(); PZ.build(P, d, st); return now() - t0; };
      const st = PZ.range(COUNT, 1).map((n) => PZ.stage(id, d, n)), once = [], t = [];
      for (const x of st.slice(0, 40)) run(x); // 엔진이 데워지도록
      for (const x of st) {
        const a = run(x);
        once.push(a);
        t.push(a <= LIMIT ? a : sortNum(PZ.range(5).map(() => run(x)))[2]);
      }
      t.forEach((x, i) => { if (x > LIMIT) { over++; console.log(`느림: ${id} ${d} 스테이지 ${i + 1} ${x.toFixed(1)}ms`); } });
      st.forEach((x, i) => { const b = PZ.build(P, d, x); if (P.valid && !P.valid(b)) { bad++; console.log(`조건(valid)에 어긋남: ${id} ${d} 스테이지 ${i + 1}`); } if (JSON.stringify(b) !== JSON.stringify(P.generate(d, PZ.rng(x.seed)))) { bad++; console.log(`판이 다름: ${id} ${d} 스테이지 ${i + 1}`); } });
      const s = sortNum(t), o = sortNum(once);
      worst = Math.max(worst, s[COUNT - 1]);
      console.log(`${id.padEnd(11)} ${d.padEnd(6)} 중앙 ${q(s, 0.5).toFixed(1)}  p99 ${q(s, 0.99).toFixed(1)}  최대 ${s[COUNT - 1].toFixed(1)}ms  (한 번만 잰 최대 ${o[COUNT - 1].toFixed(1)}, ${LIMIT}ms 넘음 ${once.filter((x) => x > LIMIT).length}개)`);
    }
  }
  console.log(`가장 느린 스테이지 ${worst.toFixed(1)}ms, ${LIMIT}ms 넘는 스테이지 ${over}개, 다른 판 ${bad}개`);
  if (bad || over) process.exitCode = 1;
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
    // 표에 적을 값이 있는 단계: 스테이지 순으로 한 글자씩
    const hints = {};
    LV.forEach((d, i) => {
      const by = new Map(readRows(id, d).map((r) => [r.seed, r]));
      if (lists[i].some((s) => by.get(s).hint !== undefined)) hints[d] = encode(lists[i].map((s) => by.get(s).hint), 1);
    });
    if (Object.keys(hints).length) table.hints[id] = hints; else delete table.hints[id];
  }
  writeOut(table);
  report(table, idsOf(a1));
} else if (cmd === 'report') report(readOut(), idsOf(a1));
else if (cmd === 'time') timeAll(idsOf(a1));
else if (require.main === module) console.log('쓰는 법: bun tests/seeds.js grade <id> <단계> <처음> <끝> | pick [ids] | report [ids]');

module.exports = { decode, boardsPrint, measure };
