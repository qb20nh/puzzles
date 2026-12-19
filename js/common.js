// 공통 도구: 난수, 섞기, 라틴 방진, SVG, 포인터 좌표
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = (G.PZ = G.PZ || {});
  PZ.puzzles = [];

  /**
   * 퍼즐 모듈이 PZ.register에 넘기는 모양.
   * @typedef {Object} Puzzle
   * @property {string} id            주소에 쓰는 이름 (#id/난이도/번호)
   * @property {string} title
   * @property {string} rules         규칙 (HTML)
   * @property {string} howto         조작법 (HTML)
   * @property {{easy:string, normal:string, hard:string}} diffs  난이도별 크기 설명
   * @property {(diff:string, rng:()=>number) => any} generate     답이 하나뿐인 문제를 만든다
   * @property {(p:any, limit?:number, budget?:number) => number} solveCount  답 개수 (limit에서 멈춤, 예산을 넘으면 -1)
   * @property {boolean} [unique]    false면 답이 하나일 필요가 없는 퍼즐 (블록 밀기 등): solveCount는 풀 수 있으면 1 이상
   * @property {(p:any, state:any) => Object} evaluate             규칙으로 검사 (미리 정한 답과 비교하지 않음)
   * @property {(root:Element, p:any, api:MountApi) => Mounted} mount
   *
   * @typedef {Object} MountApi
   * @property {Element} pad                  숫자판 등을 넣을 자리
   * @property {() => void} changed           사용자가 판을 바꿨을 때
   * @property {(msg:string) => void} toast
   *
   * @typedef {Object} Mounted
   * @property {() => void} reset
   * @property {(ev:KeyboardEvent) => boolean} key  처리했으면 true
   * @property {() => {done:boolean, errors:number, empty:number, unit?:string, note?:string}} check
   */
  const REQUIRED = ['id', 'title', 'rules', 'howto', 'diffs', 'generate', 'solveCount', 'evaluate', 'mount'];
  PZ.register = (p) => {
    const missing = REQUIRED.filter((k) => !(k in p));
    if (missing.length) throw new Error(`퍼즐 ${p.id || '?'}: ${missing.join(', ')} 없음`);
    PZ.puzzles.push(p);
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
  PZ.clone = (o) => JSON.parse(JSON.stringify(o));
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
    let path = [];
    for (let i = 0; i < h; i++)
      for (let j = 0; j < w; j++) path.push(i * w + (i % 2 ? w - 1 - j : j));
    const nb = (c) => {
      const y = (c / w) | 0, x = c % w, out = [];
      if (y > 0) out.push(c - w);
      if (y < h - 1) out.push(c + w);
      if (x > 0) out.push(c - 1);
      if (x < w - 1) out.push(c + 1);
      return out;
    };
    const iters = h * w * 60;
    const idx = new Int32Array(h * w);
    for (let it = 0; it < iters; it++) {
      if (r() < 0.5) path.reverse();
      path.forEach((c, i) => (idx[c] = i));
      const L = path.length - 1, end = path[L];
      const cands = nb(end).filter((c) => c !== path[L - 1]);
      if (!cands.length) continue;
      const i = idx[cands[PZ.randInt(r, cands.length)]];
      path = path.slice(0, i + 1).concat(path.slice(i + 1).reverse());
    }
    return path;
  };

  // 두 칸 사이를 곧게 지나는 칸들 (끝 칸 포함, 시작 칸 제외). 빨리 끌어 건너뛴 칸을 채울 때 씀
  PZ.cellsBetween = ([r1, c1], [r2, c2]) => {
    const k = Math.max(Math.abs(r2 - r1), Math.abs(c2 - c1)), out = [];
    for (let t = 1; t <= k; t++) out.push([Math.round(r1 + ((r2 - r1) * t) / k), Math.round(c1 + ((c2 - c1) * t) / k)]);
    return out;
  };

  // 시간 제한이 있는 반복 (생성기용)
  PZ.deadline = (ms) => {
    const t0 = Date.now();
    return () => Date.now() - t0 > ms;
  };

  // ---------- 화면 도구 ----------
  const NS = 'http://www.w3.org/2000/svg';
  PZ.el = (tag, attrs, parent, text) => {
    const svgTags = PZ.svgTags;
    const e = svgTags.has(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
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

  // 격자 판: SVG를 만들고 포인터 위치를 칸으로 바꿔 준다.
  // cell: 칸 크기, gap: 칸 사이 간격, pad 또는 left/top/right/bottom: 판 둘레 여백
  PZ.board = (root, { rows, cols, cell = 10, gap = 0, pad = 1, left = pad, top = pad, right = pad, bottom = pad, cls = 'board' }) => {
    const step = cell + gap;
    const W = left + cols * step - gap + right, H = top + rows * step - gap + bottom;
    const svg = PZ.el('svg', { viewBox: `0 0 ${W} ${H}`, class: cls }, root);
    // 터치 화면: 두 번째 손가락과 마우스 오른쪽·가운데 단추는 무시하고, 길게 누를 때 뜨는 메뉴를 막는다
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
      svg.addEventListener(t, (ev) => { if (!ev.isPrimary || (t === 'pointerdown' && ev.button > 0)) ev.stopImmediatePropagation(); }, true);
    svg.addEventListener('contextmenu', (ev) => ev.preventDefault());
    return {
      svg,
      point: (ev) => PZ.svgPoint(svg, ev),
      // 포인터 아래 칸 [r, c]. 판 밖이면 null (clamp면 가장 가까운 칸)
      cellAt(ev, clamp) {
        const pt = PZ.svgPoint(svg, ev);
        let c = Math.floor((pt.x - left + gap / 2) / step), r = Math.floor((pt.y - top + gap / 2) / step);
        if (clamp) { c = Math.max(0, Math.min(cols - 1, c)); r = Math.max(0, Math.min(rows - 1, r)); }
        return r >= 0 && r < rows && c >= 0 && c < cols ? [r, c] : null;
      },
      clear: () => { svg.textContent = ''; },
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
  };

  // 칸 상태 칠하기: 누르면 next 상태로 바꾸고, 누른 채 끌면 지나는 칸을 같은 상태로 칠한다
  // 빠르게 끌 때 여러 칸을 지나도 화면은 한 프레임에 한 번만 다시 그린다 (느린 휴대폰)
  PZ.paintCells = (board, { get, set, next = (v) => (v + 1) % 3, locked = () => false, draw, changed }) => {
    let paint = 0, frame = 0;
    const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
    const now = () => { if (frame) { cancelAnimationFrame(frame); frame = 0; } draw(); };
    PZ.dragCells(board, {
      down: (c) => { if (locked(c)) return false; paint = next(get(c)); set(c, paint); now(); },
      over: (c) => { if (!locked(c)) { set(c, paint); later(); } },
      up: () => { now(); changed(); },
    });
  };

  // 구역 경계를 굵은 선으로 (조각 스도쿠·왕관 놓기)
  PZ.regionWalls = (svg, region, S, M) => {
    const h = region.length, w = region[0].length;
    for (let r = 0; r < h; r++)
      for (let c = 0; c < w; c++) {
        const x = M + c * S, y = M + r * S;
        if (c < w - 1 && region[r][c] !== region[r][c + 1]) PZ.el('line', { x1: x + S, y1: y, x2: x + S, y2: y + S, class: 'qwall' }, svg);
        if (r < h - 1 && region[r][c] !== region[r + 1][c]) PZ.el('line', { x1: x, y1: y + S, x2: x + S, y2: y + S, class: 'qwall' }, svg);
      }
  };

  // 선 잇기용 색 (흑백 인쇄 느낌을 해치지 않게 차분한 색)
  PZ.COLORS = ['#d1495b', '#2e86ab', '#3c9d5d', '#e08e0b', '#7b4fa8', '#1f9e95', '#c2549d', '#6b7a2b', '#a0522d', '#4a5fc1', '#8c8c8c', '#b8860b'];

  // 숫자판 (빌딩/부등호/1부터 N까지)
  PZ.keypad = (container, keys, onKey) => {
    const pad = PZ.el('div', { class: 'keypad' }, container);
    for (const k of keys) {
      const b = PZ.el('button', { type: 'button', class: 'key' + (k.cls ? ' ' + k.cls : '') }, pad, k.label);
      b.addEventListener('click', () => onKey(k.value));
    }
    return pad;
  };
})();
