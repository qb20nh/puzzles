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
if (fs.existsSync(path.join(dir, 'seeds'))) fs.readdirSync(path.join(dir, 'seeds')).forEach((f) => load('seeds/' + f)); // 스테이지 번호 → 씨앗 표 (퍼즐마다 한 파일)
const PZ = ctx.PZ;
let fail = 0;
for (const c of PZ.catalog) {
  load(c.file);
  const p = PZ.puzzles.find((x) => x.id === c.id);
  const sub = p && p.goal;
  if (c.file !== c.id + '.js') { console.log(`퍼즐 파일 이름은 <id>.js여야 합니다 (js/boot.js가 미리 받는다): ${c.id}`); fail++; }
  if (!p || p.title !== c.title || sub !== c.sub) { console.log(`목록(catalog.js)과 퍼즐이 다릅니다: ${c.id}`); fail++; }
}
const bootSrc = fs.readFileSync(path.join(dir, 'boot.js'), 'utf8');
const boot = /entry = .*\^\(([a-z|]+)\)\$/.exec(bootSrc);
// 빈 판의 칸 수가 실제 판과 같은지
const cells = vm.runInContext('(' + /CELLS = (\{[^}]*\});/.exec(bootSrc)[1] + ')', ctx);
for (const p of PZ.puzzles) if (cells[p.id]) ['easy', 'normal', 'hard'].forEach((d, i) => {
  const q = PZ.build(p, d, PZ.stage(p.id, d, 1));
  if ((q.w || q.n) !== cells[p.id][i]) { console.log(`js/boot.js의 칸 수가 판과 다릅니다: ${p.id} ${d} (${q.w || q.n}칸)`); fail++; }
});
if (!boot || boot[1] !== PZ.catalog.filter((c) => c.entry).map((c) => c.id).join('|')) { console.log('js/boot.js의 숫자 입력 퍼즐 목록이 js/catalog.js의 entry와 다릅니다'); fail++; }
// 테마: 글꼴에 사이트가 쓰는 글자가 다 있는지, 고르는 창에 적은 크기가 맞는지
{
  const fs = require('fs'), path = require('path'), at = (f) => path.join(__dirname, '..', f), { letters: used, inside } = require('./font.js'), letters = used(), MARKS = Object.keys(require('../js/theme/crayon-draw.js').MARKS);
  for (const files of [['glass.woff2'], ['material.woff2', 'material-latin.woff2'], ['c64.woff2'], ['crayon.woff2'], ['crayon.bin']]) { // 글꼴마다 따로 본다
    const all = new Set(files.flatMap((f) => [...inside(f), ...(f === 'crayon.bin' ? [' ', ...MARKS] : [])])), lost = letters.filter((c) => !all.has(c));
    if (lost.length) { console.log(`${files[0]}에 없는 글자: ${lost.join('')} (bun tests/${files[0] === 'crayon.bin' ? 'strokes' : 'font'}.js로 다시 만드십시오)`); fail++; }
  }
  const zip = (f) => require('zlib').brotliCompressSync(fs.readFileSync(at(f)), { params: { [require('zlib').constants.BROTLI_PARAM_QUALITY]: 4 } }).length;
  const src = fs.readFileSync(at('js/app/theme.js'), 'utf8'), flat = (f) => fs.statSync(at('js/theme/' + f)).size;
  const size = (what, bytes, said) => { const kb = bytes / 1024; if (!(Math.abs(kb - said) <= 1.5)) { console.log(`${what}의 크기는 ${kb.toFixed(1)}KB인데 ${said}KB라고 적혀 있습니다 (js/app/theme.js)`); fail++; } };
  size('테마 공통 파일', zip('js/theme/theme.js') + zip('js/theme/scale.js') + zip('js/theme/theme.css') + flat('noise.bin'), +(/SHARED = (\d+)/.exec(src) || [])[1]);
  size('판의 조각 파일', zip('js/theme/pieces.js'), +(/BITS = (\d+)/.exec(src) || [])[1]);
  const kinds = [...src.matchAll(/^  (\w+): \{ title: '([^']+)'.*kb: (\d+) \}/gm)];
  for (const [, name, title, kb] of kinds) size(title + ' 테마', fs.readdirSync(at('js/theme')).filter((f) => f.startsWith(name)).reduce((sum, f) => sum + (f.endsWith('.woff2') ? flat(f) : zip('js/theme/' + f)), 0), +kb);
  // 미리 받는 목록(parts)에 빠진 파일이 있으면 그 파일만 뒤늦게 받느라 켜기가 늦어진다. 일꾼의 파일은 미리 받을 수 없어 뺀다
  for (const [line, name, title] of kinds) {
    const said = [...(/parts: \[([^\]]*)\]/.exec(line)?.[1] || '').matchAll(/'([^']+)'/g)].map((m) => m[1]).sort().join(), real = fs.readdirSync(at('js/theme')).filter((f) => f.startsWith(name) && ![name + '.js', name + '.css', 'crayon-paper.js'].includes(f)).sort().join();
    if (said !== real) { console.log(`${title} 테마가 미리 받을 파일은 ${real || '없음'}인데 ${said || '없음'}이라고 적혀 있습니다 (js/app/theme.js의 parts)`); fail++; }
  }
  if (!kinds.length) { console.log('js/app/theme.js에서 테마 목록을 읽지 못했습니다'); fail++; }
  // 엔진(theme.js의 pass)은 값을 이름으로만 셰이더에 넘긴다: 한 테마의 그림과 다른 곳의 숫자가 이름이 같으면 그림 자리에 숫자가 들어가 그 테마가 그려지지 않는다 (c64는 엔진을 쓰지 않는다)
  const pictures = new Map();
  for (const f of fs.readdirSync(at('js/theme')).filter((n) => n.endsWith('.js') && n !== 'c64.js')) for (const [, type, names] of fs.readFileSync(at('js/theme/' + f), 'utf8').matchAll(/uniform (?:highp |mediump )?(\w+) ([^;`]+);/g)) for (const name of names.split(',').map((n) => n.replace(/\[.*/, '').trim())) {
    const picture = type === 'sampler2D', was = pictures.get(name);
    if (was && was[0] !== picture) { console.log(`셰이더의 값 ${name}이 ${was[1]}과 ${f}에서 하나는 그림, 하나는 숫자입니다`); fail++; } else pictures.set(name, [picture, f]);
  }
}
if (PZ.puzzles.length !== PZ.catalog.length) { console.log('목록에 없는 퍼즐이 있습니다'); fail++; }
// 판 번호 표(js/seeds/<id>.js): 퍼즐·단계마다 서로 다른 씨앗 PZ.BOARDS개, 그리고 판 1~3번이 표를 만들 때와 같은지
// (생성기를 고쳐 판이 바뀌면 고른 판의 난이도가 더는 맞지 않으므로 bun tests/seeds.js로 다시 골라야 한다)
if (!PZ.SEEDS) { console.log('js/seeds/(판 번호 표)가 없습니다'); fail++; }
else for (const p of PZ.puzzles) for (const d of ['easy', 'normal', 'hard']) {
  const t = PZ.SEEDS[p.id] && PZ.SEEDS[p.id][d];
  if (!t) { console.log(`판 번호 표에 없습니다: ${p.id} ${d}`); fail++; continue; }
  const list = PZ.range(PZ.BOARDS).map((i) => PZ.seedOf(p.id, d, i + 1));
  if (Math.floor((t.length * 6) / PZ.BOARDS) < 12 || new Set(list).size !== PZ.BOARDS) { console.log(`판 번호 표의 씨앗 수가 ${PZ.BOARDS}개가 아닙니다: ${p.id} ${d}`); fail++; continue; }
  const s = list.slice(0, 3).map((seed) => JSON.stringify(p.generate(d, PZ.rng(seed)))).join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  if ((h >>> 0).toString(36) !== PZ.SEEDS_PRINT[p.id][d]) { console.log(`판이 표를 만들 때와 다릅니다 (생성기가 바뀜): ${p.id} ${d}. bun tests/seeds.js로 다시 고르십시오`); fail++; }
}
// 수 세기(PZ.steps): 바로 앞 수를 되돌리면 하나 줄고, 하나만 기억한다
{
  const s = PZ.steps();
  let at = 'A';
  const seen = [...'BACBAB'].map((to) => { s.add(at); at = to; s.cancel(at); return s.history.length; }); // A→B 1, →A 0(취소), →C 1, →B 2, →A 3, →B 2(취소)
  if (seen.join() !== '1,0,1,2,3,2') { console.log('수 세기(PZ.steps)가 다릅니다: ' + seen); fail++; }
}
// CSS는 모두 레이어 안에 있고(style.css 첫머리), 판의 규칙은 .board 안에만, 창의 규칙은 dialog에만 걸린다
{
  const { blocks, split } = require('./critical.js'), names = new Set(), bad = (/** @type {string} */ m) => { console.log(m); fail++; };
  /** 규칙마다 부른다 @param {string} css @param {(layer: string, sel: string) => void} fn @param {string} file */
  const each = (css, fn, file, layer = '') => {
    for (const { head, body } of blocks(css)) {
      if (body === null || /^@(keyframes|font-face|property)/.test(head)) continue;
      if (/^@layer/.test(head)) each(body, fn, file, head.slice(7));
      else if (!layer) bad(`${file}: 레이어 밖의 규칙 ${head}`);
      else if (head[0] === '@') each(body, fn, file, layer);
      else for (const sel of split(head, ',')) fn(layer, sel);
    }
  };
  const read = (/** @type {string} */ f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const inBoard = /^(:where\(\.board\)|\.board\b)[^,]* /, files = ['style.css', ...fs.readdirSync(path.join(__dirname, '../js/theme')).filter((n) => n.endsWith('.css')).map((n) => 'js/theme/' + n)];
  each(read('style.css'), (layer, sel) => {
    if (layer !== 'board') return;
    if (!inBoard.test(sel)) bad(`style.css: 판 밖까지 걸리는 판의 규칙 ${sel}`);
    for (const m of sel.replace(/^\S+ /, '').matchAll(/(?:^| )\.([\w-]+)/g)) names.add(m[1]);
  }, 'style.css');
  for (const f of files) each(read(f), (layer, sel) => {
    if (f !== 'style.css' && layer !== 'theme') bad(`${f}: theme 레이어가 아닌 규칙 ${sel}`);
    if (/\.(sheet|done)(?![\w-]|:where\(dialog\))/.test(sel.replace(/dialog\.\w+/g, ''))) bad(`${f}: 창이 아닌 것에도 걸리는 창의 규칙 ${sel}`);
    if (layer !== 'board' && !/\.board\b|#board\b/.test(sel)) for (const m of sel.matchAll(/(?:^|[ (])\.([\w-]+)/g)) if (names.has(m[1])) bad(`${f}: 판 밖까지 걸리는 판의 규칙 ${sel}`);
  }, f);
}
// 판이 그리는 요소의 클래스가 화면 요소(index.html)의 것과 같으면 그 모양이 판에도 입혀진다 (다 푼 관에 완료 창의 테두리가 둘러진 적이 있다)
{
  const ui = new Set([...fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(' ')));
  for (const f of fs.readdirSync(path.join(__dirname, '../js')).filter((n) => n.endsWith('.js') && n !== 'boot.js')) for (const line of fs.readFileSync(path.join(__dirname, '../js', f), 'utf8').split('\n')) {
    if (!/class: |cls = |'class'|classList/.test(line)) continue;
    const same = [...line.matchAll(/'([^']*)'/g)].flatMap((m) => m[1].split(' ')).filter((w) => ui.has(w) && w !== 'visually-hidden');
    if (same.length) { console.log(`js/${f}: 화면 요소와 이름이 같은 클래스 ${same.join(', ')}`); fail++; }
  }
}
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
      // 실제로 나가는 스테이지들을 앱처럼 만든다 (표의 씨앗은 답 수를 어림으로: PZ.build)
      const n = 1 + ((i * 331) % PZ.BOARDS), st = PZ.stage(p.id, d, n);
      t = Date.now();
      const q = PZ.build(p, d, st);
      const dt = Date.now() - t;
      // 어림으로 만든 판은 끝까지 세어 만든 판과 같아야 한다 (tests/seeds.js가 그런 씨앗만 골랐으므로)
      if (JSON.stringify(q) !== JSON.stringify(p.generate(d, PZ.rng(st.seed)))) { fail++; console.log(`  ${d} 스테이지 ${n}: 어림으로 만든 판이 끝까지 세어 만든 판과 다릅니다`); }
      if (p.valid && !p.valid(q)) { fail++; console.log(`  ${d} 스테이지 ${n}: 문제가 지켜야 할 조건(valid)에 어긋납니다`); }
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
