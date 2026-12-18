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

  // 구역이 끊기지 않는지
  function connectedRegion(region, n, id) {
    const cells = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (region[i][j] === id) cells.push([i, j]);
    if (!cells.length) return false;
    const seen = new Set([cells[0].join()]), st = [cells[0]];
    while (st.length) {
      const [y, x] = st.pop();
      for (const [dy, dx] of PZ.DIRS) {
        const a = y + dy, b = x + dx, k = a + ',' + b;
        if (a >= 0 && a < n && b >= 0 && b < n && region[a][b] === id && !seen.has(k)) { seen.add(k); st.push([a, b]); }
      }
    }
    return seen.size === cells.length;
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
            if (connectedRegion(region, n, old)) { moved = true; break; }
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
    const svg = PZ.el('svg', { viewBox: `0 0 ${n * S + 2 * M} ${n * S + 2 * M}`, class: 'board' }, root);
    let g = PZ.grid(n, n, 0);
    let drag = null; // 빈칸에서 끌면 × 표시를 이어서
    const cellAt = (ev) => {
      const pt = PZ.svgPoint(svg, ev);
      const c = Math.floor((pt.x - M) / S), r = Math.floor((pt.y - M) / S);
      return r >= 0 && r < n && c >= 0 && c < n ? [r, c] : null;
    };
    svg.addEventListener('pointerdown', (ev) => {
      const c = cellAt(ev);
      if (!c) return;
      ev.preventDefault();
      drag = { start: c, last: c, moved: false, mark: g[c[0]][c[1]] === 0 ? 1 : g[c[0]][c[1]] === 1 ? 0 : -1 };
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag || drag.mark < 0) return;
      const c = cellAt(ev);
      if (!c || c.join() === drag.last.join()) return;
      if (!drag.moved) { drag.moved = true; const [a, b] = drag.start; if (g[a][b] !== 2) g[a][b] = drag.mark; }
      for (const [a, b] of PZ.cellsBetween(drag.last, c)) if (g[a][b] !== 2) g[a][b] = drag.mark;
      drag.last = c;
      draw();
    });
    svg.addEventListener('pointerup', () => {
      if (!drag) return;
      if (!drag.moved) { const [a, b] = drag.start; g[a][b] = (g[a][b] + 1) % 3; } // 빈칸 → × → 왕관 → 빈칸
      drag = null;
      draw();
      api.changed();
    });
    svg.addEventListener('pointercancel', () => { drag = null; draw(); });
    function draw() {
      svg.textContent = '';
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * S, y = M + r * S;
          PZ.el('rect', { x, y, width: S, height: S, class: 'qcell', style: `fill:${REGION_COLORS[p.region[r][c] % REGION_COLORS.length]}` }, svg);
        }
      // 구역 경계는 굵게
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * S, y = M + r * S;
          if (c < n - 1 && p.region[r][c] !== p.region[r][c + 1]) PZ.el('line', { x1: x + S, y1: y, x2: x + S, y2: y + S, class: 'qwall' }, svg);
          if (r < n - 1 && p.region[r][c] !== p.region[r + 1][c]) PZ.el('line', { x1: x, y1: y + S, x2: x + S, y2: y + S, class: 'qwall' }, svg);
        }
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const cx = M + c * S + S / 2, cy = M + r * S + S / 2;
          if (g[r][c] === 1) PZ.el('path', { d: `M${cx - 1.4},${cy - 1.4}L${cx + 1.4},${cy + 1.4}M${cx + 1.4},${cy - 1.4}L${cx - 1.4},${cy + 1.4}`, class: 'qx' }, svg);
          if (g[r][c] === 2) PZ.el('path', { d: CROWN, transform: `translate(${cx},${cy - 0.2})`, class: 'crown' + (ev.bad[r][c] ? ' err' : '') }, svg);
        }
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
    }
    draw();
    return {
      reset: () => { g = PZ.grid(n, n, 0); draw(); api.changed(); },
      key: () => false,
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
    howto: '칸을 누를 때마다 × → 왕관 → 빈칸으로 바뀝니다. ×는 "여기는 아니다"라는 메모입니다. 빈칸에서 누른 채 끌면 ×를 이어 칠합니다.',
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    a4: null,
    generate, solveCount, evaluate, mount,
  });
})();
