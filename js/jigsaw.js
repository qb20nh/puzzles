// 조각 스도쿠 (구역 모양이 제각각인 스도쿠)
// 문제: { n, region: n×n (0..n-1), givens: n×n }
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const popcount = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  // 행·열·구역 비트마스크로 가장 후보가 적은 칸부터 채우는 탐색
  function search(p, limit, budget, r, out) {
    const n = p.n, N = n * n, full = ((1 << n) - 1) << 1;
    const g = Int8Array.from(p.givens.flat());
    const reg = Int8Array.from(p.region.flat());
    const rowM = new Int32Array(n), colM = new Int32Array(n), regM = new Int32Array(n);
    for (let c = 0; c < N; c++) {
      const v = g[c];
      if (!v) continue;
      const b = 1 << v, y = (c / n) | 0, x = c % n;
      if (rowM[y] & b || colM[x] & b || regM[reg[c]] & b) return 0;
      rowM[y] |= b; colM[x] |= b; regM[reg[c]] |= b;
    }
    let count = 0, nodes = 0;
    const rec = () => {
      if (++nodes > budget) return true;
      let best = -1, bestMask = 0, bestN = 99;
      for (let c = 0; c < N; c++) {
        if (g[c]) continue;
        const m = full & ~(rowM[(c / n) | 0] | colM[c % n] | regM[reg[c]]);
        const k = popcount(m);
        if (k < bestN) { bestN = k; best = c; bestMask = m; if (k <= 1) break; }
      }
      if (best < 0) {
        count++;
        if (out && !out.length) out.push(...g);
        return count >= limit;
      }
      if (!bestN) return false;
      const y = (best / n) | 0, x = best % n, rg = reg[best];
      let vals = [];
      for (let v = 1; v <= n; v++) if (bestMask & (1 << v)) vals.push(v);
      if (r) vals = PZ.shuffle(r, vals);
      for (const v of vals) {
        const b = 1 << v;
        g[best] = v; rowM[y] |= b; colM[x] |= b; regM[rg] |= b;
        const stop = rec();
        g[best] = 0; rowM[y] &= ~b; colM[x] &= ~b; regM[rg] &= ~b;
        if (stop) return true;
      }
      return false;
    };
    rec();
    return nodes > budget ? -1 : count;
  }
  const solveCount = (p, limit = 2, budget = 2e5) => search(p, limit, budget);

  function regionConnected(region, n, id) {
    let start = null, total = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (region[i][j] === id) { total++; if (!start) start = [i, j]; }
    if (!start) return false;
    const seen = new Set([start.join()]), st = [start];
    while (st.length) {
      const [y, x] = st.pop();
      for (const [dy, dx] of PZ.DIRS) {
        const a = y + dy, b = x + dx;
        if (a >= 0 && a < n && b >= 0 && b < n && region[a][b] === id && !seen.has(a + ',' + b)) { seen.add(a + ',' + b); st.push([a, b]); }
      }
    }
    return seen.size === total;
  }

  // 네모 상자에서 시작해 이웃 구역끼리 칸을 맞바꾸며 모양을 흐트러뜨린다
  function makeRegions(n, r, swaps) {
    const bh = n === 6 ? 2 : 3, bw = n / bh;
    const region = PZ.grid(n, n, 0).map((row, i) => row.map((_, j) => Math.floor(i / bh) * (n / bw) + Math.floor(j / bw)));
    const inb = (a, b) => a >= 0 && a < n && b >= 0 && b < n;
    let done = 0;
    for (let t = 0; t < swaps * 30 && done < swaps; t++) {
      const y = PZ.randInt(r, n), x = PZ.randInt(r, n), A = region[y][x];
      const [dy, dx] = PZ.DIRS[PZ.randInt(r, 4)];
      if (!inb(y + dy, x + dx)) continue;
      const B = region[y + dy][x + dx];
      if (A === B) continue;
      // B 구역 칸 가운데 A와 닿은 칸 하나를 A로 넘긴다
      const cands = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (region[i][j] !== B) continue;
        if (PZ.DIRS.some(([ey, ex]) => inb(i + ey, j + ex) && region[i + ey][j + ex] === A && !(i + ey === y && j + ex === x))) cands.push([i, j]);
      }
      if (!cands.length) continue;
      const [cy, cx] = cands[PZ.randInt(r, cands.length)];
      region[y][x] = B; region[cy][cx] = A;
      if (regionConnected(region, n, A) && regionConnected(region, n, B)) done++;
      else { region[y][x] = A; region[cy][cx] = B; }
    }
    return region;
  }

  const DIFF = { easy: { n: 6, keep: 0.42, swaps: 40 }, normal: { n: 9, keep: 0.36, swaps: 120 }, hard: { n: 9, keep: 0, swaps: 200 } };

  function generate(diff, r) {
    const { n, keep, swaps } = DIFF[diff];
    for (;;) {
      const region = makeRegions(n, r, swaps);
      const out = [];
      if (search({ n, region, givens: PZ.grid(n, n, 0) }, 1, 2e5, r, out) !== 1) continue;
      const givens = PZ.range(n).map((i) => out.slice(i * n, i * n + n));
      const p = { n, region, givens };
      const minKeep = Math.ceil(n * n * keep);
      let left = n * n;
      for (const c of PZ.shuffle(r, PZ.range(n * n))) {
        if (left <= minKeep) break;
        const i = (c / n) | 0, j = c % n, old = givens[i][j];
        givens[i][j] = 0;
        if (solveCount(p, 2, 2e4) === 1) left--;
        else givens[i][j] = old;
      }
      return p;
    }
  }

  function evaluate(p, g) {
    const n = p.n;
    const bad = PZ.grid(n, n, false);
    let filled = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = g[i][j];
        if (!v) continue;
        filled++;
        for (let a = 0; a < n; a++)
          for (let b = 0; b < n; b++) {
            if ((a === i && b === j) || g[a][b] !== v) continue;
            if (a === i || b === j || p.region[a][b] === p.region[i][j]) bad[i][j] = true;
          }
      }
    const errors = bad.flat().filter(Boolean).length;
    return { bad, filled, errors, done: filled === n * n && !errors };
  }

  // 이웃한 구역끼리 다른 색이 되도록 칠하기
  function tint(p) {
    const n = p.n, adj = PZ.range(n).map(() => new Set());
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = p.region[i][j];
        if (j + 1 < n && p.region[i][j + 1] !== a) { adj[a].add(p.region[i][j + 1]); adj[p.region[i][j + 1]].add(a); }
        if (i + 1 < n && p.region[i + 1][j] !== a) { adj[a].add(p.region[i + 1][j]); adj[p.region[i + 1][j]].add(a); }
      }
    const col = new Array(n).fill(-1);
    for (let a = 0; a < n; a++) {
      const used = new Set([...adj[a]].map((b) => col[b]));
      let c = 0;
      while (used.has(c)) c++;
      col[a] = c;
    }
    return col;
  }
  const TINTS = ['#ffffff', '#efe9dc', '#e2ebf3', '#f3e6ea', '#e6f0e2', '#eee6f4'];

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const svg = PZ.el('svg', { viewBox: `0 0 ${n * S + 2 * M} ${n * S + 2 * M}`, class: 'board' }, root);
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    PZ.keypad(api.pad, PZ.digitKeys(n), (v) => entry.put(v));
    const colors = tint(p);
    svg.addEventListener('pointerdown', (ev) => {
      const pt = PZ.svgPoint(svg, ev);
      const c = Math.floor((pt.x - M) / S), r = Math.floor((pt.y - M) / S);
      if (r >= 0 && r < n && c >= 0 && c < n) entry.select(r, c);
    });
    function draw() {
      svg.textContent = '';
      const ev = evaluate(p, entry.vals);
      const sel = entry.sel, sv = sel ? entry.vals[sel[0]][sel[1]] : 0;
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const isSel = sel && sel[0] === r && sel[1] === c;
          const same = sv && entry.vals[r][c] === sv;
          PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: 'cell' + (isSel ? ' sel' : same ? ' same' : ''), style: isSel || same ? undefined : `fill:${TINTS[colors[p.region[r][c]] % TINTS.length]}` }, svg);
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: M + c * S + S / 2, y: M + r * S + S / 2, class: 'num' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
        }
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * S, y = M + r * S;
          if (c < n - 1 && p.region[r][c] !== p.region[r][c + 1]) PZ.el('line', { x1: x + S, y1: y, x2: x + S, y2: y + S, class: 'qwall' }, svg);
          if (r < n - 1 && p.region[r][c] !== p.region[r + 1][c]) PZ.el('line', { x1: x, y1: y + S, x2: x + S, y2: y + S, class: 'qwall' }, svg);
        }
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
    }
    draw();
    return {
      reset: () => entry.reset(),
      key: (e) => entry.key(e),
      check: () => {
        const ev = evaluate(p, entry.vals);
        return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
      },
    };
  }

  PZ.register({
    id: 'jigsaw',
    title: '조각 스도쿠',
    rules: '가로줄·세로줄·<b>굵은 선으로 나뉜 조각</b>마다 <b>1부터 N까지</b> 한 번씩 들어갑니다. 조각 모양은 네모가 아니라 제각각입니다.',
    howto: '칸을 누르고 아래 숫자 단추(또는 키보드 숫자)로 수를 넣습니다. 고른 칸과 같은 수는 함께 표시됩니다.',
    diffs: { easy: '6×6', normal: '9×9', hard: '9×9 (힌트 적음)' },
    generate, solveCount, evaluate, mount,
  });
})();
