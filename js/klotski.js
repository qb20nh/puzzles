// 블록 밀기 (클로츠키 계열)
// 문제: { w, h, pieces: [{ t, r, c }], goal: [r, c], min }
// t: 'B' 2×2(꺼낼 블록), 'V' 세로 1×2, 'H' 가로 2×1, 'S' 1×1
// 한 수 = 블록 하나를 한 방향으로 한 칸 이상 곧게 미는 것
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const SIZE = { B: [2, 2], V: [2, 1], H: [1, 2], S: [1, 1] };

  // 상태 = 칸마다 0(빈칸·덮인 칸) 또는 그 칸에 왼쪽 위가 놓인 블록 종류(1 B, 2 V, 3 H, 4 S)를 5진수로 적은 수.
  // 덮인 칸은 블록 자리로 정해지므로 이것만으로 상태가 하나로 정해진다. 같은 모양 블록은 구별하지 않는다.
  const CODE = { B: 1, V: 2, H: 3, S: 4 }, TYPE = [null, 'B', 'V', 'H', 'S'];
  const encode = (arr) => { let v = 0; for (let k = arr.length - 1; k >= 0; k--) v = v * 5 + arr[k]; return v; };
  const decode = (num, arr) => { for (let k = 0; k < arr.length; k++) { const d = num % 5; arr[k] = d; num = (num - d) / 5; } return arr; };
  const keyOf = (pieces, w, h) => { const arr = new Array(w * h).fill(0); for (const { t, r, c } of pieces) arr[r * w + c] = CODE[t]; return encode(arr); };
  const piecesOf = (key, w, h) => decode(key, new Array(w * h)).flatMap((v, k) => (v ? [{ t: TYPE[v], r: (k / w) | 0, c: k % w }] : []));

  // 블록 i를 d방향으로 몇 칸까지 밀 수 있는지 (화면용)
  function reach(pieces, i, d, w, h) {
    const occ = new Uint8Array(w * h);
    pieces.forEach(({ t, r, c }, j) => {
      if (j === i) return;
      const [ph, pw] = SIZE[t];
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) occ[(r + y) * w + c + x] = 1;
    });
    const { t, r, c } = pieces[i], [ph, pw] = SIZE[t], [dy, dx] = PZ.DIRS[d];
    let k = 0;
    for (;;) {
      const nr = r + dy * (k + 1), nc = c + dx * (k + 1);
      if (nr < 0 || nc < 0 || nr + ph > h || nc + pw > w) break;
      let free = true;
      for (let y = 0; y < ph && free; y++) for (let x = 0; x < pw; x++) if (occ[(nr + y) * w + nc + x]) { free = false; break; }
      if (!free) break;
      k++;
    }
    return k;
  }

  // 한 수로 갈 수 있는 상태들을 visit(열쇠, 옮긴 블록의 원래 칸, 새 칸)으로 넘긴다.
  // cells: 그 상태의 칸 기호를 이미 들고 있으면 넘긴다 (열쇠를 풀지 않아도 되게)
  function makeStepper(w, h) {
    const N = w * h, own = new Array(N), occ = new Int8Array(N), P = PZ.range(N).map((k) => 5 ** k);
    // 기호별 높이·너비, 방향별 dy·dx를 수 배열로 (배열을 풀어 쓰지 않아 빠르다)
    const PH = [0, 2, 2, 1, 1], PW = [0, 2, 1, 2, 1], DY = PZ.DIRS.map((d) => d[0]), DX = PZ.DIRS.map((d) => d[1]);
    return (key, visit, cells) => {
      const arr = cells || decode(key, own);
      occ.fill(-1);
      for (let k = 0; k < N; k++) {
        const t = arr[k];
        if (!t) continue;
        const ph = PH[t], pw = PW[t], r = (k / w) | 0, c = k % w;
        for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) occ[(r + y) * w + c + x] = k;
      }
      for (let k = 0; k < N; k++) {
        const t = arr[k];
        if (!t) continue;
        const ph = PH[t], pw = PW[t], r = (k / w) | 0, c = k % w;
        for (let d = 0; d < 4; d++) {
          const dy = DY[d], dx = DX[d];
          for (let s = 1; ; s++) {
            const nr = r + dy * s, nc = c + dx * s;
            if (nr < 0 || nc < 0 || nr + ph > h || nc + pw > w) break;
            let free = true;
            for (let y = 0; y < ph && free; y++) for (let x = 0; x < pw; x++) { const o = occ[(nr + y) * w + nc + x]; if (o !== -1 && o !== k) { free = false; break; } }
            if (!free) break;
            // 옮긴 블록 자리만 바뀌므로 열쇠도 그 두 자리만 고친다 (encode와 같은 값, 2^53 아래라 정확하다)
            const nk = nr * w + nc;
            visit(key + t * (P[nk] - P[k]), k, nk);
          }
        }
      }
    };
  }

  // 상태 열쇠(2^53 아래 정수) → 번호. 열린 주소 해시라 수십만 상태에서 Map·Set보다 몇 배 빠르다
  function keyTable() {
    let bits = 16, cap = 1 << bits, keys = new Float64Array(cap), ids = new Int32Array(cap), size = 0; // ids: 번호+1 (0은 빈 자리)
    const slot = (k) => {
      let h = (k >>> 0) ^ Math.imul((k / 4294967296) | 0, 0x9e3779b1);
      h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      let i = (h ^ (h >>> 16)) >>> (32 - bits);
      while (ids[i] && keys[i] !== k) i = (i + 1) & (cap - 1);
      return i;
    };
    const get = (k) => ids[slot(k)] - 1;
    const put = (k, id) => {
      if (2 * (size + 1) > cap) {
        const ok = keys, oi = ids;
        bits++; cap *= 2; keys = new Float64Array(cap); ids = new Int32Array(cap);
        for (let i = 0; i < ok.length; i++) if (oi[i]) { const j = slot(ok[i]); keys[j] = ok[i]; ids[j] = oi[i]; }
      }
      const i = slot(k);
      if (!ids[i]) size++;
      keys[i] = k; ids[i] = id + 1;
    };
    return { get, put };
  }

  const atGoal = (key, w, goal) => Math.floor(key / 5 ** (goal[0] * w + goal[1])) % 5 === 1;

  // 시작에서 목표까지 최소 수 (못 가면 -1)
  function minMoves(p, cap = 5e5) {
    const { w, h } = p, step = makeStepper(w, h);
    const start = keyOf(p.pieces, w, h);
    const seen = new Set([start]);
    let frontier = [start];
    for (let d = 0; frontier.length && seen.size < cap; d++) {
      const next = [];
      for (const k of frontier) {
        if (atGoal(k, w, p.goal)) return d;
        step(k, (n) => { if (!seen.has(n)) { seen.add(n); next.push(n); } });
      }
      frontier = next;
    }
    return -1;
  }
  const solveCount = (p) => (minMoves(p) >= 0 ? 1 : 0);

  // 블록 구성: 20칸 가운데 18칸을 덮고 빈칸 2개 (2×2 하나 + 세로·가로·작은 블록으로 14칸)
  const SETS = {
    easy: [{ B: 1, V: 3, H: 2, S: 4 }, { B: 1, V: 2, H: 3, S: 4 }],
    normal: [{ B: 1, V: 4, H: 1, S: 4 }, { B: 1, V: 3, H: 2, S: 4 }],
    hard: [{ B: 1, V: 4, H: 1, S: 4 }, { B: 1, V: 4, H: 2, S: 2 }, { B: 1, V: 5, H: 0, S: 4 }],
  };
  const RANGE = { easy: [8, 16], normal: [22, 40], hard: [55, 75] }; // 단계마다 풀이 시간이 2~3배가 되게

  // taken: 미리 막아 둘 칸 번호들
  function randomLayout(w, h, set, r, taken = []) {
    for (let tries = 0; tries < 200; tries++) {
      const occ = new Uint8Array(w * h), pieces = [];
      for (const k of taken) occ[k] = 1;
      const order = [];
      for (const t of ['B', 'V', 'H', 'S']) for (let k = 0; k < (set[t] || 0); k++) order.push(t);
      let ok = true;
      for (const t of order) {
        const [ph, pw] = SIZE[t], spots = [];
        for (let y = 0; y + ph <= h; y++)
          for (let x = 0; x + pw <= w; x++) {
            let free = true;
            for (let a = 0; a < ph && free; a++) for (let b = 0; b < pw; b++) if (occ[(y + a) * w + x + b]) { free = false; break; }
            if (free) spots.push([y, x]);
          }
        if (!spots.length) { ok = false; break; }
        const [y, x] = spots[PZ.randInt(r, spots.length)];
        for (let a = 0; a < ph; a++) for (let b = 0; b < pw; b++) occ[(y + a) * w + x + b] = 1;
        pieces.push({ t, r: y, c: x });
      }
      if (ok) return pieces;
    }
    return null;
  }

  // 쉬움·보통: 큰 블록을 출구에 둔 배치에서 hi수 안쪽만 펼쳐 거리가 맞을 만한 상태를 고르고, 앞으로 너비 우선으로
  // 참 최소 수를 다시 잰다 (다른 목표 상태가 더 가까울 수 있으므로). 갈 수 있는 상태 전체(수십만)를 펼치지 않는다
  function nearGoal(w, h, goal, set, lo, hi, r) {
    const rest = { ...set, B: 0 }, occ = [];
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) occ.push((goal[0] + y) * w + goal[1] + x);
    const pieces = randomLayout(w, h, rest, r, occ);
    if (!pieces) return null;
    pieces.push({ t: 'B', r: goal[0], c: goal[1] });
    const step = makeStepper(w, h), start = keyOf(pieces, w, h);
    const dist = new Map([[start, 0]]);
    let frontier = [start];
    for (let d = 1; d <= hi && frontier.length; d++) {
      const next = [];
      for (const k of frontier) step(k, (n) => { if (!dist.has(n)) { dist.set(n, d); next.push(n); } });
      frontier = next;
    }
    const cands = [...dist].filter(([k, d]) => d >= lo && !atGoal(k, w, goal));
    for (let t = 0; t < 6 && cands.length; t++) {
      const [k] = cands.splice(PZ.randInt(r, cands.length), 1)[0];
      const p = { w, h, goal, pieces: piecesOf(k, w, h) };
      const m = minMoves(p);
      if (m >= lo && m <= hi) return { ...p, min: m };
    }
    return null;
  }

  function generate(diff, r) {
    const w = 4, h = 5, goal = [3, 1];
    const [lo, hi] = RANGE[diff];
    if (diff === 'hard') {
      // 어려움: 무작위 배치를 그대로 시작으로 삼고 가장 적은 수를 잰다 (앞에서부터 너비 우선).
      // 범위에 드는 배치는 5%쯤이라 첫 배치가 맞는 씨앗만 표에 고른다(PZ.record에서 처음이 빗나가면 PZ.misses).
      // 그런 씨앗이 4096개 안에는 모자라 이 단계는 씨앗을 세 글자(26만 개)에서 찾는다. 표 밖 번호는 맞을 때까지 다시 놓는다
      for (let attempt = 0; ; attempt++) {
        const set = SETS[diff][PZ.randInt(r, SETS[diff].length)], pieces = randomLayout(w, h, set, r);
        // 표의 판이면 가장 적은 수를 표에서 받는다 (깊이 55~75까지 펼치는 데 0.1초 넘게 들어서)
        const min = !pieces ? -1 : PZ.guess && PZ.hint !== undefined ? lo + PZ.hint : minMoves({ w, h, goal, pieces });
        if (min >= lo && min <= hi) return { w, h, goal, pieces, min };
        // 잴 때 첫 배치가 빗나가면 표에 못 쓰는 씨앗이므로 더 놓아 보지 않는다 (tests/seeds.js는 판을 버린다)
        if (PZ.record) { PZ.misses++; return null; }
      }
    }
    for (let attempt = 0; attempt < 40; attempt++) {
      const p = nearGoal(w, h, goal, SETS[diff][PZ.randInt(r, SETS[diff].length)], lo, hi, r);
      if (p) return p;
    }
    // 그래도 없으면: 무작위 배치에서 갈 수 있는 모든 상태를 펼치고, 목표에서 거꾸로 잰 거리가 범위 안인 상태를 시작으로 고른다
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const set = SETS[diff][PZ.randInt(r, SETS[diff].length)];
      const pieces = randomLayout(w, h, set, r);
      if (!pieces) continue;
      const step = makeStepper(w, h);
      // 상태마다 번호를 매겨 열쇠는 all[번호], 칸 기호는 pool[번호×20…], 거리는 dist[번호]로.
      // 펼칠 때 이웃 번호를 adj에 적어 두어, 거꾸로 잴 때는 다시 펼치지 않는다
      const N = w * h, LIM = 3e5, tab = keyTable(), all = [];
      let pool = new Uint8Array(N * 4096), adj = new Int32Array(1 << 16), nAdj = 0;
      const from = [0];
      const start = keyOf(pieces, w, h);
      tab.put(start, 0); all.push(start);
      decode(start, pool.subarray(0, N));
      let cur = 0;
      const add = (n, k, nk) => {
        let j = tab.get(n);
        if (j < 0) {
          j = all.length;
          tab.put(n, j); all.push(n);
          if ((j + 1) * N > pool.length) { const p2 = new Uint8Array(pool.length * 2); p2.set(pool); pool = p2; }
          pool.copyWithin(j * N, cur * N, cur * N + N);
          pool[j * N + nk] = pool[j * N + k]; pool[j * N + k] = 0;
        }
        if (nAdj === adj.length) { const a2 = new Int32Array(adj.length * 2); a2.set(adj); adj = a2; }
        adj[nAdj++] = j;
      };
      for (; cur < all.length && all.length < LIM; cur++) { step(all[cur], add, pool.subarray(cur * N, cur * N + N)); from.push(nAdj); }
      if (all.length >= LIM) continue; // 너무 넓으면 거리가 틀릴 수 있어 버린다
      // 목표 상태들에서 거꾸로 너비 우선 (움직임은 되돌릴 수 있으므로 같은 이웃 관계). order: 거리를 매긴 차례
      const dist = new Int32Array(all.length).fill(-1), order = [];
      for (let i = 0; i < all.length; i++) if (atGoal(all[i], w, goal)) { dist[i] = 0; order.push(i); }
      if (!order.length) continue;
      for (let q = 0; q < order.length; q++) {
        const i = order[q], dk = dist[i] + 1;
        for (let e = from[i]; e < from[i + 1]; e++) { const j = adj[e]; if (dist[j] < 0) { dist[j] = dk; order.push(j); } }
      }
      const cands = order.filter((i) => dist[i] >= lo && dist[i] <= hi);
      if (cands.length) {
        const pick = cands[PZ.randInt(r, cands.length)];
        return { w, h, goal, pieces: piecesOf(all[pick], w, h), min: dist[pick] };
      }
      const far = order.reduce((a, b) => (dist[b] > dist[a] ? b : a));
      if (!best || dist[far] > best[1]) best = [all[far], dist[far]];
    }
    // 범위에 맞는 것을 못 찾으면 찾은 것 가운데 가장 먼 것
    return { w, h, goal, pieces: piecesOf(best[0], w, h), min: best[1] };
  }

  function evaluate(p, pieces) {
    const big = pieces.find((x) => x.t === 'B');
    return { done: big.r === p.goal[0] && big.c === p.goal[1] };
  }

  // 정사각형 점선: 네 모서리와 네 변이 똑같이 보이게 변마다 per개로 맞추고 모서리는 꺾인 선으로 잇는다. 토막을 하나하나 적어야 테마가 읽어 블록 밑에 그릴 수 있다 (js/theme/pieces.js)
  const dashes = (x, y, side, per, fill) => {
    const step = side / per, h = (step * fill) / 2, f = (v) => +v.toFixed(3), R = x + side, B = y + side; let d = '';
    for (let i = 1; i < per; i++) { const a = f(x + i * step - h), b = f(x + i * step + h), c = f(y + i * step - h), e = f(y + i * step + h); d += `M${a},${y}H${b}M${a},${B}H${b}M${x},${c}V${e}M${R},${c}V${e}`; }
    return d + `M${x},${f(y + h)}V${y}H${f(x + h)}M${f(R - h)},${y}H${R}V${f(y + h)}M${R},${f(B - h)}V${B}H${f(R - h)}M${f(x + h)},${B}H${x}V${f(B - h)}`;
  };
  const COLORS = { B: PZ.COLORS[0], V: PZ.COLORS[1], H: PZ.COLORS[1], S: PZ.COLORS[2] }; // 빨강, 파랑, 초록: 꺼낼 블록이 한눈에 띄고 나머지는 차분하게

  function mount(root, p, api) {
    const { w, h } = p, S = 10, M = 1.4; // 여백: 벽(1.2)이 다 들어가는 만큼
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M, cls: 'board tall' }), { svg } = board;
    let pieces = p.pieces.map((x) => ({ ...x }));
    const steps = PZ.steps();
    // 판과 출구
    PZ.el('rect', { x: M, y: M, width: w * S, height: h * S, class: 'kbed' }, svg);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) PZ.el('rect', { x: M + x * S, y: M + y * S, width: S, height: S, class: 'kgrid' }, svg);
    // 벽은 바닥 바깥에 세운다: 블록이 벽 위로 올라오지 않고, 출구의 점선과도 겹치지 않는다
    const W = 0.6, gx = M + p.goal[1] * S, gy = M + p.goal[0] * S, L = M - W, R = M + w * S + W, B = M + h * S + W;
    PZ.el('rect', { x: gx, y: gy, width: 2 * S, height: 2 * S, class: 'kexit', style: `--c:${COLORS.B}` }, svg); // 꺼낼 블록의 색을 바닥에 옅게 깐다
    PZ.el('path', { d: dashes(gx + 0.4, gy + 0.4, 2 * S - 0.8, 8, 0.55), class: 'kgoal' }, svg);
    PZ.el('path', { d: `M${gx - W},${B}H${L}V${L}H${R}V${B}H${gx + 2 * S + W}` /* 출구 왼쪽 끝에서 시작해 한 줄로 (모서리가 끊기지 않게) */, class: 'kwall' }, svg);
    const layer = PZ.el('g', {}, svg);
    const els = pieces.map((pc) => {
      const [ph, pw] = SIZE[pc.t];
      const g = PZ.el('g', { class: 'kpiece' }, layer);
      PZ.el('rect', { x: 0.4, y: 0.4, width: pw * S - 0.8, height: ph * S - 0.8, rx: 1.6, class: 'k' + pc.t, style: `--c:${COLORS[pc.t]}` }, g);
      PZ.el('rect', { x: 1.4, y: 1.4, width: pw * S - 2.8, height: ph * S - 2.8, rx: 1, class: 'ksel' }, g); // 고른 블록 표시
      return g;
    });
    const place = (i, dx = 0, dy = 0, smooth = true) => {
      const pc = pieces[i];
      els[i].style.transition = smooth ? '' : 'none';
      els[i].style.transform = `translate(${M + pc.c * S + dx}px, ${M + pc.r * S + dy}px)`;
    };
    const drawAll = () => pieces.forEach((_, i) => place(i));
    drawAll();

    const pieceAt = ([y, x]) => pieces.findIndex(({ t, r, c }) => { const [ph, pw] = SIZE[t]; return y >= r && y < r + ph && x >= c && x < c + pw; });
    // 고른 블록: 마지막으로 누른 블록. 아래 방향 단추와 키보드가 이 블록을 민다
    let sel = -1, chain = null; // chain: 바로 앞에 단추·키로 민 블록과 방향 (같은 쪽으로 이어 밀면 한 수로 센다)
    const copy = () => pieces.map((x) => ({ ...x }));
    const select = (i) => { sel = i; els.forEach((g, k) => g.classList.toggle('sel', k === sel)); };
    // 블록 i를 d쪽으로 한 칸 민다. 못 밀면 false
    const push = (i, d) => {
      if (i < 0 || reach(pieces, i, d, w, h) < 1) return false;
      if (!(chain && chain.i === i && chain.d === d)) steps.add(copy());
      pieces[i] = { ...pieces[i], r: pieces[i].r + PZ.DIRS[d][0], c: pieces[i].c + PZ.DIRS[d][1] };
      chain = steps.cancel(pieces) ? null : { i, d };
      place(i);
      api.changed();
      return true;
    };
    const NAMES = { B: '빨간 큰 블록', V: '세로 블록', H: '가로 블록', S: '작은 블록' };
    const where = (i) => `${pieces[i].r + 1}행 ${pieces[i].c + 1}열`;
    let drag = null;
    svg.addEventListener('pointerdown', (ev) => {
      const cell = board.cellAt(ev);
      if (!cell) return;
      const i = pieceAt(cell);
      if (i < 0) return;
      select(i);
      chain = null;
      ev.preventDefault();
      const pt = board.point(ev);
      drag = { i, x: pt.x, y: pt.y, d: -1, k: 0 };
      svg.setPointerCapture(ev.pointerId);
    });
    // 끄는 도중 다른 축으로 꺾으면, 그때까지 민 칸만큼을 한 수로 놓고 그 자리에서 새 방향으로 이어 민다
    const commit = () => {
      const { i, d, k } = drag;
      if (k <= 0) return;
      const [uy, ux] = PZ.DIRS[d];
      steps.add(copy());
      pieces[i] = { ...pieces[i], r: pieces[i].r + uy * k, c: pieces[i].c + ux * k };
      steps.cancel(pieces);
      drag.x += ux * k * S; drag.y += uy * k * S;
      drag.k = 0;
      api.changed();
    };
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      let pt = board.point(ev), dx = pt.x - drag.x, dy = pt.y - drag.y;
      // 꺾임은 블록이 멈춘 칸을 기준으로 본다: 옆으로 간 거리가 그 칸에서 더 민 거리보다 크면 꺾은 것
      // (막혀서 더 못 가는 쪽으로 지나치게 끈 거리는 반 칸까지만 친다)
      let turn = false;
      if (drag.k > 0) {
        const [uy, ux] = PZ.DIRS[drag.d];
        const rest = Math.min(Math.abs(ux * dx + uy * dy - drag.k * S), S / 2), side = Math.abs(uy * dx - ux * dy);
        turn = side >= 1.5 && side > rest;
      }
      if (turn) {
        commit();
        dx = pt.x - drag.x; dy = pt.y - drag.y;
      }
      if (Math.hypot(dx, dy) < 1.5) { place(drag.i, 0, 0, false); drag.k = 0; return; }
      const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
      const max = reach(pieces, drag.i, d, w, h) * S;
      const along = Math.min(Math.abs(d % 2 ? dx : dy), max);
      drag.d = d;
      drag.k = Math.round(along / S);
      const [uy, ux] = PZ.DIRS[d];
      place(drag.i, ux * along, uy * along, false);
    });
    const finish = () => {
      if (!drag) return;
      const { i, d, k } = drag;
      drag = null;
      if (k > 0) {
        steps.add(copy());
        pieces[i] = { ...pieces[i], r: pieces[i].r + PZ.DIRS[d][0] * k, c: pieces[i].c + PZ.DIRS[d][1] * k };
        steps.cancel(pieces);
      }
      place(i);
      api.changed();
    };
    svg.addEventListener('pointerup', finish);
    svg.addEventListener('pointercancel', finish);

    const undo = () => {
      if (!steps.history.length) return;
      pieces = steps.undo();
      chain = null;
      drawAll();
      api.changed();
    };
    // 끌지 않고 밀기: 블록을 누른 뒤 방향 단추로 한 칸씩 (KWCAG 6.5.1)
    PZ.arrowPad(api.pad, '고른 블록 밀기', (v) => {
      if (sel < 0) return api.toast('먼저 밀 블록을 누르십시오.');
      if (!push(sel, v)) return api.toast('그쪽으로는 막혀 있습니다.');
      PZ.say(`${NAMES[pieces[sel].t]} ${where(sel)}`, svg);
    });
    // 키보드: 화살표로 칸을 옮기고, Enter·Space로 그 칸의 블록을 고르고, Shift+화살표로 커서 칸의 블록을 민다
    board.keyboard({
      tap: (at) => { const i = pieceAt(at); select(i); chain = null; },
      shift: (at, [dy, dx]) => {
        const i = pieceAt(at);
        if (i < 0) return false;
        select(i);
        if (push(i, PZ.DIRS.findIndex(([y, x]) => y === dy && x === dx))) { at[0] += dy; at[1] += dx; }
        return true;
      },
    });
    board.describe = (at) => {
      const i = pieceAt(at), goal = at[0] >= p.goal[0] && at[0] < p.goal[0] + 2 && at[1] >= p.goal[1] && at[1] < p.goal[1] + 2;
      return (i < 0 ? '빈칸' : `${NAMES[pieces[i].t]}${i === sel ? ', 고름' : ''}`) + (goal ? ', 출구 자리' : '');
    };

    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => ({ pieces, ...steps.save() }),
      load: (s) => { pieces = s.pieces; steps.load(s); chain = null; select(-1); drawAll(); },
      ownUndo: { can: () => steps.history.length > 0, undo },
      reset: () => { pieces = p.pieces.map((x) => ({ ...x })); steps.clear(); chain = null; drawAll(); api.changed(); },
      key: (e) => {
        if ((PZ.letterOf(e) === 'z' && (e.ctrlKey || e.metaKey)) || e.key === 'Backspace') { undo(); e.preventDefault(); return true; }
        return board.key(e);
      },
      check: () => ({ ...evaluate(p, pieces), errors: 0, empty: 0, note: `${steps.history.length}수, 목표 ${p.min}수` }),
    };
  }

  PZ.register({
    id: 'klotski',
    title: '블록 밀기',
    goal: '빨간 큰 블록을 아래쪽 출구(점선)로 옮기십시오.',
    rules: [
      '블록은 빈 곳으로 <b>가로·세로로만</b> 밉니다. 들거나 돌릴 수 없습니다.',
      '한 블록을 한 번 미는 것이 <b>한 수</b>입니다 (여러 칸을 밀어도).',
    ],
    howto: [
      '블록을 누른 채 끕니다. 끄는 중 방향을 꺾으면 한 수가 더해집니다.',
      '블록을 누른 뒤 화살표 단추로 한 칸씩 밀어도 됩니다.',
      '"되돌리기"로 한 수씩 무릅니다. 바로 앞에 민 것을 제자리로 도로 밀어도 한 수가 줄어듭니다.',
    ],
    diffs: { easy: '4×5 · 8~16수', normal: '4×5 · 22~40수', hard: '4×5 · 55~75수' },
    unique: false,
    generate, solveCount, evaluate, mount,
    hint: (q, mode) => (mode === 'hard' ? q.min - RANGE.hard[0] : undefined),
  });
})();
