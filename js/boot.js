// 첫 화면이 그려지기 전에 도는 작은 스크립트. tests/readme.js가 주석을 빼고 index.html 안에 그대로 넣는다 (CSP에는 그 해시만).
// 따로 받으면 느린 네트워크에서 한 번 더 오가는 동안 엉뚱한 목록이 보인다. 고치면 bun run readme를 돌린다
// - pzBlank: 문제가 나오기 전에 보일 빈 판(칸 선)과 '불러오는 중' 표지, 아래 단추판 자리 (js/app/space.js도 쓴다)
// - 파일 하나가 매달려 앱이 뜨지 않으면 사본으로 켠다
// - 퍼즐 주소로 바로 열었거나 앱이 뜨기 전에 카드를 눌렀으면 목록 대신 퍼즐 화면과 빈 판을 보이고, 그 퍼즐에 쓸 파일을 미리 받기 시작한다
(function () {
  const get = (id) => document.getElementById(id);
  const add = (parent, cls, text, tag) => {
    const e = document.createElement(tag || 'div');
    e.className = cls;
    e.textContent = text || '';
    return parent.appendChild(e);
  };
  // 배포한 직후 몇 분은 중간 서버(Cloudflare)가 새 파일 하나를 1분 넘게 붙들고 있을 때가 있다. 같은 주소를 다시 불러도 함께 매달리므로,
  // 4초 동안 아무것도 더 오지 않으면 다른 주소에 둔 사본(v/<버전>b/, tests/site.js)을 받는다. 다 받을 때까지 앱이 뜨지 않았을 때만 바꿔 켠다
  const whole = document.documentElement, app = document.querySelector('script[type=module]').getAttribute('src'), ours = /^(v\/[0-9a-f]+)\/js\//.exec(app);
  const at1 = (f, b) => new URL(ours[1] + b + '/' + f, location.href).href, came = (f) => performance.getEntriesByName(at1(f, '')).length > 0;
  const spare = () => {
    const css = 'style.css', parts = ['js/common.js', 'js/catalog.js', 'js/app/all.js'];
    Promise.all([css, ...parts].map((f) => fetch(at1(f, 'b')).then((r) => (r.ok ? r.text() : Promise.reject(r))))).then(async () => {
      const l = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[rel=stylesheet]'));
      if (l && !came(css)) l.href = at1(css, 'b'); // 스타일이 매달리면 그 뒤의 화면(창)을 아직 읽지 않았다. 끊지 않고 주소만 바꾸면 이어서 읽는다
      while (document.readyState === 'loading') await new Promise((r) => setTimeout(r, 50));
      if (whole.classList.contains('routed') || parts.every(came)) return;
      window.stop(); // 매달린 스크립트를 끊는다: 나중에 와서 두 번 돌지 않게
      for (const f of parts) await import(at1(f, 'b'));
    }).catch(() => {});
  };
  let got = -1, still = 0;
  const watch = () => {
    if (whole.classList.contains('routed')) return;
    const n = performance.getEntriesByType('resource').length;
    still = n === got ? still + 1 : 0;
    got = n;
    if (still < 4) setTimeout(watch, 1000); else spare();
  };
  if (ours) setTimeout(watch, 1000);
  // 한 줄의 칸 수: 쉬움·보통·어려움 (tests/check.js가 실제 판과 견준다). 없는 퍼즐은 칸 선 없이 테두리만 보인다
  const CELLS = {
    skyscraper: [5, 5, 6], numberlink: [6, 7, 7], shikaku: [5, 8, 12], numbrix: [5, 6, 7], binairo: [6, 8, 10], seen: [6, 8, 9], queens: [6, 8, 10],
    jigsaw: [6, 9, 9], kakuro: [7, 8, 10], hitori: [5, 7, 10], masyu: [6, 8, 10], tilt: [6, 7, 8], pipes: [5, 7, 9], tapa: [6, 8, 10], lits: [6, 7, 9],
    chess: [5, 6, 7], sumpath: [4, 5, 6],
  };
  const EDGE = { skyscraper: 1, pipes: .35 }; // 판 둘레 여백이 칸의 몇 배인지 (나머지는 .1)
  const MODES = ['easy', 'normal', 'hard'];
  const entry = (id) => /^(skyscraper|futoshiki|numbrix|jigsaw|kakuro)$/.test(id); // 숫자 입력 퍼즐 (js/catalog.js의 entry, tests/check.js가 확인)
  // 아래 단추판의 줄 수 (높이는 style.css의 .padph). 틀리면 판이 그려질 때 화면이 밀린다
  const padRows = (id, mode) => {
    if (id === 'sumpath') return mode === 'hard' ? 'sum3' : 'sum';
    if (id === 'chess' && mode === 'normal') return 'two'; // 말 종류가 많다
    return /^(klotski|tilt|numberlink|masyu|chess)$/.test(id) || (id === 'futoshiki' && mode === 'easy') ? 'one' : entry(id) ? 'two' : '';
  };
  const loading = (box) => {
    const sign = add(box, 'loading', '불러오는 중…');
    requestAnimationFrame(() => setTimeout(() => sign.classList.add('go'), 100));
  };
  window.pzBlank = (id, mode) => {
    const board = get('board'), pad = get('pad'), key = id + '/' + mode;
    const old = board.querySelector('.boardph');
    if (old && old.getAttribute('data-for') === key) return null; // 이미 그려 두었다
    board.textContent = pad.textContent = '';
    pad.removeAttribute('data-for');
    board.classList.add('blank');
    const box = add(board, 'board boardph' + (id === 'klotski' ? ' tall' : id === 'nonogram' ? ' wide' : ''));
    box.setAttribute('data-for', key);
    const n = CELLS[id] ? CELLS[id][MODES.indexOf(mode)] : 0, edge = n ? EDGE[id] || .1 : 0;
    if (id === 'pipes') box.style.setProperty('--spill', String((edge - .1) / (n + 2 * edge)));
    const lines = add(box, 'lines');
    lines.style.inset = 100 * edge / ((n || 1) + 2 * edge) + '%';
    for (let i = 1; i < n; i++) {
      add(lines, 'v', '', 'i').style.left = 100 * i / n + '%';
      add(lines, 'h', '', 'i').style.top = 100 * i / n + '%';
    }
    loading(box);
    const rows = padRows(id, mode);
    pad.hidden = !rows;
    if (rows) add(pad, 'padph ' + rows);
    return box;
  };

  const root = whole, play = get('play'), credits = get('credits'), dlg = document.querySelector('dialog'); // 첫 번째 dialog가 규칙 창이다
  let turn = 0, unread = ''; // unread: 규칙 창을 열어 두고 아직 닫지 않은 퍼즐
  const enter = () => {
    if (root.classList.contains('routed')) return; // main.js가 화면을 골랐으면 할 일이 없다
    const me = ++turn, at = location.hash.slice(1).split('/'), id = at[0], card = id && document.querySelector('.card[href^="#' + CSS.escape(id) + '/"]');
    // 앞서 보인 것을 거둔다 (앱이 뜨기 전에 뒤로 갔거나 다른 퍼즐로 갔다)
    root.classList.remove('deep', 'playing', 'crediting');
    play.hidden = credits.hidden = true;
    if (dlg.open) { dlg.close(); if (unread) localStorage.removeItem(unread); } // 읽기 전에 떠났다: 다음에 다시 연다
    unread = '';
    dlg.classList.remove('early', 'wait');
    document.querySelectorAll('.rwait').forEach((e) => e.remove());
    if (id === 'credits') {
      root.classList.add('deep', 'crediting');
      credits.hidden = false;
      loading(add(get('creditlist'), 'rwait'));
    }
    if (!card) return; // 없는 퍼즐이면 목록을 보인다
    const mode = MODES.includes(at[1]) ? at[1] : 'normal';
    root.classList.add('deep', 'playing');
    const title = card.querySelector('.cardtitle').textContent;
    const screen = () => {
      if (root.classList.contains('routed') || me !== turn) return; // 그사이 main.js가 화면을 놓았거나 다른 데로 갔다
      play.hidden = false;
      get('ptitle').textContent = title;
      get('btime').style.visibility = 'hidden';
      get('stagemode').textContent = ['쉬움', '보통', '어려움'][MODES.indexOf(mode)];
      window.pzBlank(id, mode);
    };
    // 처음 여는 퍼즐이면 규칙 창부터 연다: 기다리는 동안 목표를 읽는다. 규칙 글은 퍼즐 파일이 오면 채운다 (js/app/rules.js)
    // 창 뒤의 퍼즐 화면은 창을 그린 다음에 놓는다. 한 번에 하면 느린 휴대폰은 첫 장면이 그만큼 늦고, 그동안 멈춘다
    const seen = 'pz-rules-' + id; // 이름은 js/app/store.js의 rulesShown과 같다
    let first = false;
    try {
      first = !localStorage.getItem(seen) && !!dlg.show;
      if (first) localStorage.setItem(seen, '1');
    } catch (e) { first = false; /* 저장소를 쓸 수 없으면 판이 나온 뒤에 연다 */ }
    if (first) {
      unread = seen;
      get('pgoal').textContent = card.querySelector('.cardsub').textContent;
      dlg.classList.add('early', 'wait');
      const box = document.createElement('div');
      box.className = 'rwait';
      get('pgoal').after(box);
      // 첫 장면에는 목표 한 줄과 단추만 놓는다. show()는 단추에 초점을 주느라 그 자리에서 배치까지 하므로, 먼저 열린 모습만 그려 둔다
      dlg.setAttribute('open', '');
      requestAnimationFrame(() => setTimeout(() => {
        if (me !== turn) return;
        if (dlg.open && !dlg.contains(document.activeElement)) {
          dlg.removeAttribute('open');
          dlg.show(); // showModal이 아닌 까닭은 js/app/dom.js의 dialogs에
        }
        get('rtitle').textContent = title;
        loading(box);
        setTimeout(screen);
      }));
    } else screen();
    // 그 퍼즐의 파일을 미리 받는다 (main.js가 돌 때까지 기다리면 느린 네트워크에서 한 번 더 오간다)
    const js = document.querySelector('script[src$="js/common.js"]').getAttribute('src').slice(0, -9); // 배포한 사이트에서는 버전 폴더 안이다
    for (const f of [id, 'seeds/' + id].concat(entry(id) ? 'entry' : [])) {
      const l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'script';
      l.href = js + f + '.js';
      document.head.appendChild(l);
    }
    fetch(js + 'worker.js').catch(() => {}); // 일꾼 파일은 preload가 이어지지 않으므로 브라우저 캐시에만 넣어 둔다
  };
  enter();
  // 느린 네트워크에서 앱이 뜨기 전에 카드를 누르면 주소만 바뀌고 아무 일도 없었다
  addEventListener('hashchange', () => {
    if (root.classList.contains('routed')) return;
    let y = 0; // 목록에서 보던 자리
    try {
      if (!root.classList.contains('deep')) sessionStorage.setItem('pz-list-y', String(Math.round(scrollY))); // js/app/main.js의 LIST_Y
      y = Number(sessionStorage.getItem('pz-list-y')) || 0;
    } catch (e) { /* 자리를 기억하지 못할 뿐이다 */ }
    enter();
    scrollTo(0, root.classList.contains('deep') ? 0 : y);
  });
})();
