// 메뉴와 퍼즐 화면. 주소: #퍼즐id/a4 또는 #퍼즐id/난이도/번호
(function () {
  const PZ = window.PZ;
  const $ = (id) => document.getElementById(id);
  const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };
  let ctrl = null, cur = null, started = 0, timer = 0, finished = false, solvedOnce = false;

  // ---------- 메뉴 ----------
  const cards = $('cards');
  for (const p of PZ.puzzles) {
    const a = PZ.el('a', { class: 'card', href: '#' + p.id + (p.a4 ? '/a4' : '/normal') }, cards);
    PZ.el('span', { class: 'cardtag' }, a, p.a4 ? '종이 문제 있음' : '새 문제');
    PZ.el('span', { class: 'cardtitle' }, a, p.title);
    PZ.el('span', { class: 'cardsub' }, a, p.rules.replace(/<[^>]+>/g, '').split('. ')[0] + '.');
    const best = localStorage.getItem('pz-solved-' + p.id);
    if (best) PZ.el('span', { class: 'cardbadge' }, a, `${best}문제 풂`);
  }

  // ---------- 퍼즐 화면 ----------
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), 1800);
  }
  const fmt = (ms) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
  };
  function tick() { if (!finished) $('ptime').textContent = fmt(Date.now() - started); }

  function setInfo() {
    if (!ctrl) return;
    const r = ctrl.check();
    let s;
    if (r.done) s = '완료!';
    else if (r.note && r.empty === 0) s = r.note;
    else if (r.empty) s = (r.note ? r.note + ' · ' : '') + `남은 ${r.unit || '칸'} ${r.empty}`;
    else s = r.note || (r.errors ? '규칙에 어긋난 곳이 있습니다' : '');
    $('pinfo').textContent = s;
    return r;
  }

  function changed() {
    const r = setInfo();
    $('msg').textContent = '';
    if (r && r.done && !finished) {
      finished = true;
      clearInterval(timer);
      const spent = fmt(Date.now() - started);
      $('ptime').textContent = spent;
      $('donetime').textContent = `걸린 시간 ${spent}`;
      $('done').hidden = false;
      if (!solvedOnce) {
        solvedOnce = true;
        const k = 'pz-solved-' + cur.p.id;
        localStorage.setItem(k, String(+(localStorage.getItem(k) || 0) + 1));
      }
    }
  }

  function check() {
    const r = ctrl.check();
    const m = $('msg');
    if (r.done) m.textContent = '다 맞았습니다!';
    else if (r.errors) m.textContent = `규칙에 어긋난 곳이 ${r.errors}군데 있습니다. 빨간색으로 표시된 곳을 보십시오.`;
    else if (r.note && !r.empty) m.textContent = r.note;
    else m.textContent = `지금까지 틀린 곳은 없습니다. 남은 ${r.unit || '칸'} ${r.empty}.`;
  }

  function show(p, puzzle, label) {
    $('board').textContent = '';
    $('pad').textContent = '';
    $('msg').textContent = '';
    $('done').hidden = true;
    finished = false;
    solvedOnce = false;
    $('ptitle').textContent = p.title;
    $('prules').innerHTML = p.rules;
    $('phowto').textContent = p.howto;
    ctrl = p.mount($('board'), puzzle, { pad: $('pad'), changed, toast });
    $('pad').hidden = !$('pad').childElementCount;
    started = Date.now();
    clearInterval(timer);
    timer = setInterval(tick, 1000);
    tick();
    setInfo();
    $('pinfo').textContent = label + ' · ' + $('pinfo').textContent;
  }

  function chooser(p, active) {
    const box = $('choose');
    box.textContent = '';
    const add = (key, text, href) => {
      const a = PZ.el('a', { class: 'chip' + (active === key ? ' on' : ''), href }, box);
      a.innerHTML = text;
    };
    if (p.a4) add('a4', `종이 문제<small>${p.source}</small>`, '#' + p.id + '/a4');
    for (const d of ['easy', 'normal', 'hard']) add(d, `${DIFF_NAMES[d]}<small>${p.diffs[d]}</small>`, `#${p.id}/${d}/${newSeed()}`);
  }
  const newSeed = () => Math.floor(Math.random() * 1e6);

  function route() {
    let [id, mode, seedStr] = location.hash.slice(1).split('/');
    const p = PZ.puzzles.find((x) => x.id === id);
    clearInterval(timer);
    if (!p) {
      ctrl = null; cur = null;
      $('menu').hidden = false;
      $('play').hidden = true;
      $('done').hidden = true;
      document.title = '심심풀이 퍼즐';
      return;
    }
    $('menu').hidden = true;
    $('play').hidden = false;
    document.title = `${p.title} · 심심풀이 퍼즐`;
    if (!DIFF_NAMES[mode] && p.a4) {
      cur = { p, mode: 'a4' };
      chooser(p, 'a4');
      show(p, p.a4, `종이 문제 (${p.source})`);
      return;
    }
    if (!DIFF_NAMES[mode]) mode = 'normal';
    const seed = +seedStr || newSeed();
    cur = { p, mode, seed };
    chooser(p, mode);
    $('board').textContent = '';
    $('pad').textContent = '';
    $('pinfo').textContent = '문제를 만드는 중…';
    $('ptime').textContent = '';
    // 화면에 '만드는 중'이 먼저 보이도록 잠깐 미룸
    setTimeout(() => {
      const q = p.generate(mode, PZ.rng(seed));
      if (cur && cur.p === p && cur.seed === seed) show(p, q, `${DIFF_NAMES[mode]} ${p.diffs[mode]} · ${seed}번`);
    }, 30);
  }

  function newPuzzle() {
    if (!cur) return;
    const mode = cur.mode === 'a4' ? 'normal' : cur.mode;
    location.hash = `${cur.p.id}/${mode}/${newSeed()}`;
  }

  $('bcheck').addEventListener('click', check);
  $('breset').addEventListener('click', () => {
    if (!ctrl) return;
    ctrl.reset();
    finished = false; started = Date.now(); clearInterval(timer); timer = setInterval(tick, 1000); tick();
    $('msg').textContent = '';
  });
  $('bnew').addEventListener('click', newPuzzle);
  $('dnew').addEventListener('click', newPuzzle);
  $('dclose').addEventListener('click', () => ($('done').hidden = true));
  document.addEventListener('keydown', (e) => {
    if (!ctrl || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { $('done').hidden = true; return; }
    ctrl.key(e);
  });
  window.addEventListener('hashchange', route);
  route();
})();
