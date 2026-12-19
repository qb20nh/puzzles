// node tests/check.js [퍼즐id] [반복수]
// 난이도별 생성기가 답이 하나뿐인(또는 unique:false면 풀 수 있는) 문제를 제때 만드는지 확인합니다.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
// index.html이 싣는 순서대로 (app.js 빼고)
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/src="js\/([\w-]+\.js)"/g)].map((m) => m[1]).filter((f) => f !== 'app.js');
for (const f of scripts) {
  const file = path.join(dir, f);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: f });
}
const PZ = ctx.PZ;
const only = process.argv[2];
const reps = +(process.argv[3] || 3);
let fail = 0;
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
