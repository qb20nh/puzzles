// bun tests/check.js [퍼즐id|all] [반복수]
// 난이도별 생성기가 답이 하나뿐인(또는 unique:false면 풀 수 있는) 문제를 제때 만드는지 확인합니다.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
const load = (f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
// 화면처럼: 공통 도구와 목록을 먼저, 퍼즐 스크립트는 목록에 적힌 대로
['common.js', 'entry.js', 'catalog.js'].forEach(load);
const PZ = ctx.PZ;
let fail = 0;
for (const c of PZ.catalog) {
  load(c.file);
  const p = PZ.puzzles.find((x) => x.id === c.id);
  const sub = p && p.goal;
  if (!p || p.title !== c.title || sub !== c.sub) { console.log(`목록(catalog.js)과 퍼즐이 다릅니다: ${c.id}`); fail++; }
}
if (PZ.puzzles.length !== PZ.catalog.length) { console.log('목록에 없는 퍼즐이 있습니다'); fail++; }
const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2] : null;
// 없는 퍼즐 이름이면 아무것도 검사하지 않고 통과해 버리므로 멈춘다
if (only && !PZ.puzzles.some((p) => p.id === only)) { console.log(`그런 퍼즐이 없습니다: ${only} (반복수만 주려면 all을 먼저: bun tests/check.js all 2)`); process.exit(1); }
const reps = +(process.argv[3] || 3);
for (const p of PZ.puzzles) {
  if (only && p.id !== only) continue;
  console.log(p.id);
  let t;
  for (const d of ['easy', 'normal', 'hard']) {
    const times = [];
    for (let i = 0; i < reps; i++) {
      t = Date.now();
      const q = p.generate(d, PZ.rng(1000 + i * 7919));
      const dt = Date.now() - t;
      const k = p.solveCount(q, 2, 5e7);
      times.push(dt);
      const ok = p.unique === false ? k >= 1 : k === 1;
      if (!ok) { fail++; console.log(`  ${d} #${i}: 답 ${k}개!`, JSON.stringify(q)); }
    }
    console.log(`  ${d}: 생성 ${times.join(', ')}ms`);
  }
}
console.log(fail ? `실패 ${fail}건` : '모두 통과');
process.exit(fail ? 1 : 0);
