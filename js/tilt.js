// 블록 기울이기 (여러 1×1 블록을 한꺼번에 미는 창고지기 변형)
// 문제: { n, walls: n×n, blocks: [[r,c]...], targets: [[r,c]...], min }
// 한 수 = 판을 한쪽으로 기울이기: 모든 블록이 그쪽으로 벽이나 다른 블록에 막힐 때까지 미끄러진다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // pos: 블록마다 칸 번호. d방향으로 기울인 뒤의 칸 번호들
  function tilt(pos, d, n, walls) {
    const [dy, dx] = PZ.DIRS[d];
    const out = pos.slice(), occ = new Set(pos);
    // 기울이는 쪽에 가까운 블록부터 움직인다
    const order = PZ.range(pos.length).sort((a, b) => {
      const ra = (pos[a] / n) | 0, ca = pos[a] % n, rb = (pos[b] / n) | 0, cb = pos[b] % n;
      return (rb - ra) * dy + (cb - ca) * dx;
    });
    for (const i of order) {
      let r = (out[i] / n) | 0, c = out[i] % n;
      occ.delete(out[i]);
      for (;;) {
        const nr = r + dy, nc = c + dx;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n || walls[nr][nc] || occ.has(nr * n + nc)) break;
        r = nr; c = nc;
      }
      out[i] = r * n + c;
      occ.add(out[i]);
    }
    return out;
  }
  const keyOf = (pos, N) => pos.reduce((v, x) => v * N + x, 0);
  // 너비 우선 탐색용 빠른 tilt: 칸마다 방향별 옆 칸을 미리 구하고, 칸 점유는 판 하나를 돌려 쓴다 (결과는 tilt와 같다)
  function tilter(n, walls) {
    const N = n * n, next = new Int16Array(N * 4).fill(-1), occ = new Uint8Array(N);
    for (let c = 0; c < N; c++)
      for (let d = 0; d < 4; d++) {
        const [dy, dx] = PZ.DIRS[d], nr = ((c / n) | 0) + dy, nc = (c % n) + dx;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && !walls[nr][nc]) next[c * 4 + d] = nr * n + nc;
      }
    const proj = new Int32Array(8), order = new Int32Array(8);
    return (pos, d) => {
      const [dy, dx] = PZ.DIRS[d], k = pos.length, out = pos.slice();
      // 기울이는 쪽에 가까운 블록부터 (tilt의 정렬과 같은 순서: 가까운 순, 같으면 번호 순)
      for (let i = 0; i < k; i++) {
        proj[i] = ((pos[i] / n) | 0) * dy + (pos[i] % n) * dx;
        let j = i;
        while (j > 0 && proj[order[j - 1]] < proj[i]) { order[j] = order[j - 1]; j--; }
        order[j] = i;
        occ[pos[i]] = 1;
      }
      for (let t = 0; t < k; t++) {
        const i = order[t];
        let c = out[i];
        occ[c] = 0;
        for (let m = next[c * 4 + d]; m >= 0 && !occ[m]; m = next[m * 4 + d]) c = m;
        out[i] = c;
        occ[c] = 1;
      }
      for (let i = 0; i < k; i++) occ[out[i]] = 0;
      return out;
    };
  }

  // 시작에서 목표 배치까지 최소 수 (못 가면 -1)
  function minMoves(p) {
    const { n, walls } = p, N = n * n;
    const start = p.blocks.map(([r, c]) => r * n + c), goal = keyOf(p.targets.map(([r, c]) => r * n + c), N);
    const seen = new Set([keyOf(start, N)]), step = tilter(n, walls);
    let frontier = [start];
    for (let depth = 0; frontier.length; depth++) {
      const next = [];
      for (const pos of frontier) {
        if (keyOf(pos, N) === goal) return depth;
        for (let d = 0; d < 4; d++) {
          const q = step(pos, d), k = keyOf(q, N);
          if (!seen.has(k)) { seen.add(k); next.push(q); }
        }
      }
      frontier = next;
    }
    return -1;
  }
  const solveCount = (p) => (minMoves(p) >= 0 ? 1 : 0);

  const DIFF = { easy: { n: 6, k: 2, lo: 3, hi: 5, wall: 0.14 }, normal: { n: 7, k: 3, lo: 6, hi: 9, wall: 0.16 }, hard: { n: 8, k: 4, lo: 12, hi: 20, wall: 0.17 } };

  // 무작위 벽과 블록에서 갈 수 있는 배치를 모두 펼치고, 난이도에 맞는 깊이의 배치를 목표로 삼는다
  function generate(diff, r) {
    const { n, k, lo, hi, wall } = DIFF[diff], N = n * n;
    let best = null;
    for (let attempt = 0; attempt < 80; attempt++) {
      const walls = PZ.grid(n, n, false);
      for (const c of PZ.shuffle(r, PZ.range(N)).slice(0, Math.round(N * wall))) {
        walls[(c / n) | 0][c % n] = true;
        if (!PZ.connected(n, n, (a, b) => !walls[a][b])) walls[(c / n) | 0][c % n] = false;
      }
      const open = PZ.range(N).filter((c) => !walls[(c / n) | 0][c % n]);
      const start = PZ.shuffle(r, open).slice(0, k);
      // 너비 우선으로 배치마다 깊이
      const depth = new Map([[keyOf(start, N), 0]]), step = tilter(n, walls);
      const states = [start], deps = [0]; // deps[i]: states[i]의 깊이
      let frontier = [start];
      for (let dep = 1; frontier.length; dep++) {
        const next = [];
        for (const pos of frontier)
          for (let d = 0; d < 4; d++) {
            const q = step(pos, d), key = keyOf(q, N);
            if (!depth.has(key)) { depth.set(key, dep); next.push(q); states.push(q); deps.push(dep); }
          }
        frontier = next;
      }
      // 목표 배치: 모든 블록이 처음 자리와 다르고 깊이가 범위 안
      const moved = (i) => states[i].every((x, j) => x !== start[j]);
      const cands = [];
      for (let i = 0; i < states.length; i++) if (deps[i] >= lo && deps[i] <= hi && moved(i)) cands.push(i);
      const pack = (i) => ({
        n, walls,
        blocks: start.map((c) => [(c / n) | 0, c % n]),
        targets: states[i].map((c) => [(c / n) | 0, c % n]),
        min: deps[i],
      });
      if (cands.length) {
        // 어려움은 가장 깊은 것 (같으면 먼저 찾은 것)
        const goal = diff === 'hard' ? cands.reduce((a, b) => (deps[b] > deps[a] ? b : a)) : cands[PZ.randInt(r, cands.length)];
        return pack(goal);
      }
      let deepest = -1;
      for (let i = 0; i < states.length; i++) if (moved(i) && (deepest < 0 || deps[i] > deps[deepest])) deepest = i;
      if (deepest >= 0 && (!best || deps[deepest] > best.min)) best = pack(deepest);
    }
    return best;
  }

  function evaluate(p, pos) {
    const n = p.n;
    const on = pos.map((x, i) => x === p.targets[i][0] * n + p.targets[i][1]);
    return { on, done: on.every(Boolean) };
  }

  // 정사각형 점선을 네 모서리·네 변이 똑같이 보이게: 변마다 점선 수를 정수로 맞추고 모서리 가운데에 선이 오게 한다
  const symDash = (side, rx, per, fill) => {
    const straight = side - 2 * rx, quarter = straight + (Math.PI * rx) / 2; // 사각형 길은 왼쪽 위 둥근 모서리 끝에서 시작한다
    const s = ((straight + (Math.PI * rx) / 4) / quarter) * per;
    return { pathLength: 4 * per, 'stroke-dasharray': `${fill} ${1 - fill}`, 'stroke-dashoffset': (((fill / 2 - s) % 1) + 1) % 1 };
  };
  const COLORS = PZ.COLORS.slice(0, 4); // style.css의 선 색
  const NUMS = [1, 2, 3, 4].map(() => 'var(--on-ink)'); // 블록 번호 글자색 (색 없이도 블록과 목표 칸을 짝지을 수 있게 번호를 쓴다)
  const ARROWS = [{ label: '↑', value: 0 }, { label: '→', value: 1 }, { label: '↓', value: 2 }, { label: '←', value: 3 }];

  function mount(root, p, api) {
    const { n, walls } = p, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    const start = () => p.blocks.map(([r, c]) => r * n + c);
    let pos = start(), moves = 0;
    const history = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: walls[r][c] ? 'twall' : 'tcell' }, svg);
    // 칸 선은 따로 (이웃한 벽은 한 덩어리로, 벽이 한쪽으로 밀려 보이지 않게)
    PZ.cellLines(svg, n, n, S, M, M, (a, b) => walls[(a / n) | 0][a % n] && walls[(b / n) | 0][b % n]);
    p.targets.forEach(([r, c], i) => {
      // 블록(칸 안쪽 1)이 올라오면 목표 테두리가 블록 밑에 다 가려지도록 더 안쪽에 그린다 (다른 색 블록과 맞닿지 않게)
      PZ.el('rect', { x: M + c * S + 1.6, y: M + r * S + 1.6, width: S - 3.2, height: S - 3.2, rx: 1, class: 'ttarget', style: `--c:${COLORS[i]}`, ...symDash(S - 3.2, 1, 4, 0.62) }, svg);
      PZ.el('text', { x: M + c * S + S / 2, y: M + r * S + S / 2, class: 'ttnum' }, svg, i + 1); // 번호로도 짝을 알 수 있게
    });
    board.frame();
    const els = pos.map((_, i) => {
      const g = PZ.el('g', { class: 'tblock' }, svg);
      PZ.el('rect', { x: 1, y: 1, width: S - 2, height: S - 2, rx: 2, style: `--c:${COLORS[i]}` }, g);
      PZ.el('text', { x: S / 2, y: S / 2, class: 'tnum', style: `fill:${NUMS[i]}` }, g, i + 1);
      PZ.el('circle', { cx: S - 2.4, cy: 2.4, r: 0.75, class: 'tdot' }, g); // 제자리에 오면 오른쪽 위에 흰 점
      return g;
    });
    const draw = () => {
      const ev = evaluate(p, pos);
      pos.forEach((x, i) => {
        els[i].style.transform = `translate(${M + (x % n) * S}px, ${M + ((x / n) | 0) * S}px)`;
        els[i].classList.toggle('home', ev.on[i]);
      });
    };
    draw();

    const move = (d) => {
      const q = tilt(pos, d, n, walls);
      if (q.every((x, i) => x === pos[i])) return; // 아무것도 안 움직이면 수로 치지 않음
      history.push(pos);
      pos = q;
      moves++;
      draw();
      api.changed();
      tell();
    };
    // 화면 읽기 프로그램: 기울일 때마다 블록 자리를 알린다
    const tell = () => {
      const ev = evaluate(p, pos);
      PZ.say(pos.map((x, i) => `${i + 1}번 ${((x / n) | 0) + 1}행 ${(x % n) + 1}열${ev.on[i] ? ' 제자리' : ''}`).join(', '), svg);
    };
    const undo = () => {
      if (!history.length) return;
      pos = history.pop();
      moves--;
      draw();
      api.changed();
    };
    PZ.keypad(api.pad, [...ARROWS.map((a) => ({ ...a, name: PZ.ARROW_KEYS[a.value].to + ' 기울이기' })), { label: '한 수 무르기', value: 'undo', cls: 'wide' }], (v) => (v === 'undo' ? undo() : move(v)));

    // 판 위에서 쓸어 넘기기
    let swipe = null;
    svg.addEventListener('pointerdown', (ev) => { ev.preventDefault(); swipe = board.point(ev); svg.setPointerCapture(ev.pointerId); });
    svg.addEventListener('pointerup', (ev) => {
      if (!swipe) return;
      const pt = board.point(ev), dx = pt.x - swipe.x, dy = pt.y - swipe.y;
      swipe = null;
      if (Math.hypot(dx, dy) < S * 0.6) return;
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    });
    svg.addEventListener('pointercancel', () => (swipe = null));

    const KEYS = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3 };
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => ({ pos, moves, history }),
      load: (s) => { pos = s.pos; moves = s.moves; history.splice(0, history.length, ...s.history); draw(); },
      ownUndo: true,
      reset: () => { pos = start(); moves = 0; history.length = 0; draw(); api.changed(); },
      key: (e) => {
        if (e.key in KEYS) { move(KEYS[e.key]); e.preventDefault(); return true; }
        if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) { undo(); e.preventDefault(); return true; }
        return false;
      },
      check: () => {
        const ev = evaluate(p, pos);
        return { done: ev.done, errors: 0, empty: 0, note: `${moves}수 · 가장 적게는 ${p.min}수` };
      },
    };
  }

  PZ.register({
    id: 'tilt',
    title: '블록 기울이기',
    goal: '블록마다 같은 색·번호의 테두리 칸에 동시에 올려놓으십시오.',
    rules: [
      '판을 기울이면 <b>모든 블록이 한꺼번에</b> 벽이나 다른 블록에 막힐 때까지 미끄러집니다.',
    ],
    howto: [
      '판을 쓸어 넘기거나, 화살표 단추나 화살표 키로 기울입니다.',
      '"한 수 무르기"로 한 수씩 되돌립니다.',
    ],
    diffs: { easy: '6×6 · 블록 2개', normal: '7×7 · 블록 3개', hard: '8×8 · 블록 4개' },
    unique: false,
    generate, solveCount, evaluate, mount,
  });
})();
