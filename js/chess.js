// 체스 말로 밝히기
// 문제: { n, walls: [[r, c], ...], pieces: ['Q', 'N', ...] }
// 말이 움직여 갈 수 있는 칸과 말이 놓인 칸이 밝아진다. 퀸·룩·비숍은 다른 말이나 벽에 막히고, 나이트는 뛰어넘는다.
// 주어진 말을 모두 놓고 벽이 아닌 칸을 모두 밝히면 끝 (답은 여럿일 수 있다)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const ORTH = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const DIAG = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  // 종류마다: 미끄러지는 방향(slide) 또는 한 번 뛰는 칸(jump)
  // shape: 말 모양 (가운데가 0,0, 높이 약 7). 글꼴의 체스 기호는 글꼴마다 모양·굵기·높이가 달라 직접 그린다.
  // 모두 같은 받침(아래 띠)과 같은 높이에 맞추고, 비숍의 홈·나이트의 눈은 evenodd로 뚫는다 (그래서 조각끼리는 겹치지 않고 맞닿게만 그린다)
  const BASE = 'M-3,3.5H3V2.6H-3Z';
  const dot = (x, y, r) => `M${x + r},${y}A${r},${r} 0 1 1 ${x - r},${y}A${r},${r} 0 1 1 ${x + r},${y}Z`;
  const KINDS = {
    Q: { name: '퀸', slide: [...ORTH, ...DIAG],
      shape: BASE + 'M-2.2,2.2L-3,-1.5L-1.9,-0.3L-1.5,-2.2L-0.6,-0.7L0,-2.7L0.6,-0.7L1.5,-2.2L1.9,-0.3L3,-1.5L2.2,2.2Z' + dot(-3, -1.95, 0.45) + dot(-1.5, -2.65, 0.45) + dot(0, -3.15, 0.45) + dot(1.5, -2.65, 0.45) + dot(3, -1.95, 0.45) },
    R: { name: '룩', slide: ORTH,
      shape: BASE + 'M-2.1,2.2L-1.8,-1.3H1.8L2.1,2.2Z' + 'M-2.5,-1.7V-3.4H-1.5V-2.5H-0.5V-3.4H0.5V-2.5H1.5V-3.4H2.5V-1.7Z' },
    B: { name: '비숍', slide: DIAG,
      shape: BASE + 'M-1.9,2.2C-2.7,0.4 -1.7,-1.5 0,-2.5C1.7,-1.5 2.7,0.4 1.9,2.2Z' + 'M0.15,-1.75L1.2,-0.7L0.8,-0.3L-0.25,-1.35Z' + dot(0, -3, 0.5) },
    N: { name: '나이트', jump: KNIGHT,
      shape: BASE + 'M-1.9,2.2C-1.7,1.1 -0.9,0.4 -0.7,-0.2L-2.2,0.6L-3,-0.2C-2.6,-1.6 -1.6,-2.6 -0.3,-2.8L0.2,-3.5L0.7,-2.7C2.3,-1.9 2.8,0.2 2.3,2.2Z' + dot(-0.7, -1.6, 0.38) },
    K: { name: '킹', jump: [...ORTH, ...DIAG],
      shape: BASE + 'M-2.2,2.2L-2.8,-1.2H2.8L2.2,2.2Z' + 'M-0.4,-3.6H0.4V-3H1.1V-2.3H0.4V-1.2H-0.4V-2.3H-1.1V-3H-0.4Z' },
  };
  const ORDER = ['Q', 'R', 'B', 'N', 'K'];
  const WALL = '#';

  // cells: 길이 n*n, '' 빈칸, '#' 벽, 그 밖은 말 종류. 밝은 칸이면 1
  // k칸에 놓인 t 말 하나가 밝히는 칸마다 mark(칸 번호)를 부른다 (자기 칸 포함)
  function reach(n, cells, k, t, mark) {
    mark(k);
    const r = (k / n) | 0, c = k % n, kind = KINDS[t];
    if (kind.jump) {
      for (const [dr, dc] of kind.jump) {
        const y = r + dr, x = c + dc;
        if (y >= 0 && y < n && x >= 0 && x < n && cells[y * n + x] !== WALL) mark(y * n + x);
      }
    } else {
      for (const [dr, dc] of kind.slide)
        for (let y = r + dr, x = c + dc; y >= 0 && y < n && x >= 0 && x < n; y += dr, x += dc) {
          const v = cells[y * n + x];
          if (v === WALL) break;
          mark(y * n + x);
          if (v) break; // 다른 말에 막힌다 (그 말이 있는 칸까지는 밝다)
        }
    }
  }

  // 판 크기마다 칸에서 뻗는 줄(방향마다 가까운 칸부터)과 뛰는 말이 닿는 칸을 미리 구해 둔다 (풀이기가 가장 자주 쓴다)
  const GEO = new Map();
  function geo(n) {
    if (GEO.has(n)) return GEO.get(n);
    const N = n * n, inside = (y, x) => y >= 0 && y < n && x >= 0 && x < n, g = { rays: [], jumps: {} };
    for (let k = 0; k < N; k++) {
      const r = (k / n) | 0, c = k % n;
      g.rays.push([...ORTH, ...DIAG].map(([dr, dc]) => { const a = []; for (let y = r + dr, x = c + dc; inside(y, x); y += dr, x += dc) a.push(y * n + x); return Int32Array.from(a); }));
    }
    for (const t of ORDER) {
      const kind = KINDS[t];
      if (kind.jump) g.jumps[t] = PZ.range(N).map((k) => Int32Array.from(kind.jump.filter(([dr, dc]) => inside(((k / n) | 0) + dr, (k % n) + dc)).map(([dr, dc]) => (((k / n) | 0) + dr) * n + (k % n) + dc)));
    }
    GEO.set(n, g);
    return g;
  }
  // 미끄러지는 말이 쓰는 줄 번호 (geo의 rays 차례: 가로세로 넷, 대각선 넷)
  const DIRS = { Q: [0, 1, 2, 3, 4, 5, 6, 7], R: [0, 1, 2, 3], B: [4, 5, 6, 7] };
  const OPP = [2, 3, 0, 1, 6, 7, 4, 5]; // 반대 방향
  const MASK = { Q: 0xff, R: 0x0f, B: 0xf0, N: 0, K: 0 }; // 미끄러지는 방향 비트

  // 모든 말이 밝히는 칸 (reach와 같은 규칙)
  function lights(n, cells) {
    const N = n * n, lit = new Uint8Array(N), g = geo(n);
    for (let k = 0; k < N; k++) {
      const t = cells[k];
      if (!t || t === WALL) continue;
      lit[k] = 1;
      const js = g.jumps[t];
      if (js) {
        const a = js[k];
        for (let i = 0; i < a.length; i++) if (cells[a[i]] !== WALL) lit[a[i]] = 1;
      } else {
        const rs = g.rays[k];
        for (const d of DIRS[t]) {
          const a = rs[d];
          for (let i = 0; i < a.length; i++) {
            const j = a[i], v = cells[j];
            if (v === WALL) break;
            lit[j] = 1;
            if (v) break; // 다른 말에 막힌다 (그 말이 있는 칸까지는 밝다)
          }
        }
      }
    }
    return lit;
  }

  // 거꾸로 찾기: 어두운 칸 j를 t 말로 밝힐 수 있는 빈 자리를 out에 넣고 개수를 돌려준다 (reach로 찾는 것과 같은 자리들).
  // 미끄러지는 말은 j에서 줄을 따라가며 빈칸이 이어지는 동안의 자리, 뛰는 말은 j에서 거꾸로 뛴 빈 자리 (뛰는 방향 모음이 대칭이라 같은 칸들)
  function reachers(n, cells, j, t, out) {
    const g = geo(n), js = g.jumps[t];
    let m = 0;
    out[m++] = j;
    if (js) {
      const a = js[j];
      for (let i = 0; i < a.length; i++) if (!cells[a[i]]) out[m++] = a[i];
    } else {
      const rs = g.rays[j];
      for (const d of DIRS[t]) {
        const a = rs[d];
        for (let i = 0; i < a.length; i++) {
          if (cells[a[i]]) break; // 벽이나 다른 말에 막힌다
          out[m++] = a[i];
        }
      }
    }
    return m;
  }

  const emptyCells = (p) => {
    const cells = new Array(p.n * p.n).fill('');
    for (const [r, c] of p.walls) cells[r * p.n + c] = WALL;
    return cells;
  };

  // 답 세기. 아직 어두운 칸 하나를 골라 (밝힐 방법이 가장 적은 칸), 남은 말 가운데 하나가 언젠가 그 칸을 밝혀야 하므로
  // 그 칸을 밝힐 수 있는 (말 종류, 자리)만 차례로 놓아 본다. 나중에 놓는 말은 줄을 막을 뿐 새로 밝히지 않으므로 빠짐없다
  const MOST = new Map();
  function solveCount(p, limit = 2, budget = 2e6) {
    const n = p.n, N = n * n, cells = emptyCells(p);
    const need = cells.filter((v) => v !== WALL).length;
    const left = {};
    for (const t of p.pieces) left[t] = (left[t] || 0) + 1;
    // 빈 판에서 한 말이 밝힐 수 있는 칸 수의 최댓값 (가지치기용). 판 크기와 벽에만 달려 있어 한 번 구해 둔다
    // (생성기는 같은 벽으로 답 세기를 여러 번 부른다)
    const wk = n + ':' + p.walls.map(([r, c]) => r * n + c).join(',');
    let most = MOST.get(wk);
    if (!most) {
      most = {};
      for (const t of ORDER) {
        let m = 0;
        for (let k = 0; k < N; k++) {
          if (cells[k]) continue;
          const one = cells.slice();
          one[k] = t;
          m = Math.max(m, lights(n, one).reduce((s, v) => s + v, 0));
        }
        most[t] = m;
      }
      if (MOST.size > 64) MOST.clear();
      MOST.set(wk, most);
    }
    let count = 0, nodes = 0, remaining = p.pieces.length;
    const buf = new Int32Array(4 * n + 9);
    // 칸마다 몇 번 밝혀졌는지를 들고 다니며 말을 놓고 뺄 때 바뀌는 곳만 고친다 (lights를 매번 새로 구하지 않게).
    // 놓을 때: 그 칸을 지나던 미끄러지는 말의 줄이 그 칸에서 막히고(behind), 새 말이 밝히는 칸이 더해진다(own)
    const g = geo(n), lit = new Int32Array(N);
    let dark = need;
    // 칸 j의 밝힘 수를 by(+1/-1)만큼 (0이 되거나 0에서 벗어나면 어두운 칸 수도)
    const bump = (j, by) => { if (by > 0) { if (lit[j]++ === 0) dark--; } else if (--lit[j] === 0) dark++; };
    const behind = (s, by) => {
      const rs = g.rays[s];
      for (let e = 0; e < 8; e++) {
        const a = rs[e];
        let q = -1;
        for (let i = 0; i < a.length; i++) { const v = cells[a[i]]; if (v) { if (v !== WALL) q = a[i]; break; } }
        if (q < 0 || !((MASK[cells[q]] >> OPP[e]) & 1)) continue;
        const b = rs[OPP[e]];
        for (let i = 0; i < b.length; i++) { const j = b[i], v = cells[j]; if (v === WALL) break; bump(j, by); if (v) break; }
      }
    };
    const own = (s, t, by) => {
      bump(s, by);
      const js = g.jumps[t];
      if (js) { const a = js[s]; for (let i = 0; i < a.length; i++) if (cells[a[i]] !== WALL) bump(a[i], by); return; }
      const ds = DIRS[t], rs = g.rays[s];
      for (let k = 0; k < ds.length; k++) {
        const a = rs[ds[k]];
        for (let i = 0; i < a.length; i++) { const j = a[i], v = cells[j]; if (v === WALL) break; bump(j, by); if (v) break; }
      }
    };
    const put = (s, t) => { behind(s, -1); cells[s] = t; own(s, t, 1); };
    const take = (s, t) => { own(s, t, -1); cells[s] = ''; behind(s, 1); };
    const rec = () => {
      if (++nodes > budget) return true;
      if (!remaining) {
        if (!dark) { count++; return count >= limit; }
        return false;
      }
      // 남은 말을 모두 놓으면 됨: 다 밝았으면 남은 말을 놓을 자리가 있는지만 보면 되지만, 놓으면 줄이 막힐 수 있으므로 그대로 찾는다
      let bound = 0;
      for (const t in left) bound += left[t] * most[t];
      if (dark > bound) return false;
      // 어두운 칸 하나를 고른다 (밝힐 수 있는 놓기가 가장 적은 칸)
      let best = null;
      if (dark) {
        // 어두운 칸마다 그 칸을 밝힐 수 있는 (종류, 자리) 수를 센다. 새 말은 다른 말의 줄을 막을 뿐이므로,
        // 어두운 칸이 밝아지는 것은 새 말이 직접 밝힐 때뿐이다. 놓기가 가장 적은 칸(같으면 앞 칸)을 고른다
        let bestK = -1, bestN = Infinity;
        for (let k = 0; k < N; k++) {
          if (lit[k] || cells[k] === WALL) continue;
          // 지금까지 가장 적은 칸보다 많아지면 더 셀 필요가 없다 (0인지와 더 적은지만 본다)
          let m = 0;
          for (let i = 0; i < ORDER.length && m < bestN; i++) if (left[ORDER[i]]) m += reachers(n, cells, k, ORDER[i], buf);
          if (!m) return false;
          if (m < bestN) { bestN = m; bestK = k; }
        }
        // 고른 칸의 놓기를 종류 차례, 자리 차례로 (전에 판 전체를 훑어 모으던 차례와 같게)
        best = [];
        for (const t of ORDER) {
          if (!left[t]) continue;
          const m = reachers(n, cells, bestK, t, buf), ss = Array.from(buf.subarray(0, m)).sort((a, b) => a - b);
          for (const s of ss) best.push([t, s]);
        }
      } else {
        // 모두 밝은데 말이 남았다: 남은 말 하나를 아무 빈칸에나 놓아 본다
        const t = ORDER.find((x) => left[x]);
        best = [];
        for (let s = 0; s < N; s++) if (!cells[s]) best.push([t, s]);
      }
      for (const [t, s] of best) {
        put(s, t); left[t]--; remaining--;
        const stop = rec();
        take(s, t); left[t]++; remaining++;
        if (stop) return true;
      }
      return false;
    };
    rec();
    return nodes > budget ? -1 : count;
  }

  const DIFF = {
    easy: { n: 5, walls: [0, 2], queens: 1, cut: 1 },
    normal: { n: 6, walls: [1, 4], queens: 1, cut: 1 },
    hard: { n: 7, walls: [2, 6], queens: 2, cut: 2 },
  };

  // 말을 하나씩 가장 많이 밝히는 자리에 놓아 판을 다 밝힌 다음, 어려울수록 빼도 여전히 풀리는 말을 빼서 빠듯하게 만든다
  // 사람이 풀 때 드는 시간 어림 (초). 사람은 두 방법을 섞어 쓰므로 더 빨리 끝나는 쪽을 본다
  //  1) 밝히기 어려운 어두운 칸부터: 그 칸을 밝히는 놓기를 많이 밝히는 것부터 놓아 보고, 남은 말로 못 밝히면 되돌린다
  //  2) 눈대중: 센 말부터 가장 많이 밝히는 자리 근처에 놓아 보고, 안 되면 처음부터
  // 같은 단계 안에서도 판마다 수십 배 차이가 나서 이 값이 단계 띠 안인 판을 고른다
  function humanTime(p) {
    const n = p.n, N = n * n, cells = emptyCells(p), free = cells.filter((v) => v !== WALL).length, K = p.pieces.length;
    const count = (lit) => { let d = 0; for (let k = 0; k < N; k++) if (cells[k] !== WALL && !lit[k]) d++; return d; };
    const left = {};
    for (const t of p.pieces) left[t] = (left[t] || 0) + 1;
    // 눈대중: 24번 해 보고 성공 비율로 처음 성공까지의 시도 수를 어림한다
    const rnd = PZ.rng(n * 7919 + K), sorted = p.pieces.toSorted((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    let ok = 0;
    for (let a = 0; a < 24; a++) {
      const cs = emptyCells(p);
      for (const t of sorted) {
        const base = count2(n, cs), sc = [];
        for (let c = 0; c < N; c++) {
          if (cs[c]) continue;
          cs[c] = t;
          sc.push([base - count2(n, cs) + rnd() * 0.5, c]);
          cs[c] = '';
        }
        sc.sort((x, y) => y[0] - x[0]);
        cs[sc[PZ.randInt(rnd, Math.min(3, sc.length))][1]] = t;
      }
      if (!count2(n, cs)) ok++;
    }
    const tries = ok ? 24 / ok : 300;
    const tEye = 4 * free + 6 * K * tries;
    let placed = 0;
    // 따져 보기는 눈대중보다 오래 걸리게 되는 순간 더 볼 필요가 없다 (둘 중 짧은 쪽을 쓰므로)
    const CAP = Math.min(150, K + Math.ceil((tEye - 4 * free - 6 * K) / 15) + 1);
    const rec = (togo) => {
      if (placed > CAP) return true;
      const lit = lights(n, cells), dark = count(lit);
      if (!togo) return dark === 0;
      if (!dark) return true; // 남은 말은 아무 데나
      const opts = new Map(), most = {};
      for (let k = 0; k < N; k++) if (cells[k] !== WALL && !lit[k]) opts.set(k, []);
      for (const t of ORDER) {
        if (!left[t]) continue;
        for (let c = 0; c < N; c++) {
          if (cells[c]) continue;
          cells[c] = t;
          const l2 = lights(n, cells);
          cells[c] = '';
          let gain = 0;
          for (const k of opts.keys()) if (l2[k]) { gain++; opts.get(k).push([t, c]); }
          for (const o of opts.values()) { const last = o[o.length - 1]; if (last && last[0] === t && last[1] === c) last[2] = gain; }
          most[t] = Math.max(most[t] || 0, gain);
        }
      }
      let bound = 0;
      for (const t in left) bound += left[t] * (most[t] || 0);
      if (bound < dark) return false;
      let best = null;
      for (const o of opts.values()) { if (!o.length) return false; if (!best || o.length < best.length) best = o; }
      for (const [t, c] of best.toSorted((a, b) => b[2] - a[2])) {
        cells[c] = t; left[t]--; placed++;
        if (rec(togo - 1)) { cells[c] = ''; left[t]++; return true; }
        cells[c] = ''; left[t]++;
      }
      return false;
    };
    rec(K);
    const tDfs = 4 * free + 6 * K + 15 * Math.max(0, placed - K);
    return Math.min(tDfs, tEye);
  }
  const count2 = (n, cs) => { const lit = lights(n, cs); let d = 0; for (let k = 0; k < n * n; k++) if (cs[k] !== WALL && !lit[k]) d++; return d; };

  // 어려움 위끝: 따져 보기가 150번 놓기 상한에 닿은 판(어림이 2391초 근처에 몰림)은 실제로는 훨씬 어려워 뺀다
  const BAND = { easy: [0, 250], normal: [250, 600], hard: [800, 1400] };
  function generate(diff, r) {
    // 어려움은 판 하나 만드는 데 0.2초쯤 들어 열 번이면 2초를 넘겨 여덟 번까지
    return PZ.banded(diff === 'hard' ? 8 : 10, () => make(diff, r), humanTime, BAND[diff]);
  }

  function make(diff, r) {
    const { n, walls: [w0, w1], queens, cut } = DIFF[diff], N = n * n;
    for (;;) {
      const walls = [];
      const nw = w0 + PZ.randInt(r, w1 - w0 + 1);
      while (walls.length < nw) {
        const k = PZ.randInt(r, N);
        if (!walls.some(([y, x]) => y * n + x === k)) walls.push([(k / n) | 0, k % n]);
      }
      const base = { n, walls, pieces: [] };
      const cells = emptyCells(base);
      const pieces = [];
      for (;;) {
        const lit = lights(n, cells);
        if (cells.every((v, k) => v === WALL || lit[k])) break;
        const pool = ORDER.filter((t) => t !== 'Q' || pieces.filter((x) => x === 'Q').length < queens);
        const t = pool[PZ.randInt(r, pool.length)];
        let bestGain = -1, spots = [];
        for (let k = 0; k < N; k++) {
          if (cells[k]) continue;
          cells[k] = t;
          const l2 = lights(n, cells);
          cells[k] = '';
          let g = 0;
          for (let j = 0; j < N; j++) if (l2[j] && !lit[j]) g++;
          if (g > bestGain) { bestGain = g; spots = [k]; } else if (g === bestGain) spots.push(k);
        }
        const k = spots[PZ.randInt(r, spots.length)];
        cells[k] = t;
        pieces.push(t);
      }
      // 빼 보기: 남은 말로도 여전히 다 밝힐 수 있으면 뺀다 (cut번 돌며)
      let set = pieces.slice();
      for (let pass = 0; pass < cut; pass++)
        for (const t of PZ.shuffle(r, ORDER.filter((x) => set.includes(x)))) {
          const i = set.indexOf(t);
          const fewer = set.slice(0, i).concat(set.slice(i + 1));
          if (fewer.length && solveCount({ n, walls, pieces: fewer }, 1, 8e3) === 1) set = fewer;
        }
      if (set.length < 2) continue; // 말 하나짜리는 너무 쉽다
      set.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
      return { n, walls, pieces: set };
    }
  }

  // 규칙 검사: 놓은 말로 밝힌 칸 세기, 말을 다 놓았는지
  function evaluate(p, placed) {
    const n = p.n, cells = emptyCells(p);
    for (const [k, t] of placed) cells[k] = t;
    const lit = lights(n, cells);
    let dark = 0;
    for (let k = 0; k < n * n; k++) if (cells[k] !== WALL && !lit[k]) dark++;
    const left = p.pieces.length - placed.size;
    return { lit, dark, left, done: dark === 0 && left === 0 };
  }

  function mount(root, p, api) {
    const n = p.n, N = n * n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    const isWall = new Uint8Array(N);
    for (const [r, c] of p.walls) isWall[r * n + c] = 1;
    let placed = new Map(); // 칸 번호 → 말 종류
    let pick = null; // 놓을 말 종류
    const leftOf = (t) => p.pieces.filter((x) => x === t).length - [...placed.values()].filter((x) => x === t).length;
    const kinds = ORDER.filter((t) => p.pieces.includes(t));
    const choose = () => { if (!pick || !leftOf(pick)) pick = kinds.find((t) => leftOf(t) > 0) || null; };

    // 말 고르는 단추 (남은 개수와 함께)
    const tray = PZ.el('div', { class: 'tray', role: 'group', 'aria-label': '놓을 말' }, api.pad);
    const buttons = kinds.map((t) => {
      const b = PZ.el('button', { type: 'button', class: 'key tkey' }, tray);
      b.addEventListener('click', () => { pick = t; draw(); });
      return b;
    });

    function draw() {
      choose();
      board.clear();
      const ev = evaluate(p, placed);
      for (let k = 0; k < N; k++) {
        const r = (k / n) | 0, c = k % n;
        PZ.el('rect', { x: M + c * S, y: M + r * S, width: S, height: S, class: isWall[k] ? 'cwall' : 'ccell' + (ev.lit[k] ? ' lit' : '') }, svg);
      }
      PZ.cellLines(svg, n, n, S, M, M, (a, b) => (isWall[a] && isWall[b] ? true : 'c')); // 이웃한 벽은 한 덩어리로
      board.frame();
      for (const [k, t] of placed) PZ.el('path', { d: KINDS[t].shape, transform: `translate(${M + (k % n) * S + S / 2},${M + ((k / n) | 0) * S + S / 2})`, class: 'cpiece' }, svg);
      kinds.forEach((t, i) => {
        const b = buttons[i], left = leftOf(t);
        b.textContent = '';
        const icon = PZ.el('svg', { viewBox: '-4 -4 8 8', class: 'ticon', 'aria-hidden': 'true' }, b);
        PZ.el('path', { d: KINDS[t].shape }, icon);
        b.append(` ${KINDS[t].name} ${left}`);
        b.setAttribute('aria-label', `${KINDS[t].name} ${left}개 남음`); // 보이는 글자(이름과 개수)가 이름 안에 그대로 들어가게
        b.setAttribute('aria-pressed', String(pick === t));
        b.disabled = !left;
      });
    }

    // 빈칸을 누르면 고른 말을 놓고, 말을 누르면 집어 든다 (그 말이 다시 골라진다). 말을 끌어 다른 빈칸으로 옮길 수도 있다
    const tap = ([r, c]) => {
      const k = r * n + c;
      if (isWall[k]) return;
      if (placed.has(k)) { pick = placed.get(k); placed.delete(k); }
      else { choose(); if (!pick) { api.toast('놓을 말이 남지 않았습니다. 놓은 말을 눌러 집어 드십시오.'); return; } placed.set(k, pick); }
      draw();
      api.changed();
    };
    let drag = null;
    svg.addEventListener('pointerdown', (ev) => {
      const cell = board.cellAt(ev);
      if (!cell) return;
      ev.preventDefault();
      drag = { from: cell, moved: false };
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      const c = board.cellAt(ev);
      if (c && (c[0] !== drag.from[0] || c[1] !== drag.from[1])) drag.moved = true;
    });
    svg.addEventListener('pointerup', (ev) => {
      if (!drag) return;
      const { from, moved } = drag;
      drag = null;
      const to = board.cellAt(ev), kf = from[0] * n + from[1];
      if (!moved) { tap(from); return; }
      // 놓인 말을 빈칸으로 끌면 옮긴다
      if (to && placed.has(kf)) {
        const kt = to[0] * n + to[1];
        if (!isWall[kt] && !placed.has(kt)) { placed.set(kt, placed.get(kf)); placed.delete(kf); draw(); api.changed(); }
      }
    });
    svg.addEventListener('pointercancel', () => { drag = null; });
    board.keyboard({ tap });
    board.describe = ([r, c]) => {
      const k = r * n + c;
      if (isWall[k]) return '벽';
      const lit = evaluate(p, placed).lit[k];
      return (placed.has(k) ? KINDS[placed.get(k)].name : '빈칸') + (lit ? ', 밝음' : ', 어두움');
    };
    draw();

    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => [...placed],
      load: (s) => { placed = new Map(s); pick = null; draw(); },
      reset: () => { placed = new Map(); pick = null; draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, placed);
        const note = !ev.left ? undefined : ev.dark ? `놓을 말 ${ev.left}개` : `어두운 칸은 없지만 놓을 말 ${ev.left}개가 남았습니다`;
        return { done: ev.done, errors: 0, empty: ev.dark, unit: '어두운 칸', note };
      },
    };
  }

  PZ.register({
    id: 'chess',
    title: '체스 말로 밝히기',
    goal: '주어진 말을 모두 놓아 벽이 아닌 모든 칸을 밝히십시오.',
    rules: [
      '말이 놓인 칸과 그 말이 <b>갈 수 있는 칸</b>이 밝아집니다.',
      '퀸·룩·비숍은 말이나 벽에 <b>막히고</b>, 나이트는 뛰어넘습니다.',
    ],
    howto: [
      '아래에서 말을 고르고 빈칸을 누릅니다.',
      '놓인 말을 누르면 집어 들고, 끌면 옮깁니다.',
      '밝은 칸은 노랑, 어두운 칸은 회색입니다.',
    ],
    diffs: { easy: '5×5', normal: '6×6', hard: '7×7' },
    unique: false,
    generate, solveCount, evaluate, mount,
  });
})();
