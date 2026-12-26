// 크레용 테마의 도화지 (일꾼에서 한 번만 만든다). 고른 잡음을 동그라미로 뭉갠 울퉁불퉁한 결을 두 겹 (Rudolf, Mould, Neufeld의 왁스 크레용 모형이 쓰는 종이를 따른다).
// 512px 네모를 1024칸으로 담는다: 화면의 점보다 촘촘해서, 획을 그을 때 점마다 여러 번 읽는다. 가장자리가 이어지므로 되풀이해 깐다.
// 파랑: 획의 고르지 않은 힘에 쓰는 부드러운 잡음 (64칸마다 되풀이).
// 빨강: 솟은 높이, 초록: 크레용이 얹히는 둘레의 평균 높이. 둘 다 결의 표준편차가 1이고 (값 - .5) × 8로 읽는다
'use strict';
const N = 1024;
/** 늘 같은 도화지가 나오게 하는 난수 */
const dice = (seed) => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** 줄마다 더한 값으로 네모꼴의 합을 빨리 구한다. S칸마다 하나씩만 구한다 @param {Float32Array} from @param {[number, number, number][]} rows [아래로 몇째 줄, 처음, 끝] */
const gather = (/** @type {Float32Array} */ from, /** @type {[number, number, number][]} */ rows, /** @type {number} */ S) => {
  const n = N / S, out = new Float32Array(n * n), sum = new Float64Array(N * 2 + 1);
  for (let y = 0; y < N; y++) { for (let x = 0; x < N * 2; x++) sum[x + 1] = sum[x] + from[y * N + (x & N - 1)]; for (const [dy, a, b] of rows) { const Y = y - dy + N & N - 1; if (Y % S) continue; const to = Y / S * n; for (let x = 0; x < n; x++) { const X = x * S, s = X + a < 0 ? N : 0; out[to + x] += sum[X + b + s] - sum[X + a + s]; } } }
  return out;
};
/** 둘레 2R+1칸의 합. 두 번 하면 동그라미에 가깝다. 줄마다 더하고 빼며 가므로 넓어도 같은 시간이다 */
const box = (/** @type {Float32Array} */ from, /** @type {number} */ N, /** @type {number} */ R) => {
  const mid = new Float32Array(N * N), out = new Float32Array(N * N), M = N - 1;
  for (let y = 0; y < N; y++) { const o = y * N; let s = 0; for (let x = -R; x <= R; x++) s += from[o + (x & M)]; for (let x = 0; x < N; x++) { mid[o + x] = s; s += from[o + (x + R + 1 & M)] - from[o + (x - R & M)]; } }
  const s = new Float32Array(N); for (let y = -R; y <= R; y++) for (let x = 0, o = (y & M) * N; x < N; x++) s[x] += mid[o + x];
  for (let y = 0; y < N; y++) { const o = y * N, add = (y + R + 1 & M) * N, off = (y - R & M) * N; for (let x = 0; x < N; x++) { out[o + x] = s[x]; s[x] += mid[add + x] - mid[off + x]; } }
  return out;
};
/** 평균 0, 표준편차 1로 */
const level = (a) => { let s = 0, q = 0; for (const v of a) { s += v; q += v * v; } const m = s / a.length, d = Math.sqrt(q / a.length - m * m); for (let i = 0; i < a.length; i++) a[i] = (a[i] - m) / d; return a; };
/** 난수를 뽑는 데 40ms가 넘게 걸리면 느린 기기다: 결을 절반의 해상도로 만든다. CSS 화소 하나에 한 칸이라 결이 조금 부드러워지지만, 만드는 시간은 절반 아래로 준다 @param {number} [step] 몇 칸마다 하나씩 만들지 */
const make = (step) => {
  const from = performance.now(), rand = dice(7), raw = new Float32Array(N * N).map(() => rand()), S = step || (performance.now() - from > 40 ? 2 : 1), n = N / S, R = S === 2 ? 3 : 6, disk = (r) => Array.from({ length: 2 * Math.floor(r) + 1 }, (_, i) => { const y = i - Math.floor(r), w = Math.round(Math.sqrt(r * r - y * y)); return /** @type {[number, number, number]} */ ([y, -w, w + 1]); });
  const big = level(gather(raw, disk(3.4), S)), small = level(gather(raw, disk(1.6), S)), high = level(big.map((v, i) => v + small[i] * .6)), area = (2 * R + 1) ** 4, bed = box(box(high, n, R), n, R), out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { out[i * 4] = 127.5 + high[i] * 31.9; out[i * 4 + 1] = 127.5 + bed[i] / area * 31.9; out[i * 4 + 3] = 255; }
  const soft = cloud(rand, 64); for (let i = 0; i < n * n; i++) out[i * 4 + 2] = soft[(i / n | 0) * S * N + i % n * S] * 255;
  return out;
};
/** 이어지는 부드러운 잡음 (0~1). k: 한 변의 매듭 수 */
const cloud = (rand, k) => {
  const knot = new Float32Array(k * k).map(() => rand()), out = new Float32Array(N * N), s = N / k, ease = Float32Array.from({ length: s }, (_, i) => { const t = i / s; return t * t * (3 - 2 * t); });
  const line = (j) => { const row = new Float32Array(N); for (let i = 0, x = 0; i < k; i++) { const p = knot[j * k + i], d = knot[j * k + (i + 1) % k] - p; for (let u = 0; u < s; u++) row[x++] = p + d * ease[u]; } return row; }; // 매듭 줄을 가로로 먼저 펴 두고 세로로는 두 줄을 섞기만 한다
  const top = line(0); let b = top; for (let j = 0, o = 0; j < k; j++) { const a = b; b = j + 1 < k ? line(j + 1) : top; for (let y = 0; y < s; y++) { const v = ease[y]; for (let x = 0; x < N; x++) out[o++] = a[x] + (b[x] - a[x]) * v; } }
  return out;
};
/** 오래 쓴 도화지: 2048px 네모를 1024칸으로. 빨강: 왼쪽 위에서 오는 빛을 받는 비탈(.5가 평평), 초록: 마른 물과 커피의 얼룩, 파랑: 섬유가 터지고 일어난 정도, 알파: 손때와 먼지.
    자국마다 생기는 까닭대로 만든다: 접으면 양쪽 면이 기울고 등이 터지며, 구기면 각진 면으로 나뉘고, 물은 마르면서 때를 가장자리로 몰고 간다 */
const wear = () => {
  const rand = dice(41), M = N - 1, out = new Uint8ClampedArray(N * N * 4), wide = cloud(rand, 4), mid = cloud(rand, 16), small = cloud(rand, 64), fine = cloud(rand, 256), dust = cloud(rand, 512), tilt = new Float32Array(N * N), stain = new Float32Array(N * N), torn = new Float32Array(N * N), dirt = new Float32Array(N * N);
  const { exp, abs, min, max, hypot, floor, sin, cos, PI, atan2 } = Math, ramp = (a, b, v) => { const t = min(1, max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  /** 네모 안의 칸마다. dx, dy: 가운데에서 잰 거리 */
  const near = (cx, cy, r, /** @type {(q: number, dx: number, dy: number) => void} */ job) => { const R = Math.ceil(r), X = floor(cx), Y = floor(cy); for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) job((Y + y & M) * N + (X + x & M), X + x - cx, Y + y - cy); };
  // 구김: 종이는 늘어나지 않으므로 평평한 조각들로 꺾인다. 조각마다 기울기가 하나이고, 맞닿은 변에서 꺾인다. 큰 구김 안에 잔 구김이 있고, 쥐었던 자리에만 있다
  const held = new Float32Array(N * N), bent = new Float32Array(N * N); for (let q = 0; q < N * N; q++) { const v = (wide[q] * .72 + mid[q] * .28 - .52) / .28; if (v > .08) { held[q] = v < 1 ? v * v * (3 - 2 * v) : 1; bent[q] = (mid[q] - .5) * 34 + (small[q] - .5) * 5; } }
  const crumple = (/** @type {number} */ k, /** @type {number} */ power, /** @type {number} */ line) => {
    const s = N / k, K = k + 4, X = new Float32Array(K * K), Y = new Float32Array(K * K), lean = new Float32Array(K * K), fold = new Float32Array(K * K), own = Array.from({ length: k * k }, () => [rand(), rand(), (rand() + rand() - 1) * power, rand() - .5]); // 둘레로 두 칸씩 더 적어 두어 나머지 셈을 없앤다
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) { const c = own[(j - 2 + k) % k * k + (i - 2 + k) % k], q = j * K + i; X[q] = (i - 2 + c[0]) * s; Y[q] = (j - 2 + c[1]) * s; lean[q] = c[2]; fold[q] = c[3]; }
    const bump = Float32Array.from({ length: 256 }, (_, i) => exp(-i / 8 / 5)), edge = Float32Array.from({ length: 256 }, (_, i) => exp(-i / 8 / 1.7));
    const some = new Int32Array(9), away = new Float32Array(9); // 여덟 칸 네모마다 가까운 조각만 추려 두고 칸마다는 그것만 본다
    for (let by = 0; by < N; by += 8) for (let bx = 0; bx < N; bx += 8) {
      const m = (by + 4) * N + bx + 4; if (held[m] === 0 && held[by * N + bx] === 0 && held[by * N + bx + 7] === 0 && held[(by + 7) * N + bx] === 0 && held[(by + 7) * N + bx + 7] === 0) continue;
      const mu = bx + 4 + (mid[m] - .5) * 34, mv = by + 4 + (mid[(by + 4) * N + (bx + 335 & M)] - .5) * 34, c = (floor(mv / s) + 1) * K + floor(mu / s) + 1; let one = 1e9, two = 1e9, n = 0;
      for (let i = 0; i < 9; i++) { const o = c + (i / 3 | 0) * K + i % 3, dx = X[o] - mu, dy = Y[o] - mv, d = away[i] = Math.sqrt(dx * dx + dy * dy); if (d < one) { two = one; one = d; } else if (d < two) two = d; }
      for (let i = 0; i < 9; i++) if (away[i] < two + 26) some[n++] = c + (i / 3 | 0) * K + i % 3;
     for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) {
      const q = y * N + x, h = held[q]; if (h === 0) continue;
      const u = x + bent[q], v = y + (mid[y * N + (x + 331 & M)] - .5) * 34; let a = 1e9, b = 1e9, ai = c, bi = c;
      for (let j = 0; j < n; j++) { const i = some[j], dx = X[i] - u, dy = Y[i] - v, d = dx * dx + dy * dy; if (d < a) { b = a; bi = ai; a = d; ai = i; } else if (d < b) { b = d; bi = i; } }
      const ex = X[bi] - X[ai], ey = Y[bi] - Y[ai], l = Math.sqrt(ex * ex + ey * ey) || 1, off = (b - a) / 2 / l, bend = fold[ai] + fold[bi]; if (off >= 31) { tilt[q] += h * lean[ai]; continue; } // off: 꺾인 변까지의 거리. bend: 등으로 꺾였는지 골로 꺾였는지
      const o = off * 8 | 0; tilt[q] += h * (lean[ai] * (1 - .5 * bump[o]) + line * bend * (ex + ey) / l * .7 * edge[o]); if (off < 1.3) { const w = h * abs(bend) * power * 2; torn[q] = max(torn[q], w * ramp(.45, .75, fine[q])); dirt[q] += w * .35; }
     }
    }
  };
  crumple(7, .5, .75); crumple(17, .26, .5);
  // 접은 자국: 네 겹으로 접었다 편 종이. 가까운 면은 꺾인 만큼 기울고 멀어지며 펴진다. 등의 섬유는 드문드문 터지고 그 틈에 때가 낀다
  const FX = 634, FY = 398;
  const slope = Float32Array.from({ length: 1240 }, (_, i) => .13 * exp(-i / 8 / 13) + .075 * exp(-i / 8 / 60));
  for (const [across, at, up] of /** @type {[boolean, number, number][]} */ ([[false, FX, 1], [true, FY, -1]])) for (let i = 0; i < N; i++) {
    const row = (across ? 97 : 611) * N, off = (small[row + i] - .5) * 2.4 + (mid[row + i] - .5) * 3, worn = ramp(.3, .75, small[(row + 90 * N & N * N - 1) + i]), cross = exp(-(((i - (across ? FX : FY)) / 15) ** 2));
    for (let d = -150; d < 150; d++) {
      const q = across ? (at + d & M) * N + i : i * N + (at + d & M), e = d - off, n = abs(e); tilt[q] += up * (e < 0 ? 1 : -1) * ((n < 9 ? .62 * exp(-n / 1.5) * (.55 + .45 * worn) : 0) + slope[n * 8 | 0]);
      if (n < 24) { const crack = exp(-((n / (1 + 1.5 * worn + cross * 7)) ** 2)) * ramp(.62 - .34 * worn - .5 * cross, .8 - .2 * cross, fine[q] * .7 + dust[q] * .3); torn[q] = max(torn[q], crack); dirt[q] += (.34 * exp(-((n / 2.2) ** 2)) + .1 * exp(-n / 7)) * (.35 + worn) * (.4 + 1.2 * fine[q]); }
    }
  }
  // 물이 마른 자국: 웅덩이의 가장자리에서 먼저 마르며 때가 그리로 몰린다. 바깥은 또렷하고 안쪽은 스르르 옅어지며, 한 번 더 번졌다 마르면 안에 선이 하나 더 남는다
  const pool = (cx, cy, size, drops, k) => near(cx, cy, size, (q, dx, dy) => {
    let f = 0; for (const [x, y, r] of drops) f += exp(-((dx - x) * (dx - x) + (dy - y) * (dy - y)) / r / r); if (f < .16) return;
    const e = (Math.sqrt(max(0, -Math.log(min(1, f)))) - 1) * 46 + (mid[q] - .5) * 20 + (small[q] - .5) * 7 + (fine[q] - .5) * 1.6, heavy = .25 + 1.1 * ramp(.3, .75, mid[(q + 77 * N) % (N * N)]); if (e > 3) return;
    const rim = (d, w) => (d > 0 ? exp(-d * d * 1.4) : exp(d / w)); stain[q] += k * (heavy * (.62 * rim(e, 2.6) + .2 * rim(e, 11)) + .3 * heavy * exp(-(((e + 15 + 9 * small[q]) / 1.5) ** 2)) + .13 * ramp(1, -4, e) * (.6 + .8 * small[q]));
  });
  pool(215, 705, 122, [[0, 0, 62], [48, 26, 44], [-30, 44, 38]], .85); pool(880, 150, 78, [[0, 0, 40], [-26, 22, 30]], .6);
  // 컵 자국: 바닥의 가장자리에만 묻으므로 가는 두 줄이고, 기울어 놓여 한쪽이 짙고 한쪽은 끊긴다. 옆에 튄 방울 몇 개
  near(405, 196, 60, (q, dx, dy) => { const a = atan2(dy, dx), r = hypot(dx, dy * 1.012) + (small[q] - .5) * 1.5, wet = ramp(-.75, .7, cos(a - 2.3) + (mid[q] - .5) * 1.5) * (.45 + .75 * small[q]); stain[q] += wet * (.62 * exp(-(((r - 47) / .8) ** 2)) + .34 * exp(-(((r - 43.4) / .9) ** 2)) + .17 * ramp(41.5, 44, r) * ramp(48.5, 46.5, r) + .035 * ramp(47, 30, r)); });
  for (let i = 0; i < 11; i++) { const a = 2 + rand() * 1.5, far = 56 + rand() * rand() * 80, r = .8 + rand() * rand() * 4.6, long = 1 + rand() * .5; near(405 + cos(a) * far, 196 + sin(a) * far, r * 2 + 3, (q, dx, dy) => { const u = dx * cos(a) + dy * sin(a), v = dy * cos(a) - dx * sin(a), e = hypot(u / long, v) - r + (fine[q] - .5) * .8; if (e < 1.5) stain[q] += .55 * exp(-e * e * (e > 0 ? 2 : .7)) + .22 * ramp(.6, -.4, e); }); }
  // 손때: 넓게 바랜 누런 기와, 손날로 쓸린 자리, 지문 둘, 먼지와 보푸라기
  for (let q = 0, a = 300 * N, b = 700 * N; q < N * N; q++, a++, b++) { if (a === N * N) a = 0; if (b === N * N) b = 0; let v = (wide[a] * .75 + mid[q] * .25 - .45) * 2.5; if (v > 0) stain[q] += .16 * v * v * (3 - 2 * min(1, v)); v = (wide[b] * .7 + small[q] * .3 - .5) * 2.5; if (v > 0) dirt[q] += .1 * v * v * (3 - 2 * min(1, v)); }
  for (const [cx, cy, a, l, w, k] of [[770, 640, -.5, 74, 15, .5], [130, 330, .35, 56, 11, .4], [480, 880, -.9, 90, 19, .36], [930, 860, .2, 40, 9, .42]]) near(cx, cy, l * 1.7, (q, dx, dy) => { const u = dx * cos(a) + dy * sin(a), v = dy * cos(a) - dx * sin(a) + u * u * .0022, f = exp(-((u / l) ** 2) * 2 - ((v / w) ** 2) * 1.6); if (f < .02) return; const band = small[(floor(v * 3.2) + 500 & M) * N + (floor(u * .45) + 500 & M)]; dirt[q] += k * f * (.25 + 1.1 * ramp(.3, .8, band)) * (.6 + .7 * dust[q]); }); // 쓸린 결은 손이 움직인 쪽으로 길다
  for (const [cx, cy, a, k] of [[838, 566, .4, .55], [566, 742, -.7, .42]]) near(cx, cy, 24, (q, dx, dy) => { const u = dx * cos(a) + dy * sin(a), v = dy * cos(a) - dx * sin(a), e = hypot(u / 12.5, v / 17.5) + (small[q] - .5) * .3; if (e > 1) return; const ridge = hypot(u * 1.15, (v + 3) * (v > -3 ? .72 : 1.1)) + (small[q] - .5) * 2.4; dirt[q] += k * ramp(1, .72, e) * ramp(-.25, .55, sin(ridge * 2 * PI / 2.7)) * ramp(.2, .6, fine[q] * .5 + mid[(q + 40 * N) % (N * N)] * .5); });
  for (let i = 0; i < 170; i++) { const r = .35 + rand() ** 5 * 1.5, k = .25 + rand() * .55; near(rand() * N, rand() * N, 3, (q, dx, dy) => { dirt[q] += k * exp(-(dx * dx + dy * dy) / r / r); }); }
  for (let i = 0; i < 9; i++) { let x = rand() * N, y = rand() * N, a = rand() * 6.3; const turn = (rand() - .5) * .16; for (let j = 8 + rand() * 22; j > 0; j--) { const q = (floor(y) & M) * N + (floor(x) & M); dirt[q] = max(dirt[q], .42); x += cos(a); y += sin(a); a += turn + (rand() - .5) * .2; } }
  // 쓸려 일어난 보풀: 문지른 쪽으로 긴 섬유가 드문드문 일어난다
  for (const [cx, cy, a, l, w] of [[300, 480, .7, 46, 20], [716, 905, -.35, 60, 17], [985, 430, 1.2, 34, 14]]) near(cx, cy, l * 1.5, (q, dx, dy) => { const u = dx * cos(a) + dy * sin(a), v = dy * cos(a) - dx * sin(a), f = exp(-((u / l) ** 2) * 2 - ((v / w) ** 2) * 2); if (f < .03) return; const hair = fine[(floor(v * 2.2) + 400 & M) * N + (floor(u * .5) + 400 & M)]; torn[q] = max(torn[q], f * 1.3 * ramp(.5, .85, hair * .75 + dust[q] * .25)); });
  for (let i = 0, o = 0; i < N * N; i++, o += 4) { out[o] = 127.5 + tilt[i] * 127; out[o + 1] = stain[i] * 255; out[o + 2] = torn[i] * 255; out[o + 3] = dirt[i] * 255; } // 넘치는 값은 배열이 0과 255에서 자른다
  return new Uint8Array(out.buffer);
};
if (typeof module !== 'undefined') module.exports = { make, wear, size: N };
else self.onmessage = ({ data: which }) => { const data = which ? wear() : make(); /** @type {any} */ (self).postMessage({ size: Math.sqrt(data.length / 4), data }, [data.buffer]); };
