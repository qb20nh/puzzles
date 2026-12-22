// README.md의 퍼즐 표와 퍼즐 수(N종), index.html의 퍼즐 카드, 첫 화면 CSS(tests/critical.js), 첫 화면 스크립트(js/boot.js), 퍼즐 아이콘(icons/, tests/icons.js)을 퍼즐 목록(js/catalog.js)과 각 퍼즐의 난이도 설명(diffs)에서 만든다.
// bun tests/readme.js          README.md와 index.html을 고쳐 쓴다 (bun run check가 맨 먼저 돌린다)
// bun tests/readme.js --check  고칠 것이 있으면 실패한다 (CI)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { critical } = require('./critical.js');
const { icons } = require('./icons.js');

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

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cards = PZ.catalog.map((c) => `      <li><a class="card" href="#${esc(c.id)}/normal"><img class="cardicon" src="icons/${esc(c.id)}.svg" width="48" height="48" alt="" loading="lazy" decoding="async" fetchpriority="low"><h2 class="cardtitle">${esc(c.title)}</h2><span class="cardsub">${esc(c.sub)}</span></a></li>`).join('\n');

// 파일에서 시작 표시와 끝 표시 사이를 body로 바꾼다. 줄바꿈 방식은 그대로 둔다
function fill(name, START, END, body, more = (s) => s) {
  const file = path.join(root, name), old = fs.readFileSync(file, 'utf8');
  let s = old.replace(/\r\n/g, '\n');
  const a = s.indexOf(START), b = s.indexOf(END);
  if (a < 0 || b < a) { console.error(`${name}에 표시(${START} … ${END})가 없습니다`); process.exit(1); }
  s = more(s.slice(0, a + START.length) + '\n' + body + '\n' + s.slice(b));
  const out = old.includes('\r\n') ? s.replace(/\n/g, '\r\n') : s;
  if (out === old) console.log(name + ' 그대로');
  else if (process.argv.includes('--check')) { console.error(`${name}가 퍼즐 목록과 다릅니다: bun tests/readme.js 로 고치십시오`); process.exitCode = 1; }
  else { fs.writeFileSync(file, out); console.log(name + ' 고침'); }
}
// 퍼즐 아이콘: 목록에 없는 퍼즐의 것은 만들지 않고, 빠진 것이 있으면 멈춘다
const art = icons(fs.readFileSync(path.join(root, 'style.css'), 'utf8'));
fs.mkdirSync(path.join(root, 'icons'), { recursive: true });
let redrawn = 0;
for (const { id } of PZ.catalog) {
  if (!art[id]) { console.error('tests/icons.js에 아이콘이 없습니다: ' + id); process.exit(1); }
  const file = path.join(root, 'icons', id + '.svg'), old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
  if (old === art[id]) continue;
  redrawn++;
  if (!process.argv.includes('--check')) fs.writeFileSync(file, art[id]);
}
if (redrawn && process.argv.includes('--check')) { console.error(`아이콘 ${redrawn}개가 tests/icons.js와 다릅니다: bun tests/readme.js 로 고치십시오`); process.exitCode = 1; } else console.log(redrawn ? `아이콘 ${redrawn}개 고침` : '아이콘 그대로');
fill('README.md', '<!-- 퍼즐 표: tests/readme.js가 js/catalog.js와 각 퍼즐의 diffs에서 만든다. 손으로 고치지 말 것 -->', '<!-- /퍼즐 표 -->', table,
  (s) => s.replace(/(\d+)종/g, `${PZ.catalog.length}종`)); // "퍼즐 21종", "21종 모두"
fill('index.html', '<!-- 퍼즐 카드: tests/readme.js가 js/catalog.js에서 만든다. 손으로 고치지 말 것 -->', '      <!-- /퍼즐 카드 -->', cards, (s) => {
  const { css, hash } = critical(fs.readFileSync(path.join(root, 'style.css'), 'utf8'), s);
  const style = /<style>[^<]*<\/style>/, csp = /style-src 'self'( 'sha256-[^']*')?;/;
  if (!style.test(s) || !csp.test(s)) { console.error('index.html에 <style>이나 CSP의 style-src가 없습니다'); process.exit(1); }
  // 첫 화면 스크립트: 주석과 들여쓰기만 뺀다
  const boot = fs.readFileSync(path.join(dir, 'boot.js'), 'utf8').replace(/\r/g, '').split('\n').map((l) => l.replace(/(^|\s+)\/\/ .*$/, '').trim()).filter(Boolean).join('\n');
  const script = /<script>[\s\S]*?<\/script>/, csp2 = /script-src 'self'( 'sha256-[^']*')?;/;
  if (/<\/|<!--/.test(boot) || !script.test(s) || !csp2.test(s)) { console.error('js/boot.js를 index.html에 넣을 수 없습니다'); process.exit(1); }
  const sum = crypto.createHash('sha256').update(boot).digest('base64');
  return s.replace(style, () => `<style>${css}</style>`).replace(csp, () => `style-src 'self' '${hash}';`)
    .replace(script, () => `<script>${boot}</script>`).replace(csp2, () => `script-src 'self' 'sha256-${sum}';`);
});
