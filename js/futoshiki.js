// 부등호 퍼즐 (후토시키)
// h[r][c]: 칸 (r,c)와 (r,c+1) 사이 '<' 또는 '>' (없으면 0)
// v[r][c]: 칸 (r,c)와 (r+1,c) 사이 '<'(위가 작음, ∧) 또는 '>'(위가 큼, ∨)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const holds = (op, a, b) => !op || !a || !b || (op === '<' ? a < b : a > b);

  // 줄마다 부등호에 맞는 순열만 들고 좁혀 가며 센다 (PZ.latinCount)
  const solveCount = (p, limit = 2, budget = 2e6) => PZ.latinCount(p.n, (row, i, pm) => {
    for (let t = 0; t + 1 < p.n; t++) {
      const op = row ? p.h[i][t] : p.v[t][i];
      if (op && (op === '<' ? pm[t] > pm[t + 1] : pm[t] < pm[t + 1])) return false;
    }
    return true;
  }, (row, i) => PZ.range(p.n - 1).map((t) => (row ? p.h[i][t] : p.v[t][i]) || '.').join(''), p.givens, limit, budget);


  // keep: 남길 단서(수·부등호) 비율, giv: 지우지 않고 남겨 둘 수 칸 비율. 단계마다 풀이 시간이 2~3배가 되게 맞춘 값
  const DIFF = { easy: { n: 4, keep: 0.2, giv: 0 }, normal: { n: 5, keep: 0, giv: 0.12 }, hard: { n: 6, keep: 0, giv: 0.06 } };

  function generate(diff, r) {
    const { n, keep, giv } = DIFF[diff];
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
    items.splice(0, Math.round(n * n * giv)); // 앞쪽(섞인 수 칸) 몇 개는 빼지 않는다
    const cellOf = ([t, i, j]) => [p[t === 'g' ? 'givens' : t], i, j];
    PZ.removeClues(items, {
      get: (it) => { const [g, i, j] = cellOf(it); return g[i][j]; },
      set: (it, v) => { const [g, i, j] = cellOf(it); g[i][j] = v; },
      unique: () => isUnique(p, 2, 2e5),
      limit: Math.floor(items.length * (1 - keep)),
    });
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
    const board = PZ.board(root, { rows: n, cols: n, cell: S, gap: GAP, pad: M }), { svg } = board;
    // p.h, p.v의 '<'는 왼쪽·위 칸이 작다는 뜻
    const about = (r, c) => [[c < n - 1 && p.h[r][c], '<', '오른쪽'], [c > 0 && p.h[r][c - 1], '>', '왼쪽'], [r < n - 1 && p.v[r][c], '<', '아래'], [r > 0 && p.v[r - 1][c], '>', '위']]
      .filter(([op]) => op).map(([op, less, name]) => `${name} 칸보다 ${op === less ? '작은' : '큰'} 수`).join(', ');
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens, about, board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    // 꺾쇠: 뾰족한 끝이 작은 쪽을 가리킨다
    const chevron = (cx, cy, dir) => {
      const a = 0.9, b = 1.5;
      const f = (/** @type {number} */ u, /** @type {number} */ v) => (dir === 'left' || dir === 'right' ? `${cx + u},${cy + v}` : `${cx + v},${cy + u}`);
      const s = dir === 'left' || dir === 'up' ? -1 : 1;
      return `M${f(-s * a, -b)}L${f(s * a, 0)}L${f(-s * a, b)}`;
    };
    function draw() {
      board.clear();
      const ev = evaluate(p, entry.vals);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const x = M + c * STEP, y = M + r * STEP;
          const sel = entry.sel && entry.sel[0] === r && entry.sel[1] === c;
          PZ.el('rect', { x, y, width: S, height: S, rx: 1, class: 'cell boxed' + (sel ? ' sel' : '') }, svg);
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'num' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
          // 부등호는 글자 대신 꺾쇠 선으로 그려 칸 사이 틈 한가운데에 정확히 놓는다 (글꼴마다 ∧·∨의 위치가 달라 한쪽 칸에 붙어 보인다)
          if (c < n - 1 && p.h[r][c]) PZ.el('path', { d: chevron(x + S + GAP / 2, y + S / 2, p.h[r][c] === '<' ? 'left' : 'right'), class: 'op' + (ev.badH[r][c] ? ' err' : '') }, svg);
          if (r < n - 1 && p.v[r][c]) PZ.el('path', { d: chevron(x + S / 2, y + S + GAP / 2, p.v[r][c] === '<' ? 'up' : 'down'), class: 'op' + (ev.badV[r][c] ? ' err' : '') }, svg);
        }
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
    id: 'futoshiki',
    title: '부등호 퍼즐',
    goal: '1부터 N까지의 수로 판을 채우십시오.',
    rules: [
      '가로줄·세로줄마다 <b>1부터 N까지</b> 한 번씩 들어갑니다.',
      '칸 사이 <b>부등호</b>를 지킵니다. 벌어진 쪽이 큰 수입니다.',
    ],
    howto: [
      '칸을 누르고 숫자 단추나 숫자 키로 수를 넣습니다.',
    ],
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    generate, solveCount, evaluate, mount,
  });
})();
