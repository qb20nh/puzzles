// 1부터 차례로 잇기 (넘브릭스): 1..N² 를 가로·세로로 이웃한 칸에 차례로
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  function solveCount(p, limit = 2, budget = 1e6) {
    const n = p.n, N = n * n;
    const val = new Int32Array(N);
    const posOf = new Int32Array(N + 2).fill(-1);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) if (p.givens[i][j]) { val[i * n + j] = p.givens[i][j]; posOf[p.givens[i][j]] = i * n + j; }
    // nextGiven[k] = k 이상인 가장 작은 주어진 수
    const nextGiven = new Int32Array(N + 2).fill(0);
    for (let k = N; k >= 1; k--) nextGiven[k] = posOf[k] >= 0 ? k : nextGiven[k + 1];
    const nb = [];
    for (let c = 0; c < N; c++) {
      const y = (c / n) | 0, x = c % n, a = [];
      if (y > 0) a.push(c - n);
      if (y < n - 1) a.push(c + n);
      if (x > 0) a.push(c - 1);
      if (x < n - 1) a.push(c + 1);
      nb.push(a);
    }
    const dist = (a, b) => Math.abs(((a / n) | 0) - ((b / n) | 0)) + Math.abs((a % n) - (b % n));
    const reachOk = (k, p0) => {
      const g = nextGiven[k + 1];
      if (!g) return true;
      const d = dist(p0, posOf[g]);
      return d <= g - k && ((g - k - d) & 1) === 0;
    };
    const seen = new Int32Array(N);
    let stamp = 0;
    const stack = new Int32Array(N);
    // 남은 칸(빈칸 + 아직 안 지난 주어진 칸)이 머리에서 모두 이어지는지, 막다른 빈칸이 너무 많지 않은지
    const regionOk = (k, head) => {
      stamp++;
      let sp = 0, reached = 0;
      stack[sp++] = head; seen[head] = stamp;
      while (sp) {
        const c = stack[--sp];
        for (const d of nb[c]) {
          if (seen[d] === stamp) continue;
          const v = val[d];
          if (v === 0 || v > k) { seen[d] = stamp; reached++; stack[sp++] = d; }
        }
      }
      if (reached !== N - k) return false;
      let deadEnds = 0;
      for (let c = 0; c < N; c++) {
        if (val[c] !== 0) continue;
        let deg = 0;
        for (const d of nb[c]) if (val[d] === 0 || val[d] > k || d === head) deg++;
        if (deg < 2) { deadEnds++; if (deadEnds > 1 || posOf[N] >= 0) return false; }
      }
      return true;
    };
    let count = 0, nodes = 0;
    const rec = (k, at) => {
      if (++nodes > budget) return true;
      if (k === N) { count++; return count >= limit; }
      const nk = k + 1;
      if (posOf[nk] >= 0) {
        if (dist(at, posOf[nk]) !== 1) return false;
        return rec(nk, posOf[nk]);
      }
      for (const q of nb[at]) {
        if (val[q] !== 0) continue;
        if (!reachOk(nk, q)) continue;
        val[q] = nk;
        const ok = regionOk(nk, q);
        const stop = ok && rec(nk, q);
        val[q] = 0;
        if (stop) return true;
      }
      return false;
    };
    if (posOf[1] >= 0) {
      if (regionOk(1, posOf[1])) rec(1, posOf[1]);
    } else {
      for (let c = 0; c < N; c++) {
        if (val[c] !== 0 || !reachOk(1, c)) continue;
        val[c] = 1;
        const stop = regionOk(1, c) && rec(1, c);
        val[c] = 0;
        if (stop) break;
      }
    }
    return nodes > budget ? -1 : count;
  }

  const DIFF = { easy: { n: 5, keep: 0.14 }, normal: { n: 6, keep: 0.17 }, hard: { n: 7, keep: 0.16 } };

  // 사람이 바로 채울 수 있는 만큼: 수마다 놓일 칸(앞뒤로 놓인 수와의 거리·홀짝이 맞는 빈칸)이 하나뿐이거나
  // 칸에 들어갈 수가 하나뿐이면 채우기를 되풀이하고, 못 채운 빈 수의 비율을 돌려준다 (사람 풀이 시간 흉내와 순위 상관 0.74)
  function stuck(p) {
    const n = p.n, N = n * n, pos = new Int32Array(N + 2).fill(-1), val = new Int32Array(N);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (p.givens[i][j]) { val[i * n + j] = p.givens[i][j]; pos[p.givens[i][j]] = i * n + j; }
    const dist = (a, b) => Math.abs(((a / n) | 0) - ((b / n) | 0)) + Math.abs((a % n) - (b % n));
    let miss = 0;
    for (let k = 1; k <= N; k++) if (pos[k] < 0) miss++;
    if (!miss) return 0;
    let left = miss;
    for (let prog = true; prog; ) {
      prog = false;
      const byCell = new Map();
      for (let k = 1; k <= N; k++) {
        if (pos[k] >= 0) continue;
        let lo = k - 1, hi = k + 1;
        while (lo >= 1 && pos[lo] < 0) lo--;
        while (hi <= N && pos[hi] < 0) hi++;
        const cs = [];
        for (let c = 0; c < N; c++) {
          if (val[c]) continue;
          let ok = true;
          for (const j of [lo, hi]) {
            if (j < 1 || j > N) continue;
            const d = dist(c, pos[j]), g = Math.abs(k - j);
            if (d > g || (g - d) % 2) { ok = false; break; }
          }
          if (ok) { cs.push(c); if (!byCell.has(c)) byCell.set(c, []); byCell.get(c).push(k); }
        }
        if (cs.length === 1) { val[cs[0]] = k; pos[k] = cs[0]; left--; prog = true; }
      }
      if (!prog) for (const [c, ks] of byCell) if (ks.length === 1 && !val[c] && pos[ks[0]] < 0) { val[c] = ks[0]; pos[ks[0]] = c; left--; prog = true; break; }
    }
    return left / miss;
  }
  // 단계마다 못 채운 비율의 띠: 쉬움은 바로 풀리는 게 많고, 보통·어려움은 거저 풀리는 판을 뺀다
  const BAND = { easy: [0, 0.8], normal: [0.2, 0.9], hard: [0.5, 1] };
  function generate(diff, r) {
    return PZ.banded(10, () => make(diff, r), stuck, BAND[diff]);
  }

  function make(diff, r) {
    const { n, keep } = DIFF[diff];
    const path = PZ.hamPath(n, n, r);
    const givens = PZ.grid(n, n, 0);
    path.forEach((c, i) => (givens[(c / n) | 0][c % n] = i + 1));
    const p = { n, givens };
    PZ.removeGridClues(r, givens, () => solveCount(p, 2, 1.5e5) === 1, keep);
    return p;
  }

  function evaluate(p, g) {
    const n = p.n, N = n * n;
    const bad = PZ.grid(n, n, false);
    const where = new Map();
    let filled = 0, errors = 0;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = g[i][j];
        if (!v) continue;
        filled++;
        if (v > N) { bad[i][j] = true; continue; }
        if (where.has(v)) { const [a, b] = where.get(v); bad[a][b] = bad[i][j] = true; }
        else where.set(v, [i, j]);
      }
    // 이웃한 수가 바로 옆에 있어야 함 (둘 다 써 있을 때만 검사)
    const links = [];
    for (const [v, [i, j]] of where) {
      const w = where.get(v + 1);
      if (!w) continue;
      if (Math.abs(w[0] - i) + Math.abs(w[1] - j) === 1) links.push([i, j, w[0], w[1], v]);
      else bad[i][j] = bad[w[0]][w[1]] = true;
    }
    errors = bad.flat().filter(Boolean).length;
    return { bad, links, filled, errors, done: filled === N && errors === 0 };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    const entry = PZ.makeEntry({ h: n, w: n, max: n * n, givens: p.givens, board, pad: api.pad, onChange: (edit) => { draw(); if (edit) api.changed(); } });
    function draw() {
      board.clear();
      const ev = evaluate(p, entry.vals);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const sel = entry.sel && entry.sel[0] === r && entry.sel[1] === c;
          PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: 'cell' + (sel ? ' sel' : '') }, svg);
        }
      // 이어진 수들을 한 줄로 그린다. 반투명 선을 토막토막 그리면 이음매가 진하게 겹쳐 보인다
      let d = '', last = -2;
      const at = (r, c) => `${M + c * S + S / 2} ${M + r * S + S / 2}`;
      for (const [a, b, c, e, v] of ev.links.toSorted((x, y) => x[4] - y[4])) {
        d += (v === last + 1 ? '' : `M${at(a, b)}`) + `L${at(c, e)}`;
        last = v;
      }
      if (d) PZ.el('path', { d, class: 'link' }, svg);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const v = entry.vals[r][c];
          if (v) PZ.el('text', { x: M + c * S + S / 2, y: M + r * S + S / 2, class: 'num small' + (entry.fixed(r, c) ? ' given' : ' user') + (ev.bad[r][c] ? ' err' : '') }, svg, v);
        }
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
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
        return { done: ev.done, errors: ev.errors, empty: n * n - ev.filled };
      },
    };
  }

  PZ.register({
    id: 'numbrix',
    title: '1부터 차례로 잇기',
    goal: '1부터 끝 수까지 차례로 이어지게 빈칸을 채우십시오.',
    rules: [
      '끝 수는 칸 수입니다 (6×6 판은 36).',
      '다음 수는 <b>바로 옆 칸</b>(가로·세로)에 옵니다. 대각선은 안 됩니다.',
    ],
    howto: [
      '칸을 누르고 수를 넣습니다. 두 자리 수는 이어서 누릅니다 (2, 3 → 23).',
      '이어진 수끼리는 선으로 이어집니다.',
    ],
    diffs: { easy: '5×5 (1~25)', normal: '6×6 (1~36)', hard: '7×7 (1~49)' },
    generate, solveCount, evaluate, mount,
  });
})();
