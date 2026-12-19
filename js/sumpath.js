// 셈 길 찾기
// 문제: { n, cells: ['3', '+', '−', '×', ...] (길이 n*n, 바둑판 무늬로 숫자 1~9와 기호), targets: [오름차순 목표 수], maxLen }
// 목표 수마다 숫자·기호·숫자·…·숫자로 이어지는 길을 하나씩 긋는다. 길끼리 겹치면 안 되고, 남는 칸이 있어도 된다.
// 곱셈을 먼저 하고 덧셈·뺄셈은 읽는 차례대로. 뺄셈이 있으면 읽는 방향에 따라 값이 달라지므로 어느 끝에서 읽어도 맞게 친다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const SIGNS = ['+', '−', '×'];
  const isNum = (v) => !SIGNS.includes(v);
  // 곱셈 먼저, 덧셈·뺄셈은 읽는 차례대로
  function valueOf(cells, path) {
    let sum = 0, sgn = 1, prod = +cells[path[0]];
    for (let i = 1; i < path.length; i += 2) {
      const op = cells[path[i]], d = +cells[path[i + 1]];
      if (op === '×') prod *= d;
      else { sum += sgn * prod; sgn = op === '+' ? 1 : -1; prod = d; }
    }
    return sum + sgn * prod;
  }
  // 길은 어느 끝에서 읽어도 된다: 두 방향의 값
  const readings = (cells, path) => {
    const a = valueOf(cells, path), b = valueOf(cells, path.toReversed());
    return a === b ? [a] : [a, b];
  };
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

  // 목표 수가 되는 길(어느 방향으로든)을 모두 모은다. 같은 길을 두 번 세지 않게 끝 번호가 큰 쪽에서만 센다
  // want가 없으면 모든 길을 모은다 (생성기가 값마다 길이 몇 개인지 셀 때)
  function candidates(p, want = new Set(p.targets)) {
    const { n, cells } = p, N = n * n, nb = neighbours(n), maxLen = p.maxLen || 7;
    const out = [], path = [], used = new Uint8Array(N);
    const walk = (c) => {
      if (path.length >= 3 && c > path[0]) {
        const vs = want ? readings(cells, path).filter((v) => want.has(v)) : readings(cells, path);
        if (vs.length) out.push({ cells: path.slice(), vs });
      }
      if (path.length + 2 > maxLen) return;
      for (const s of nb[c]) {
        if (used[s] || isNum(cells[s])) continue;
        used[s] = 1; path.push(s);
        for (const d of nb[s]) {
          if (used[d] || !isNum(cells[d])) continue;
          used[d] = 1; path.push(d);
          walk(d);
          path.pop(); used[d] = 0;
        }
        path.pop(); used[s] = 0;
      }
    };
    for (let c = 0; c < N; c++) if (isNum(cells[c])) { used[c] = 1; path.push(c); walk(c); path.pop(); used[c] = 0; }
    return out;
  }

  // 답 세기: 목표 수마다 겹치지 않는 길 하나씩. 맞는 길이 적은 목표부터 고른다.
  // 같은 목표 수가 여럿이면 길 번호가 커지는 차례로만 골라 같은 답을 두 번 세지 않는다
  function solveCount(p, limit = 2, budget = 5e6) {
    const cands = candidates(p), N = p.n * p.n;
    const opts = (t) => cands.map((x, k) => (x.vs.includes(t) ? k : -1)).filter((k) => k >= 0);
    const order = [...p.targets].map((t) => ({ t, o: opts(t) })).sort((a, b) => a.o.length - b.o.length || a.t - b.t);
    const used = new Uint8Array(N), pick = [];
    let count = 0, nodes = 0;
    const rec = (i) => {
      if (++nodes > budget) return true;
      if (i === order.length) { count++; return count >= limit; }
      const { t, o } = order[i];
      const prev = i && order[i - 1].t === t ? pick[i - 1] : -1;
      for (const k of o) {
        if (k <= prev) continue;
        const cs = cands[k].cells;
        if (cs.some((x) => used[x])) continue;
        for (const x of cs) used[x] = 1;
        pick[i] = k;
        const stop = rec(i + 1);
        for (const x of cs) used[x] = 0;
        if (stop) return true;
      }
      return false;
    };
    rec(0);
    return nodes > budget ? -1 : count;
  }

  // 숫자와 기호는 바둑판 무늬로 놓는다 (이웃 칸이 늘 숫자↔기호라 어떤 길이든 번갈아 이어진다)
  const DIFF = {
    easy: { n: 4, k: 3, lens: [3, 5], top: 30, rare: false },
    normal: { n: 5, k: 4, lens: [3, 5, 7], top: 50, rare: true },
    hard: { n: 6, k: 5, lens: [5, 7], top: 80, rare: true },
  };

  function generate(diff, r) {
    const { n, k, lens, top, rare } = DIFF[diff], N = n * n;
    for (;;) {
      const cells = PZ.range(N).map((c) => (((c / n) | 0) + (c % n)) % 2 === 0
        ? String(1 + PZ.randInt(r, 9))
        : SIGNS[[0, 0, 0, 1, 1, 1, 2, 2, 2, 2][PZ.randInt(r, 10)]]);
      // 값마다 그 값이 되는 길이 몇 개인지. 어려울수록 드문 값부터 목표로 삼는다 (맞는 길이 적어 찾기 어렵다)
      const all = candidates({ n, cells, maxLen: Math.max(...lens) }, null), ways = new Map();
      for (const x of all) for (const v of x.vs) ways.set(v, (ways.get(v) || 0) + 1);
      const pool = PZ.shuffle(r, all.filter((x) => lens.includes(x.cells.length)).map((x) => ({ cells: x.cells, vs: x.vs.filter((v) => v >= 1 && v <= top) })).filter((x) => x.vs.length));
      if (rare) pool.sort((a, b) => Math.min(...a.vs.map((v) => ways.get(v))) - Math.min(...b.vs.map((v) => ways.get(v))));
      // 겹치지 않는 길 k개를 골라 그 값을 목표 수로 삼는다. 고른 길이 곧 답이므로 늘 풀 수 있다
      const used = new Uint8Array(N), targets = [];
      for (const x of pool) {
        if (targets.length === k) break;
        if (x.cells.some((c) => used[c]) || x.vs.some((v) => targets.includes(v))) continue;
        for (const c of x.cells) used[c] = 1;
        targets.push(rare ? x.vs.reduce((a, b) => (ways.get(b) < ways.get(a) ? b : a)) : x.vs[PZ.randInt(r, x.vs.length)]);
      }
      if (targets.length < k) continue;
      return { n, cells, targets: targets.sort((a, b) => a - b), maxLen: Math.max(...lens) };
    }
  }

  // 규칙 검사. paths: 칸 번호 배열들 (그리다 만 길 포함).
  // 다 그린 길마다 맞는 목표 수(두 방향 중 하나)를 하나씩 짝지어 준다 (이분 짝짓기)
  function evaluate(p, paths) {
    const T = p.targets, owner = new Array(T.length).fill(-1);
    const info = paths.map((pt) => (wellFormed(p, pt) ? { vs: readings(p.cells, pt), open: false } : { vs: [], open: true }));
    const tryMatch = (k, seen) => {
      for (let j = 0; j < T.length; j++) {
        if (seen[j] || !info[k].vs.includes(T[j])) continue;
        seen[j] = 1;
        if (owner[j] < 0 || tryMatch(owner[j], seen)) { owner[j] = k; return true; }
      }
      return false;
    };
    info.forEach((x, k) => { if (!x.open) tryMatch(k, []); });
    info.forEach((x, k) => {
      const j = owner.indexOf(k);
      x.ok = j >= 0;
      // 보여 줄 값: 맞춘 목표 수, 아니면 첫 읽기
      x.v = x.ok ? T[j] : x.open ? null : x.vs[0];
    });
    const hit = new Map(); // 맞춘 목표 수: 값 → 개수
    owner.forEach((k, j) => { if (k >= 0) hit.set(T[j], (hit.get(T[j]) || 0) + 1); });
    const bad = info.filter((x) => !x.open && !x.ok).length;
    const open = info.filter((x) => x.open).length;
    const unused = owner.filter((k) => k < 0).length;
    return { info, hit, bad, open, unused, done: !bad && !open && !unused };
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
      const c = cellNo(at), k = ownerOf(c), sign = { '+': '더하기', '−': '빼기', '×': '곱하기' }[cells[c]];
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
          done: ev.done, errors: ev.bad, empty: ev.unused, unit: '목표 수',
          note: ev.open ? `그리다 만 길 ${ev.open}개 (숫자로 끝나야 합니다)` : undefined,
        };
      },
    };
  }

  PZ.register({
    id: 'sumpath',
    title: '셈 길 찾기',
    rules: '아래 <b>목표 수마다</b> 그 값이 되는 길을 하나씩, <b>서로 겹치지 않게</b> 그으십시오. 길은 숫자에서 시작해 기호와 숫자를 번갈아 지나 숫자로 끝나고, 가로·세로로만 이어집니다. <b>곱셈(×)을 먼저</b> 하고 덧셈(+)·뺄셈(−)은 읽는 차례대로 계산하며, 길은 <b>어느 끝에서 읽어도</b> 됩니다. 쓰지 않는 칸이 남아도 괜찮습니다.',
    howto: '숫자 칸에서 끌어 길을 그립니다. 다 그린 길의 값(목표 수와 맞으면 맞는 쪽으로 읽은 값)은 끝 칸 위에 작게 보이고, 맞는 목표 수가 없으면 점선과 밑줄로 보입니다. 맞춘 목표 수에는 ✓가 붙습니다. 그은 길의 칸을 누르면 그 뒤를 지우고 이어 그릴 수 있고, 길의 첫 칸을 누르면 길이 지워집니다. 끌기 어려우면 칸을 누른 뒤 아래 화살표 단추로 한 칸씩 이어도 됩니다. 키보드로는 Tab으로 판에 들어가 화살표로 칸을 옮기고, Shift를 누른 채 화살표를 누르면 길을 그립니다. Space나 Enter는 그 칸을 누른 것과 같습니다.',
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    unique: false, // 남는 칸이 있어도 되므로 답이 여럿일 수 있다. 맞음 판단은 규칙으로만 한다
    generate, solveCount, evaluate, mount,
  });
})();
