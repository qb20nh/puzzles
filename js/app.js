// 메뉴와 퍼즐 화면. 주소: #퍼즐id/난이도/번호
(function () {
  const PZ = window.PZ;
  const $ = (id) => document.getElementById(id);
  const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };
  let ctrl = null, cur = null, started = 0, timer = 0, finished = false, solvedOnce = false, rulesFor = null;
  // 새 버전 파일을 받았으면, 목록에 있거나 아직 손대지 않은 문제일 때 다시 읽는다 (푸는 중이면 목록으로 갈 때)
  let updateReady = false, touched = false;
  const applyUpdate = () => { if (updateReady && (!cur || !touched)) location.reload(); };

  // ---------- 메뉴 ----------
  const cards = $('cards');
  for (const p of PZ.catalog) {
    const a = PZ.el('a', { class: 'card', href: '#' + p.id + '/normal' }, cards);
    PZ.el('span', { class: 'cardtitle' }, a, p.title);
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
        el.src = 'js/' + f;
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
      worker = new Worker('js/worker.js');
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
    let resolve;
    const promise = new Promise((r) => (resolve = r));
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
    touched = true;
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
    // 작은 화면에서는 한 번 본 퍼즐의 규칙을 접어 판이 먼저 보이게 한다
    if (rulesFor !== p.id) {
      rulesFor = p.id;
      const small = matchMedia('(max-width: 520px), (max-height: 560px)').matches, k = 'pz-rules-' + p.id;
      $('rulesbox').open = !small || !localStorage.getItem(k);
      localStorage.setItem(k, '1');
    }
    touched = false;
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
    for (const d of ['easy', 'normal', 'hard']) add(d, `${DIFF_NAMES[d]}<small>${p.diffs[d]}</small>`, `#${p.id}/${d}/${newSeed()}`);
  }
  const newSeed = () => Math.floor(Math.random() * 1e6);

  function route() {
    let [id, mode, seedStr] = location.hash.slice(1).split('/');
    const c = PZ.catalog.find((x) => x.id === id);
    clearInterval(timer);
    ctrl = null;
    if (!c) {
      cur = null;
      rulesFor = null; // 목록에 다녀오면 규칙 접기를 다시 정한다
      applyUpdate();
      $('menu').hidden = false;
      $('play').hidden = true;
      $('done').hidden = true;
      document.title = '심심풀이 퍼즐';
      return;
    }
    $('menu').hidden = true;
    $('play').hidden = false;
    document.title = `${c.title} · 심심풀이 퍼즐`;
    if (!DIFF_NAMES[mode]) mode = 'normal';
    const seed = +seedStr || newSeed();
    const me = (cur = { c, p: null, mode, seed, next: null });
    $('ptitle').textContent = c.title;
    $('board').textContent = '';
    $('pad').textContent = '';
    $('pad').hidden = true;
    $('msg').textContent = '';
    $('done').hidden = true;
    $('ptime').textContent = '';
    if (rulesFor !== c.id) { $('prules').textContent = ''; $('phowto').textContent = ''; }
    const p0 = PZ.puzzles.find((x) => x.id === id);
    let slow = 0;
    if (!p0) {
      $('choose').textContent = '';
      $('pinfo').textContent = '퍼즐을 받는 중…';
      slow = setTimeout(() => { if (cur === me && !me.p) $('pinfo').textContent = '퍼즐을 받는 중… (연결이 느립니다)'; }, 4000);
    }
    (p0 ? Promise.resolve(p0) : loadPuzzle(c)).then(
      (p) => {
        clearTimeout(slow);
        if (cur !== me) return;
        me.p = p;
        chooser(p, mode);
        $('pinfo').textContent = '문제를 만드는 중…';
        return generate(c, p, mode, seed).then((q) => {
          if (cur !== me) return;
          show(p, q, `${DIFF_NAMES[mode]} ${p.diffs[mode]} · ${seed}번`);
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
  $('dnew').addEventListener('click', newPuzzle);
  $('dclose').addEventListener('click', () => ($('done').hidden = true));
  document.addEventListener('keydown', (e) => {
    if (!ctrl || e.altKey || ((e.ctrlKey || e.metaKey) && e.key !== 'z')) return;
    if (e.key === 'Escape') { $('done').hidden = true; return; }
    ctrl.key(e);
  });
  window.addEventListener('hashchange', route);
  route();

  // 한 번 받은 파일을 저장해 두어 느린 네트워크·오프라인에서도 바로 열리게 (sw.js)
  const conn = navigator.connection;
  const slowNet = !!(conn && (conn.saveData || /2g|3g/.test(conn.effectiveType || '')));
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.updated) { updateReady = true; applyUpdate(); } });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((reg) => {
        // 빠른 연결이면 남은 퍼즐 파일도 조용히 받아 두어 어느 퍼즐이든 바로, 오프라인에서도 열리게 한다.
        // 데이터 절약 모드나 느린 연결에서는 받지 않는다
        if (!slowNet && reg.active) reg.active.postMessage({ precache: ['entry.js', ...PZ.catalog.map((c) => c.file)].map((f) => 'js/' + f) });
      }).catch(() => {});
    });
  // 화면이 뜬 뒤 한가할 때 일꾼을 미리 띄워 둔다 (첫 문제를 고를 때 일꾼 파일을 기다리지 않게)
  (window.requestIdleCallback || ((f) => setTimeout(f, 800)))(() => { if (!worker && !pending) startWorker(); });
})();
