// 보이는 칸 세기 (Kurodoko 계열)
// 문제: { n, cells: n×n }  0 = 빈칸, -1 = 주어진 벽, k>0 = 숫자가 있는 파란 칸
// 풀이 값: 0 빈칸, 1 파랑, 2 벽
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const start = (p) => Int8Array.from(p.cells.flat().map((v) => (v > 0 ? 1 : v < 0 ? 2 : 0)));
  const numbers = (p) => {
    const out = [];
    p.cells.forEach((row, i) => row.forEach((v, j) => v > 0 && out.push([i, j, v])));
    return out;
  };

  // 한 숫자 칸에서 네 방향으로: 이어진 파랑 수(run), 벽 전까지 칸 수(reach)
  function sight(g, n, i, j) {
    const res = [];
    for (const [di, dj] of PZ.DIRS) {
      let run = 0, reach = 0, y = i + di, x = j + dj, inRun = true;
      const cells = [];
      while (y >= 0 && y < n && x >= 0 && x < n && g[y * n + x] !== 2) {
        const v = g[y * n + x];
        cells.push(y * n + x);
        if (inRun && v === 1) run++; else inRun = false;
        reach++;
        y += di; x += dj;
      }
      res.push({ run, reach, cells });
    }
    return res;
  }

  function propagate(g, n, nums) {
    for (let changed = true; changed; ) {
      changed = false;
      for (const [i, j, k] of nums) {
        const s = sight(g, n, i, j);
        const sumRun = s.reduce((a, d) => a + d.run, 0), sumReach = s.reduce((a, d) => a + d.reach, 0);
        if (sumRun > k || sumReach < k) return false;
        for (const d of s) {
          const need = k - (sumReach - d.reach);
          for (let t = 0; t < need; t++) if (!g[d.cells[t]]) { g[d.cells[t]] = 1; changed = true; }
          const most = k - (sumRun - d.run);
          if (d.run === most && d.run < d.cells.length && !g[d.cells[d.run]]) { g[d.cells[d.run]] = 2; changed = true; }
        }
        if (changed) break;
      }
    }
    return true;
  }

  function solveCount(p, limit = 2, budget = 2e5) {
    const n = p.n, nums = numbers(p);
    let count = 0, nodes = 0;
    const rec = (g) => {
      if (++nodes > budget) return true;
      if (!propagate(g, n, nums)) return false;
      const k = g.indexOf(0);
      if (k < 0) {
        for (const [i, j, v] of nums) if (sight(g, n, i, j).reduce((a, d) => a + d.run, 0) !== v) return false;
        count++;
        return count >= limit;
      }
      for (const v of [1, 2]) {
        const h = g.slice();
        h[k] = v;
        if (rec(h)) return true;
      }
      return false;
    };
    rec(start(p));
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 5, keep: 0.35, wall: 0.3 }, normal: { n: 7, keep: 0, wall: 0.3 }, hard: { n: 9, keep: 0, wall: 0.28 } };

  function generate(diff, r) {
    const { n, keep, wall } = DIFF[diff];
    const sol = new Int8Array(n * n).map(() => (r() < wall ? 2 : 1));
    // 아무것도 안 보이는 파란 칸은 벽으로
    for (let changed = true; changed; ) {
      changed = false;
      for (let c = 0; c < n * n; c++) {
        if (sol[c] !== 1) continue;
        const s = sight(sol, n, (c / n) | 0, c % n);
        if (s.every((d) => d.run === 0)) { sol[c] = 2; changed = true; }
      }
    }
    const cells = PZ.range(n).map((i) => PZ.range(n).map((j) => {
      const c = i * n + j;
      return sol[c] === 2 ? -1 : sight(sol, n, i, j).reduce((a, d) => a + d.run, 0);
    }));
    const p = { n, cells };
    const minKeep = Math.ceil(n * n * keep);
    let left = n * n;
    for (const c of PZ.shuffle(r, PZ.range(n * n))) {
      if (left <= minKeep) break;
      const i = (c / n) | 0, j = c % n, old = cells[i][j];
      cells[i][j] = 0;
      if (solveCount(p, 2, 2e4) === 1) left--;
      else cells[i][j] = old;
    }
    return p;
  }

  function evaluate(p, g) {
    const n = p.n;
    const bad = PZ.grid(n, n, false);
    let filled = 0, errors = 0, satisfied = true;
    for (const v of g) if (v) filled++;
    for (const [i, j, k] of numbers(p)) {
      const s = sight(g, n, i, j);
      const sumRun = s.reduce((a, d) => a + d.run, 0), sumReach = s.reduce((a, d) => a + d.reach, 0);
      if (sumRun > k || sumReach < k) { bad[i][j] = true; errors++; }
      if (sumRun !== k) satisfied = false;
    }
    return { bad, filled, errors, done: filled === n * n && satisfied && !errors };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const svg = PZ.el('svg', { viewBox: `0 0 ${n * S + 2 * M} ${n * S + 2 * M}`, class: 'board' }, root);
    let g = start(p);
    const fixed = (c) => p.cells[(c / n) | 0][c % n] !== 0;
    let paint = null;
    const cellAt = (ev) => {
      const pt = PZ.svgPoint(svg, ev);
      const c = Math.floor((pt.x - M) / S), r = Math.floor((pt.y - M) / S);
      return r >= 0 && r < n && c >= 0 && c < n ? r * n + c : -1;
    };
    svg.addEventListener('pointerdown', (ev) => {
      const c = cellAt(ev);
      if (c < 0 || fixed(c)) return;
      ev.preventDefault();
      g[c] = (g[c] + 1) % 3; // 빈칸 → 파랑 → 벽 → 빈칸
      paint = { v: g[c], last: c };
      svg.setPointerCapture(ev.pointerId);
      draw();
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!paint) return;
      const c = cellAt(ev);
      if (c < 0 || c === paint.last) return;
      for (const [a, b] of PZ.cellsBetween([(paint.last / n) | 0, paint.last % n], [(c / n) | 0, c % n])) if (!fixed(a * n + b)) g[a * n + b] = paint.v;
      paint.last = c;
      draw();
    });
    const end = () => { if (paint) { paint = null; api.changed(); } };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    function draw() {
      svg.textContent = '';
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const v = g[r * n + c], x = M + c * S, y = M + r * S, k = p.cells[r][c];
          PZ.el('rect', { x: x + 0.5, y: y + 0.5, width: S - 1, height: S - 1, rx: 1.6, class: 'seen v' + v + (ev.bad[r][c] ? ' err' : '') }, svg);
          if (k > 0) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'num seennum' + (ev.bad[r][c] ? ' err' : '') }, svg, k);
          else if (k < 0) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.9, class: 'pin light' }, svg);
        }
    }
    draw();
    return {
      reset: () => { g = start(p); draw(); api.changed(); },
      key: () => false,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
      },
    };
  }

  PZ.register({
    id: 'seen',
    title: '보이는 칸 세기',
    rules: '모든 칸을 <b>파랑</b>이나 <b>벽</b>(회색)으로 정하십시오. 파란 칸의 숫자는 그 칸에서 <b>위·아래·왼쪽·오른쪽</b>으로 보이는 <b>다른 파란 칸</b>의 수입니다. 벽이나 판 끝에서 시선이 막힙니다.',
    howto: '칸을 누를 때마다 파랑 → 벽 → 빈칸으로 바뀝니다. 누른 채 끌면 이어 칠합니다. 숫자와 점이 있는 칸은 처음부터 주어진 칸입니다.',
    diffs: { easy: '5×5', normal: '7×7', hard: '9×9' },
    a4: null,
    generate, solveCount, evaluate, mount,
  });
})();
