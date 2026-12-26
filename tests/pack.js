// 아이콘 파일이 가장 작게 압축되는 차례를 찾아 tests/order.json에 적는다: bun tests/pack.js [초] [씨앗] [처음 온도] [brotli의 무게]. 지금 차례에서 이어 찾으며, 같은 씨앗이라도 걸린 시간에 따라 결과가 조금 다르다
// 아이콘을 고친 뒤 크기가 2,048바이트를 넘으면 돌리고 bun run readme로 다시 만든다. 차례만 바꾸므로 그림은 그대로다.
const zlib = require('zlib'), fs = require('fs'), path = require('path');
const { layout } = require('./icons.js'), { render, free } = require('./sheet.js');
const c = zlib.constants;
// 배포 서버(Cloudflare)가 내는 zstd 크기와 2바이트 안쪽으로 같은 설정 (2026-12-23에 두 파일로 견줌)
const params = { [c.ZSTD_c_compressionLevel]: 3, [c.ZSTD_c_windowLog]: 21, [c.ZSTD_c_strategy]: 2, [c.ZSTD_c_minMatch]: 5, [c.ZSTD_c_hashLog]: 17, [c.ZSTD_c_chainLog]: 16 };
const zstd = (s) => zlib.zstdCompressSync(Buffer.from(s), { params }).length;
// bun의 brotli는 서버 것보다 100바이트쯤 작게 나온다. 견주는 데만 쓴다
const brotli = (s) => zlib.brotliCompressSync(Buffer.from(s), { params: { [c.BROTLI_PARAM_QUALITY]: 3 } }).length;

module.exports = { zstd };
if (require.main === module) {
  const [secs = 50, seed0 = 1, heat = 1.5, weight = 0, out = path.join(__dirname, 'order.json')] = process.argv.slice(2);
  let seed = +seed0 * 7919;
  const rnd = (n) => Math.floor((seed = seed * 16807 % 2147483647) / 2147483647 * n);
  const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
  const at = layout(css), score = () => { const s = render(at); return zstd(s) + (+weight && +weight * brotli(s)); };
  const save = () => ({ attrs: [...at.attrs], vars: at.vars.map((v) => v.name), icons: at.list.map(({ id, runs }) => [id, runs.map((r) => [r.was, ...r.bits.map((b) => b.was)])]) });
  let now = score(), best = now, kept = save(), kepts = render(at);
  const start = Date.now(), span = +secs * 1000;
  for (let n = 0; ; n++) {
    const left = 1 - (Date.now() - start) / span;
    if (left <= 0) { console.log(`${n}번, 잣대 ${best.toFixed(1)}, zstd ${zstd(kepts)}, brotli(어림) ${brotli(kepts)}`); break; }
    const icon = at.list[rnd(at.list.length)], run = icon.runs[rnd(icon.runs.length)], pick = rnd(100);
    /** @type {any[]} */
    const list = pick < 1 ? at.attrs : pick < 5 ? at.vars : pick < 15 ? at.list : pick < 30 ? icon.runs : run.bits;
    const i = rnd(list.length), j = rnd(list.length);
    if (i === j) continue;
    if (list === icon.runs) { const [a, b] = [Math.min(i, j), Math.max(i, j)]; if (!list.slice(a, b + 1).every((r) => r === list[i] || free(r, list[i]))) continue; }
    // 칸은 한 개나, 뒤쪽 한 도막을 통째로 옮긴다
    const many = list === run.bits && rnd(3) === 0 ? 1 + rnd(Math.min(4, list.length - Math.max(i, j))) : 1;
    const x = list.splice(i, many), to = Math.min(j, list.length);
    list.splice(to, 0, ...x);
    if (list === run.bits) run.text = undefined;
    const next = score();
    if (next <= now || rnd(1e6) / 1e6 < Math.exp((now - next) / (+heat * left * left + 0.05))) {
      now = next;
      if (now < best) { best = now; kept = save(); kepts = render(at); }
    } else { list.splice(to, many); list.splice(i, 0, ...x); if (list === run.bits) run.text = undefined; }
  }
  fs.writeFileSync(out, `{\n"attrs": ${JSON.stringify(kept.attrs)},\n"vars": ${JSON.stringify(kept.vars)},\n"icons": [\n${kept.icons.map((x) => JSON.stringify(x)).join(',\n')}\n]\n}\n`);
}
