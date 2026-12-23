// 테마의 글꼴(js/theme/*.woff2)을 만든다: bun tests/font.js <원본 글꼴 폴더> <subset-font를 깔아 둔 폴더>
// 사이트가 쓰는 글자만 잘라 담고, 담은 글자를 tests/font.json에 적는다. 글이 바뀌어 없는 글자가 생기면 tests/check.js가 알린다.
// 원본 (모두 SIL OFL 1.1). 원본 폴더에 이 이름으로 둔다. 고친 글꼴에 원래 이름(예약된 이름이나 상표)을 쓰지 않게 바꾼다
//   PretendardVariable.woff2  유리: Pretendard v1.3.9 → Simsim Sans      https://github.com/orioncactus/pretendard
//   GoogleSansFlex.ttf        머티리얼의 로마자와 숫자 → Simsim Sans Flex   https://github.com/google/fonts/tree/main/ofl/googlesansflex
//   NotoSansKR.ttf            머티리얼의 한글과 기호                       https://github.com/google/fonts/tree/main/ofl/notosanskr
//   neodgm.ttf                코모도어 64: Neo둥근모 v1.601 → Simsim Pixel   https://github.com/neodgm/neodgm
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');

/** 사이트의 글에 나오는 글자 (주석은 뺀다) */
exports.letters = () => {
  const js = (dir) => fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.js')).map((f) => dir + '/' + f), all = new Set();
  for (let c = 32; c < 127; c++) all.add(String.fromCharCode(c));
  for (const f of ['index.html', ...js('js'), ...js('js/app')]) {
    const text = fs.readFileSync(path.join(root, f), 'utf8').replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/ .*$/gm, '');
    for (const c of text) if (c > '~') all.add(c);
  }
  return [...all].sort();
};

/** 글꼴 안의 이름을 바꾼다. 저작권(0)과 사용권(13) 글은 그대로 둔다 */
const rename = (font, from, to) => {
  const at = [...Array(font.readUInt16BE(4)).keys()].map((i) => 12 + 16 * i).find((i) => font.toString('latin1', i, i + 4) === 'name');
  const name = font.readUInt32BE(at + 8), text = name + font.readUInt16BE(name + 4), keep = [];
  const rows = [...Array(font.readUInt16BE(name + 2)).keys()].map((i) => name + 6 + 12 * i).map((i) => ({ id: font.readUInt16BE(i + 6), wide: font.readUInt16BE(i) !== 1, from: text + font.readUInt16BE(i + 10), size: font.readUInt16BE(i + 8) }));
  for (const r of rows) if (r.id === 0 || r.id === 13) keep.push([r.from, r.from + r.size]);
  for (const r of rows) if (r.id !== 0 && r.id !== 13) for (const enc of [r.wide ? 'utf16le' : 'latin1']) {
    const code = (s) => { const b = Buffer.from(s, enc); return r.wide ? b.swap16() : b; }, a = code(from), b = code(to);
    for (let i = font.indexOf(a, r.from); i >= 0 && i < r.from + r.size; i = font.indexOf(a, i + 1)) if (!keep.some(([x, y]) => i >= x && i < y)) b.copy(font, i);
  }
  return font;
};

/** 코모도어 64의 작은 숫자(js/theme/c64-small.woff2): 폭 4점, 높이 7점. 좁은 칸의 단서에 쓴다. 우리가 그린 것이라 원본이 없다. 글자 크기 16px에서 점 하나가 1px이다 */
const SMALL = ['6999996', '2622227', '691248f', 'e11611e', '26aaf22', 'f8e1196', '688e996', 'f112244', '6996996', '6997116'].map((d) => [...d].map((h) => parseInt(h, 16)));
const small = () => {
  const D = 64, be = (...v) => Buffer.concat(v.map(([n, x]) => { const b = Buffer.alloc(n); if (n === 4) b.writeUInt32BE(x >>> 0); else if (n === 2) b.writeUInt16BE(x & 0xffff); else b.writeUInt8(x & 255); return b; }));
  const w = (...v) => be(...v.map((x) => /** @type {[number, number]} */ ([2, x]))), l = (...v) => be(...v.map((x) => /** @type {[number, number]} */ ([4, x])));
  const glyph = (rows) => { // 가로로 이어진 점마다 네모 하나
    const box = [];
    rows.forEach((bits, r) => { for (let c = 0; c < 4; c++) if (bits & (8 >> c)) { let e = c; while (e < 4 && bits & (8 >> e)) e++; box.push([c * D, (6 - r) * D, e * D, (7 - r) * D]); c = e; } });
    const pts = box.flatMap(([a, b, c, d]) => [[a, b], [a, d], [c, d], [c, b]]), step = (k) => w(...pts.map((p, i) => p[k] - (i ? pts[i - 1][k] : 0)));
    const g = Buffer.concat([w(box.length, Math.min(...box.map((b) => b[0])), 0, Math.max(...box.map((b) => b[2])), 7 * D, ...box.map((_, i) => i * 4 + 3), 0), Buffer.alloc(pts.length, 1), step(0), step(1)]);
    return Buffer.concat([g, Buffer.alloc(-g.length & 3)]);
  };
  const glyphs = [Buffer.alloc(0), ...SMALL.map(glyph)], at = [0]; for (const g of glyphs) at.push(at[at.length - 1] + g.length);
  const names = [[1, 'Simsim Pixel Small'], [2, 'Regular'], [4, 'Simsim Pixel Small'], [6, 'SimsimPixelSmall']].map(([id, t]) => [id, Buffer.from(String(t), 'utf16le').swap16()]); let off = 0;
  const name = Buffer.concat([w(0, names.length, 6 + 12 * names.length), ...names.map(([id, b]) => { const row = w(3, 1, 0x409, id, b.length, off); off += b.length; return row; }), ...names.map(([, b]) => b)]);
  const cmap = Buffer.concat([w(0, 1, 3, 1), l(12), w(4, 32, 0, 4, 4, 1, 0, 57, 0xffff, 0, 48, 0xffff, 1 - 48, 1, 0, 0)]);
  const os2 = Buffer.concat([w(4, 5 * D, 400, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0), Buffer.alloc(10), l(1, 0, 0, 0), Buffer.from('SIMS'), w(0x40, 48, 57, 7 * D, 0, 0, 7 * D, 0), l(1, 0), w(7 * D, 7 * D, 0, 32, 1)]);
  const tables = Object.entries({
    'OS/2': os2, cmap, glyf: Buffer.concat(glyphs), head: Buffer.concat([l(0x10000, 0x10000, 0, 0x5f0f3cf5), w(3, 16 * D), Buffer.alloc(16), w(0, 0, 4 * D, 7 * D, 0, 8, 2, 1, 0)]),
    hhea: Buffer.concat([l(0x10000), w(7 * D, 0, 0, 5 * D, 0, 0, 4 * D, 1, 0, 0, 0, 0, 0, 0, 0, 1)]), hmtx: w(5 * D, 0, ...Array(10).fill(0)), loca: l(...at),
    maxp: Buffer.concat([l(0x10000), w(11, 64, 16, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]), name, post: l(0x30000, 0, 0, 0, 0, 0, 0, 0),
  });
  const pad = (b) => Buffer.concat([b, Buffer.alloc(-b.length & 3)]), sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + b.readUInt32BE(i)) >>> 0; return s; };
  let from = 12 + 16 * tables.length; const heads = [], bodies = [];
  for (const [tag, b] of tables) { const p = pad(b); heads.push(Buffer.from(tag), l(sum(p), from, b.length)); bodies.push(p); from += p.length; }
  const font = Buffer.concat([l(0x10000), w(tables.length, 128, 3, tables.length * 16 - 128), ...heads, ...bodies]);
  font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, font.indexOf(l(0x5f0f3cf5)) - 4);
  return font;
};

if (require.main === module) (async () => {
  const [src, tools] = process.argv.slice(2), need = (m) => require(require.resolve(m, { paths: [tools] }));
  const letters = exports.letters();
  const wght = { min: 400, max: 900 }, own = (c) => c <= '~' || '©°·×–‘’…−'.includes(c), latin = letters.filter(own), rest = letters.filter((c) => !own(c)); // 문장부호도 로마자 쪽 것을 쓴다: 한글 글꼴의 가운뎃점과 줄임표는 자리가 넓다 (material.css의 unicode-range와 같게)
  for (const [from, to, text, variationAxes, names] of /** @type {[string, string, string[], any, string[][]][]} */ ([
    ['PretendardVariable.woff2', 'glass.woff2', letters, { wght }, [['Pretendard', 'SimsimSans']]],
    ['GoogleSansFlex.ttf', 'material-latin.woff2', latin, { wght, ROND: { min: 0, max: 100 }, opsz: 18, slnt: 0, wdth: 100 }, [['Google Sans Flex', 'Simsim Sans Flex'], ['GoogleSansFlex', 'SimsimSansFlex']]],
    ['NotoSansKR.ttf', 'material.woff2', rest, { wght }, []],
    ['neodgm.ttf', 'c64.woff2', letters, undefined, [['NeoDunggeunmo', 'SimsimPixel64'], ['Neo둥근모', 'Simsim']]],
  ])) {
    const cut = Buffer.from(await need('subset-font')(fs.readFileSync(path.join(src, from)), text.join(''), { targetFormat: 'truetype', variationAxes }));
    for (const [x, y] of names) rename(cut, x, y);
    const out = await need('fontverter').convert(cut, 'woff2');
    fs.writeFileSync(path.join(root, 'js/theme', to), out);
    console.log(`${to}: 글자 ${text.length}개, ${out.length}바이트`);
  }
  fs.writeFileSync(path.join(root, 'js/theme/c64-small.woff2'), await need('fontverter').convert(small(), 'woff2'));
  fs.writeFileSync(path.join(__dirname, 'font.json'), JSON.stringify(letters.join('')) + '\n');
})();
