// 셈 길 찾기
// 문제: { n, cells: ['3', '+', '−', '×', ...] (길이 n*n, 바둑판 무늬로 숫자 1~9와 기호), targets: [목표 수, 놓인 차례대로] }
// i번째(0부터) 목표 수는 숫자 i+2개로 된 길로 만든다. 길은 숫자·기호·숫자·…·숫자로 이어진다.
// 빼기(−) 칸에서 시작해도 된다: 그때는 첫 숫자를 음수로 읽는다 (−·3·+·5 = −3+5 = 2). 숫자 개수에 −는 들지 않는다.
// 서로 다른 길은 칸을 함께 지나거나 엇갈려도 되지만 끝점(첫 칸·끝 칸)은 서로 달라야 한다. 남는 칸이 있어도 된다.
// 곱셈을 먼저 하고 덧셈·뺄셈은 읽는 차례대로. 길은 그리기 시작한 칸부터 그린 차례대로 읽는다 (뺄셈이 있으면 방향에 따라 값이 다르다)
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const SIGNS = ['+', '−', '×'];
  const isNum = (v) => !SIGNS.includes(v);
  const lenOf = (i) => 2 * i + 3; // i번째 목표 수의 길 칸 수 (숫자에서 시작할 때. −에서 시작하면 한 칸 더)
  const canStart = (v) => isNum(v) || v === '−';
  // 곱셈 먼저, 덧셈·뺄셈은 읽는 차례대로
  function valueOf(cells, path) {
    const o = isNum(cells[path[0]]) ? 0 : 1; // −에서 시작하면 첫 숫자는 path[1]이고 음수
    let sum = 0, sgn = o ? -1 : 1, prod = +cells[path[o]];
    for (let i = o + 1; i < path.length; i += 2) {
      const op = cells[path[i]], d = +cells[path[i + 1]];
      if (op === '×') prod *= d;
      else { sum += sgn * prod; sgn = op === '+' ? 1 : -1; prod = d; }
    }
    return sum + sgn * prod;
  }
  const neighbours = (n) => PZ.neighbours(n, n);

  const digitCount = (cells, path) => path.filter((c) => isNum(cells[c])).length;
  // 길이 맞는 모양인지: 숫자나 −로 시작해 숫자로 끝나고, 숫자와 기호가 번갈아, 숫자 두 개 이상,
  // 가로·세로로 붙어 있음, 한 칸을 두 번 지나지 않음
  function wellFormed(p, path) {
    const { n, cells } = p;
    if (!path.length || !canStart(cells[path[0]])) return false;
    const o = isNum(cells[path[0]]) ? 0 : 1;
    if (path.length - o < 3 || (path.length - o) % 2 === 0 || new Set(path).size !== path.length) return false;
    for (let i = 0; i < path.length; i++) {
      if (i >= o && isNum(cells[path[i]]) !== ((i - o) % 2 === 0)) return false;
      if (i && !PZ.adjacent(n)(path[i], path[i - 1])) return false;
    }
    return true;
  }

  // 답 세기: 목표 수를 차례대로, 정해진 칸 수의 길 가운데 값이 맞고 끝점이 앞 길들의 끝점과 겹치지 않는 것을 고른다.
  // 길은 칸을 함께 써도 되므로 끝점만 막는다. 읽는 방향이 값을 바꾸므로 두 방향을 서로 다른 길로 센다
  function solveCount(p, limit = 2, budget = 5e6) {
    const { n, cells, targets } = p, N = n * n, nb = neighbours(n);
    const ends = new Uint8Array(N);
    let count = 0, nodes = 0;
    const solve = (i) => {
      if (i === targets.length) { count++; return count >= limit; }
      const t = targets[i], inPath = new Uint8Array(N), path = []; // 길마다 따로 (다른 길과 칸이 겹쳐도 되므로)
      let L;
      const walk = (c) => {
        if (++nodes > budget) return true;
        if (path.length === L) {
          if (ends[c] || valueOf(cells, path) !== t) return false;
          ends[path[0]] = ends[c] = 1;
          const stop = solve(i + 1);
          ends[path[0]] = ends[c] = 0;
          return stop;
        }
        for (const s of nb[c]) {
          if (inPath[s]) continue;
          inPath[s] = 1; path.push(s);
          for (const d of nb[s]) {
            if (inPath[d]) continue;
            inPath[d] = 1; path.push(d);
            const stop = walk(d);
            path.pop(); inPath[d] = 0;
            if (stop) return true;
          }
          path.pop(); inPath[s] = 0;
        }
        return false;
      };
      for (let c = 0; c < N; c++) {
        if (!canStart(cells[c]) || ends[c]) continue;
        inPath[c] = 1; path.push(c);
        let stop = false;
        if (isNum(cells[c])) { L = lenOf(i); stop = walk(c); }
        else { // −에서 시작: 이웃 숫자로 한 칸 간 뒤 그대로
          L = lenOf(i) + 1;
          for (const d of nb[c]) {
            inPath[d] = 1; path.push(d);
            stop = walk(d);
            path.pop(); inPath[d] = 0;
            if (stop) break;
          }
        }
        path.pop(); inPath[c] = 0;
        if (stop) return true;
      }
      return false;
    };
    solve(0);
    return nodes > budget ? -1 : count;
  }

  // 숫자와 기호는 바둑판 무늬로 놓는다 (이웃 칸이 늘 숫자↔기호라 어떤 길이든 번갈아 이어진다)
  const DIFF = {
    easy: { n: 4, k: 3, top: 40 },
    normal: { n: 5, k: 4, top: 60 },
    hard: { n: 6, k: 5, top: 70 },
  };

  function generate(diff, r) {
    const { n, k, top } = DIFF[diff], N = n * n, nb = neighbours(n);
    for (;;) {
      const cells = PZ.range(N).map((c) => (((c / n) | 0) + (c % n)) % 2 === 0
        ? String(1 + PZ.randInt(r, 9))
        : SIGNS[[0, 0, 0, 1, 1, 1, 2, 2, 2, 2][PZ.randInt(r, 10)]]);
      // 목표마다 정해진 칸 수의 길을 아무렇게나 긋고 그 값을 목표 수로 삼는다. 그은 길이 곧 답이므로 늘 풀 수 있다.
      // 끝점은 앞 길들의 끝점과 겹치지 않게, 값은 1~top
      const ends = new Uint8Array(N), targets = [];
      for (let i = 0; i < k; i++) {
        let t = null;
        for (let a = 0; a < 200 && t === null; a++) {
          // 셋에 하나꼴로 −에서 시작하는 길
          const minus = PZ.randInt(r, 3) === 0, L = lenOf(i) + (minus ? 1 : 0);
          const starts = PZ.range(N).filter((c) => (minus ? cells[c] === '−' : isNum(cells[c])) && !ends[c]);
          if (!starts.length) continue;
          const path = [starts[PZ.randInt(r, starts.length)]];
          while (path.length < L) {
            const next = nb[path[path.length - 1]].filter((d) => !path.includes(d));
            if (!next.length) break;
            path.push(next[PZ.randInt(r, next.length)]);
          }
          if (path.length < L || ends[path[L - 1]]) continue;
          const v = valueOf(cells, path);
          if (v < 1 || v > top || targets.includes(v)) continue;
          t = v;
          ends[path[0]] = ends[path[L - 1]] = 1;
        }
        if (t === null) break;
        targets.push(t);
      }
      if (targets.length === k) return { n, cells, targets };
    }
  }

  // 규칙 검사. paths: 칸 번호 배열들 (그리다 만 길 포함).
  // 다 그린 길마다 칸 수와 값(그린 차례대로 읽은 값)이 맞는 목표 수를 하나씩 짝지어 준다 (이분 짝짓기).
  // 끝점이 다른 길의 끝점과 겹치면 두 길 모두 틀린 길이다
  function evaluate(p, paths) {
    const T = p.targets, owner = new Array(T.length).fill(-1);
    const info = paths.map((pt) => (wellFormed(p, pt) ? { v: valueOf(p.cells, pt), open: false } : { v: null, open: true }));
    const endCount = new Map();
    paths.forEach((pt, k) => { if (!info[k].open) for (const c of [pt[0], pt[pt.length - 1]]) endCount.set(c, (endCount.get(c) || 0) + 1); });
    info.forEach((x, k) => { x.clash = !x.open && (endCount.get(paths[k][0]) > 1 || endCount.get(paths[k][paths[k].length - 1]) > 1); });
    const fits = (k, j) => !info[k].clash && digitCount(p.cells, paths[k]) === j + 2 && info[k].v === T[j];
    const tryMatch = (k, seen) => {
      for (let j = 0; j < T.length; j++) {
        if (seen[j] || !fits(k, j)) continue;
        seen[j] = 1;
        if (owner[j] < 0 || tryMatch(owner[j], seen)) { owner[j] = k; return true; }
      }
      return false;
    };
    info.forEach((x, k) => { if (!x.open) tryMatch(k, []); });
    info.forEach((x, k) => {
      const j = owner.indexOf(k);
      x.ok = j >= 0;
      x.slot = j;
    });
    const bad = info.filter((x) => !x.open && !x.ok).length;
    const open = info.filter((x) => x.open).length;
    const unused = owner.filter((k) => k < 0).length;
    return { info, owner, bad, open, unused, done: !bad && !open && !unused };
  }

  function mount(root, p, api) {
    const { n, cells } = p, N = n * n, S = 10, M = 1;
    const board = PZ.board(root, { rows: n, cols: n, cell: S, pad: M }), { svg } = board;
    let paths = [];
    let drag = null; // { k }: 지금 그리는 길
    const adj = PZ.adjacent(n);
    const cellNo = ([r, c]) => r * n + c;
    // 칸 c가 끝점(첫 칸·끝 칸)인 길. 여럿이면 나중에 그은 길
    const endOf = (c) => paths.findLastIndex((pt) => pt[0] === c || pt[pt.length - 1] === c);
    const tidy = () => { paths = paths.filter((pt) => pt.length > 1); };
    // 길마다 색이 따라다닌다 (다른 길을 지워도 바뀌지 않게): 배열을 바꿔 끼울 때 색 번호(.col)를 옮긴다
    const put = (k, arr) => { arr.col = paths[k].col; paths[k] = arr; };
    const freeColor = () => { const used = new Set(paths.map((pt) => pt.col)); let i = 0; while (used.has(i)) i++; return i; };

    // 칸 c에서 그리기 시작: 길의 끝 칸이면 거기서 이어 그린다. 길의 첫 칸이면 그 길을 지우고 그 칸부터 새로 그린다
    // (길은 그린 차례대로 읽으므로 첫 칸 쪽으로는 늘이지 않는다). 아니면 숫자 칸에서 새 길 (다른 길이 지나는 칸이어도 된다).
    // +·× 칸에서는 시작하지 않는다 (−에서는 시작해 첫 숫자를 음수로 읽는다)
    const start = (c) => {
      const k = endOf(c);
      if (k >= 0 && paths[k][paths[k].length - 1] === c) drag = { k };
      else {
        if (k >= 0) paths.splice(k, 1);
        if (!canStart(cells[c])) return false;
        const pt = /** @type {any} */ ([c]); // 길 = 칸 배열 + 색(col)
        pt.col = freeColor();
        paths.push(pt);
        drag = { k: paths.length - 1 };
      }
      draw();
      return true;
    };
    // 한 칸 잇기: 되돌아가면 지우고, 이웃 칸이면 늘린다 (다른 길과 겹쳐도 된다)
    const stepTo = (c) => {
      const pt = paths[drag.k], i = pt.indexOf(c);
      if (i >= 0) { put(drag.k, pt.slice(0, i + 1)); return true; }
      if (!adj(pt[pt.length - 1], c)) return false;
      if (isNum(cells[c]) === isNum(cells[pt[pt.length - 1]])) return false;
      pt.push(c);
      return true;
    };
    const end = () => {
      if (!drag) return;
      drag = null;
      tidy(); // 한 칸만 남은 길은 버린다
      frame.now();
      api.changed();
    };
    // 누르기만 하면: 길의 끝점이면 그 길을 지운다
    const tap = (c) => {
      const k = endOf(c);
      if (k >= 0) { paths.splice(k, 1); draw(); api.changed(); }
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
      frame.later();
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
    const list = PZ.el('ol', { class: 'stargets', role: 'list', 'aria-label': '목표 수 (차례대로)' }, api.pad); // role: Safari는 list-style: none·flex인 목록의 목록 뜻을 지운다
    board.describe = (at) => {
      const c = cellNo(at), sign = { '+': '더하기', '−': '빼기', '×': '곱하기' }[cells[c]];
      let s = sign || `숫자 ${cells[c]}`;
      const ev = evaluate(p, paths);
      paths.forEach((pt, k) => {
        if (!pt.includes(c)) return;
        const x = ev.info[k], isEnd = pt[0] === c || pt[pt.length - 1] === c;
        s += `, ${k + 1}번 길${pt[0] === c ? ' 첫 칸' : isEnd ? ' 끝 칸' : ''}` + (x.open ? ' 그리는 중' : ` 숫자 ${digitCount(cells, pt)}개 값 ${x.v}` + (x.clash ? ' 끝점 겹침' : x.ok ? '' : ' 맞는 목표 없음'));
      });
      return s;
    };

    const center = (c) => [M + (c % n) * S + S / 2, M + ((c / n) | 0) * S + S / 2];
    const color = (k) => PZ.COLORS[paths[k].col % PZ.COLORS.length];
    const frame = PZ.frames(draw); // 끄는 동안은 한 프레임에 한 번만 다시 그린다
    function draw() {
      board.clear();
      const ev = evaluate(p, paths);
      for (let c = 0; c < N; c++) {
        const [x, y] = center(c);
        PZ.el('rect', { x: x - S / 2, y: y - S / 2, width: S, height: S, class: isNum(cells[c]) ? 'cell' : 'cell ssign' }, svg);
      }
      board.frame();
      // 길은 칸과 칸 사이만 긋고 글자 둘레에서 끊는다. 고리(반지름 3.8)에서는 고리에 닿게 멈춘다
      const used = new Set(paths.flatMap((pt) => pt)), ringed = new Set(paths.flatMap((pt, k) => (pt.length < 2 ? [] : ev.info[k].open ? [pt[0]] : [pt[0], pt[pt.length - 1]])));
      const gap = (c) => (ringed.has(c) ? 4.6 : isNum(cells[c]) ? 4.1 : 3.8); // 선의 둥근 끝(반지름 1.3)까지 셈한 거리
      paths.forEach((pt, k) => {
        if (pt.length < 2) return;
        const d = pt.slice(1).map((c, i) => {
          const [ax, ay] = center(pt[i]), [bx, by] = center(c), dx = Math.sign(bx - ax), dy = Math.sign(by - ay), g = gap(pt[i]), h = gap(c);
          return `M${ax + dx * g},${ay + dy * g}L${bx - dx * h},${by - dy * h}`;
        });
        PZ.el('path', { d: d.join(''), class: 'spath', style: `stroke:${color(k)}` }, svg);
      });
      paths.forEach((pt, k) => {
        if (pt.length < 2) return;
        // 끝점 표시: 길 색 고리 (다른 길이 지나는 칸과 구별되게). 읽기 시작하는 첫 칸은 굵은 고리
        for (const c of ev.info[k].open ? [pt[0]] : [pt[0], pt[pt.length - 1]]) {
          const [cx, cy] = center(c);
          PZ.el('circle', { cx, cy, r: 3.8, class: c === pt[0] ? 'send first' : 'send', style: `stroke:${color(k)}` }, svg);
        }
      });
      for (let c = 0; c < N; c++) {
        const [x, y] = center(c);
        PZ.el('text', { x, y: y + (isNum(cells[c]) ? 0 : -0.3), class: (isNum(cells[c]) ? 'num snum' : 'num ssym') + (used.has(c) ? ' inring' : '') }, svg, cells[c]);
      }
      const over = PZ.el('g', { class: 'over' }, svg);
      // 다 그린 길의 값: 끝 칸 오른쪽 위의 꼬리표에. 맞는 목표가 없으면 밑줄 (빨간색만으로 알리지 않게)
      paths.forEach((pt, k) => {
        const x = ev.info[k];
        if (x.open) return;
        const last = pt[pt.length - 1], [cx, cy] = center(last);
        const w = 1.8 * String(x.v).length + 1.5, right = cx + S / 2 + .7, y = cy - S / 2 + 1;
        PZ.el('rect', { x: right - w, y: y - 1.6, width: w, height: 3.2, rx: 1, class: 'stag', style: `stroke:${color(k)}` }, over);
        PZ.el('text', { x: right - w / 2, y, class: 'sval' + (x.ok ? '' : ' err') }, over, x.v);
      });
      list.textContent = '';
      p.targets.forEach((t, j) => {
        const on = ev.owner[j] >= 0, d = j + 2;
        // 화면 읽기: 목록(ol)이 차례를 읽어 주므로 글만 둔다. ✓는 읽지 않고 '맞춤'을 따로 읽힌다 (li의 aria-label은 무시하는 낭독기가 많다)
        const li = PZ.el('li', { class: on ? 'on' : '' }, list);
        const big = PZ.el('span', {}, li);
        if (on) PZ.el('span', { 'aria-hidden': 'true' }, big, '✓ ');
        big.append(String(t));
        const small = PZ.el('small', {}, li); PZ.el('span', { class: 'long' }, small, '숫자 '); small.append(`${d}개`); // long: 아주 좁은 화면에서는 감춘다 (js/theme/c64.css)
        if (on) PZ.el('span', { class: 'visually-hidden' }, li, ', 맞춤');
      });
    }
    draw();
    return {
      // 지금 상태를 JSON으로 꺼내고 되살린다 (되돌리기·이어 풀기). load는 다시 그리기만 하고 changed는 부르지 않는다
      save: () => paths.map((pt) => ({ pt: [...pt], col: pt.col })),
      load: (s) => { paths = s.map(({ pt, col }) => Object.assign(pt, { col })); drag = null; draw(); },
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
    goal: '숫자와 기호를 이은 길로 아래 목표 수를 모두 만드십시오.',
    rules: [
      '목표 수마다 숫자 <b>2개, 3개, 4개, …</b>를 지나는 길을 하나씩 만듭니다.',
      '길은 숫자에서 시작해 기호와 숫자를 <b>번갈아</b> 지나 숫자로 끝나고, 가로·세로로만 이어집니다.',
      '<b>곱셈 먼저</b>, 덧셈·뺄셈은 그린 차례대로 계산합니다. <b>−에서 시작</b>하면 첫 수가 음수입니다 (−3+5=2).',
      '길끼리 겹쳐도 되지만 <b>끝 칸</b>은 서로 달라야 합니다. 쓰지 않는 칸이 남아도 됩니다.',
    ],
    howto: [
      '숫자나 − 칸에서 끌어 길을 그립니다. 길 끝에서 끌면 늘이거나 줄이고, 끝을 누르면 지웁니다.',
      '맞춘 목표에는 ✓가, 맞지 않는 길은 끝 칸의 값에 밑줄이 붙습니다.',
      '끌기 어려우면 칸을 누른 뒤 화살표 단추로 한 칸씩 잇습니다.',
    ],
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    unique: false, // 남는 칸이 있고 길이 겹쳐도 되므로 답이 여럿일 수 있다. 맞음 판단은 규칙으로만 한다
    generate, solveCount, evaluate, mount,
  });
})();
