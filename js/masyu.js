// 마슈 (진주 고리)
// 문제: { h, w, pearls: h×w (0 없음, 1 흰 진주, 2 검은 진주) }
// 선은 이웃한 칸 중심끼리 잇는 변(edge)들. 변 번호: 가로 변 r*(w-1)+c, 세로 변 H + r*w + c
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // 칸 (r,c)에서 방향 d(0 위, 1 오른쪽, 2 아래, 3 왼쪽)로 나가는 변 번호. 없으면 -1
  function edges(h, w) {
    const H = h * (w - 1), E = H + (h - 1) * w;
    const at = (r, c, d) => {
      if (d === 0) return r > 0 ? H + (r - 1) * w + c : -1;
      if (d === 2) return r < h - 1 ? H + r * w + c : -1;
      if (d === 3) return c > 0 ? r * (w - 1) + c - 1 : -1;
      return c < w - 1 ? r * (w - 1) + c : -1;
    };
    const ends = (id) => (id < H ? [[(id / (w - 1)) | 0, id % (w - 1)], [(id / (w - 1)) | 0, (id % (w - 1)) + 1]] : [[((id - H) / w) | 0, (id - H) % w], [(((id - H) / w) | 0) + 1, (id - H) % w]]);
    const step = (r, c, d) => [r + PZ.DIRS[d][0], c + PZ.DIRS[d][1]];
    return { E, at, ends, step };
  }

  // on(id)인 변들로 칸마다 차수, 고리 하나로 닫혔는지
  function loopInfo(h, w, ed, on) {
    const deg = PZ.grid(h, w, 0);
    let total = 0;
    for (let id = 0; id < ed.E; id++) if (on(id)) { total++; for (const [r, c] of ed.ends(id)) deg[r][c]++; }
    // 아무 선의 한쪽 끝에서 따라가 본다
    let start = null;
    for (let r = 0; r < h && !start; r++) for (let c = 0; c < w; c++) if (deg[r][c]) { start = [r, c]; break; }
    let closed = false, length = 0;
    if (start && deg[start[0]][start[1]] === 2) {
      let [r, c] = start, from = -1;
      for (;;) {
        const d = [0, 1, 2, 3].find((d) => d !== from && ed.at(r, c, d) >= 0 && on(ed.at(r, c, d)));
        if (d === undefined || deg[r][c] !== 2) break;
        [r, c] = ed.step(r, c, d);
        from = (d + 2) % 4;
        length++;
        if (r === start[0] && c === start[1]) { closed = true; break; }
        if (length > total) break;
      }
    }
    return { deg, total, closed, single: closed && length === total };
  }

  // 칸에서 지나는 두 변이 곧은지 (위아래 또는 좌우)
  const straight = (ed, on, r, c) => {
    const u = on(ed.at(r, c, 0)), d = on(ed.at(r, c, 2)), l = on(ed.at(r, c, 3)), rt = on(ed.at(r, c, 1));
    return (u && d) || (l && rt);
  };

  // ---------- 풀이기 ----------
  // e[id]: 0 모름, 1 있음, 2 없음
  // 판 크기마다 같은 표: 네 변(ES), 검은 진주의 다리 너머 변(CONT), 흰 진주의 양옆 너머 변(FAR: 축 1, 0 차례로 앞·뒤), 변의 두 끝 칸(EA·EB).
  // 풀이기가 가장 자주 도는 곳이라 걸음마다 좌표를 다시 구하지 않게 한다. 생성기가 풀이기를 수백 번 만들므로 크기마다 한 번만 구한다
  const tables = new Map();
  function tablesOf(h, w) {
    const key = h + 'x' + w;
    if (tables.has(key)) return tables.get(key);
    const ed = edges(h, w), K = h * w, ES = new Int32Array(4 * K), CONT = new Int32Array(4 * K), FAR = new Int32Array(4 * K);
    for (let k = 0; k < K; k++) {
      const r = (k / w) | 0, c = k % w;
      for (let d = 0; d < 4; d++) ES[4 * k + d] = ed.at(r, c, d);
      for (let d = 0; d < 4; d++) { const [a, b] = ed.step(r, c, d); CONT[4 * k + d] = ES[4 * k + d] >= 0 ? ed.at(a, b, d) : -1; }
      [1, 0].forEach((axis, i) => {
        const [a1, b1] = ed.step(r, c, axis), [a2, b2] = ed.step(r, c, axis + 2);
        FAR[4 * k + 2 * i] = ed.at(a1, b1, axis); FAR[4 * k + 2 * i + 1] = ed.at(a2, b2, axis + 2);
      });
    }
    const ends = PZ.range(ed.E).map(ed.ends), EA = Int32Array.from(ends, ([a]) => a[0] * w + a[1]), EB = Int32Array.from(ends, ([, b]) => b[0] * w + b[1]);
    // 변마다 그 변을 보는 칸들 (변이 정해지면 그 칸들만 다시 본다)
    const RD = PZ.range(ed.E).map(() => []);
    for (let k = 0; k < K; k++) for (const A of [ES, CONT, FAR]) for (let i = 0; i < 4; i++) { const id = A[4 * k + i]; if (id >= 0 && !RD[id].includes(k)) RD[id].push(k); }
    const t = { E: ed.E, K, ES, CONT, FAR, EA, EB, RD };
    tables.set(key, t);
    return t;
  }
  function makeSolver(p) {
    const { h, w, pearls } = p, { E, K, ES, CONT, FAR, EA, EB, RD } = tablesOf(h, w);
    const KIND = new Int8Array(K); // 칸마다 진주 종류
    let pearlCount = 0;
    for (let k = 0; k < K; k++) if ((KIND[k] = pearls[(k / w) | 0][k % w])) pearlCount++;

    // 다시 볼 칸들의 줄. 변이 정해질 때마다 그 변을 보는 칸만 넣는다: 규칙은 아는 것을 더하기만 하므로
    // 판 전체를 되풀이해 훑는 것과 같은 곳에 닿는다
    const queue = new Int32Array(K), inQ = new Uint8Array(K);
    let head = 0, waiting = 0;
    const push = (k) => { if (!inQ[k]) { inQ[k] = 1; queue[(head + waiting++) % K] = k; } };
    const mark = (id) => { const rd = RD[id]; for (let i = 0; i < rd.length; i++) push(rd[i]); };
    const markAll = () => { for (let k = 0; k < K; k++) push(k); };
    // 모순: 줄을 비우고 false (그때 e는 버려지므로 남은 칸을 마저 볼 까닭이 없다)
    const fail = () => { while (waiting) { inQ[queue[head]] = 0; head = (head + 1) % K; waiting--; } return false; };
    // 변 id를 v로 (판 밖 변(-1)은 늘 없음). 이미 다른 값이면 true (모순)
    const put = (e, id, v) => {
      if (id < 0) return v === 1;
      if (e[id] === 0) { e[id] = v; mark(id); return false; }
      return e[id] !== v;
    };
    // 줄에 든 칸부터 더 정해지지 않을 때까지
    function propagate(e) {
      while (waiting) {
        const k = queue[head];
        head = (head + 1) % K; waiting--; inQ[k] = 0;
        const o = 4 * k;
        let on = 0, unk = 0;
        for (let i = 0; i < 4; i++) { const id = ES[o + i], v = id < 0 ? 2 : e[id]; if (v === 1) on++; else if (v === 0) unk++; }
        const kind = KIND[k];
        if (on > 2 || (on === 1 && unk === 0)) return fail();
        let fv = 0;
        if (on === 2) fv = 2;
        else if (on === 1 && unk === 1) fv = 1;
        else if (on === 0) {
          if (kind && unk < 2) return fail();
          if (kind && unk === 2) fv = 1;
          if (!kind && unk === 1) fv = 2;
        }
        if (fv) for (let i = 0; i < 4; i++) { const id = ES[o + i]; if (id >= 0 && e[id] === 0) { e[id] = fv; mark(id); } }
        if (kind === 2) {
          // 검은 진주: 여기서 꺾이고, 나가는 두 선은 한 칸 더 곧게 간다
          for (let d = 0; d < 4; d++) {
            const leg = ES[o + d], cont = CONT[o + d], opp = ES[o + ((d + 2) % 4)];
            if (cont < 0 || e[cont] === 2) { if (put(e, leg, 2)) return fail(); }
            const lv = leg < 0 ? 2 : e[leg];
            if (lv === 1) {
              if (put(e, opp, 2)) return fail();
              if (put(e, cont, 1)) return fail();
            }
            if ((leg < 0 ? 2 : e[leg]) === 2) { if (put(e, opp, 1)) return fail(); }
          }
        } else if (kind === 1) {
          // 흰 진주: 곧게 지나고, 양옆 칸 가운데 적어도 한 곳에서 꺾인다
          for (let d = 0; d < 4; d++) {
            const id = ES[o + d], v = id < 0 ? 2 : e[id];
            if (v === 1) {
              if (put(e, ES[o + ((d + 2) % 4)], 1)) return fail();
              if (put(e, ES[o + ((d + 1) % 4)], 2)) return fail();
              if (put(e, ES[o + ((d + 3) % 4)], 2)) return fail();
            }
            if (v === 2) { if (put(e, ES[o + ((d + 2) % 4)], 2)) return fail(); }
          }
          for (let i = 0; i < 2; i++) {
            const ax = ES[o + (i ? 0 : 1)];
            if ((ax < 0 ? 2 : e[ax]) !== 1) continue;
            const far1 = FAR[o + 2 * i], far2 = FAR[o + 2 * i + 1];
            if ((far1 < 0 ? 2 : e[far1]) === 1) { if (put(e, far2, 2)) return fail(); }
            if ((far2 < 0 ? 2 : e[far2]) === 1) { if (put(e, far1, 2)) return fail(); }
          }
        }
      }
      return true;
    }

    // 선 조각의 두 끝을 바로 잇는 변은, 그것으로 전부가 끝나는 게 아니면 놓을 수 없다 (작은 고리 금지)
    const deg = new Int8Array(K), done = new Uint8Array(K);
    function noEarlyClose(e) {
      let total = 0, changed = false;
      for (let k = 0; k < K; k++) deg[k] = done[k] = 0;
      for (let id = 0; id < E; id++) if (e[id] === 1) { total++; deg[EA[id]]++; deg[EB[id]]++; }
      for (let k0 = 0; k0 < K; k0++) {
        if (deg[k0] !== 1 || done[k0]) continue;
        // 끝에서 끝까지 따라간다
        let k = k0, from = -1, len = 0, pearlsOn = KIND[k0] ? 1 : 0;
        for (;;) {
          let d = 0;
          for (; d < 4; d++) { const id = ES[4 * k + d]; if (d !== from && id >= 0 && e[id] === 1) break; }
          if (d === 4) break;
          k += d === 0 ? -w : d === 1 ? 1 : d === 2 ? w : -1;
          from = (d + 2) % 4;
          len++;
          if (KIND[k]) pearlsOn++;
        }
        done[k] = 1;
        // 두 끝이 이웃하면 그 사이 변
        let id = -1;
        for (let d = 0; d < 4; d++) { const x = ES[4 * k0 + d]; if (x >= 0 && (EA[x] === k || EB[x] === k)) id = x; }
        if (id < 0 || e[id] !== 0) continue;
        if (len + 1 > 2 && len === total && pearlsOn === pearlCount) continue; // 닫으면 끝: 허용
        e[id] = 2;
        mark(id);
        changed = true;
      }
      return changed;
    }

    // loopInfo와 같은 셈을 칸 번호 배열로 (풀이기 마디마다 부르므로 2차원 배열·클로저를 만들지 않는다)
    const DEG = new Int8Array(K);
    const loopFast = (e) => {
      for (let k = 0; k < K; k++) DEG[k] = 0; // (작은 배열의 fill은 엔진에 따라 고리보다 느리다)
      let total = 0;
      for (let k = 0; k < K; k++) {
        const o = 4 * k;
        // 오른쪽·아래 변만 세어 변마다 한 번씩
        const rt = ES[o + 1], dn = ES[o + 2];
        if (rt >= 0 && e[rt] === 1) { total++; DEG[k]++; DEG[k + 1]++; }
        if (dn >= 0 && e[dn] === 1) { total++; DEG[k]++; DEG[k + w]++; }
      }
      let start = -1;
      for (let k = 0; k < K; k++) if (DEG[k]) { start = k; break; }
      let closed = false, length = 0;
      if (start >= 0 && DEG[start] === 2) {
        let k = start, from = -1;
        for (;;) {
          let d = 0;
          while (d < 4 && !(d !== from && ES[4 * k + d] >= 0 && e[ES[4 * k + d]] === 1)) d++;
          if (d === 4 || DEG[k] !== 2) break;
          k += d === 0 ? -w : d === 1 ? 1 : d === 2 ? w : -1;
          from = (d + 2) % 4;
          length++;
          if (k === start) { closed = true; break; }
          if (length > total) break;
        }
      }
      return { closed, single: closed && length === total };
    };

    function count(limit, budget, sols) {
      let found = 0, nodes = 0;
      const rec = (e) => {
        if (++nodes > budget) return true;
        if (!propagate(e)) return false;
        while (noEarlyClose(e)) if (!propagate(e)) return false;
        const info = loopFast(e);
        if (info.closed) {
          // 고리가 닫혔으면 다른 선이 없고 진주가 모두 고리 위에 있어야 한다
          if (!info.single) return false;
          let onPearls = 0;
          for (let k = 0; k < K; k++) if (KIND[k] && DEG[k] === 2) onPearls++;
          if (onPearls !== pearlCount) return false;
          const f = e.map((v) => (v === 0 ? 2 : v));
          markAll();
          if (!propagate(f)) return false;
          if (sols) sols.push(Uint8Array.from(f, (v) => (v === 1 ? 1 : 0)));
          found++;
          return found >= limit;
        }
        // 선 끝(차수 1)에 붙은 모르는 변부터, 없으면 진주 옆, 없으면 아무 변
        let pick = -1;
        for (let k = 0; k < K && pick < 0; k++) {
          if (DEG[k] !== 1) continue;
          for (let d = 0; d < 4; d++) { const id = ES[4 * k + d]; if (id >= 0 && e[id] === 0) { pick = id; break; } }
        }
        if (pick < 0) for (let k = 0; k < K && pick < 0; k++) if (KIND[k]) for (let d = 0; d < 4; d++) { const id = ES[4 * k + d]; if (id >= 0 && e[id] === 0) { pick = id; break; } }
        if (pick < 0) pick = e.indexOf(0);
        if (pick < 0) return false;
        for (const v of [1, 2]) {
          const f = e.slice();
          f[pick] = v;
          mark(pick);
          if (rec(f)) return true;
        }
        return false;
      };
      markAll();
      rec(new Int8Array(E));
      fail(); // 마디 한도에서 멈췄으면 줄에 남은 칸을 비운다
      PZ.solverNodes = nodes;
      return nodes > budget ? -1 : found;
    }
    // 찍지 않고 추론만으로 정해지지 않는 변의 수 (모순이면 -1)
    function undecided() {
      const e = new Int8Array(E);
      markAll();
      if (!propagate(e)) return -1;
      while (noEarlyClose(e)) if (!propagate(e)) return -1;
      let k = 0;
      for (const v of e) if (!v) k++;
      return k;
    }
    return { count, undecided };
  }
  const solveCount = (p, limit = 2, budget = 3e4, sols) => makeSolver(p).count(limit, budget, sols);

  // ---------- 생성기 ----------
  // 칸 중심을 꼭짓점으로 보면, 그 사이 (h-1)×(w-1)개의 네모를 이어 붙인 덩어리의 둘레가 고리가 된다.
  // 덩어리가 이어져 있고, 구멍이 없고, 대각선으로만 닿는 곳이 없으면 둘레는 하나의 단순한 고리다.
  function shapeOk(F) {
    const fh = F.length, fw = F[0].length;
    const inF = (i, j) => i >= 0 && i < fh && j >= 0 && j < fw && F[i][j] === 1;
    for (let i = -1; i < fh; i++)
      for (let j = -1; j < fw; j++) {
        const a = inF(i, j), b = inF(i, j + 1), c = inF(i + 1, j), d = inF(i + 1, j + 1);
        if ((a && d && !b && !c) || (b && c && !a && !d)) return false;
      }
    if (!PZ.connected(fh, fw, (i, j) => F[i][j] === 1)) return false;
    // 빈 네모는 모두 바깥과 이어져야 한다 (구멍 없음): 판 둘레에 빈 테두리를 붙여 확인
    return PZ.connected(fh + 2, fw + 2, (i, j) => !inF(i - 1, j - 1));
  }

  function loopOf(F, h, w) {
    const fh = h - 1, fw = w - 1, ed = edges(h, w), on = new Uint8Array(ed.E);
    const inF = (i, j) => i >= 0 && i < fh && j >= 0 && j < fw && F[i][j] === 1;
    for (let i = 0; i < fh; i++)
      for (let j = 0; j < fw; j++) {
        if (!F[i][j]) continue;
        if (!inF(i - 1, j)) on[ed.at(i, j, 1)] = 1;
        if (!inF(i + 1, j)) on[ed.at(i + 1, j, 1)] = 1;
        if (!inF(i, j - 1)) on[ed.at(i, j, 2)] = 1;
        if (!inF(i, j + 1)) on[ed.at(i, j + 1, 2)] = 1;
      }
    return on;
  }

  // 가지처럼 뻗는 덩어리: 몇 군데를 뽑아 이미 채운 이웃이 가장 적은 곳에 붙인다 (고리가 많이 꺾이게)
  function growShape(fh, fw, r, frac) {
    const F = PZ.grid(fh, fw, 0);
    F[PZ.randInt(r, fh)][PZ.randInt(r, fw)] = 1;
    const nbrs = (i, j) => PZ.DIRS.filter(([di, dj]) => F[i + di] && F[i + di][j + dj] === 1).length;
    let size = 1;
    const target = Math.round(fh * fw * frac);
    for (let t = 0; t < fh * fw * 40 && size < target; t++) {
      let i = -1, j = -1, best = 9;
      for (let k = 0; k < 6; k++) {
        const a = PZ.randInt(r, fh), b = PZ.randInt(r, fw), m = nbrs(a, b);
        if (!F[a][b] && m > 0 && m < best) { i = a; j = b; best = m; }
      }
      if (i < 0) continue;
      F[i][j] = 1;
      if (shapeOk(F)) size++;
      else F[i][j] = 0;
    }
    return F;
  }

  // 둘레의 네모 하나를 넣거나 빼 본다 (고리가 단순한 채로)
  function nudge(F, r) {
    const fh = F.length, fw = F[0].length;
    for (let t = 0; t < 50; t++) {
      const i = PZ.randInt(r, fh), j = PZ.randInt(r, fw);
      const edge = PZ.DIRS.some(([di, dj]) => (F[i + di] ? F[i + di][j + dj] : 0) !== F[i][j]);
      if (!edge) continue;
      const G2 = F.map((row) => row.slice());
      G2[i][j] ^= 1;
      if (shapeOk(G2)) return G2;
    }
    return null;
  }

  // 고리에서 진주가 될 수 있는 칸을 모두 찾는다
  function pearlsFor(h, w, on) {
    const ed = edges(h, w), isOn = (id) => id >= 0 && on[id] === 1;
    const deg = loopInfo(h, w, ed, isOn).deg;
    const turns = (r, c) => deg[r][c] === 2 && !straight(ed, isOn, r, c);
    const pearls = PZ.grid(h, w, 0);
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        if (deg[r][c] !== 2) continue;
        if (turns(r, c)) {
          const legsStraight = [0, 1, 2, 3].filter((d) => isOn(ed.at(r, c, d))).every((d) => { const [a, b] = ed.step(r, c, d); return isOn(ed.at(a, b, d)); });
          if (legsStraight) pearls[r][c] = 2;
        } else {
          const axis = isOn(ed.at(r, c, 1)) ? 1 : 0;
          const [a1, b1] = ed.step(r, c, axis), [a2, b2] = ed.step(r, c, axis + 2);
          if (turns(a1, b1) || turns(a2, b2)) pearls[r][c] = 1;
        }
      }
    return pearls;
  }

  const DIFF = { easy: { n: 6, keep: 0.44 }, normal: { n: 8, keep: 0.3 }, hard: { n: 10, keep: 0.2 } };

  function generate(diff, r) {
    const { n, keep } = DIFF[diff];
    const puzzleOf = (F) => ({ h: n, w: n, pearls: pearlsFor(n, n, loopOf(F, n, n)) });
    // 추론만으로 정해지지 않는 변이 줄어들도록 고리를 조금씩 바꾼다. 적어지면 답이 하나인지 본다
    const score = (F) => makeSolver(puzzleOf(F)).undecided();
    for (;;) {
      let F = growShape(n - 1, n - 1, r, 0.4 + r() * 0.2), sc = score(F), unique = false;
      for (let step = 0; step < 600 && !unique; step++) {
        if (sc >= 0 && sc <= n * 2) unique = isUnique(puzzleOf(F), 2, 3e4);
        if (unique) break;
        const F2 = nudge(F, r);
        if (!F2) continue;
        const s2 = score(F2);
        if (s2 < 0) continue;
        if (sc < 0 || s2 <= sc) { F = F2; sc = s2; }
      }
      if (!unique) continue;
      const p = puzzleOf(F), pearls = p.pearls;
      const spots = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (pearls[i][j]) spots.push(i * n + j);
      // 흰 진주부터 지워 본다 (검은 진주가 더 남아 덜 단조롭게)
      const order = PZ.shuffle(r, spots).sort((x, y) => pearls[(x / n) | 0][x % n] - pearls[(y / n) | 0][y % n]);
      // 진주를 지울 때 답이 하나인지 볼 때마다 많게는 0.4초씩 들어, 판에 따라 수십 번 겹치면 10초를 넘겼다.
      // 한 번에 6천 마디, 모두 합쳐 3만 마디까지만 본다 (시간이 아니라 마디로 세어 같은 번호면 같은 판)
      let spent = 0;
      PZ.removeClues(order, {
        get: (k) => pearls[(k / n) | 0][k % n],
        set: (k, v) => (pearls[(k / n) | 0][k % n] = v),
        unique: () => {
          // 어림(PZ.guess)으로는 마디를 덜 세므로 이 한도에 걸리지 않는다: 잴 때 걸리면 그 씨앗은 고르지 않는다
          if (spent > 3e4) { if (PZ.record) PZ.misses++; return false; }
          const ok = isUnique(p, 2, 6e3);
          spent += PZ.solverNodes;
          return ok;
        },
        limit: spots.length - Math.ceil(spots.length * keep),
      });
      return p;
    }
  }

  // ---------- 규칙 검사 ----------
  function evaluate(p, on) {
    const { h, w, pearls } = p, ed = edges(h, w);
    const isOn = (id) => id >= 0 && on[id] === 1;
    const info = loopInfo(h, w, ed, isOn), deg = info.deg;
    const bad = PZ.grid(h, w, false);
    let errors = 0, left = 0;
    const turns = (r, c) => deg[r][c] === 2 && !straight(ed, isOn, r, c);
    const goesStraight = (r, c) => deg[r][c] === 2 && straight(ed, isOn, r, c);
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        if (deg[r][c] > 2) { bad[r][c] = true; errors++; continue; }
        const kind = pearls[r][c];
        if (!kind) continue;
        let ok = false, wrong = false;
        if (kind === 2) {
          const legs = [0, 1, 2, 3].filter((d) => isOn(ed.at(r, c, d)));
          const legOk = (d) => { const [a, b] = ed.step(r, c, d); return isOn(ed.at(a, b, d)); };
          const legWrong = (d) => { const [a, b] = ed.step(r, c, d); return deg[a][b] === 2 && !legOk(d); };
          wrong = goesStraight(r, c) || legs.some(legWrong);
          ok = turns(r, c) && legs.every(legOk);
        } else {
          if (turns(r, c)) wrong = true;
          else if (goesStraight(r, c)) {
            const axis = isOn(ed.at(r, c, 1)) ? 1 : 0;
            const [a1, b1] = ed.step(r, c, axis), [a2, b2] = ed.step(r, c, axis + 2);
            ok = turns(a1, b1) || turns(a2, b2);
            wrong = goesStraight(a1, b1) && goesStraight(a2, b2);
          }
        }
        if (wrong) { bad[r][c] = true; errors++; }
        if (!ok) left++;
      }
    const loopDone = info.single && info.total > 0;
    return { bad, deg, errors, left, loopDone, done: !errors && !left && loopDone };
  }

  // ---------- 화면 ----------
  function mount(root, p, api) {
    const { h, w } = p, S = 10, M = 1, ed = edges(h, w);
    const board = PZ.board(root, { rows: h, cols: w, cell: S, pad: M }), { svg } = board;
    let on = new Uint8Array(ed.E);
    let prev = null, pen = false, tip = -1, trail = [];
    // 칸에 이어진 선 수
    const deg = ([r, c]) => [0, 1, 2, 3].filter((k) => { const e = ed.at(r, c, k); return e >= 0 && on[e]; }).length;
    PZ.dragCells(board, {
      // 빈 칸이나 선 끝에서 시작하면 펜: 선 끝을 끌고 다니며 새 칸으로 가면 늘이고, 지나온 선으로 되돌아가면 줄인다.
      // 선 가운데(선이 둘인 칸)에서 시작하면 지우개: 지나는 선을 지우기만 하고, 방금 지운 곳으로 되짚어 오면 되살린다
      down: (c) => { prev = c; pen = deg(c) < 2; tip = c[0] * w + c[1]; trail = []; },
      over: (c) => {
        const dr = c[0] - prev[0], dc = c[1] - prev[1];
        const d = PZ.DIRS.findIndex(([y, x]) => y === dr && x === dc);
        if (d >= 0) {
          const id = ed.at(prev[0], prev[1], d);
          if (pen) {
            // 선 끝(선이 하나인 칸)에서 그 선을 따라가면 줄이고, 빈 곳으로 가면 늘인다. 갈래(선 셋)는 만들지 않는다.
            // 막혀서 펜이 남아 있는 칸(tip)을 벗어나 지나간 곳에는 긋지 않는다 (그 칸으로 돌아오면 다시 이어 간다)
            const ok = prev[0] * w + prev[1] === tip;
            if (ok && on[id] && deg(prev) === 1) { on[id] = 0; tip = c[0] * w + c[1]; draw(); }
            else if (ok && !on[id] && deg(prev) < 2 && deg(c) < 2) { on[id] = 1; tip = c[0] * w + c[1]; draw(); }
          } else if (trail.at(-1) === id) { on[id] = 1; trail.pop(); draw(); }
          else if (on[id]) { on[id] = 0; trail.push(id); draw(); }
        }
        prev = c;
      },
      up: (moved) => { if (moved) api.changed(); },
    });
    PZ.stepPad(board, api.pad, '긋기');
    const cx = (c) => M + c * S + S / 2, cy = (r) => M + r * S + S / 2;
    const SIDES = ['위', '오른쪽', '아래', '왼쪽'];
    board.describe = ([r, c]) => {
      const k = p.pearls[r][c], ds = SIDES.filter((_, d) => { const id = ed.at(r, c, d); return id >= 0 && on[id]; });
      return (k ? (k === 2 ? '검은 진주, ' : '흰 진주, ') : '') + (ds.length ? '선 ' + ds.join('·') : '선 없음');
    };
    function draw() {
      board.clear();
      const ev = evaluate(p, on);
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: 'cell' }, svg);
      // 진주 → 선 → 선 끝 손잡이 순서로 그려 선이 진주 위에 보이게
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          const k = p.pearls[r][c];
          // 틀린 진주는 테두리가 굵어지는(.7 → 1.1) 만큼 반지름을 줄여 바깥 둘레가 그대로
          if (k) PZ.el('circle', { cx: cx(c), cy: cy(r), r: S * 0.3 - (ev.bad[r][c] ? 0.2 : 0), class: 'pearl ' + (k === 2 ? 'black' : 'white') + (ev.bad[r][c] ? ' err' : '') }, svg);
        }
      // 진주 안을 지나는 선 밑에만 판 바탕색 받침(.mhalo)을 깔아, 선이 진주 테두리·검은 진주와 맞닿지 않게 한다
      // (진주 밖까지 깔면 칸 선이 끊겨 보인다)
      // 받침은 진주마다 한 줄(들어오는 다리 끝 → 가운데 → 나가는 다리 끝)로 그려, 꺾이는 곳도 끊기지 않고 선을 따라 둥글게 이어진다
      const reach = S * 0.3 + 0.6;
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          const k = p.pearls[r][c];
          if (!k) continue;
          // 흰 진주도 검은 진주처럼 받침을 테두리 바깥까지 깔아, 선이 지나는 자리에서 테두리를 깔끔히 끊는다
          const len = reach;
          const legs = [0, 1, 2, 3].filter((d) => { const id = ed.at(r, c, d); return id >= 0 && on[id]; });
          if (!legs.length) continue;
          const pt = (d) => `${cx(c) + PZ.DIRS[d][1] * len} ${cy(r) + PZ.DIRS[d][0] * len}`;
          const mid = `${cx(c)} ${cy(r)}`;
          const d = `M${pt(legs[0])} L${mid}` + (legs[1] !== undefined ? ` L${pt(legs[1])}` : '') + legs.slice(2).map((l) => ` M${mid} L${pt(l)}`).join('');
          PZ.el('path', { d, class: 'mhalo' }, svg);
        }
      // 진주 위의 끊긴 끝 고리도 받침을 둘러, 밝게 칠한 흰 진주(어두운 화면) 위에서 고리가 묻히지 않게 한다
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++)
          if (ev.deg[r][c] === 1 && p.pearls[r][c]) PZ.el('circle', { cx: cx(c), cy: cy(r), r: S * 0.13 + 0.4 + 0.4, class: 'mendhalo' }, svg);
      // 선은 한 path로 그린다: 칸마다 따로 그리면 둥근 끝이 겹치는 칸 가운데마다 가장자리가 살짝 볼록하게 보인다
      let line = '';
      for (let id = 0; id < ed.E; id++) {
        if (!on[id]) continue;
        const [[r1, c1], [r2, c2]] = ed.ends(id);
        line += `M${cx(c1)} ${cy(r1)} L${cx(c2)} ${cy(r2)} `;
      }
      if (line) PZ.el('path', { d: line, class: 'mline' + (ev.loopDone ? ' mdone' : '') }, svg);
      // 틀린 진주는 빨간 테두리만 선 위에 한 번 더 그려, 선이 지나가도 틀렸다는 표시가 가려지지 않게
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++)
          if (p.pearls[r][c] && ev.bad[r][c]) PZ.el('circle', { cx: cx(c), cy: cy(r), r: S * 0.3 - 0.2, class: 'perr' }, svg);
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          // 진주 위의 끊긴 끝은 작게 그려, 둘레에 진주 색(흰·검은)이 보이게
          if (ev.deg[r][c] === 1) PZ.el('circle', { cx: cx(c), cy: cy(r), r: p.pearls[r][c] ? S * 0.13 : S * 0.2, class: 'mend' }, svg);
          else if (ev.deg[r][c] > 2) PZ.el('circle', { cx: cx(c), cy: cy(r), r: S * 0.14, class: 'mdot err' }, svg);
        }
      board.frame();
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => Array.from(on),
      load: (s) => { on = Uint8Array.from(s); prev = null; draw(); },
      reset: () => { on = new Uint8Array(ed.E); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, on);
        return {
          done: ev.done, errors: ev.errors, empty: ev.left, unit: '진주',
          note: !ev.left && !ev.errors && !ev.loopDone ? '선이 끊김 없는 고리 하나가 되어야 합니다.' : undefined,
        };
      },
    };
  }

  // 생성기의 답 수 세기 (미리 확인한 씨앗은 어림으로: PZ.counter)
  const isUnique = PZ.uniq((...a) => solveCount(...a));

  PZ.register({
    id: 'masyu',
    title: '진주 고리',
    goal: '모든 진주를 지나는 고리 하나를 그리십시오.',
    rules: [
      '고리는 칸 가운데를 가로·세로로 지나고, <b>엇갈리거나 갈라지지 않습니다</b>.',
      '<b>검은 진주</b>: 그 칸에서 <b>꺾이고</b>, 앞뒤 한 칸씩은 곧게 갑니다.',
      '<b>흰 진주</b>: 그 칸은 <b>곧게</b> 지나고, 바로 앞이나 뒤 칸에서 꺾입니다.',
    ],
    howto: [
      '칸에서 칸으로 끌어 선을 긋고, 되짚어 끌면 지웁니다.',
      '끌기 어려우면 칸을 누른 뒤 화살표 단추로 한 칸씩 긋습니다.',
      '고리가 완성되면 선 색이 바뀝니다.',
    ],
    diffs: { easy: '6×6', normal: '8×8', hard: '10×10' },
    generate, solveCount, evaluate, mount,
  });
})();
