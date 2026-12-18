// 공통 도구: 난수, 섞기, 라틴 방진, SVG, 포인터 좌표
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = (G.PZ = G.PZ || {});
  PZ.puzzles = [];
  PZ.register = (p) => PZ.puzzles.push(p);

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
