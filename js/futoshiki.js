// 14. 부등호 퍼즐 (후토시키)
// h[r][c]: 칸 (r,c)와 (r,c+1) 사이 '<' 또는 '>' (없으면 0)
// v[r][c]: 칸 (r,c)와 (r+1,c) 사이 '<'(위가 작음, ∧) 또는 '>'(위가 큼, ∨)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const holds = (op, a, b) => !op || !a || !b || (op === '<' ? a < b : a > b);

  function solveCount(p, limit = 2, budget = 2e6) {
    const n = p.n, g = PZ.grid(n, n, 0);
    const rowU = new Array(n).fill(0), colU = new Array(n).fill(0);
    let count = 0, nodes = 0;
    const rec = (k) => {
      if (++nodes > budget) return true;
      if (k === n * n) { count++; return count >= limit; }
      const r = (k / n) | 0, c = k % n;
      const giv = p.givens[r][c];
      for (let v = giv || 1; v <= (giv || n); v++) {
        const bit = 1 << v;
        if (rowU[r] & bit || colU[c] & bit) continue;
        if (c > 0 && !holds(p.h[r][c - 1], g[r][c - 1], v)) continue;
        if (r > 0 && !holds(p.v[r - 1][c], g[r - 1][c], v)) continue;
        // 오른쪽·아래 칸이 문제에 주어진 수라면 미리 확인
        if (c < n - 1 && !holds(p.h[r][c], v, p.givens[r][c + 1])) continue;
        if (r < n - 1 && !holds(p.v[r][c], v, p.givens[r + 1][c])) continue;
        // 부등호가 이어지면 최솟값/최댓값 여유 확인 (간단히: '<'의 왼쪽은 n일 수 없음)
        if (c < n - 1 && p.h[r][c] === '<' && v === n) continue;
        if (c < n - 1 && p.h[r][c] === '>' && v === 1) continue;
        if (r < n - 1 && p.v[r][c] === '<' && v === n) continue;
        if (r < n - 1 && p.v[r][c] === '>' && v === 1) continue;
        g[r][c] = v; rowU[r] |= bit; colU[c] |= bit;
        const stop = rec(k + 1);
        g[r][c] = 0; rowU[r] &= ~bit; colU[c] &= ~bit;
        if (stop) return true;
      }
      return false;
    };
    rec(0);
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 4, keep: 0.45 }, normal: { n: 5, keep: 0 }, hard: { n: 6, keep: 0 } };

  function generate(diff, r) {
    const { n, keep } = DIFF[diff];
    const sol = PZ.latin(n, r);
    const p = { n, givens: sol.map((x) => x.slice()), h: PZ.grid(n, n - 1, 0), v: PZ.grid(n - 1, n, 0) };
    const items = [];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        items.push(['g', i, j]);
        if (j < n - 1) { p.h[i][j] = sol[i][j] < sol[i][j + 1] ? '<' : '>'; items.push(['h', i, j]); }
        if (i < n - 1) { p.v[i][j] = sol[i][j] < sol[i + 1][j] ? '<' : '>'; items.push(['v', i, j]); }
      }
    // 주어진 수를 먼저 빼고, 그다음 부등호를 뺀다 (부등호 위주의 문제가 되도록)
    PZ.shuffle(r, items);
    items.sort((a, b) => (a[0] === 'g' ? 0 : 1) - (b[0] === 'g' ? 0 : 1));
    const maxRemove = Math.floor(items.length * (1 - keep));
    let removed = 0;
    for (const [t, i, j] of items) {
      if (removed >= maxRemove) break;
      const key = t === 'g' ? 'givens' : t;
      const old = p[key][i][j];
      p[key][i][j] = 0;
      if (solveCount(p, 2, 2e5) === 1) removed++;
      else p[key][i][j] = old;
    }
    return p;
  }

  function evaluate(p, g) {
    const n = p.n;
    const bad = PZ.grid(n, n, false);
    const badH = PZ.grid(n, n - 1, false), badV = PZ.grid(n - 1, n, false);
    let filled = 0, errors = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (!g[i][j]) continue;
        filled++;
        for (let t = 0; t < n; t++) {
          if (t !== j && g[i][t] === g[i][j]) bad[i][j] = true;
          if (t !== i && g[t][j] === g[i][j]) bad[i][j] = true;
        }
        if (bad[i][j]) errors++;
        if (j < n - 1 && !holds(p.h[i][j], g[i][j], g[i][j + 1])) { badH[i][j] = true; errors++; }
        if (i < n - 1 && !holds(p.v[i][j], g[i][j], g[i + 1][j])) { badV[i][j] = true; errors++; }
      }
    return { bad, badH, badV, filled, errors, done: filled === n * n && errors === 0 };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, GAP = 5, STEP = S + GAP, M = 2;
    const W = n * STEP - GAP + 2 * M;
    const svg = PZ.el('svg', { viewBox: `0 0 ${W} ${W}`, class: 'board' }, root);
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    PZ.keypad(api.pad, PZ.digitKeys(n), (v) => entry.put(v));
    svg.addEventListener('pointerdown', (ev) => {
      const pt = PZ.svgPoint(svg, ev);
      const c = Math.round((pt.x - M - S / 2) / STEP), r = Math.round((pt.y - M - S / 2) / STEP);
      if (r >= 0 && r < n && c >= 0 && c < n) entry.select(r, c);
    });
    function draw() {
      svg.textContent = '';
      const ev = evaluate(p, entry.vals);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * STEP, y = M + r * STEP;
          const sel = entry.sel && entry.sel[0] === r && entry.sel[1] === c;
          PZ.el('rect', { x, y, width: S, height: S, rx: 1, class: 'cell boxed' + (sel ? ' sel' : '') }, svg);
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'num' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
          if (c < n - 1 && p.h[r][c]) PZ.el('text', { x: x + S + GAP / 2, y: y + S / 2, class: 'op' + (ev.badH[r][c] ? ' err' : '') }, svg, p.h[r][c]);
          if (r < n - 1 && p.v[r][c]) PZ.el('text', { x: x + S / 2, y: y + S + GAP / 2, class: 'op' + (ev.badV[r][c] ? ' err' : '') }, svg, p.v[r][c] === '<' ? '∧' : '∨');
        }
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
    id: 'futoshiki',
    title: '부등호 퍼즐',
    source: '5일째 14번',
    rules: '가로줄·세로줄마다 <b>1부터 N까지</b> 한 번씩 들어갑니다. 칸 사이 <b>부등호</b>를 지키십시오. 벌어진 쪽이 큰 수입니다.',
    howto: '칸을 누르고 아래 숫자 단추(또는 키보드 숫자)로 수를 넣습니다.',
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    a4: {
      n: 5,
      givens: [[0, 2, 3, 0, 0], [0, 0, 2, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 2], [0, 0, 1, 2, 0]],
      h: [[0, 0, 0, '>'], [0, 0, 0, '>'], [0, '>', 0, 0], [0, '<', 0, 0], [0, 0, 0, 0]],
      v: [['<', 0, 0, 0, '>'], [0, '<', 0, 0, 0], [0, 0, 0, '>', 0], ['<', 0, 0, 0, 0]],
    },
    generate, solveCount, evaluate, mount,
  });
})();
