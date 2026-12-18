// node tests/check.js [퍼즐id] [반복수]
// A4 문제의 답이 하나뿐인지, 난이도별 생성기가 답이 하나뿐인 문제를 제때 만드는지 확인합니다.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
for (const f of ['common.js', 'entry.js', 'skyscraper.js', 'numberlink.js', 'shikaku.js', 'hashi.js', 'futoshiki.js', 'numbrix.js', 'binairo.js', 'seen.js', 'queens.js']) {
  const file = path.join(dir, f);
  if (fs.existsSync(file)) vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: f });
}
const PZ = ctx.PZ;
const only = process.argv[2];
const reps = +(process.argv[3] || 3);
let fail = 0;
for (const p of PZ.puzzles) {
  if (only && p.id !== only) continue;
  let t = Date.now();
  const c = p.a4 ? p.solveCount(p.a4, 2, 5e7) : 1;
  console.log(`${p.id} A4: 답 ${c}개 (${Date.now() - t}ms)`);
  if (c !== 1) fail++;
  for (const d of ['easy', 'normal', 'hard']) {
    const times = [];
    for (let i = 0; i < reps; i++) {
      t = Date.now();
      const q = p.generate(d, PZ.rng(1000 + i * 7919));
      const dt = Date.now() - t;
      const k = p.solveCount(q, 2, 5e7);
      times.push(dt);
      if (k !== 1) { fail++; console.log(`  ${d} #${i}: 답 ${k}개!`, JSON.stringify(q)); }
    }
    console.log(`  ${d}: 생성 ${times.join(', ')}ms`);
  }
}
console.log(fail ? `실패 ${fail}건` : '모두 통과');
process.exit(fail ? 1 : 0);
