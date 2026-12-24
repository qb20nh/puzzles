// 조각 스도쿠 (구역 모양이 제각각인 스도쿠)
// 문제: { n, region: n×n (0..n-1), givens: n×n }
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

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
        const k = PZ.popcount(m);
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
      if (PZ.connected(n, n, (a, b) => region[a][b] === A) && PZ.connected(n, n, (a, b) => region[a][b] === B)) done++;
      else { region[y][x] = A; region[cy][cx] = B; }
    }
    return region;
  }

  const DIFF = { easy: { n: 6, keep: 0.3, swaps: 40 }, normal: { n: 9, keep: 0.36, swaps: 120 }, hard: { n: 9, keep: 0.31, swaps: 200 } };

  function generate(diff, r) {
    const { n, keep, swaps } = DIFF[diff];
    for (;;) {
      const region = makeRegions(n, r, swaps);
      const out = [];
      if (search({ n, region, givens: PZ.grid(n, n, 0) }, 1, 2e5, r, out) !== 1) continue;
      const givens = PZ.range(n).map((i) => out.slice(i * n, i * n + n));
      const p = { n, region, givens };
      PZ.removeGridClues(r, givens, () => isUnique(p, 2, 2e4), keep);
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

  // 이웃한 구역끼리 다른 색이 되도록 네 가지 색으로 칠하기 (지도는 늘 네 색이면 된다)
  function tint(p) {
    const n = p.n, adj = PZ.range(n).map(() => new Set());
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const a = p.region[i][j];
        if (j + 1 < n && p.region[i][j + 1] !== a) { adj[a].add(p.region[i][j + 1]); adj[p.region[i][j + 1]].add(a); }
        if (i + 1 < n && p.region[i + 1][j] !== a) { adj[a].add(p.region[i + 1][j]); adj[p.region[i + 1][j]].add(a); }
      }
    const col = new Array(n).fill(-1);
    const order = PZ.range(n).toSorted((a, b) => adj[b].size - adj[a].size); // 이웃이 많은 구역부터
    const go = (k) => {
      if (k === n) return true;
      const a = order[k];
      for (let c = 0; c < TINTS.length; c++) {
        if ([...adj[a]].some((b) => col[b] === c)) continue;
        col[a] = c;
        if (go(k + 1)) return true;
      }
      col[a] = -1;
      return false;
    };
    go(0);
    return col;
  }
  // 색약이 있어도 이웃 구역이 확실히 갈리도록 밝기를 크게 다르게 하고, 색은 노랑·파랑 축(적록 색약에도 보이는)으로 고른다.
  // 흰색 L*100, 노랑 91, 파랑 87, 회갈색 82. 어느 색각이든 둘 사이 색차(ΔE)가 12 이상
  // 구역 바탕: 흰 칸과 노랑·파랑·회색을 옅게 섞은 칸 (style.css의 .cell.jig). 써넣은 수·틀린 수가 어느 색 위에서도 APCA Lc 60 넘게
  const TINTS = ['var(--card)', PZ.COLORS[3], PZ.COLORS[1], 'var(--line)'];

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens, about: (r, c) => `${p.region[r][c] + 1}번 조각`, board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    const colors = tint(p);
    function draw() {
      board.clear();
      const ev = evaluate(p, entry.vals);
      const sel = entry.sel, sv = sel ? entry.vals[sel[0]][sel[1]] : 0;
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const isSel = sel && sel[0] === r && sel[1] === c;
          const same = sv && entry.vals[r][c] === sv;
          PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: 'cell' + (isSel ? ' sel' : ' jig'), style: isSel ? undefined : `--c:${TINTS[colors[p.region[r][c]]]}` }, svg);
          if (same && !isSel) PZ.el('circle', { cx: M + c * S + S / 2, cy: M + r * S + S / 2, r: 4, class: 'samering' }, svg); // 고른 칸과 같은 수: 구역색을 가리지 않게 동그라미로
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: M + c * S + S / 2, y: M + r * S + S / 2, class: 'num' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
        }
      PZ.regionWalls(svg, p.region, S, M);
      board.frame();
    }
    draw();
    return entry.controller(() => {
      const ev = evaluate(p, entry.vals);
      return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
    });
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'jigsaw',
    title: '조각 스도쿠',
    goal: '1부터 N까지의 수로 판을 채우십시오.',
    rules: [
      '가로줄·세로줄·<b>굵은 선 조각</b>마다 <b>1부터 N까지</b> 한 번씩 들어갑니다.',
    ],
    howto: [
      '칸을 누르고 숫자 단추나 숫자 키로 수를 넣습니다.',
      '고른 칸과 같은 수는 함께 표시됩니다.',
    ],
    diffs: { easy: '6×6', normal: '9×9', hard: '9×9 (힌트 적음)' },
    generate, solveCount, evaluate, mount,
  });
})();
