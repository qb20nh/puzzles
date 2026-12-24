// 빌딩 세우기 (스카이스크래퍼)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const visible = (arr) => {
    let m = 0, k = 0;
    for (const v of arr) if (v > m) { m = v; k++; }
    return k;
  };
  const lineOf = (g, side, i, n) => {
    const a = [];
    for (let t = 0; t < n; t++) {
      if (side === 'top') a.push(g[t][i]);
      else if (side === 'bottom') a.push(g[n - 1 - t][i]);
      else if (side === 'left') a.push(g[i][t]);
      else a.push(g[i][n - 1 - t]);
    }
    return a;
  };
  const SIDES = ['top', 'bottom', 'left', 'right'];

  // 줄마다 단서에 맞는 순열만 들고 좁혀 가며 센다 (PZ.latinCount). 칸 하나씩 채우던 풀이기는 어려움에서 판 하나에 수십만 마디를 넘기기 일쑤였다
  const solveCount = (p, limit = 2, budget = 2e6) => PZ.latinCount(p.n, (row, i, pm) => {
    const front = row ? p.left[i] : p.top[i], back = row ? p.right[i] : p.bottom[i];
    if (front && visible(pm) !== front) return false;
    return !back || visible(pm.slice().reverse()) === back;
  }, (row, i) => row ? p.left[i] + ',' + p.right[i] : p.top[i] + ',' + p.bottom[i], p.givens, limit, budget);

  // keep: 남길 바깥 숫자 비율, trim: 미리 넣은 수 가운데 없어도 되는 것을 다시 뺄지, extra: 그 뒤 거저 더 넣어 줄 수 (어려움이 너무 가파르지 않게)
  const DIFF = { easy: { n: 5, keep: 0.55, trim: false, extra: 0 }, normal: { n: 5, keep: 0, trim: true, extra: 0 }, hard: { n: 6, keep: 0, trim: true, extra: 1 } };

  function generate(diff, r) {
    const { n, keep, trim, extra } = DIFF[diff];
    const sol = PZ.latin(n, r);
    const p = { n, top: [], bottom: [], left: [], right: [] };
    for (const s of SIDES) for (let i = 0; i < n; i++) p[s][i] = visible(lineOf(sol, s, i, n));
    // 바깥 숫자만으로 답이 하나로 정해지지 않으면 칸 몇 개에 수를 미리 넣는다
    p.givens = PZ.grid(n, n, 0);
    const cells = PZ.shuffle(r, PZ.range(n * n));
    while (!isUnique(p, 2, 3e5)) {
      const c = cells.pop();
      p.givens[(c / n) | 0][c % n] = sol[(c / n) | 0][c % n];
    }
    // 무작위로 넣다 보면 필요 없는 수도 들어간다. 빼도 답이 하나면 뺀다 (어려운 단계일수록 힌트가 적게)
    if (trim) PZ.removeGridClues(r, p.givens, () => isUnique(p, 2, 3e5));
    const blank = PZ.shuffle(r, PZ.range(n * n).filter((c) => !p.givens[(c / n) | 0][c % n]));
    for (const c of blank.slice(0, extra)) p.givens[(c / n) | 0][c % n] = sol[(c / n) | 0][c % n];
    const items = [];
    for (const s of SIDES) for (let i = 0; i < n; i++) items.push([s, i]);
    PZ.shuffle(r, items);
    PZ.removeClues(items, {
      get: ([s, i]) => p[s][i],
      set: ([s, i], v) => (p[s][i] = v),
      unique: () => isUnique(p, 2, 3e5),
      limit: Math.floor(items.length * (1 - keep)),
    });
    return p;
  }

  // 규칙으로 검사 (정답과 비교하지 않음)
  function evaluate(p, g) {
    const n = p.n;
    const bad = PZ.grid(n, n, false);
    const badClue = { top: [], bottom: [], left: [], right: [] };
    let filled = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        if (!g[i][j]) continue;
        filled++;
        for (let t = 0; t < n; t++) {
          if (t !== j && g[i][t] === g[i][j]) bad[i][j] = true;
          if (t !== i && g[t][j] === g[i][j]) bad[i][j] = true;
        }
      }
    let clueErr = 0;
    for (const s of SIDES)
      for (let i = 0; i < n; i++) {
        const line = lineOf(g, s, i, n);
        if (!p[s][i] || line.some((v) => !v)) continue;
        if (visible(line) !== p[s][i]) { badClue[s][i] = true; clueErr++; }
      }
    const dup = bad.flat().filter(Boolean).length;
    return { bad, badClue, done: filled === n * n && !dup && !clueErr, errors: dup + clueErr, filled };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, O = S;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: O }), { svg } = board;
    const about = (r, c) => [['left', r, '왼쪽'], ['right', r, '오른쪽'], ['top', c, '위'], ['bottom', c, '아래']].filter(([s, i]) => p[s][i]).map(([s, i, name]) => `${name} 단서 ${p[s][i]}`).join(', ');
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens || PZ.grid(n, n, 0), about, board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    function draw() {
      board.clear();
      const ev = evaluate(p, entry.vals);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const sel = entry.sel && entry.sel[0] === r && entry.sel[1] === c;
          PZ.el('rect', { x: O + c * S, y: O + r * S, width: S, height: S, class: 'cell' + (sel ? ' sel' : '') }, svg);
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: O + c * S + S / 2, y: O + r * S + S / 2, class: 'num' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
        }
      board.frame();
      const clue = (s, i, x, y) => {
        if (!p[s][i]) return;
        PZ.el('text', { x, y, class: 'clue' + (ev.badClue[s][i] ? ' err' : '') }, svg, p[s][i]);
      };
      for (let i = 0; i < n; i++) {
        clue('top', i, O + i * S + S / 2, S / 2);
        clue('bottom', i, O + i * S + S / 2, O + n * S + S / 2);
        clue('left', i, S / 2, O + i * S + S / 2);
        clue('right', i, O + n * S + S / 2, O + i * S + S / 2);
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
    id: 'skyscraper',
    title: '빌딩 세우기',
    goal: '1층부터 N층까지 빌딩으로 판을 채우십시오.',
    rules: [
      '가로줄·세로줄마다 <b>1층부터 N층까지</b> 한 번씩 섭니다.',
      '바깥 숫자는 그쪽에서 볼 때 <b>보이는 빌딩 수</b>입니다. 높은 빌딩 뒤의 낮은 빌딩은 가려집니다.',
    ],
    howto: [
      '칸을 누르고 숫자 단추나 숫자 키로 층수를 넣습니다.',
    ],
    diffs: { easy: '5×5 · 단서 많음', normal: '5×5', hard: '6×6' },
    generate, solveCount, evaluate, mount,
  });
})();
