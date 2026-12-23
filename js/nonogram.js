// 네모 로직 (노노그램)
// 문제: { h, w, rows: [[블록 길이...]...], cols: [...] }
// 칸 값: -1 모름, 0 빈칸(×), 1 칠함
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const blocksOf = (line) => {
    const out = [];
    let run = 0;
    for (const v of line) {
      if (v === 1) run++;
      else if (run) { out.push(run); run = 0; }
    }
    if (run) out.push(run);
    return out;
  };

  // 한 줄 풀기: 단서와 지금 아는 칸으로, 칸마다 칠할 수 있는지/비울 수 있는지 구한다.
  // 모순이면 null, 아니면 새 줄을 돌려준다.
  function solveLine(clue, cells) {
    const L = cells.length, k = clue.length;
    const emptyPre = new Int32Array(L + 1); // 앞에서부터 확실한 빈칸 수
    for (let i = 0; i < L; i++) emptyPre[i + 1] = emptyPre[i] + (cells[i] === 0 ? 1 : 0);
    const fits = (s, len) => s + len <= L && emptyPre[s + len] - emptyPre[s] === 0 && (s + len === L || cells[s + len] !== 1);
    const next = (s, len) => (s + len === L ? L : s + len + 1);
    // f[i][j]: 앞 j개 블록을 [0,i)에 놓을 수 있음 (i는 다음 칸이 자유로운 자리)
    const f = Array.from({ length: L + 2 }, () => new Uint8Array(k + 1));
    f[0][0] = 1;
    for (let i = 0; i <= L; i++)
      for (let j = 0; j <= k; j++) {
        if (!f[i][j] || i === L) continue;
        if (cells[i] !== 1) f[i + 1][j] = 1;
        if (j < k && fits(i, clue[j])) f[next(i, clue[j])][j + 1] = 1;
      }
    if (!f[L][k]) return null;
    // g[i][j]: j번째부터의 블록을 [i,L)에 놓을 수 있음
    const g = Array.from({ length: L + 2 }, () => new Uint8Array(k + 1));
    g[L][k] = 1;
    for (let i = L - 1; i >= 0; i--)
      for (let j = k; j >= 0; j--) {
        if (cells[i] !== 1 && g[i + 1][j]) g[i][j] = 1;
        if (j < k && fits(i, clue[j]) && g[next(i, clue[j])][j + 1]) g[i][j] = 1;
      }
    const canEmpty = new Uint8Array(L), fillDiff = new Int32Array(L + 1);
    for (let i = 0; i < L; i++)
      for (let j = 0; j <= k; j++) {
        if (f[i][j] && cells[i] !== 1 && g[i + 1][j]) canEmpty[i] = 1;
        if (j < k && f[i][j] && fits(i, clue[j]) && g[next(i, clue[j])][j + 1]) {
          fillDiff[i]++; fillDiff[i + clue[j]]--;
          if (i + clue[j] < L) canEmpty[i + clue[j]] = 1; // 블록 뒤 띄우는 칸
        }
      }
    const out = cells.slice();
    let acc = 0;
    for (let i = 0; i < L; i++) {
      acc += fillDiff[i];
      const canFill = acc > 0;
      if (!canFill && !canEmpty[i]) return null;
      if (canFill && !canEmpty[i]) out[i] = 1;
      else if (!canFill && canEmpty[i]) out[i] = 0;
    }
    return out;
  }

  // 줄 풀기를 되풀이. 모순이면 false
  function propagate(p, g) {
    const { h, w } = p;
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < h; i++) {
        const row = g.slice(i * w, i * w + w);
        if (!row.includes(-1)) { if (blocksOf(row).join() !== p.rows[i].join()) return false; continue; }
        const res = solveLine(p.rows[i], row);
        if (!res) return false;
        for (let j = 0; j < w; j++) if (res[j] !== row[j]) { g[i * w + j] = res[j]; changed = true; }
      }
      for (let j = 0; j < w; j++) {
        const col = [];
        for (let i = 0; i < h; i++) col.push(g[i * w + j]);
        if (!col.includes(-1)) { if (blocksOf(col).join() !== p.cols[j].join()) return false; continue; }
        const res = solveLine(p.cols[j], col);
        if (!res) return false;
        for (let i = 0; i < h; i++) if (res[i] !== col[i]) { g[i * w + j] = res[i]; changed = true; }
      }
    }
    return true;
  }

  function solveCount(p, limit = 2, budget = 2e4) {
    let count = 0, nodes = 0;
    const rec = (g) => {
      if (++nodes > budget) return true;
      if (!propagate(p, g)) return false;
      const k = g.indexOf(-1);
      if (k < 0) { count++; return count >= limit; }
      for (const v of [1, 0]) {
        const h = g.slice();
        h[k] = v;
        if (rec(h)) return true;
      }
      return false;
    };
    rec(new Array(p.h * p.w).fill(-1));
    return nodes > budget ? -1 : count;
  }

  // 줄 풀기만으로 끝까지 풀리는지 (= 찍지 않고 풀 수 있고 답이 하나)
  function lineSolvable(p) {
    const g = new Array(p.h * p.w).fill(-1);
    return propagate(p, g) && !g.includes(-1);
  }

  const DIFF = { easy: { n: 7, fill: 0.6 }, normal: { n: 10, fill: 0.58 }, hard: { n: 15, fill: 0.56 } };

  function clues(grid, h, w) {
    const rows = [], cols = [];
    for (let i = 0; i < h; i++) rows.push(blocksOf(grid.slice(i * w, i * w + w)));
    for (let j = 0; j < w; j++) cols.push(blocksOf(PZ.range(h).map((i) => grid[i * w + j])));
    return { rows, cols };
  }

  // 무작위 그림을 만들고, 이웃을 보고 한 번 다듬어 덩어리지게 한 뒤, 찍지 않고 풀리는 것만 낸다
  function generate(diff, r) {
    const { n, fill } = DIFF[diff];
    for (;;) {
      let grid = PZ.range(n * n).map(() => (r() < fill ? 1 : 0));
      grid = grid.map((v, c) => {
        const y = (c / n) | 0, x = c % n;
        let s = 0, t = 0;
        for (const [dy, dx] of PZ.DIRS) {
          const a = y + dy, b = x + dx;
          if (a >= 0 && a < n && b >= 0 && b < n) { t++; s += grid[a * n + b]; }
        }
        return r() < 0.35 ? (s * 2 > t ? 1 : s * 2 < t ? 0 : v) : v;
      });
      const p = { h: n, w: n, ...clues(grid, n, n) };
      if (lineSolvable(p)) return p;
    }
  }

  // 틀린 줄에서 빨갛게 할 단서 수의 자리. 풀이를 대신 알려 주지 않도록, 이미 정해진 것만 본다:
  // 줄 끝에서부터 모름 칸 없이 이어진 구간에서, 양쪽이 ×나 판 끝으로 막힌 칠한 덩어리는 몇 번째 수인지 정해지므로
  // 그 길이가 단서와 다르면 그 수만. 그런 덩어리가 없으면 줄의 단서 모두 (cells: 1 칠함, 0 ×, -1 모름)
  function blame(clue, cells) {
    const L = cells.length, k = clue.length, all = k ? clue.map((_, i) => i) : [0], bad = new Set();
    for (const dir of [1, -1]) {
      let i = dir > 0 ? 0 : L - 1, t = 0;
      const inside = (x) => x >= 0 && x < L;
      while (inside(i) && cells[i] !== -1) {
        if (cells[i] !== 1) { i += dir; continue; }
        let j = i;
        while (inside(j) && cells[j] === 1) j += dir;
        if (inside(j) && cells[j] === -1) break; // 덩어리 끝이 모름 칸: 길이가 아직 정해지지 않음
        if (t >= k) return all; // 단서보다 덩어리가 많다
        const at = dir > 0 ? t : k - 1 - t;
        if (Math.abs(j - i) !== clue[at]) bad.add(at);
        t++; i = j;
      }
    }
    return bad.size ? [...bad] : all;
  }

  // 규칙 검사: 줄마다 칠한 칸의 묶음이 단서와 같은지. 더 칠해서는 단서에 맞출 수 없으면(많이 칠했으면) 바로 오류,
  // 모자란 것(× 표시 때문에 맞출 수 없는 것도)은 그 줄을 다 정한 다음에만 오류로 본다.
  // rowErr·colErr: 틀린 줄에서 실제로 어긋난 단서 수의 자리
  function evaluate(p, g) {
    const { h, w } = p;
    const rowOk = [], colOk = [], rowBad = [], colBad = [], rowErr = [], colErr = [];
    /** 줄의 상태. 다 정한 줄이 아니면 ×는 아직 모르는 칸으로 본다 */
    const line = (idx) => { const full = idx.every((k) => g[k]); return idx.map((k) => (g[k] === 1 ? 1 : full ? 0 : -1)); };
    for (let i = 0; i < h; i++) {
      const idx = PZ.range(w).map((j) => i * w + j);
      rowOk[i] = blocksOf(idx.map((k) => (g[k] === 1 ? 1 : 0))).join() === p.rows[i].join();
      rowBad[i] = !rowOk[i] && !solveLine(p.rows[i], line(idx));
      rowErr[i] = rowBad[i] ? blame(p.rows[i], line(idx)) : [];
    }
    for (let j = 0; j < w; j++) {
      const idx = PZ.range(h).map((i) => i * w + j);
      colOk[j] = blocksOf(idx.map((k) => (g[k] === 1 ? 1 : 0))).join() === p.cols[j].join();
      colBad[j] = !colOk[j] && !solveLine(p.cols[j], line(idx));
      colErr[j] = colBad[j] ? blame(p.cols[j], line(idx)) : [];
    }
    const errors = rowBad.filter(Boolean).length + colBad.filter(Boolean).length;
    const left = rowOk.filter((x) => !x).length + colOk.filter((x) => !x).length;
    return { rowOk, colOk, rowBad, colBad, rowErr, colErr, errors, left, done: left === 0 };
  }

  // 단서 글자 크기와 자리. 375px 휴대폰(판 폭 343px)에서도 단서가 14px 이상이 되게 판마다 정한다:
  // 굵은 14px 글자는 APCA 권장값이 Lc 75라서 흐린 색(맞춘 줄)과 빨강(틀린 줄)도 넘는다. 12px 아래는 어떤 색으로도 못 넘는다.
  // 가로 단서는 숫자 자릿수만큼만 자리를 차지하고, 글자가 커지면 칸(S)은 그만큼 작아진다
  const S = 10, PHONE = 343, MIN_PX = 14, DIGIT = 0.62, GAP = 0.4, LINE = 1.05;
  const nums = (cl) => (cl.length ? cl : [0]);
  const span = (v) => String(v).length * DIGIT + GAP; // 글자 크기 1에 대한 단서 하나의 폭
  function layout(p) {
    const rowSpan = Math.max(...p.rows.map((cl) => nums(cl).reduce((s, v) => s + span(v), 0)));
    const maxC = Math.max(...p.cols.map((cl) => nums(cl).length));
    const W = 2 + p.w * S + 1; // 판 폭 (가로 단서 자리 빼고)
    // F * PHONE / (rowSpan * F + W) >= MIN_PX 를 F로 푼다
    const F = Math.max(4.4, (MIN_PX * W) / (PHONE - MIN_PX * rowSpan));
    const OX = rowSpan * F + 2, OY = maxC * F * LINE + 2;
    return { F, OX, OY, px: (F * PHONE) / (OX + p.w * S + 1) };
  }

  function mount(root, p, api) {
    const { h, w } = p;
    const { F, OX, OY } = layout(p);
    const board = PZ.board(root, { rows: h, cols: w, cell: S, left: OX, top: OY, right: 1, bottom: 1, cls: 'board wide' }), { svg } = board;
    svg.style.setProperty('--nf', `${F}px`);
    const fit = S - 0.8; // 두 자리 세로 단서가 칸보다 넓으면 칸 폭에 맞춰 좁힌다 (글자 높이는 그대로)
    // 값: 0 빈칸, 1 칠함, 2 ×표
    let g = new Array(h * w).fill(0);
    PZ.paintCells(board, { // 빈칸 → 칠함 → × → 빈칸
      get: ([r, c]) => g[r * w + c], set: ([r, c], v) => (g[r * w + c] = v), draw, changed: api.changed,
    });
    board.describe = ([r, c]) => ['빈칸', '칠함', '×'][g[r * w + c]] + `, 가로 단서 ${p.rows[r].join(' ') || 0}, 세로 단서 ${p.cols[c].join(' ') || 0}`;
    function draw() {
      board.clear();
      const ev = evaluate(p, g);
      p.rows.forEach((cl, i) => {
        const cls = (t) => 'nclue' + (ev.rowOk[i] ? ' ok' : ev.rowErr[i].includes(t) ? ' err' : '');
        let x = OX - 2;
        const list = nums(cl);
        for (let t = list.length - 1; t >= 0; t--) {
          const v = list[t], s = span(v) * F;
          PZ.el('text', { x: x - s / 2, y: OY + i * S + S / 2, class: cls(t) }, svg, v);
          x -= s;
        }
      });
      p.cols.forEach((cl, j) => {
        const cls = (t) => 'nclue' + (ev.colOk[j] ? ' ok' : ev.colErr[j].includes(t) ? ' err' : ''), list = nums(cl);
        list.forEach((v, t) => {
          const wide = !PZ.lens && String(v).length * DIGIT * F > fit;
          PZ.el('text', { x: OX + j * S + S / 2, y: OY - 2 - (list.length - t - 0.5) * F * LINE, class: cls(t), ...(wide && { textLength: fit, lengthAdjust: 'spacingAndGlyphs' }) }, svg, v);
        });
      });
      // 빈 칸은 바탕 하나로, 칠한 칸만 따로 그린다 (칸이 225개라 하나씩 만들면 느린 휴대폰이 멈칫한다)
      PZ.el('rect', { x: OX, y: OY, width: w * S, height: h * S, class: 'ncell' }, svg);
      g.forEach((v, k) => { if (v === 1) PZ.el('rect', { x: OX + (k % w) * S, y: OY + ((k / w) | 0) * S, width: S, height: S, class: 'ncell on' }, svg); });
      // 칠한 칸끼리도 칸 수를 셀 수 있게 선을 남기되, 칠한 칸 사이 선은 어둡게
      PZ.cellLines(svg, h, w, S, OX, OY, (a, b) => (g[a] === 1 && g[b] === 1 ? 'on' : false));
      for (let r = 0; r < h; r++)
        for (let c = 0; c < w; c++) {
          const v = g[r * w + c], x = OX + c * S, y = OY + r * S;
          if (v === 2) PZ.el('path', { d: `M${x + 3.4},${y + 3.4}L${x + 6.6},${y + 6.6}M${x + 6.6},${y + 3.4}L${x + 3.4},${y + 6.6}`, class: 'qx' }, svg);
        }
      // 5칸마다 굵은 선
      for (let t = 5; t < w; t += 5) PZ.el('line', { x1: OX + t * S, y1: OY, x2: OX + t * S, y2: OY + h * S, class: 'nfive' }, svg);
      for (let t = 5; t < h; t += 5) PZ.el('line', { x1: OX, y1: OY + t * S, x2: OX + w * S, y2: OY + t * S, class: 'nfive' }, svg);
      board.frame();
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => g,
      load: (s) => { g = s; draw(); },
      reset: () => { g = new Array(h * w).fill(0); draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, g);
        return { done: ev.done, errors: ev.errors, empty: ev.left, unit: '줄' };
      },
    };
  }

  PZ.register({
    id: 'nonogram',
    title: '네모 로직',
    goal: '숫자에 맞게 칸을 칠해 그림을 완성하십시오.',
    rules: [
      '줄 옆·위의 숫자는 그 줄에서 <b>칠한 칸이 이어진 길이</b>를 차례대로 적은 것입니다.',
      '묶음 사이에는 빈칸이 <b>하나 이상</b> 있습니다.',
    ],
    howto: [
      '누를 때마다 칠함 → × → 빈칸으로 바뀝니다. ×는 "비어 있음" 메모입니다.',
      '끌면 이어 칠합니다. 맞춘 줄의 숫자는 흐려집니다.',
    ],
    diffs: { easy: '7×7', normal: '10×10', hard: '15×15' },
    generate, solveCount, evaluate, mount, layout,
  });
})();
