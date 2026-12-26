// 테마의 글꼴(js/theme/*.woff2)을 만든다: bun tests/font.js <원본 글꼴 폴더> <subset-font를 깔아 둔 폴더>
// 사이트가 쓰는 글자만 잘라 담는다. 글이 바뀌거나 원본 글꼴에 없어 빠진 글자는 tests/check.js가 완성된 파일을 읽어(inside) 알린다. 원본에 없는 기호는 여기서 그려 넣는다(PIXELS, 크레용은 crayon-draw.js의 MARKS).
// 원본 (모두 SIL OFL 1.1). 원본 폴더에 이 이름으로 둔다. 고친 글꼴에 원래 이름(예약된 이름이나 상표)을 쓰지 않게 바꾼다
// 끝에 파일 이름(crayon.woff2)을 더하면 그것만 만든다
//   PretendardVariable.woff2  유리: Pretendard v1.3.9 → Simsim Sans      https://github.com/orioncactus/pretendard
//   GoogleSansFlex.ttf        머티리얼의 로마자와 숫자 → Simsim Sans Flex   https://github.com/google/fonts/tree/main/ofl/googlesansflex
//   NotoSansKR.ttf            머티리얼의 한글과 기호                       https://github.com/google/fonts/tree/main/ofl/notosanskr
//   Gaegu-Bold.ttf            크레용: Gaegu → Simsim Hand (폭만 남긴다. 모양은 tests/strokes.js)  https://github.com/google/fonts/tree/main/ofl/gaegu
//   HakgyoansimDoldam.ttf     크레용의 한글: 학교안심 돌담 (KERIS)            https://www.sandollcloud.com/free-font/18148/Hakgyoansim-Doldam
//   HakgyoansimNadeuri.ttf    크레용의 한글: 학교안심 나들이 (KERIS)          https://www.sandollcloud.com/free-font/21057/Hakgyoansim-Nadeuri
//   KCCDodamdodam.ttf         크레용의 한글: KCC도담도담체                   https://gongu.copyright.or.kr/gongu/wrt/wrt/view.do?wrtSn=13209184&menuNo=200023
//   GamjaFlower.ttf           크레용의 한글: Gamja Flower                 https://github.com/google/fonts/tree/main/ofl/gamjaflower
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

/** 글자표(cmap)를 읽는다: 글자 → 글리프 번호. 번호가 0이면 없는 글자다 @param {Buffer} b @returns {Map<number, number>} */
const mapOf = (b) => {
  const map = new Map(), at = (i) => b.readUInt16BE(i);
  for (let k = 0; k < at(2); k++) {
    const s = b.readUInt32BE(8 + 8 * k);
    if (at(s) === 4) { const n = at(s + 6) / 2; for (let i = 0; i < n; i++) { const from = at(s + 16 + 2 * n + 2 * i), d = at(s + 16 + 4 * n + 2 * i), o = s + 16 + 6 * n + 2 * i, r = at(o); for (let c = from; c <= at(s + 14 + 2 * i) && c < 65535; c++) { const g = r ? at(o + r + 2 * (c - from)) : c; if (!r || g) if ((g + d) & 65535) map.set(c, (g + d) & 65535); } } }
    else if (at(s) === 12) for (let i = 0; i < b.readUInt32BE(s + 12); i++) { const o = s + 16 + 12 * i; for (let c = b.readUInt32BE(o), g = b.readUInt32BE(o + 8); c <= b.readUInt32BE(o + 4); c++, g++) if (g) map.set(c, g); }
  }
  return map;
};
/** 완성된 파일에 정말 들어 있는 글자. 만들 때 달라고 한 글자가 아니라 파일을 읽는다: 원본 글꼴에 없는 글자는 조용히 빠진다 @returns {Set<string>} */
exports.inside = (file) => {
  const b = fs.readFileSync(path.join(root, 'js/theme', file));
  if (file.endsWith('.bin')) return new Set(require('./strokes.js').parts(b).keys());
  let p = 48, off = 0, from = -1, size = 0; const long = () => { let v = 0, c; do { c = b[p++]; v = v * 128 + (c & 127); } while (c & 128); return v; }; // woff2의 표 목록 (https://www.w3.org/TR/WOFF2/)
  for (let i = b.readUInt16BE(12); i--;) { const f = b[p++], tag = f & 63, kind = f >> 6; if (tag === 63) p += 4; let n = long(); if (tag === 10 || tag === 11 ? kind !== 3 : kind) n = long(); if (tag === 0) { from = off; size = n; } off += n; } // 10: glyf, 11: loca
  const all = require('zlib').brotliDecompressSync(b.subarray(p, p + b.readUInt32BE(20)));
  return new Set([...mapOf(all.subarray(from, from + size)).keys()].map((c) => String.fromCodePoint(c)));
};

/** 글꼴을 표로 나누고, 고친 표를 다시 묶는다 */
const split = (font) => { const table = /** @type {Record<string, Buffer>} */ ({}); for (let i = 0, n = font.readUInt16BE(4); i < n; i++) { const at = 12 + 16 * i, o = font.readUInt32BE(at + 8); table[font.toString('latin1', at, at + 4)] = Buffer.from(font.subarray(o, o + font.readUInt32BE(at + 12))); } return table; };
const join = (table, kind) => {
  const tags = Object.keys(table).sort(), dir = Buffer.alloc(12 + 16 * tags.length), e = Math.floor(Math.log2(tags.length)); dir.writeUInt32BE(kind, 0); [tags.length, 16 * 2 ** e, e, 16 * tags.length - 16 * 2 ** e].forEach((v, i) => dir.writeUInt16BE(v, 4 + 2 * i));
  const sum = (b) => { let v = 0; for (let i = 0; i < b.length; i += 4) v = (v + b.readUInt32BE(i)) >>> 0; return v; }, bodies = []; let off = dir.length, head = 0; table.head.writeUInt32BE(0, 8);
  tags.forEach((t, i) => { const b = Buffer.concat([table[t], Buffer.alloc(-table[t].length & 3)]), o = 12 + 16 * i; if (t === 'head') head = off; dir.write(t, o, 'latin1'); dir.writeUInt32BE(sum(b), o + 4); dir.writeUInt32BE(off, o + 8); dir.writeUInt32BE(table[t].length, o + 12); off += b.length; bodies.push(b); });
  const all = Buffer.concat([dir, ...bodies]); all.writeUInt32BE((0xb1b0afba - sum(all)) >>> 0, head + 8); return all;
};
const words = (...v) => { const b = Buffer.alloc(v.length * 2); v.forEach((x, i) => b.writeUInt16BE(x & 65535, i * 2)); return b; };
/** 원본에 없는 글자를 더한다. marks: 글자 → { wide: 폭, boxes: 네모들 [왼쪽, 아래, 오른쪽, 위] } 또는 모양을 빌릴 글자 @param {Buffer} font @param {Record<string, string | { wide: number, boxes: number[][] }>} marks */
const grow = (font, marks) => {
  const table = split(font), map = mapOf(table.cmap), glyphs = [table.glyf], wide = []; let count = table.maxp.readUInt16BE(4), end = table.glyf.length; const long = table.head.readInt16BE(50), wides = table.hhea.readUInt16BE(34);
  const loca = Array.from({ length: count + 1 }, (_, i) => (long ? table.loca.readUInt32BE(4 * i) : 2 * table.loca.readUInt16BE(2 * i)));
  for (let g = 0; g < count; g++) wide.push(table.hmtx.readUInt16BE(4 * Math.min(g, wides - 1)), g < wides ? table.hmtx.readUInt16BE(4 * g + 2) : table.hmtx.readUInt16BE(4 * wides + 2 * (g - wides)));
  for (const [c, m] of Object.entries(marks)) {
    const code = c.charCodeAt(0); if (map.has(code)) continue; if (typeof m === 'string') { map.set(code, /** @type {number} */ (map.get(m.charCodeAt(0)))); continue; }
    const pts = m.boxes.flatMap(([a, b, x, y]) => [[a, b], [a, y], [x, y], [x, b]]), step = (k) => words(...pts.map((p, i) => p[k] - (i ? pts[i - 1][k] : 0))), side = (k, f) => f(...m.boxes.map((b) => b[k])), left = m.boxes.length ? side(0, Math.min) : 0;
    let g = m.boxes.length ? Buffer.concat([words(m.boxes.length, left, side(1, Math.min), side(2, Math.max), side(3, Math.max), ...m.boxes.map((_, i) => i * 4 + 3), 0), Buffer.alloc(pts.length, 1), step(0), step(1)]) : Buffer.alloc(0); g = Buffer.concat([g, Buffer.alloc(-g.length & 3)]);
    if (end & 3) { const pad = Buffer.alloc(-end & 3); glyphs.push(pad); end += pad.length; loca[count] = end; } glyphs.push(g); end += g.length; loca.push(end); wide.push(m.wide, left); map.set(code, count++);
  }
  table.glyf = Buffer.concat(glyphs); table.loca = Buffer.alloc(loca.length * 4); loca.forEach((v, i) => table.loca.writeUInt32BE(v, 4 * i)); table.head.writeInt16BE(1, 50); table.hmtx = words(...wide); table.hhea.writeUInt16BE(count, 34); table.maxp.writeUInt16BE(count, 4);
  table.maxp.writeUInt16BE(Math.max(table.maxp.readUInt16BE(6), 4 * 16), 6); table.maxp.writeUInt16BE(Math.max(table.maxp.readUInt16BE(8), 16), 8); table.post = Buffer.concat([Buffer.from([0, 3, 0, 0]), table.post.subarray(4, 32)]); // 글리프의 이름은 쓰지 않는다
  const runs = []; for (const [c, g] of [...map].filter(([c]) => c < 65535).sort((a, b) => a[0] - b[0])) { const l = runs[runs.length - 1]; if (l && l[1] === c - 1 && l[2] === ((g - c) & 65535)) l[1] = c; else runs.push([c, c, (g - c) & 65535]); } runs.push([65535, 65535, 1]);
  const n = runs.length, e = Math.floor(Math.log2(n)), sub = words(4, 16 + 8 * n, 0, 2 * n, 2 * 2 ** e, e, 2 * n - 2 * 2 ** e, ...runs.map((r) => r[1]), 0, ...runs.map((r) => r[0]), ...runs.map((r) => r[2]), ...runs.map(() => 0)); table.cmap = Buffer.concat([words(0, 1, 3, 1, 0, 12), sub]);
  return join(table, font.readUInt32BE(0));
};
/** Neo둥근모에 없는 기호. 한 점이 64이고 글자 '0'처럼 밑줄 위 열 점 안에 그린다. 굵기는 두 점 */
const PIXELS = /** @type {[string, number, string[]][]} */ ([ // 글자, 폭(점), 위에서부터의 줄
  ['‹', 8, ['', '.....##', '....##', '...##', '..##', '...##', '....##', '.....##', '']], ['›', 8, ['', '.##', '..##', '...##', '....##', '...##', '..##', '.##', '']],
  ['→', 12, ['......#', '......##', '......###', '......####', '.##########', '.##########', '......####', '......###', '......##', '......#']], ['←', 12, ['.....#', '....##', '...###', '..####', '.##########', '.##########', '..####', '...###', '....##', '.....#']],
  ['↑', 12, ['.....##', '....####', '...######', '..########', '.##########', '.....##', '.....##', '.....##', '.....##', '.....##']], ['↓', 12, ['.....##', '.....##', '.....##', '.....##', '.....##', '.##########', '..########', '...######', '....####', '.....##']],
  ['✓', 12, ['', '.........##', '........##', '.......##', '.##...##', '..##.##', '...###', '....#', '', '']], ['✕', 10, ['', '.##....##', '..##..##', '...####', '....##', '...####', '..##..##', '.##....##', '', '']],
]);
const pixels = () => Object.fromEntries([['−', { wide: 512, boxes: [[64, 256, 448, 320]] }], ...PIXELS.map(([c, wide, rows]) => [c, { wide: wide * 64, boxes: rows.flatMap((row, r) => [...row.matchAll(/#+/g)].map((m) => [m.index * 64, (9 - r) * 64, (m.index + m[0].length) * 64, (10 - r) * 64])) }])]);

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

/** 크레용: 글자는 획(tests/strokes.js)으로 긋고 글꼴은 줄을 나누고 자리를 잴 때만 쓴다. 그래서 글자의 폭만 남기고 모양은 비운다 */
const hollow = (font, widths = {}) => {
  const table = split(font), count = table.maxp.readUInt16BE(4), wides = table.hhea.readUInt16BE(34); // 빈 표는 브라우저가 받지 않으므로 첫 글자(없는 글자)에만 점 셋을 둔다
  const one = Buffer.from([0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 2, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0]); table.glyf = one; table.loca = Buffer.alloc(4 * (count + 1)); for (let i = 1; i <= count; i++) table.loca.writeUInt32BE(one.length, 4 * i); table.head.writeInt16BE(1, 50);
  for (let g = 0; g < count; g++) table.hmtx.writeInt16BE(0, g < wides ? 4 * g + 2 : 4 * wides + 2 * (g - wides));
  const map = mapOf(table.cmap); for (const [c, w] of Object.entries(widths)) table.hmtx.writeUInt16BE(Math.round(w * table.head.readUInt16BE(18)), 4 * /** @type {number} */ (map.get(c.charCodeAt(0)))); // 한글의 폭은 섞은 네 글꼴의 것 (tests/hand.js)
  for (const k of Object.keys(table)) if (!['OS/2', 'cmap', 'glyf', 'head', 'hhea', 'hmtx', 'loca', 'maxp', 'name', 'post'].includes(k)) delete table[k];
  return join(table, font.readUInt32BE(0));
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
  const [src, tools, only] = process.argv.slice(2), need = (m) => require(require.resolve(m, { paths: [tools] }));
  const letters = exports.letters();
  const wght = { min: 400, max: 900 }, own = (c) => c <= '~' || '©°·×–‘’…−'.includes(c), latin = letters.filter(own), rest = letters.filter((c) => !own(c)); // 문장부호도 로마자 쪽 것을 쓴다: 한글 글꼴의 가운뎃점과 줄임표는 자리가 넓다 (material.css의 unicode-range와 같게)
  for (const [from, to, text, variationAxes, names] of /** @type {[string, string, string[], any, string[][]][]} */ ([
    ['PretendardVariable.woff2', 'glass.woff2', letters, { wght }, [['Pretendard', 'SimsimSans']]],
    ['GoogleSansFlex.ttf', 'material-latin.woff2', latin, { wght, ROND: { min: 0, max: 100 }, opsz: 18, slnt: 0, wdth: 100 }, [['Google Sans Flex', 'Simsim Sans Flex'], ['GoogleSansFlex', 'SimsimSansFlex']]],
    ['NotoSansKR.ttf', 'material.woff2', [...rest, '×'], { wght }, []],
    ['Gaegu-Bold.ttf', 'crayon.woff2', letters, undefined, [['Gaegu', 'Simsi']]],
    ['neodgm.ttf', 'c64.woff2', letters, undefined, [['NeoDunggeunmo', 'SimsimPixel64'], ['Neo둥근모', 'Simsim']]],
  ])) {
    if (only && to !== only) continue;
    const cut = Buffer.from(await need('subset-font')(fs.readFileSync(path.join(src, from)), text.join(''), { targetFormat: 'truetype', variationAxes }));
    for (const [x, y] of names) rename(cut, x, y);
    const em = split(cut).head.readUInt16BE(18);
    const wide = Object.fromEntries(Object.entries(require('../js/theme/crayon-draw.js').MARKS).map(([c, all]) => [c, { wide: Math.round((Math.max(...all.flat().map((p) => p[0])) + .12) * em), boxes: [] }])); // 획으로 긋는 기호의 폭: 오른쪽 끝에서 글자 사이만큼 더
    const full = to === 'crayon.woff2' ? hollow(grow(cut, wide), require('./hand.js').widths(src, letters)) : to === 'c64.woff2' ? grow(cut, pixels()) : to === 'glass.woff2' || to === 'material.woff2' ? grow(cut, { '✕': '×' }) : cut; // 닫기 표는 곱하기 표의 모양을 빌린다
    const out = await need('fontverter').convert(full, 'woff2');
    fs.writeFileSync(path.join(root, 'js/theme', to), out);
    console.log(`${to}: 글자 ${text.length}개, ${out.length}바이트`);
  }
  if (!only) fs.writeFileSync(path.join(root, 'js/theme/c64-small.woff2'), await need('fontverter').convert(small(), 'woff2'));
})();
