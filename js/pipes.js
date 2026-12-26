// 배관 돌리기 (넷 계열, 쓰지 않는 관이 섞임)
// 문제: { n, tiles: n×n (관이 뚫린 쪽 비트: 1 위, 2 오른쪽, 4 아래, 8 왼쪽 — 섞인 상태), src: [r,c], houses: [[r,c], ...] }
// 답: 칸을 돌려 수도꼭지에서 나온 물이 모든 집에 닿게. 물이 흐르는 관은 하나의 나무 모양이고 새는 끝이 없다.
// 물이 안 흐르는 관(쓰지 않는 관)은 어떻게 돌려 두어도 된다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const rot = (m) => ((m << 1) | (m >> 3)) & 15; // 시계 방향 90°
  const rotN = (m, k) => { for (let i = 0; i < (k & 3); i++) m = rot(m); return m; };
  const bits = (m) => PZ.popcount(m);
  const OPP = (d) => (d + 2) % 4;

  // ---------- 풀이기 ----------
  // 칸마다 후보 = 돌린 모양들(물이 흐름) + 0(쓰지 않음). 수도꼭지·집은 반드시 물이 흐른다.
  // 답은 물이 흐르는 칸과 그 모양만으로 센다 (쓰지 않는 관을 어떻게 돌렸는지는 따지지 않는다)
  function solveCount(p, limit = 2, budget = 4e4, sols) {
    const n = p.n, N = n * n;
    const nb = PZ.neighbours(n, n, PZ.DIRS, true); // 방향 순서대로, 판 밖은 -1
    const s0 = p.src[0] * n + p.src[1];
    const house = new Uint8Array(N);
    for (const [r, c] of p.houses) house[r * n + c] = 1;
    const start = PZ.range(N).map((c) => {
      const m = p.tiles[(c / n) | 0][c % n], set = [];
      for (let k = 0; k < 4; k++) { const x = rotN(m, k); if (!set.includes(x)) set.push(x); }
      const ok = set.filter((x) => [0, 1, 2, 3].every((d) => !(x & (1 << d)) || nb[c][d] >= 0)); // 판 밖으로 뚫린 쪽 없음
      return c === s0 || house[c] ? ok : [...ok, 0];
    });

    // 이웃끼리 맞도록 후보를 거른다 (쓰지 않는 칸 0은 어느 쪽으로도 뚫려 있지 않은 것과 같다)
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
            if (cand[c].length !== before) { changed = true; if (!cand[c].length) return false; }
          }
        }
      }
      // 물이 흐르기로 정해진 칸끼리 덩어리를 짓는다. 고리가 생기거나, 수도꼭지 없는 덩어리가 닫히거나,
      // 수도꼭지 덩어리가 닫혔는데 못 닿은 집이 있으면 모순
      const parent = PZ.range(N), find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      const on = (c) => cand[c].length === 1 && cand[c][0] !== 0;
      for (let c = 0; c < N; c++) {
        if (!on(c)) continue;
        for (const d of [1, 2]) {
          const o = nb[c][d];
          if (o < 0 || !on(o) || !(cand[c][0] & (1 << d))) continue;
          const a = find(c), b = find(o);
          if (a === b) return false;
          parent[a] = b;
        }
      }
      const open = new Map();
      for (let c = 0; c < N; c++) {
        if (!on(c)) continue;
        const root = find(c);
        if (!open.has(root)) open.set(root, false);
        for (let d = 0; d < 4; d++) if ((cand[c][0] & (1 << d)) && cand[nb[c][d]].length > 1) open.set(root, true);
      }
      const srcRoot = on(s0) ? find(s0) : -1;
      for (const [root, o] of open) {
        if (o) continue;
        if (root !== srcRoot) return false;
        for (let c = 0; c < N; c++) if (house[c] && (!on(c) || find(c) !== root)) return false;
      }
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
  // 수도꼭지에서 무작위 프림으로 칸 size개짜리 나무를 키운다 (0 = 나무 밖)
  function randomTree(n, src, size, r) {
    const N = n * n, m = new Array(N).fill(0), inT = new Uint8Array(N);
    const s = src[0] * n + src[1];
    inT[s] = 1;
    let got = 1;
    const frontier = [];
    const push = (c) => PZ.DIRS.forEach(([dy, dx], d) => { const y = ((c / n) | 0) + dy, x = (c % n) + dx; if (y >= 0 && y < n && x >= 0 && x < n) frontier.push([c, d, y * n + x]); });
    push(s);
    while (frontier.length && got < size) {
      const [a, d, b] = frontier.splice(PZ.randInt(r, frontier.length), 1)[0];
      if (inT[b]) continue;
      inT[b] = 1; got++;
      m[a] |= 1 << d;
      m[b] |= 1 << OPP(d);
      push(b);
    }
    return m;
  }

  // off: 쓰지 않는 칸 비율. 쓰지 않는 칸에는 나무에 쓰인 모양을 무작위로 골라 놓아 헷갈리게 한다
  const DIFF = { easy: { n: 5, off: 0.15 }, normal: { n: 7, off: 0.25 }, hard: { n: 9, off: 0.35 } };

  function generate(diff, r) {
    const { n, off } = DIFF[diff], N = n * n;
    for (;;) {
      const src = [PZ.randInt(r, n), PZ.randInt(r, n)], s = src[0] * n + src[1];
      const m = randomTree(n, src, Math.round(N * (1 - off)), r);
      const houses = [];
      for (let c = 0; c < N; c++) if (c !== s && bits(m[c]) === 1) houses.push([(c / n) | 0, c % n]);
      if (houses.length < 2) continue;
      const shapes = m.filter(Boolean);
      for (let t = 0; t < 8; t++) {
        const full = m.map((x) => x || rotN(shapes[PZ.randInt(r, shapes.length)], PZ.randInt(r, 4)));
        const q = { n, src, houses, tiles: PZ.range(n).map((i) => full.slice(i * n, i * n + n)) };
        if (!isUnique(q, 2)) continue;
        // 칸마다 무작위로 돌려 섞는다 (이미 맞는 칸이 너무 많지 않게)
        q.tiles = q.tiles.map((row) => row.map((x) => rotN(x, 1 + PZ.randInt(r, 3))));
        return q;
      }
    }
  }

  // ---------- 규칙 검사 ----------
  // turns: 칸마다 돌린 횟수. 물은 수도꼭지에서 서로 맞물린 관을 따라 흐른다.
  // 물이 흐르는 관의 끝이 판 밖이나 맞물리지 않은 칸을 향하면 새는 곳, 물이 흐르는 관끼리 고리가 되면 안 된다
  function evaluate(p, turns) {
    const n = p.n, N = n * n;
    const m = PZ.range(N).map((c) => rotN(p.tiles[(c / n) | 0][c % n], turns[c]));
    const linked = (c, d) => {
      const y = ((c / n) | 0) + PZ.DIRS[d][0], x = (c % n) + PZ.DIRS[d][1];
      return y >= 0 && y < n && x >= 0 && x < n && (m[c] & (1 << d)) && (m[y * n + x] & (1 << OPP(d))) ? y * n + x : -1;
    };
    const lit = new Uint8Array(N), s = p.src[0] * n + p.src[1], st = [s];
    lit[s] = 1;
    let litCount = 1;
    while (st.length) {
      const c = st.pop();
      for (let d = 0; d < 4; d++) { const o = linked(c, d); if (o >= 0 && !lit[o]) { lit[o] = 1; litCount++; st.push(o); } }
    }
    let loose = 0, edges = 0;
    const leak = new Uint8Array(N);
    for (let c = 0; c < N; c++) {
      if (!lit[c]) continue;
      for (let d = 0; d < 4; d++) if (m[c] & (1 << d)) { if (linked(c, d) < 0) { loose++; leak[c] |= 1 << d; } else edges++; }
    }
    const tree = edges / 2 === litCount - 1;
    const dry = p.houses.filter(([r, c]) => !lit[r * n + c]).length;
    return { lit, litCount, leak, loose, dry, loop: !tree, done: !dry && !loose && tree };
  }

  // ---------- 화면 ----------
  function mount(root, p, api) {
    const n = p.n, N = n * n, S = 10, M = 3.5; // 여백 3.5: 판 가장자리에서 새는 물방울이 판 밖으로 튈 자리
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    svg.style.setProperty('--spill', String((M - 1) / (n * S + 2 * M))); // 물방울 자리는 판 크기에 넣지 않는다 (style.css의 #board)
    let turns = new Array(N).fill(0);
    const tiles = [];
    // 집·수도꼭지 칸: 그 표시가 관 끝을 덮는다
    const covered = new Set([p.src, ...p.houses].map(([r, c]) => r * n + c));
    // 바탕은 하나로 깔고 칸 선만 긋는다 (칸마다 만들면 느린 휴대폰이 멈칫한다)
    PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'pcell' }, svg);
    PZ.cellLines(svg, n, n, S, M, M, () => 'thin');
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const x = M + c * S, y = M + r * S, m = p.tiles[r][c];
        // rotate(0): 돌릴 관이라고 미리 알린다. PZ.crisp가 화소에 맞춰 두면 처음 돌릴 때 관이 살짝 튄다
        const g = PZ.el('g', { class: 'ptile', transform: 'rotate(0)' }, svg);
        const d = [0, 1, 2, 3].filter((k) => m & (1 << k)).map((k) => `M${x + S / 2},${y + S / 2}L${x + S / 2 + PZ.DIRS[k][1] * S / 2},${y + S / 2 + PZ.DIRS[k][0] * S / 2}`).join('');
        PZ.el('path', { d, class: 'pipe' }, g);
        // 관 끝은 빈 동그라미로 막는다. 집·수도꼭지 밑의 끝에는 그리지 않는다
        if (bits(m) > 1) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.3, class: 'pjoint' }, g);
        else if (m && !covered.has(r * n + c)) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 1.7, class: 'pjoint end' }, g);
        tiles.push(g);
      }
    // 집: 돌지 않는 표시 (관 끝 위에 처마가 나온 집 모양). 물이 닿으면 색이 바뀐다
    const isHouse = new Uint8Array(N);
    const houses = p.houses.map(([r, c]) => {
      isHouse[r * n + c] = 1;
      const x = M + c * S + S / 2, y = M + r * S + S / 2;
      // 처마는 옆에서 오는 관(굵기 1.7~2.1)보다 위에 둔다: 처마에 걸리면 관 끝이 깨진 조각처럼 보인다
      return PZ.el('path', { d: `M${x - 2.1},${y + 2.3}V${y - 1.1}H${x - 3}L${x},${y - 3.7}L${x + 3},${y - 1.1}H${x + 2.1}V${y + 2.3}Z`, class: 'phouse' }, svg);
    });
    PZ.el('circle', { cx: M + p.src[1] * S + S / 2, cy: M + p.src[0] * S + S / 2, r: 2.4, class: 'psrc' }, svg);
    board.frame();
    // 새는 곳: 물 찬 관 입구에서 바깥으로 물방울 셋이 부채꼴로 튄다. 관은 가리지 않는다(입구와 틈을 둔다).
    // 입구 앞은 늘 비어 있다: 옆 칸이 이쪽을 향한 관을 가졌다면 이어져 새지 않았을 것이므로
    const leaks = PZ.el('g', { class: 'pleaks' }, svg);
    // 물방울 원 셋: [입구에서 중심까지 거리, 바깥 방향에서 벌어진 각도(도), 반지름]
    // 가운데 원과 옆 원의 중심 거리 1.63 > 반지름 합 1.2 + 테 0.4 라서 테까지 겹치지 않고, 옆 원은 칸 경계에서 0.5 넘게 떨어진다
    const SPRAY = [[2.1, 0, 0.7], [1.6, -50, 0.5], [1.6, 50, 0.5]];
    const DRIP = 0.6; // 물방울이 제 방향으로 흘러 나가며 사라지는 거리 (옆 원이 칸 경계에 닿을 즈음엔 거의 투명하다)
    const shown = new Map(); // 지금 그린 새는 곳 (칸×4+방향 → 물방울 묶음): 계속 새는 곳은 다시 그리지 않아 나타나는 효과가 되풀이되지 않는다
    // 달라진 관만 고친다. 처음에는 돌린 관이 없으므로 모양을 하나도 적지 않는다 (느린 휴대폰에서 판이 빨리 나온다)
    const drawn = tiles.map(() => ({ turn: 0, cls: 'ptile' }));
    const draw = () => {
      const ev = evaluate(p, turns);
      tiles.forEach((g, c) => {
        const was = drawn[c], cls = 'ptile' + (ev.lit[c] ? (ev.done ? ' lit pdone' : ' lit') : ''); // 쓰지 않은 관은 다 풀어도 회색으로 남는다
        if (was.turn !== turns[c]) {
          g.style.transformOrigin = `${M + (c % n) * S + S / 2}px ${M + Math.floor(c / n) * S + S / 2}px`;
          g.style.transform = `rotate(${(was.turn = turns[c]) * 90}deg)`;
        }
        if (was.cls !== cls) g.setAttribute('class', was.cls = cls);
      });
      p.houses.forEach(([r, c], i) => houses[i].classList.toggle('lit', !!ev.lit[r * n + c]));
      const now = new Set();
      for (let c = 0; c < N; c++)
        for (let d = 0; d < 4; d++) {
          if (!(ev.leak[c] & (1 << d))) continue;
          now.add(c * 4 + d);
          if (shown.has(c * 4 + d)) continue;
          const set = PZ.el('g', { class: 'pleakset' }, leaks);
          shown.set(c * 4 + d, set);
          const [dr, dc] = PZ.DIRS[d], ex = M + (c % n) * S + S / 2 + dc * S / 2, ey = M + Math.floor(c / n) * S + S / 2 + dr * S / 2;
          const base = Math.atan2(dr, dc) * 180 / Math.PI;
          const phase = ((c * 4 + d) * 0.618034) % 1; // 새는 곳마다 박자를 조금씩 엇갈리게 (자리로 정해 늘 같다)
          SPRAY.forEach(([far, a, rad], i) => {
            const t = (base + a) * Math.PI / 180;
            const drop = PZ.el('circle', { cx: +(ex + Math.cos(t) * far).toFixed(3), cy: +(ey + Math.sin(t) * far).toFixed(3), r: rad, class: 'pleak' }, set);
            drop.style.setProperty('--dx', `${(Math.cos(t) * DRIP).toFixed(3)}px`);
            drop.style.setProperty('--dy', `${(Math.sin(t) * DRIP).toFixed(3)}px`);
            drop.style.setProperty('--dl', `${-(i / 3 + phase).toFixed(3)}s`); // 셋이 한 주기를 나눠 번갈아 흘러, 한꺼번에 사라지지 않는다
          });
        }
      for (const [k, set] of shown) if (!now.has(k)) { set.remove(); shown.delete(k); }
    };
    draw();
    const turn = ([r, c]) => {
      if (p.tiles[r][c] === 15) return; // 사방으로 이어진 관은 돌려도 같으므로 돌리지 않은 것으로 친다 (되돌리기에도 남지 않는다)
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
      return (r === p.src[0] && c === p.src[1] ? '수도꼭지, ' : isHouse[k] ? '집, ' : '') + '관 ' + SIDES.filter((_, d) => open & (1 << d)).join('·') + (evaluate(p, turns).lit[k] ? ', 물 닿음' : ', 물 안 닿음');
    };
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => turns,
      load: (s) => { turns = s; draw(); },
      reset: () => { turns = new Array(N).fill(0); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, turns);
        return {
          done: ev.done, errors: 0, empty: ev.dry, unit: '집',
          note: ev.loop ? '관이 고리처럼 돌아 이어진 곳이 있습니다.' : ev.loose ? `새는 곳 ${ev.loose}` : undefined,
        };
      },
    };
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'pipes',
    title: '배관 돌리기',
    goal: '관을 돌려 수도꼭지의 물이 모든 집에 닿게 하십시오.',
    rules: [
      '물이 흐르는 관은 <b>새면 안 됩니다</b>. 관 끝이 벽이나 맞물리지 않은 칸을 향하면 샙니다.',
      '물길이 <b>고리처럼 돌면 안 됩니다</b>.',
      '<b>쓰지 않는 관</b>도 있습니다. 물이 안 흐르는 관은 어떻게 두어도 됩니다.',
    ],
    howto: [
      '누를 때마다 시계 방향으로 90° 돕니다. 사방으로 이어진 관은 돌려도 같아서 돌지 않습니다.',
      '물이 닿은 관과 집은 파랗게 보입니다.',
      '물이 새는 관 끝에서는 물방울이 튑니다.',
    ],
    diffs: { easy: '5×5', normal: '7×7', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
