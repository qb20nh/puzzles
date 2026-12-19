// 셈 길 나누기
// 문제: { n, cells: ['3', '+', '×', ...] (길이 n*n, 숫자 1~9 또는 '+'·'×'), targets: [오름차순 목표 수] }
// 판 전체를 숫자·기호·숫자·…·숫자로 번갈아 이어지는 길로 남김없이 나눈다. 길마다 계산한 값(곱셈 먼저)이 목표 수와 하나씩 맞아야 한다.
// 덧셈과 곱셈만 쓰고 곱셈을 먼저 하므로 길을 어느 쪽에서 읽어도 값이 같다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const isNum = (v) => v !== '+' && v !== '×';
  // 곱셈 먼저: 덧셈으로 나뉜 곱들의 합
  function valueOf(cells, path) {
    let sum = 0, prod = +cells[path[0]];
    for (let i = 1; i < path.length; i += 2) {
      const d = +cells[path[i + 1]];
      if (cells[path[i]] === '+') { sum += prod; prod = d; } else prod *= d;
    }
    return sum + prod;
  }
  const neighbours = (n) => PZ.neighbours(n, n);

  // 길이 맞는 모양인지: 숫자로 시작·끝, 숫자와 기호가 번갈아, 세 칸 이상, 가로·세로로 붙어 있음
  function wellFormed(p, path) {
    const { n, cells } = p;
    if (path.length < 3 || path.length % 2 === 0) return false;
    for (let i = 0; i < path.length; i++) {
      if (isNum(cells[path[i]]) !== (i % 2 === 0)) return false;
      if (i && Math.abs(((path[i] / n) | 0) - ((path[i - 1] / n) | 0)) + Math.abs((path[i] % n) - (path[i - 1] % n)) !== 1) return false;
    }
    return true;
  }

  // 답 세기 (정확 덮기). 목표 수가 되는 길을 모두 모아 두고, 덮을 길이 가장 적은 빈칸부터 고른다
  function solveCount(p, limit = 2, budget = 5e6) {
    const { n, cells, targets } = p, N = n * n, nb = neighbours(n);
    const top = Math.max(...targets), want = new Set(targets), maxLen = p.maxLen || 9;
    const cands = [];
    const byCell = PZ.range(N).map(() => []);
    const path = [], used = new Uint8Array(N);
    const walk = (c, sum, prod) => {
      const v = sum + prod;
      if (v > top) return; // 값은 길이 길어질수록 줄지 않는다
      if (path.length >= 3 && c > path[0] && want.has(v)) { // 같은 길을 두 번 세지 않게 (끝 번호가 큰 쪽에서만)
        const k = cands.length;
        cands.push({ cells: path.slice(), v });
        for (const x of path) byCell[x].push(k);
      }
      if (path.length + 2 > maxLen) return;
      for (const s of nb[c]) {
        if (used[s] || isNum(cells[s])) continue;
        used[s] = 1; path.push(s);
        for (const d of nb[s]) {
          if (used[d] || !isNum(cells[d])) continue;
          used[d] = 1; path.push(d);
          if (cells[s] === '+') walk(d, sum + prod, +cells[d]); else walk(d, sum, prod * +cells[d]);
          path.pop(); used[d] = 0;
        }
        path.pop(); used[s] = 0;
      }
    };
    for (let c = 0; c < N; c++) if (isNum(cells[c])) { used[c] = 1; path.push(c); walk(c, 0, +cells[c]); path.pop(); used[c] = 0; }

    const left = new Map();
    for (const t of targets) left.set(t, (left.get(t) || 0) + 1);
    const cover = new Uint8Array(N);
    let count = 0, nodes = 0, free = N;
    const fits = (k) => left.get(cands[k].v) > 0 && cands[k].cells.every((x) => !cover[x]);
    const rec = () => {
      if (++nodes > budget) return true;
      if (!free) { count++; return count >= limit; }
      let best = null;
      for (let c = 0; c < N; c++) {
        if (cover[c]) continue;
        const opts = byCell[c].filter(fits);
        if (!opts.length) return false;
        if (!best || opts.length < best.length) { best = opts; if (opts.length === 1) break; }
      }
      for (const k of best) {
        const { cells: cs, v } = cands[k];
        for (const x of cs) cover[x] = 1;
        free -= cs.length; left.set(v, left.get(v) - 1);
        const stop = rec();
        for (const x of cs) cover[x] = 0;
        free += cs.length; left.set(v, left.get(v) + 1);
        if (stop) return true;
      }
      return false;
    };
    rec();
    return nodes > budget ? -1 : count;
  }

  const DIFF = {
    easy: { n: 4, lens: [3, 5], top: 30 },
    normal: { n: 5, lens: [3, 5, 7], top: 45 },
    hard: { n: 6, lens: [3, 5, 7], top: 60 },
  };

  // 판을 길이가 홀수인 길로 나눈다. 남은 빈칸 덩어리가 1·2·4칸이면 (홀수 길이 3·5·7…로 못 채우므로) 되돌린다
  function partition(n, lens, r) {
    const N = n * n, nb = neighbours(n), own = new Int16Array(N).fill(-1), paths = [];
    const okRest = () => {
      const seen = new Uint8Array(N);
      for (let s = 0; s < N; s++) {
        if (own[s] >= 0 || seen[s]) continue;
        let size = 0;
        const st = [s];
        seen[s] = 1;
        while (st.length) { const c = st.pop(); size++; for (const d of nb[c]) if (own[d] < 0 && !seen[d]) { seen[d] = 1; st.push(d); } }
        if (size === 1 || size === 2 || size === 4) return false;
      }
      return true;
    };
    let tries = 0;
    const rec = () => {
      if (++tries > 4000) return false;
      const f = own.indexOf(-1);
      if (f < 0) return true;
      for (const L of PZ.shuffle(r, lens.slice())) {
        const path = [f];
        own[f] = paths.length;
        const grow = () => {
          if (path.length === L) {
            if (!okRest()) return false;
            paths.push(path.slice());
            if (rec()) return true;
            paths.pop();
            return false;
          }
          for (const d of PZ.shuffle(r, nb[path[path.length - 1]].slice())) {
            if (own[d] >= 0) continue;
            own[d] = paths.length; path.push(d);
            if (grow()) return true;
            path.pop(); own[d] = -1;
            if (tries > 4000) return false;
          }
          return false;
        };
        if (grow()) return true;
        own[f] = -1;
      }
      return false;
    };
    return rec() ? paths : null;
  }

  function generate(diff, r) {
    const { n, lens, top } = DIFF[diff];
    for (;;) {
      const paths = partition(n, lens, r);
      if (!paths) continue;
      // 같은 나누기에 수를 몇 번 다시 넣어 본다
      for (let t = 0; t < 12; t++) {
        const cells = new Array(n * n);
        let ok = true;
        const targets = [];
        for (const path of paths) {
          let v;
          for (let a = 0; a < 20; a++) {
            path.forEach((c, i) => { cells[c] = i % 2 ? (PZ.randInt(r, 10) < 4 ? '×' : '+') : String(1 + PZ.randInt(r, 9)); });
            v = valueOf(cells, path);
            if (v <= top) break;
          }
          if (v > top) { ok = false; break; }
          targets.push(v);
        }
        if (!ok) continue;
        targets.sort((a, b) => a - b);
        const p = { n, cells, targets, maxLen: Math.max(...lens) };
        if (solveCount(p, 2, 2e5) === 1) return p;
      }
    }
  }

  // 규칙 검사. paths: 칸 번호 배열들 (그리다 만 길 포함)
  function evaluate(p, paths) {
    const left = new Map();
    for (const t of p.targets) left.set(t, (left.get(t) || 0) + 1);
    const covered = new Set();
    const info = paths.map((pt) => {
      for (const c of pt) covered.add(c);
      if (!wellFormed(p, pt)) return { v: null, ok: false, open: true };
      const v = valueOf(p.cells, pt);
      const ok = left.get(v) > 0;
      if (ok) left.set(v, left.get(v) - 1);
      return { v, ok, open: false };
    });
    const hit = new Map(); // 맞춘 목표 수: 값 → 개수
    for (const t of p.targets) hit.set(t, (hit.get(t) || 0) + 1);
    for (const [t, k] of left) hit.set(t, hit.get(t) - k);
    const empty = p.n * p.n - covered.size;
    const bad = info.filter((x) => !x.open && !x.ok).length;
    const open = info.filter((x) => x.open).length;
    const unused = [...left.values()].reduce((s, k) => s + k, 0);
    return { info, hit, empty, bad, open, unused, done: !empty && !bad && !open && !unused };
  }

  function mount(root, p, api) {
    const { n, cells } = p, N = n * n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let paths = [];
    let drag = null; // { k }: 지금 그리는 길
    const ownerOf = (c) => paths.findIndex((pt) => pt.includes(c));
    const adj = (a, b) => Math.abs(((a / n) | 0) - ((b / n) | 0)) + Math.abs((a % n) - (b % n)) === 1;
    const cellNo = ([r, c]) => r * n + c;
    const tidy = () => { paths = paths.filter((pt) => pt.length > 1); };
    // 길마다 색이 따라다닌다 (다른 길을 지워도 바뀌지 않게): 배열을 바꿔 끼울 때 색 번호(.col)를 옮긴다
    const put = (k, arr) => { arr.col = paths[k].col; paths[k] = arr; };
    const freeColor = () => { const used = new Set(paths.map((pt) => pt.col)); let i = 0; while (used.has(i)) i++; return i; };

    // 칸 c에서 그리기 시작: 길의 첫 칸이면 그 끝에서 이어 그리게 길을 뒤집고, 길 가운데면 그 칸 뒤를 지우고 잇는다.
    // 빈 숫자 칸이면 새 길. 기호 빈칸에서는 시작하지 않는다
    const start = (c) => {
      const k = ownerOf(c);
      if (k >= 0) {
        const pt = paths[k], i = pt.indexOf(c);
        put(k, i === 0 ? pt.toReversed() : pt.slice(0, i + 1));
        drag = { k };
      } else {
        if (!isNum(cells[c])) return false;
        const pt = [c];
        pt.col = freeColor();
        paths.push(pt);
        drag = { k: paths.length - 1 };
      }
      draw();
      return true;
    };
    // 한 칸 잇기: 되돌아가면 지우고, 숫자·기호가 번갈아 맞으면 늘린다 (다른 길을 지나면 그 길을 끊는다)
    const stepTo = (c) => {
      const pt = paths[drag.k], i = pt.indexOf(c);
      if (i >= 0) { put(drag.k, pt.slice(0, i + 1)); return true; }
      if (!adj(pt[pt.length - 1], c)) return false;
      if (isNum(cells[c]) === isNum(cells[pt[pt.length - 1]])) return false;
      const o = ownerOf(c);
      if (o >= 0) put(o, paths[o].slice(0, paths[o].indexOf(c)));
      pt.push(c);
      return true;
    };
    const end = () => {
      if (!drag) return;
      drag = null;
      tidy(); // 한 칸만 남은 길은 버린다
      draw();
      api.changed();
    };
    // 누르기만 하면: 길의 첫 칸이면 길을 지우고, 길 가운데면 그 뒤를 지운다
    const tap = (c) => {
      const k = ownerOf(c);
      if (k >= 0 && paths[k][0] === c) { paths.splice(k, 1); draw(); api.changed(); return; }
      if (start(c)) end();
    };
    // 포인터: 누른 채 다른 칸으로 옮겨 가야 그리기 시작한다 (옮기지 않고 떼면 누르기)
    let press = null;
    svg.addEventListener('pointerdown', (ev) => {
      const at = board.cellAt(ev);
      if (!at) return;
      ev.preventDefault();
      press = { c: cellNo(at) };
      svg.setPointerCapture(ev.pointerId);
    });
    svg.addEventListener('pointermove', (ev) => {
      if (!press) return;
      const at = board.cellAt(ev);
      if (!at) return;
      const c = cellNo(at);
      if (!drag) {
        if (c === press.c) return;
        if (!start(press.c)) { press = null; return; }
      }
      const pt = paths[drag.k], head = pt[pt.length - 1];
      if (c === head) return;
      // 빨리 끌어 칸을 건너뛰었으면 한 칸씩 따라간다
      for (const x of PZ.cellsBetween([(head / n) | 0, head % n], at)) if (!stepTo(cellNo(x))) break;
      draw();
    });
    svg.addEventListener('pointerup', () => {
      if (!press) return;
      const { c } = press;
      press = null;
      if (drag) end(); else tap(c);
    });
    svg.addEventListener('pointercancel', () => { press = null; end(); });

    board.keyboard({
      tap: (at) => tap(cellNo(at)),
      drag: {
        down: (at) => start(cellNo(at)),
        over: (at) => { if (drag && stepTo(cellNo(at))) draw(); },
        up: end,
      },
    });
    PZ.stepPad(board, api.pad, '잇기');
    const list = PZ.el('ul', { class: 'stargets', 'aria-label': '목표 수' }, api.pad);
    board.describe = (at) => {
      const c = cellNo(at), k = ownerOf(c), sign = { '+': '더하기', '×': '곱하기' }[cells[c]];
      let s = sign || `숫자 ${cells[c]}`;
      if (k >= 0) {
        const x = evaluate(p, paths).info[k];
        s += `, ${k + 1}번 길` + (x.open ? ', 그리는 중' : `, 값 ${x.v}` + (x.ok ? '' : ', 맞는 목표 없음'));
      }
      return s;
    };

    const center = (c) => [M + (c % n) * S + S / 2, M + ((c / n) | 0) * S + S / 2];
    const color = (k) => PZ.COLORS[paths[k].col % PZ.COLORS.length];
    function draw() {
      board.clear();
      const ev = evaluate(p, paths);
      for (let c = 0; c < N; c++) {
        const k = ownerOf(c), [x, y] = center(c);
        PZ.el('rect', { x: x - S / 2, y: y - S / 2, width: S, height: S, class: isNum(cells[c]) ? 'cell' : 'cell ssign', style: k >= 0 ? `fill:${color(k)}24` : undefined }, svg);
      }
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
      paths.forEach((pt, k) => {
        if (pt.length < 2) return;
        const x = ev.info[k];
        PZ.el('path', { d: 'M' + pt.map((c) => center(c).join(',')).join('L'), class: 'spath' + (!x.open && !x.ok ? ' bad' : ''), style: `stroke:${color(k)}` }, svg);
      });
      for (let c = 0; c < N; c++) {
        const [x, y] = center(c);
        PZ.el('text', { x, y: y + (isNum(cells[c]) ? 0 : -0.3), class: isNum(cells[c]) ? 'num snum' : 'num ssym' }, svg, cells[c]);
      }
      // 다 그린 길의 값: 끝 칸 오른쪽 위에. 맞는 목표가 없으면 밑줄 (빨간색만으로 알리지 않게)
      paths.forEach((pt, k) => {
        const x = ev.info[k];
        if (x.open) return;
        const last = pt[pt.length - 1], [cx, cy] = center(last);
        PZ.el('text', { x: cx + S / 2 - 1.9, y: cy - S / 2 + 1.9, class: 'sval' + (x.ok ? '' : ' err') }, svg, x.v);
      });
      list.textContent = '';
      const hit = new Map(ev.hit);
      for (const t of p.targets) {
        const on = hit.get(t) > 0;
        if (on) hit.set(t, hit.get(t) - 1);
        const li = PZ.el('li', { class: on ? 'on' : '' }, list, on ? `✓ ${t}` : String(t));
        li.setAttribute('aria-label', `${t}${on ? ', 맞춤' : ''}`);
      }
    }
    draw();
    return {
      reset: () => { paths = []; drag = null; draw(); api.changed(); },
      key: board.key,
      check: () => {
        const ev = evaluate(p, paths);
        return {
          done: ev.done, errors: ev.bad, empty: ev.empty, unit: '빈칸',
          note: ev.open ? `그리다 만 길 ${ev.open}개 (숫자로 끝나야 합니다)` : !ev.empty && !ev.bad && ev.unused ? `안 쓴 목표 수 ${ev.unused}개` : undefined,
        };
      },
    };
  }

  PZ.register({
    id: 'sumpath',
    title: '셈 길 나누기',
    rules: '판 전체를 <b>숫자와 기호가 번갈아</b> 이어지는 길로 <b>남김없이</b> 나누어, 길마다 계산한 값이 아래 <b>목표 수와 하나씩</b> 맞게 하십시오. 길은 숫자에서 시작해 숫자로 끝나고 가로·세로로만 이어집니다. <b>곱셈(×)을 덧셈(+)보다 먼저</b> 계산합니다.',
    howto: '숫자 칸에서 끌어 길을 그립니다. 다 그린 길의 값은 끝 칸 위에 작게 보이고, 맞는 목표 수가 없으면 점선과 밑줄로 보입니다. 맞춘 목표 수에는 ✓가 붙습니다. 그은 길의 칸을 누르면 그 뒤를 지우고 이어 그릴 수 있고, 길의 첫 칸을 누르면 길이 지워집니다. 끌기 어려우면 칸을 누른 뒤 아래 화살표 단추로 한 칸씩 이어도 됩니다. 키보드로는 Tab으로 판에 들어가 화살표로 칸을 옮기고, Shift를 누른 채 화살표를 누르면 길을 그립니다. Space나 Enter는 그 칸을 누른 것과 같습니다.',
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    generate, solveCount, evaluate, mount,
  });
})();
