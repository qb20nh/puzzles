// 같은 숫자 잇기 (넘버링크, 모든 칸을 지나야 함)
// 문제: { h, w, pairs: [[r1,c1,r2,c2], ...] }  (k번째 쌍 = 숫자 k+1)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  function neighbors(h, w) {
    const nb = [];
    for (let c = 0; c < h * w; c++) {
      const y = (c / w) | 0, x = c % w, a = [];
      if (y > 0) a.push(c - w);
      if (x < w - 1) a.push(c + 1);
      if (y < h - 1) a.push(c + w);
      if (x > 0) a.push(c - 1);
      nb.push(a);
    }
    return nb;
  }

  // 쌍을 하나씩 잇는 깊이 우선 탐색. 남은 칸/쌍이 여전히 풀릴 수 있는지 매 걸음 가지치기.
  function solveCount(p, limit = 2, budget = 2e6, stat) {
    const { h, w } = p, N = h * w, K = p.pairs.length;
    const nb = neighbors(h, w);
    const own = new Int32Array(N).fill(-1);
    const A = [], B = [];
    p.pairs.forEach(([a, b, c, d], k) => {
      A[k] = a * w + b; B[k] = c * w + d;
      own[A[k]] = k; own[B[k]] = k;
    });
    const done = new Uint8Array(K);
    const comp = new Int32Array(N);
    const stack = new Int32Array(N);
    // 상태 검사: cur = 지금 잇는 쌍, head = 그 쌍의 머리 (가장 자주 불려서 이웃을 형식 배열로, 버퍼는 다시 쓴다)
    const nbT = nb.map((a) => Int32Array.from(a)), used = new Uint8Array(N);
    const touches = (c, x) => { const a = nbT[c]; for (let i = 0; i < a.length; i++) if (comp[a[i]] === x) return true; return false; };
    const feasible = (cur, head) => {
      // 막다른 빈칸: 빈칸은 경로 가운데에 놓이므로 열린 이웃이 둘 이상 있어야 한다 (가장 싸고 자주 걸려서 먼저 본다)
      for (let c = 0; c < N; c++) {
        if (own[c] !== -1) continue;
        let deg = 0;
        const a = nbT[c];
        for (let i = 0; i < a.length; i++) {
          const d = a[i];
          if (own[d] === -1) deg++;
          else {
            const k = own[d];
            if (!done[k] && (d === B[k] || (k === cur ? d === head : d === A[k]))) deg++;
          }
        }
        if (deg < 2) return false;
      }
      // 빈칸 + 아직 못 이은 쌍의 끝을 묶어 연결 요소를 만든다
      for (let c = 0; c < N; c++) comp[c] = -1;
      let nc = 0;
      for (let s = 0; s < N; s++) {
        if (own[s] !== -1 || comp[s] >= 0) continue;
        let sp = 0;
        stack[sp++] = s; comp[s] = nc;
        while (sp) {
          const a = nbT[stack[--sp]];
          for (let i = 0; i < a.length; i++) { const d = a[i]; if (own[d] === -1 && comp[d] < 0) { comp[d] = nc; stack[sp++] = d; } }
        }
        nc++;
      }
      // 각 빈 요소는 남은 쌍 하나가 양 끝 모두 닿아야 채울 수 있다
      for (let x = 0; x < nc; x++) used[x] = 0;
      for (let k = 0; k < K; k++) {
        if (done[k]) continue;
        const e1 = k === cur ? head : A[k], e2 = B[k], a1 = nbT[e1];
        let next = false;
        for (let i = 0; i < a1.length; i++) if (a1[i] === e2) next = true;
        if (next) { // 이미 붙어 있음
          for (let i = 0; i < a1.length; i++) { const x = comp[a1[i]]; if (x >= 0 && touches(e2, x)) used[x] = 1; }
          continue;
        }
        let ok = false;
        for (let i = 0; i < a1.length; i++) {
          const x = comp[a1[i]];
          if (x >= 0 && touches(e2, x)) { ok = true; used[x] = 1; }
        }
        if (!ok) return false;
      }
      for (let x = 0; x < nc; x++) if (!used[x]) return false;
      return true;
    };
    let count = 0, nodes = 0;
    const order = PZ.range(K).sort((a, b) => {
      const da = Math.abs(((A[a] / w) | 0) - ((B[a] / w) | 0)) + Math.abs((A[a] % w) - (B[a] % w));
      const db = Math.abs(((A[b] / w) | 0) - ((B[b] / w) | 0)) + Math.abs((A[b] % w) - (B[b] % w));
      return da - db;
    });
    const solvePair = (oi) => {
      if (oi === K) {
        for (let c = 0; c < N; c++) if (own[c] === -1) return false;
        count++;
        if (stat) (stat.sols ||= []).push(own.slice()); // 찾은 답들 (두 답에서 어느 선이 다르게 가는지 보려고)
        return count >= limit;
      }
      const k = order[oi];
      const walk = (head) => {
        if (++nodes > budget) return true;
        for (const d of nb[head]) {
          if (d === B[k]) {
            done[k] = 1;
            const stop = (oi + 1 === K || feasible(-1, -1)) && solvePair(oi + 1);
            done[k] = 0;
            if (stop) return true;
            continue;
          }
          if (own[d] !== -1) continue;
          own[d] = k;
          const stop = feasible(k, d) && walk(d);
          own[d] = -1;
          if (stop) return true;
        }
        return false;
      };
      return walk(A[k]);
    };
    if (feasible(-1, -1)) solvePair(0);
    if (stat) stat.nodes = nodes;
    return nodes > budget ? -1 : count;
  }

  const DIFF = {
    // pick: 판을 몇 개 만들어 그중 가장 어려운 것(음수면 가장 쉬운 것)을 낸다
    easy: { h: 6, w: 6, minLen: 3, maxLen: 12 },
    normal: { h: 7, w: 7, minLen: 4, maxLen: 16, pick: 3 },
    // 어려움은 판을 키우지 않고 선을 길게 한다: 숫자 쌍이 많다고 어렵지 않고, 선이 길고 돌아갈수록 어렵다.
    // (8×8에서 선을 길게 하면 답이 하나인 판을 찾는 데 몇 초씩 걸린다)
    hard: { h: 7, w: 7, minLen: 4, maxLen: 16, pick: 7 }, // 보통과 같은 판을 일곱 개 만들어 가장 어려운 것 (여덟이면 느린 기기에서 2초를 넘겼다)
  };

  // 어려운 정도: 선 하나의 평균 길이 + 선이 두 끝 사이 지름길보다 돌아가는 정도(돌아간 칸 비율 × 10)
  const grade = (p) => {
    const cells = p.h * p.w;
    const direct = p.pairs.reduce((s, [a, b, c, d]) => s + Math.abs(a - c) + Math.abs(b - d) + 1, 0);
    return cells / p.pairs.length + (10 * (cells - direct)) / cells;
  };
  // 해밀턴 경로를 여러 토막으로 잘라 쌍을 만들고, 답이 하나인 것을 고른다
  function generate(diff, r) {
    const pick = DIFF[diff].pick;
    if (!pick) return make(diff, r);
    let best = null, bestScore = 0;
    for (let i = 0; i < Math.abs(pick); i++) {
      const p = make(diff, r), s = grade(p) * Math.sign(pick);
      if (!best || s > bestScore) { best = p; bestScore = s; }
    }
    return best;
  }

  function make(diff, r) {
    const { h, w, minLen, maxLen } = DIFF[diff];
    // 경로 하나를 만드는 데 드는 시간이 답 세기보다 커서, 한 경로를 여러 방법으로 잘라 본다
    for (let attempt = 0, path; ; attempt++) {
      if (attempt % 8 === 0) path = PZ.hamPath(h, w, r);
      const segs = [];
      let i = 0;
      // 오래 걸리면 토막을 조금 짧게. 시간이 아니라 시도 수로 재어 느린 기기에서도 같은 번호면 같은 판
      // (재 보니 400번까지 가는 판은 없다: 거의 모든 번호의 판은 이것과 상관없다)
      const relax = attempt >= 400 ? 1 : 0;
      while (i < path.length) {
        let len = minLen + PZ.randInt(r, maxLen - minLen + 1 - relax * 2);
        if (path.length - (i + len) < minLen) len = path.length - i;
        segs.push(path.slice(i, i + len));
        i += len;
      }
      if (segs.some((s) => s.length < 2)) continue;
      const toPairs = () => segs.map((s) => {
        const a = s[0], b = s[s.length - 1];
        return [(a / w) | 0, a % w, (b / w) | 0, b % w];
      });
      // 답이 여럿이면 토막 하나를 둘로 나눠 다시 센다. 오래 걸리는 판은 버린다
      for (let split = 0; split < 8; split++) {
        const q = { h, w, pairs: PZ.shuffle(r, toPairs()) };
        const stat = {};
        const cnt = solveCount(q, 2, 6e4, stat);
        if (cnt === 1) return q;
        if (cnt < 0) break;
        let k;
        // 두 번째 답에서 다르게 지나간 선 가운데 가장 긴 것을 자른다 (다른 긴 선은 그대로 두어 선이 길게 남게)
        const [s1, s2] = stat.sols || [], differs = (sg) => !s2 || sg.some((c) => s1[c] !== s2[c]);
        k = -1;
        segs.forEach((sg, i) => { if (differs(sg) && (k < 0 || sg.length > segs[k].length)) k = i; });
        if (k < 0) break;
        if (segs[k].length < 2 * minLen) break;
        const cut = minLen + PZ.randInt(r, segs[k].length - 2 * minLen + 1);
        segs.splice(k, 1, segs[k].slice(0, cut), segs[k].slice(cut));
      }
    }
  }

  // 규칙 검사: 쌍마다 끝과 끝이 가로·세로 이웃 칸으로 이어졌는지, 모든 칸을 지났는지
  function evaluate(p, paths) {
    const { h, w } = p;
    let connected = 0;
    const cover = new Uint8Array(h * w);
    paths.forEach((pt, k) => {
      for (const c of pt) cover[c] = 1;
      const [a, b, c2, d] = p.pairs[k];
      const s = a * w + b, e = c2 * w + d;
      if (pt.length >= 2 && ((pt[0] === s && pt[pt.length - 1] === e) || (pt[0] === e && pt[pt.length - 1] === s))) connected++;
    });
    p.pairs.forEach(([a, b, c, d]) => { cover[a * w + b] = 1; cover[c * w + d] = 1; });
    const empty = cover.reduce((s, v) => s + (v ? 0 : 1), 0);
    return { connected, empty, done: connected === p.pairs.length && empty === 0 };
  }

  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1, K = p.pairs.length;
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M }), { svg } = board;
    const endOf = new Map();
    p.pairs.forEach(([a, b, c, d], k) => { endOf.set(a * w + b, k); endOf.set(c * w + d, k); });
    const otherEnd = (k, c) => { const [a, b, c2, d] = p.pairs[k]; return c === a * w + b ? c2 * w + d : a * w + b; };
    let paths = PZ.range(K).map(() => []);
    let drag = null; // { k }
    const ownerOf = (c) => paths.findIndex((pt) => pt.includes(c));
    const complete = (k) => { const pt = paths[k]; return pt.length >= 2 && endOf.get(pt[pt.length - 1]) === k && pt[pt.length - 1] !== pt[0]; };
    const cellAt = (ev) => { const at = board.cellAt(ev); return at ? at[0] * w + at[1] : -1; };
    const adj = PZ.adjacent(w);

    // 칸 c에서 선 긋기를 시작한다. 숫자면 새로, 그은 선 위면 그 뒤를 지우고 이어서. 시작할 수 없으면 false
    const start = (c) => {
      if (endOf.has(c)) {
        const k = endOf.get(c);
        paths[k] = [c];
        drag = { k };
      } else {
        const k = ownerOf(c);
        if (k < 0) return false;
        paths[k] = paths[k].slice(0, paths[k].indexOf(c) + 1);
        drag = { k };
      }
      draw();
      return true;
    };
    svg.addEventListener('pointerdown', (ev) => {
      const c = cellAt(ev);
      if (c < 0) return;
      ev.preventDefault();
      if (!start(c)) return;
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const c = cellAt(ev);
      if (c < 0) return;
      const k = drag.k;
      // 선 끝을 손가락 쪽으로 한 칸씩 미끄러뜨린다: 빨리 끌어 칸을 건너뛰거나 대각선으로 가도 따라가고,
      // 더 멀리 떨어진 방향부터 가 보고 막히면 다른 방향으로 돈다. 두 방향 다 막히면 거기서 멈춘다
      for (let n = 0; n < w * h; n++) {
        const pt = paths[k], head = pt[pt.length - 1];
        if (head === c) break;
        const hy = (head / w) | 0, hx = head % w, dy = ((c / w) | 0) - hy, dx = (c % w) - hx;
        const tries = Math.abs(dy) >= Math.abs(dx) ? [[Math.sign(dy), 0], [0, Math.sign(dx)]] : [[0, Math.sign(dx)], [Math.sign(dy), 0]];
        if (!tries.some(([ey, ex]) => (ey || ex) && stepTo(k, (hy + ey) * w + hx + ex))) break;
      }
      frame.later();
    });
    const stepTo = (k, c) => {
      const pt = paths[k];
      const i = pt.indexOf(c);
      if (i >= 0) { paths[k] = pt.slice(0, i + 1); return true; } // 되돌아가기
      if (complete(k)) return false;
      if (endOf.has(c)) {
        if (endOf.get(c) !== k || c === pt[0]) return false;
        pt.push(c);
        return true;
      }
      const o = ownerOf(c);
      if (o >= 0) paths[o] = paths[o].slice(0, paths[o].indexOf(c)); // 다른 선을 끊고 지나감
      pt.push(c);
      return true;
    };
    const end = () => {
      if (!drag) return;
      const k = drag.k;
      if (paths[k].length === 1) paths[k] = [];
      drag = null;
      frame.now();
      api.changed();
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    // 키보드: Enter·Space는 그 칸을 누르고 뗀 것, Shift+화살표는 끌기
    const cellNo = ([r, c]) => r * w + c;
    board.keyboard({
      tap: (at) => { if (start(cellNo(at))) end(); },
      drag: {
        down: (at) => start(cellNo(at)),
        // 막힌 칸을 지나 커서만 앞서 갔으면 선 끝과 붙은 칸이 될 때까지 잇지 않는다 (대각선으로 잇지 않게)
        over: (at) => { if (!drag) return; const pt = paths[drag.k], c = cellNo(at); if (adj(pt[pt.length - 1], c) && stepTo(drag.k, c)) draw(); },
        up: end,
      },
    });
    PZ.stepPad(board, api.pad, '잇기');
    board.describe = (at) => {
      const c = cellNo(at), k = endOf.has(c) ? endOf.get(c) : ownerOf(c);
      if (endOf.has(c)) return `숫자 ${k + 1}` + (complete(k) ? ', 이어짐' : '');
      return k >= 0 ? `${k + 1}번 선` : '빈칸';
    };

    const center = (c) => [M + (c % w) * S + S / 2, M + ((c / w) | 0) * S + S / 2];
    const frame = PZ.frames(draw); // 끄는 동안은 한 프레임에 한 번만 다시 그린다
    function draw() {
      board.clear();
      const ends = new Set(p.pairs.flatMap(([a, b, c, d]) => [a * w + b, c * w + d]));
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          // 길이 지나는 칸은 칠하지 않는다: 선 색만으로 어느 길인지 보인다
          PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: 'cell' }, svg);
        }
      board.frame();
      paths.forEach((pt, k) => {
        if (pt.length < 2) return;
        PZ.el('polyline', { points: pt.map((c) => center(c).join(',')).join(' '), class: 'path', style: `stroke:${PZ.COLORS[k % PZ.COLORS.length]}` }, svg);
      });
      p.pairs.forEach(([a, b, c, d], k) => {
        for (const cell of [a * w + b, c * w + d]) {
          const [x, y] = center(cell);
          // 다 이은 끝점은 테두리가 굵어지는(1 → 1.6) 만큼 반지름을 줄여 바깥 둘레가 그대로
          PZ.el('circle', { cx: x, cy: y, r: complete(k) ? 3.3 : 3.6, class: 'end' + (complete(k) ? ' ok' : ''), style: `stroke:${PZ.COLORS[k % PZ.COLORS.length]}` }, svg);
          PZ.el('text', { x, y, class: 'num endnum' + (k + 1 >= 10 ? ' two' : '') }, svg, k + 1); // 두 자리 수는 조금 작게 (고리 안쪽에 닿지 않게)
        }
      });
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => paths,
      load: (s) => { paths = s; drag = null; draw(); },
      reset: () => { paths = PZ.range(K).map(() => []); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, paths);
        return { done: ev.done, errors: 0, empty: ev.empty, note: `이은 쌍 ${ev.connected}/${K}` };
      },
    };
  }


  PZ.register({
    id: 'numberlink',
    title: '같은 숫자 잇기',
    goal: '같은 숫자끼리 선으로 이으십시오.',
    rules: [
      '선은 <b>가로·세로</b>로만 갑니다.',
      '선끼리 <b>만나거나 엇갈리면 안 됩니다</b>.',
      '<b>모든 칸</b>을 선이 지나야 합니다.',
    ],
    howto: [
      '숫자에서 끌어 선을 그립니다.',
      '선 위의 칸을 누르면 그 뒤가 지워지고, 숫자를 누르면 선 전체가 지워집니다.',
      '끌기 어려우면 숫자를 누른 뒤 화살표 단추로 한 칸씩 잇습니다.',
    ],
    diffs: { easy: '6×6', normal: '7×7', hard: '7×7 (긴 선)' },
    generate, solveCount, evaluate, mount,
  });
})();
