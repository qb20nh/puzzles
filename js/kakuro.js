// 가쿠로 (더하기 십자말)
// 문제: { h, w, white: h×w (true = 숫자 칸), runs: [{ cells: [[r,c]...], sum, dir: 'a'|'d', clue: [r,c] }] }
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // subsets[k][s] = 1~9 가운데 서로 다른 k개로 합 s를 만드는 숫자 묶음(비트마스크)들
  const subsets = Array.from({ length: 10 }, () => Array.from({ length: 46 }, () => []));
  for (let m = 0; m < 1024; m += 2) {
    let k = 0, s = 0;
    for (let d = 1; d <= 9; d++) if (m & (1 << d)) { k++; s += d; }
    subsets[k][s].push(m);
  }

  // 흰 칸 배치에서 가로·세로 묶음(run)을 찾는다
  function findRuns(white, h, w) {
    const runs = [];
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        if (!white[r][c]) continue;
        if (c === 0 || !white[r][c - 1]) {
          const cells = [];
          for (let x = c; x < w && white[r][x]; x++) cells.push([r, x]);
          runs.push({ cells, dir: 'a', clue: [r, c - 1] });
        }
        if (r === 0 || !white[r - 1][c]) {
          const cells = [];
          for (let y = r; y < h && white[y][c]; y++) cells.push([y, c]);
          runs.push({ cells, dir: 'd', clue: [r - 1, c] });
        }
      }
    return runs;
  }

  function solveCount(p, limit = 2, budget = 2e5, out) {
    const { h, w } = p;
    const runs = p.runs;
    const cellRuns = PZ.grid(h, w, null).map((row) => row.map(() => []));
    runs.forEach((ru, i) => ru.cells.forEach(([r, c]) => cellRuns[r][c].push(i)));
    const cells = [];
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (p.white[r][c]) cells.push([r, c]);
    const val = PZ.grid(h, w, 0);
    const used = new Int32Array(runs.length), left = runs.map((ru) => ru.cells.length), rest = runs.map((ru) => ru.sum);
    const allowed = (i) => {
      let m = 0;
      for (const s of subsets[left[i]][rest[i]] || []) if (!(s & used[i])) m |= s;
      return m;
    };
    let count = 0, nodes = 0;
    const rec = (filled) => {
      if (++nodes > budget) return true;
      if (filled === cells.length) {
        count++;
        if (out) out.push(val.map((r) => r.slice()));
        return count >= limit;
      }
      let best = null, bestMask = 0, bestN = 99;
      for (const [r, c] of cells) {
        if (val[r][c]) continue;
        let m = 0x3fe;
        for (const i of cellRuns[r][c]) m &= allowed(i);
        const k = PZ.popcount(m);
        if (k < bestN) { bestN = k; best = [r, c]; bestMask = m; if (k <= 1) break; }
      }
      if (!bestN) return false;
      const [r, c] = best;
      for (let d = 1; d <= 9; d++) {
        if (!(bestMask & (1 << d))) continue;
        val[r][c] = d;
        for (const i of cellRuns[r][c]) { used[i] |= 1 << d; left[i]--; rest[i] -= d; }
        const stop = rec(filled + 1);
        for (const i of cellRuns[r][c]) { used[i] &= ~(1 << d); left[i]++; rest[i] += d; }
        val[r][c] = 0;
        if (stop) return true;
      }
      return false;
    };
    rec(0);
    PZ.solverNodes = nodes;
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 7, black: 0.16 }, normal: { n: 8, black: 0.2 }, hard: { n: 10, black: 0.22 } };

  // 흰 칸 배치: 첫 줄·첫 칸은 단서 자리. 가운데를 점대칭으로 막고, 길이 1인 묶음과 9칸 넘는 묶음을 없앤다.
  function layout(n, black, r) {
    const white = PZ.grid(n, n, false);
    for (let i = 1; i < n; i++) for (let j = 1; j < n; j++) white[i][j] = true;
    for (let i = 1; i < n; i++)
      for (let j = 1; j < n; j++) {
        const oi = n - i, oj = n - j; // (1..n-1) 안에서 점대칭
        if ((i < oi || (i === oi && j <= oj)) && r() < black) { white[i][j] = false; white[oi][oj] = false; }
      }
    for (let changed = true; changed; ) {
      changed = false;
      for (const ru of findRuns(white, n, n))
        if (ru.cells.length === 1 || ru.cells.length > 9) {
          const [y, x] = ru.cells[ru.cells.length === 1 ? 0 : PZ.randInt(r, ru.cells.length)];
          if (white[y][x]) { white[y][x] = false; changed = true; }
        }
    }
    return layoutOk(white, n) ? white : null;
  }

  // 길이 1 묶음이 없고, 흰 칸이 충분하며 모두 이어져 있는지
  function layoutOk(white, n) {
    if (findRuns(white, n, n).some((ru) => ru.cells.length < 2 || ru.cells.length > 9)) return false;
    let whites = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (white[i][j]) whites++;
    if (whites < (n - 1) * (n - 1) * 0.5) return false;
    return PZ.connected(n, n, (a, b) => white[a][b]);
  }

  // 같은 단계 안에서도 판마다 풀기 수고가 크게 달라, 풀이기 마디 수가 단계 띠 안인 판을 고른다 (사람 풀이 시간 흉내와 순위 상관 0.5~0.9)
  const BAND = { easy: [0, 48], normal: [0, 1e9], hard: [100, 1e9] };
  function generate(diff, r) {
    return PZ.banded(10, () => make(diff, r), (p) => PZ.nodesOf(solveCount, p), BAND[diff]);
  }

  function make(diff, r) {
    const { n, black } = DIFF[diff];
    for (;;) {
      const white = layout(n, black, r);
      if (!white) continue;
      // 무작위로 숫자를 채운 뒤 합을 단서로
      const fill = [];
      if (!fillRandom({ h: n, w: n, white, runs: findRuns(white, n, n) }, r, fill)) continue;
      const make = () => ({ h: n, w: n, white, runs: findRuns(white, n, n).map((ru) => ({ ...ru, sum: ru.cells.reduce((s, [y, x]) => s + fill[y][x], 0) })) });
      // 답이 둘 이상이면, 두 답이 다른 칸 하나를 검은 칸으로 바꿔 다시 본다
      for (let it = 0; it < 80; it++) {
        const q = make();
        const sols = [];
        const cnt = solveCount(q, 2, 3e4, sols);
        if (cnt === 1) return q;
        if (cnt < 0) break;
        const alt = sols.find((s) => s.some((row, y) => row.some((v, x) => white[y][x] && v !== fill[y][x])));
        const diffCells = [];
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (white[y][x] && alt[y][x] !== fill[y][x]) diffCells.push([y, x]);
        // 고치는 길 둘: 다른 칸 하나의 숫자를 바꾸거나 (같은 묶음에 없는 수로), 그 칸을 검은 칸으로
        const runsAt = (y, x) => findRuns(white, n, n).filter((ru) => ru.cells.some(([a, b]) => a === y && b === x));
        const recolour = () => {
          for (const [y, x] of PZ.shuffle(r, diffCells.slice())) {
            const seen = new Set(runsAt(y, x).flatMap((ru) => ru.cells.map(([a, b]) => fill[a][b])));
            // 끝 쪽 수(1·2·8·9)를 먼저: 합을 만드는 조합이 적어 답이 좁혀진다
            const opts = PZ.range(9, 1).filter((d) => !seen.has(d)).sort((a, b) => Math.abs(b - 5) - Math.abs(a - 5) + (r() - 0.5) * 2);
            if (!opts.length) continue;
            fill[y][x] = opts[0];
            return true;
          }
          return false;
        };
        const blacken = () => {
          for (const [y, x] of PZ.shuffle(r, diffCells.slice())) {
            white[y][x] = false;
            if (layoutOk(white, n)) return true;
            white[y][x] = true;
          }
          return false;
        };
        // 셋에 하나꼴로는 검은 칸으로 먼저 고쳐 판 모양도 바뀌게. 한쪽이 안 되면 다른 쪽으로
        // (예전에는 검은 칸으로 못 바꾸면 그 판을 버려, 어려움에서 판을 백 번 넘게 새로 깔았다)
        const moved = r() < 0.3 ? blacken() || recolour() : recolour() || blacken();
        if (!moved) break;
      }
    }
  }

  // 같은 묶음에 같은 숫자가 없도록 무작위로 채움
  function fillRandom(p, r, out) {
    const { h, w } = p;
    const cellRuns = PZ.grid(h, w, null).map((row) => row.map(() => []));
    p.runs.forEach((ru, i) => ru.cells.forEach(([y, x]) => cellRuns[y][x].push(i)));
    const cells = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p.white[y][x]) cells.push([y, x]);
    const used = new Int32Array(p.runs.length), val = PZ.grid(h, w, 0);
    // 묶음마다 '작은 수 위주' 또는 '큰 수 위주'로 채우면 합을 만드는 조합이 적어져 답이 하나로 정해지기 쉽다
    const lean = p.runs.map(() => (r() < 0.5 ? -1 : 1));
    let nodes = 0;
    const rec = (k) => {
      if (++nodes > 2e4) return false;
      if (k === cells.length) return true;
      const [y, x] = cells[k];
      const pref = cellRuns[y][x].reduce((s, i) => s + lean[i], 0);
      const order = PZ.range(9, 1).map((d) => [d, (d - 5) * pref + (r() - 0.5) * 6]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      for (const d of order) {
        if (cellRuns[y][x].some((i) => used[i] & (1 << d))) continue;
        val[y][x] = d;
        for (const i of cellRuns[y][x]) used[i] |= 1 << d;
        if (rec(k + 1)) return true;
        for (const i of cellRuns[y][x]) used[i] &= ~(1 << d);
      }
      val[y][x] = 0;
      return false;
    };
    if (!rec(0)) return false;
    out.push(...val);
    return true;
  }

  // 규칙 검사: 묶음 안에 같은 숫자 없음, 다 채운 묶음의 합이 단서와 같음, 채우는 중에 합을 넘지 않음
  function evaluate(p, g) {
    const { h, w } = p;
    const bad = PZ.grid(h, w, false);
    const badRun = p.runs.map(() => false);
    let filled = 0, total = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p.white[y][x]) { total++; if (g[y][x]) filled++; }
    p.runs.forEach((ru, i) => {
      const vs = ru.cells.map(([y, x]) => g[y][x]);
      ru.cells.forEach(([y, x], t) => { if (vs[t] && vs.indexOf(vs[t]) !== vs.lastIndexOf(vs[t])) bad[y][x] = true; });
      const s = vs.reduce((a, b) => a + b, 0);
      if (vs.every(Boolean) ? s !== ru.sum : s >= ru.sum) badRun[i] = true;
    });
    const errors = bad.flat().filter(Boolean).length + badRun.filter(Boolean).length;
    return { bad, badRun, filled, total, errors, done: filled === total && errors === 0 };
  }

  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1;
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M }), { svg } = board;
    const entry = PZ.makeEntry({ h, w, max: 9, givens: PZ.grid(h, w, 0), blocked: (r, c) => !p.white[r][c], board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    const clueAt = {};
    p.runs.forEach((ru, i) => { const k = ru.clue.join(); (clueAt[k] = clueAt[k] || {})[ru.dir] = i; });
    function draw() {
      board.clear();
      const ev = evaluate(p, entry.vals);
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          const x = M + c * S, y = M + r * S;
          if (p.white[r][c]) {
            const sel = entry.sel && entry.sel[0] === r && entry.sel[1] === c;
            PZ.el('rect', { x, y, width: S, height: S, class: 'cell boxed' + (sel ? ' sel' : '') }, svg);
            const v = entry.vals[r][c];
            if (v) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'num user' + (ev.bad[r][c] ? ' err' : '') }, svg, v);
            continue;
          }
          PZ.el('rect', { x, y, width: S, height: S, class: 'kblack' }, svg);
          const cl = clueAt[r + ',' + c];
          if (!cl) continue;
          PZ.el('line', { x1: x, y1: y, x2: x + S, y2: y + S, class: 'kdiag' }, svg);
          if (cl.a !== undefined) PZ.el('text', { x: x + S * 0.7, y: y + S * 0.3, class: 'kclue' + (ev.badRun[cl.a] ? ' err' : '') }, svg, p.runs[cl.a].sum);
          if (cl.d !== undefined) PZ.el('text', { x: x + S * 0.3, y: y + S * 0.72, class: 'kclue' + (ev.badRun[cl.d] ? ' err' : '') }, svg, p.runs[cl.d].sum);
        }
      PZ.el('rect', { x: M, y: M, width: w * S, height: h * S, class: 'frame' }, svg);
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => entry.vals,
      load: (s) => entry.load(s),
      reset: () => entry.reset(),
      key: (e) => entry.key(e),
      check: () => {
        const ev = evaluate(p, entry.vals);
        return { done: ev.done, errors: ev.errors, empty: ev.total - ev.filled };
      },
    };
  }

  PZ.register({
    id: 'kakuro',
    title: '가쿠로',
    goal: '흰 칸에 1~9를 넣어 합계를 맞추십시오.',
    rules: [
      '검은 칸의 숫자는 이어진 흰 칸들의 <b>합</b>입니다. 대각선 위쪽은 오른쪽으로, 아래쪽은 아래로 이어진 칸입니다.',
      '한 묶음 안에서는 <b>같은 숫자를 두 번 쓸 수 없습니다</b>.',
    ],
    howto: [
      '흰 칸을 누르고 숫자 단추나 숫자 키로 수를 넣습니다.',
      '합이 틀린 묶음의 합계는 빨갛게 보입니다.',
    ],
    diffs: { easy: '6×6', normal: '7×7', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
