// 크레용 테마의 글자를 긋는 획(js/theme/crayon.bin)을 만든다: bun tests/strokes.js <원본 글꼴 폴더>
// 숫자와 기호는 Gaegu-Bold.ttf, 한글은 손글씨 글꼴 넷을 섞을 재료(tests/hand.js의 FONTS)다. 모두 SIL OFL 1.1 (받는 곳은 tests/font.js). Gaegu-Bold.ttf가 폴더에 없으면 숫자와 기호는 지금 파일의 것을 그대로 쓴다.
// 글꼴은 글자의 테두리만 담고 있다. 글자를 칠해 놓고 한 점 굵기가 될 때까지 깎아 가운데 획을 찾고, 이어지는 방향대로 이어 손으로 긋는 차례로 적는다.
// 적는 꼴 (읽는 곳은 crayon-draw.js의 unpack): deflate로 압축해 둔다. 배포 서버는 .bin을 압축하지 않고 보낸다. 압축이 잘되게 같은 종류끼리 모아 적는다. 점은 글자 크기의 1/160이 눈금이고, 획마다 (80, 80)에서 시작해 앞 점과의 차이로 적는다. y는 위에서 0이고 밑줄이 152다
//   숫자와 기호의 수(2바이트), 한글의 수(2) / 글자마다 [글자(2), 획 수(1)] / 획마다 점 수 / 모든 점의 x / 모든 점의 y / 한글의 점마다 섞을 것 여섯 줄
//   한글의 점은 네 글꼴의 평균이다. 여섯 줄은 앞의 세 글꼴이 평균에서 벗어난 만큼(x, y. 눈금 1/80)이고, 넷째 글꼴은 셋의 합을 뒤집은 것이다
const fs = require('fs'), path = require('path');
const E = 128, S = 160; // 칠해 볼 크기, 적는 단위

const open = (font) => {
  const tab = {}; for (let i = 0, n = font.readUInt16BE(4); i < n; i++) { const at = 12 + 16 * i; tab[font.toString('latin1', at, at + 4)] = font.readUInt32BE(at + 8); }
  const long = font.readUInt16BE(tab.head + 50), em = font.readUInt16BE(tab.head + 18), start = (i) => tab.glyf + (long ? font.readUInt32BE(tab.loca + 4 * i) : 2 * font.readUInt16BE(tab.loca + 2 * i));
  const subs = [...Array(font.readUInt16BE(tab.cmap + 2)).keys()].map((i) => tab.cmap + font.readUInt32BE(tab.cmap + 8 + 8 * i)), sub = subs.find((s) => font.readUInt16BE(s) === 4);
  const glyphOf = (c) => {
    const n = font.readUInt16BE(sub + 6) / 2;
    for (let i = 0; i < n; i++) if (font.readUInt16BE(sub + 14 + 2 * i) >= c) {
      const from = font.readUInt16BE(sub + 16 + 2 * n + 2 * i), d = font.readUInt16BE(sub + 16 + 4 * n + 2 * i), at = sub + 16 + 6 * n + 2 * i, r = font.readUInt16BE(at); if (c < from) return 0;
      if (!r) return (c + d) & 65535; const g = font.readUInt16BE(at + r + 2 * (c - from)); return g && (g + d) & 65535;
    }
    return 0;
  };
  /** 글자의 테두리들 (점의 목록, 글꼴 단위) */
  const lines = (g, dx = 0, dy = 0) => {
    let p = start(g); if (start(g + 1) === p) return []; const parts = font.readInt16BE(p); p += 10; const out = [];
    if (parts < 0) { for (let f = 32; f & 32;) { f = font.readUInt16BE(p); const k = font.readUInt16BE(p + 2), wide = f & 1; p += 4; const x = wide ? font.readInt16BE(p) : font.readInt8(p), y = wide ? font.readInt16BE(p + 2) : font.readInt8(p + 1); p += wide ? 4 : 2; p += f & 8 ? 2 : f & 64 ? 4 : f & 128 ? 8 : 0; out.push(...lines(k, dx + x, dy + y)); } return out; }
    const ends = Array.from({ length: parts }, () => { p += 2; return font.readUInt16BE(p - 2); }), n = ends[parts - 1] + 1; p += 2 + font.readUInt16BE(p);
    const flags = []; while (flags.length < n) { const f = font[p++]; flags.push(f); if (f & 8) for (let k = font[p++]; k--;) flags.push(f); }
    const read = (short, same) => { let v = 0; return flags.map((f) => { if (f & short) { const d = font[p++]; v += f & same ? d : -d; } else if (!(f & same)) { v += font.readInt16BE(p); p += 2; } return v; }); }, X = read(2, 16), Y = read(4, 32);
    let from = 0;
    for (const end of ends) {
      const m = end - from + 1, at = (i) => { const k = from + (i % m + m) % m; return [X[k] + dx, Y[k] + dy, flags[k] & 1]; }, pts = [];
      for (let i = 0; i < m; i++) { const a = at(i), b = at(i + 1); if (a[2]) pts.push(a); else { const z = at(i - 1), s = z[2] ? z : [(z[0] + a[0]) / 2, (z[1] + a[1]) / 2], e = b[2] ? b : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; for (let t = 0; t <= 1; t += .25) pts.push([(1 - t) ** 2 * s[0] + 2 * t * (1 - t) * a[0] + t * t * e[0], (1 - t) ** 2 * s[1] + 2 * t * (1 - t) * a[1] + t * t * e[1]]); } }
      out.push(pts); from = end + 1;
    }
    return out;
  };
  return { em, glyphOf, lines };
};

/** 칠해서 깎는다 (Zhang-Suen). 돌려주는 것은 남은 점들 */
const thin = (loops, em) => {
  const N = E * 1.5 | 0, on = new Uint8Array(N * N), k = E / em, base = E * .95;
  for (let y = 0; y < N; y++) {
    const cross = []; for (const q of loops) for (let i = 0; i < q.length; i++) { const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % q.length], a = base - y0 * k, b = base - y1 * k, c = y + .5; if ((a <= c) !== (b <= c)) cross.push([(x0 + (x1 - x0) * (c - a) / (b - a)) * k + 16, a < b ? 1 : -1]); }
    cross.sort((a, b) => a[0] - b[0]); let w = 0; cross.forEach(([x, d], i) => { w += d; if (w && cross[i + 1]) for (let j = Math.max(0, Math.round(x)); j < Math.min(N, Math.round(cross[i + 1][0])); j++) on[y * N + j] = 1; });
  }
  const ring = [-N, 1 - N, 1, N + 1, N, N - 1, -1, -N - 1], lumps = [], met = new Uint8Array(N * N);
  on.forEach((v, i) => { if (!v || met[i]) return; const lump = [i]; met[i] = 1; for (const j of lump) for (const d of ring) if (on[j + d] && !met[j + d]) { met[j + d] = 1; lump.push(j + d); } lumps.push(lump); });
  for (let again = true; again;) { again = false;
    for (const step of [0, 1]) { const drop = [];
      for (let i = N + 1; i < N * N - N - 1; i++) if (on[i]) { const p = ring.map((d) => on[i + d]), sum = p.reduce((a, b) => a + b, 0); if (sum < 2 || sum > 6) continue; let turns = 0; for (let j = 0; j < 8; j++) if (!p[j] && p[(j + 1) % 8]) turns++; if (turns !== 1) continue;
        if (step ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6])) drop.push(i); }
      for (const i of drop) on[i] = 0; if (drop.length) again = true; }
  }
  for (const l of lumps) if (!l.some((i) => on[i])) { const mid = (/** @type {(i: number) => number} */ f) => Math.round(l.reduce((s, i) => s + f(i), 0) / l.length); on[mid((i) => i / N | 0) * N + mid((i) => i % N)] = 1; } // 네 점이 네모로 남으면 한꺼번에 지워져 덩어리가 통째로 없어진다 (물음표의 점)
  return { on, N, ring };
};
/** 남은 점을 이어 획으로. 갈림길에서는 가장 곧은 쪽으로 간다 */
const trace = ({ on, N, ring }) => {
  const left = new Set(); on.forEach((v, i) => { if (v) left.add(i); });
  const near = (i, set = left) => ring.map((d) => i + d).filter((j) => set.has(j)), xy = (i) => [i % N, i / N | 0], strokes = [];
  while (left.size) {
    let first = -1, score = Infinity; for (const i of left) { const [x, y] = xy(i), s = (near(i).length <= 1 ? 0 : 1000) + y + x * .6; if (s < score) { score = s; first = i; } }
    const walk = [first]; left.delete(first);
    for (;;) {
      const here = walk[walk.length - 1], [x, y] = xy(here), [bx, by] = xy(walk[Math.max(0, walk.length - 9)]); let best = -1, most = -Infinity;
      for (const j of near(here)) { const [p, q] = xy(j), s = (p - x) * (x - bx) + (q - y) * (y - by) - ((p - x) * (q - y) ? .4 : 0); // 몇 점 더 가 본 방향까지 본다
        let far = j; const seen = new Set([here, j]); for (let k = 0; k < 6; k++) { const n = near(far).filter((v) => !seen.has(v)); if (!n.length) break; far = n[0]; seen.add(far); } const [fx, fy] = xy(far), l = Math.hypot(x - bx, y - by) * Math.hypot(fx - x, fy - y) || 1, c = ((fx - x) * (x - bx) + (fy - y) * (y - by)) / l + s * .01; if (c > most) { most = c; best = j; } }
      if (best < 0 || (walk.length > 9 && most < -.5)) break; walk.push(best); left.delete(best);
    }
    strokes.push(walk.map(xy));
  }
  return strokes;
};
/** 점을 줄인다 (Douglas-Peucker) */
const less = (p, far) => { if (p.length < 3) return p; const [a, b] = [p[0], p[p.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let k = 0, most = 0; for (let i = 1; i < p.length - 1; i++) { const d = l < 1 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l; if (d > most) { most = d; k = i; } } return most > far ? [...less(p.slice(0, k + 1), far).slice(0, -1), ...less(p.slice(k), far)] : [a, b]; };
const strokesOf = (font, c) => {
  const loops = font.lines(font.glyphOf(c.charCodeAt(0))); if (!loops.length) return [];
  let all = trace(thin(loops, font.em)); const long = (s) => s.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0);
  const whole = all.reduce((s, q) => s + long(q), 0); if (all.length > 1) all = all.filter((s) => { if (long(s) >= E * .07) return true; const [x, y] = s[0]; return all.every((o) => o === s || long(o) < E * .07 || o.every((p) => Math.hypot(p[0] - x, p[1] - y) > 3)); }); // 굵은 끝에서 생긴 잔가지는 버리고, 다른 획과 떨어져 있는 점(? ! ·)은 남긴다
  // 깎인 끝은 원래보다 짧다: 굵기의 반쯤 늘인다
  void whole; return all.map((s) => less(s.length < 2 ? [s[0], [s[0][0] + 2, s[0][1] + 1]] : s, 1.1).map(([x, y]) => [(x - 16) / E * S, y / E * S]));
};
/** 획 파일을 읽는다 @param {Buffer} file */
const parts = (file) => require('../js/theme/crayon-draw.js').unpack(require('zlib').inflateRawSync(file));
/** 획 파일을 적는다. 글자마다 획들: 획은 점들이고 점은 [x, y]나 [x, y, 벗어난 만큼 여섯] (눈금의 정수) */
const pack = (plain, hangul) => {
  const rows = /** @type {number[][]} */ (Array.from({ length: 10 }, () => [])), all = [...plain, ...hangul], two = (v) => [v & 255, v >> 8], small = (v) => { if (Math.abs(v) > 127) throw Error('한 바이트에 담기지 않는 차이'); return v & 255; };
  for (const [c, strokes] of all) { rows[0].push(...two(c.charCodeAt(0)), strokes.length); for (const l of strokes) { rows[1].push(l.length); let was = [80, 80, 0, 0, 0, 0, 0, 0]; for (const p of l) { p.forEach((v, d) => rows[2 + d].push(small(v - was[d]))); was = p; } } }
  return require('zlib').deflateRawSync(Buffer.from([...two(plain.length), ...two(hangul.length), ...rows.flat()]), { level: 9, memLevel: 9 });
};
module.exports = { open, strokesOf, parts, S };
if (require.main === module) (async () => {
  const { blend, isHangul } = require('./hand.js'), dir = process.argv[2], file = path.join(__dirname, '../js/theme/crayon.bin'), letters = require('./font.js').letters().filter((c) => c !== ' ' && c.length === 1), source = path.join(dir, 'Gaegu-Bold.ttf'), plain = [];
  if (fs.existsSync(source)) { const font = open(fs.readFileSync(source)); for (const c of letters) if (!isHangul(c)) { const s = strokesOf(font, c); if (s.length) plain.push([c, s.map((l) => l.map((p) => p.map(Math.round)))]); } }
  else for (const [c, s] of parts(fs.readFileSync(file))) if (!isHangul(c) && letters.includes(c)) plain.push([c, s.map((l) => l.map((p) => p.map((v) => Math.round(v * S))))]);
  const hangul = Object.entries(await blend(dir, letters)).map(([c, all]) => [c, all.map((set) => set[0].map((_, i) => { const mid = [0, 1].map((d) => Math.round(set.reduce((s, l) => s + l[i][d], 0) / set.length * S)); return [...mid, ...set.slice(0, 3).flatMap((l) => l[i].map((v, d) => Math.round((v * S - mid[d]) / 2)))]; }))]);
  const out = pack(plain, hangul); fs.writeFileSync(file, out); console.log(`crayon.bin: 숫자와 기호 ${plain.length}개, 한글 ${hangul.length}개, ${out.length}바이트`);
})();
