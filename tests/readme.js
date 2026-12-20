// README.md의 퍼즐 표와 퍼즐 수(N종)를 퍼즐 목록(js/catalog.js)과 각 퍼즐의 난이도 설명(diffs)에서 만든다.
// bun tests/readme.js          README.md를 고쳐 쓴다 (bun run check가 맨 먼저 돌린다)
// bun tests/readme.js --check  고칠 것이 있으면 실패한다 (CI)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
const load = (f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
['common.js', 'entry.js', 'catalog.js'].forEach(load);
const PZ = ctx.PZ;
for (const c of PZ.catalog) load(c.file);

const cell = (s) => String(s).replace(/\|/g, '\\|');
const rows = PZ.catalog.map((c) => {
  const p = PZ.puzzles.find((x) => x.id === c.id);
  const d = (p && p.diffs) || {};
  return `| ${cell(c.title)} | ${cell(c.sub)} | ${['easy', 'normal', 'hard'].map((k) => cell(d[k] || '')).join(' | ')} |`;
});
const table = ['| 퍼즐 | 목표 | 쉬움 | 보통 | 어려움 |', '| --- | --- | --- | --- | --- |', ...rows].join('\n');

const file = path.join(root, 'README.md');
const old = fs.readFileSync(file, 'utf8');
const nl = old.includes('\r\n') ? '\r\n' : '\n';
const START = '<!-- 퍼즐 표: tests/readme.js가 js/catalog.js와 각 퍼즐의 diffs에서 만든다. 손으로 고치지 말 것 -->';
const END = '<!-- /퍼즐 표 -->';
let md = old.replace(/\r\n/g, '\n');
const a = md.indexOf(START), b = md.indexOf(END);
if (a < 0 || b < a) { console.error('README.md에 퍼즐 표 표시(' + START + ' … ' + END + ')가 없습니다'); process.exit(1); }
md = md.slice(0, a + START.length) + '\n' + table + '\n' + md.slice(b);
md = md.replace(/(\d+)종/g, `${PZ.catalog.length}종`); // "퍼즐 21종", "21종 모두"
const out = md.replace(/\n/g, nl);

if (out === old) console.log('README 그대로');
else if (process.argv.includes('--check')) { console.error('README.md가 퍼즐 목록과 다릅니다: bun tests/readme.js 로 고치십시오'); process.exit(1); }
else { fs.writeFileSync(file, out); console.log('README 고침'); }
