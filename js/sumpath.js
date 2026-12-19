// 셈 길 찾기
// 문제: { n, cells: ['3', '+', '−', '×', ...] (길이 n*n, 바둑판 무늬로 숫자 1~9와 기호), targets: [목표 수, 놓인 차례대로] }
// i번째(0부터) 목표 수는 숫자 i+2개(칸 2i+3개)로 된 길로 만든다. 길은 숫자·기호·숫자·…·숫자로 이어진다.
// 서로 다른 길은 칸을 함께 지나거나 엇갈려도 되지만 끝점(첫 칸·끝 칸)은 서로 달라야 한다. 남는 칸이 있어도 된다.
// 곱셈을 먼저 하고 덧셈·뺄셈은 읽는 차례대로. 뺄셈이 있으면 읽는 방향에 따라 값이 달라지므로 어느 끝에서 읽어도 맞게 친다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  const SIGNS = ['+', '−', '×'];
  const isNum = (v) => !SIGNS.includes(v);
  const lenOf = (i) => 2 * i + 3; // i번째 목표 수의 길 칸 수
  const digitsOf = (len) => (len + 1) / 2;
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

  // 길이 맞는 모양인지: 숫자로 시작·끝, 숫자와 기호가 번갈아, 세 칸 이상, 가로·세로로 붙어 있음, 한 칸을 두 번 지나지 않음
  function wellFormed(p, path) {
    const { n, cells } = p;
    if (path.length < 3 || path.length % 2 === 0 || new Set(path).size !== path.length) return false;
    for (let i = 0; i < path.length; i++) {
      if (isNum(cells[path[i]]) !== (i % 2 === 0)) return false;
      if (i && Math.abs(((path[i] / n) | 0) - ((path[i - 1] / n) | 0)) + Math.abs((path[i] % n) - (path[i - 1] % n)) !== 1) return false;
    }
    return true;
  }

  // 답 세기: 목표 수를 차례대로, 정해진 칸 수의 길 가운데 값이 맞고 끝점이 앞 길들의 끝점과 겹치지 않는 것을 고른다.
  // 길은 칸을 함께 써도 되므로 끝점만 막는다. 같은 길을 두 방향으로 세지 않게 끝 칸 번호가 큰 쪽에서만 센다
  function solveCount(p, limit = 2, budget = 5e6) {
    const { n, cells, targets } = p, N = n * n, nb = neighbours(n);
    const ends = new Uint8Array(N);
    let count = 0, nodes = 0;
    const solve = (i) => {
      if (i === targets.length) { count++; return count >= limit; }
      const L = lenOf(i), t = targets[i], inPath = new Uint8Array(N), path = []; // 길마다 따로 (다른 길과 칸이 겹쳐도 되므로)
      const walk = (c) => {
        if (++nodes > budget) return true;
        if (path.length === L) {
          if (ends[c] || c < path[0] || !readings(cells, path).includes(t)) return false;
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
        if (!isNum(cells[c]) || ends[c]) continue;
        inPath[c] = 1; path.push(c);
        const stop = walk(c);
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
    hard: { n: 6, k: 5, top: 99 },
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
        const L = lenOf(i);
        let t = null;
        for (let a = 0; a < 200 && t === null; a++) {
          const starts = PZ.range(N).filter((c) => isNum(cells[c]) && !ends[c]);
          const path = [starts[PZ.randInt(r, starts.length)]];
          while (path.length < L) {
            const next = nb[path[path.length - 1]].filter((d) => !path.includes(d));
            if (!next.length) break;
            path.push(next[PZ.randInt(r, next.length)]);
          }
          if (path.length < L || ends[path[L - 1]]) continue;
          const vs = readings(cells, path).filter((v) => v >= 1 && v <= top && !targets.includes(v));
          if (!vs.length) continue;
          t = vs[PZ.randInt(r, vs.length)];
          ends[path[0]] = ends[path[L - 1]] = 1;
        }
        if (t === null) break;
        targets.push(t);
      }
      if (targets.length === k) return { n, cells, targets };
    }
  }

  // 규칙 검사. paths: 칸 번호 배열들 (그리다 만 길 포함).
  // 다 그린 길마다 칸 수와 값(두 방향 중 하나)이 맞는 목표 수를 하나씩 짝지어 준다 (이분 짝짓기).
  // 끝점이 다른 길의 끝점과 겹치면 두 길 모두 틀린 길이다
  function evaluate(p, paths) {
    const T = p.targets, owner = new Array(T.length).fill(-1);
    const info = paths.map((pt) => (wellFormed(p, pt) ? { vs: readings(p.cells, pt), open: false } : { vs: [], open: true }));
    const endCount = new Map();
    paths.forEach((pt, k) => { if (!info[k].open) for (const c of [pt[0], pt[pt.length - 1]]) endCount.set(c, (endCount.get(c) || 0) + 1); });
    info.forEach((x, k) => { x.clash = !x.open && (endCount.get(paths[k][0]) > 1 || endCount.get(paths[k][paths[k].length - 1]) > 1); });
    const fits = (k, j) => !info[k].clash && paths[k].length === lenOf(j) && info[k].vs.includes(T[j]);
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
      // 보여 줄 값: 맞춘 목표 수, 아니면 첫 읽기
      x.v = x.ok ? T[j] : x.open ? null : x.vs[0];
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
    const adj = (a, b) => Math.abs(((a / n) | 0) - ((b / n) | 0)) + Math.abs((a % n) - (b % n)) === 1;
    const cellNo = ([r, c]) => r * n + c;
    // 칸 c가 끝점(첫 칸·끝 칸)인 길. 여럿이면 나중에 그은 길
    const endOf = (c) => paths.findLastIndex((pt) => pt[0] === c || pt[pt.length - 1] === c);
    const tidy = () => { paths = paths.filter((pt) => pt.length > 1); };
    // 길마다 색이 따라다닌다 (다른 길을 지워도 바뀌지 않게): 배열을 바꿔 끼울 때 색 번호(.col)를 옮긴다
    const put = (k, arr) => { arr.col = paths[k].col; paths[k] = arr; };
    const freeColor = () => { const used = new Set(paths.map((pt) => pt.col)); let i = 0; while (used.has(i)) i++; return i; };

    // 칸 c에서 그리기 시작: 길의 끝점이면 그 끝에서 이어 그린다 (첫 칸이면 길을 뒤집어서).
    // 아니면 숫자 칸에서 새 길 (다른 길이 지나는 칸이어도 된다). 기호 칸에서는 시작하지 않는다
    const start = (c) => {
      const k = endOf(c);
      if (k >= 0) {
        if (paths[k][0] === c) put(k, paths[k].toReversed());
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
      draw();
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
    const list = PZ.el('ol', { class: 'stargets', 'aria-label': '목표 수 (차례대로)' }, api.pad);
    board.describe = (at) => {
      const c = cellNo(at), sign = { '+': '더하기', '−': '빼기', '×': '곱하기' }[cells[c]];
      let s = sign || `숫자 ${cells[c]}`;
      const ev = evaluate(p, paths);
      paths.forEach((pt, k) => {
        if (!pt.includes(c)) return;
        const x = ev.info[k], isEnd = pt[0] === c || pt[pt.length - 1] === c;
        s += `, ${k + 1}번 길${isEnd ? ' 끝점' : ''}` + (x.open ? ' 그리는 중' : ` 숫자 ${digitsOf(pt.length)}개 값 ${x.v}` + (x.clash ? ' 끝점 겹침' : x.ok ? '' : ' 맞는 목표 없음'));
      });
      return s;
    };

    const center = (c) => [M + (c % n) * S + S / 2, M + ((c / n) | 0) * S + S / 2];
    const color = (k) => PZ.COLORS[paths[k].col % PZ.COLORS.length];
    function draw() {
      board.clear();
      const ev = evaluate(p, paths);
      for (let c = 0; c < N; c++) {
        const [x, y] = center(c);
        PZ.el('rect', { x: x - S / 2, y: y - S / 2, width: S, height: S, class: isNum(cells[c]) ? 'cell' : 'cell ssign' }, svg);
      }
      // 길이 지나는 칸은 그 길 색으로 옅게 칠한다 (겹치면 겹쳐 칠해진다)
      paths.forEach((pt, k) => {
        for (const c of pt) {
          const [x, y] = center(c);
          PZ.el('rect', { x: x - S / 2, y: y - S / 2, width: S, height: S, class: 'stint', style: `fill:${color(k)}24` }, svg);
        }
      });
      PZ.el('rect', { x: M, y: M, width: n * S, height: n * S, class: 'frame' }, svg);
      paths.forEach((pt, k) => {
        if (pt.length < 2) return;
        const x = ev.info[k];
        PZ.el('path', { d: 'M' + pt.map((c) => center(c).join(',')).join('L'), class: 'spath' + (!x.open && !x.ok ? ' bad' : ''), style: `stroke:${color(k)}` }, svg);
        // 끝점 표시: 길 색 고리 (다른 길이 지나는 칸과 구별되게)
        for (const c of x.open ? [pt[0]] : [pt[0], pt[pt.length - 1]]) {
          const [cx, cy] = center(c);
          PZ.el('circle', { cx, cy, r: 4.1, class: 'send', style: `stroke:${color(k)}` }, svg);
        }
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
      p.targets.forEach((t, j) => {
        const on = ev.owner[j] >= 0, d = digitsOf(lenOf(j));
        const li = PZ.el('li', { class: on ? 'on' : '' }, list);
        PZ.el('span', {}, li, on ? `✓ ${t}` : String(t));
        PZ.el('small', {}, li, `숫자 ${d}개`);
        li.setAttribute('aria-label', `${j + 1}번째 목표 ${t}, 숫자 ${d}개로${on ? ', 맞춤' : ''}`);
      });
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
    rules: '아래 목표 수를 <b>차례대로 숫자 2개, 3개, 4개, …</b>를 이은 길로 하나씩 만드십시오. 길은 숫자에서 시작해 기호와 숫자를 번갈아 지나 숫자로 끝나고, 가로·세로로만 이어집니다. 다른 길과 칸을 함께 지나거나 엇갈려도 되지만 <b>끝점(첫 칸·끝 칸)은 서로 달라야</b> 합니다. <b>곱셈(×)을 먼저</b> 하고 덧셈(+)·뺄셈(−)은 읽는 차례대로 계산하며, 길은 <b>어느 끝에서 읽어도</b> 됩니다. 쓰지 않는 칸이 남아도 괜찮습니다.',
    howto: '숫자 칸에서 끌어 길을 그립니다. 길의 끝점에는 고리가 둘리고, 다 그린 길의 값(목표 수와 맞으면 맞는 쪽으로 읽은 값)은 끝 칸 위에 작게 보입니다. 칸 수나 값이 맞는 목표가 없거나 끝점이 다른 길과 겹치면 점선과 밑줄로 보입니다. 맞춘 목표 수에는 ✓가 붙습니다. 길의 끝점에서 끌면 이어 그리거나 되돌아가 줄일 수 있고, 끝점을 누르면 길이 지워집니다. 끌기 어려우면 칸을 누른 뒤 아래 화살표 단추로 한 칸씩 이어도 됩니다. 키보드로는 Tab으로 판에 들어가 화살표로 칸을 옮기고, Shift를 누른 채 화살표를 누르면 길을 그립니다. Space나 Enter는 그 칸을 누른 것과 같습니다.',
    diffs: { easy: '4×4', normal: '5×5', hard: '6×6' },
    unique: false, // 남는 칸이 있고 길이 겹쳐도 되므로 답이 여럿일 수 있다. 맞음 판단은 규칙으로만 한다
    generate, solveCount, evaluate, mount,
  });
})();
