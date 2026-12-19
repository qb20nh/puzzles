// 왕관 놓기 (구역마다 하나 / Star Battle 1개짜리 계열)
// 문제: { n, region: n×n (0..n-1) }  풀이 값: 0 빈칸, 1 ×표, 2 왕관
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  function solveCount(p, limit = 2, budget = 2e6, sols) {
    const n = p.n;
    let count = 0, nodes = 0, colU = 0, regU = 0;
    const cols = [];
    const rec = (r, prev) => {
      if (++nodes > budget) return true;
      if (r === n) { count++; if (sols) sols.push(cols.slice()); return count >= limit; }
      for (let c = 0; c < n; c++) {
        const reg = p.region[r][c];
        if (colU & (1 << c) || regU & (1 << reg) || (prev >= 0 && Math.abs(prev - c) <= 1)) continue;
        colU |= 1 << c; regU |= 1 << reg; cols[r] = c;
        const stop = rec(r + 1, c);
        colU &= ~(1 << c); regU &= ~(1 << reg);
        if (stop) return true;
      }
      return false;
    };
    rec(0, -1);
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 6 }, normal: { n: 8 }, hard: { n: 10 } };

  // 왕관 자리 (행마다 하나, 열마다 하나, 서로 닿지 않게)
  function placeQueens(n, r) {
    const cols = [];
    const used = new Set();
    const rec = (row) => {
      if (row === n) return true;
      for (const c of PZ.shuffle(r, PZ.range(n))) {
        if (used.has(c) || (row && Math.abs(cols[row - 1] - c) <= 1)) continue;
        used.add(c); cols.push(c);
        if (rec(row + 1)) return true;
        used.delete(c); cols.pop();
      }
      return false;
    };
    rec(0);
    return cols;
  }

  // 왕관 자리를 씨앗으로 구역을 무작위로 키운다
  function growRegions(n, cols, r) {
    const region = PZ.grid(n, n, -1);
    const frontier = [];
    cols.forEach((c, i) => { region[i][c] = i; frontier.push([i, c]); });
    let left = n * n - n;
    while (left) {
      const k = PZ.randInt(r, frontier.length);
      const [y, x] = frontier[k];
      const opts = PZ.DIRS.map(([dy, dx]) => [y + dy, x + dx]).filter(([a, b]) => a >= 0 && a < n && b >= 0 && b < n && region[a][b] < 0);
      if (!opts.length) { frontier.splice(k, 1); continue; }
      const [a, b] = opts[PZ.randInt(r, opts.length)];
      region[a][b] = region[y][x];
      frontier.push([a, b]);
      left--;
    }
    return region;
  }

  // 다른 답이 나오면, 그 답의 왕관 칸 하나를 옆 구역에 넘겨 그 답을 막는다
  function generate(diff, r) {
    const { n } = DIFF[diff];
    for (;;) {
      const cols = placeQueens(n, r);
      const region = growRegions(n, cols, r);
      const q = { n, region };
      for (let it = 0; it < 300; it++) {
        const sols = [];
        const cnt = solveCount(q, 2, 2e6, sols);
        if (cnt === 1) return q;
        if (cnt < 0) break;
        const alt = sols.find((s) => s.some((c, i) => c !== cols[i]));
        const cand = PZ.shuffle(r, PZ.range(n).filter((i) => alt[i] !== cols[i]).map((i) => [i, alt[i]]));
        let moved = false;
        for (const [y, x] of cand) {
          const old = region[y][x];
          const nbr = PZ.shuffle(r, PZ.DIRS.map(([dy, dx]) => [y + dy, x + dx]).filter(([a, b]) => a >= 0 && a < n && b >= 0 && b < n && region[a][b] !== old));
          for (const [a, b] of nbr) {
            region[y][x] = region[a][b];
            if (PZ.connected(n, n, (i, j) => region[i][j] === old)) { moved = true; break; }
            region[y][x] = old;
          }
          if (moved) break;
        }
        if (!moved) break;
      }
    }
  }

  // 규칙 검사: 줄·열·구역마다 왕관 하나, 왕관끼리 (대각선 포함) 닿지 않기
  function evaluate(p, g) {
    const n = p.n;
    const qs = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (g[i][j] === 2) qs.push([i, j]);
    const bad = PZ.grid(n, n, false);
    for (let a = 0; a < qs.length; a++)
      for (let b = a + 1; b < qs.length; b++) {
        const [y1, x1] = qs[a], [y2, x2] = qs[b];
        if (y1 === y2 || x1 === x2 || p.region[y1][x1] === p.region[y2][x2] || (Math.abs(y1 - y2) <= 1 && Math.abs(x1 - x2) <= 1)) {
          bad[y1][x1] = bad[y2][x2] = true;
        }
      }
    const errors = bad.flat().filter(Boolean).length;
    return { bad, queens: qs.length, errors, done: qs.length === n && errors === 0 };
  }

  const REGION_COLORS = ['#f4c7c3', '#c6dcf5', '#cfe8c4', '#f8deb0', '#dccbef', '#bfe6e2', '#f2cde3', '#e3e3b8', '#d9c9b6', '#c9cff0'];
  const CROWN = 'M-3.2,1.8 L-3.6,-2.2 L-1.6,-0.2 L0,-3 L1.6,-0.2 L3.6,-2.2 L3.2,1.8 Z M-3.2,2.6 L3.2,2.6 L3.2,3.4 L-3.2,3.4 Z';

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = PZ.grid(n, n, 0); // 사람이 둔 것: 0 빈칸, 1 ×, 2 왕관
    // 왕관이 놓이면 같은 줄·열·구역과 둘레 여덟 칸은 저절로 ×. 늘 왕관에서 다시 계산하므로 왕관을 치우면 같이 사라진다
    const autoX = () => {
      const out = PZ.grid(n, n, false);
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          if (g[i][j] !== 2) continue;
          for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++)
              if ((y !== i || x !== j) && (y === i || x === j || p.region[y][x] === p.region[i][j] || (Math.abs(y - i) <= 1 && Math.abs(x - j) <= 1))) out[y][x] = true;
        }
      return out;
    };
    let auto = autoX();
    const shown = (r, c) => (g[r][c] === 0 && auto[r][c] ? 1 : g[r][c]); // 보이는 상태
    let drag = null; // 빈칸에서 끌면 × 표시를 이어서
    PZ.dragCells(board, {
      down: ([r, c]) => { const s = shown(r, c); drag = { start: [r, c], painted: false, mark: s === 0 ? 1 : s === 1 ? 0 : -1 }; },
      over: ([r, c]) => {
        if (drag.mark < 0) return;
        if (!drag.painted) { drag.painted = true; const [a, b] = drag.start; if (g[a][b] !== 2) g[a][b] = drag.mark; }
        if (g[r][c] !== 2) g[r][c] = drag.mark;
        draw();
      },
      up: (_moved, cancelled) => {
        if (!drag.painted && !cancelled) { const [a, b] = drag.start; g[a][b] = (shown(a, b) + 1) % 3; } // 빈칸 → × → 왕관 → 빈칸 (저절로 생긴 ×는 누르면 바로 왕관)
        draw();
        api.changed();
      },
    });
    board.describe = ([r, c]) => ['빈칸', '×', '왕관'][shown(r, c)] + (g[r][c] === 0 && auto[r][c] ? ' (저절로)' : '') + `, ${p.region[r][c] + 1}번 구역`;
    function draw() {
      board.clear();
      auto = autoX();
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * S, y = M + r * S;
          PZ.el('rect', { x, y, width: S, height: S, class: 'qcell' + (g[r][c] === 2 && ev.bad[r][c] ? ' err' : ''), style: `fill:${REGION_COLORS[p.region[r][c] % REGION_COLORS.length]}` }, svg);
        }
      // 구역 경계는 굵게
      // 가는 칸 선은 칸마다 그리지 않고 한 모양으로 그린다 (반투명 선이 겹쳐 두 겹·진한 점이 생기지 않게)
      let grid = '';
      for (let i = 1; i < n; i++) grid += `M${M + i * S},${M}V${M + n * S}M${M},${M + i * S}H${M + n * S}`;
      PZ.el('path', { d: grid, class: 'qgrid' }, svg);
      PZ.regionWalls(svg, p.region, S, M);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const cx = M + c * S + S / 2, cy = M + r * S + S / 2;
          if (shown(r, c) === 1) PZ.el('path', { d: `M${cx - 1.4},${cy - 1.4}L${cx + 1.4},${cy + 1.4}M${cx + 1.4},${cy - 1.4}L${cx - 1.4},${cy + 1.4}`, class: 'qx' + (g[r][c] === 0 ? ' auto' : '') }, svg);
          if (g[r][c] === 2) PZ.el('path', { d: CROWN, transform: `translate(${cx},${cy - 0.2})`, class: 'crown' + (ev.bad[r][c] ? ' err' : '') }, svg);
        }
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => g,
      load: (s) => { g = s; draw(); },
      reset: () => { g = PZ.grid(n, n, 0); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: n - ev.queens, unit: '왕관' };
      },
    };
  }

  PZ.register({
    id: 'queens',
    title: '왕관 놓기',
    rules: '가로줄·세로줄·<b>색 구역</b>마다 왕관을 <b>꼭 하나씩</b> 놓으십시오. 왕관끼리는 <b>대각선으로도</b> 닿으면 안 됩니다.',
    howto: '칸을 누를 때마다 × → 왕관 → 빈칸으로 바뀝니다. ×는 "여기는 아니다"라는 메모입니다. 빈칸에서 누른 채 끌면 ×를 이어 칠합니다. 키보드로는 Tab으로 판에 들어가 화살표로 칸을 옮기고, Space나 Enter로 바꿉니다. Shift를 누른 채 화살표를 누르면 누른 채 끄는 것과 같습니다. 왕관을 놓으면 같은 줄·열·구역과 바로 둘레 칸에 ×가 저절로 생기고, 왕관을 치우면 함께 사라집니다.',
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    generate, solveCount, evaluate, mount,
  });
})();
