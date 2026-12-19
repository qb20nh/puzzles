// bun tests/difficulty.js [퍼즐id,...] [판수=8]
// 생성된 판의 "실제로 느끼는" 어려움을 서로 다른 방법으로 재서 쉬움 < 보통 < 어려움인지 봅니다.
//  기계  : 퍼즐 자체 풀이기가 답이 하나뿐인지 확인하는 데 든 시간 (ms)
//  추론  : 화면의 빨간 표시(evaluate)만 규칙으로 아는 사람 모형.
//          1단계 = 놓아 보자마자 틀리는 값을 지워 한 값만 남은 칸을 채움,
//          2단계 = "여기 이걸 두면?" 하고 1단계로 끝까지 밀어 보아 막히면 그 값을 지움.
//          L1 = 1단계만으로 푼 칸 비율, L2 = 2단계로 지운 값 수, 남음 = 2단계로도 못 푼 칸 비율 (찍어야 함)
//  시행  : 후보가 가장 적은 칸부터 두어 보고 빨간 표시가 나면 되돌리는 사람 모형. 둔 횟수와 그중 고른 (후보 둘 이상) 비율
//  일량  : 채워야 할 칸(결정) 수, 처음 주어진 정보 비율
//  수    : 최소 수가 있는 퍼즐(블록 밀기·기울이기)의 최소 수
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = path.join(__dirname, '..', 'js');
const ctx = vm.createContext({ console, Date, Math, JSON });
const load = (f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f });
['common.js', 'entry.js', 'catalog.js'].forEach(load);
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
function lineParts(n, h, S) {
  const N = n * h, par = PZ.range(N), f = (x) => (par[x] === x ? x : (par[x] = f(par[x])));
  const open = new Uint8Array(N);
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
    const at = (r, c) => (r < 0 || r >= h || c < 0 || c >= w ? 0 : S[r * w + c]);
    const straight = (v) => v - 1 === 5 || v - 1 === 10;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const kind = p.pearls[r][c], v = S[r * w + c];
      if (!kind || !v) continue;
      if (v === 1) return true; // 진주는 선이 지나야 한다
      const m = v - 1, legs = [0, 1, 2, 3].filter((d) => m & (1 << d));
      if (kind === 2) {
        if (straight(v)) return true;
        for (const d of legs) { const u = at(r + DIRS[d][0], c + DIRS[d][1]); if (u && (u - 1) !== ((1 << d) | (1 << ((d + 2) % 4)))) return true; }
      } else {
        if (!straight(v)) return true;
        const ends = legs.map((d) => at(r + DIRS[d][0], c + DIRS[d][1]));
        if (ends.every((u) => u && straight(u))) return true;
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
  binairo: { init: (p) => Int16Array.from(p.givens.flat()), dom: () => [1, 2], view: (p, S) => flat2(p.n, S) },
  futoshiki: latin('futoshiki'),
  skyscraper: latin('skyscraper', {
    // 줄 논리: 줄마다 단서(양 끝)와 지금 쓴 수에 맞는 높이 배열이 하나라도 남아 있어야 한다 (사람이 줄 하나씩 따지는 것)
    bad: (p, S) => {
      const n = p.n;
      if (!p._perms) { const out = [], a = PZ.range(n).map((x) => x + 1); const rec = (k) => { if (k === n) { out.push(a.slice()); return; } for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; rec(k + 1); [a[k], a[i]] = [a[i], a[k]]; } }; rec(0); p._perms = out; }
      const vis = (line) => { let t = 0, c = 0; for (const v of line) if (v > t) { t = v; c++; } return c; };
      const lines = [];
      for (let i = 0; i < n; i++) {
        lines.push([PZ.range(n).map((j) => i * n + j), p.left && p.left[i], p.right && p.right[i]]);
        lines.push([PZ.range(n).map((j) => j * n + i), p.top && p.top[i], p.bottom && p.bottom[i]]);
      }
      for (const [idx, a, b] of lines) {
        const ok = p._perms.some((pm) => idx.every((c, t) => !S[c] || S[c] === pm[t]) && (!a || vis(pm) === a) && (!b || vis(pm.slice().reverse()) === b));
        if (!ok) return true;
      }
      return false;
    },
  }),
  jigsaw: latin('jigsaw'),
  numbrix: latin('numbrix', {
    // 놓인 두 수 a<b는 맨해튼 거리가 b-a 이하이고 홀짝이 맞아야 이어질 수 있다
    bad: (p, S) => {
      const n = p.n, pos = [];
      S.forEach((v, c) => { if (v) pos.push([v, (c / n) | 0, c % n]); });
      pos.sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < pos.length; i++) { const [a, y1, x1] = pos[i - 1], [b, y2, x2] = pos[i]; const d = Math.abs(y1 - y2) + Math.abs(x1 - x2); if (d > b - a || (b - a - d) % 2) return true; }
      if (pos.length && (pos[0][0] - 1 > 2 * n || n * n - pos[pos.length - 1][0] > 2 * n * n)) return false;
      return false;
    }, dom: (p, S) => { const used = new Set(S); return PZ.range(p.n * p.n).map((v) => v + 1).filter((v) => !used.has(v)); } }),
  kakuro: {
    init: (p) => Int16Array.from(p.white.flat().map((w) => (w ? 0 : -1))),
    dom: () => [1, 2, 3, 4, 5, 6, 7, 8, 9],
    view: (p, S) => PZ.range(p.h).map((i) => Array.from(S.slice(i * p.w, i * p.w + p.w), (v) => Math.max(0, v))),
    // 조합 지식: 남은 칸을 아직 안 쓴 숫자로 채워 합을 맞출 수 있어야 한다 (가장 작은/큰 조합 사이)
    bad: (p, S) => {
      for (const ru of p.runs) {
        let s = 0, m = 0; const used = new Set();
        for (const [y, x] of ru.cells) { const v = S[y * p.w + x]; if (v > 0) { s += v; used.add(v); } else m++; }
        if (!m) continue;
        const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !used.has(d));
        const lo = free.slice(0, m).reduce((a, b) => a + b, 0), hi = free.slice(-m).reduce((a, b) => a + b, 0);
        if (ru.sum - s < lo || ru.sum - s > hi) return true;
      }
      return false;
    },
  },
  hitori: { init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => Array.from(S) },
  tapa: { init: (p) => Int16Array.from(p.clues.flat().map((c) => (c ? -1 : 0))), dom: () => [1, 2], view: (p, S) => Array.from(S, (v) => Math.max(0, v)) },
  seen: {
    init: (p) => Int16Array.from(p.cells.flat().map((v) => (v > 0 ? 1 : v < 0 ? 2 : 0))),
    dom: () => [1, 2], view: (p, S) => Array.from(S),
  },
  nonogram: { init: (p) => new Int16Array(p.rows.length * p.cols.length), dom: () => [1, 2], view: (p, S) => Array.from(S), prep: (p) => ({ h: p.rows.length, w: p.cols.length, ...p }) },
  queens: {
    init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => flat2(p.n, S),
    // 화면은 줄·열·구역에 왕관이 하나도 들어갈 수 없게 된 것을 표시하지 않으므로, 사람이 보는 대로 더한다
    bad: (p, S) => {
      const n = p.n, open = new Map();
      for (let c = 0; c < n * n; c++) {
        if (S[c] === 1) continue;
        for (const k of ['r' + ((c / n) | 0), 'c' + (c % n), 'g' + p.region[(c / n) | 0][c % n]]) open.set(k, 1);
      }
      return open.size < 3 * n;
    },
  },
  lits: {
    init: (p) => new Int16Array(p.n * p.n), dom: () => [1, 2], view: (p, S) => Array.from(S),
    // 구역마다 칠할 수 있는 칸이 넷보다 적으면 막힌 것 (화면에는 안 보이지만 규칙에서 바로 보인다)
    bad: (p, S) => {
      // 구역 안에 지금 칠한 칸을 모두 품고 · 칸을 피하는 네 칸 조각이 하나라도 남아 있어야 한다
      if (!p._tet) {
        const n = p.n, reg0 = p.region.flat(), nb = PZ.neighbours(n, n), byReg = new Map();
        reg0.forEach((k, c) => { if (!byReg.has(k)) byReg.set(k, []); byReg.get(k).push(c); });
        p._tet = [];
        for (const [, cells] of byReg) {
          const seen = new Set(), outs = [];
          const grow = (set) => {
            const key = set.slice().sort((x, y) => x - y).join();
            if (seen.has(key)) return; seen.add(key);
            if (set.length === 4) { outs.push(set.slice()); return; }
            for (const c of set) for (const d of nb[c]) if (reg0[d] === reg0[c] && !set.includes(d)) grow([...set, d]);
          };
          for (const c of cells) grow([c]);
          p._tet.push({ cells, outs });
        }
      }
      for (const { cells, outs } of p._tet) {
        const sh = cells.filter((c) => S[c] === 1);
        if (!outs.some((t) => sh.every((c) => t.includes(c)) && t.every((c) => S[c] !== 2))) return true;
      }
      const reg = p.region.flat(), room = new Map();
      reg.forEach((k, c) => { if (S[c] !== 2) room.set(k, (room.get(k) || 0) + 1); });
      for (const k of new Set(reg)) if ((room.get(k) || 0) < 4) return true;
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
  const bad = (S) => (a.ev && !a.view ? false : ev(S).errors > 0) || (a.bad ? a.bad(p, S) : false);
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
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[(b.length - 1) >> 1] : null; };
const ids = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : PZ.puzzles.map((x) => x.id);
const reps = +(process.argv[3] || 8);
const out = {};
for (const id of ids) {
  const P = get(id), a = ADAPT[id];
  out[id] = {};
  for (const d of ['easy', 'normal', 'hard']) {
    const rows = [];
    for (let s = 1; s <= reps; s++) {
      const p = P.generate(d, PZ.rng(1000 + s));
      const row = {};
      let t = process.hrtime.bigint();
      P.solveCount(p, 2);
      row.solveMs = Number(process.hrtime.bigint() - t) / 1e6;
      if (p.min != null) row.min = p.min;
      if (a) {
        const G = grader(P, a, p);
        row.cells = G.vars.length;
        row.given = 1 - G.vars.length / G.S0.length;
        const dd = deduce(G);
        Object.assign(row, { L1: dd.l1, L2: dd.l2, left: dd.left, dover: dd.over });
        const tr = trial(G);
        Object.assign(row, { placed: tr.placed, guess: tr.guess, tover: tr.over });
      }
      if (PLAYERS[id]) Object.assign(row, PLAYERS[id](P, p));
      else row.T = estT(row);
      if (process.env.VERBOSE) console.error(id, d, s, JSON.stringify(row));
      rows.push(row);
    }
    const keys = Object.keys(rows[0]);
    out[id][d] = Object.fromEntries(keys.map((k) => [k, typeof rows[0][k] === 'boolean' ? rows.filter((r) => r[k]).length : med(rows.map((r) => r[k]))]));
  }
  const f = (v) => (v == null ? '-' : typeof v === 'number' ? (Math.abs(v) < 1 && v !== 0 ? v.toFixed(2) : Math.round(v * 10) / 10) : v);
  const T = ['easy', 'normal', 'hard'].map((d) => out[id][d].T);
  console.log(id + (T[0] ? `   T ${T.map((x) => Math.round(x)).join('/')}s  ratio 1 : ${(T[1] / T[0]).toFixed(1)} : ${(T[2] / T[0]).toFixed(1)}  (steps ${(T[1] / T[0]).toFixed(1)}×, ${(T[2] / T[1]).toFixed(1)}×)` : ''));
  for (const d of ['easy', 'normal', 'hard']) console.log('  ' + d.padEnd(7) + Object.entries(out[id][d]).map(([k, v]) => `${k} ${f(v)}`).join('  '));
}
if (process.env.JSON_OUT) fs.writeFileSync(process.env.JSON_OUT, JSON.stringify(out, null, 1));
