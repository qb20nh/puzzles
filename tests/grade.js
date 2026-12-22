// 사람이 푸는 시간(초) 추정 모형. tests/difficulty.js(난이도 재기)와 tests/seeds.js(판 번호 고르기)가 함께 쓴다
// 모형 설명은 tests/difficulty.js 머리말을 보십시오
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
const load = (f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
['common.js', 'entry.js', 'catalog.js'].forEach(load);
if (fs.existsSync(path.join(dir, 'seeds'))) fs.readdirSync(path.join(dir, 'seeds')).forEach((f) => load('seeds/' + f)); // 스테이지 번호 → 씨앗 표 (퍼즐마다 한 파일)
const PZ = ctx.PZ;
for (const c of PZ.catalog) load(c.file);
const get = (id) => PZ.puzzles.find((x) => x.id === id);

// 칸 값 퍼즐 맞춤: 칸 목록, 후보, 판 → evaluate 입력, 틀렸는지, 다 됐는지
const flat2 = (n, S) => PZ.range(n).map((i) => Array.from(S.slice(i * n, i * n + n)));
const latin = (id, extra = {}) => ({
  init: (p) => Int16Array.from((p.givens || PZ.grid(p.n, p.n, 0)).flat()),
  dom: (p) => PZ.range(p.n).map((v) => v + 1),
  view: (p, S) => flat2(p.n, S),
  ...extra,
});
// 관 돌리기: 칸마다 1 = 쓰지 않음, 2~5 = 돌린 횟수+2 (모양이 같은 돌림은 하나만). 수도꼭지·집은 쓰지 않을 수 없다.
// 물이 흐르기로 한 칸이 판 밖이나 맞물리지 않는 정해진 칸을 향하거나, 고리를 만들거나,
// 수도꼭지 없는 덩어리가 닫히거나, 수도꼭지 덩어리가 집을 다 품지 못한 채 닫히면 막힌 것
const rot = (m) => ((m << 1) | (m >> 3)) & 15;
const rotN = (m, k) => { for (let i = 0; i < k; i++) m = rot(m); return m; };
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
const pipeMask = (p, S, c) => (S[c] > 1 ? rotN(p.tiles[(c / p.n) | 0][c % p.n], S[c] - 2) : 0);
const pipes = {
  init: (p) => { p._house = new Set(p.houses.map(([r, c]) => r * p.n + c)); return new Int16Array(p.n * p.n); },
  domOf: (p, c) => {
    const t = p.tiles[(c / p.n) | 0][c % p.n], seen = [], out = [];
    for (let k = 0; k < 4; k++) { const m = rotN(t, k); if (!seen.includes(m)) { seen.push(m); out.push(k + 2); } }
    const src = c === p.src[0] * p.n + p.src[1];
    return src || p._house.has(c) ? out : [1, ...out];
  },
  ev: () => ({ errors: 0, done: false }),
  bad: (p, S) => {
    const n = p.n, N = n * n, s0 = p.src[0] * n + p.src[1];
    const par = PZ.range(N), f = (x) => (par[x] === x ? x : (par[x] = f(par[x])));
    const open = new Uint8Array(N);
    for (let c = 0; c < N; c++) {
      if (S[c] < 2) continue;
      const mc = pipeMask(p, S, c), r = (c / n) | 0, q = c % n;
      for (let d = 0; d < 4; d++) {
        const y = r + DIRS[d][0], x = q + DIRS[d][1], has = !!(mc & (1 << d));
        if (y < 0 || y >= n || x < 0 || x >= n) { if (has) return true; continue; }
        const o = y * n + x;
        if (!S[o]) { if (has) open[c] = 1; continue; }
        const back = !!(pipeMask(p, S, o) & (1 << ((d + 2) % 4)));
        if (has !== back) return true;
        if (has && o > c) { const a = f(c), b = f(o); if (a === b) return true; par[a] = b; }
      }
    }
    const roots = new Map();
    for (let c = 0; c < N; c++) if (S[c] > 1) { const k = f(c); if (!roots.has(k)) roots.set(k, 0); if (open[c]) roots.set(k, 1); }
    for (const [k, o] of roots) {
      if (o) continue;
      if (S[s0] < 2 || k !== f(s0)) return true;
      for (const h of p._house) if (S[h] < 2 || f(h) !== k) return true;
    }
    return false;
  },
  done: (p, S, bad) => S.every(Boolean) && !bad(S),
};
// 섬 잇기: 다리 후보마다 다리 수(값 = 수+1). 넘침·엇갈림은 화면이 보여 주고, 모자람(남은 후보를 다 써도 못 채움)을 더한다
function hashiGraph(p) {
  const { h, w, islands } = p, at = PZ.grid(h, w, -1);
  islands.forEach(([r, c], i) => (at[r][c] = i));
  const edges = [];
  islands.forEach(([r, c], i) => {
    for (let x = c + 1; x < w; x++) if (at[r][x] >= 0) { edges.push({ a: i, b: at[r][x], hor: true, r, c1: c, c2: x }); break; }
    for (let y = r + 1; y < h; y++) if (at[y][c] >= 0) { edges.push({ a: i, b: at[y][c], hor: false, c, r1: r, r2: y }); break; }
  });
  const cross = edges.map(() => []);
  edges.forEach((e, i) => edges.forEach((f, j) => { if (e.hor && !f.hor && f.r1 < e.r && e.r < f.r2 && e.c1 < f.c && f.c < e.c2) { cross[i].push(j); cross[j].push(i); } }));
  return { edges, cross };
}
const hashi = {
  init: (p) => { p._g = p._g || hashiGraph(p); return new Int16Array(p._g.edges.length); },
  dom: () => [1, 2, 3],
  ev: (P, p, S) => P.evaluate(p, p._g, Array.from(S, (v) => Math.max(0, v - 1))),
  view: true,
  bad: (p, S) => {
    const { edges, cross } = p._g, have = new Array(p.islands.length).fill(0), room = have.slice();
    edges.forEach((e, i) => {
      if (S[i]) { have[e.a] += S[i] - 1; have[e.b] += S[i] - 1; }
      else if (!cross[i].some((j) => S[j] > 1)) { room[e.a] += 2; room[e.b] += 2; }
    });
    return p.islands.some(([, , k], i) => have[i] + room[i] < k);
  },
};
// 선 퍼즐: 칸마다 이어진 방향 묶음(비트 1 위 2 오른쪽 4 아래 8 왼쪽, 값 = 묶음+1, 빈칸 = 1).
// 정해진 두 칸이 어긋나거나 판 밖을 향하면, 정해진 칸끼리 닫힌 고리를 만들면 막힌 것
const MASKS2 = [3, 5, 9, 6, 10, 12], MASKS1 = [1, 2, 4, 8];
// (빠르게: 묶음 배열을 판 크기마다 하나씩 두고 다시 쓴다. 돌려준 f·open은 다음 lineParts 부르기 전까지만 쓴다)
const LP = new Map();
function lineParts(n, h, S) {
  const N = n * h;
  let buf = LP.get(N);
  if (!buf) LP.set(N, (buf = { par: new Int32Array(N), open: new Uint8Array(N) }));
  const { par, open } = buf;
  for (let x = 0; x < N; x++) { par[x] = x; open[x] = 0; }
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  let loop = false;
  for (let c = 0; c < N; c++) {
    if (!S[c]) continue;
    const mc = S[c] - 1, r = (c / n) | 0, q = c % n;
    for (let d = 0; d < 4; d++) {
      const y = r + DIRS[d][0], x = q + DIRS[d][1], has = !!(mc & (1 << d));
      if (y < 0 || y >= h || x < 0 || x >= n) { if (has) return null; continue; }
      const o = y * n + x;
      if (!S[o]) { if (has) open[c] = 1; continue; }
      if (has !== !!((S[o] - 1) & (1 << ((d + 2) % 4)))) return null;
      if (has && o > c) { const a = f(c), b = f(o); if (a === b) loop = true; else par[a] = b; }
    }
  }
  return { f, open, loop };
}
const numberlink = {
  init: (p) => { p._end = new Map(); p.pairs.forEach(([a, b, c, d], k) => { p._end.set(a * p.w + b, k); p._end.set(c * p.w + d, k); }); return new Int16Array(p.h * p.w); },
  domOf: (p, c) => (p._end.has(c) ? MASKS1 : MASKS2).map((m) => m + 1),
  ev: () => ({ errors: 0, done: false }),
  bad: (p, S) => {
    const L = lineParts(p.w, p.h, S);
    if (!L || L.loop) return true;
    const lab = new Map();
    for (const [c, k] of p._end) { if (!S[c]) continue; const r = L.f(c); if (lab.has(r) && lab.get(r) !== k) return true; lab.set(r, k); }
    return false;
  },
  done: (p, S, bad) => S.every(Boolean) && !bad(S),
};
const masyu = {
  init: (p) => new Int16Array(p.h * p.w),
  domOf: () => [1, ...MASKS2.map((m) => m + 1)],
  ev: () => ({ errors: 0, done: false }),
  bad: (p, S) => {
    const { h, w } = p, L = lineParts(w, h, S);
    if (!L) return true;
    // (빠르게: 배열을 만들지 않고 같은 판정)
    const pearl = p._pearl || (p._pearl = Int8Array.from(p.pearls.flat()));
    const at = (r, c) => (r < 0 || r >= h || c < 0 || c >= w ? 0 : S[r * w + c]);
    const straight = (v) => v === 6 || v === 11;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const kind = pearl[r * w + c], v = S[r * w + c];
      if (!kind || !v) continue;
      if (v === 1) return true; // 진주는 선이 지나야 한다
      const m = v - 1;
      if (kind === 2) {
        if (straight(v)) return true;
        for (let d = 0; d < 4; d++) {
          if (!(m & (1 << d))) continue;
          const u = at(r + DIRS[d][0], c + DIRS[d][1]);
          if (u && (u - 1) !== ((1 << d) | (1 << ((d + 2) % 4)))) return true;
        }
      } else {
        if (!straight(v)) return true;
        let all = true;
        for (let d = 0; d < 4; d++) {
          if (!(m & (1 << d))) continue;
          const u = at(r + DIRS[d][0], c + DIRS[d][1]);
          if (!(u && straight(u))) { all = false; break; }
        }
        if (all) return true;
      }
    }
    if (L.loop) { // 고리가 닫혔으면 다른 선 칸이 없어야 하고 모든 진주가 그 위에 있어야 한다
      let root = -1;
      for (let c = 0; c < h * w; c++) if (S[c] > 1) { const r = L.f(c); if (root < 0) root = r; else if (r !== root) return true; }
      for (let c = 0; c < h * w; c++) if (p.pearls[(c / w) | 0][c % w] && S[c] && S[c] > 1 && L.f(c) !== root) return true;
      for (let c = 0; c < h * w; c++) if (!S[c] && p.pearls[(c / w) | 0][c % w]) return true;
    }
    return false;
  },
  done: (p, S, bad) => {
    if (!S.every(Boolean) || bad(S)) return false;
    const L = lineParts(p.w, p.h, S);
    const roots = new Set(); for (let c = 0; c < S.length; c++) if (S[c] > 1) roots.add(L.f(c));
    return roots.size === 1 && L.loop;
  },
};
// 네모 나누기: 단서마다 그 단서 하나만 품고 넓이가 맞는 네모 가운데 하나 (값 = 후보 번호+1)
const shikaku = {
  init: (p) => {
    const { h, w } = p, blk = new Set(p.blocks.map(([r, c]) => r * w + c)), clueAt = new Map(p.clues.map(([r, c], i) => [r * w + c, i]));
    p._rects = p.clues.map(([r, c, a], i) => {
      const out = [];
      for (let rh = 1; rh <= a; rh++) {
        if (a % rh) continue;
        const rw = a / rh;
        for (let y = r - rh + 1; y <= r; y++) for (let x = c - rw + 1; x <= c; x++) {
          if (y < 0 || x < 0 || y + rh > h || x + rw > w) continue;
          const cells = [];
          let ok = true;
          for (let yy = y; yy < y + rh && ok; yy++) for (let xx = x; xx < x + rw; xx++) { const k = yy * w + xx; if (blk.has(k) || (clueAt.has(k) && clueAt.get(k) !== i)) { ok = false; break; } cells.push(k); }
          if (ok) out.push(cells);
        }
      }
      return out;
    });
    p._free = h * w - blk.size;
    return new Int16Array(p.clues.length);
  },
  domOf: (p, i) => p._rects[i].map((_, j) => j + 1),
  ev: () => ({ errors: 0, done: false }),
  bad: (p, S) => {
    const cov = new Uint8Array(p.h * p.w);
    for (let i = 0; i < S.length; i++) if (S[i]) for (const k of p._rects[i][S[i] - 1]) { if (cov[k]) return true; cov[k] = 1; }
    const can = cov.slice();
    for (let i = 0; i < S.length; i++) if (!S[i]) for (const R of p._rects[i]) if (R.every((k) => !cov[k])) for (const k of R) can[k] = 1;
    let n = 0; for (const v of can) n += v;
    return n < p._free;
  },
  done: (p, S, bad) => S.every(Boolean) && !bad(S),
};
const ADAPT = {
  numberlink,
  masyu,
  shikaku,
  pipes,
  hashi,
  binairo: {
    init: (p) => Int16Array.from(p.givens.flat()), dom: () => [1, 2], view: (p, S) => flat2(p.n, S),
    // 빠르게: 화면의 빨간 표시(같은 색 셋 잇달아, 한 줄에 한 색이 절반 넘게, 다 찬 두 줄이 같음)와 같은 판정을 배열 없이
    full: true,
    bad: (p, S) => {
      const n = p.n, half = n / 2;
      for (const row of [true, false]) {
        const full = [];
        for (let i = 0; i < n; i++) {
          let a = 0, b = 0, key = 0, filled = true;
          for (let j = 0; j < n; j++) {
            const v = S[row ? i * n + j : j * n + i];
            if (!v) filled = false;
            else if (v === 1) a++; else b++;
            if (j >= 2 && v && v === S[row ? i * n + j - 1 : (j - 1) * n + i] && v === S[row ? i * n + j - 2 : (j - 2) * n + i]) return true;
            key = key * 3 + v;
          }
          if (a > half || b > half) return true;
          if (filled) { if (full.includes(key)) return true; full.push(key); }
        }
      }
      return false;
    },
  },
  futoshiki: latin('futoshiki', {
    // 빠르게: 화면의 빨간 표시(같은 줄 같은 수, 어긋난 부등호)와 같은 판정을 배열 없이
    full: true,
    bad: (p, S) => {
      const n = p.n;
      for (let i = 0; i < n; i++) {
        let row = 0, col = 0;
        for (let j = 0; j < n; j++) {
          const a = S[i * n + j], b = S[j * n + i];
          if (a) { if (row & (1 << a)) return true; row |= 1 << a; }
          if (b) { if (col & (1 << b)) return true; col |= 1 << b; }
          if (a && j < n - 1) { const op = p.h[i][j], c = S[i * n + j + 1]; if (op && c && (op === '<' ? a >= c : a <= c)) return true; }
          if (a && i < n - 1) { const op = p.v[i][j], c = S[(i + 1) * n + j]; if (op && c && (op === '<' ? a >= c : a <= c)) return true; }
        }
      }
      return false;
    },
  }),
  skyscraper: latin('skyscraper', {
    full: true, // 줄마다 배열 검사가 같은 수 겹침과 다 찬 줄의 단서 틀림을 이미 잡는다
    // 줄 논리: 줄마다 단서(양 끝)와 지금 쓴 수에 맞는 높이 배열이 하나라도 남아 있어야 한다 (사람이 줄 하나씩 따지는 것)
    // (빠르게: 줄마다 단서에 맞는 배열만 처음에 한 번 걸러 두고, 같은 줄 내용은 답을 기억해 둔다. 결과는 모든 배열을 훑는 것과 같다)
    bad: (p, S) => {
      const n = p.n;
      if (!p._lines) {
        const perms = [], a = PZ.range(n).map((x) => x + 1);
        const rec = (k) => { if (k === n) { perms.push(a.slice()); return; } for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; rec(k + 1); [a[k], a[i]] = [a[i], a[k]]; } };
        rec(0);
        const vis = (line) => { let t = 0, c = 0; for (const v of line) if (v > t) { t = v; c++; } return c; };
        const fits = (x, y) => perms.filter((pm) => (!x || vis(pm) === x) && (!y || vis(pm.slice().reverse()) === y));
        p._lines = [];
        for (let i = 0; i < n; i++) {
          p._lines.push({ idx: PZ.range(n).map((j) => i * n + j), perms: fits(p.left && p.left[i], p.right && p.right[i]), memo: new Map() });
          p._lines.push({ idx: PZ.range(n).map((j) => j * n + i), perms: fits(p.top && p.top[i], p.bottom && p.bottom[i]), memo: new Map() });
        }
      }
      for (const L of p._lines) {
        let key = 0;
        for (const c of L.idx) key = key * (n + 1) + S[c];
        let ok = L.memo.get(key);
        if (ok === undefined) { ok = L.perms.some((pm) => L.idx.every((c, t) => !S[c] || S[c] === pm[t])); L.memo.set(key, ok); }
        if (!ok) return true;
      }
      return false;
    },
  }),
  jigsaw: latin('jigsaw', {
    // 빠르게: 화면의 빨간 표시(줄·열·구역에 같은 수)와 같은 판정을 비트로
    full: true,
    bad: (p, S) => {
      const n = p.n, reg = p._reg || (p._reg = Int8Array.from(p.region.flat())), m = p._m || (p._m = new Int32Array(3 * n));
      m.fill(0);
      for (let c = 0; c < n * n; c++) {
        const v = S[c];
        if (!v) continue;
        const b = 1 << v, r = (c / n) | 0, q = n + (c % n), g = 2 * n + reg[c];
        if ((m[r] | m[q] | m[g]) & b) return true;
        m[r] |= b; m[q] |= b; m[g] |= b;
      }
      return false;
    },
  }),
  numbrix: latin('numbrix', {
    // 놓인 두 수 a<b는 맨해튼 거리가 b-a 이하이고 홀짝이 맞아야 이어질 수 있다.
    // 화면의 빨간 표시(같은 수 두 번, 이웃 수가 떨어져 있음)도 이 검사에 들어 있다 (빠르게: 배열 하나를 다시 쓴다)
    full: true,
    bad: (p, S) => {
      const n = p.n, N = n * n;
      const at = p._at || (p._at = new Int16Array(N + 1));
      at.fill(-1);
      for (let c = 0; c < N; c++) { const v = S[c]; if (v) { if (v > N || at[v] >= 0) return true; at[v] = c; } }
      let pv = 0, pc = -1;
      for (let v = 1; v <= N; v++) {
        const c = at[v];
        if (c < 0) continue;
        if (pc >= 0) { const d = Math.abs(((c / n) | 0) - ((pc / n) | 0)) + Math.abs((c % n) - (pc % n)); if (d > v - pv || (v - pv - d) % 2) return true; }
        pv = v; pc = c;
      }
      return false;
    }, dom: (p, S) => { const used = new Set(S); return PZ.range(p.n * p.n).map((v) => v + 1).filter((v) => !used.has(v)); } }),
  kakuro: {
    init: (p) => Int16Array.from(p.white.flat().map((w) => (w ? 0 : -1))),
    dom: () => [1, 2, 3, 4, 5, 6, 7, 8, 9],
    view: (p, S) => PZ.range(p.h).map((i) => Array.from(S.slice(i * p.w, i * p.w + p.w), (v) => Math.max(0, v))),
    // 조합 지식: 남은 칸을 아직 안 쓴 숫자로 채워 합을 맞출 수 있어야 한다 (가장 작은/큰 조합 사이)
    // 화면의 빨간 표시(한 줄에 같은 수, 다 찬 줄의 합이 틀림, 덜 찬 줄의 합이 이미 넘침)도 여기서 함께 본다 (빠르게: evaluate를 부르지 않는다)
    full: true,
    bad: (p, S) => {
      if (!p._runs) p._runs = p.runs.map((ru) => ({ sum: ru.sum, idx: ru.cells.map(([y, x]) => y * p.w + x) }));
      for (const ru of p._runs) {
        let s = 0, m = 0, seen = 0;
        for (const c of ru.idx) { const v = S[c]; if (v > 0) { if (seen & (1 << v)) return true; seen |= 1 << v; s += v; } else m++; }
        if (!m) { if (s !== ru.sum) return true; continue; }
        if (s >= ru.sum) return true;
        let lo = 0, hi = 0;
        for (let d = 1, k = 0; d <= 9 && k < m; d++) if (!(seen & (1 << d))) { lo += d; k++; }
        for (let d = 9, k = 0; d >= 1 && k < m; d--) if (!(seen & (1 << d))) { hi += d; k++; }
        if (ru.sum - s < lo || ru.sum - s > hi) return true;
      }
      return false;
    },
  },
  hitori: { init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => Array.from(S) },
  tapa: {
    init: (p) => Int16Array.from(p.clues.flat().map((c) => (c ? -1 : 0))), dom: () => [1, 2], view: (p, S) => Array.from(S, (v) => Math.max(0, v)),
    // 빠르게: 화면의 빨간 표시(칠한 2×2, 어떤 둘레 모양도 맞출 수 없는 단서)와 같은 판정. 둘레 모양 목록은 js/tapa.js와 같은 방법으로 만든다
    full: true,
    bad: (p, S) => {
      const n = p.n;
      if (!p._tp) {
        const RING = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];
        const runsKey = (mask) => {
          if (mask === 255) return '8';
          if (!mask) return '0';
          let s = 0;
          while (mask & (1 << s)) s++;
          const runs = [];
          let run = 0;
          for (let i = 1; i <= 8; i++) { if (mask & (1 << ((s + i) % 8))) run++; else if (run) { runs.push(run); run = 0; } }
          return runs.sort((a, b) => a - b).join(',');
        };
        const KEYS = PZ.range(256).map(runsKey), ring = PZ.neighbours(n, n, RING, true);
        p._tp = [];
        for (let c = 0; c < n * n; c++) {
          const clue = p.clues[(c / n) | 0][c % n];
          if (!clue) continue;
          const key = clue.toSorted((a, b) => a - b).join(','), ms = [];
          for (let m = 0; m < 256; m++) if (KEYS[m] === key && ring[c].every((o, i) => o >= 0 || !(m & (1 << i)))) ms.push(m);
          p._tp.push({ ring: ring[c], ms });
        }
      }
      for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) { const k = r * n + c; if (S[k] === 1 && S[k + 1] === 1 && S[k + n] === 1 && S[k + n + 1] === 1) return true; }
      for (const { ring, ms } of p._tp) {
        let on = 0, off = 0;
        for (let i = 0; i < 8; i++) { const o = ring[i]; if (o < 0) continue; if (S[o] === 1) on |= 1 << i; else if (S[o] === 2) off |= 1 << i; }
        let ok = false;
        for (const m of ms) if ((m & on) === on && !(m & off)) { ok = true; break; }
        if (!ok) return true;
      }
      return false;
    },
  },
  seen: {
    init: (p) => Int16Array.from(p.cells.flat().map((v) => (v > 0 ? 1 : v < 0 ? 2 : 0))),
    dom: () => [1, 2], view: (p, S) => Array.from(S),
  },
  nonogram: { init: (p) => new Int16Array(p.rows.length * p.cols.length), dom: () => [1, 2], view: (p, S) => Array.from(S), prep: (p) => ({ h: p.rows.length, w: p.cols.length, ...p }) },
  queens: {
    init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => flat2(p.n, S),
    // 화면은 줄·열·구역에 왕관이 하나도 들어갈 수 없게 된 것을 표시하지 않으므로, 사람이 보는 대로 더한다.
    // 화면의 빨간 표시(같은 줄·열·구역이나 맞닿은 두 왕관)도 여기서 함께 본다 (빠르게: evaluate를 부르지 않는다)
    full: true,
    bad: (p, S) => {
      const n = p.n, reg = p._reg || (p._reg = Int8Array.from(p.region.flat()));
      const cnt = p._cnt || (p._cnt = new Int8Array(3 * n)), open = p._open || (p._open = new Int8Array(3 * n));
      cnt.fill(0); open.fill(0);
      for (let c = 0; c < n * n; c++) {
        const r = (c / n) | 0, q = c % n, g = reg[c];
        if (S[c] !== 1) { open[r] = open[n + q] = open[2 * n + g] = 1; }
        if (S[c] !== 2) continue;
        if (++cnt[r] > 1 || ++cnt[n + q] > 1 || ++cnt[2 * n + g] > 1) return true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const y = r + dy, x = q + dx;
          if ((dy || dx) && y >= 0 && y < n && x >= 0 && x < n && S[y * n + x] === 2) return true;
        }
      }
      for (let k = 0; k < 3 * n; k++) if (!open[k]) return true;
      return false;
    },
  },
  lits: {
    init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => Array.from(S),
    // 구역 안에 지금 칠한 칸을 모두 품고 · 칸을 피하는 네 칸 조각이 하나라도 남아 있어야 하고, 칠할 수 있는 칸이 넷 이상이어야 한다
    // (화면에는 안 보이지만 규칙에서 바로 보인다). 화면의 빨간 표시(구역에 다섯 칸 이상, L·I·T·S가 아닌 네 칸, 칠한 2×2,
    // 맞닿은 두 구역의 같은 조각)도 여기서 함께 본다 (빠르게: evaluate를 부르지 않는다)
    full: true,
    bad: (p, S) => {
      const n = p.n;
      if (!p._tet) {
        const reg0 = p.region.flat(), nb = PZ.neighbours(n, n), byReg = new Map();
        reg0.forEach((k, c) => { if (!byReg.has(k)) byReg.set(k, []); byReg.get(k).push(c); });
        // 네 칸 조각의 글자: 한 줄 넷 I, 셋과 이웃한 칸이 있으면 T, 긴 쪽 한 줄에 셋이면 L, 둘씩이면 S, 2×2는 글자 없음(O)
        const letter = (t) => {
          const rs = t.map((c) => (c / n) | 0), cs = t.map((c) => c % n);
          const hgt = Math.max(...rs) - Math.min(...rs) + 1, wid = Math.max(...cs) - Math.min(...cs) + 1;
          if (hgt === 4 || wid === 4) return 'I';
          if (hgt === 2 && wid === 2) return null;
          if (t.some((c) => nb[c].filter((d) => t.includes(d)).length === 3)) return 'T';
          const line = hgt === 2 ? rs : cs, first = Math.min(...line);
          const k = line.filter((v) => v === first).length;
          return k === 3 || k === 1 ? 'L' : 'S';
        };
        p._reg = Int16Array.from(reg0);
        p._nb = nb;
        p._tet = [];
        for (const [k, cells] of byReg) {
          const seen = new Set(), outs = [];
          const grow = (set) => {
            const key = set.slice().sort((x, y) => x - y).join();
            if (seen.has(key)) return; seen.add(key);
            if (set.length === 4) { outs.push(set.slice()); return; }
            for (const c of set) for (const d of nb[c]) if (reg0[d] === reg0[c] && !set.includes(d)) grow([...set, d]);
          };
          for (const c of cells) grow([c]);
          p._tet.push({ k, cells, outs: outs.map((t) => ({ t, letter: letter(t) })) });
        }
        p._let = new Map();
      }
      const lettered = p._let;
      lettered.clear();
      for (const { k, cells, outs } of p._tet) {
        let sh = 0, room = 0;
        for (const c of cells) { if (S[c] === 1) sh++; if (S[c] !== 2) room++; }
        if (room < 4 || sh > 4) return true;
        let hit = null;
        for (const o of outs) {
          let ok = true;
          for (const c of o.t) if (S[c] === 2) { ok = false; break; }
          if (!ok) continue;
          let inside = 0;
          for (const c of o.t) if (S[c] === 1) inside++;
          if (inside === sh) { hit = o; break; }
        }
        if (!hit) return true;
        if (sh === 4) { if (!hit.letter) return true; lettered.set(k, hit.letter); }
      }
      const reg = p._reg, nb = p._nb;
      for (let c = 0; c < n * n; c++) {
        if (S[c] !== 1) continue;
        const r = (c / n) | 0, q = c % n;
        if (r < n - 1 && q < n - 1 && S[c + 1] === 1 && S[c + n] === 1 && S[c + n + 1] === 1) return true;
        const a = lettered.get(reg[c]);
        if (!a) continue;
        for (const o of nb[c]) if (reg[o] !== reg[c] && S[o] === 1 && lettered.get(reg[o]) === a) return true;
      }
      return false;
    },
  },
};

function grader(P, a, p0) {
  const p = a.prep ? a.prep(p0) : p0;
  const S0 = a.init(p);
  const vars = [];
  S0.forEach((v, k) => { if (v === 0) vars.push(k); });
  const ev = (S) => (a.ev ? a.ev(P, p, S) : P.evaluate(p, a.view(p, S)));
  // a.full: a.bad가 화면의 빨간 표시를 모두 포함해 evaluate를 부르지 않아도 되는 퍼즐 (빠르게)
  const bad = (S) => (a.full || (a.ev && !a.view) ? false : ev(S).errors > 0) || (a.bad ? a.bad(p, S) : false);
  const done = (S) => (a.done ? a.done(p, S, bad) : ev(S).done);
  const domain = a.dom ? a.dom(p, S0) : null;
  const domOf = (k) => (a.domOf ? a.domOf(p, k) : domain);
  return { p, S0, vars, bad, done, domOf };
}

// 1단계: 놓자마자 틀리는 값을 지우고 하나 남으면 채운다. 반환: 'stuck' | 'contra' | 'solved'
function level1(G, S, cand, budget) {
  for (;;) {
    let progress = false;
    for (const k of G.vars) {
      if (S[k]) continue;
      const keep = [];
      for (const v of cand[k]) {
        if (--budget.n < 0) return 'budget';
        S[k] = v;
        if (!G.bad(S)) keep.push(v);
        S[k] = 0;
      }
      if (!keep.length) return 'contra';
      if (keep.length < cand[k].length) { cand[k] = keep; progress = true; }
      if (keep.length === 1) { S[k] = keep[0]; progress = true; budget.l1++; }
    }
    if (G.vars.every((k) => S[k])) return G.done(S) ? 'solved' : 'contra';
    if (!progress) return 'stuck';
  }
}
const cloneCand = (cand) => cand.map((c) => c && c.slice());

function deduce(G, limit = +(process.env.LIMIT || 3e6)) {
  const S = Int16Array.from(G.S0), cand = [];
  for (const k of G.vars) cand[k] = G.domOf(k).slice();
  const budget = { n: limit, l1: 0 };
  let r = level1(G, S, cand, budget);
  const l1 = budget.l1 / G.vars.length;
  let l2 = 0;
  while (r === 'stuck') {
    let elim = false;
    for (const k of G.vars) {
      if (S[k]) continue;
      for (const v of cand[k].slice()) {
        const S2 = Int16Array.from(S), c2 = cloneCand(cand);
        S2[k] = v; c2[k] = [v];
        const b2 = { n: Math.min(budget.n, 2e4), l1: 0 };
        const res = level1(G, S2, c2, b2);
        budget.n -= Math.min(budget.n, 2e4) - Math.max(0, b2.n);
        if (budget.n <= 0) { r = 'budget'; break; }
        if (res === 'contra') { cand[k] = cand[k].filter((x) => x !== v); elim = true; l2++; }
      }
      if (r === 'budget' || elim) break;
    }
    if (r === 'budget') break;
    if (!elim) break;
    r = level1(G, S, cand, budget);
  }
  const left = G.vars.filter((k) => !S[k]).length / G.vars.length;
  return { l1, l2, left, over: r === 'budget' };
}

// 시행 모형: 후보가 가장 적은 칸부터 (지금 판에서 바로 틀리지 않는 값만 후보), 막히면 되돌린다
function trial(G, limit = 3e4) {
  const S = Int16Array.from(G.S0);
  let placed = 0, choices = 0, evals = 0, over = false;
  const rec = () => {
    let best = null, bestK = -1;
    for (const k of G.vars) {
      if (S[k]) continue;
      const ok = [];
      for (const v of G.domOf(k)) { if (++evals > limit * 20) { over = true; return true; } S[k] = v; if (!G.bad(S)) ok.push(v); S[k] = 0; }
      if (!ok.length) return false;
      if (!best || ok.length < best.length) { best = ok; bestK = k; if (ok.length === 1) break; }
    }
    if (!best) return G.done(S);
    if (best.length > 1) choices++;
    for (const v of best) {
      if (++placed > limit) { over = true; return true; }
      S[bestK] = v;
      if (rec()) return true;
      S[bestK] = 0;
    }
    return false;
  };
  rec();
  return { placed, guess: choices / Math.max(1, G.vars.length), over };
}

// 칸에 값을 채우지 않는 퍼즐을 사람처럼 푸는 흉내. 결과에 T(초)까지 넣어 돌려준다
const PLAYERS = {
  // 체스: 아직 어두운 칸 가운데 밝힐 방법이 가장 적은 칸을 찾아, 그 칸을 밝히는 놓기를 많이 밝히는 것부터 놓아 본다.
  // 어떤 어두운 칸도 남은 말로 못 밝히면, 또는 남은 말이 저마다 가장 많이 밝혀도 어두운 칸이 남으면 막힌 것으로 보고 되돌린다 (규칙 검사 evaluate만 쓴다).
  // 시간: 빈칸 훑기 칸마다 4초, 답에 남는 말 하나 6초, 되돌린 놓기 하나 15초
  chess: (P, p, limit = 4000) => {
    const n = p.n, N = n * n, wall = new Set(p.walls.map(([r, c]) => r * n + c));
    const placed = new Map(), left = {};
    for (const t of p.pieces) left[t] = (left[t] || 0) + 1;
    let placements = 0, over = false;
    const rec = () => {
      if (placements > limit) { over = true; return true; }
      const ev = P.evaluate(p, placed);
      if (!ev.left) return ev.dark === 0;
      const kinds = Object.keys(left).filter((t) => left[t]);
      let best = null;
      if (ev.dark) {
        const opts = new Map(), most = {};
        for (let k = 0; k < N; k++) if (!wall.has(k) && !ev.lit[k]) opts.set(k, []);
        for (const t of kinds)
          for (let c = 0; c < N; c++) {
            if (wall.has(c) || placed.has(c)) continue;
            placed.set(c, t);
            const e2 = P.evaluate(p, placed);
            placed.delete(c);
            const gain = e2.lit.reduce((a, v, k) => a + (v && !ev.lit[k] ? 1 : 0), 0);
            for (const k of opts.keys()) if (e2.lit[k]) opts.get(k).push([t, c, gain]);
            most[t] = Math.max(most[t] || 0, gain);
          }
        if (kinds.reduce((a, t) => a + left[t] * (most[t] || 0), 0) < ev.dark) return false;
        for (const o of opts.values()) { if (!o.length) return false; if (!best || o.length < best.length) best = o; }
        best = best.slice().sort((a, b) => b[2] - a[2]);
      } else {
        const c = PZ.range(N).find((k) => !wall.has(k) && !placed.has(k));
        best = [[kinds[0], c, 0]];
      }
      for (const [t, c] of best) {
        placed.set(c, t); left[t]--; placements++;
        if (rec()) return true;
        placed.delete(c); left[t]++;
      }
      return false;
    };
    rec();
    const cells = N - wall.size, pieces = p.pieces.length;
    // 두 번째 흉내: 센 말부터, 새로 가장 많이 밝히는 자리 (위 셋 가운데 아무거나)에 놓고, 안 되면 처음부터 다시.
    // 여러 사람(무작위 20번)이 처음 성공하기까지 걸린 시도 수의 중간값
    const ORD = ['Q', 'R', 'B', 'N', 'K'], tries = [], rnd = PZ.rng(7);
    for (let who = 0; who < 20; who++) {
      let att = 0;
      for (; att < 300; att++) {
        const pl = new Map();
        for (const t of p.pieces.slice().sort((a, b) => ORD.indexOf(a) - ORD.indexOf(b))) {
          const ev = P.evaluate(p, pl), sc = [];
          for (let c = 0; c < N; c++) {
            if (wall.has(c) || pl.has(c)) continue;
            pl.set(c, t);
            const e2 = P.evaluate(p, pl);
            pl.delete(c);
            sc.push([ev.dark - e2.dark + rnd() * 0.5, c]);
          }
          sc.sort((a, b) => b[0] - a[0]);
          pl.set(sc[PZ.randInt(rnd, Math.min(3, sc.length))][1], t);
        }
        if (P.evaluate(p, pl).done) break;
      }
      tries.push(att + 1);
    }
    tries.sort((a, b) => a - b);
    const att = tries[10];
    // 사람은 두 방법(어려운 칸부터 따져 보기, 눈대중으로 크게 놓아 보기)을 섞어 쓰므로 더 빨리 끝나는 쪽을 걸린 시간으로 본다
    const Tdfs = 4 * cells + 6 * pieces + 15 * (placements - pieces), Tgreedy = 4 * cells + 6 * pieces * att;
    return { cells, pieces, back: placements - pieces, pover: over, att, Tdfs, Tgreedy, T: Math.min(Tdfs, Tgreedy) };
  },
};

// 사람이 푸는 시간 추정 (초): 칸 하나 두기 2초, 1단계로 안 보이는 칸은 훑기 2초 더,
// "여기 두면?" 한 번 15초, 2단계로도 못 푸는 칸은 찍고 확인하기 40초. 최소 수 퍼즐은 한 수에 6초
const estT = (r) => (r.cells != null ? 2 * r.cells * (2 - r.L1) + 15 * r.L2 + 40 * r.left * r.cells : r.min != null ? 6 * r.min : null);

// 판 하나의 사람 시간 추정. 모형이 없는 퍼즐은 null
function humanT(id, p) {
  const P = get(id), a = ADAPT[id], row = {};
  if (p.min != null) row.min = p.min;
  if (a) {
    const G = grader(P, a, p);
    row.cells = G.vars.length;
    const dd = deduce(G);
    Object.assign(row, { L1: dd.l1, L2: dd.l2, left: dd.left });
  }
  if (PLAYERS[id]) Object.assign(row, PLAYERS[id](P, p));
  else row.T = estT(row);
  return row.T;
}

module.exports = { PZ, get, ADAPT, PLAYERS, grader, deduce, trial, estT, humanT };
