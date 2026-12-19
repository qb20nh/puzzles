// LITS (구역마다 네 칸 조각)
// 문제: { n, region: n×n (0..R-1) }
// 칸 상태: 0 모름, 1 칠함, 2 안 칠함(· 표시)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 네 칸 조각: 돌리고 뒤집은 모양을 모두 (모양 글자로 구분)
  const BASE = { L: [[0, 0], [1, 0], [2, 0], [2, 1]], I: [[0, 0], [0, 1], [0, 2], [0, 3]], T: [[0, 0], [0, 1], [0, 2], [1, 1]], S: [[0, 1], [0, 2], [1, 0], [1, 1]] };
  const norm = (cells) => {
    const my = Math.min(...cells.map((x) => x[0])), mx = Math.min(...cells.map((x) => x[1]));
    return cells.map(([y, x]) => [y - my, x - mx]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const SHAPES = [];
  const SHAPE_OF = new Map(); // 정규화한 모양 문자열 → 글자
  for (const [letter, base] of Object.entries(BASE)) {
    let cur = base;
    for (let f = 0; f < 2; f++) {
      for (let k = 0; k < 4; k++) {
        const nc = norm(cur), key = JSON.stringify(nc);
        if (!SHAPE_OF.has(key)) { SHAPE_OF.set(key, letter); SHAPES.push({ letter, cells: nc }); }
        cur = cur.map(([y, x]) => [x, -y]);
      }
      cur = cur.map(([y, x]) => [y, -x]);
    }
  }
  const letterOf = (cells, n) => SHAPE_OF.get(JSON.stringify(norm(cells.map((c) => [(c / n) | 0, c % n])))) || null;

  const nbOf = (n) => PZ.range(n * n).map((c) => PZ.DIRS.map(([dy, dx]) => { const r = ((c / n) | 0) + dy, k = (c % n) + dx; return r >= 0 && r < n && k >= 0 && k < n ? r * n + k : -1; }).filter((x) => x >= 0));
  const winsOf = (n) => PZ.range(n * n).map((c) => {
    const r = (c / n) | 0, k = c % n, out = [];
    for (const [a, b] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
      const y = r + a, x = k + b;
      if (y >= 0 && x >= 0 && y < n - 1 && x < n - 1) out.push([y * n + x, y * n + x + 1, y * n + x + n, y * n + x + n + 1]);
    }
    return out;
  });

  // 구역 안에 들어가는 조각 자리들
  function placementsOf(p) {
    const n = p.n, R = Math.max(...p.region.flat()) + 1, out = PZ.range(R).map(() => []);
    for (const { letter, cells } of SHAPES)
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const abs = cells.map(([y, x]) => [r + y, c + x]);
          if (abs.some(([y, x]) => y >= n || x >= n)) continue;
          const g = p.region[abs[0][0]][abs[0][1]];
          if (abs.every(([y, x]) => p.region[y][x] === g)) out[g].push({ letter, cells: abs.map(([y, x]) => y * n + x) });
        }
    return out;
  }

  function solveCount(p, limit = 2, budget = 3e4, sols) {
    const n = p.n, N = n * n, nb = nbOf(n), wins = winsOf(n);
    const reg = p.region.flat(), all = placementsOf(p), R = all.length;
    const shaded = new Uint8Array(N), letter = new Array(N).fill(null);
    const fits = (pl) => {
      for (const c of pl.cells) shaded[c] = 1;
      let ok = true;
      for (const c of pl.cells) {
        if (wins[c].some((w) => w.every((x) => shaded[x]))) { ok = false; break; }
        if (nb[c].some((o) => reg[o] !== reg[pl.cells[0]] && letter[o] === pl.letter)) { ok = false; break; }
      }
      for (const c of pl.cells) shaded[c] = 0;
      return ok;
    };
    const connectable = (remaining) => {
      const pot = new Uint8Array(N);
      let s = -1, total = 0;
      for (let c = 0; c < N; c++) if (shaded[c]) { pot[c] = 1; total++; if (s < 0) s = c; }
      for (const list of remaining) for (const pl of list) for (const c of pl.cells) pot[c] = 1;
      if (s < 0) return true;
      const seen = new Uint8Array(N), st = [s];
      seen[s] = 1;
      let got = 0;
      while (st.length) {
        const c = st.pop();
        if (shaded[c]) got++;
        for (const o of nb[c]) if (pot[o] && !seen[o]) { seen[o] = 1; st.push(o); }
      }
      return got === total;
    };
    let count = 0, nodes = 0;
    const rec = (cands) => {
      if (++nodes > budget) return true;
      // 남은 구역 가운데 둘 자리가 가장 적은 곳
      let best = -1;
      for (let g = 0; g < R; g++) if (cands[g] && (best < 0 || cands[g].length < cands[best].length)) best = g;
      if (best < 0) {
        if (!connectable([])) return false;
        count++;
        if (sols) sols.push(Uint8Array.from(shaded));
        return count >= limit;
      }
      for (const pl of cands[best]) {
        for (const c of pl.cells) { shaded[c] = 1; letter[c] = pl.letter; }
        const next = cands.map((list, g) => (g === best || !list ? null : list.filter(fits)));
        if (next.every((list, g) => !cands[g] || g === best || list.length) && connectable(next.filter(Boolean))) {
          if (rec(next)) { for (const c of pl.cells) { shaded[c] = 0; letter[c] = null; } return true; }
        }
        for (const c of pl.cells) { shaded[c] = 0; letter[c] = null; }
      }
      return false;
    };
    if (all.some((l) => !l.length)) return 0;
    rec(all.map((l) => l.slice()));
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 6 }, normal: { n: 8 }, hard: { n: 9 } };

  // 판 크기별로 모든 조각 자리 (한 번만 계산)
  const ALL_SPOTS = new Map();
  const spotsFor = (n) => {
    if (!ALL_SPOTS.has(n)) {
      const out = [];
      for (const { letter, cells } of SHAPES)
        for (let r0 = 0; r0 < n; r0++)
          for (let c0 = 0; c0 < n; c0++)
            if (cells.every(([y, x]) => r0 + y < n && c0 + x < n)) out.push([letter, cells.map(([y, x]) => (r0 + y) * n + c0 + x)]);
      ALL_SPOTS.set(n, out);
    }
    return ALL_SPOTS.get(n);
  };

  // 1) 조건에 맞게 네 칸 조각을 이어 붙이고 2) 조각마다 구역을 키워 판을 나눈 뒤
  // 3) 다른 답이 있으면 그 답의 조각 칸 하나를 옆 구역으로 넘겨 막는다
  function generate(diff, r) {
    const { n } = DIFF[diff], N = n * n, nb = nbOf(n), wins = winsOf(n);
    for (;;) {
      const shaded = new Uint8Array(N), letter = new Array(N).fill(null), owner = new Int16Array(N).fill(-1);
      const pieces = [];
      const target = Math.round(N / 5.5);
      const ok = (cells, L) => cells.every((c) => !shaded[c] && !nb[c].some((o) => letter[o] === L && !cells.includes(o)))
        && (() => { for (const c of cells) shaded[c] = 1; const bad = cells.some((c) => wins[c].some((w) => w.every((x) => shaded[x]))); for (const c of cells) shaded[c] = 0; return !bad; })();
      // 이미 놓은 조각에 맞닿는 자리 가운데 조건에 맞는 것을 모두 모아 하나를 고른다
      for (;;) {
        const cands = spotsFor(n).filter(([L, ids]) => (!pieces.length || ids.some((c) => nb[c].some((o) => shaded[o]))) && ok(ids, L));
        if (!cands.length || pieces.length >= target) break;
        const [L, ids] = cands[PZ.randInt(r, cands.length)];
        for (const c of ids) { shaded[c] = 1; letter[c] = L; owner[c] = pieces.length; }
        pieces.push(ids);
      }
      if (pieces.length < target * 0.85) continue;
      // 구역 키우기 (막히면 같은 조각 배치로 몇 번 다시 키운다)
      for (let regrow = 0; regrow < 6; regrow++) {
        const region = Int16Array.from(owner);
        const frontier = [];
        for (let c = 0; c < N; c++) if (region[c] >= 0) for (const o of nb[c]) if (region[o] < 0) frontier.push([o, region[c]]);
        while (frontier.length) {
          const [c, g] = frontier.splice(PZ.randInt(r, frontier.length), 1)[0];
          if (region[c] >= 0) continue;
          region[c] = g;
          for (const o of nb[c]) if (region[o] < 0) frontier.push([o, g]);
        }
        const p = { n, region: PZ.range(n).map((i) => Array.from(region.slice(i * n, i * n + n))) };
        // 답 수(8개까지 셈)가 늘지 않는 이동만 받아들이며 1개가 될 때까지
        let sols = [], cnt = solveCount(p, 8, 3e4, sols);
        for (let it = 0; it < 60 && cnt !== 1; it++) {
          if (cnt < 1) break;
          const alt = sols.find((x) => x.some((v, c) => v !== shaded[c]));
          // 다른 답에서 칠했지만 우리 답에서는 안 칠한 칸을 옆 구역으로. 옮길 수 없으면 그 구역의 다른 빈 칸이라도
          const diffCells = PZ.shuffle(r, PZ.range(N).filter((c) => alt[c] && !shaded[c]));
          const diffRegions = new Set(diffCells.map((c) => p.region[(c / n) | 0][c % n]));
          const spare = PZ.shuffle(r, PZ.range(N).filter((c) => !shaded[c] && !alt[c] && diffRegions.has(p.region[(c / n) | 0][c % n])));
          let moved = false;
          for (const c of diffCells.concat(spare)) {
            const y = (c / n) | 0, x = c % n, from = p.region[y][x];
            for (const o of PZ.shuffle(r, nb[c].slice())) {
              const to = p.region[(o / n) | 0][o % n];
              if (to === from) continue;
              p.region[y][x] = to;
              if (PZ.connected(n, n, (a2, b2) => p.region[a2][b2] === from)) {
                const s2 = [], c2 = solveCount(p, 8, 3e4, s2);
                if (c2 >= 1 && c2 <= cnt) { cnt = c2; sols = s2; moved = true; break; }
              }
              p.region[y][x] = from;
            }
            if (moved) break;
          }
          if (!moved) break;
        }
        if (cnt === 1) return p;
      }
    }
  }

  // ---------- 규칙 검사 ----------
  function evaluate(p, g) {
    const n = p.n, N = n * n, nb = nbOf(n), reg = p.region.flat(), R = Math.max(...reg) + 1;
    const bad = new Array(N).fill(false), shapeOf = new Array(R).fill(null);
    let errors = 0, left = 0;
    for (let k = 0; k < R; k++) {
      const cells = PZ.range(N).filter((c) => reg[c] === k && g[c] === 1);
      if (cells.length > 4) { for (const c of cells) bad[c] = true; errors++; }
      else if (cells.length === 4) {
        shapeOf[k] = letterOf(cells, n);
        if (!shapeOf[k]) { for (const c of cells) bad[c] = true; errors++; }
      }
      if (!shapeOf[k]) left++;
    }
    for (let c = 0; c < N; c++) {
      if (g[c] !== 1) continue;
      const r = (c / n) | 0, k = c % n;
      if (r < n - 1 && k < n - 1 && g[c + 1] === 1 && g[c + n] === 1 && g[c + n + 1] === 1) { bad[c] = bad[c + 1] = bad[c + n] = bad[c + n + 1] = true; errors++; }
      for (const o of nb[c]) {
        const a = shapeOf[reg[c]], b = shapeOf[reg[o]];
        if (reg[o] !== reg[c] && g[o] === 1 && a && a === b) { bad[c] = true; if (o > c) errors++; }
      }
    }
    const connected = PZ.connected(n, n, (a, b) => g[a * n + b] === 1);
    return { bad, errors, left, connected, shapeOf, done: !errors && !left && connected };
  }

  const TINT = { L: '#d98b3a', I: '#3a8fd9', T: '#8d5bbf', S: '#3c9d5d' };

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = new Array(n * n).fill(0);
    let paint = 0;
    PZ.dragCells(board, {
      down: ([r, c]) => { paint = g[r * n + c] = (g[r * n + c] + 1) % 3; draw(); }, // 모름 → 칠함 → · → 모름
      over: ([r, c]) => { g[r * n + c] = paint; draw(); },
      up: () => api.changed(),
    });
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const k = r * n + c, x = M + c * S, y = M + r * S, v = g[k];
          const shape = v === 1 ? ev.shapeOf[p.region[r][c]] : null;
          PZ.el('rect', { x, y, width: S, height: S, class: 'lcell' + (v === 1 ? ' on' : '') + (ev.bad[k] ? ' err' : ''), style: shape && !ev.bad[k] ? `fill:${TINT[shape]}` : undefined }, svg);
          if (v === 2) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.7, class: 'tpdot' }, svg);
          if (shape && !ev.bad[k]) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'lletter' }, svg, shape);
        }
      PZ.regionWalls(svg, p.region, S, M);
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
    }
    draw();
    return {
      reset: () => { g = new Array(n * n).fill(0); draw(); api.changed(); },
      key: () => false,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: ev.left, unit: '구역', note: !ev.left && !ev.errors && !ev.connected ? '칠한 칸이 모두 이어져야 합니다.' : undefined };
      },
    };
  }

  PZ.register({
    id: 'lits',
    title: '네 칸 조각 칠하기',
    rules: '굵은 선으로 나뉜 <b>구역마다 네 칸</b>을 칠해 <b>L·I·T·S 모양</b> 조각을 하나씩 만드십시오 (돌리거나 뒤집어도 같은 모양). <b>같은 모양 조각</b>끼리는 맞닿으면 안 되고, 칠한 칸은 모두 <b>이어져</b> 있어야 하며, <b>2×2로 뭉치면 안 됩니다</b>.',
    howto: '칸을 누를 때마다 칠함 → ·(안 칠함 표시) → 빈칸으로 바뀝니다. 누른 채 끌면 이어서 바꿉니다. 구역에 맞는 조각이 완성되면 모양 글자와 색이 나옵니다.',
    diffs: { easy: '6×6', normal: '8×8', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
