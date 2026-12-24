// 히토리 (겹친 숫자 지우기)
// 문제: { n, nums: n×n }
// 칸 상태: 0 모름, 1 남김(○ 표시), 2 지움(검게)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 같은 줄(가로·세로)에서 같은 숫자인 칸들
  function peersOf(p) {
    const n = p.n, v = p.nums.flat();
    return PZ.range(n * n).map((c) => {
      const r = (c / n) | 0, k = c % n, out = [];
      for (let t = 0; t < n; t++) {
        if (t !== k && v[r * n + t] === v[c]) out.push(r * n + t);
        if (t !== r && v[t * n + k] === v[c]) out.push(t * n + k);
      }
      return out;
    });
  }

  // 지우지 않은 칸(남김+모름)으로 남김 칸이 모두 이어지는지
  function whitesReachable(st, n, nb) {
    const N = n * n;
    let start = -1, whites = 0;
    for (let c = 0; c < N; c++) if (st[c] === 1) { whites++; if (start < 0) start = c; }
    if (start < 0) return true;
    const seen = new Uint8Array(N), stack = [start];
    seen[start] = 1;
    let got = 0;
    while (stack.length) {
      const c = stack.pop();
      if (st[c] === 1) got++;
      for (const d of nb[c]) if (!seen[d] && st[d] !== 2) { seen[d] = 1; stack.push(d); }
    }
    return got === whites;
  }

  // 확실한 것을 채운다. 모순이면 false
  function propagate(st, n, peers, nb) {
    for (let changed = true; changed; ) {
      changed = false;
      for (let c = 0; c < n * n; c++) {
        if (st[c] === 0 && !peers[c].length) { st[c] = 1; changed = true; } // 겹치지 않는 숫자는 지우지 않는다
        if (st[c] === 2) {
          for (const d of nb[c]) {
            if (st[d] === 2) return false;
            if (!st[d]) { st[d] = 1; changed = true; }
          }
          // 지운 칸은 같은 줄에 남은 같은 숫자가 있어야 한다
          if (peers[c].every((d) => st[d] === 2)) return false;
          const open = peers[c].filter((d) => st[d] !== 2);
          if (open.length === 1 && !st[open[0]]) { st[open[0]] = 1; changed = true; }
        } else if (st[c] === 1) {
          for (const d of peers[c]) {
            if (st[d] === 1) return false;
            if (!st[d]) { st[d] = 2; changed = true; }
          }
        }
      }
      if (!whitesReachable(st, n, nb)) return false;
    }
    return true;
  }

  function solveCount(p, limit = 2, budget = 5e4) {
    const n = p.n, peers = peersOf(p), nb = PZ.neighbours(n, n);
    let count = 0, nodes = 0;
    const rec = (st) => {
      if (++nodes > budget) return true;
      if (!propagate(st, n, peers, nb)) return false;
      let best = -1;
      for (let c = 0; c < n * n; c++) if (!st[c] && (best < 0 || peers[c].length > peers[best].length)) best = c;
      if (best < 0) { count++; return count >= limit; }
      for (const v of [2, 1]) {
        const s = st.slice();
        s[best] = v;
        if (rec(s)) return true;
      }
      return false;
    };
    rec(new Int8Array(n * n));
    return nodes > budget ? -1 : count;
  }

  // band: 규칙대로 채우다 막혀서 "여기를 지우면?" 하고 가정해 봐야 하는 횟수 (사람이 생각해야 하는 고비 수)
  const DIFF = { easy: { n: 5, dens: 0.24, band: [0, 2] }, normal: { n: 7, dens: 0.26, band: [3, 5] }, hard: { n: 10, dens: 0.28, band: [6, 99] } };

  // 가정 단계 수: propagate로 막히면 모르는 칸 하나를 지움/남김으로 가정해 모순인 쪽을 버리고 다시 채운다. 그 가정 횟수
  function grade(p) {
    const n = p.n, peers = peersOf(p), nb = PZ.neighbours(n, n), st = new Int8Array(n * n);
    if (!propagate(st, n, peers, nb)) return -1;
    for (let steps = 0; ; steps++) {
      if (st.every(Boolean)) return steps;
      let moved = false;
      for (let c = 0; c < n * n && !moved; c++) {
        if (st[c]) continue;
        for (const v of [2, 1]) {
          const s = st.slice();
          s[c] = v;
          if (!propagate(s, n, peers, nb)) { st[c] = 3 - v; propagate(st, n, peers, nb); moved = true; break; }
        }
      }
      if (!moved) return 99;
    }
  }

  // 라틴 방진에서 지울 칸을 고르고(붙지 않게, 남은 칸이 이어지게), 그 칸의 숫자를 같은 줄 남은 칸의 숫자로 바꾼다
  function generate(diff, r) {
    const { n, band } = DIFF[diff];
    return PZ.banded(80, () => make(diff, r), grade, band);
  }
  function make(diff, r) {
    const { n, dens } = DIFF[diff];
    const nb = PZ.neighbours(n, n);
    for (;;) {
      const nums = PZ.latin(n, r);
      const black = new Uint8Array(n * n);
      const target = Math.round(n * n * dens);
      let k = 0;
      for (const c of PZ.shuffle(r, PZ.range(n * n))) {
        if (k >= target) break;
        if (nb[c].some((d) => black[d])) continue;
        black[c] = 1;
        if (PZ.connected(n, n, (a, b) => !black[a * n + b])) k++;
        else black[c] = 0;
      }
      for (let c = 0; c < n * n; c++) {
        if (!black[c]) continue;
        const y = (c / n) | 0, x = c % n, cand = [];
        for (let t = 0; t < n; t++) {
          if (!black[y * n + t]) cand.push(nums[y][t]);
          if (!black[t * n + x]) cand.push(nums[t][x]);
        }
        nums[y][x] = cand[PZ.randInt(r, cand.length)];
      }
      const p = { n, nums };
      if (isUnique(p, 2, 5e4)) return p;
    }
  }

  // 규칙 검사
  function evaluate(p, g) {
    const n = p.n, N = n * n, peers = peersOf(p), nb = PZ.neighbours(n, n);
    const bad = new Array(N).fill(false);
    let errors = 0, dups = 0;
    const isBlack = (c) => g[c] === 2;
    for (let c = 0; c < N; c++) {
      if (isBlack(c)) {
        if (nb[c].some(isBlack)) { bad[c] = true; errors++; } // 지운 칸끼리 붙음
        else if (peers[c].every(isBlack)) { bad[c] = true; errors++; } // 겹치지 않는데 지움
      } else {
        const same = peers[c].filter((d) => !isBlack(d));
        if (same.length) {
          dups++;
          if (g[c] === 1 && same.some((d) => g[d] === 1)) { bad[c] = true; errors++; } // ○ 둘이 겹침
        }
      }
    }
    // 남은 칸이 끊겼으면 가장 큰 덩어리만 두고, 떨어져 나간 덩어리마다 틀린 곳으로 표시한다
    const seen = new Array(N).fill(false), groups = [];
    for (let c = 0; c < N; c++) {
      if (seen[c] || isBlack(c)) continue;
      const group = [c]; seen[c] = true;
      for (let i = 0; i < group.length; i++) for (const d of nb[group[i]]) if (!seen[d] && !isBlack(d)) { seen[d] = true; group.push(d); }
      groups.push(group);
    }
    const main = groups.reduce((a, b) => (b.length > a.length ? b : a), []), connected = groups.length < 2;
    for (const group of groups) if (group !== main) { errors++; for (const c of group) bad[c] = true; }
    return { bad, errors, dups, connected, done: !errors && !dups };
  }

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = new Array(n * n).fill(0);
    const NEXT = [2, 0, 1]; // 그대로 → 지움 → ○ → 그대로
    PZ.paintCells(board, {
      get: ([r, c]) => g[r * n + c], set: ([r, c], v) => (g[r * n + c] = v),
      next: (v) => NEXT[v], draw, changed: api.changed,
    });
    board.describe = ([r, c]) => `숫자 ${p.nums[r][c]}, ` + ['그대로', '남김 표시', '지움'][g[r * n + c]];
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      for (let k = 0; k < n * n; k++) PZ.el('rect', { x: M + (k % n) * S, y: M + ((k / n) | 0) * S, width: S, height: S, class: 'hcell' + (g[k] === 2 ? ' off' : '') }, svg);
      PZ.cellLines(svg, n, n, S, M, M, (a, b) => g[a] === 2 && g[b] === 2);
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const k = r * n + c, v = g[k], x = M + c * S, y = M + r * S;
          // 틀린 칸: 칸 안쪽에 들여 그린 점 테두리 (동그라미 친 칸은 동그라미 색으로 알린다)
          if (ev.bad[k] && v !== 1) PZ.el('rect', { x: x + 1.2, y: y + 1.2, width: S - 2.4, height: S - 2.4, rx: 1, class: 'errbox ' + (v === 2 ? 'on-shade' : 'on-card') }, svg);
          if (v === 1) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: S * 0.36, class: 'hring' + (ev.bad[k] ? ' err' : '') }, svg);
          PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'hnum' + (v === 2 ? ' off' : '') }, svg, p.nums[r][c]);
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
        return { done: ev.done, errors: ev.errors, empty: ev.dups, unit: '겹친 칸', note: ev.connected ? undefined : '지우지 않은 칸이 둘 이상으로 끊겼습니다.' };
      },
    };
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'hitori',
    title: '겹친 숫자 지우기',
    goal: '칸을 지워 줄마다 같은 숫자가 두 번 남지 않게 하십시오.',
    rules: [
      '지운 칸끼리는 가로·세로로 <b>붙으면 안 됩니다</b>.',
      '남은 칸은 모두 <b>이어져</b> 있어야 합니다.',
      '남은 칸과 겹치지 않는 숫자는 지우지 않습니다.',
    ],
    howto: [
      '누를 때마다 지움 → ○ → 그대로로 바뀝니다. ○는 "남김" 메모입니다.',
      '끌면 이어서 바꿉니다.',
    ],
    diffs: { easy: '5×5', normal: '7×7', hard: '10×10' },
    generate, solveCount, evaluate, mount,
  });
})();
