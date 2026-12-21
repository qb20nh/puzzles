// LITS (구역마다 네 칸 조각)
// 문제: { n, region: n×n (0..R-1) }
// 칸 상태: 0 모름, 1 칠함, 2 안 칠함(· 표시)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 네 칸 조각: 돌리고 뒤집은 모양을 모두 (모양 글자로 구분)
  const BASE = { L: [[0, 0], [1, 0], [2, 0], [2, 1]], I: [[0, 0], [0, 1], [0, 2], [0, 3]], T: [[0, 0], [0, 1], [0, 2], [1, 1]], S: [[0, 1], [0, 2], [1, 0], [1, 1]] };
  const norm = (cells) => {
    const my = Math.min(...cells.map((x) => x[0])), mx = Math.min(...cells.map((x) => x[1]));
    return cells.map(([y, x]) => [y - my, x - mx]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  };
  const SHAPES = [];
  const SHAPE_OF = new Map(); // 정규화한 모양 문자열 → 글자
  for (const [letter, base] of Object.entries(BASE)) {
    let cur = base;
    for (let f = 0; f < 2; f++) {
      for (let k = 0; k < 4; k++) {
        const nc = norm(cur), key = JSON.stringify(nc);
        if (!SHAPE_OF.has(key)) { SHAPE_OF.set(key, letter); SHAPES.push({ letter, cells: nc }); }
        cur = cur.map(([y, x]) => [x, -y]);
      }
      cur = cur.map(([y, x]) => [y, -x]);
    }
  }
  const letterOf = (cells, n) => SHAPE_OF.get(JSON.stringify(norm(cells.map((c) => [(c / n) | 0, c % n])))) || null;

  const winsOf = (n) => PZ.range(n * n).map((c) => {
    const r = (c / n) | 0, k = c % n, out = [];
    for (const [a, b] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
      const y = r + a, x = k + b;
      if (y >= 0 && x >= 0 && y < n - 1 && x < n - 1) out.push([y * n + x, y * n + x + 1, y * n + x + n, y * n + x + n + 1]);
    }
    return out;
  });

  // 구역 안에 들어가는 조각 자리들
  // 판 크기별 모든 조각 자리. 자리마다 닿는 2×2 창과 바깥 이웃 칸을 미리 구해 둔다 (풀이기가 자주 쓴다)
  const PLACES = new Map();
  function placesFor(n) {
    if (PLACES.has(n)) return PLACES.get(n);
    const nb = PZ.neighbours(n, n), wins = winsOf(n), out = /** @type {any} */ ([]); // out.byOut도 단다
    for (const { letter, cells } of SHAPES)
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          if (!cells.every(([y, x]) => r + y < n && c + x < n)) continue;
          const ids = cells.map(([y, x]) => (r + y) * n + c + x);
          const w = new Map();
          for (const k of ids) for (const win of wins[k]) w.set(win[0], win);
          const around = [...new Set(ids.flatMap((k) => nb[k]))].filter((o) => !ids.includes(o));
          // w4·ou·li: 풀이기·생성기가 자주 도는 값들을 평평한 배열로 (wins를 넷씩 이어 붙인 것, out, 글자 번호)
          const ws = [...w.values()];
          // bm: 네 칸을 비트로 (32칸씩 한 낱말)
          const bm = new Int32Array((n * n + 31) >> 5);
          for (const k of ids) bm[k >> 5] |= 1 << (k & 31);
          out.push({ letter, cells: ids, wins: ws, out: around, w4: Int32Array.from(ws.flat()), ou: Int32Array.from(around), li: 'LITS'.indexOf(letter), id: out.length, bm });
        }
    // 칸마다 그 칸에 맞닿는 자리들 (조각을 놓은 뒤 새로 붙일 수 있는 자리를 바로 찾으려고)
    out.byOut = PZ.range(n * n).map(() => []);
    for (const pl of out) for (const o of pl.out) out.byOut[o].push(pl);
    // 같은 것을 번호 배열로 (생성기가 조각마다 훑는다), 자리마다 네 칸을 이어 붙인 배열, 칸 이웃
    out.byOutId = out.byOut.map((l) => Int32Array.from(l, (pl) => pl.id));
    out.pc = Int32Array.from(out.flatMap((pl) => pl.cells));
    out.nb = PZ.neighbours(n, n);
    PLACES.set(n, out);
    return out;
  }

  // 칸마다 자기와 둘레 8칸. 조각 하나를 놓아 조건이 깨질 수 있는 자리는 이 안에 칸이 있는 자리뿐이다
  // (2×2 창도, 같은 모양 맞닿음도 새 조각 칸과 한 칸 거리 안에서만 생긴다)
  const KING = new Map();
  const kingOf = (n) => {
    if (!KING.has(n)) KING.set(n, PZ.neighbours(n, n, [[0, 0], [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]));
    return KING.get(n);
  };

  // 구역마다 그 안에 들어가는 조각 자리들
  function placementsOf(p, reg = p.region.flat()) {
    let R = 0;
    for (let i = 0; i < reg.length; i++) if (reg[i] >= R) R = reg[i] + 1;
    const out = [];
    for (let g = 0; g < R; g++) out.push([]);
    const all = placesFor(p.n), pc = all.pc;
    for (let i = 0, j = 0; i < all.length; i++, j += 4) {
      const g = reg[pc[j]];
      if (reg[pc[j + 1]] === g && reg[pc[j + 2]] === g && reg[pc[j + 3]] === g) out[g].push(all[i]);
    }
    return out;
  }

  function solveCount(p, limit = 2, budget = 3e4, sols, stat) {
    const n = p.n, N = n * n, nb = placesFor(n).nb;
    const reg = p.region.flat(), all = placementsOf(p, reg), R = all.length;
    const shaded = new Uint8Array(N), letter = new Int8Array(N).fill(-1); // letter: 칠한 칸의 조각 글자 번호 (pl.li), 없으면 -1
    // 조각을 놓아도 2×2가 생기지 않고, 다른 구역의 같은 모양 조각과 맞닿지 않는지
    const fits = (pl) => {
      const cs = pl.cells, w4 = pl.w4;
      shaded[cs[0]] = shaded[cs[1]] = shaded[cs[2]] = shaded[cs[3]] = 1;
      let ok = true;
      for (let i = 0; i < w4.length; i += 4) if (shaded[w4[i]] && shaded[w4[i + 1]] && shaded[w4[i + 2]] && shaded[w4[i + 3]]) { ok = false; break; }
      if (ok) { const g = reg[cs[0]], ou = pl.ou, L = pl.li; for (let i = 0; i < ou.length; i++) if (letter[ou[i]] === L && reg[ou[i]] !== g) { ok = false; break; } }
      shaded[cs[0]] = shaded[cs[1]] = shaded[cs[2]] = shaded[cs[3]] = 0;
      return ok;
    };
    // 칠한 칸이 아직 놓을 수 있는 자리(POT 비트)를 거쳐 모두 이어질 수 있는지. 칠한 칸 수는 따로 센다(nShaded).
    // s: 칠한 칸 하나 (이어졌는지는 어디서 시작해도 같다)
    const W = (N + 31) >> 5, POT = new Int32Array(W), seen = new Int32Array(N), stack = new Int32Array(N);
    let stamp = 0, nShaded = 0;
    const connectable = (s) => {
      if (!nShaded) return true;
      stamp++;
      let top = 0, got = 0;
      stack[top++] = s; seen[s] = stamp;
      while (top) {
        const c = stack[--top];
        if (shaded[c] && ++got === nShaded) return true; // 칠한 칸을 다 만났으면 더 볼 것 없다
        const ns = nb[c];
        for (let i = 0; i < ns.length; i++) { const o = ns[i]; if ((shaded[o] || (POT[o >> 5] >>> (o & 31)) & 1) && seen[o] !== stamp) { seen[o] = stamp; stack[top++] = o; } }
      }
      return false;
    };
    const unionOf = (list) => { const u = new Int32Array(W); for (const x of list) for (let w = 0; w < W; w++) u[w] |= x.bm[w]; return u; };
    // 구역마다 남은 자리 목록(cands)과 그 칸들의 합(uni). 조각을 놓으면 둘레(자기와 둘레 8칸)에 칸이 있는 구역만 다시 거른다:
    // 남은 자리는 모두 앞서 들어맞았고, 새로 깨질 수 있는 자리는 새 조각 둘레에 칸이 있는 자리뿐이다 (구역 밖 칸은 없다)
    const king = kingOf(n), near = new Int32Array(N), regAff = new Int32Array(R);
    let count = 0, nodes = 0, nearStamp = 0;
    const rec = (cands, uni) => {
      if (++nodes > budget) return true;
      // 남은 구역 가운데 둘 자리가 가장 적은 곳
      let best = -1;
      for (let g = 0; g < R; g++) if (cands[g] && (best < 0 || cands[g].length < cands[best].length)) best = g;
      if (best < 0) {
        for (let w = 0; w < W; w++) POT[w] = 0;
        if (!connectable(shaded.indexOf(1))) return false;
        count++;
        if (sols) sols.push(Uint8Array.from(shaded));
        return count >= limit;
      }
      for (const pl of cands[best]) {
        for (const c of pl.cells) { shaded[c] = 1; letter[c] = pl.li; }
        nShaded += 4;
        nearStamp++;
        for (const c of pl.cells) { const ks = king[c]; for (let i = 0; i < ks.length; i++) { near[ks[i]] = nearStamp; regAff[reg[ks[i]]] = nearStamp; } }
        // (작은 배열의 fill은 엔진에 따라 손으로 도는 것보다 훨씬 느려서 고리로)
        for (let w = 0; w < W; w++) POT[w] = 0;
        const next = new Array(R), nu = new Array(R);
        for (let g = 0; g < R; g++) next[g] = nu[g] = null;
        let dead = false;
        for (let g = 0; g < R && !dead; g++) {
          const list = cands[g];
          if (g === best || !list) continue;
          if (regAff[g] !== nearStamp) { next[g] = list; nu[g] = uni[g]; }
          else {
            const keep = [], u = new Int32Array(W);
            for (let i = 0; i < list.length; i++) {
              const x = list[i], cs = x.cells;
              if ((near[cs[0]] !== nearStamp && near[cs[1]] !== nearStamp && near[cs[2]] !== nearStamp && near[cs[3]] !== nearStamp) || fits(x)) {
                keep.push(x);
                for (let w = 0; w < W; w++) u[w] |= x.bm[w];
              }
            }
            if (!keep.length) dead = true;
            next[g] = keep; nu[g] = u;
          }
          const u = nu[g];
          for (let w = 0; w < W; w++) POT[w] |= u[w];
        }
        if (!dead && connectable(pl.cells[0])) {
          if (rec(next, nu)) { for (const c of pl.cells) { shaded[c] = 0; letter[c] = -1; } nShaded -= 4; return true; }
        }
        for (const c of pl.cells) { shaded[c] = 0; letter[c] = -1; }
        nShaded -= 4;
      }
      return false;
    };
    if (all.some((l) => !l.length)) return 0;
    rec(all, all.map(unionOf));
    if (stat) { stat.nodes = nodes; stat.regions = R; }
    return nodes > budget ? -1 : count;
  }

  // band: 풀이기가 구역마다 평균 몇 번 놓아 보는지 (1이면 망설임 없이 차례로 정해짐). 크기만으로는 체감 난이도가 덜 벌어져 함께 고른다
  // cap: 답 수를 센 횟수가 이만큼 넘으면, 띠 밖이라도 이미 찾은 판 가운데 띠에 가장 가까운 판을 낸다
  // (어려움에서 띠 안 판이 드물게 늦게 나오는 번호가 몇 초씩 걸리던 것을 끊는다. 그 전에 끝나는 번호는 판이 그대로)
  const DIFF = { easy: { n: 6, band: [0, 1.2], cap: Infinity }, normal: { n: 7, band: [1.3, 1.8], cap: Infinity }, hard: { n: 9, band: [1.4, 99], cap: 1500 } };
  const grade = (p) => { const st = {}; solveCount(p, 2, 1e5, null, st); return st.nodes / st.regions; };

  // 칸 c를 구역 g에 넣으면 g 안에 새로 생기는 조각 자리 수
  const AROUND = new Map();
  const aroundOf = (n) => {
    if (!AROUND.has(n)) { const a = PZ.range(n * n).map(() => []); for (const { cells } of placesFor(n)) for (const c of cells) a[c].push(cells); AROUND.set(n, a); }
    return AROUND.get(n);
  };
  function spotGain(region, c, g) {
    const n = Math.sqrt(region.length) | 0, keep = region[c];
    region[c] = g;
    let k = 0;
    for (const ids of aroundOf(n)[c]) if (region[ids[0]] === g && region[ids[1]] === g && region[ids[2]] === g && region[ids[3]] === g) k++;
    region[c] = keep;
    return k;
  }
  // 후보 구역 가운데 새 조각 자리가 가장 적게 생기는 곳 (같으면 아무거나)
  function pickRegion(region, c, gs, r) {
    let best = 1e9, picks = [];
    for (const g of new Set(gs)) { const k = spotGain(region, c, g); if (k < best) { best = k; picks = [g]; } else if (k === best) picks.push(g); }
    return picks[PZ.randInt(r, picks.length)];
  }

  // 1) 조건에 맞게 네 칸 조각을 이어 붙이고 2) 조각마다 구역을 키워 판을 나눈 뒤
  // 3) 다른 답이 있으면 그 답의 조각 칸 하나를 옆 구역으로 넘겨 막는다
  function generate(diff, r) {
    return make(diff, r);
  }

  // 답이 하나인 판을 찾을 때마다 등급을 보고, 띠 밖이면 같은 조각 배치로 구역을 다시 키워 본다
  // (조각 배치를 새로 찾는 것이 가장 비싸서, 판을 통째로 버리던 때보다 빠르다). 8개를 봐도 없으면 띠에 가장 가까운 판
  function make(diff, r) {
    const { n, band: [lo, hi], cap } = DIFF[diff], N = n * n, nb = PZ.neighbours(n, n);
    let work = 0; // 답 수를 센 횟수
    let best = null, gap = Infinity, seen = 0;
    for (;;) {
      const shaded = new Uint8Array(N), letter = new Int8Array(N).fill(-1), owner = new Int16Array(N).fill(-1);
      const pieces = [];
      const target = Math.round(N / 5.5);
      // 빈 칸에만, 같은 모양 조각과 맞닿지 않게, 2×2가 생기지 않게 (자리마다 미리 구한 이웃·2×2 창을 쓴다)
      const ok = (pl) => {
        const cs = pl.cells, ou = pl.ou, w4 = pl.w4, L = pl.li;
        if (shaded[cs[0]] || shaded[cs[1]] || shaded[cs[2]] || shaded[cs[3]]) return false;
        for (let i = 0; i < ou.length; i++) if (letter[ou[i]] === L) return false;
        shaded[cs[0]] = shaded[cs[1]] = shaded[cs[2]] = shaded[cs[3]] = 1;
        let good = true;
        for (let i = 0; i < w4.length; i += 4) if (shaded[w4[i]] && shaded[w4[i + 1]] && shaded[w4[i + 2]] && shaded[w4[i + 3]]) { good = false; break; }
        shaded[cs[0]] = shaded[cs[1]] = shaded[cs[2]] = shaded[cs[3]] = 0;
        return good;
      };
      // 이미 놓은 조각에 맞닿는 자리 가운데 조건에 맞는 것을 모두 모아 하나를 고른다.
      // 후보는 판 전체를 매번 훑지 않고 이어 간다: 조각을 놓으면 그 조각에 맞닿는 자리를 더하고, 조건이 깨진 자리는 뺀다
      const all = placesFor(n);
      // 빈 판에서는 모든 자리가 맞는다 (조각 하나로는 2×2가 생기지 않는다) 그래서 첫 조각은 거르지 않고 전체에서 고른다
      let cands = all;
      const inC = new Uint8Array(all.length); // 후보에 넣은 자리 (pl.id)
      const king = kingOf(n), near = new Uint8Array(N);
      let old = 0; // cands[0..old)는 앞서 걸러 맞았던 자리: 새 조각 둘레에 칸이 없으면 다시 보지 않는다
      for (;;) {
        if (pieces.length) cands = cands.filter((pl, i) => (i < old && !near[pl.cells[0]] && !near[pl.cells[1]] && !near[pl.cells[2]] && !near[pl.cells[3]]) || ok(pl));
        if (!cands.length || pieces.length >= target) break;
        const { li: L, cells: ids } = cands[PZ.randInt(r, cands.length)];
        for (const c of ids) { shaded[c] = 1; letter[c] = L; owner[c] = pieces.length; }
        if (!pieces.length) { cands = []; inC.fill(0); }
        for (let c = 0; c < N; c++) near[c] = 0;
        for (const c of ids) for (const k of king[c]) near[k] = 1;
        old = cands.length;
        pieces.push(ids);
        for (const c of ids) { const bo = all.byOutId[c]; for (let i = 0; i < bo.length; i++) { const id = bo[i]; if (!inC[id]) { inC[id] = 1; cands.push(all[id]); } } }
      }
      if (pieces.length < target * 0.85) continue;
      // 구역 키우기 (막히면 같은 조각 배치로 몇 번 다시 키운다)
      for (let regrow = 0; regrow < 6; regrow++) {
        if (best && work > cap) return best;
        const region = Int16Array.from(owner);
        // 빈 칸을 하나씩 옆 구역에 붙이되, 붙였을 때 그 구역에 새로 생기는 조각 자리가 가장 적은 구역을 고른다
        // (조각 둘 자리가 적을수록 다른 답이 덜 생긴다)
        // touch[c]: 구역에 든 이웃이 있는지 (칸을 넣을 때마다 이웃에 표시)
        const touch = new Uint8Array(N);
        for (let c = 0; c < N; c++) if (region[c] >= 0) for (const o of nb[c]) touch[o] = 1;
        for (;;) {
          const open = [];
          for (let c = 0; c < N; c++) if (region[c] < 0 && touch[c]) open.push(c);
          if (!open.length) break;
          const c = open[PZ.randInt(r, open.length)];
          region[c] = pickRegion(region, c, nb[c].filter((o) => region[o] >= 0).map((o) => region[o]), r);
          for (const o of nb[c]) touch[o] = 1;
        }
        const p = { n, region: PZ.range(n).map((i) => Array.from(region.slice(i * n, i * n + n))) };
        // 답 수(8개까지 셈)가 늘지 않는 이동만 받아들이며 1개가 될 때까지
        const flat = region; // p.region과 같은 내용을 1차원으로도 들고 다닌다
        let sols = [], cnt = solveCount(p, 8, 3e4, sols);
        work++;
        for (let it = 0; it < 60 && cnt !== 1; it++) {
          // 12번 고쳐도 답이 8개(센 한도) 아래로 안 내려가면 대개 끝까지 안 되므로 새로 키운다 (재 보니 3배쯤 빠름)
          if (cnt < 1 || (it >= 12 && cnt >= 8)) break;
          const alt = sols.find((x) => x.some((v, c) => v !== shaded[c]));
          // 다른 답에서 칠했지만 우리 답에서는 안 칠한 칸을 옆 구역으로. 옮길 수 없으면 그 구역의 다른 빈 칸이라도
          const diffCells = PZ.shuffle(r, PZ.range(N).filter((c) => alt[c] && !shaded[c]));
          const diffRegions = new Set(diffCells.map((c) => p.region[(c / n) | 0][c % n]));
          const spare = PZ.shuffle(r, PZ.range(N).filter((c) => !shaded[c] && !alt[c] && diffRegions.has(p.region[(c / n) | 0][c % n])));
          let moved = false;
          for (const c of diffCells.concat(spare)) {
            const y = (c / n) | 0, x = c % n, from = flat[c];
            // 받을 구역은 새 조각 자리가 적게 생기는 순서로
            const tos = [...new Set(nb[c].map((o) => flat[o]).filter((g) => g !== from))].map((g) => [spotGain(flat, c, g), r(), g]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((t) => t[2]);
            for (const to of tos) {
              p.region[y][x] = flat[c] = to;
              if (PZ.connected(n, n, (a2, b2) => p.region[a2][b2] === from)) {
                const s2 = [], c2 = solveCount(p, 8, 3e4, s2);
                work++;
                if (c2 >= 1 && c2 <= cnt) { cnt = c2; sols = s2; moved = true; break; }
              }
              p.region[y][x] = flat[c] = from;
            }
            if (moved) break;
          }
          if (!moved) break;
        }
        if (cnt === 1) {
          const g = grade(p);
          if (g >= lo && g <= hi) return p;
          const d = g < lo ? lo - g : g - hi;
          if (d < gap) { gap = d; best = p; }
          if (++seen >= 8) return best;
        }
      }
    }
  }

  // ---------- 규칙 검사 ----------
  function evaluate(p, g) {
    const n = p.n, N = n * n, nb = PZ.neighbours(n, n), reg = p.region.flat(), R = Math.max(...reg) + 1;
    const bad = new Array(N).fill(false), shapeOf = new Array(R).fill(null);
    let errors = 0, left = 0;
    for (let k = 0; k < R; k++) {
      const cells = PZ.range(N).filter((c) => reg[c] === k && g[c] === 1);
      if (cells.length > 4) { for (const c of cells) bad[c] = true; errors++; }
      else if (cells.length === 4) {
        shapeOf[k] = letterOf(cells, n);
        if (!shapeOf[k]) { for (const c of cells) bad[c] = true; errors++; }
      }
      if (!shapeOf[k]) left++;
    }
    for (let c = 0; c < N; c++) {
      if (g[c] !== 1) continue;
      const r = (c / n) | 0, k = c % n;
      if (r < n - 1 && k < n - 1 && g[c + 1] === 1 && g[c + n] === 1 && g[c + n + 1] === 1) { bad[c] = bad[c + 1] = bad[c + n] = bad[c + n + 1] = true; errors++; }
      for (const o of nb[c]) {
        const a = shapeOf[reg[c]], b = shapeOf[reg[o]];
        if (reg[o] !== reg[c] && g[o] === 1 && a && a === b) { bad[c] = true; if (o > c) errors++; }
      }
    }
    const connected = PZ.connected(n, n, (a, b) => g[a * n + b] === 1);
    return { bad, errors, left, connected, shapeOf, done: !errors && !left && connected };
  }

  const TINT = { L: PZ.COLORS[3], I: PZ.COLORS[1], T: PZ.COLORS[4], S: PZ.COLORS[2] }; // 모양 색 (style.css의 .lcell.shape가 판 바탕과 섞는다)

  function mount(root, p, api) {
    const n = p.n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let g = new Array(n * n).fill(0);
    PZ.paintCells(board, { // 모름 → 칠함 → · → 모름
      get: ([r, c]) => g[r * n + c], set: ([r, c], v) => (g[r * n + c] = v), draw, changed: api.changed,
    });
    board.describe = ([r, c]) => ['빈칸', '칠함', '안 칠함 표시'][g[r * n + c]] + `, ${p.region[r][c] + 1}번 구역`;
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      const shapeAt = (k) => (g[k] === 1 && !ev.bad[k] ? ev.shapeOf[p.region[(k / n) | 0][k % n]] : null);
      for (let k = 0; k < n * n; k++) {
        const shape = shapeAt(k);
        PZ.el('rect', { x: M + (k % n) * S, y: M + ((k / n) | 0) * S, width: S, height: S, class: 'lcell' + (g[k] === 1 ? ' on' : '') + (shape ? ' shape' : ''), style: shape ? `--c:${TINT[shape]}` : undefined }, svg);
      }
      // 같은 구역에서 이어 칠한 칸은 한 덩어리로 (구역 경계는 굵은 벽이 따로 덮는다)
      PZ.cellLines(svg, n, n, S, M, M, (a, b) => g[a] === 1 && g[b] === 1 && shapeAt(a) === shapeAt(b));
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) {
          const k = r * n + c, x = M + c * S, y = M + r * S, v = g[k];
          const shape = shapeAt(k);
          // 틀린 칸: 칸 선에 닿지 않게 안쪽에 들여 그린 점 테두리
          if (ev.bad[k]) PZ.el('rect', { x: x + 1.5, y: y + 1.5, width: S - 3, height: S - 3, rx: 1.1, class: 'errbox ' + (v === 1 ? 'on-mid' : 'on-card') }, svg);
          if (v === 2) PZ.el('circle', { cx: x + S / 2, cy: y + S / 2, r: 0.7, class: 'tpdot' }, svg);
          if (shape && !ev.bad[k]) PZ.el('text', { x: x + S / 2, y: y + S / 2, class: 'lletter' }, svg, shape);
        }
      PZ.regionWalls(svg, p.region, S, M);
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
        return { done: ev.done, errors: ev.errors, empty: ev.left, unit: '구역', note: !ev.left && !ev.errors && !ev.connected ? '칠한 칸이 모두 이어져야 합니다.' : undefined };
      },
    };
  }

  PZ.register({
    id: 'lits',
    title: '네 칸 조각 칠하기',
    goal: '구역마다 네 칸을 칠해 L·I·T·S 조각을 하나씩 만드십시오.',
    rules: [
      '돌리거나 뒤집은 모양도 같은 조각입니다.',
      '<b>같은 모양</b> 조각끼리는 맞닿으면 안 됩니다.',
      '칠한 칸은 모두 <b>이어져</b> 있고, <b>2×2로 뭉치면 안 됩니다</b>.',
    ],
    howto: [
      '누를 때마다 칠함 → · → 빈칸으로 바뀝니다. 끌면 이어서 바꿉니다.',
      '조각이 맞으면 모양 글자와 색이 나옵니다.',
    ],
    diffs: { easy: '6×6', normal: '7×7', hard: '9×9' },
    generate, solveCount, evaluate, mount,
  });
})();
