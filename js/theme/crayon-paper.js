// 크레용 테마의 도화지 (일꾼에서 한 번만 만든다). 고른 잡음을 동그라미로 뭉갠 울퉁불퉁한 결을 두 겹 (Rudolf, Mould, Neufeld의 왁스 크레용 모형이 쓰는 종이를 따른다).
// 512px 네모를 1024칸으로 담는다: 화면의 점보다 촘촘해서, 획을 그을 때 점마다 여러 번 읽는다. 가장자리가 이어지므로 되풀이해 깐다.
// 파랑: 획의 고르지 않은 힘에 쓰는 부드러운 잡음 (64칸마다 되풀이).
// 빨강: 솟은 높이, 초록: 크레용이 얹히는 둘레의 평균 높이. 둘 다 결의 표준편차가 1이고 (값 - .5) × 8로 읽는다
'use strict';
const N = 1024;
/** 늘 같은 도화지가 나오게 하는 난수 */
const dice = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** 줄마다 더한 값으로 네모꼴의 합을 빨리 구한다 @param {Float32Array} from @param {[number, number, number][]} rows [아래로 몇째 줄, 처음, 끝] */
const gather = (/** @type {Float32Array} */ from, /** @type {[number, number, number][]} */ rows) => {
  const out = new Float32Array(N * N), sum = new Float64Array(N * 2 + 1);
  for (let y = 0; y < N; y++) { for (let x = 0; x < N * 2; x++) sum[x + 1] = sum[x] + from[y * N + (x & N - 1)]; for (const [dy, a, b] of rows) { const to = (y - dy + N & N - 1) * N; for (let x = 0; x < N; x++) { const s = x + a < 0 ? N : 0; out[to + x] += sum[x + b + s] - sum[x + a + s]; } } }
  return out;
};
/** 둘레 13칸의 합. 두 번 하면 동그라미에 가깝다. 줄마다 더하고 빼며 가므로 넓어도 같은 시간이다 */
const box = (/** @type {Float32Array} */ from) => {
  const mid = new Float32Array(N * N), out = new Float32Array(N * N), M = N - 1;
  for (let y = 0; y < N; y++) { const o = y * N; let s = 0; for (let x = -6; x <= 6; x++) s += from[o + (x & M)]; for (let x = 0; x < N; x++) { mid[o + x] = s; s += from[o + (x + 7 & M)] - from[o + (x - 6 & M)]; } }
  const s = new Float32Array(N); for (let y = -6; y <= 6; y++) for (let x = 0, o = (y & M) * N; x < N; x++) s[x] += mid[o + x];
  for (let y = 0; y < N; y++) { const o = y * N, add = (y + 7 & M) * N, off = (y - 6 & M) * N; for (let x = 0; x < N; x++) { out[o + x] = s[x]; s[x] += mid[add + x] - mid[off + x]; } }
  return out;
};
/** 평균 0, 표준편차 1로 */
const level = (a) => { let s = 0, q = 0; for (const v of a) { s += v; q += v * v; } const m = s / a.length, d = Math.sqrt(q / a.length - m * m); for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / d; return a; };
const make = () => {
  const rand = dice(7), raw = new Float32Array(N * N).map(() => rand()), disk = (r) => Array.from({ length: 2 * Math.floor(r) + 1 }, (_, i) => { const y = i - Math.floor(r), w = Math.round(Math.sqrt(r * r - y * y)); return /** @type {[number, number, number]} */ ([y, -w, w + 1]); });
  const big = level(gather(raw, disk(3.4))), small = level(gather(raw, disk(1.6))), high = level(big.map((v, i) => v + small[i] * .6)), area = 13 ** 4, bed = box(box(high)), out = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { out[i * 4] = 127.5 + high[i] * 31.9; out[i * 4 + 1] = 127.5 + bed[i] / area * 31.9; out[i * 4 + 3] = 255; }
  const soft = cloud(rand, 64); for (let i = 0; i < N * N; i++) out[i * 4 + 2] = soft[i] * 255;
  return out;
};
/** 이어지는 부드러운 잡음 (0~1). k: 한 변의 매듭 수 */
const cloud = (rand, k) => {
  const knot = new Float32Array(k * k).map(() => rand()), out = new Float32Array(N * N), s = N / k, ease = Float32Array.from({ length: s }, (_, i) => { const t = i / s; return t * t * (3 - 2 * t); });
  for (let y = 0; y < N; y++) { const j = Math.floor(y / s), v = ease[y % s], a = j * k, b = (j + 1) % k * k; for (let x = 0; x < N; x++) { const i = Math.floor(x / s), u = ease[x % s], r = (i + 1) % k, p = knot[a + i] + (knot[a + r] - knot[a + i]) * u, q = knot[b + i] + (knot[b + r] - knot[b + i]) * u; out[y * N + x] = p + (q - p) * v; } }
  return out;
};
/** 오래 쓴 도화지: 2048px 네모를 1024칸으로. 빨강: 접힌 자국의 높이(.5가 평평), 초록: 얼룩, 파랑: 해진 정도 */
const wear = () => {
  const rand = dice(23), out = new Uint8Array(N * N * 4), wide = cloud(rand, 8), mid = cloud(rand, 32), fine = cloud(rand, 256), high = new Float32Array(N * N), torn = new Float32Array(N * N);
  // 접힌 자국: 하나는 골, 하나는 등. 끝까지 가는 것과 구겨져 생긴 짧은 것
  const crease = (x0, y0, x1, y1, deep, w) => { const l = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / l, ny = (x1 - x0) / l, whole = l >= N; for (let i = 0; i < l * 1.5; i++) { const t = i / l / 1.5, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t, off = (mid[(py & N - 1) * N + (px & N - 1)] - .5) * 7, k = whole ? .55 + .9 * mid[((px * 3 | 0) & N - 1) * N + (py & N - 1)] : Math.sin(Math.PI * t);
    for (let d = -9; d <= 9; d += .7) { const x = Math.round(px + nx * (off + d)) & N - 1, y = Math.round(py + ny * (off + d)) & N - 1, q = y * N + x, v = deep * k * (Math.exp(-d * d / w) - .45 * Math.exp(-d * d / w / 9)); if (Math.abs(v) > Math.abs(high[q])) high[q] = v; torn[q] = Math.max(torn[q], k * Math.exp(-d * d / w / 2.2) * Math.min(1, Math.abs(deep) * 1.3)); } } };
  crease(168, 0, 168, N, -1, 2.2); crease(596, 0, 596, N, .9, 2.4); crease(0, 262, N, 262, .8, 2.2); crease(0, 655, N, 655, -1, 2.6);
  for (let i = 0; i < 15; i++) { const x = rand() * N, y = rand() * N, a = rand() * 6.28, l = 40 + rand() * 130; crease(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, (rand() - .5) * .9, 1.8); }
  // 얼룩: 넓게 누렇게 바랜 곳과, 물이 마르며 가장자리가 짙어진 자국
  const spots = Array.from({ length: 7 }, () => [rand() * N, rand() * N, 26 + rand() * 60, .35 + rand() * .5]);
  const stain = new Float32Array(N * N); for (let i = 0; i < N * N; i++) stain[i] = Math.max(0, wide[i] * .7 + mid[i] * .3 - .42) * .9;
  for (const [a, b, r, k] of spots) { const R = Math.ceil(r + 22); for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const i = (Math.round(b) + dy & N - 1) * N + (Math.round(a) + dx & N - 1), e = Math.sqrt(dx * dx + dy * dy) + (mid[i] - .5) * 26 + (fine[i] - .5) * 3; if (e < r + 5) stain[i] += k * (.28 * Math.min(1, (r - e) / 6 + .8) * (e < r ? 1 : 1 - (e - r) / 5) + .5 * Math.exp(-((e - r + 3) ** 2) / 7)); } }
  for (let i = 0; i < N * N; i++) { out[i * 4] = 127.5 + Math.max(-1, Math.min(1, high[i])) * 120; out[i * 4 + 1] = Math.min(1, stain[i]) * 255; out[i * 4 + 2] = Math.min(1, torn[i] * (.45 + .9 * fine[i])) * 255; out[i * 4 + 3] = 255; }
  return out;
};
if (typeof module !== 'undefined') module.exports = { make, wear, size: N };
else self.onmessage = ({ data: which }) => { const data = which ? wear() : make(); /** @type {any} */ (self).postMessage({ size: N, data }, [data.buffer]); };
