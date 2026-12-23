// 두 색 채우기 (빈칸 두 색 퍼즐 / Takuzu 계열)
// 값: 0 빈칸, 1 해, 2 바다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 줄(가로 n개 + 세로 n개)의 칸 번호
  const linesOf = (n) => {
    const L = [];
    for (let i = 0; i < n; i++) {
      L.push(PZ.range(n).map((j) => i * n + j));
      L.push(PZ.range(n).map((j) => j * n + i));
    }
    return L;
  };

  // 규칙으로 확실한 칸을 채움. 모순이면 false.
  function propagate(g, n, lines) {
    const half = n / 2;
    for (let changed = true; changed; ) {
      changed = false;
      for (const L of lines) {
        let c1 = 0, c2 = 0;
        for (let i = 0; i < n; i++) {
          const v = g[L[i]];
          if (v === 1) c1++; else if (v === 2) c2++;
          if (i >= 2 && v && v === g[L[i - 1]] && v === g[L[i - 2]]) return false;
        }
        if (c1 > half || c2 > half) return false;
        const set = (k, v) => { if (!g[k]) { g[k] = v; changed = true; } };
        if (c1 === half || c2 === half) {
          if (c1 + c2 < n) for (const k of L) set(k, c1 === half ? 2 : 1);
          continue;
        }
        for (let i = 0; i + 1 < n; i++) {
          const a = g[L[i]], b = g[L[i + 1]];
          if (a && a === b) {
            if (i > 0) set(L[i - 1], 3 - a);
            if (i + 2 < n) set(L[i + 2], 3 - a);
          }
          if (i + 2 < n && a && a === g[L[i + 2]]) set(L[i + 1], 3 - a);
        }
      }
    }
    // 다 찬 가로줄끼리, 세로줄끼리 같으면 안 됨
    for (let t = 0; t < 2; t++) {
      const seen = new Set();
      for (let i = t; i < lines.length; i += 2) {
        const L = lines[i];
        if (L.some((k) => !g[k])) continue;
        const key = L.map((k) => g[k]).join('');
        if (seen.has(key)) return false;
        seen.add(key);
      }
    }
    return true;
  }

  // 답 세기 (limit개에서 멈춤). r를 주면 무작위 순서로 찾고 첫 답을 out에 담는다.
  function search(p, limit, budget, r, out) {
    const n = p.n, lines = linesOf(n);
    let count = 0, nodes = 0;
    const rec = (g) => {
      if (++nodes > budget) return true;
      if (!propagate(g, n, lines)) return false;
      const k = g.indexOf(0);
      if (k < 0) {
        count++;
        if (out && !out.length) out.push(...g);
        return count >= limit;
      }
      const order = r && r() < 0.5 ? [2, 1] : [1, 2];
      for (const v of order) {
        const h = g.slice();
        h[k] = v;
        if (rec(h)) return true;
      }
      return false;
    };
    rec(Int8Array.from(p.givens.flat()));
    PZ.solverNodes = nodes;
    return nodes > budget ? -1 : count;
  }
  const solveCount = (p, limit = 2, budget = 2e5) => search(p, limit, budget);

  const DIFF = { easy: { n: 6, keep: 0.3 }, normal: { n: 8, keep: 0.15 }, hard: { n: 10, keep: 0 } };

  // 판을 여럿 만들어 단계 띠에 드는 것을 고르던 일은 씨앗을 고를 때(tests/seeds.js) 사람 풀이 시간 어림으로 한다. 여기서는 한 번만 만든다
  const generate = (diff, r) => make(diff, r);

  function make(diff, r) {
    const { n, keep } = DIFF[diff];
    const out = [];
    search({ n, givens: PZ.grid(n, n, 0) }, 1, 1e6, r, out);
    const givens = PZ.range(n).map((i) => out.slice(i * n, i * n + n));
    const p = { n, givens };
    // 단서를 빼기 전에는 답이 하나였으므로, 다른 답이 있다면 뺀 칸의 색이 반대다. 앱(PZ.guess)은 그런 답이 하나라도 있는지만 찾는다
    // (끝까지 세는 것과 다른 판이 되는 씨앗은 고를 때 뺀다: tests/seeds.js의 measure)
    let last = [];
    const g = { n, givens };
    PZ.removeClues(PZ.shuffle(r, PZ.range(n * n)), {
      get: (c) => givens[(c / n) | 0][c % n],
      set: (c, v) => { const i = (c / n) | 0, j = c % n; if (!v) last = [i, j, givens[i][j]]; givens[i][j] = v; },
      unique: () => {
        if (!PZ.guess) return isUnique(p, 2, 2e4);
        const [i, j, v] = last;
        givens[i][j] = 3 - v;
        const other = search(g, 1, 2e4);
        givens[i][j] = 0;
        return other === 0;
      },
      limit: n * n - Math.ceil(n * n * keep),
    });
    return p;
  }

  // 규칙 검사: 같은 색 셋 연속 금지, 줄마다 반반, 같은 줄 두 개 금지
  function evaluate(p, g) {
    const n = p.n, half = n / 2;
    const bad = PZ.grid(n, n, false);
    let filled = 0, lineErr = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (g[i][j]) filled++;
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push({ cells: PZ.range(n).map((j) => [i, j]), row: true });
      lines.push({ cells: PZ.range(n).map((j) => [j, i]), row: false });
    }
    const keys = { true: new Map(), false: new Map() };
    for (const { cells, row } of lines) {
      const v = cells.map(([a, b]) => g[a][b]);
      for (let k = 2; k < n; k++) if (v[k] && v[k] === v[k - 1] && v[k] === v[k - 2]) for (const t of [k, k - 1, k - 2]) bad[cells[t][0]][cells[t][1]] = true;
      for (const col of [1, 2]) {
        if (v.filter((x) => x === col).length > half) { lineErr++; for (const [a, b] of cells) if (g[a][b] === col) bad[a][b] = true; }
      }
      if (v.every(Boolean)) {
        const key = v.join('');
        const other = keys[row].get(key);
        if (other) { lineErr++; for (const [a, b] of [...cells, ...other]) bad[a][b] = true; }
        else keys[row].set(key, cells);
      }
    }
    const errors = bad.flat().filter(Boolean).length;
    return { bad, filled, errors, done: filled === n * n && errors === 0 };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = p.givens.map((r) => r.slice());
    PZ.paintCells(board, { // 빈칸 → 해 → 바다 → 빈칸
      get: ([r, c]) => g[r][c], set: ([r, c], v) => (g[r][c] = v),
      locked: ([r, c]) => !!p.givens[r][c], draw, changed: api.changed,
    });
    board.describe = ([r, c]) => ['빈칸', '노랑', '남색'][g[r][c]] + (p.givens[r][c] ? ', 주어진 칸' : '');
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const v = g[r][c];
          const x = M + c * S, y = M + r * S;
          PZ.el('rect', { x: x + 0.5, y: y + 0.5, width: S - 1, height: S - 1, rx: 1.6, class: 'bin v' + v + (p.givens[r][c] ? ' given' : '') }, svg);
          // 틀린 칸: 칸 안쪽에 들여 그린 점 테두리 (칸 색마다 대비되는 빨강)
          if (ev.bad[r][c]) PZ.el('rect', { x: x + 1.5, y: y + 1.5, width: S - 3, height: S - 3, rx: 1.1, class: 'errbox ' + ['on-card', 'on-light', 'on-mid'][v] }, svg);
          if (p.givens[r][c]) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.9, class: 'pin' + (v === 2 ? ' light' : '') }, svg); // 남색 칸에는 밝은 점
        }
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => g,
      load: (s) => { if (!s.flat().every((/** @type {number} */ v) => v === 0 || v === 1 || v === 2)) throw new TypeError('칸의 값'); g = s; draw(); }, // 칸의 값은 0(빈칸), 1, 2뿐이다. 망가진 저장이면 여기서 넘어져 새 판으로 연다 (js/app/session.js)
      reset: () => { g = p.givens.map((r) => r.slice()); draw(); api.changed(); },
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
    id: 'binairo',
    title: '두 색 채우기',
    goal: '모든 칸을 노랑이나 남색으로 칠하십시오.',
    rules: [
      '같은 색이 가로·세로로 <b>셋 이어지면 안 됩니다</b>.',
      '줄마다 두 색이 <b>같은 수</b>씩 들어갑니다.',
      '<b>똑같은 줄</b>이 두 번 나오면 안 됩니다.',
    ],
    howto: [
      '누를 때마다 노랑 → 남색 → 빈칸으로 바뀝니다. 끌면 이어 칠합니다.',
      '점이 찍힌 칸은 처음부터 주어진 칸입니다.',
    ],
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    generate, solveCount, evaluate, mount,
  });
})();
