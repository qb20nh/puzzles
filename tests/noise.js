// 유리 테마의 색 띠를 없애는 노이즈(js/theme/noise.bin)를 만든다: bun tests/noise.js
// 시공간 블루 노이즈: 한 장 안에서는 이웃한 점끼리, 여러 장 사이에서는 같은 점의 앞뒤 값끼리 서로 멀게 흩는다.
// 그래서 멈춘 화면에서도 얼룩이 보이지 않고, 움직일 때는 이어지는 장면끼리 평균이 되어 사라진다.
// 빈 곳과 몰린 곳을 번갈아 찾는 방법(void and cluster)을 가로·세로·시간에 쓴다. 같은 씨앗이면 늘 같은 파일이 나온다
const fs = require('fs'), path = require('path');
const S = 32, T = 16, N = S * S * T, SIGMA = 1.9;

function make() {
  let seed = 20261223;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const wrap = (d, n) => Math.min(d, n - d), fall = (q) => Math.exp(-q / (2 * SIGMA * SIGMA));
  const space = Float64Array.from({ length: S * S }, (_, i) => fall(wrap(i % S, S) ** 2 + wrap((i / S) | 0, S) ** 2)), time = Float64Array.from({ length: T }, (_, i) => fall(wrap(i, T) ** 2));
  const state = () => ({ on: new Uint8Array(N), heat: new Float64Array(N) });
  const put = (s, at, v) => {
    s.on[at] = v > 0 ? 1 : 0;
    const x = at % S, y = ((at / S) | 0) % S, z = (at / (S * S)) | 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) s.heat[z * S * S + j * S + i] += v * space[((j - y + S) % S) * S + ((i - x + S) % S)];
    for (let k = 0; k < T; k++) if (k !== z) s.heat[k * S * S + y * S + x] += v * time[(k - z + T) % T];
  };
  /** 켜진 곳 가운데 가장 몰린 곳(1) 또는 꺼진 곳 가운데 가장 빈 곳(0) */
  const find = (s, on) => { let best = -1, h = 0; for (let i = 0; i < N; i++) if (s.on[i] === on && (best < 0 || (on ? s.heat[i] > h : s.heat[i] < h))) { best = i; h = s.heat[i]; } return best; };
  const first = state(), few = Math.floor(N / 10);
  for (let n = 0; n < few;) { const i = Math.floor(rand() * N); if (!first.on[i]) { put(first, i, 1); n++; } }
  for (let i = 0; i < N; i++) { const a = find(first, 1); put(first, a, -1); const b = find(first, 0); put(first, b, 1); if (a === b) break; }
  const rank = new Uint16Array(N), down = { on: first.on.slice(), heat: first.heat.slice() };
  for (let n = few - 1; n >= 0; n--) { const a = find(down, 1); put(down, a, -1); rank[a] = n; }
  for (let n = few; n < N; n++) { const b = find(first, 0); put(first, b, 1); rank[b] = n; } // 꺼진 곳이 적어져도 '가장 빈 곳'은 같은 차례다
  return Uint8Array.from(rank, (r) => Math.floor(r * 256 / N));
}
module.exports = { make, S, T };
if (require.main === module) { fs.writeFileSync(path.join(__dirname, '../js/theme/noise.bin'), make()); console.log(`js/theme/noise.bin ${N}바이트`); }
