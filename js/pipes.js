// 배관 돌리기 (넷 계열)
// 문제: { n, tiles: n×n (관이 뚫린 쪽 비트: 1 위, 2 오른쪽, 4 아래, 8 왼쪽 — 섞인 상태), src: [r,c] }
// 답: 모든 칸을 돌려 관이 수도꼭지에서 하나의 나무 모양으로 빠짐없이, 새는 곳 없이 이어지게
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const rot = (m) => ((m << 1) | (m >> 3)) & 15; // 시계 방향 90°
  const rotN = (m, k) => { for (let i = 0; i < (k & 3); i++) m = rot(m); return m; };
  const bits = (m) => PZ.popcount(m);
  const OPP = (d) => (d + 2) % 4;

  // ---------- 풀이기 ----------
  function solveCount(p, limit = 2, budget = 2e4, sols) {
    const n = p.n, N = n * n;
    const nb = PZ.neighbours(n, n, PZ.DIRS, true); // 방향 순서대로, 판 밖은 -1
    const start = PZ.range(N).map((c) => {
      const m = p.tiles[(c / n) | 0][c % n], set = [];
      for (let k = 0; k < 4; k++) { const x = rotN(m, k); if (!set.includes(x)) set.push(x); }
      return set.filter((x) => [0, 1, 2, 3].every((d) => !(x & (1 << d)) || nb[c][d] >= 0)); // 판 밖으로 뚫린 쪽 없음
    });
    const ends = PZ.range(N).map((c) => bits(p.tiles[(c / n) | 0][c % n]) === 1);

    // 이웃끼리 맞도록 후보를 거른다
    function propagate(cand) {
      for (let changed = true; changed; ) {
        changed = false;
        for (let c = 0; c < N; c++) {
          if (!cand[c].length) return false;
          for (let d = 0; d < 4; d++) {
            const o = nb[c][d];
            if (o < 0) continue;
            const b = 1 << d, ob = 1 << OPP(d);
            const all = cand[o].every((x) => x & ob), none = cand[o].every((x) => !(x & ob));
            const before = cand[c].length;
            if (all) cand[c] = cand[c].filter((x) => x & b);
            else if (none) cand[c] = cand[c].filter((x) => !(x & b));
            // 끝 조각끼리 서로 이으면 둘만 떨어진 덩어리가 된다
            if (N > 2 && ends[c] && ends[o]) cand[c] = cand[c].filter((x) => !(x & b));
            if (cand[c].length !== before) { changed = true; if (!cand[c].length) return false; }
          }
        }
      }
      // 확정된 연결로 고리가 생기거나, 다 정해졌는데 떨어진 덩어리가 생기면 모순
      const parent = PZ.range(N), find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      for (let c = 0; c < N; c++) {
        if (cand[c].length !== 1) continue;
        for (const d of [1, 2]) {
          const o = nb[c][d];
          if (o < 0 || cand[o].length !== 1 || !(cand[c][0] & (1 << d))) continue;
          const a = find(c), b = find(o);
          if (a === b) return false;
          parent[a] = b;
        }
      }
      const open = new Map(); // 덩어리 → 아직 안 정해진 칸이 붙어 있는지
      for (let c = 0; c < N; c++) {
        const root = find(c);
        if (!open.has(root)) open.set(root, false);
        if (cand[c].length > 1) open.set(root, true);
        // 정해진 칸이라도 아직 안 정해진 이웃 쪽으로 관이 뚫려 있으면 덩어리가 열려 있다
        else for (let d = 0; d < 4; d++) if ((cand[c][0] & (1 << d)) && nb[c][d] >= 0 && cand[nb[c][d]].length > 1) open.set(root, true);
      }
      if (open.size > 1) for (const [, o] of open) if (!o) return false;
      return true;
    }

    let count = 0, nodes = 0;
    const rec = (cand) => {
      if (++nodes > budget) return true;
      if (!propagate(cand)) return false;
      let best = -1;
      for (let c = 0; c < N; c++) if (cand[c].length > 1 && (best < 0 || cand[c].length < cand[best].length)) best = c;
      if (best < 0) { count++; if (sols) sols.push(cand.map((x) => x[0])); return count >= limit; }
      for (const x of cand[best]) {
        const next = cand.slice();
        next[best] = [x];
        if (rec(next)) return true;
      }
      return false;
    };
    rec(start);
    return nodes > budget ? -1 : count;
  }

  // ---------- 생성기 ----------
  // 무작위 프림으로 가지가 많은 나무를 만들고, 답이 하나뿐이 될 때까지 가지 하나를 옮겨 붙여 본다
  function randomTree(n, src, r) {
    const N = n * n, m = new Array(N).fill(0), inT = new Uint8Array(N);
    const s = src[0] * n + src[1];
    inT[s] = 1;
    const frontier = [];
    const push = (c) => PZ.DIRS.forEach(([dy, dx], d) => { const y = ((c / n) | 0) + dy, x = (c % n) + dx; if (y >= 0 && y < n && x >= 0 && x < n) frontier.push([c, d, y * n + x]); });
    push(s);
    while (frontier.length) {
      const [a, d, b] = frontier.splice(PZ.randInt(r, frontier.length), 1)[0];
      if (inT[b]) continue;
      inT[b] = 1;
      m[a] |= 1 << d;
      m[b] |= 1 << OPP(d);
      push(b);
    }
    return m;
  }

  // 나무의 변 하나를 끊고, 두 쪽을 잇는 다른 변을 넣는다
  function swapEdge(m, n, r) {
    const N = n * n, out = m.slice();
    const edgesIn = [];
    for (let c = 0; c < N; c++) for (const d of [1, 2]) if (m[c] & (1 << d)) edgesIn.push([c, d]);
    const [c, d] = edgesIn[PZ.randInt(r, edgesIn.length)];
    const o = c + (d === 1 ? 1 : n);
    out[c] &= ~(1 << d); out[o] &= ~(1 << OPP(d));
    // c 쪽 덩어리 표시
    const side = new Uint8Array(N), st = [c];
    side[c] = 1;
    while (st.length) {
      const x = st.pop();
      for (let e = 0; e < 4; e++) {
        if (!(out[x] & (1 << e))) continue;
        const y = ((x / n) | 0) + PZ.DIRS[e][0], z = (x % n) + PZ.DIRS[e][1], k = y * n + z;
        if (!side[k]) { side[k] = 1; st.push(k); }
      }
    }
    const cands = [];
    for (let x = 0; x < N; x++) {
      if (!side[x]) continue;
      for (let e = 0; e < 4; e++) {
        const y = ((x / n) | 0) + PZ.DIRS[e][0], z = (x % n) + PZ.DIRS[e][1];
        if (y < 0 || y >= n || z < 0 || z >= n) continue;
        const k = y * n + z;
        if (!side[k] && !(x === c && k === o)) cands.push([x, e, k]);
      }
    }
    if (!cands.length) return null;
    const [x, e, k] = cands[PZ.randInt(r, cands.length)];
    out[x] |= 1 << e; out[k] |= 1 << OPP(e);
    return out;
  }

  const DIFF = { easy: { n: 5 }, normal: { n: 7 }, hard: { n: 9 } };

  function generate(diff, r) {
    // 물이 나오는 칸은 판 어디든 (가운데·가장자리·구석)
    const { n } = DIFF[diff], N = n * n, src = [PZ.randInt(r, n), PZ.randInt(r, n)];
    const asPuzzle = (m) => ({ n, src, tiles: PZ.range(n).map((i) => m.slice(i * n, i * n + n)) });
    for (;;) {
      let m = randomTree(n, src, r), cnt = solveCount(asPuzzle(m), 2, 2e4);
      for (let step = 0; step < 300 && cnt !== 1; step++) {
        const m2 = swapEdge(m, n, r);
        if (!m2) continue;
        const c2 = solveCount(asPuzzle(m2), 2, 2e4);
        if (c2 === 1 || (c2 === 2 && r() < 0.5)) { m = m2; cnt = c2; }
      }
      if (cnt !== 1) continue;
      // 칸마다 무작위로 돌려 섞는다 (이미 맞는 칸이 너무 많지 않게)
      const scrambled = m.map((x) => rotN(x, 1 + PZ.randInt(r, 3)));
      return asPuzzle(scrambled);
    }
  }

  // ---------- 규칙 검사 ----------
  // turns: 칸마다 돌린 횟수
  function evaluate(p, turns) {
    const n = p.n, N = n * n;
    const m = PZ.range(N).map((c) => rotN(p.tiles[(c / n) | 0][c % n], turns[c]));
    const linked = (c, d) => {
      const y = ((c / n) | 0) + PZ.DIRS[d][0], x = (c % n) + PZ.DIRS[d][1];
      return y >= 0 && y < n && x >= 0 && x < n && (m[c] & (1 << d)) && (m[y * n + x] & (1 << OPP(d))) ? y * n + x : -1;
    };
    let loose = 0, edges = 0;
    for (let c = 0; c < N; c++) for (let d = 0; d < 4; d++) if (m[c] & (1 << d)) { if (linked(c, d) < 0) loose++; else edges++; }
    const lit = new Uint8Array(N), s = p.src[0] * n + p.src[1], st = [s];
    lit[s] = 1;
    let litCount = 1;
    while (st.length) {
      const c = st.pop();
      for (let d = 0; d < 4; d++) { const o = linked(c, d); if (o >= 0 && !lit[o]) { lit[o] = 1; litCount++; st.push(o); } }
    }
    const tree = edges / 2 === N - 1;
    return { lit, litCount, loose, done: litCount === N && !loose && tree, loop: litCount === N && !loose && !tree };
  }

  // ---------- 화면 ----------
  function mount(root, p, api) {
    const n = p.n, N = n * n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let turns = new Array(N).fill(0);
    const tiles = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const x = M + c * S, y = M + r * S, m = p.tiles[r][c];
        PZ.el('rect', { x, y, width: S, height: S, class: 'pcell' }, svg);
        const g = PZ.el('g', { class: 'ptile' }, svg);
        g.style.transformOrigin = `${x + S / 2}px ${y + S / 2}px`;
        const d = [0, 1, 2, 3].filter((k) => m & (1 << k)).map((k) => `M${x + S / 2},${y + S / 2}L${x + S / 2 + PZ.DIRS[k][1] * S / 2},${y + S / 2 + PZ.DIRS[k][0] * S / 2}`).join('');
        PZ.el('path', { d, class: 'pipe' }, g);
        PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: bits(m) === 1 ? 1.7 : 1.05, class: 'pjoint' + (bits(m) === 1 ? ' end' : '') }, g);
        tiles.push(g);
      }
    PZ.el('circle', { cx: M + p.src[1] * S + S / 2, cy: M + p.src[0] * S + S / 2, r: 2.4, class: 'psrc' }, svg);
    PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
    const draw = () => {
      const ev = evaluate(p, turns);
      tiles.forEach((g, c) => {
        g.style.transform = `rotate(${turns[c] * 90}deg)`;
        g.classList.toggle('lit', !!ev.lit[c]);
        g.classList.toggle('done', ev.done);
      });
    };
    draw();
    const turn = ([r, c]) => {
      turns[r * n + c]++; // 숫자를 계속 키워 늘 시계 방향으로 돈다
      draw();
      api.changed();
    };
    svg.addEventListener('pointerdown', (ev) => {
      const cell = board.cellAt(ev);
      if (!cell) return;
      ev.preventDefault();
      turn(cell);
    });
    board.keyboard({ tap: turn });
    const SIDES = ['위', '오른쪽', '아래', '왼쪽'];
    board.describe = ([r, c]) => {
      const k = r * n + c, t = turns[k] % 4, m = p.tiles[r][c], open = ((m << t) | (m >> (4 - t))) & 15;
      return (r === p.src[0] && c === p.src[1] ? '수도꼭지, ' : '') + '관 ' + SIDES.filter((_, d) => open & (1 << d)).join('·') + (evaluate(p, turns).lit[k] ? ', 물 닿음' : ', 물 안 닿음');
    };
    return {
      reset: () => { turns = new Array(N).fill(0); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, turns);
        return {
          done: ev.done, errors: 0, empty: N - ev.litCount, unit: '물 안 닿은 칸',
          note: ev.loop ? '관이 고리처럼 돌아 이어진 곳이 있습니다.' : ev.litCount === N && ev.loose ? `새는 곳 ${ev.loose}군데` : undefined,
        };
      },
    };
  }

  PZ.register({
    id: 'pipes',
    title: '배관 돌리기',
    rules: '칸을 돌려 <b>가운데 수도꼭지</b>에서 나온 물이 <b>모든 칸</b>에 닿게 하십시오. 관 끝이 벽이나 막힌 곳을 향해 <b>새는 곳이 없어야</b> 하고, 관이 <b>고리처럼 돌아 이어지면 안 됩니다</b>.',
    howto: '칸을 누를 때마다 시계 방향으로 90° 돕니다. 물이 닿은 관은 파랗고 굵게 보입니다. 키보드로는 Tab으로 판에 들어가 화살표로 칸을 옮기고, Space나 Enter로 돌립니다.',
    diffs: { easy: '5×5', normal: '7×7', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
