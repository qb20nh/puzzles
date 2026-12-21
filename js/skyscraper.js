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

  // 부분 줄 검사: 앞에서부터 채운 칸까지 보이는 수가 단서를 넘지 않는지, 가장 높은 빌딩이 나왔으면 정확히 맞는지
  const prefixOk = (vals, clue, n) => {
    if (!clue) return true;
    let m = 0, k = 0;
    for (const v of vals) {
      if (!v) break;
      if (v > m) { m = v; k++; }
      if (k > clue) return false;
      if (m === n) return k === clue;
    }
    return true;
  };

  function solveCount(p, limit = 2, budget = 2e6) {
    const n = p.n;
    const g = PZ.grid(n, n, 0);
    const giv = p.givens || PZ.grid(n, n, 0);
    const rowU = new Array(n).fill(0), colU = new Array(n).fill(0);
    const cap = PZ.grid(n, n, n);
    for (let i = 0; i < n; i++)
      for (let t = 0; t < n; t++) {
        const f = (cl, pos) => cl ? n - cl + 1 + pos : n;
        cap[i][t] = Math.min(cap[i][t], f(p.left[i], t), f(p.right[i], n - 1 - t));
        cap[t][i] = Math.min(cap[t][i], f(p.top[i], t), f(p.bottom[i], n - 1 - t));
      }
    let count = 0, nodes = 0;
    // 칸을 줄 차례로 채우므로 줄마다 앞에서부터 본 가장 높은 빌딩과 보이는 수를 들고 다닌다 (prefixOk와 같은 판정).
    // 앞에서 보이는 수는 늘기만 하므로 단서를 넘으면 틀리고, 가장 높은 빌딩(n)이 나오면 그 뒤로 바뀌지 않으므로 그때 단서와 같아야 한다
    const rM = new Int32Array(n), rK = new Int32Array(n), cM = new Int32Array(n), cK = new Int32Array(n);
    const back = (vals) => { let m = 0, k = 0; for (let t = n - 1; t >= 0; t--) if (vals[t] > m) { m = vals[t]; k++; } return k; };
    const col = new Int32Array(n);
    const rec = (k) => {
      if (++nodes > budget) return true;
      if (k === n * n) { count++; return count >= limit; }
      const r = (k / n) | 0, c = k % n;
      const lo = giv[r][c] || 1, hi = giv[r][c] || cap[r][c];
      const L = p.left[r], T = p.top[c], m0 = rM[r], k0 = rK[r], m1 = cM[c], k1 = cK[c];
      for (let v = lo; v <= hi; v++) {
        const bit = 1 << v;
        if (rowU[r] & bit || colU[c] & bit) continue;
        const rm = v > m0 ? v : m0, rk = v > m0 ? k0 + 1 : k0, cm = v > m1 ? v : m1, ck = v > m1 ? k1 + 1 : k1;
        if (L && (rk > L || (rm === n && rk !== L))) continue;
        if (T && (ck > T || (cm === n && ck !== T))) continue;
        g[r][c] = v;
        let ok = true;
        // 줄이 끝나면 반대쪽에서 본 수도 (왼쪽·위쪽은 위에서 이미 맞췄다)
        if (c === n - 1 && p.right[r] && back(g[r]) !== p.right[r]) ok = false;
        if (ok && r === n - 1 && p.bottom[c]) {
          for (let t = 0; t < n; t++) col[t] = g[t][c];
          if (back(col) !== p.bottom[c]) ok = false;
        }
        if (ok) {
          rowU[r] |= bit; colU[c] |= bit;
          rM[r] = rm; rK[r] = rk; cM[c] = cm; cK[c] = ck;
          const stop = rec(k + 1);
          rowU[r] &= ~bit; colU[c] &= ~bit;
          rM[r] = m0; rK[r] = k0; cM[c] = m1; cK[c] = k1;
          if (stop) { g[r][c] = 0; return true; }
        }
        g[r][c] = 0;
      }
      return false;
    };
    rec(0);
    return nodes > budget ? -1 : count;
  }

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
    while (solveCount(p, 2, 3e5) !== 1) {
      const c = cells.pop();
      p.givens[(c / n) | 0][c % n] = sol[(c / n) | 0][c % n];
    }
    // 무작위로 넣다 보면 필요 없는 수도 들어간다. 빼도 답이 하나면 뺀다 (어려운 단계일수록 힌트가 적게)
    if (trim) PZ.removeGridClues(r, p.givens, () => solveCount(p, 2, 3e5) === 1);
    const blank = PZ.shuffle(r, PZ.range(n * n).filter((c) => !p.givens[(c / n) | 0][c % n]));
    for (const c of blank.slice(0, extra)) p.givens[(c / n) | 0][c % n] = sol[(c / n) | 0][c % n];
    const items = [];
    for (const s of SIDES) for (let i = 0; i < n; i++) items.push([s, i]);
    PZ.shuffle(r, items);
    PZ.removeClues(items, {
      get: ([s, i]) => p[s][i],
      set: ([s, i], v) => (p[s][i] = v),
      unique: () => solveCount(p, 2, 3e5) === 1,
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
    const entry = PZ.makeEntry({ h: n, w: n, max: n, givens: p.givens || PZ.grid(n, n, 0), board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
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
