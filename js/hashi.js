// 섬 잇기 (하시)
// 문제: { h, w, islands: [[r, c, 다리수], ...] }
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 서로 보이는 섬 쌍(다리 후보)과 엇갈리는 후보 쌍
  function graph(p) {
    const { h, w, islands } = p;
    const at = PZ.grid(h, w, -1);
    islands.forEach(([r, c], i) => (at[r][c] = i));
    const edges = [];
    islands.forEach(([r, c], i) => {
      for (let x = c + 1; x < w; x++) if (at[r][x] >= 0) { edges.push({ a: i, b: at[r][x], hor: true, r, c1: c, c2: x }); break; }
      for (let y = r + 1; y < h; y++) if (at[y][c] >= 0) { edges.push({ a: i, b: at[y][c], hor: false, c, r1: r, r2: y }); break; }
    });
    const cross = edges.map(() => []);
    edges.forEach((e, i) => edges.forEach((f, j) => {
      if (!e.hor || f.hor) return;
      if (f.r1 < e.r && e.r < f.r2 && e.c1 < f.c && f.c < e.c2) { cross[i].push(j); cross[j].push(i); }
    }));
    const byIsland = islands.map(() => []);
    edges.forEach((e, i) => { byIsland[e.a].push(i); byIsland[e.b].push(i); });
    return { edges, cross, byIsland, at };
  }

  const connected = (n, edges, val) => {
    const par = PZ.range(n);
    const f = (x) => (par[x] === x ? x : (par[x] = f(par[x])));
    edges.forEach((e, i) => { if (val[i] > 0) par[f(e.a)] = f(e.b); });
    let roots = 0;
    for (let i = 0; i < n; i++) if (f(i) === i) roots++;
    return roots === 1;
  };

  function solveCount(p, limit = 2, budget = 2e6) {
    const n = p.islands.length;
    const deg = p.islands.map((x) => x[2]);
    const { edges, cross, byIsland } = graph(p);
    const E = edges.length;
    const val = new Int8Array(E).fill(-1);
    const sum = new Int32Array(n);
    const maxOf = (i) => Math.min(2, deg[edges[i].a], deg[edges[i].b]);
    const blocked = (i) => cross[i].some((j) => val[j] > 0);
    const islandOk = (k) => {
      if (sum[k] > deg[k]) return false;
      let room = 0;
      for (const i of byIsland[k]) if (val[i] < 0 && !blocked(i)) room += maxOf(i);
      return sum[k] + room >= deg[k];
    };
    let count = 0, nodes = 0;
    const rec = (i) => {
      if (++nodes > budget) return true;
      if (i === E) {
        for (let k = 0; k < n; k++) if (sum[k] !== deg[k]) return false;
        if (!connected(n, edges, val)) return false;
        count++;
        return count >= limit;
      }
      const e = edges[i];
      const hi = blocked(i) ? 0 : maxOf(i);
      for (let v = 0; v <= hi; v++) {
        val[i] = v; sum[e.a] += v; sum[e.b] += v;
        let ok = islandOk(e.a) && islandOk(e.b);
        if (ok && v > 0) for (const j of cross[i]) if (val[j] < 0) { const f = edges[j]; if (!islandOk(f.a) || !islandOk(f.b)) { ok = false; break; } }
        const stop = ok && rec(i + 1);
        sum[e.a] -= v; sum[e.b] -= v; val[i] = -1;
        if (stop) return true;
      }
      return false;
    };
    rec(0);
    PZ.solverNodes = nodes;
    return nodes > budget ? -1 : count;
  }

  const DIFF = {
    easy: { h: 5, w: 5, min: 7, max: 9 },
    normal: { h: 7, w: 7, min: 12, max: 15 },
    hard: { h: 9, w: 9, min: 21, max: 25 },
  };

  function build(h, w, target, r) {
    const occ = PZ.grid(h, w, 0); // 0 빈칸, 1 섬, 2 다리
    const isl = [];
    const bridges = [];
    const y0 = PZ.randInt(r, h), x0 = PZ.randInt(r, w);
    occ[y0][x0] = 1;
    isl.push([y0, x0]);
    for (let tries = 0; isl.length < target && tries < 2000; tries++) {
      const i = PZ.randInt(r, isl.length);
      const [dy, dx] = PZ.DIRS[PZ.randInt(r, 4)];
      const len = 2 + PZ.randInt(r, Math.max(h, w) - 2);
      const [sy, sx] = isl[i];
      const ty = sy + dy * len, tx = sx + dx * len;
      if (ty < 0 || ty >= h || tx < 0 || tx >= w) continue;
      let ok = occ[ty][tx] === 0;
      for (let k = 1; k < len && ok; k++) if (occ[sy + dy * k][sx + dx * k] !== 0) ok = false;
      if (!ok) continue;
      occ[ty][tx] = 1; // 잠시 세워 두고 주변 검사
      let adjacent = false;
      for (const [ey, ex] of PZ.DIRS) {
        const yy = ty + ey, xx = tx + ex;
        if (yy >= 0 && yy < h && xx >= 0 && xx < w && occ[yy][xx] === 1) adjacent = true;
      }
      if (adjacent) { occ[ty][tx] = 0; continue; }
      for (let k = 1; k < len; k++) occ[sy + dy * k][sx + dx * k] = 2;
      isl.push([ty, tx]);
      bridges.push([i, isl.length - 1, r() < 0.4 ? 2 : 1]);
    }
    return { isl, bridges };
  }

  // 같은 단계 안에서도 판마다 풀기 수고가 크게 달라, 풀이기 마디 수가 단계 띠 안인 판을 고른다 (사람 풀이 시간 흉내와 순위 상관 0.5~0.9)
  const BAND = { easy: [0, 12], normal: [0, 60], hard: [80, 1e9] };
  function generate(diff, r) {
    return PZ.banded(10, () => make(diff, r), (p) => PZ.nodesOf(solveCount, p), BAND[diff]);
  }

  function make(diff, r) {
    const { h, w, min, max } = DIFF[diff];
    for (;;) {
      const target = min + PZ.randInt(r, max - min + 1);
      const b = build(h, w, target, r);
      if (!b || b.isl.length < min) continue;
      const deg = b.isl.map(() => 0);
      for (const [i, j, k] of b.bridges) { deg[i] += k; deg[j] += k; }
      const q = { h, w, islands: b.isl.map(([y, x], i) => [y, x, deg[i]]) };
      // 섬이 새로 놓이며 보이는 섬 쌍이 바뀌므로, 만든 다리가 여전히 유효한지 확인
      const g = graph(q);
      const val = g.edges.map(() => 0);
      let valid = true;
      for (const [i, j, k] of b.bridges) {
        const e = g.edges.findIndex((e) => (e.a === i && e.b === j) || (e.a === j && e.b === i));
        if (e < 0) { valid = false; break; }
        val[e] = k;
      }
      if (!valid || g.edges.some((e, i) => val[i] > 0 && g.cross[i].some((j) => val[j] > 0))) continue;
      if (solveCount(q, 2, 3e5) === 1) return q;
    }
  }

  // 규칙 검사: 섬마다 다리 수, 엇갈림 없음, 모두 하나로 이어짐
  function evaluate(p, gph, val) {
    const n = p.islands.length;
    const sum = new Array(n).fill(0);
    gph.edges.forEach((e, i) => { sum[e.a] += val[i]; sum[e.b] += val[i]; });
    let crossErr = 0;
    gph.edges.forEach((e, i) => { if (val[i] > 0) for (const j of gph.cross[i]) if (j > i && val[j] > 0) crossErr++; });
    const over = sum.map((s, i) => s > p.islands[i][2]);
    const exact = sum.every((s, i) => s === p.islands[i][2]);
    const conn = connected(n, gph.edges, val);
    const left = sum.filter((s, i) => s !== p.islands[i][2]).length;
    return { sum, over, errors: over.filter(Boolean).length + crossErr, left, conn, done: exact && conn && !crossErr };
  }

  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1;
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M }), { svg } = board;
    const gph = graph(p);
    let val = gph.edges.map(() => 0);
    let sel = -1, drag = null;
    const cx = (c) => M + c * S + S / 2, cy = (r) => M + r * S + S / 2;
    const islandAt = (pt) => p.islands.findIndex(([r, c]) => Math.hypot(pt.x - cx(c), pt.y - cy(r)) < S * 0.55);
    const edgeBetween = (a, b) => gph.edges.findIndex((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    const edgeToward = (i, dy, dx) => {
      const [r, c] = p.islands[i];
      return gph.edges.findIndex((e) => {
        const o = e.a === i ? e.b : e.b === i ? e.a : -1;
        if (o < 0) return false;
        const [r2, c2] = p.islands[o];
        return Math.sign(r2 - r) === dy && Math.sign(c2 - c) === dx;
      });
    };
    const toggle = (ei) => {
      if (ei < 0) return;
      const next = (val[ei] + 1) % 3;
      if (next > 0 && gph.cross[ei].some((j) => val[j] > 0)) { api.toast('다리끼리 엇갈릴 수 없습니다.'); return; }
      val[ei] = next;
      draw();
      api.changed();
    };
    svg.addEventListener('pointerdown', (ev) => {
      const pt = board.point(ev);
      const i = islandAt(pt);
      if (i < 0) { sel = -1; draw(); return; }
      ev.preventDefault();
      drag = { i, x: pt.x, y: pt.y };
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const pt = board.point(ev);
      drag.mx = pt.x; drag.my = pt.y;
      frame.later(); // 한 프레임에 한 번만
    });
    svg.addEventListener('pointerup', (ev) => {
      if (!drag) return;
      const pt = board.point(ev);
      const { i } = drag;
      drag = null;
      const [r, c] = p.islands[i];
      const dx = pt.x - cx(c), dy = pt.y - cy(r);
      if (Math.hypot(dx, dy) > S * 0.6) {
        // 끈 방향으로 가장 가까운 섬과 다리 하나 더
        const ei = Math.abs(dx) > Math.abs(dy) ? edgeToward(i, 0, Math.sign(dx)) : edgeToward(i, Math.sign(dy), 0);
        sel = -1;
        if (ei >= 0) toggle(ei);
        else draw();
        return;
      }
      pick(i);
    });
    // 누르기: 섬 두 개를 차례로 누르면 다리
    function pick(i) {
      if (sel >= 0 && sel !== i) {
        const ei = edgeBetween(sel, i);
        sel = -1;
        if (ei >= 0) toggle(ei);
        else { api.toast('곧게 마주 보는 섬끼리만 이을 수 있습니다.'); draw(); }
      } else {
        sel = sel === i ? -1 : i;
        draw();
      }
    }
    // 키보드: Enter·Space는 섬 누르기, 섬에서 Shift+화살표는 그쪽으로 끌기 (다리 하나 더)
    const islandOn = ([r, c]) => p.islands.findIndex(([a, b]) => a === r && b === c);
    board.keyboard({
      tap: (at) => { const i = islandOn(at); if (i >= 0) pick(i); else if (sel >= 0) { sel = -1; draw(); } },
      shift: (at, [dy, dx]) => {
        const i = islandOn(at);
        if (i < 0) return false;
        const ei = edgeToward(i, dy, dx);
        if (ei < 0) return false; // 그쪽에 마주 보는 섬이 없으면 커서만 옮긴다
        sel = -1;
        toggle(ei);
      },
    });
    const SIDES = [[-1, 0, '위'], [0, 1, '오른쪽'], [1, 0, '아래'], [0, -1, '왼쪽']];
    board.describe = (at) => {
      const i = islandOn(at);
      if (i < 0) return gph.edges.some((e, k) => val[k] && covers(e, at)) ? '다리 지나감' : '빈칸';
      const ev = evaluate(p, gph, val);
      const br = SIDES.map(([dy, dx, name]) => { const k = edgeToward(i, dy, dx); return k >= 0 && val[k] ? `${name} ${val[k]}` : ''; }).filter(Boolean);
      return `섬 ${p.islands[i][2]}, 다리 ${ev.sum[i]}개` + (br.length ? ` (${br.join(', ')})` : '') + (i === sel ? ', 고름' : '');
    };
    const covers = (e, [r, c]) => {
      const [r1, c1] = p.islands[e.a], [r2, c2] = p.islands[e.b];
      return e.hor ? r === r1 && c > Math.min(c1, c2) && c < Math.max(c1, c2) : c === c1 && r > Math.min(r1, r2) && r < Math.max(r1, r2);
    };
    svg.addEventListener('pointercancel', () => { drag = null; draw(); });

    const frame = PZ.frames(draw);
    function draw() {
      board.clear();
      const ev = evaluate(p, gph, val);
      // 다리가 지나는 자리에는 격자 점을 찍지 않는다 (점이 다리 사이·옆으로 비죽이 보이지 않게)
      const under = new Set();
      gph.edges.forEach((e, i) => {
        if (!val[i]) return;
        const [r1, c1] = p.islands[e.a], [r2, c2] = p.islands[e.b];
        for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) under.add(r * w + c);
      });
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (!under.has(r * w + c)) PZ.el('circle', { cx: cx(c), cy: cy(r), r: 0.6, class: 'dot' }, svg);
      gph.edges.forEach((e, i) => {
        if (!val[i]) return;
        const [r1, c1] = p.islands[e.a], [r2, c2] = p.islands[e.b];
        const offs = val[i] === 2 ? [-1.1, 1.1] : [0];
        for (const o of offs) {
          const ox = e.hor ? 0 : o, oy = e.hor ? o : 0;
          PZ.el('line', { x1: cx(c1) + ox, y1: cy(r1) + oy, x2: cx(c2) + ox, y2: cy(r2) + oy, class: 'bridge' }, svg);
        }
      });
      if (drag && drag.mx !== undefined) {
        // 놓을 때처럼 더 많이 움직인 쪽(가로·세로)으로만 곧게 그린다
        const [r, c] = p.islands[drag.i];
        const hor = Math.abs(drag.mx - cx(c)) > Math.abs(drag.my - cy(r));
        const end = { x1: cx(c), y1: cy(r), x2: hor ? drag.mx : cx(c), y2: hor ? cy(r) : drag.my };
        PZ.el('line', { ...end, class: 'draghalo' }, svg);
        PZ.el('line', { ...end, class: 'dragline' }, svg);
      }
      p.islands.forEach(([r, c, d], i) => {
        const cls = 'island' + (i === sel ? ' sel' : '') + (ev.over[i] ? ' err' : ev.sum[i] === d ? ' ok' : '');
        // 색 테두리(다 이음·넘침)는 다리 끝과 맞닿으면 색만 다른 두 선이 붙어 보이므로, 바탕색 틈을 둘러 떼어 놓는다
        if (ev.over[i] || ev.sum[i] === d) PZ.el('circle', { cx: cx(c), cy: cy(r), r: 3.9 + 0.35 + 0.5, class: 'islandgap' }, svg);
        // 고른 섬은 테두리가 굵어지는(.7 → 1.1) 만큼 반지름을 줄여 바깥 둘레가 그대로
        PZ.el('circle', { cx: cx(c), cy: cy(r), r: i === sel ? 3.7 : 3.9, class: cls }, svg);
        PZ.el('text', { x: cx(c), y: cy(r), class: 'num islandnum' }, svg, d);
      });
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => val,
      load: (s) => { val = s; sel = -1; draw(); },
      reset: () => { val = gph.edges.map(() => 0); sel = -1; draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, gph, val);
        return {
          done: ev.done, errors: ev.errors, empty: ev.left, unit: "섬",
          note: !ev.left && !ev.conn ? '다리 수는 맞지만 모든 섬이 하나로 이어지지 않았습니다.' : undefined,
        };
      },
    };
  }

  PZ.register({
    id: 'hashi',
    title: '섬 잇기',
    goal: '섬(동그라미)끼리 다리를 놓아 모두 하나로 이으십시오.',
    rules: [
      '다리는 <b>가로·세로</b> 곧은 선이고, 다리끼리 <b>엇갈리면 안 됩니다</b>.',
      '섬의 숫자는 그 섬에 닿는 <b>다리 수</b>입니다.',
      '두 섬 사이에는 다리를 <b>두 개까지</b> 놓습니다.',
    ],
    howto: [
      '섬에서 이웃 섬 쪽으로 끌 때마다 다리가 1개 → 2개 → 없음으로 바뀝니다.',
      '섬 두 개를 차례로 눌러도 됩니다.',
      '다리 수가 맞은 섬은 초록으로 바뀝니다.',
    ],
    diffs: { easy: '5×5', normal: '7×7', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
