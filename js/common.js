// 공통 도구: 난수, 섞기, 라틴 방진, SVG, 포인터 좌표
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = (G.PZ = G.PZ || /** @type {import('./types').PZNamespace} */ ({}));
  PZ.puzzles = [];

  // 퍼즐 모듈이 PZ.register에 넘기는 모양은 js/types.d.ts의 Puzzle (bun run typecheck가 확인)
  const REQUIRED = ['id', 'title', 'goal', 'rules', 'howto', 'diffs', 'generate', 'solveCount', 'evaluate', 'mount'];
  PZ.register = (p) => {
    const missing = REQUIRED.filter((k) => !(k in p));
    if (missing.length) throw new Error(`퍼즐 ${p.id || '?'}: ${missing.join(', ')} 없음`);
    PZ.puzzles.push(p);
  };

  // 스테이지 번호(1~BOARDS) → 생성기 씨앗. js/seeds/<id>.js의 표(tests/seeds.js가 고른 씨앗, 쉬운 것부터)가 있으면 그것을, 없으면 번호를 그대로 쓴다
  PZ.BOARDS = 999;
  // 표의 글자열 → 수 BOARDS개. 64진 글자를 6비트씩 이어 붙인 비트열을 수마다 같은 비트 수로 나눈다
  // (비트 수 = 글자 수×6 ÷ BOARDS 내림: 씨앗은 보통 12비트 = 두 글자, 맞는 판이 드문 단계만 더 넓다)
  const lists = {};
  PZ.unpack = (t) => {
    if (!lists[t]) {
      const B = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_', b = Math.floor((t.length * 6) / PZ.BOARDS), out = [];
      let acc = 0, have = 0, i = 0;
      for (let k = 0; k < PZ.BOARDS; k++) {
        while (have < b) { acc = acc * 64 + B.indexOf(t[i++]); have += 6; }
        have -= b;
        const d = 2 ** have, v = Math.floor(acc / d);
        acc -= v * d;
        out.push(v);
      }
      lists[t] = out;
    }
    return lists[t];
  };
  PZ.seedOf = (id, mode, n) => {
    const t = PZ.SEEDS && PZ.SEEDS[id] && PZ.SEEDS[id][mode];
    return t ? PZ.unpack(t)[(n - 1) % PZ.BOARDS] : n;
  };
  // 판마다 표에 적어 둔 작은 값(씨앗과 같은 비트열): 만드는 데 오래 걸리는 값 하나를 미리 재어 둔 것 (블록 밀기 어려움의 가장 적은 수 등).
  // 퍼즐의 hint(문제)가 그 값을 주고, 생성기는 어림으로 만들 때(PZ.guess) PZ.hint를 그대로 쓴다
  PZ.hintOf = (id, mode, n) => {
    const t = PZ.HINTS && PZ.HINTS[id] && PZ.HINTS[id][mode];
    return t ? PZ.unpack(t)[(n - 1) % PZ.BOARDS] : undefined;
  };
  // 스테이지를 만들 재료: 씨앗, 표의 값, 표에서 온 것인지 (표의 씨앗만 어림으로 만든다)
  PZ.stage = (id, mode, n) => ({ seed: PZ.seedOf(id, mode, n), hint: PZ.hintOf(id, mode, n), table: !!(PZ.SEEDS && PZ.SEEDS[id] && PZ.SEEDS[id][mode]) });
  // 앱이 스테이지를 만든다: 표의 씨앗이면 어림(PZ.guess)과 표의 값(PZ.hint)을 켜고
  PZ.build = (p, mode, st) => {
    PZ.guess = st.table; PZ.hint = st.table ? st.hint : undefined;
    try { return p.generate(mode, PZ.rng(st.seed)); } finally { PZ.guess = false; PZ.hint = undefined; }
  };
  PZ.rng = (seed) => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  PZ.randInt = (r, n) => Math.floor(r() * n);
  PZ.shuffle = (r, a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  PZ.range = (n, from = 0) => Array.from({ length: n }, (_, i) => i + from);
  PZ.grid = (h, w, v) => Array.from({ length: h }, () => Array(w).fill(v));
  PZ.clone = (o) => structuredClone(o);
  PZ.DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  // 칸 번호(r*w+c)마다 offsets 쪽 이웃 칸 번호들. keepOff면 판 밖도 -1로 남겨 방향 순서를 지킨다
  PZ.neighbours = (h, w, offsets = PZ.DIRS, keepOff = false) => PZ.range(h * w).map((c) => {
    const out = [];
    for (const [dy, dx] of offsets) {
      const r = ((c / w) | 0) + dy, k = (c % w) + dx;
      if (r >= 0 && r < h && k >= 0 && k < w) out.push(r * w + k);
      else if (keepOff) out.push(-1);
    }
    return out;
  });
  // 폭 w인 판에서 칸 번호 a·b가 상하좌우로 붙어 있는지
  PZ.adjacent = (w) => (a, b) => Math.abs(((a / w) | 0) - ((b / w) | 0)) + Math.abs((a % w) - (b % w)) === 1;
  PZ.popcount = (x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; };

  // inside(r,c)가 참인 칸들이 상하좌우로 모두 이어져 있는지 (칸이 하나도 없으면 false)
  PZ.connected = (h, w, inside) => {
    let total = 0, start = null;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (inside(r, c)) { total++; if (!start) start = [r, c]; }
    if (!start) return false;
    const seen = new Uint8Array(h * w), st = [start];
    seen[start[0] * w + start[1]] = 1;
    let reached = 1;
    while (st.length) {
      const [y, x] = st.pop();
      for (const [dy, dx] of PZ.DIRS) {
        const a = y + dy, b = x + dx;
        if (a < 0 || a >= h || b < 0 || b >= w || seen[a * w + b] || !inside(a, b)) continue;
        seen[a * w + b] = 1; reached++; st.push([a, b]);
      }
    }
    return reached === total;
  };

  // 생성기 공통 단계: keys 순서대로 단서를 하나씩 지워 보고, 답이 하나뿐이면 그대로 두고 아니면 되돌린다.
  // limit개를 지우면 멈춘다. 지운 개수를 돌려준다.
  PZ.removeClues = (keys, { get, set, unique, limit = Infinity }) => {
    let removed = 0;
    for (const k of keys) {
      if (removed >= limit) break;
      const old = get(k);
      set(k, 0);
      if (unique()) removed++;
      else set(k, old);
    }
    return removed;
  };
  // 격자 칸 단서용: 칸 번호(r*w+c)를 무작위 순서로, 적어도 keep 비율은 남긴다
  PZ.removeGridClues = (r, grid, unique, keep = 0) => {
    const h = grid.length, w = grid[0].length;
    return PZ.removeClues(PZ.shuffle(r, PZ.range(h * w)), {
      get: (c) => grid[(c / w) | 0][c % w],
      set: (c, v) => (grid[(c / w) | 0][c % w] = v),
      unique,
      limit: h * w - Math.ceil(h * w * keep),
    });
  };

  // 무작위 라틴 방진 (각 행·열에 1..n 한 번씩)
  // ---------- 라틴 방진 꼴 퍼즐의 답 수 세기 (빌딩 세우기·부등호) ----------
  // 줄(가로 n개, 세로 n개)마다 1..n의 순열 가운데 단서에 맞는 것만 들고, 칸마다 남은 순열이 놓는 수로 후보를 좁히기를
  // 더 바뀌지 않을 때까지 되풀이한다. 그래도 남으면 순열이 가장 적게 남은 줄을 하나씩 정해 본다.
  // fits(가로인지, 줄 번호, 순열): 그 줄의 단서에 맞는지 (가로는 왼쪽부터, 세로는 위부터)
  // keyOf(가로인지, 줄 번호): 그 줄 단서를 나타내는 글자. 같은 단서의 줄은 맞는 순열 목록을 한 번만 구해 둔다
  // givens[r][c]: 주어진 수 (0이면 없음). 마디 = 정해 보기 수. budget을 넘으면 -1
  const permsOf = (n) => {
    const out = [], a = PZ.range(n, 1);
    const rec = (k) => {
      if (k === n) { out.push(...a); return; }
      for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; rec(k + 1); [a[k], a[i]] = [a[i], a[k]]; }
    };
    rec(0);
    return Uint8Array.from(out);
  };
  const permCache = {}, lineCache = new Map();
  PZ.latinCount = (n, fits, keyOf, givens, limit = 2, budget = 2e6) => {
    const P = (permCache[n] ||= permsOf(n)), F = P.length / n, N = n * n;
    const cells = [];
    for (let i = 0; i < n; i++) cells.push(PZ.range(n).map((t) => i * n + t));
    for (let i = 0; i < n; i++) cells.push(PZ.range(n).map((t) => t * n + i));
    const dom0 = new Int32Array(N).fill(((1 << n) - 1) << 1);
    if (givens) for (let k = 0; k < N; k++) { const v = givens[(k / n) | 0][k % n]; if (v) dom0[k] = 1 << v; }
    const alive0 = cells.map((cs, L) => {
      const key = n + '|' + keyOf(L < n, L % n);
      let list = lineCache.get(key);
      if (!list) {
        const fit = [];
        for (let f = 0; f < F; f++) if (fits(L < n, L % n, P.subarray(f * n, f * n + n))) fit.push(f);
        lineCache.set(key, (list = fit));
      }
      const keep = [];
      for (const f of list) {
        let t = 0;
        while (t < n && dom0[cs[t]] & (1 << P[f * n + t])) t++;
        if (t === n) keep.push(f);
      }
      return keep;
    });
    let count = 0, nodes = 0;
    const uni = new Int32Array(n);
    const solve = (dom, alive) => {
      if (++nodes > budget) return true;
      for (let changed = true; changed;) {
        changed = false;
        for (let L = 0; L < 2 * n; L++) {
          const cs = cells[L], a = alive[L], keep = [];
          uni.fill(0);
          for (let i = 0; i < a.length; i++) {
            const o = a[i] * n;
            let t = 0;
            while (t < n && dom[cs[t]] & (1 << P[o + t])) t++;
            if (t < n) continue;
            keep.push(a[i]);
            for (t = 0; t < n; t++) uni[t] |= 1 << P[o + t];
          }
          if (!keep.length) return false;
          if (keep.length !== a.length) alive[L] = keep;
          for (let t = 0; t < n; t++) { const d = dom[cs[t]] & uni[t]; if (d !== dom[cs[t]]) { dom[cs[t]] = d; changed = true; } }
        }
      }
      let best = -1;
      for (let L = 0; L < 2 * n; L++) if (alive[L].length > 1 && (best < 0 || alive[L].length < alive[best].length)) best = L;
      if (best < 0) { count++; return count >= limit; }
      const cs = cells[best];
      for (const f of alive[best]) {
        const d2 = dom.slice(), a2 = alive.slice();
        for (let t = 0; t < n; t++) d2[cs[t]] = 1 << P[f * n + t];
        a2[best] = [f];
        if (solve(d2, a2)) return true;
      }
      return false;
    };
    solve(dom0, alive0);
    return nodes > budget ? -1 : count;
  };
  PZ.latin = (n, r) => {
    const g = PZ.grid(n, n, 0);
    const rec = (k) => {
      if (k === n * n) return true;
      const i = (k / n) | 0, j = k % n;
      for (const v of PZ.shuffle(r, PZ.range(n, 1))) {
        let ok = true;
        for (let t = 0; t < j && ok; t++) if (g[i][t] === v) ok = false;
        for (let t = 0; t < i && ok; t++) if (g[t][j] === v) ok = false;
        if (!ok) continue;
        g[i][j] = v;
        if (rec(k + 1)) return true;
      }
      g[i][j] = 0;
      return false;
    };
    rec(0);
    return g;
  };

  // 격자 위 무작위 해밀턴 경로 (backbite). 칸 번호 = r*w+c
  PZ.hamPath = (h, w, r) => {
    // 길과 칸마다 길 위 자리(idx)를 형식 배열에 두고, 뒤집을 때 바뀌는 부분만 제자리에서 고친다
    const N = h * w, path = new Int32Array(N), idx = new Int32Array(N);
    let k = 0;
    for (let i = 0; i < h; i++)
      for (let j = 0; j < w; j++) path[k++] = i * w + (i % 2 ? w - 1 - j : j);
    for (let i = 0; i < N; i++) idx[path[i]] = i;
    const flip = (a, b) => { // path[a..b]를 뒤집는다
      for (; a < b; a++, b--) { const x = path[a], y = path[b]; path[a] = y; path[b] = x; idx[y] = a; idx[x] = b; }
    };
    const iters = h * w * 60, cands = [];
    for (let it = 0; it < iters; it++) {
      if (r() < 0.5) flip(0, N - 1);
      // 끝 칸의 이웃 (위·아래·왼쪽·오른쪽 차례) 가운데 바로 앞 칸이 아닌 것으로 끝을 잇고, 그 뒤를 뒤집는다 (backbite)
      const L = N - 1, end = path[L], prev = path[L - 1], y = (end / w) | 0, x = end % w;
      cands.length = 0;
      if (y > 0 && end - w !== prev) cands.push(end - w);
      if (y < h - 1 && end + w !== prev) cands.push(end + w);
      if (x > 0 && end - 1 !== prev) cands.push(end - 1);
      if (x < w - 1 && end + 1 !== prev) cands.push(end + 1);
      if (!cands.length) continue;
      flip(idx[cands[PZ.randInt(r, cands.length)]] + 1, L);
    }
    return Array.from(path);
  };

  // 두 칸 사이를 곧게 지나는 칸들 (끝 칸 포함, 시작 칸 제외). 빨리 끌어 건너뛴 칸을 채울 때 씀
  PZ.cellsBetween = ([r1, c1], [r2, c2]) => {
    const k = Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1)), out = [];
    for (let t = 1; t <= k; t++) out.push([Math.round(r1 + ((r2 - r1) * t) / k), Math.round(c1 + ((c2 - c1) * t) / k)]);
    return out;
  };

  // 풀이기가 마지막으로 쓴 마디 수 (풀이기마다 끝에 적는다). 판을 고를 때 난이도 눈금으로 쓴다
  PZ.solverNodes = 0;
  // ---------- 생성기의 답 수 세기: 미리 확인한 씨앗은 어림으로 ----------
  // 생성기는 답 수를 PZ.counter(solveCount)로 센다. 보통은 끝까지 센다.
  // PZ.guess를 켜면(앱이 js/seeds/ 표의 씨앗으로 만들 때) 마디를 PZ.GUESS개까지만 보고, 그 안에 끝나지 않으면 "답 하나"로 어림한다.
  // 판을 만드는 데 드는 시간은 대부분 답이 하나뿐임을 끝까지 확인하는 데 들기 때문이다.
  // PZ.record를 켜면(tests/seeds.js가 씨앗을 잴 때) 두 방식을 모두 돌려 하나라도 다르면 PZ.misses를 늘리고, 끝까지 센 값을 쓴다.
  // 표에는 어긋남이 한 번도 없던 씨앗만 고르므로, 앱이 어림으로 만든 판은 끝까지 세어 만든 판과 똑같다 (답이 하나뿐)
  PZ.guess = false;
  PZ.hint = undefined;
  PZ.record = false;
  PZ.misses = 0;
  PZ.GUESS = 1e4;
  const blank = (x) => (Array.isArray(x) ? [] : x && typeof x === 'object' ? {} : x);
  // guess: 이 퍼즐의 어림 마디 수, fallback: 마디가 모자라 못 끝냈을 때 어림하는 답 수, view: 어긋났는지 볼 때 쓰는 값
  PZ.counter = (solve, { guess = PZ.GUESS, fallback = 1, view = (c) => c } = {}) => (p, limit, budget, ...out) => {
    const small = budget === undefined ? guess : Math.min(budget, guess);
    if (PZ.guess) { const c = solve(p, limit, small, ...out); return c < 0 ? fallback : c; }
    if (!PZ.record) return solve(p, limit, budget, ...out);
    const g = solve(p, limit, small, ...out.map(blank));
    const c = solve(p, limit, budget, ...out);
    if (view(g < 0 ? fallback : g) !== view(c)) PZ.misses++;
    return c;
  };
  // 답이 하나뿐인지만 묻는 곳: 못 끝냈을 때 어림하는 답(fallback)은 퍼즐마다 맞는 쪽으로 (단서 빼기는 대개 '아니다')
  PZ.uniq = (solve, { guess, fallback = true } = {}) => {
    const f = PZ.counter(solve, { guess, fallback: fallback ? 1 : 2, view: (c) => c === 1 });
    return (p, limit, budget) => f(p, limit, budget) === 1;
  };
  PZ.nodesOf = (solveCount, p, budget = 2e5) => (solveCount(p, 2, budget) < 0 ? budget : PZ.solverNodes);

  // 난이도 띠에 맞는 판 고르기 (생성기용): make()가 만든 판을 score(판)로 재어 [lo, hi] 안이면 바로 쓰고,
  // tries번 안에 못 찾으면 띠에 가장 가까웠던 판을 쓴다. make()가 null이면 그 시도는 건너뛴다
  PZ.banded = (tries, make, score, [lo, hi]) => {
    let best = null, gap = Infinity;
    for (let t = 0; t < tries; t++) {
      const p = make();
      if (!p) continue;
      const s = score(p);
      if (s >= lo && s <= hi) return p;
      const g = s < lo ? lo - s : s - hi;
      if (g < gap) { gap = g; best = p; }
    }
    return best || make();
  };

  // ---------- 화면 도구 ----------
  const NS = 'http://www.w3.org/2000/svg';
  PZ.el = (tag, attrs, parent, text) => {
    const redraw = parent && /** @type {any} */ (parent).pzRedraw; // PZ.redraw
    if (redraw) return redraw(tag, attrs, text);
    const svgTags = PZ.svgTags;
    const e = svgTags.has(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
    // style은 속성 문자열 대신 CSSOM으로 넣는다 (style-src 'self' 보안 정책에서도 동작)
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) { if (k === 'style') e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); }
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  // 바뀐 것만 다시 그리기. 퍼즐은 판을 지우고(clear) 처음부터 다 그리듯 적지만, 지난번과 똑같은 요소는 새로 만들지 않고 그대로 둔다.
  // 다 지우고 다시 만들면 칸 하나만 바뀌어도 브라우저가 판 전체의 모양·배치·화소 맞추기를 다시 해, 느린 휴대폰이 멈칫하고 배터리를 쓴다.
  // 그래서 clear로 그리는 퍼즐은 svg에 그린 요소를 쥐고 있다가 고치지 않는다 (묶음 g는 안이 바뀌므로 늘 새로 만든다)
  PZ.redraw = (svg) => {
    let shown = []; // [요소, 이름, 속성, 글]: 지금 판에 있는 것, 그린 차례대로
    const keyOf = (tag, attrs, text) => tag + JSON.stringify(attrs) + text;
    let next = null, old = new Map();
    const flush = () => {
      if (!next) return;
      svg.pzRedraw = null;
      for (const list of old.values()) for (const e of list) e.remove();
      const ours = new Set(next.map(([e]) => e));
      // 그대로 둔 것은 건드리지 않고 새것만 제자리에 끼운다. 오류 밑줄·커서처럼 따로 붙은 것은 건너뛴다
      let at = svg.firstChild;
      for (const [e] of next) {
        while (at && !ours.has(at)) at = at.nextSibling;
        if (e === at) at = at.nextSibling; else svg.insertBefore(e, at);
      }
      shown = next; next = null; old = new Map();
    };
    const clear = () => {
      flush();
      // 내용을 글로 적는 일은 다시 그릴 때로 미룬다: 처음 여는 판에서는 견줄 것이 없다
      for (const [e, ...was] of shown) { const key = keyOf(...was), l = old.get(key); if (l) l.push(e); else old.set(key, [e]); }
      const first = !shown.length;
      next = [];
      svg.pzRedraw = (tag, attrs, text) => {
        const same = tag !== 'g' && old.size && old.get(keyOf(tag, attrs, text));
        const e = same && same.length ? same.shift() : PZ.el(tag, attrs, null, text);
        next.push([e, tag, attrs, text]);
        if (first) svg.appendChild(e);
        return e;
      };
      queueMicrotask(flush); // 다 그린 다음, 화면에 나오기 전에
    };
    return { clear, flush };
  };

  PZ.svgTags = new Set(['svg', 'g', 'rect', 'line', 'circle', 'text', 'path', 'polyline', 'polygon']);

  // 이벤트의 SVG 좌표
  PZ.svgPoint = (svg, ev) => {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    const m = svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  };

  // 선명하게 그리기 (고해상도 화면 포함): 판을 칸 하나가 기기 화소 정수 개가 되는 크기로 맞추고,
  // 칸 경계가 화소 경계에 오게 viewBox를 조금 민 뒤, 그릴 때마다 곧은 선·네모의 굵기를 화소 정수 개로,
  // 위치를 화소 격자에 맞춘다 (굵기가 홀수 화소면 화소 가운데, 짝수면 경계). 퍼즐 그리기 코드는 그대로 둔다.
  // 둥근 것·비스듬한 선·돌린 묶음 안의 것은 손대지 않는다 (어차피 부드럽게 그려지는 모양)
  /** 판을 화면과 다른 배율로 비추는 테마(js/theme/c64.js)가 켜져 있으면 그 테마가 둔다. box: 그 화면의 화소로 잰 자리(굴린 것과 상관없이), fit: 판의 배율이 정해질 때마다 부른다. half: 글자의 가운데를 화소 경계에서 얼마나 비켜야 글자가 화소에 맞는지
   * @type {{ box(el: Element): { left: number, top: number, width: number }, fit(svg: SVGElement, scale: number): void, half(text: Element): [number, number] } | null} */
  PZ.lens = null;
  /** 배치한 그대로의 높이(px) @param {HTMLElement} el */
  PZ.tallOf = (el) => (PZ.lens ? el.offsetHeight : el.getBoundingClientRect().height);
  const sharpness = () => (PZ.lens ? 1 : window.devicePixelRatio || 1);

  PZ.crisp = (svg, { W, H, step, left, top }) => {
    const orig = new WeakMap(), widths = new Map();
    let s = 0, baseX = 0, baseY = 0, vx = 0, vy = 0, VW = W, VH = H; // s: 단위당 기기 화소, base: 단위 0의 기기 화소 위치
    // 값이 그대로면 건드리지 않는다 (고칠 때마다 브라우저가 그 요소를 다시 계산한다)
    const put = (el, k, v) => { v = String(v); if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
    const thick = (el, v) => { if (el.style.strokeWidth !== v) el.style.strokeWidth = v; };
    const TR = /^translate\(\s*(-?[\d.]+(?:e-?\d+)?)(?:px)?\s*[, ]\s*(-?[\d.]+(?:e-?\d+)?)(?:px)?\s*\)$/;
    // 판까지 올라가며 평행 이동만 더한다. 돌리기·늘리기가 있으면 null
    // 묶음마다 한 번만 구한다 (shifts·chains는 한 차례 맞추는 동안만 쓴다: 조각이 많은 판에서 느린 휴대폰이 멈칫하지 않게)
    const shifts = new Map(), chains = new Map();
    const shift = (e) => {
      if (!e || e === svg) return [0, 0];
      if (shifts.has(e)) return shifts.get(e);
      const up = shift(e.parentNode);
      let r = up;
      if (up) for (const t of [e.getAttribute('transform'), e.hasAttribute('style') && e.style.transform]) {
        if (!t || t === 'none') continue;
        const m = TR.exec(t.trim());
        if (!m) { r = null; break; }
        r = [r[0] + +m[1], r[1] + +m[2]];
      }
      shifts.set(e, r);
      return r;
    };
    // 자기부터 판까지의 class와 태그
    const chain = (e) => {
      if (!e || e === svg) return '';
      if (!chains.has(e)) chains.set(e, (e.getAttribute('class') || '') + '/' + e.tagName + '|' + chain(e.parentNode));
      return chains.get(e);
    };
    // 원래 굵기(단위)와 선이 있는지. 같은 class 사슬이면 같으므로 기억해 둔다
    const strokeOf = (el) => {
      const key = chain(el);
      if (!widths.has(key)) {
        if (el.style.strokeWidth) el.style.strokeWidth = '';
        const cs = getComputedStyle(el), w = parseFloat(cs.strokeWidth) || 0;
        widths.set(key, cs.stroke && cs.stroke !== 'none' && w > 0 ? w : 0);
      }
      return widths.get(key);
    };
    // 단위 좌표 c (평행 이동 t) → 굵기 dw 화소 선이 화소에 딱 맞는 단위 좌표
    const fitAt = (c, t, base, dw) => {
      const P = base + (c + t) * s;
      const Q = dw % 2 ? Math.round(P - 0.5) + 0.5 : Math.round(P);
      return +((Q - base) / s - t).toFixed(4);
    };
    const snapText = (el) => { // 도트 글꼴은 글자도 화소에 맞춘다. 다른 테마의 글꼴은 원래 자리 그대로
      let o = orig.get(el);
      if (!PZ.lens && !o) return;
      if (!o) orig.set(el, (o = { x: el.getAttribute('x'), y: el.getAttribute('y') }));
      const t = PZ.lens && s && shift(el), [hx, hy] = t ? PZ.lens.half(el) : [0, 0], at = (v, by, base, h) => +((Math.round(base + (+v + by) * s - h) + h - base) / s - by).toFixed(4);
      if (o.x !== null) put(el, 'x', t ? at(o.x, t[0], baseX, hx) : o.x);
      if (o.y !== null) put(el, 'y', t ? at(o.y, t[1], baseY, hy) : o.y);
    };
    const snapEl = (el) => {
      const tag = el.tagName;
      if (tag === 'text') { if (el.isConnected) snapText(el); return; }
      // 같은 차례에 다시 그려 이미 빠진 것은 건너뛴다 (빠진 것은 계산된 스타일이 비어 굵기를 잘못 기억하게 된다)
      if ((tag !== 'rect' && tag !== 'line' && tag !== 'path' && tag !== 'polyline') || !el.isConnected) return;
      let o = orig.get(el);
      if (!o) {
        o = {};
        for (const k of { rect: ['x', 'y', 'width', 'height'], line: ['x1', 'y1', 'x2', 'y2'], path: ['d'], polyline: ['points'] }[tag]) o[k] = el.getAttribute(k);
        orig.set(el, o);
      }
      if (!fitEl(el, tag, o)) { // 맞출 수 없는 모양은 원래대로
        for (const k in o) if (o[k] !== null) put(el, k, o[k]);
        thick(el, '');
      }
    };
    /** @returns {boolean} 맞췄는지 */
    const fitEl = (el, tag, o) => {
      const num = (k) => parseFloat(o[k]);
      const t = shift(el);
      if (!t) return false;
      const w = strokeOf(el), dw = w ? Math.max(1, Math.round(w * s)) : 0;
      const X = (c, d = dw) => fitAt(c, t[0], baseX, d), Y = (c, d = dw) => fitAt(c, t[1], baseY, d);
      let pts = null;
      if (tag === 'rect') {
        const x = num('x') || 0, y = num('y') || 0, wd = num('width'), ht = num('height');
        if (!(wd > 0 && ht > 0)) return false;
        const x1 = X(x), x2 = X(x + wd), y1 = Y(y), y2 = Y(y + ht);
        if (x2 <= x1 || y2 <= y1) return false;
        put(el, 'x', x1); put(el, 'y', y1); put(el, 'width', +(x2 - x1).toFixed(4)); put(el, 'height', +(y2 - y1).toFixed(4));
      } else if (tag === 'line') {
        const x1 = num('x1'), y1 = num('y1'), x2 = num('x2'), y2 = num('y2');
        // 끝점도 같은 굵기 선의 가운데 자리에 둔다. 그래야 다른 선과 L·T자로 만날 때 끝 모양(square cap)이 그 선 바깥 경계에 딱 맞는다
        if (y1 === y2) { put(el, 'y1', Y(y1)); put(el, 'y2', Y(y1)); put(el, 'x1', X(x1)); put(el, 'x2', X(x2)); }
        else if (x1 === x2) { put(el, 'x1', X(x1)); put(el, 'x2', X(x1)); put(el, 'y1', Y(y1)); put(el, 'y2', Y(y2)); }
        else return false;
      } else if (tag === 'polyline') {
        pts = (o.points || '').trim().split(/[\s,]+/).map(Number);
        if (pts.length < 4 || pts.some(isNaN)) return false;
        for (let i = 2; i < pts.length; i += 2) if (pts[i] !== pts[i - 2] && pts[i + 1] !== pts[i - 1]) return false;
        const out = [];
        for (let i = 0; i < pts.length; i += 2) out.push(X(pts[i]) + ',' + Y(pts[i + 1]));
        put(el, 'points', out.join(' '));
      } else {
        // 절대 좌표 M·L·H·V·Z만 있고 모두 가로·세로인 경로
        const tok = (o.d || '').match(/[A-Za-z]|-?[\d.]+(?:e-?\d+)?/g);
        if (!tok) return false;
        const out = [];
        let i = 0, cx = 0, cy = 0, sx = 0, sy = 0;
        while (i < tok.length) {
          const cmd = tok[i++];
          if (cmd === 'Z') { out.push('Z'); cx = sx; cy = sy; continue; }
          if (cmd === 'H') { cx = +tok[i++]; out.push('H' + X(cx)); continue; }
          if (cmd === 'V') { cy = +tok[i++]; out.push('V' + Y(cy)); continue; }
          if (cmd !== 'M' && cmd !== 'L') return false;
          const nx = +tok[i++], ny = +tok[i++];
          if (isNaN(nx) || isNaN(ny)) return false;
          if (cmd === 'L' && nx !== cx && ny !== cy) return false;
          cx = nx; cy = ny;
          if (cmd === 'M') { sx = nx; sy = ny; }
          out.push(cmd + X(nx) + ',' + Y(ny));
        }
        put(el, 'd', out.join(''));
      }
      thick(el, dw ? String(+(dw / s).toFixed(4)) : '');
      return true;
    };
    // 점선(틀린 곳 표시: 길이 0 대시 + 간격)은 둘레를 같은 간격으로 나누어 이음매에서 점이 몰리거나 벌어지지 않게 한다
    const DOTTED = '.err, .errbox';
    const evenDots = (el) => {
      if (!el.matches(DOTTED) || typeof el.getTotalLength !== 'function') return;
      el.style.strokeDasharray = '';
      const d = getComputedStyle(el).strokeDasharray.split(/[\s,]+/).map(parseFloat);
      if (d.length !== 2 || d[0] !== 0 || !(d[1] > 0)) return;
      const L = el.getTotalLength();
      if (!(L > 0)) return;
      el.style.strokeDasharray = `0 ${+(L / Math.max(3, Math.round(L / d[1]))).toFixed(4)}`;
    };
    // 바뀐 것(과 그 안의 것)을 한 번에 맞춘다. 굵기를 먼저 다 읽고 나서 고친다: 번갈아 하면 그때마다 브라우저가 스타일을 다시 계산한다
    const SHAPES = 'rect,line,path,polyline,text';
    const snapAll = (nodes) => {
      const shapes = new Set(), dotted = new Set();
      for (const n of nodes) {
        if (n.nodeType !== 1 || !n.isConnected) continue;
        if (n.matches(SHAPES)) shapes.add(n);
        if (n.matches(DOTTED)) dotted.add(n);
        if (!n.firstChild) continue;
        for (const e of n.querySelectorAll(SHAPES)) shapes.add(e);
        for (const e of n.querySelectorAll(DOTTED)) dotted.add(e);
      }
      shifts.clear(); chains.clear();
      shapes.forEach(strokeOf);
      shapes.forEach(snapEl);
      shifts.clear(); chains.clear();
      dotted.forEach(evenDots);
    };
    // 판 상자 자체를 기기 화소 경계로 옮기고 (브라우저는 SVG 상자를 화소에 붙여 그리므로, 보고된 위치가
    // 화소 사이면 그린 위치와 어긋난다), 상자 안에서는 viewBox를 밀어 칸 경계를 화소 경계에 맞춘다
    let nudgeX = 0, nudgeY = 0, atX = NaN, atY = NaN;
    // 자리가 두 화소의 한가운데쯤이면 잴 때마다 반올림이 달라져 판이 1화소씩 떨린다: 거의 같은 자리면 앞서 고른 화소를 지킨다
    const settle = (v, was) => (Math.abs(v - was) < 0.6 ? was : Math.round(v));
    const align = () => {
      const dpr = sharpness(), r = PZ.lens ? PZ.lens.box(svg) : svg.getBoundingClientRect(), [rolledX, rolledY] = PZ.lens ? [0, 0] : [window.scrollX, window.scrollY];
      const ox0 = (r.left + rolledX - nudgeX) * dpr, oy0 = (r.top + rolledY - nudgeY) * dpr;
      const ox = atX = settle(ox0, atX), oy = atY = settle(oy0, atY);
      const nx = (ox - ox0) / dpr, ny = (oy - oy0) / dpr;
      if (Math.abs(nx - nudgeX) > 1e-3 || Math.abs(ny - nudgeY) > 1e-3) {
        nudgeX = nx; nudgeY = ny;
        svg.style.position = 'relative';
        svg.style.left = nx + 'px';
        svg.style.top = ny + 'px';
      }
      const fx = ((ox + left * s) % 1 + 1) % 1, fy = ((oy + top * s) % 1 + 1) % 1;
      const nvx = fx > 1e-3 && fx < 1 - 1e-3 ? fx / s : 0, nvy = fy > 1e-3 && fy < 1 - 1e-3 ? fy / s : 0;
      const changed = Math.abs(nvx - vx) > 1e-4 || Math.abs(nvy - vy) > 1e-4;
      vx = nvx; vy = nvy;
      baseX = ox - vx * s; baseY = oy - vy * s;
      if (changed) svg.setAttribute('viewBox', `${+vx.toFixed(4)} ${+vy.toFixed(4)} ${VW} ${VH}`);
      return changed;
    };
    let lastAvail = -1, lastDpr = 0, lastRoom = '';
    const fit = () => {
      if (!svg.isConnected) return stop();
      const dpr = sharpness();
      // 판이 놓일 자리와 창 크기, 받은 CSS가 그대로면 판 크기도 그대로다: 자리만 다시 맞춘다
      const room = [svg.parentNode.clientWidth, window.innerWidth, window.innerHeight, dpr, !!PZ.lens, document.styleSheets.length].join();
      if (s && room === lastRoom) { if (align()) snapAll([svg]); return; }
      const keepW = svg.style.width, keepH = svg.style.height;
      svg.style.width = svg.style.height = '';
      const avail = (PZ.lens ? PZ.lens.box(svg) : svg.getBoundingClientRect()).width;
      if (!(avail > 0)) { svg.style.width = keepW; svg.style.height = keepH; return; }
      lastRoom = room;
      if (avail === lastAvail && dpr === lastDpr) { svg.style.width = keepW; svg.style.height = keepH; if (align()) snapAll([svg]); return; }
      lastAvail = avail; lastDpr = dpr;
      let n = Math.max(1, Math.floor((avail * dpr * step) / W + 1e-6)); // 칸(간격 포함) 하나의 기기 화소 수
      if (PZ.lens) n -= n & 1; // 도트 글자는 폭이 짝수다: 칸도 짝수여야 글자가 화소에 맞는다
      s = n / step;
      PZ.lens?.fit(svg, s);
      const dW = Math.ceil(W * s - 1e-6), dH = Math.ceil(H * s - 1e-6); // 판 크기도 기기 화소 정수로
      VW = +(dW / s).toFixed(4); VH = +(dH / s).toFixed(4);
      svg.style.width = dW / dpr + 'px';
      svg.style.height = dH / dpr + 'px';
      vx = vy = -1;
      align();
      snapAll([svg]);
    };
    let soon = false;
    const fitSoon = () => { if (!soon) { soon = true; requestAnimationFrame(() => { soon = false; fit(); }); } };
    const mo = new MutationObserver((list) => {
      if (!s) return;
      const changed = align();
      if (changed) return snapAll([svg]);
      snapAll(list.flatMap((m) => (m.type === 'childList' ? [...m.addedNodes] : [m.target])));
    });
    mo.observe(svg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitSoon()) : null;
    if (ro) { ro.observe(document.body); if (svg.parentNode) ro.observe(svg.parentNode); }
    let mq = null;
    const watchDpr = () => {
      if (mq) mq.removeEventListener('change', onDpr);
      mq = window.matchMedia && matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      if (mq) mq.addEventListener('change', onDpr);
    };
    const onDpr = () => { watchDpr(); fit(); };
    watchDpr();
    window.addEventListener('resize', fit);
    // 테마가 바뀌면 선 굵기도 바뀐다: 기억해 둔 굵기를 버리고 처음부터 다시 맞춘다
    const look = () => { widths.clear(); lastRoom = ''; lastAvail = -1; fit(); };
    document.addEventListener('pz-look', look);
    function stop() { mo.disconnect(); document.removeEventListener('pz-look', look); if (ro) ro.disconnect(); window.removeEventListener('resize', fit); if (mq) mq.removeEventListener('change', onDpr); }
    // 판이 이미 화면에 붙어 있으면 바로 크기를 맞춘다 (다음 장면까지 미루면 한 번 다른 크기로 그려졌다가 바뀐다)
    // 빈 판 뒤에서 만드는 중이면 자리가 생긴 뒤에 맞춘다 (js/app/session.js의 behind)
    if (svg.isConnected && !svg.parentNode.querySelector('.boardph')) { fit(); fitSoon(); }
  };

  // 격자 판: SVG를 만들고 포인터 위치를 칸으로 바꿔 준다.
  // cell: 칸 크기, gap: 칸 사이 간격, pad 또는 left/top/right/bottom: 판 둘레 여백
  PZ.board = (root, { rows, cols, cell = 10, gap = 0, pad = 1, left = pad, top = pad, right = pad, bottom = pad, cls = 'board' }) => {
    const step = cell + gap;
    const W = left + cols * step - gap + right, H = top + rows * step - gap + bottom;
    const svg = PZ.el('svg', { viewBox: `0 0 ${W} ${H}`, class: cls }, root);
    PZ.crisp(svg, { W, H, step, left, top });
    // 터치 화면: 두 번째 손가락과 마우스 오른쪽·가운데 단추는 무시하고, 길게 누를 때 뜨는 메뉴를 막는다
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
      svg.addEventListener(t, (ev) => { if (!ev.isPrimary || (t === 'pointerdown' && ev.button > 0)) ev.stopImmediatePropagation(); }, true);
    svg.addEventListener('contextmenu', (ev) => ev.preventDefault());
    // 누른 판에 초점을 준다 (퍼즐이 pointerdown을 막으면 브라우저가 초점을 옮기지 않는다): 누른 다음 키보드로 이어 하게
    svg.addEventListener('pointerdown', () => { if (document.activeElement !== svg) svg.focus({ preventScroll: true }); });
    // 키보드·화면 읽기 프로그램: 판은 Tab으로 고르는 한 자리이고, 화살표 키는 판이 받는다 (이름은 app.js가 붙인다)
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('role', 'application');
    svg.setAttribute('aria-roledescription', '퍼즐 판');
    const redraw = PZ.redraw(svg);
    const board = {
      svg,
      point: (ev) => PZ.svgPoint(svg, ev),
      // 포인터 아래 칸 [r, c]. 판 밖이면 null (clamp면 가장 가까운 칸)
      cellAt(ev, clamp) {
        const pt = PZ.svgPoint(svg, ev);
        let c = Math.floor((pt.x - left + gap / 2) / step), r = Math.floor((pt.y - top + gap / 2) / step);
        if (clamp) { c = Math.max(0, Math.min(cols - 1, c)); r = Math.max(0, Math.min(rows - 1, r)); }
        return r >= 0 && r < rows && c >= 0 && c < cols ? [r, c] : null;
      },
      clear: redraw.clear, // 판을 새로 그리기 시작한다. 똑같은 요소는 그대로 남는다
      flush: redraw.flush, // 그린 것을 지금 판에 넣는다 (그린 직후 판에서 무엇을 찾아볼 때)
      // 판 바깥 테두리 (칸 위에 그리도록 다른 것을 다 그린 뒤에 부른다)
      frame: () => {
        const w = cols * step - gap, h = rows * step - gap, q = 2.4, e = .4, x = left, y = top, X = x + w, Y = y + h;
        // 판 모서리를 둥글게 깎는 조각: 기본 모양에서는 감춰 두고, 모서리가 둥근 테마(js/theme/material.css)에서만 보인다.
        // 칸에 두른 선은 판 끝에서 반 두께만큼 바깥으로 나오므로 그만큼(e) 넓게 덮는다
        const cut = (px, py, sx, sy, turn) => `M${px},${py + sy * q}a${q},${q} 0 0 ${turn} ${sx * q},${-sy * q}v${-sy * e}h${-sx * (q + e)}v${sy * (q + e)}z`;
        PZ.el('path', { d: cut(x, y, 1, 1, 1) + cut(X, y, -1, 1, 0) + cut(X, Y, -1, -1, 1) + cut(x, Y, 1, -1, 0), class: 'corners' }, svg);
        return PZ.el('rect', { x, y, width: w, height: h, class: 'frame' }, svg);
      },
      key: () => false,
      // 화면 읽기 프로그램에 칸 위치와 상태를 알린다 (describe가 있을 때)
      say: (cell) => { if (board.describe) PZ.say(`${cell[0] + 1}행 ${cell[1] + 1}열, ${board.describe(cell)}${errAt(cell) ? ', 규칙에 어긋남' : ''}`, svg); },
    };
    // 그 칸 안에 오류 표시(.err)가 있는지: 화면 읽기 프로그램에도 틀린 곳을 알린다 (KWCAG 7.3.1)
    const errAt = ([r, c]) => {
      const x0 = left + c * step, y0 = top + r * step;
      board.flush();
      for (const e of svg.querySelectorAll('.err')) {
        const b = e.getBBox(), mx = b.x + b.width / 2, my = b.y + b.height / 2;
        if (mx >= x0 && mx < x0 + cell && my >= y0 && my < y0 + cell) return true;
      }
      return false;
    };
    PZ.cursor(board, { rows, cols, x: (c) => left + c * step, y: (r) => top + r * step, cell });
    PZ.errUnderline(svg);
    return board;
  };

  // 판에서 끝없이 도는 애니메이션을 배터리를 아끼며 돌린다. 모든 판에 저절로 걸리므로 퍼즐은 CSS에 infinite로 적기만 하면 된다.
  // 조작(마우스 움직임 포함)이나 새로 시작한 애니메이션이 있고 4초 동안은 매끄럽게 두고, 그 뒤에는 멈춰 둔 채 1초에 다섯 번만 넘긴다.
  // CSS의 steps()로 끊으면 덜 바뀌어 보여도 브라우저는 장면마다 일한다 (재 보니 매끄러울 때와 비슷했다).
  // 페이지에 하나만 두고 판을 기억하지 않는다: 때마다 지금 도는 것을 찾으므로 바뀐 옛 판을 붙들 일이 없다.
  // 도는 것이 없으면(판이 사라짐, 목록으로 나감, 동작 줄이기 설정) 조작 듣기와 타이머를 치우고, 다시 생기면 animationstart로 깨어난다
  PZ.calm = () => {
    const SMOOTH = 4000, BEAT = 200, ACTS = ['pointermove', 'pointerdown', 'keydown'];
    let timer = 0, slow = false, active = 0; // timer가 0이면 쉬는 중
    const loops = () => document.getAnimations().filter((a) => /** @type {KeyframeEffect} */ (a.effect).target instanceof SVGElement && a.effect.getComputedTiming().iterations === Infinity);
    const wait = (ms) => { timer = setTimeout(tick, ms); };
    const act = () => {
      active = performance.now(); // 움직일 때마다 타이머를 새로 걸지 않는다: 때가 되면 tick이 남은 시간을 본다
      if (!slow) return;
      slow = false;
      for (const a of loops()) a.play();
      clearTimeout(timer);
      wait(SMOOTH);
    };
    const tick = () => {
      const left = active + SMOOTH - performance.now();
      if (!slow && left > 0) return wait(left);
      const all = loops();
      if (!all.length) {
        timer = 0;
        slow = false;
        for (const t of ACTS) document.removeEventListener(t, act, true);
        return;
      }
      if (!slow) { slow = true; for (const a of all) a.pause(); }
      else if (!document.hidden) for (const a of all) a.currentTime = Number(a.currentTime) + BEAT;
      wait(BEAT);
    };
    document.addEventListener('animationstart', (e) => {
      if (!(e.target instanceof SVGElement)) return;
      act();
      if (timer) return;
      for (const t of ACTS) document.addEventListener(t, act, { capture: true, passive: true });
      wait(SMOOTH);
    });
  };
  if (typeof document !== 'undefined') PZ.calm(); // 일꾼(js/worker.js)에는 화면이 없다

  // 규칙에 어긋난 글자(text.err)에 밑줄을 긋는다: 빨간색만으로 알리지 않게.
  // CSS text-decoration은 dominant-baseline: central인 글자에서 브라우저마다 자리가 달라 (Chrome은 글자 위에 그린다) 선을 직접 긋는다
  PZ.errUnderline = (svg) => {
    const marks = new Map(); // 글자 → 밑줄
    const sync = () => {
      if (!svg.isConnected) return; // 화면에서 떼어 낸 판: 여기서 그으면 '화면에 없는 글자의 밑줄 지우기'와 번갈아 끝없이 되풀이해 페이지가 멈춘다
      for (const [t, l] of marks) if (!t.isConnected || !t.classList.contains('err')) { l.remove(); marks.delete(t); }
      for (const t of svg.querySelectorAll('text.err')) {
        if (marks.has(t) || !t.textContent) continue;
        const cs = getComputedStyle(t), fs = parseFloat(cs.fontSize), w = t.getComputedTextLength();
        const x = +t.getAttribute('x'), y = +t.getAttribute('y') + fs * 0.5;
        const l = PZ.el('line', { x1: x - w / 2, y1: y, x2: x + w / 2, y2: y, class: 'errline', style: `stroke:${cs.fill}` });
        t.after(l);
        marks.set(t, l);
      }
    };
    new MutationObserver(sync).observe(svg, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  };

  // 화면 읽기 프로그램에 조용히(polite) 알린다. 화살표를 누르고 있어도 쏟아지지 않게 마지막 것만 잠깐 뒤에 알린다
  // from: 소식을 낸 판. 그 판이 없어졌거나 만드는 중(aria-busy)이면 버린다
  PZ.say = (text, from) => {
    clearTimeout(PZ.say.t);
    PZ.say.t = setTimeout(() => {
      if (from && (!from.isConnected || from.closest('[aria-busy]'))) return;
      const a = document.getElementById('boardsay');
      if (document.ariaNotify) document.ariaNotify(text);
      else if (a) { a.textContent = ''; requestAnimationFrame(() => (a.textContent = text)); }
    }, 250);
  };

  // 키보드 커서: 화살표로 칸을 옮기고, Enter·Space는 그 칸을 누른 것과 같게, Shift+화살표는 그 칸에서 끄는 것과 같게.
  // 퍼즐은 board.keyboard({ tap(cell), drag: { down(cell), over(cell), up(moved, cancelled) }, shift(cell, [dr, dc]) })로
  // 동작을 알려 주고 (PZ.dragCells를 쓰면 저절로), board.describe(cell)로 칸 상태를 글로 알려 준다.
  // mount가 key: board.key를 돌려주면 app.js의 keydown이 여기로 온다
  // 키로 끄는 중이면 그 끌기를 끝맺는 함수 (js/app/session.js가 판을 통째로 바꾸기 전에 부른다)
  PZ.settle = null;
  PZ.cursor = (board, { rows, cols, x, y, cell }) => {
    const { svg } = board;
    const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    let hooks = null, at = null, drag = null, mark = null, armed = false; // armed: 판이 받은 Space를 누르고 있다
    // 옮길 때마다 새로 만든다 (PZ.crisp는 처음 본 좌표를 기억해 두고 다시 맞추므로 좌표만 바꾸면 되돌아간다).
    // 다시 그리기(board.clear)로 지워져도 늘 맨 위에 다시 붙인다. 커서가 가리면 안 되는 것(.over)만 그 위에 둔다
    const raise = () => { const over = svg.querySelector('.over'); if (mark.parentNode !== svg || mark.nextSibling !== over) svg.insertBefore(mark, over); };
    const place = () => {
      if (!at) return;
      board.flush();
      if (mark) mark.remove();
      mark = PZ.el('rect', { class: 'kcur' + (drag ? ' drag' : ''), x: x(at[1]), y: y(at[0]), width: cell, height: cell }, svg);
      raise();
    };
    new MutationObserver(() => { if (mark && svg.isConnected) raise(); }).observe(svg, { childList: true });
    const kbd = (on) => svg.classList.toggle('kbd', on);
    svg.addEventListener('pointerdown', (ev) => { armed = false; kbd(false); const c = hooks && board.cellAt(ev); if (c) { at = c; place(); } });
    svg.addEventListener('focus', () => { if (!hooks) return; if (!at) at = [0, 0]; place(); });
    const endDrag = (cancelled) => {
      if (!drag) return;
      const { moved } = drag;
      drag = PZ.settle = null;
      hooks.drag.up(moved, cancelled);
      place();
      board.say(at);
    };
    svg.addEventListener('keyup', (ev) => {
      if (ev.key === 'Shift') endDrag(false);
      // Space는 손을 뗄 때 누른다 (단추와 같게). 누를 때 판이 받지 않았으면(마우스로 끄는 도중, Ctrl+Space 등) 떼는 것도 받지 않는다
      else if (ev.key === ' ') {
        const mine = armed;
        armed = false;
        if (mine && hooks && hooks.tap && !ev.shiftKey && ev.target === svg) { hooks.tap(at); place(); board.say(at); }
      }
    });
    svg.addEventListener('blur', () => { armed = false; endDrag(false); });
    board.keyboard = (h) => { hooks = h; };
    // 판 아래 방향 단추 (PZ.stepPad): Shift+화살표 한 번과 같게, 커서 칸(마지막으로 누른 칸)에서 한 칸 끈다.
    // 끄기 어려운 사람도 누르기만으로 선을 그을 수 있게 (KWCAG 6.5.1 단일 포인터 입력)
    board.step = (d) => {
      if (!hooks) return;
      if (!at) at = [0, 0];
      const next = [at[0] + d[0], at[1] + d[1]];
      if (hooks.shift && hooks.shift(at, d) !== false) { place(); board.say(at); return; }
      if (next[0] < 0 || next[0] >= rows || next[1] < 0 || next[1] >= cols) return;
      if (hooks.drag && hooks.drag.down(at) !== false) { at = next; hooks.drag.over(at); hooks.drag.up(true, false); }
      else at = next;
      place();
      board.say(at);
    };
    board.key = (ev) => {
      if (!hooks) return false;
      const t = ev.target;
      // 단추·링크 등 다른 곳에 초점이 있을 때 누른 키는 그쪽 것이다
      if (t !== svg && t !== document.body && t !== document.documentElement) return false;
      const d = ARROWS[ev.key];
      if (!d && ev.key !== ' ' && ev.key !== 'Enter' && ev.key !== 'Escape') return false;
      if (t !== svg) { if (!d) return false; svg.focus({ preventScroll: true }); }
      kbd(true);
      if (!at) at = [0, 0];
      if (ev.key === 'Escape') { if (!drag) return false; endDrag(true); ev.preventDefault(); return true; }
      if (ev.key === ' ') { armed = true; ev.preventDefault(); return true; } // 페이지가 내려가지 않게. 동작은 keyup에서
      if (ev.key === 'Enter') { if (drag || !hooks.tap) return false; if (ev.repeat) { ev.preventDefault(); return true; } hooks.tap(at); place(); board.say(at); ev.preventDefault(); return true; }
      const next = [at[0] + d[0], at[1] + d[1]];
      const inside = next[0] >= 0 && next[0] < rows && next[1] >= 0 && next[1] < cols;
      // shift가 false를 돌려주면 (그 칸에서는 할 일이 없으면) 그냥 옮긴다
      if (ev.shiftKey && hooks.shift && hooks.shift(at, d) !== false) { place(); board.say(at); ev.preventDefault(); return true; }
      // 판 끝에서는 막지 않는다 (브라우저가 화면을 굴릴 수 있게)
      if (!inside) return false;
      if (drag && !ev.shiftKey) endDrag(false); // Shift를 뗀 것을 놓쳤으면 (다른 창에서 뗌 등)
      if (ev.shiftKey && hooks.drag && !drag && hooks.drag.down(at) !== false) { drag = { moved: false }; PZ.settle = () => endDrag(false); }
      at = next;
      if (drag) { drag.moved = true; hooks.drag.over(at); }
      place();
      board.say(at);
      ev.preventDefault();
      return true;
    };
  };

  // 칸 위에서 누르고 끄는 조작 (칠하기·× 표시).
  // down(cell): 누른 칸. false를 돌려주면 무시. over(cell): 끌면서 새로 지난 칸마다 (빨리 끌어 건너뛴 칸 포함).
  // up(moved, cancelled): 손을 뗄 때. moved = 다른 칸으로 끌었는지
  PZ.dragCells = (board, { down, over, up }) => {
    const { svg } = board;
    let d = null;
    svg.addEventListener('pointerdown', (ev) => {
      const c = board.cellAt(ev);
      if (!c || down(c) === false) return;
      ev.preventDefault();
      d = { last: c, moved: false };
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!d) return;
      const c = board.cellAt(ev);
      if (!c || (c[0] === d.last[0] && c[1] === d.last[1])) return;
      d.moved = true;
      for (const s of PZ.cellsBetween(d.last, c)) over(s);
      d.last = c;
    });
    const finish = (cancelled) => () => {
      if (!d) return;
      const { moved } = d;
      d = null;
      up(moved, cancelled);
    };
    svg.addEventListener('pointerup', finish(false));
    svg.addEventListener('pointercancel', finish(true));
    // 키보드: Enter·Space는 누르고 바로 뗀 것, Shift+화살표는 끄는 것
    board.keyboard({ tap: (c) => { if (down(c) !== false) up(false, false); }, drag: { down, over, up } });
  };

  /** 누른 글자 키(소문자). 한글이나 다른 자판, Caps Lock에서도 같은 자리의 키면 같은 글자로 본다 @param {KeyboardEvent} e */
  PZ.letterOf = (e) => (/^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : e.key);

  // 수를 세는 퍼즐의 기록. history: 수마다 두기 전 상태 (길이가 곧 수의 개수).
  // 방금 둔 수가 바로 앞 수를 그대로 되돌린 것이면 두 수를 함께 지워, 수가 늘지 않고 하나 줄어든다.
  // 바로 앞 수 하나만 기억한다: 한 번 지웠거나 무른 뒤에는 새로 한 수를 두어야 다시 지울 수 있다 (run: 그 뒤로 이어서 둔 수)
  PZ.steps = () => {
    const history = [];
    let run = 0;
    return {
      history,
      add: (before) => { history.push(before); run++; },
      cancel: (now) => {
        const at = history.length - 2;
        if (run < 2 || JSON.stringify(history[at]) !== JSON.stringify(now)) return false;
        history.length = at;
        run = 0;
        return true;
      },
      undo: () => { run = 0; return history.pop(); },
      save: () => ({ moves: history.length, history, run }),
      load: (s) => { history.splice(0, history.length, ...s.history); run = s.run || 0; }, // run이 없으면 예전 저장
      clear: () => { history.length = run = 0; },
    };
  };

  // 끄는 동안 다시 그리기를 한 프레임에 한 번으로 모은다 (빨리 끌면 pointermove가 프레임보다 자주 온다: 느린 휴대폰).
  // later(): 다음 프레임에 한 번 그린다. now(): 기다리던 것을 버리고 바로 그린다 (손을 뗄 때 등)
  PZ.frames = (draw) => {
    let frame = 0;
    return {
      later: () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); },
      now: () => { if (frame) { cancelAnimationFrame(frame); frame = 0; } draw(); },
    };
  };

  // 칸 상태 칠하기: 누르면 next 상태로 바꾸고, 누른 채 끌면 지나는 칸을 같은 상태로 칠한다
  // 빠르게 끌 때 여러 칸을 지나도 화면은 한 프레임에 한 번만 다시 그린다 (느린 휴대폰)
  PZ.paintCells = (board, { get, set, next = (v) => (v + 1) % 3, locked = (_c) => false, draw, changed }) => {
    let paint = 0;
    const { later, now } = PZ.frames(draw);
    PZ.dragCells(board, {
      down: (c) => { if (locked(c)) return false; paint = next(get(c)); set(c, paint); now(); },
      over: (c) => { if (!locked(c)) { set(c, paint); later(); } },
      up: () => { now(); changed(); },
    });
  };

  // 칸 선을 칸 바탕과 따로 그린다. 같은 class의 선은 이어지는 토막끼리 합쳐 path 하나로 (칸마다 요소를 만들면 큰 판에서 느린 휴대폰이 멈칫한다).
  // class를 더한 선은 나중에 그려 만나는 자리에서 위에 온다. kind(k1, k2): true면 그 사이는 비워 한 덩어리로 보이게,
  // 글자면 그 class를 더한다 (둘 다 칠한 칸 사이의 선 색 따위). 판 왼쪽 위가 (X, Y)
  // 칸 네모에 선을 두르면 나중에 그린 칸의 선이 먼저 그린 칠한 칸을 덮어, 칠한 칸이 왼쪽·위로 조금 밀려 보인다
  PZ.cellLines = (svg, rows, cols, S, X, Y = X, kind = (/** @type {number} */ _a, /** @type {number} */ _b) => /** @type {boolean | string} */ (false)) => {
    const paths = /** @type {Map<string, string>} */ (new Map([['', '']]));
    // 선 하나를 따라 n토막: at(i)는 i번째 토막 양쪽 두 칸, from(i)는 그 토막이 시작하는 자리
    const line = (n, at, from, to) => {
      const kindAt = (i) => { const [a, b] = at(i); return kind(a, b); };
      for (let i = 0, j; i < n; i = j) {
        const t = kindAt(i);
        for (j = i + 1; j < n && kindAt(j) === t; j++);
        if (t !== true) paths.set(t || '', (paths.get(t || '') || '') + from(i) + to(j));
      }
    };
    for (let c = 1; c < cols; c++) line(rows, (r) => [r * cols + c - 1, r * cols + c], (r) => `M${X + c * S},${Y + r * S}`, (r) => `V${Y + r * S}`);
    for (let r = 1; r < rows; r++) line(cols, (c) => [(r - 1) * cols + c, r * cols + c], (c) => `M${X + c * S},${Y + r * S}`, (c) => `H${X + c * S}`);
    for (const [t, d] of [...paths].sort(([a], [b]) => (a < b ? -1 : 1))) if (d) PZ.el('path', { d, class: 'gline' + (t ? ' ' + t : '') }, svg);
  };

  // 구역 경계를 굵은 선으로 (조각 스도쿠·왕관 놓기)
  PZ.regionWalls = (svg, region, S, M) => {
    const h = region.length, w = region[0].length, e = 0.4; // e: 판 가장자리에 닿는 끝은 선 끝(반 두께)이 판 밖으로 나오지 않게 줄인다
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        const x = M + c * S, y = M + r * S;
        if (c < w - 1 && region[r][c] !== region[r][c + 1]) PZ.el('line', { x1: x + S, y1: r ? y : y + e, x2: x + S, y2: y + S - (r < h - 1 ? 0 : e), class: 'qwall' }, svg);
        if (r < h - 1 && region[r][c] !== region[r + 1][c]) PZ.el('line', { x1: c ? x : x + e, y1: y + S, x2: x + S - (c < w - 1 ? 0 : e), y2: y + S, class: 'qwall' }, svg);
      }
  };

  // 선 잇기용 색 (흑백 인쇄 느낌을 해치지 않게 차분한 색)
  // 선 색: 같은 밝기·채도(style.css의 --pal-l·--pal-c)에서 색상만 30°씩 다르게. 이웃한 번호끼리 색상이 멀도록 늘어놓았다.
  // 밝기·채도는 화면 색(밝은·어두운)마다 style.css가 정한다
  PZ.HUES = [15, 225, 135, 75, 285, 195, 345, 105, 45, 255, 165, 315];
  PZ.COLORS = PZ.HUES.map((h) => `oklch(var(--pal-l) var(--pal-c) ${h})`);
  // 색을 옅게 깔 때: 판 바탕 위에 그 색을 조금만 섞는다
  PZ.tint = (color) => `color-mix(in oklab, ${color} var(--mix-tint), transparent)`; // 칸을 옅게 칠하는 비율은 style.css의 --mix-tint

  // 숫자판 (빌딩/부등호/1부터 N까지). name: 기호(↑ 등)만 보이는 단추의 이름
  PZ.keypad = (container, keys, onKey) => {
    const pad = PZ.el('div', { class: 'keypad of' + keys.length }, container); // of<단추 수>: 줄을 고르게 나눌 때 쓴다
    for (const k of keys) {
      const b = PZ.el('button', { type: 'button', class: 'key' + (k.cls ? ' ' + k.cls : ''), 'aria-label': k.name }, pad, k.label);
      b.addEventListener('click', () => onKey(k.value));
    }
    return pad;
  };

  // 방향 단추 넷. go(방향): PZ.DIRS의 차례(위 0, 오른쪽 1, 아래 2, 왼쪽 3)를 받는다.
  // 한 줄일 때는 ← ↑ ↓ →, 넓은 화면에서는 키보드의 화살표 키처럼 놓는다 (style.css의 .arrows). 적은 차례가 곧 Tab 차례다
  const ARROW_KEYS = [['←', 3, '왼쪽으로'], ['↑', 0, '위로'], ['↓', 2, '아래로'], ['→', 1, '오른쪽으로']];
  PZ.arrowPad = (container, verb, go) => {
    const pad = PZ.keypad(container, ARROW_KEYS.map(([label, value, to]) => ({ label, value, name: `${to} ${verb}` })), go);
    pad.classList.add('arrows');
    return pad;
  };
  // board.step으로 커서 칸에서 한 칸씩 긋는다. 커서(마지막으로 누른 칸)를 늘 보여 준다
  PZ.stepPad = (board, container, verb) => {
    board.svg.classList.add('steps');
    return PZ.arrowPad(container, verb, (d) => board.step(PZ.DIRS[d]));
  };
})();
