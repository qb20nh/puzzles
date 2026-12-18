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
    return nodes > budget ? -1 : count;
  }
  const solveCount = (p, limit = 2, budget = 2e5) => search(p, limit, budget);

  const DIFF = { easy: { n: 6, keep: 0.45 }, normal: { n: 8, keep: 0 }, hard: { n: 10, keep: 0 } };

  function generate(diff, r) {
    const { n, keep } = DIFF[diff];
    const out = [];
    search({ n, givens: PZ.grid(n, n, 0) }, 1, 1e6, r, out);
    const givens = PZ.range(n).map((i) => out.slice(i * n, i * n + n));
    const p = { n, givens };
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
    const svg = PZ.el('svg', { viewBox: `0 0 ${n * S + 2 * M} ${n * S + 2 * M}`, class: 'board' }, root);
    let g = p.givens.map((r) => r.slice());
    let paint = null; // 끌면서 같은 색으로 칠하기
    const cellAt = (ev) => {
      const pt = PZ.svgPoint(svg, ev);
      const c = Math.floor((pt.x - M) / S), r = Math.floor((pt.y - M) / S);
      return r >= 0 && r < n && c >= 0 && c < n ? [r, c] : null;
    };
    svg.addEventListener('pointerdown', (ev) => {
      const c = cellAt(ev);
      if (!c || p.givens[c[0]][c[1]]) return;
      ev.preventDefault();
      const v = (g[c[0]][c[1]] + 1) % 3; // 빈칸 → 해 → 바다 → 빈칸
      g[c[0]][c[1]] = v;
      paint = { v, last: c };
      svg.setPointerCapture(ev.pointerId);
      draw();
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!paint) return;
      const c = cellAt(ev);
      if (!c || c.join() === paint.last.join()) return;
      for (const [a, b] of PZ.cellsBetween(paint.last, c)) if (!p.givens[a][b]) g[a][b] = paint.v;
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
          const v = g[r][c];
          const x = M + c * S, y = M + r * S;
          PZ.el('rect', { x: x + 0.5, y: y + 0.5, width: S - 1, height: S - 1, rx: 1.6, class: 'bin v' + v + (ev.bad[r][c] ? ' err' : '') }, svg);
          if (p.givens[r][c]) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.9, class: 'pin' }, svg);
        }
    }
    draw();
    return {
      reset: () => { g = p.givens.map((r) => r.slice()); draw(); api.changed(); },
      key: () => false,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
      },
    };
  }

  PZ.register({
    id: 'binairo',
    title: '두 색 채우기',
    rules: '모든 칸을 <b>노랑</b>이나 <b>남색</b>으로 칠하십시오. 같은 색이 가로·세로로 <b>셋 이어지면 안 되고</b>, 줄마다 두 색이 <b>같은 수</b>씩 들어갑니다. 똑같은 줄이 두 번 나오면 안 됩니다.',
    howto: '칸을 누를 때마다 노랑 → 남색 → 빈칸으로 바뀝니다. 누른 채 끌면 같은 색으로 이어 칠합니다. 점이 찍힌 칸은 처음부터 주어진 칸입니다.',
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    a4: null,
    generate, solveCount, evaluate, mount,
  });
})();
