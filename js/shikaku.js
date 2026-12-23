// 칸 나누기 (시카쿠)
// 문제: { h, w, clues: [[r, c, 칸수], ...], blocks: [[r, c], ...] } — blocks는 어느 조각에도 들어가지 않는 검은 칸
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 단서마다 놓을 수 있는 직사각형 후보 (다른 단서를 품지 않는 것)
  function candidates(p) {
    const { h, w } = p;
    const at = PZ.grid(h, w, -1);
    p.clues.forEach(([r, c], k) => (at[r][c] = k));
    for (const [r, c] of p.blocks || []) at[r][c] = -2;
    return p.clues.map(([r, c, v], k) => {
      const out = [];
      for (let rh = 1; rh <= v; rh++) {
        if (v % rh) continue;
        const rw = v / rh;
        for (let top = r - rh + 1; top <= r; top++)
          for (let left = c - rw + 1; left <= c; left++) {
            if (top < 0 || left < 0 || top + rh > h || left + rw > w) continue;
            let ok = true;
            for (let y = top; y < top + rh && ok; y++)
              for (let x = left; x < left + rw && ok; x++) if (at[y][x] >= 0 && at[y][x] !== k) ok = false;
            if (ok) out.push([top, left, rh, rw]);
          }
      }
      return out;
    });
  }

  function solveCount(p, limit = 2, budget = 2e6) {
    const { h, w } = p;
    const cands = candidates(p);
    const K = cands.length;
    const blocks = p.blocks || [];
    if (p.clues.reduce((s, c) => s + c[2], 0) !== h * w - blocks.length) return 0;
    const used = PZ.grid(h, w, false);
    for (const [r, c] of blocks) used[r][c] = true;
    const placed = new Uint8Array(K);
    const fits = ([t, l, rh, rw]) => {
      for (let y = t; y < t + rh; y++) for (let x = l; x < l + rw; x++) if (used[y][x]) return false;
      return true;
    };
    const mark = ([t, l, rh, rw], v) => {
      for (let y = t; y < t + rh; y++) for (let x = l; x < l + rw; x++) used[y][x] = v;
    };
    let count = 0, nodes = 0;
    const rec = (left) => {
      if (++nodes > budget) return true;
      if (!left) { count++; return count >= limit; }
      // 후보가 가장 적은 단서부터
      let best = -1, bestList = null;
      for (let k = 0; k < K; k++) {
        if (placed[k]) continue;
        const list = cands[k].filter(fits);
        if (!list.length) return false;
        if (!bestList || list.length < bestList.length) { best = k; bestList = list; }
      }
      // 아무 단서도 덮을 수 없는 빈칸이 있으면 막다른 길
      const reach = PZ.grid(h, w, false);
      for (let k = 0; k < K; k++) {
        if (placed[k]) continue;
        for (const rc of cands[k]) if (fits(rc)) { const [t, l, rh, rw] = rc; for (let y = t; y < t + rh; y++) for (let x = l; x < l + rw; x++) reach[y][x] = true; }
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!used[y][x] && !reach[y][x]) return false;
      placed[best] = 1;
      for (const rc of bestList) {
        mark(rc, true);
        const stop = rec(left - 1);
        mark(rc, false);
        if (stop) { placed[best] = 0; return true; }
      }
      placed[best] = 0;
      return false;
    };
    rec(K);
    return nodes > budget ? -1 : count;
  }

  const DIFF = {
    easy: { h: 5, w: 5, maxA: 6 },
    normal: { h: 8, w: 8, maxA: 7 },
    hard: { h: 12, w: 12, maxA: 8 },
  };

  // 무작위로 판을 직사각형으로 나누고, 조각마다 숫자 칸을 골라 답이 하나인 것을 찾는다
  function partition(h, w, maxA, r) {
    const used = PZ.grid(h, w, false);
    const rects = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (used[y][x]) continue;
        // (y,x)를 왼쪽 위로 하는 가능한 크기들
        const opts = [];
        for (let rh = 1; y + rh <= h; rh++) {
          if (used[y + rh - 1][x]) break;
          for (let rw = 1; x + rw <= w; rw++) {
            let ok = true;
            for (let yy = y; yy < y + rh && ok; yy++) if (used[yy][x + rw - 1]) ok = false;
            if (!ok) break;
            const a = rh * rw;
            if (a > maxA) break;
            if (a >= 2 || r() < 0.08) opts.push([rh, rw]);
          }
        }
        const [rh, rw] = opts.length ? opts[PZ.randInt(r, opts.length)] : [1, 1];
        for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) used[yy][xx] = true;
        rects.push([y, x, rh, rw]);
      }
    return rects;
  }

  // 가끔 1×1 조각 몇 개를 검은 칸으로 바꾼다. 1 단서끼리, 1 단서와 검은 칸끼리는 맞닿지 않게 한다
  const touching = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
  const anyTouch = (as, bs) => as.some((a) => bs.some((b) => a !== b && touching(a, b)));
  function generate(diff, r) {
    const { h, w, maxA } = DIFF[diff];
    for (;;) {
      let rects = partition(h, w, maxA, r);
      let blocks = [];
      const ones0 = rects.filter(([, , rh, rw]) => rh * rw === 1);
      if (ones0.length && r() < 0.6) {
        blocks = PZ.shuffle(r, ones0.slice()).slice(0, 1 + PZ.randInt(r, Math.min(3, ones0.length)));
        rects = rects.filter((x) => !blocks.includes(x));
      }
      const ones = rects.filter(([, , rh, rw]) => rh * rw === 1);
      if (anyTouch(ones, ones) || anyTouch(ones, blocks) || anyTouch(blocks, blocks)) continue;
      blocks = blocks.map(([y, x]) => [y, x]);
      for (let t = 0; t < 30; t++) {
        const clues = rects.map(([y, x, rh, rw]) => [y + PZ.randInt(r, rh), x + PZ.randInt(r, rw), rh * rw]);
        const q = { h, w, clues, blocks };
        if (isUnique(q, 2, 2e5)) return q;
      }
    }
  }

  // 규칙 검사: 조각마다 숫자 하나, 그 숫자 = 칸 수, 검은 칸을 뺀 판 전체를 빈틈없이 덮음
  function evaluate(p, rects) {
    const { h, w } = p;
    const cover = PZ.grid(h, w, 0), black = PZ.grid(h, w, false);
    for (const [y, x] of p.blocks || []) black[y][x] = true;
    const bad = rects.map(([t, l, rh, rw]) => {
      const inside = p.clues.filter(([y, x]) => y >= t && y < t + rh && x >= l && x < l + rw);
      let hasBlack = false;
      for (let y = t; y < t + rh; y++) for (let x = l; x < l + rw; x++) { cover[y][x]++; if (black[y][x]) hasBlack = true; }
      return hasBlack || !(inside.length === 1 && inside[0][2] === rh * rw); // 검은 칸을 품은 조각은 틀림
    });
    let empty = 0, overlap = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!cover[y][x] && !black[y][x]) empty++; if (cover[y][x] > 1) overlap++; }
    const errors = bad.filter(Boolean).length + overlap;
    return { bad, empty, errors, done: empty === 0 && errors === 0 };
  }

  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1;
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M }), { svg } = board;
    let rects = [];
    let drag = null;
    let anchor = null; // 누르기만 해서 만든 한 칸 조각: 다음에 다른 칸을 누르면 그 칸까지 넓힌다 (끌지 않고 두 번 눌러 만들기)
    const rectOf = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]) + 1, Math.abs(a[1] - b[1]) + 1];
    const hit = ([y, x]) => rects.findIndex(([t, l, rh, rw]) => y >= t && y < t + rh && x >= l && x < l + rw);
    const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
    const inside = ([y, x], [t, l, rh, rw]) => y >= t && y < t + rh && x >= l && x < l + rw;
    const single = (q) => !!anchor && q[2] * q[3] === 1 && inside(anchor, q); // 두 번 눌러 만들기를 기다리는 한 칸 조각은 아직 빈칸으로 친다
    /** 비어 있지 않은 칸 (놓은 조각, 검은 칸) */
    const taken = (c) => (p.blocks || []).some(([y, x]) => y === c[0] && x === c[1]) || rects.some((q) => inside(c, q) && !single(q));
    // 새 조각은 빈칸에만 만든다
    const allowed = (nr) => !(p.blocks || []).some((b) => inside(b, nr)) && rects.every((q) => single(q) || !overlaps(q, nr));
    // 틀린(빨간) 조각을 지운다. keep은 두 번 눌러 만들기를 기다리는 한 칸 조각이라 남긴다
    const dropBad = (keep) => {
      const ev = evaluate(p, rects);
      rects = rects.filter((q, i) => !ev.bad[i] || (keep && inside(keep, q)));
    };

    // 누르는 순간 틀린 조각은 사라진다. 그만두면(Esc 등) 되살린다. stuck: 비어 있지 않은 칸에서 시작했다 (새 조각은 생기지 않고, 끌지 않고 떼면 그 조각만 지운다)
    const start = (c) => {
      const before = rects, stuck = taken(c);
      dropBad(anchor);
      drag = { a: c, b: c, moved: false, before, stuck };
      draw();
    };
    const stretch = (c) => {
      if (!drag || (c[0] === drag.b[0] && c[1] === drag.b[1])) return;
      if (c[0] !== drag.a[0] || c[1] !== drag.a[1]) drag.moved = true;
      if (!drag.stuck && allowed(rectOf(drag.a, c))) drag.b = c; // 막힌 칸으로 가면 마지막으로 놓을 수 있던 크기에 머문다
      draw();
    };
    svg.addEventListener('pointerdown', (ev) => {
      const c = board.cellAt(ev);
      if (!c) return;
      ev.preventDefault();
      start(c);
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (drag) stretch(board.cellAt(ev, true));
    });
    const end = () => {
      if (!drag) return;
      const { a, b, moved, stuck, before } = drag;
      drag = null;
      const i = hit(a);
      if (stuck) {
        if (!moved && i >= 0) rects.splice(i, 1); // 틀린 조각은 누를 때 이미 사라졌다
        anchor = null; dropBad(); draw();
        if (rects.length !== before.length || !moved && i >= 0) api.changed();
        return;
      }
      const ai = anchor ? hit(anchor) : -1;
      // 그 한 칸 조각이 없어졌거나, 그대로 맞는 조각(숫자 1)이면 넓히지 않는다
      if (ai < 0 || rects[ai][2] * rects[ai][3] !== 1 || !evaluate(p, rects).bad[ai]) anchor = null;
      if (!moved && anchor && (anchor[0] !== a[0] || anchor[1] !== a[1]) && allowed(rectOf(anchor, a))) {
        // 두 번째 누름: 먼저 누른 칸부터 이 칸까지를 조각으로
        const nr = rectOf(anchor, a);
        rects = rects.filter((x) => !overlaps(x, nr));
        rects.push(nr);
        anchor = null;
      } else if (!moved && i >= 0) { rects.splice(i, 1); anchor = null; } // 누르기만 하면 그 조각을 지움
      else {
        const nr = rectOf(a, b);
        if (moved) dropBad();
        rects = rects.filter((x) => !overlaps(x, nr));
        rects.push(nr);
        anchor = moved ? null : a;
      }
      draw();
      api.changed();
    };
    svg.addEventListener('pointerup', end);
    const cancel = () => { if (drag) rects = drag.before; drag = null; draw(); };
    svg.addEventListener('pointercancel', cancel);
    // 키보드: Enter·Space는 그 칸을 누르고 뗀 것, Shift+화살표로 조각을 넓히고 Shift를 떼면 놓는다 (Esc는 그만두기)
    board.keyboard({
      tap: (c) => { start(c); end(); },
      drag: { down: start, over: stretch, up: (_moved, cancelled) => (cancelled ? cancel() : end()) },
    });
    board.describe = (c) => {
      const clue = p.clues.find(([y, x]) => y === c[0] && x === c[1]);
      let s = clue ? `숫자 ${clue[2]}` : (p.blocks || []).some(([y, x]) => y === c[0] && x === c[1]) ? '검은 칸' : '빈칸';
      if (drag && !drag.stuck) { const [, , rh, rw] = rectOf(drag.a, drag.b); return s + `, 고르는 중 ${rh}×${rw} ${rh * rw}칸`; }
      const i = hit(c);
      if (i >= 0) { const [, , rh, rw] = rects[i]; s += `, ${rh}×${rw} 조각` + (evaluate(p, rects).bad[i] ? ' 틀림' : ''); }
      return s;
    };

    function draw() {
      board.clear();
      const ev = evaluate(p, rects);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) PZ.el('rect', { x: M + x * S, y: M + y * S, width: S, height: S, class: 'cell' }, svg);
      for (const [y, x] of p.blocks || []) PZ.el('rect', { x: M + x * S, y: M + y * S, width: S, height: S, class: 'sblock' }, svg);
      rects.forEach(([t, l, rh, rw], i) => {
        PZ.el('rect', { x: M + l * S + 1.1, y: M + t * S + 1.1, width: rw * S - 2.2, height: rh * S - 2.2, rx: 1.2, class: 'piece' + (ev.bad[i] ? ' bad' : ' good') }, svg);
        // 틀린 조각: 판 테두리·검은 칸에 닿지 않게 조각 안쪽에 들여 그린 점 테두리
        if (ev.bad[i]) PZ.el('rect', { x: M + l * S + 2.1, y: M + t * S + 2.1, width: rw * S - 4.2, height: rh * S - 4.2, rx: 1, class: 'errbox on-card' }, svg);
      });
      if (drag && !drag.stuck) {
        const [t, l, rh, rw] = rectOf(drag.a, drag.b);
        PZ.el('rect', { x: M + l * S + 1.1, y: M + t * S + 1.1, width: rw * S - 2.2, height: rh * S - 2.2, rx: 1.2, class: 'piece drag' }, svg);
        PZ.el('text', { x: M + (l + rw / 2) * S, y: M + (t + rh / 2) * S, class: 'dragsize' }, svg, String(rh * rw));
      }
      for (const [y, x, v] of p.clues) PZ.el('text', { x: M + x * S + S / 2, y: M + y * S + S / 2, class: 'num given' }, svg, v);
      board.frame();
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => rects,
      load: (s) => { rects = s; drag = null; anchor = null; draw(); },
      reset: () => { rects = []; anchor = null; draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, rects);
        return { done: ev.done, errors: ev.errors, empty: ev.empty };
      },
    };
  }


  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'shikaku',
    title: '칸 나누기',
    goal: '판 전체를 네모 조각으로 나누십시오.',
    rules: [
      '조각마다 숫자가 <b>꼭 하나</b> 있고, 그 숫자가 조각의 <b>칸 수</b>입니다.',
      '<b>검은 칸</b>은 어느 조각에도 넣지 않습니다.',
    ],
    howto: [
      '한 모서리에서 반대쪽 모서리까지 끌거나, 두 모서리를 차례로 누릅니다.',
      '조각을 누르면 지워집니다. 틀린 조각은 다음에 누르거나 끌기 시작할 때 사라집니다.',
      '새 조각은 빈칸에만 만들 수 있습니다. 놓은 조각 자리에 다시 만들려면 그 조각부터 지우십시오.',
      '맞는 조각은 초록 실선, 틀린 조각은 빨간 점선으로 보입니다.',
    ],
    keys: 'Shift+화살표로 넓히고 Shift를 떼면 조각이 생깁니다 (Esc는 취소).',
    diffs: { easy: '5×5', normal: '8×8', hard: '12×12' },
    generate, solveCount, evaluate, mount,
  });
})();
