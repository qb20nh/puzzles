// 테마의 글꼴(js/theme/*.woff2)을 만든다: bun tests/font.js <원본 글꼴 폴더> <subset-font를 깔아 둔 폴더>
// 사이트가 쓰는 글자만 잘라 담고, 담은 글자를 tests/font.json에 적는다. 글이 바뀌어 없는 글자가 생기면 tests/check.js가 알린다.
// 원본 (모두 SIL OFL 1.1). 원본 폴더에 이 이름으로 둔다. 고친 글꼴에 원래 이름(예약된 이름이나 상표)을 쓰지 않게 바꾼다
//   PretendardVariable.woff2  유리: Pretendard v1.3.9 → Simsim Sans      https://github.com/orioncactus/pretendard
//   GoogleSansFlex.ttf        머티리얼의 로마자와 숫자 → Simsim Sans Flex   https://github.com/google/fonts/tree/main/ofl/googlesansflex
//   NotoSansKR.ttf            머티리얼의 한글과 기호                       https://github.com/google/fonts/tree/main/ofl/notosanskr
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

if (require.main === module) (async () => {
  const [src, tools] = process.argv.slice(2), need = (m) => require(require.resolve(m, { paths: [tools] }));
  const letters = exports.letters();
  const wght = { min: 400, max: 900 }, own = (c) => c <= '~' || '©°·×–‘’…−'.includes(c), latin = letters.filter(own), rest = letters.filter((c) => !own(c)); // 문장부호도 로마자 쪽 것을 쓴다: 한글 글꼴의 가운뎃점과 줄임표는 자리가 넓다 (material.css의 unicode-range와 같게)
  for (const [from, to, text, variationAxes, names] of /** @type {[string, string, string[], any, string[][]][]} */ ([
    ['PretendardVariable.woff2', 'glass.woff2', letters, { wght }, [['Pretendard', 'SimsimSans']]],
    ['GoogleSansFlex.ttf', 'material-latin.woff2', latin, { wght, ROND: { min: 0, max: 100 }, opsz: 18, slnt: 0, wdth: 100 }, [['Google Sans Flex', 'Simsim Sans Flex'], ['GoogleSansFlex', 'SimsimSansFlex']]],
    ['NotoSansKR.ttf', 'material.woff2', rest, { wght }, []],
  ])) {
    const cut = Buffer.from(await need('subset-font')(fs.readFileSync(path.join(src, from)), text.join(''), { targetFormat: 'truetype', variationAxes }));
    for (const [x, y] of names) rename(cut, x, y);
    const out = await need('fontverter').convert(cut, 'woff2');
    fs.writeFileSync(path.join(root, 'js/theme', to), out);
    console.log(`${to}: 글자 ${text.length}개, ${out.length}바이트`);
  }
  fs.writeFileSync(path.join(__dirname, 'font.json'), JSON.stringify(letters.join('')) + '\n');
})();
