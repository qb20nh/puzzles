// 타파 (둘레 덩어리 세기)
// 문제: { n, clues: n×n (null 또는 숫자 배열) }
// 칸 상태: 0 모름, 1 칠함, 2 안 칠함(· 표시)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 시계 방향 둘레 8칸
  const RING = [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1]];

  // 8칸 비트에서 이어진 칠한 칸 덩어리 길이들 (둥글게 이어짐). 작은 것부터 정렬한 문자열
  function runsKey(mask) {
    if (mask === 255) return '8';
    if (!mask) return '0';
    let s = 0;
    while (mask & (1 << s)) s++; // 빈 칸에서 시작
    const runs = [];
    let run = 0;
    for (let i = 1; i <= 8; i++) {
      if (mask & (1 << ((s + i) % 8))) run++;
      else if (run) { runs.push(run); run = 0; }
    }
    return runs.sort((a, b) => a - b).join(',');
  }
  const KEYS = PZ.range(256).map(runsKey);
  const clueKey = (clue) => clue.toSorted((a, b) => a - b).join(',');

  // 칸마다 둘레 칸 번호 (판 밖은 -1)
  const ringOf = (n) => PZ.neighbours(n, n, RING, true);

  // 단서마다 가능한 둘레 모양들
  function patternsFor(p, ring) {
    const n = p.n, out = [];
    for (let c = 0; c < n * n; c++) {
      const clue = p.clues[(c / n) | 0][c % n];
      if (!clue) continue;
      const key = clueKey(clue), ms = [];
      for (let m = 0; m < 256; m++) if (KEYS[m] === key && ring[c].every((o, i) => o >= 0 || !(m & (1 << i)))) ms.push(m);
      out.push({ c, ms });
    }
    return out;
  }

  // 2×2 창 (왼쪽 위 칸 번호들)
  const windows = (n) => { const w = []; for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) w.push([r * n + c, r * n + c + 1, r * n + c + n, r * n + c + n + 1]); return w; };

  // 칠한 칸이 (칠함+모름) 칸을 거쳐 모두 이어질 수 있는지
  function shadedConnectable(st, n) {
    const N = n * n;
    let s = -1, total = 0;
    for (let c = 0; c < N; c++) if (st[c] === 1) { total++; if (s < 0) s = c; }
    if (s < 0) return true;
    const seen = new Uint8Array(N), stack = [s];
    seen[s] = 1;
    let got = 0;
    while (stack.length) {
      const c = stack.pop();
      if (st[c] === 1) got++;
      const r = (c / n) | 0, k = c % n;
      for (const [dy, dx] of PZ.DIRS) {
        const a = r + dy, b = k + dx;
        if (a < 0 || a >= n || b < 0 || b >= n) continue;
        const o = a * n + b;
        if (!seen[o] && st[o] !== 2) { seen[o] = 1; stack.push(o); }
      }
    }
    return got === total;
  }

  function solveCount(p, limit = 2, budget = 3e4, sols) {
    const n = p.n, N = n * n, ring = ringOf(n), win = windows(n);
    const pats0 = patternsFor(p, ring);
    const st0 = new Int8Array(N);
    for (const { c } of pats0) st0[c] = 2;

    function propagate(st, pats) {
      for (let changed = true; changed; ) {
        changed = false;
        for (const q of pats) {
          const rc = ring[q.c];
          q.ms = q.ms.filter((m) => rc.every((o, i) => o < 0 || (m & (1 << i) ? st[o] !== 2 : st[o] !== 1)));
          if (!q.ms.length) return false;
          let and = 255, or = 0;
          for (const m of q.ms) { and &= m; or |= m; }
          for (let i = 0; i < 8; i++) {
            const o = rc[i];
            if (o < 0 || st[o]) continue;
            if (and & (1 << i)) { st[o] = 1; changed = true; }
            else if (!(or & (1 << i))) { st[o] = 2; changed = true; }
          }
        }
        for (const w of win) {
          let sh = 0, unk = -1;
          for (const c of w) { if (st[c] === 1) sh++; else if (!st[c]) unk = c; }
          if (sh === 4) return false;
          if (sh === 3 && unk >= 0) { st[unk] = 2; changed = true; }
        }
        if (!shadedConnectable(st, n)) return false;
      }
      return true;
    }

    let count = 0, nodes = 0;
    const rec = (st, pats) => {
      if (++nodes > budget) return true;
      if (!propagate(st, pats)) return false;
      // 후보가 가장 적은 단서 둘레의 모르는 칸부터
      let pick = -1, bestN = 1e9;
      for (const q of pats) {
        if (q.ms.length < 2 || q.ms.length >= bestN) continue;
        const o = ring[q.c].find((x) => x >= 0 && !st[x]);
        if (o !== undefined) { pick = o; bestN = q.ms.length; }
      }
      if (pick < 0) pick = st.indexOf(0);
      if (pick < 0) {
        if (!st.includes(1)) return false;
        count++;
        if (sols) sols.push(Array.from(st));
        return count >= limit;
      }
      for (const v of [1, 2]) {
        const s2 = st.slice();
        s2[pick] = v;
        if (rec(s2, pats.map((q) => ({ c: q.c, ms: q.ms })))) return true;
      }
      return false;
    };
    rec(st0, pats0);
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 6, keep: 0.1 }, normal: { n: 8, keep: 0.2 }, hard: { n: 10, keep: 0 } };

  // 2×2 덩어리 없이 가지처럼 뻗는 벽을 만들고, 남은 칸 모두에 단서를 단 뒤 답이 하나인 동안 단서를 뺀다
  function generate(diff, r) {
    const { n, keep } = DIFF[diff], N = n * n, ring = ringOf(n), win = windows(n);
    for (;;) {
      const sh = new Uint8Array(N);
      const s = PZ.randInt(r, N);
      sh[s] = 1;
      let size = 1;
      const target = Math.round(N * (0.48 + r() * 0.08));
      const makes2x2 = (c) => win.some((w) => w.includes(c) && w.every((x) => x === c || sh[x]));
      for (let t = 0; t < N * 30 && size < target; t++) {
        const c = PZ.randInt(r, N);
        if (sh[c]) continue;
        const rr = (c / n) | 0, cc = c % n;
        if (!PZ.DIRS.some(([dy, dx]) => { const a = rr + dy, b = cc + dx; return a >= 0 && a < n && b >= 0 && b < n && sh[a * n + b]; })) continue;
        if (makes2x2(c)) continue;
        sh[c] = 1;
        size++;
      }
      const clues = PZ.grid(n, n, null);
      for (let c = 0; c < N; c++) {
        if (sh[c]) continue;
        const m = ring[c].reduce((acc, o, i) => acc | (o >= 0 && sh[o] ? 1 << i : 0), 0);
        clues[(c / n) | 0][c % n] = KEYS[m].split(',').map(Number);
      }
      const p = { n, clues };
      if (!isUnique(p, 2, 3e4)) continue;
      const spots = PZ.range(N).filter((c) => !sh[c]);
      PZ.removeClues(PZ.shuffle(r, spots), {
        get: (k) => clues[(k / n) | 0][k % n],
        set: (k, v) => (clues[(k / n) | 0][k % n] = v || null),
        unique: () => isUnique(p, 2, 3e4),
        limit: spots.length - Math.ceil(spots.length * keep),
      });
      return p;
    }
  }

  // 틀린 단서 칸에서 빨갛게 할 수. 풀이를 대신 알려 주지 않도록, 둘레 8칸이 모두 정해졌을 때만
  // 실제 덩어리들과 짝이 맞지 않는 수를 고른다. 아직 모름 칸이 있으면 칸의 수 모두
  function blame(clue, rc, g, full) {
    if (!full) return clue.map(() => true);
    const m = rc.reduce((acc, o, i) => acc | (o >= 0 && g[o] === 1 ? 1 << i : 0), 0);
    const runs = KEYS[m] === '0' ? [] : KEYS[m].split(',').map(Number);
    const out = clue.map((v) => { const i = runs.indexOf(v); if (i < 0) return true; runs.splice(i, 1); return false; });
    return out.some(Boolean) ? out : clue.map(() => true); // 수는 다 맞는데 덩어리가 더 많으면 모두
  }

  // ---------- 규칙 검사 ---------- (모름은 안 칠한 것으로 본다)
  // badNum: 틀린 단서 칸마다 숫자별로 어긋났는지 (같은 수가 여럿이면 함께)
  function evaluate(p, g) {
    const n = p.n, N = n * n, ring = ringOf(n);
    const bad = new Array(N).fill(false), badNum = {};
    let errors = 0, left = 0;
    for (const w of windows(n)) if (w.every((c) => g[c] === 1)) { for (const c of w) bad[c] = true; errors++; }
    for (const { c, ms } of patternsFor(p, ring)) {
      const rc = ring[c];
      const now = rc.reduce((acc, o, i) => acc | (o >= 0 && g[o] === 1 ? 1 << i : 0), 0);
      if (!ms.includes(now)) left++;
      // 더 칠해서는 어떤 모양도 맞출 수 없으면(많이 칠했으면) 바로 오류. 모자란 것은 둘레를 다 정한 다음에만 오류로 본다
      const full = rc.every((o) => o < 0 || g[o] !== 0 || p.clues[(o / n) | 0][o % n]), over = !ms.some((m) => !(now & ~m));
      if (over || (full && !ms.includes(now))) { bad[c] = true; errors++; badNum[c] = blame(p.clues[(c / n) | 0][c % n], rc, g, full); }
    }
    const connected = PZ.connected(n, n, (a, b) => g[a * n + b] === 1);
    return { bad, badNum, errors, left, connected, done: !errors && !left && connected };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = new Array(n * n).fill(0);
    const isClue = (r, c) => !!p.clues[r][c];
    PZ.paintCells(board, { // 모름 → 칠함 → · → 모름
      get: ([r, c]) => g[r * n + c], set: ([r, c], v) => (g[r * n + c] = v),
      locked: ([r, c]) => isClue(r, c), draw, changed: api.changed,
    });
    // 단서 숫자 배치 (개수에 따라)
    const SPOTS = { 1: [[0, 0]], 2: [[-0.2, -0.2], [0.2, 0.2]], 3: [[0, -0.22], [-0.22, 0.18], [0.22, 0.18]], 4: [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] };
    board.describe = ([r, c]) => (isClue(r, c) ? `단서 ${p.clues[r][c].join(' ')}` : ['빈칸', '칠함', '안 칠함 표시'][g[r * n + c]]);
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      for (let k = 0; k < n * n; k++) PZ.el('rect', { x: M + (k % n) * S, y: M + ((k / n) | 0) * S, width: S, height: S, class: 'tpcell' + (g[k] === 1 ? ' on' : '') }, svg);
      PZ.cellLines(svg, n, n, S, M, M, (a, b) => g[a] === 1 && g[b] === 1); // 이어 칠한 칸은 한 덩어리로
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const k = r * n + c, x = M + c * S, y = M + r * S, v = g[k];
          // 틀린 칠한 칸: 칸 선에 닿지 않게 안쪽에 들여 그린 점 테두리
          if (ev.bad[k] && v === 1) PZ.el('rect', { x: x + 1.2, y: y + 1.2, width: S - 2.4, height: S - 2.4, rx: 1, class: 'errbox on-shade' }, svg);
          if (v === 2) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.7, class: 'tpdot' }, svg);
          const clue = p.clues[r][c];
          if (clue) {
            const spots = SPOTS[clue.length];
            clue.forEach((num, i) => PZ.el('text', { x: x + S / 2 + spots[i][0] * S, y: y + S / 2 + spots[i][1] * S, class: 'tpclue' + (clue.length > 1 ? ' small' : '') + (ev.badNum[k]?.[i] ? ' err' : '') }, svg, num));
          }
        }
      board.frame();
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => g,
      load: (s) => { g = s; draw(); },
      reset: () => { g = new Array(n * n).fill(0); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: ev.left, unit: '단서', note: !ev.left && !ev.errors && !ev.connected ? '칠한 칸이 모두 이어져야 합니다.' : undefined };
      },
    };
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'tapa',
    title: '둘레 덩어리 세기',
    goal: '칸을 칠해 하나로 이어진 벽을 만드십시오.',
    rules: [
      '숫자는 그 칸 <b>둘레 8칸</b>에서 칠한 칸 <b>덩어리들의 길이</b>입니다 ("3 1"은 3칸·1칸 덩어리).',
      '숫자 칸은 칠하지 않습니다.',
      '칠한 칸이 <b>2×2로 뭉치면 안 됩니다</b>.',
    ],
    howto: [
      '누를 때마다 칠함 → · → 빈칸으로 바뀝니다. ·은 "안 칠함" 메모입니다.',
      '끌면 이어서 바꿉니다.',
    ],
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    generate, solveCount, evaluate, mount,
  });
})();
