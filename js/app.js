// 메뉴와 퍼즐 화면. 주소: #퍼즐id/난이도/번호
(function () {
  const PZ = window.PZ;
  const $ = (id) => document.getElementById(id);
  // 보안 정책(Trusted Types)이 스크립트 주소에 요구하는 규칙: 이 사이트의 js/ 파일과 sw.js만 허락한다
  const base = new URL('./', location.href).href;
  const checkURL = (u) => {
    const href = new URL(u, base).href, rest = href.slice(base.length);
    if (!href.startsWith(base) || !/^(js\/[\w-]+\.js|sw\.js)$/.test(rest)) throw new TypeError('허락하지 않은 스크립트 주소: ' + u);
    return href;
  };
  const policy = window.trustedTypes && trustedTypes.createPolicy('pz', { createScriptURL: checkURL });
  const scriptURL = (u) => (policy ? policy.createScriptURL(u) : checkURL(u));
  const done = $('done');
  const closeDone = () => { if (done.open) done.close(); };
  const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };
  let ctrl = null, cur = null, started = 0, timer = 0, finished = false, solvedOnce = false, rulesFor = null;
  // 새 버전 파일을 받았으면, 사용자가 다른 화면으로 옮길 때 그 화면을 새 버전으로 연다 (푸는 중이면 목록으로 갈 때)
  let updateReady = false;
  // 문제를 만드는 동안 판·숫자판 자리를 비우지 않는다 (아래 단추가 튀거나 스크롤이 움직이지 않게).
  // 퍼즐·난이도·화면 폭마다 실제로 그려진 높이를 기억해 두었다가 다음에 그만큼 자리를 잡아 둔다
  let shownId = null;
  const sizeKey = (id, mode) => `pz-h-${id}-${mode}-${Math.round(innerWidth / 20)}-${Math.round(innerHeight / 40)}`;
  const PADDED = new Set(['klotski', 'tilt', 'numberlink', 'masyu']); // 숫자 입력 퍼즐 말고도 아래 단추판이 있는 퍼즐
  // 만드는 동안: aria-busy와 inert로 옛 판을 건드리거나 (키보드 포함) 화면 읽기 프로그램이 읽지 않게 한다
  const busy = (on) => { for (const el of [$('board'), $('pad')]) { el.inert = on; if (on) el.setAttribute('aria-busy', 'true'); else el.removeAttribute('aria-busy'); } };
  // 새 문제를 만드는 동안 판이 inert가 되면 초점이 빠진다: 판에 초점이 있었으면 새 판에 다시 준다
  let boardHadFocus = false;
  function holdSpace(c, mode) {
    const board = $('board'), pad = $('pad');
    boardHadFocus = board.contains(document.activeElement);
    if (shownId === c.id && board.firstChild) {
      // 같은 퍼즐: 옛 판을 흐리게 둔 채 새 판을 기다린다
      busy(true);
      return;
    }
    shownId = null;
    board.textContent = '';
    pad.textContent = '';
    busy(true);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(sizeKey(c.id, mode))); } catch (e) { /* 없으면 짐작 */ }
    const ph = PZ.el('div', { class: 'board boardph' + (c.id === 'klotski' ? ' tall' : c.id === 'nonogram' ? ' wide' : '') }, board);
    if (saved && saved.b) ph.style.height = saved.b + 'px';
    const padH = saved ? saved.p : c.entry || PADDED.has(c.id) ? 112 : 0;
    pad.hidden = !padH;
    if (padH) PZ.el('div', { class: 'padph', style: `height:${padH}px` }, pad);
  }
  function rememberSize(id, mode) {
    requestAnimationFrame(() => {
      if (shownId !== id) return;
      const b = Math.round($('board').getBoundingClientRect().height), p = $('pad').hidden ? 0 : Math.round($('pad').getBoundingClientRect().height);
      try { localStorage.setItem(sizeKey(id, mode), JSON.stringify({ b, p })); } catch (e) { /* 저장 못 해도 괜찮다 */ }
    });
  }
  // 작은 화면에서는 한 번 본 퍼즐의 규칙을 접어 판이 먼저 보이게 한다.
  // 열고 닫기는 퍼즐 스크립트 없이도 정할 수 있으므로 고르자마자 정한다 (나중에 접히며 판이 움직이지 않게)
  function rulesOpen(id) {
    if (rulesFor === id) return;
    rulesFor = id;
    const small = matchMedia('(max-width: 520px), (max-height: 560px)').matches, k = 'pz-rules-' + id;
    $('rulesbox').open = !small || !localStorage.getItem(k);
    localStorage.setItem(k, '1');
  }
  function setRules(p) {
    rulesOpen(p.id);
    if ($('prules').dataset.id === p.id) return;
    $('prules').dataset.id = p.id;
    richText($('prules'), p.rules);
    $('phowto').textContent = p.howto;
  }
  // 규칙 글에 쓰는 굵은 글씨(<b>)와 줄바꿈(<br>)만 요소로 만든다 (innerHTML을 쓰지 않는다)
  function richText(el, str) {
    el.textContent = '';
    let bold = false;
    for (const part of str.split(/(<\/?b>|<br>)/)) {
      if (part === '<b>') bold = true;
      else if (part === '</b>') bold = false;
      else if (part === '<br>') el.append(document.createElement('br'));
      else if (part) el.append(bold ? PZ.el('b', null, null, part) : part);
    }
  }

  // ---------- 메뉴 ----------
  const cards = $('cards');
  for (const p of PZ.catalog) {
    const a = PZ.el('a', { class: 'card', href: '#' + p.id + '/normal' }, PZ.el('li', null, cards));
    PZ.el('h2', { class: 'cardtitle' }, a, p.title);
    PZ.el('span', { class: 'cardsub' }, a, p.sub);
    // 누르기 시작하거나 마우스를 올리면 퍼즐 스크립트를 미리 받기 시작한다 (느린 네트워크에서 손을 떼는 사이에 받는다)
    const warm = () => loadPuzzle(p).catch(() => {});
    a.addEventListener('pointerdown', warm);
    a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') warm(); });
    a.addEventListener('focus', warm);
    const best = localStorage.getItem('pz-solved-' + p.id);
    if (best) PZ.el('span', { class: 'cardbadge' }, a, `${best}문제 풂`);
  }

  // ---------- 퍼즐 스크립트 받기 ----------
  // 첫 화면에는 목록만 필요하므로 퍼즐 스크립트는 고를 때 받는다 (느린 네트워크)
  const scriptsOf = (c) => (c.entry ? ['entry.js', c.file] : [c.file]);
  const urlOf = (f) => new URL('js/' + f, location.href).href;
  const loading = new Map();
  const loadScript = (f) => {
    if (!loading.has(f))
      loading.set(f, new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = scriptURL('js/' + f);
        el.onload = resolve;
        el.onerror = () => { loading.delete(f); el.remove(); reject(new Error(f)); }; // 다음에 다시 시도할 수 있게
        document.head.appendChild(el);
      }));
    return loading.get(f);
  };
  const loadPuzzle = (c) => Promise.all(scriptsOf(c).map(loadScript)).then(() => PZ.puzzles.find((x) => x.id === c.id));

  // ---------- 문제 만들기 ----------
  // 일꾼(Web Worker)에서 만들어 화면이 멈추지 않게 한다. 일꾼을 쓸 수 없으면(파일로 직접 연 경우 등) 여기서 만든다.
  // 푸는 동안 다음 문제를 미리 만들어 두어 '새 문제'가 바로 뜨게 한다 (느린 휴대폰)
  let worker = null, jobs = 0, pending = null, ready = null;
  function startWorker() {
    try {
      worker = new Worker(scriptURL('js/worker.js'));
      worker.postMessage({ preload: [urlOf('common.js')] });
      worker.onmessage = ({ data }) => {
        if (!pending || data.job !== pending.job) return;
        const job = pending;
        pending = null;
        if (data.error) fail(job); else job.resolve(data.puzzle);
      };
      worker.onerror = (e) => {
        e.preventDefault();
        worker = null;
        if (pending) { const job = pending; pending = null; fail(job); }
      };
    } catch (e) { worker = null; }
  }
  // 일꾼이 실패하면 여기서 만든다. 미리 만들기였다면 화면을 멈추지 않도록 그냥 버린다
  const fail = (job) => { if (!job.ahead) job.local(); };
  function generate(c, p, mode, seed, ahead = false) {
    const key = `${p.id}/${mode}/${seed}`;
    if (ready && ready.key === key) { const q = ready.puzzle; ready = null; return Promise.resolve(q); }
    if (pending && pending.key === key) { pending.ahead = pending.ahead && ahead; return pending.promise; }
    if (pending) { worker.terminate(); worker = null; pending = null; } // 아직 만들던 문제는 버린다
    if (!worker) startWorker();
    if (!worker && ahead) return null;
    const { promise, resolve } = Promise.withResolvers();
    // '만드는 중'이 먼저 그려지도록 잠깐 미룬 뒤 만든다
    const local = () => setTimeout(() => resolve(p.generate(mode, PZ.rng(seed))), 30);
    if (!worker) { local(); return promise; }
    pending = { key, job: ++jobs, resolve, local, promise, ahead };
    worker.postMessage({ job: jobs, id: p.id, mode, seed, scripts: ['common.js', ...scriptsOf(c)].map(urlOf) });
    return promise;
  }
  function makeAhead(c, p, mode) {
    const seed = newSeed(), key = `${p.id}/${mode}/${seed}`;
    const pr = generate(c, p, mode, seed, true);
    if (!pr) return null;
    pr.then((q) => { if (!(ready && ready.key === key) && cur && cur.next === seed) ready = { key, puzzle: q }; });
    return seed;
  }

  // ---------- 퍼즐 화면 ----------
  // 잠깐 뜨는 알림: 맨 위 층(popover)에 띄우고 화면 읽기 프로그램에도 알린다
  // 4초 뒤 저절로 닫히지만, 마우스를 올리거나 초점이 들어가 있는 동안은 닫지 않는다 (KWCAG 6.2.1 응답시간 조절)
  function toast(text) {
    if (done.open) return; // 완료 창이 열려 있으면 띄우지 않는다
    const t = $('toast');
    $('toasttext').textContent = text;
    if (!t.matches(':popover-open')) t.showPopover();
    if (document.ariaNotify) document.ariaNotify(text);
    else { const a = $('announce'); a.textContent = ''; requestAnimationFrame(() => (a.textContent = text)); }
    toastLater();
  }
  const toastLater = () => {
    const t = $('toast');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => { if (t.matches(':hover, :focus-within')) return toastLater(); if (t.matches(':popover-open')) t.hidePopover(); }, 4000);
  };
  $('toast').addEventListener('pointerenter', () => clearTimeout(toast.t));
  $('toast').addEventListener('pointerleave', toastLater);
  $('toast').addEventListener('focusin', () => clearTimeout(toast.t));
  $('toast').addEventListener('focusout', toastLater);
  const fmt = (ms) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
  };
  // 시간을 숨겼거나 탭이 안 보이면 글자를 바꾸지 않는다 (다시 보일 때 바로 맞춘다)
  function tick() { if (!finished && !document.hidden && !$('pstatus').classList.contains('notime')) $('ptime').textContent = fmt(Date.now() - started); }
  document.addEventListener('visibilitychange', tick);
  // 걸린 시간은 알려 주기만 한다 (제한 시간 없음). 매초 바뀌는 글자가 거슬리면 숨길 수 있다 (KWCAG 6.2.2 정지 기능)
  const timeHidden = () => localStorage.getItem('pz-time-hidden') === '1';
  function showTimePref() {
    const off = timeHidden();
    $('pstatus').classList.toggle('notime', off);
    tick();
  }
  $('btime').addEventListener('click', () => {
    try { localStorage.setItem('pz-time-hidden', timeHidden() ? '0' : '1'); } catch (e) { /* 저장 못 해도 이번에는 바꾼다 */ }
    showTimePref();
  });
  showTimePref();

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
      if (!done.open) done.showModal();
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
    else if (r.errors) m.textContent = `규칙에 어긋난 곳이 ${r.errors}군데 있습니다. 점선 테두리나 밑줄이 붙은 곳을 보십시오.`;
    else if (r.note && !r.empty) m.textContent = r.note;
    else m.textContent = `지금까지 틀린 곳은 없습니다. 남은 ${r.unit || '칸'} ${r.empty}.`;
  }

  function show(p, puzzle, label, mode) {
    // 판·숫자판을 비우고 새로 그리는 동안 그 자리 높이를 붙잡아 둔다. 판 크기를 재는 사이 문서가 잠깐
    // 짧아지면 브라우저가 스크롤을 끌어올리고 되돌리지 않는다. 새 판이 자리 잡은 다음 장면에 놓는다
    const stage = $('board').parentNode;
    stage.style.minHeight = stage.getBoundingClientRect().height + 'px';
    requestAnimationFrame(() => requestAnimationFrame(() => { stage.style.minHeight = ''; }));
    $('board').textContent = '';
    $('pad').textContent = '';
    $('msg').textContent = '';
    closeDone();
    finished = false;
    solvedOnce = false;
    $('ptitle').textContent = p.title;
    setRules(p);
    busy(false);
    ctrl = p.mount($('board'), puzzle, { pad: $('pad'), changed, toast });
    $('pad').hidden = !$('pad').childElementCount;
    // 판 이름과 조작법 (화면 읽기 프로그램이 판에 들어갈 때 읽는다)
    const bsvg = $('board').querySelector('svg');
    if (bsvg) { bsvg.setAttribute('aria-label', p.title); bsvg.setAttribute('aria-describedby', 'phowto'); }
    if (bsvg && boardHadFocus) bsvg.focus({ preventScroll: true });
    boardHadFocus = false;
    shownId = p.id;
    rememberSize(p.id, mode);
    started = Date.now();
    clearInterval(timer);
    timer = setInterval(tick, 1000);
    $('btime').style.visibility = '';
    tick();
    setInfo();
    $('pinfo').textContent = label + ' · ' + $('pinfo').textContent;
  }

  function chooser(p, mode) {
    const box = $('choose');
    // 난이도 단추를 눌러 왔으면 다시 그린 뒤에도 그 단추에 초점을 둔다 (초점이 사라지지 않게)
    const refocus = box.contains(document.activeElement) || chooser.pending;
    chooser.pending = false;
    box.textContent = '';
    // 퍼즐 스크립트를 받기 전에는 크기 글자만 비워 같은 높이로 그려 둔다 (p.diffs가 아직 없음)
    for (const d of ['easy', 'normal', 'hard']) {
      const a = PZ.el('a', { class: 'chip' + (mode === d ? ' on' : ''), href: `#${p.id}/${d}/${newSeed()}` }, box, DIFF_NAMES[d]);
      if (mode === d) a.setAttribute('aria-current', 'true');
      PZ.el('small', null, a, p.diffs ? p.diffs[d] : '\u00a0');
      if (mode === d && refocus) a.focus({ preventScroll: true });
    }
  }
  $('choose').addEventListener('click', (e) => { if (e.target.closest('.chip')) chooser.pending = true; });
  const newSeed = () => Math.floor(Math.random() * 1e6);

  function route() {
    let [id, mode, seedStr] = location.hash.slice(1).split('/');
    const c = PZ.catalog.find((x) => x.id === id);
    clearInterval(timer);
    ctrl = null;
    if (updateReady) { location.reload(); return; } // 새 버전은 사용자가 화면을 옮길 때에만, 옮겨 갈 화면으로 읽는다
    if (!c) {
      const from = cur && cur.c.id;
      cur = null;
      rulesFor = null; // 목록에 다녀오면 규칙 접기를 다시 정한다
      const wasPlaying = !$('play').hidden;
      $('menu').hidden = false;
      $('play').hidden = true;
      closeDone();
      document.title = '심심풀이 퍼즐';
      // 퍼즐에서 목록으로 돌아오면 방금 하던 퍼즐 카드에 초점을 둔다 (초점이 사라지지 않게)
      const back = wasPlaying && from && cards.querySelector(`a[href^="#${from}/"]`);
      if (back) back.focus();
      return;
    }
    const entering = $('play').hidden;
    if ($('play').hidden) window.scrollTo(0, 0); // 목록에서 들어올 때는 맨 위부터
    $('menu').hidden = true;
    $('play').hidden = false;
    document.title = `${c.title} · 심심풀이 퍼즐`;
    if (!DIFF_NAMES[mode]) mode = 'normal';
    const seed = +seedStr || newSeed();
    const me = (cur = { c, p: null, mode, seed, next: null });
    $('ptitle').textContent = c.title;
    if (entering) $('ptitle').focus({ preventScroll: true }); // 화면 읽기 프로그램이 새 화면의 제목부터 읽게
    holdSpace(c, mode);
    $('msg').textContent = '';
    closeDone();
    // 시간 자리는 보이지 않게 남겨 둔다 (나중에 시간이 나타나며 상태 줄이 두 줄로 바뀌지 않게)
    $('ptime').textContent = '0분 00초';
    $('btime').style.visibility = 'hidden';
    if ($('prules').dataset.id !== c.id) { $('prules').textContent = c.sub; $('prules').dataset.id = ''; $('phowto').textContent = ''; }
    rulesOpen(c.id);
    const p0 = PZ.puzzles.find((x) => x.id === id);
    let slow = 0;
    if (!p0) {
      chooser(c, mode);
      $('pinfo').textContent = `${seed}번 · 받는 중…`;
      slow = setTimeout(() => { if (cur === me && !me.p) $('pinfo').textContent = `${seed}번 · 받는 중… (연결이 느립니다)`; }, 4000);
    }
    (p0 ? Promise.resolve(p0) : loadPuzzle(c)).then(
      (p) => {
        clearTimeout(slow);
        if (cur !== me) return;
        me.p = p;
        chooser(p, mode);
        setRules(p); // 규칙은 판 위에 있으므로 문제를 만들기 전에 채워 둔다
        // 다 만든 뒤와 같은 꼴로 써서 줄 수가 바뀌지 않게 한다
        $('pinfo').textContent = `${seed}번 · 만드는 중…`;
        return generate(c, p, mode, seed).then((q) => {
          if (cur !== me) return;
          show(p, q, `${seed}번`, mode); // 난이도·크기는 고른 단추에 보이므로 상태 줄은 한 줄로 짧게
          me.next = makeAhead(c, p, mode);
        });
      },
      () => {
        clearTimeout(slow);
        if (cur !== me) return;
        $('pinfo').textContent = '퍼즐을 받지 못했습니다. 인터넷 연결을 확인하십시오. ';
        PZ.el('button', { type: 'button', class: 'retry' }, $('pinfo'), '다시 받기').addEventListener('click', route);
      },
    );
  }

  function newPuzzle() {
    if (!cur) return;
    location.hash = `${cur.c.id}/${cur.mode}/${cur.next || newSeed()}`;
  }

  $('bcheck').addEventListener('click', check);
  $('breset').addEventListener('click', () => {
    if (!ctrl) return;
    ctrl.reset();
    finished = false; started = Date.now(); clearInterval(timer); timer = setInterval(tick, 1000); tick();
    $('msg').textContent = '';
  });
  $('bnew').addEventListener('click', newPuzzle);
  // 완료 창 단추는 <form method="dialog">로 닫힌다. '새 문제'면 값이 'new'
  done.addEventListener('close', () => {
    const v = done.returnValue;
    done.returnValue = '';
    if (v === 'new') newPuzzle();
  });
  // 판 조작 키는 판(또는 아무 곳도 고르지 않은 상태)과 숫자판에서만 받는다. 다른 단추·링크에 초점이 있으면
  // 숫자·화살표 키는 그쪽 것이다 (KWCAG 6.1.4 문자 단축키: 한 글자 키가 엉뚱한 곳에서 판을 바꾸지 않게)
  const boardKeys = (e) => {
    const t = e.target;
    if ($('board').contains(t)) return true;
    if (t === document.body || t === document.documentElement) {
      // 아무 곳에도 초점이 없을 때: 화살표만 받아 초점을 판으로 옮긴다 (그다음 키부터는 판이 받는다)
      const svg = $('board').querySelector('svg');
      if (!svg || !/^Arrow/.test(e.key)) return false;
      svg.focus({ preventScroll: true });
      return true;
    }
    return $('pad').contains(t) && e.key !== ' ' && e.key !== 'Enter';
  };
  document.addEventListener('keydown', (e) => {
    if (!ctrl || done.open || e.altKey || ((e.ctrlKey || e.metaKey) && e.key !== 'z') || !boardKeys(e)) return;
    ctrl.key(e);
  });
  // 본문 바로가기: 주소(#)를 바꾸면 화면이 바뀌므로 초점만 옮긴다
  $('skip').addEventListener('click', (e) => {
    e.preventDefault();
    const to = !$('play').hidden ? $('ptitle') : $('main');
    to.focus();
  });
  window.addEventListener('hashchange', route);
  route();

  // 한 번 받은 파일을 저장해 두어 느린 네트워크·오프라인에서도 바로 열리게 (sw.js)
  const conn = navigator.connection;
  const slowNet = !!(conn && (conn.saveData || /2g|3g/.test(conn.effectiveType || '')));
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.updated) updateReady = true; }); // 저절로 새로 읽지 않는다 (KWCAG 7.2.1)
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(scriptURL('sw.js')).then(() => navigator.serviceWorker.ready).then((reg) => {
        // 빠른 연결이면 남은 퍼즐 파일도 조용히 받아 두어 어느 퍼즐이든 바로, 오프라인에서도 열리게 한다.
        // 데이터 절약 모드나 느린 연결에서는 받지 않는다
        if (!slowNet && reg.active) reg.active.postMessage({ precache: ['entry.js', ...PZ.catalog.map((c) => c.file)].map((f) => 'js/' + f) });
      }).catch(() => {});
    });
  // 화면이 뜬 뒤 한가할 때 일꾼을 미리 띄워 둔다 (첫 문제를 고를 때 일꾼 파일을 기다리지 않게)
  (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { if (!worker && !pending) startWorker(); });
})();
