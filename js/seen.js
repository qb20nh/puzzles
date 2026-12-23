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

  const DIFF = { easy: { n: 6, keep: 0.35, wall: 0.3 }, normal: { n: 8, keep: 0.28, wall: 0.3 }, hard: { n: 9, keep: 0, wall: 0.28 } };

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
    PZ.removeGridClues(r, cells, () => isUnique(p, 2, 2e4), keep);
    return p;
  }

  function evaluate(p, g) {
    const n = p.n;
    const bad = PZ.grid(n, n, false);
    let filled = 0, errors = 0, satisfied = true;
    for (const v of g) if (v) filled++;
    for (const [i, j, k] of numbers(p)) {
      const s = sight(g, n, i, j);
      const sumRun = s.reduce((a, d) => a + d.run, 0);
      // 많으면 바로 틀린 것이고, 모자란 것은 그 가로줄과 세로줄이 다 채워진 다음에만 틀린 것으로 본다
      const full = () => { for (let t = 0; t < n; t++) if (!g[i * n + t] || !g[t * n + j]) return false; return true; };
      if (sumRun > k || (sumRun < k && full())) { bad[i][j] = true; errors++; }
      if (sumRun !== k) satisfied = false;
    }
    return { bad, filled, errors, done: filled === n * n && satisfied && !errors };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = start(p);
    const fixed = (c) => p.cells[(c / n) | 0][c % n] !== 0;
    PZ.paintCells(board, { // 빈칸 → 파랑 → 벽 → 빈칸
      get: ([r, c]) => g[r * n + c], set: ([r, c], v) => (g[r * n + c] = v),
      locked: ([r, c]) => fixed(r * n + c), draw, changed: api.changed,
    });
    board.describe = ([r, c]) => { const k = p.cells[r][c]; return ['빈칸', '파랑', '벽'][g[r * n + c]] + (k > 0 ? `, 숫자 ${k}` : '') + (k ? ', 주어진 칸' : ''); };
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const v = g[r * n + c], x = M + c * S, y = M + r * S, k = p.cells[r][c];
          PZ.el('rect', { x: x + 0.5, y: y + 0.5, width: S - 1, height: S - 1, rx: 1.6, class: 'seen v' + v + (k ? ' given' : '') }, svg);
          // 틀린 칸: 칸 안쪽에 들여 그린 점 테두리 (칸 색마다 대비되는 빨강). 숫자 칸도 숫자 색만으로는 구분이 어려워 같은 테두리를 두른다
          if (ev.bad[r][c]) PZ.el('rect', { x: x + 1.5, y: y + 1.5, width: S - 3, height: S - 3, rx: 1.1, class: 'errbox ' + ['on-card', 'on-shade', 'on-grey'][v] }, svg);
          if (k > 0) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'num seennum' + (ev.bad[r][c] ? ' err' : '') }, svg, k);
          else if (k < 0) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.9, class: 'pin onwall' }, svg);
        }
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => Array.from(g),
      load: (s) => { if (!s.every((/** @type {number} */ v) => v === 0 || v === 1 || v === 2)) throw new TypeError('칸의 값'); g = Int8Array.from(s); draw(); }, // 칸의 값은 0(빈칸), 1, 2뿐이다. 망가진 저장이면 여기서 넘어져 새 판으로 연다 (js/app/session.js)
      reset: () => { g = start(p); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
      },
    };
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'seen',
    title: '보이는 칸 세기',
    goal: '모든 칸을 파랑이나 벽(회색)으로 정하십시오.',
    rules: [
      '파란 칸의 숫자는 그 칸에서 위·아래·왼쪽·오른쪽으로 <b>보이는 다른 파란 칸</b>의 수입니다.',
      '<b>벽</b>과 판 끝에서 시선이 막힙니다.',
    ],
    howto: [
      '누를 때마다 파랑 → 벽 → 빈칸으로 바뀝니다. 끌면 이어 칠합니다.',
      '숫자나 점이 있는 칸은 처음부터 주어진 칸입니다.',
    ],
    diffs: { easy: '6×6', normal: '8×8', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
