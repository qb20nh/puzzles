// 13. 칸 나누기 (시카쿠)
// 문제: { h, w, clues: [[r, c, 칸수], ...] }
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 단서마다 놓을 수 있는 직사각형 후보 (다른 단서를 품지 않는 것)
  function candidates(p) {
    const { h, w } = p;
    const at = PZ.grid(h, w, -1);
    p.clues.forEach(([r, c], k) => (at[r][c] = k));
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
    if (p.clues.reduce((s, c) => s + c[2], 0) !== h * w) return 0;
    const used = PZ.grid(h, w, false);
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
    normal: { h: 7, w: 7, maxA: 8 },
    hard: { h: 9, w: 9, maxA: 12 },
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

  function generate(diff, r) {
    const { h, w, maxA } = DIFF[diff];
    for (;;) {
      const rects = partition(h, w, maxA, r);
      for (let t = 0; t < 30; t++) {
        const clues = rects.map(([y, x, rh, rw]) => [y + PZ.randInt(r, rh), x + PZ.randInt(r, rw), rh * rw]);
        const q = { h, w, clues };
        if (solveCount(q, 2, 2e5) === 1) return q;
      }
    }
  }

  // 규칙 검사: 조각마다 숫자 하나, 그 숫자 = 칸 수, 판 전체를 빈틈없이 덮음
  function evaluate(p, rects) {
    const { h, w } = p;
    const cover = PZ.grid(h, w, 0);
    const bad = rects.map(([t, l, rh, rw]) => {
      const inside = p.clues.filter(([y, x]) => y >= t && y < t + rh && x >= l && x < l + rw);
      for (let y = t; y < t + rh; y++) for (let x = l; x < l + rw; x++) cover[y][x]++;
      return !(inside.length === 1 && inside[0][2] === rh * rw);
    });
    let empty = 0, overlap = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!cover[y][x]) empty++; if (cover[y][x] > 1) overlap++; }
    const errors = bad.filter(Boolean).length + overlap;
    return { bad, empty, errors, done: empty === 0 && errors === 0 };
  }

  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1;
    const svg = PZ.el('svg', { viewBox: `0 0 ${w * S + 2 * M} ${h * S + 2 * M}`, class: 'board' }, root);
    let rects = [];
    let drag = null;
    const cellAt = (ev, clamp) => {
      const pt = PZ.svgPoint(svg, ev);
      let c = Math.floor((pt.x - M) / S), r = Math.floor((pt.y - M) / S);
      if (clamp) { c = Math.max(0, Math.min(w - 1, c)); r = Math.max(0, Math.min(h - 1, r)); }
      return r >= 0 && r < h && c >= 0 && c < w ? [r, c] : null;
    };
    const rectOf = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]) + 1, Math.abs(a[1] - b[1]) + 1];
    const hit = ([y, x]) => rects.findIndex(([t, l, rh, rw]) => y >= t && y < t + rh && x >= l && x < l + rw);
    const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

    svg.addEventListener('pointerdown', (ev) => {
      const c = cellAt(ev);
      if (!c) return;
      ev.preventDefault();
      drag = { a: c, b: c, moved: false };
      svg.setPointerCapture(ev.pointerId);
      draw();
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const c = cellAt(ev, true);
      if (c[0] !== drag.b[0] || c[1] !== drag.b[1]) { drag.b = c; drag.moved = true; draw(); }
    });
    const end = () => {
      if (!drag) return;
      const { a, b, moved } = drag;
      drag = null;
      const i = hit(a);
      if (!moved && i >= 0) rects.splice(i, 1); // 누르기만 하면 그 조각을 지움
      else {
        const nr = rectOf(a, b);
        rects = rects.filter((x) => !overlaps(x, nr));
        rects.push(nr);
      }
      draw();
      api.changed();
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', () => { drag = null; draw(); });

    function draw() {
      svg.textContent = '';
      const ev = evaluate(p, rects);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) PZ.el('rect', { x: M + x * S, y: M + y * S, width: S, height: S, class: 'cell' }, svg);
      rects.forEach(([t, l, rh, rw], i) => {
        PZ.el('rect', { x: M + l * S + 0.6, y: M + t * S + 0.6, width: rw * S - 1.2, height: rh * S - 1.2, rx: 1.2, class: 'piece' + (ev.bad[i] ? ' bad' : ' good') }, svg);
      });
      if (drag) {
        const [t, l, rh, rw] = rectOf(drag.a, drag.b);
        PZ.el('rect', { x: M + l * S + 0.6, y: M + t * S + 0.6, width: rw * S - 1.2, height: rh * S - 1.2, rx: 1.2, class: 'piece drag' }, svg);
        PZ.el('text', { x: M + (l + rw / 2) * S, y: M + (t + rh / 2) * S, class: 'dragsize' }, svg, rh * rw);
      }
      for (const [y, x, v] of p.clues) PZ.el('text', { x: M + x * S + S / 2, y: M + y * S + S / 2, class: 'num given' }, svg, v);
      PZ.el('rect', { x: M, y: M, width: w * S, height: h * S, class: 'frame' }, svg);
    }
    draw();
    return {
      reset: () => { rects = []; draw(); api.changed(); },
      key: () => false,
      check: () => {
        const ev = evaluate(p, rects);
        return { done: ev.done, errors: ev.errors, empty: ev.empty };
      },
    };
  }

  function fromGrid(rows) {
    const clues = [];
    rows.forEach((row, r) => row.forEach((v, c) => v && clues.push([r, c, v])));
    return { h: rows.length, w: rows[0].length, clues };
  }

  PZ.register({
    id: 'shikaku',
    title: '칸 나누기',
    source: '4일째 13번',
    rules: '선을 그어 판 전체를 <b>네모(직사각형) 조각</b>으로 나누십시오. 조각마다 숫자가 꼭 <b>하나</b> 들어가고, 그 숫자는 그 조각의 <b>칸 수</b>입니다.',
    howto: '한 모서리 칸에서 반대쪽 모서리 칸까지 끌면 조각이 생깁니다. 조각을 한 번 누르면 지워집니다. 규칙에 맞는 조각은 초록, 틀린 조각은 빨강으로 보입니다.',
    diffs: { easy: '5×5', normal: '7×7', hard: '9×9' },
    a4: fromGrid([
      [0, 0, 0, 5, 0, 0, 0],
      [0, 0, 0, 0, 4, 0, 4],
      [0, 0, 0, 0, 2, 0, 4],
      [3, 0, 0, 6, 0, 0, 0],
      [0, 5, 0, 0, 0, 0, 0],
      [2, 0, 0, 0, 0, 6, 0],
      [0, 4, 0, 4, 0, 0, 0],
    ]),
    generate, solveCount, evaluate, mount,
  });
})();
