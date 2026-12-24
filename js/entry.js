// 숫자를 써넣는 퍼즐(빌딩·부등호·1부터 N까지·조각 스도쿠·가쿠로)이 함께 쓰는 입력 상태
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const PZ = G.PZ;

  // givens: h×w (0 = 빈칸). max: 넣을 수 있는 가장 큰 수. blocked(r,c): 고를 수 없는 칸 (가쿠로의 검은 칸)
  // board(PZ.board)를 주면 칸을 눌러 고르고, pad를 주면 숫자판을 붙인다. about(r,c): 그 칸에 걸린 단서를 글로 (화면 읽기 프로그램)
  PZ.makeEntry = ({ h, w, max, givens, onChange, blocked = (_r, _c) => false, about = (_r, _c) => '', board, pad }) => {
    const multi = max > 9;
    const st = {
      vals: givens.map((r) => r.slice()),
      sel: null,
      typed: '',
      fixed: (r, c) => givens[r][c] > 0 || blocked(r, c),
      select(r, c) {
        if (blocked(r, c)) return;
        st.sel = [r, c];
        st.typed = '';
        onChange();
      },
      load(v) {
        st.vals = v.map((r) => r.slice());
        st.typed = '';
        onChange();
      },
      reset() {
        st.vals = givens.map((r) => r.slice());
        st.typed = '';
        onChange();
      },
      move(dr, dc) {
        if (!st.sel) { const k = Array.from({ length: h * w }, (_, i) => i).find((i) => !blocked((i / w) | 0, i % w)) ?? 0; st.sel = [(k / w) | 0, k % w]; } // 막힌 칸에서 시작하면 그 줄이 모두 막혔을 때 갇힌다 (가쿠로)
        else {
          let [r, c] = st.sel;
          for (let t = 0; t < h * w; t++) {
            r = (r + dr + h) % h; c = (c + dc + w) % w;
            if (!blocked(r, c)) break;
          }
          st.sel = [r, c];
        }
        st.typed = '';
        onChange();
        if (board) board.say(st.sel);
      },
      put(v) {
        if (!st.sel) return;
        const [r, c] = st.sel;
        if (st.fixed(r, c)) return;
        if (v === 'del') {
          st.vals[r][c] = 0;
          st.typed = '';
        } else if (multi) {
          let t = st.typed + String(v);
          if (+t > max || t.length > String(max).length) t = String(v);
          if (+t === 0) t = '';
          st.typed = t;
          st.vals[r][c] = t ? +t : 0;
        } else {
          if (v < 1 || v > max) return;
          st.vals[r][c] = v;
        }
        onChange(true);
        if (board) board.say(st.sel);
      },
      // 키보드
      key(ev) {
        const k = ev.key;
        if (/^[0-9]$/.test(k)) st.put(+k);
        else if (k === 'Backspace' || k === 'Delete' || k === ' ') st.put('del');
        else if (k === 'ArrowUp') st.move(-1, 0);
        else if (k === 'ArrowDown') st.move(1, 0);
        else if (k === 'ArrowLeft') st.move(0, -1);
        else if (k === 'ArrowRight') st.move(0, 1);
        else return false;
        ev.preventDefault();
        return true;
      },
      // mount가 돌려줄 판 손잡이 (js/types.d.ts의 Controller). 숫자 입력 퍼즐은 상태가 vals뿐이라
      // 되돌리기·이어 풀기·키는 여기서 맡고, 퍼즐은 check만 준다. load는 다시 그리기만 하고 changed는 부르지 않는다
      controller: (check) => ({ save: () => st.vals, load: (s) => st.load(s), reset: () => st.reset(), key: (e) => st.key(e), check }),
    };
    // 화면 읽기 프로그램에 알릴 칸 상태
    if (board) board.describe = ([r, c]) => (st.vals[r][c] ? String(st.vals[r][c]) + (givens[r][c] > 0 ? ', 주어진 수' : '') : '빈칸') + (about(r, c) && ', ' + about(r, c));
    if (board) board.svg.addEventListener('pointerdown', (ev) => { const c = board.cellAt(ev); if (c) st.select(c[0], c[1]); });
    if (pad) PZ.keypad(pad, PZ.digitKeys(max), (v) => st.put(v));
    return st;
  };

  PZ.digitKeys = (max) => {
    const keys = [];
    if (max <= 9) for (let i = 1; i <= max; i++) keys.push({ label: String(i), value: i });
    else for (let i = 1; i <= 10; i++) keys.push({ label: String(i % 10), value: i % 10 });
    keys.push({ label: '지우기', value: 'del', cls: 'wide' });
    return keys;
  };
})();
