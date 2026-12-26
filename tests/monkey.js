// 마구 눌러 보기: 진짜 브라우저에서 아무렇게나 조작하며 오류·멈칫함·메모리 누수를 찾는다
//   bun tests/monkey.js [퍼즐,…|all] [동작 수] [씨앗]     예: bun tests/monkey.js pipes 300 7
//   THEME=<이름>(glass, material, winui, c64, crayon, aero)을 주면 그 테마(js/theme/)를 켠 채 돌린다. 다른 테마로 바꾸기, 끄기, 색 고르기도 섞는다
//   LAG=1을 주면 느린 휴대폰(Lighthouse의 저사양 기준보다 두 배 느린 기기)만큼 늦춰 멈칫함도 잰다. PC를 가만히 두고 잴 것
// 아무렇게나 고르는 차례는 씨앗으로 정하므로, 실패하면 같은 씨앗으로 다시 해 볼 수 있다. 보는 것:
//   마구 누르기  누르기·끌기·키·단추·난이도·앞뒤로 가기·화면 돌리기 사이 어디서도 오류가 없고 화면이 온전한지
//   되돌리기     끝까지 되돌리면 처음 상태, 다시 하면 마지막 상태, 새로 읽어도 풀던 상태인지
//   창           초점이 창 안에서 돌고, 바깥을 눌러도 판이 바뀌지 않고, Esc로 닫히는지. 깬 뒤 다음 스테이지로 가는지
//   스테이지     앞뒤 화살표와 번호 창으로 옮기면 주소·번호·초점이 맞고, 못 여는 번호는 눌리지 않고, 키로도 고를 수 있는지
//   앞뒤로       판을 만드는 도중이나 창이 열려 있을 때 뒤로·앞으로 가도 화면이 맞고 풀던 판이 이어지는지
//   누수         스테이지·화면을 거듭 바꿔도 요소·듣는 이(listener)·메모리가 늘지 않는지
//   엉터리 값    이상한 주소와 망가진 저장값으로 열어도 오류 없이 열리는지
const { open, wait } = require('./browser.js');
const server = require('./serve.js');

const [which = 'all', countArg = '120', seedArg] = process.argv.slice(2);
const COUNT = +countArg, SEED = seedArg === undefined ? (Date.now() % 1e6) : +seedArg, LAG = !!process.env.LAG, THEME = process.env.THEME || '';
const SLOW_INDEX = 132; // 느린 휴대폰의 Lighthouse benchmarkIndex: 크롬 개발자 도구의 저사양 기준(264)의 절반
const LIMIT = 100; // 한 번에 멈춰도 되는 시간(ms)

let state = 0, lost = () => '';
const rnd = () => { state = (state + 0x6d2b79f5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (n) => Math.floor(rnd() * n);
const pick = (list) => list[int(list.length)];

// 화면이 뜨기 전에 넣는 것: 오류 모으기, 멈칫함 모으기, 퍼즐 손잡이(Controller) 붙잡기
const INJECT = `(() => {
  if (!location.protocol.startsWith('http')) return; // 뒤로 가다 나온 빈 페이지
  ${THEME ? `try { localStorage.setItem('pz-theme', '${THEME}'); } catch (e) { /* 저장을 막은 곳 */ }` : ''}
  const T = window.T = { errors: [], tasks: [], ctrl: null, opened: [] };
  { const f = HTMLDialogElement.prototype.show; HTMLDialogElement.prototype.show = function () { T.opened.push(this.id + (document.querySelector('dialog[open]') ? '(다른 창 위에)' : '')); return f.call(this); }; }
  addEventListener('error', (e) => T.errors.push(e.message + ' ' + (e.filename || '').split('/').pop() + ':' + e.lineno));
  addEventListener('unhandledrejection', (e) => T.errors.push('받지 않은 거절: ' + (e.reason && e.reason.stack || e.reason)));
  document.addEventListener('securitypolicyviolation', (e) => T.errors.push('보안 정책 위반: ' + e.violatedDirective + ' ' + e.blockedURI));
  new PerformanceObserver((l) => { for (const e of l.getEntries()) T.tasks.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  // 테마가 셰이더에 숫자가 아닌 값(NaN, 무한대)을 넘기면 오류 없이 검게만 그려진다
  if (${!!THEME}) for (const k of ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv']) {
    const P = WebGL2RenderingContext.prototype, f = P[k]; let told = false;
    P[k] = function (at, v) { if (!told && ![...v].every(Number.isFinite)) { told = true; T.errors.push('셰이더에 숫자가 아닌 값: ' + k + ' ' + [...v]); } return f.call(this, at, v); };
  }
  // 테마가 켜지는 동안에도 마우스는 움직인다 (켜기는 여러 장면에 걸친다). 켜진 뒤 0.5초까지. 검사가 진짜 마우스를 움직이면 그만둔다: 마우스가 둘이면 레트로가 누르는 자리를 엉뚱한 쪽에 맞춘다
  let real = false; for (const k of ['pointermove', 'pointerdown']) addEventListener(k, (e) => { real ||= e.isTrusted; }, true);
  T.stir = (most) => { let n = 0, after = 25; real = false; const t = setInterval(() => {
    if (real || n++ > most || (document.documentElement?.classList.contains('themed') && n > 25 && !after--)) { clearInterval(t); return; }
    (document.body || document).dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: innerWidth * (n % 7) / 6, clientY: innerHeight * (n % 11) / 10 }));
  }, 20); };
  if (${!!THEME}) T.stir(400);
  let pz;
  Object.defineProperty(window, 'PZ', { configurable: true, get: () => pz, set(v) {
    pz = v;
    let register;
    Object.defineProperty(v, 'register', { configurable: true, get: () => register, set(f) {
      register = (p) => { const mount = p.mount; p.mount = (...a) => (T.ctrl = mount(...a)); return f(p); };
    } });
  } });
  const shown = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
  T.busy = () => shown('play') && (!!document.querySelector('#board .boardph') || document.getElementById('board').hasAttribute('aria-busy'));
  T.saved = () => (T.ctrl && T.ctrl.save ? JSON.stringify(T.ctrl.save()) : null);
  // 화면이 온전한지: 잘못된 것을 글로 돌려준다
  T.look = () => {
    const bad = T.errors.splice(0), views = ['menu', 'play', 'credits'].filter(shown);
    if (views.length !== 1) bad.push('보이는 화면이 하나가 아님: ' + views);
    { const open = [...document.querySelectorAll('dialog[open]')].map((d) => d.id); if (open.length > 1) bad.push('창이 둘 열림: ' + open.join(', ') + ' / 연 차례: ' + T.opened.slice(-4).join(' → ')); }
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('옆으로 넘침 ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
    if (views[0] !== 'play' && document.querySelector('dialog[open]:not(#themedlg)')) bad.push('퍼즐 화면이 아닌데 창이 열려 있음');
    if (views[0] === 'play') {
      const svg = document.querySelectorAll('#board > svg');
      if (svg.length !== 1) bad.push('판이 ' + svg.length + '개');
      else if (!svg[0].childElementCount) bad.push('판이 비었음');
      else { const m = svg[0].outerHTML.match(/.{30}(NaN|undefined|Infinity).{0,20}/); if (m) bad.push('판에 이상한 값: ' + m[0]); }
      if (/NaN|undefined|null/.test(document.getElementById('play').textContent)) bad.push('글에 이상한 값');
    }
    return bad;
  };
  // Lighthouse의 benchmarkIndex와 같은 셈
  T.bench = (ms = 400) => {
    const loop = (work) => { const t0 = performance.now(); let n = 0; while (performance.now() - t0 < ms) { work(); n++; } return n / 10 / ((performance.now() - t0) / 1000); };
    const a = [], b = []; for (let i = 0; i < 1e5; i++) a[i] = b[i] = i;
    const text = loop(() => { let s = ''; for (let j = 0; j < 1e4; j++) s += 'a'; if (s.length === 1) throw 0; });
    let k = 0;
    const copy = loop(() => { const from = k % 20 < 10 ? a : b, to = from === a ? b : a; k++; for (let j = 0; j < from.length; j++) to[j] = from[j]; });
    return (text + copy) / 2;
  };
})()`;

(async () => {
  await new Promise((r) => { server.listen(0, () => r(undefined)); }); // 비어 있는 포트 아무 데나
  const HOME = `http://localhost:${/** @type {any} */ (server.address()).port}/`;
  const b = await open({ hang: LAG ? 0 : 60000 });
  const { send, run } = b;
  const problems = [];
  let where = ''; const trail = /** @type {string[]} */ ([]); lost = () => `${where}\n` + trail.slice(-8).join('\n'); // 화면이 옮겨 다닌 자취 (DEBUG=1)
  const fail = (what) => { problems.push(`${where}: ${what}`); console.log(`  ✗ ${where}: ${what}`); };

  // 앱이 스스로 되살아나며 넘긴 오류도 콘솔에는 남는다 (js/app/main.js의 recover)
  b.on.set('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') fail('콘솔 오류: ' + p.args.map((a) => a.description || a.value).join(' ').slice(0, 600)); });
  await send('Runtime.enable');

  // ---------- 손발 ----------
  let size = [412, 823];
  const resize = async (w, h) => { size = [w, h]; await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1.75, mobile: true }); };
  const press = (type, x, y, more) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
  const tap = async (x, y) => { await press('mousePressed', x, y); await press('mouseReleased', x, y); };
  const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
  const KEYS = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Enter: 13, ' ': 32, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, Home: 36, End: 35 };
  const key = async (k, modifiers = 0) => {
    const vk = KEYS[k] || k.toUpperCase().charCodeAt(0), text = modifiers & 6 ? undefined : k.length === 1 ? k : k === 'Enter' ? '\r' : undefined;
    await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, windowsVirtualKeyCode: vk, text, modifiers });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, windowsVirtualKeyCode: vk, modifiers });
  };
  const boxOf = (css) => run(`(() => { const e = document.querySelector(${JSON.stringify(css)}); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.x, r.y, r.width, r.height] : null; })()`);
  /** 창이 아래에서 밀려 올라오는 동안에는 단추가 아직 화면 밖에 있다: 사람처럼 단추가 보이고 멈춘 다음에 누른다 */
  const settled = async (css) => { for (let i = 0, old = ''; i < 60; i++) { const now = await run(`(() => { const e = document.querySelector(${JSON.stringify(css)}); if (!e || !e.closest('dialog[open]')) return ''; const r = e.getBoundingClientRect(); return [r.x, r.y].map(Math.round) + ''; })()`); if (!now || now === old) return; old = now; await wait(25); } };
  const click = async (css) => {
    await settled(css);
    await run(`document.querySelector(${JSON.stringify(css)})?.scrollIntoView({ block: 'nearest' }); 0`);
    let r = await boxOf(css);
    // 휜 화면(js/theme/c64.js)에서는 요소의 자리가 마우스가 가리키는 곳에 맞춰 옮겨진다: 사람처럼 마우스를 보이는 자리로 옮긴 다음에 누른다
    if (THEME === 'c64') for (let i = 0; i < 4 && r; i++) { await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 }); r = await boxOf(css); }
    if (r) await tap(r[0] + r[2] / 2, r[1] + r[3] / 2);
    return !!r;
  };
  let home = '';
  b.on.set('Page.frameNavigated', (p) => { if (process.env.DEBUG && !p.frame.parentId) trail.push(`${where} ${p.type} ${p.frame.url.slice(0, 70)}`); });
  b.on.set('Page.frameRequestedNavigation', (p) => { if (process.env.DEBUG) trail.push(`${where} 요청 ${p.reason} ${p.url.slice(0, 70)}`); });
  const calm = async (what = '판') => { // 판이 다 놓일 때까지
    if (!(await run('!!window.T'))) { if (process.env.DEBUG) console.log(`  (${where}: 사이트를 벗어남 ${await run('location.href')})`); await load(home); } // 뒤로 가다 사이트를 벗어났으면 돌아온다
    for (let i = 0; i < 400; i++) { if (!(await run('T.busy()'))) return true; await wait(25); }
    fail(what + '이 10초 안에 나오지 않음');
    return false;
  };
  const check = async () => { for (const s of await run('T.look()')) fail(s); };
  const load = async (hash) => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: HOME + hash }); for (let i = 0; i < 200 && !(await run("!!window.T && document.documentElement?.classList.contains('routed')")); i++) await wait(25);
    if (THEME) for (let i = 0; i < 200 && !(await run(`document.documentElement?.classList.contains('${THEME}') && ![...document.body.children].some((e) => e.style.zIndex === '99')`)); i++) await wait(25); // 테마가 다 켜지고 덮은 막(js/app/theme.js의 blend)까지 걷힌 다음부터 본다: 막이 있는 동안에는 누른 것을 일부러 막는다. 켜지는 도중은 ROAM의 켜고 끄기가 본다
  };
  const inBoard = async () => { const r = await boxOf('#board > svg'); return r && (() => [Math.min(size[0] - 1, Math.max(0, r[0] + rnd() * r[2])), Math.min(size[1] - 1, Math.max(0, r[1] + rnd() * r[3]))]); };

  // ---------- 아무 동작이나 하나 ----------
  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  /** @type {[string, number, () => Promise<any>][]} 이름, 나올 몫, 하는 일 */
  const PLAY = [
    ['누르기', 30, async () => { const at = await inBoard(); if (at) await tap(...at()); }],
    ['손가락 누르기', 10, async () => { const at = await inBoard(); if (at) { await touch('touchStart', [at()]); await touch('touchEnd', []); } }],
    ['두 손가락', 2, async () => { const at = await inBoard(); if (at) { const p = at(); await touch('touchStart', [p]); await touch('touchStart', [p, at()]); await touch('touchMove', [at(), at()]); await touch('touchEnd', []); } }],
    ['끌기', 14, async () => { const at = await inBoard(); if (!at) return; let [x, y] = at(); await press('mousePressed', x, y); for (let i = int(8) + 2; i--;) { [x, y] = rnd() < 0.7 ? [x + (rnd() - 0.5) * 90, y + (rnd() - 0.5) * 90] : at(); await press('mouseMoved', x, y); } if (rnd() < 0.2) await key(pick(['z', 'y']), 2); await press('mouseReleased', x, y); }],
    ['화살표', 11, () => key(pick(ARROWS))],
    ['키로 끌기', 5, async () => { await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Shift', windowsVirtualKeyCode: 16, modifiers: 8 }); for (let i = int(4) + 1; i--;) await key(pick(ARROWS), 8); if (rnd() < 0.3) await key(pick(['z', 'y']), 2); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Shift', windowsVirtualKeyCode: 16 }); }],
    ['키', 14, () => key(pick(['1', '2', '3', '4', '5', '9', '0', 'x', 'q', ' ', 'Enter', 'Backspace', 'Delete', 'Tab']))],
    ['단추판', 10, async () => { const n = await run("document.querySelectorAll('#pad button').length"); if (n) await run(`document.querySelectorAll('#pad button')[${int(n)}].click()`); }],
    ['되돌리기', 8, () => key('z', 2)],
    ['다시 하기', 4, () => key('y', 2)],
    ['확인', 3, () => click('#bcheck')],
    ['처음부터', 1, () => click('#breset')],
  ];
  const ROAM = [
    ['난이도', 3, async () => {
      await click('#bstage');
      await run(`document.querySelectorAll('#stagedlg[open] #choose button')[${int(3)}]?.click()`);
      if (rnd() < 0.8) await run("[...document.querySelectorAll('#stagedlg[open] #stagegrid button:enabled')].pop()?.click()");
    }],
    ['규칙 창', 3, async () => { await click('#brules'); await wait(int(60)); await key(pick(['Escape', 'Enter', 'Tab'])); }],
    ['화면 돌리기', 2, () => resize(...pick([[412, 823], [823, 412], [320, 568], [1280, 800], [768, 1024]]))],
    ['목록', 2, () => run("location.hash = ''")],
    ['목록 카드', 4, () => run(`document.querySelectorAll('.card')[${int(21)}]?.click()`)],
    ['뒤로', 5, () => run('history.back()')],
    ['앞으로', 4, () => run('history.forward()')],
    ['스테이지 화살표', 4, () => click(pick(['#bprev', '#bnext']))],
    ['번호 창', 5, async () => {
      await click('#bstage');
      for (let i = int(5); i--;) await key(pick([...ARROWS, 'Tab', 'Home', 'End']), rnd() < 0.2 ? 8 : 0);
      if (rnd() < 0.3) await run(`document.querySelectorAll('#stagetabs button')[${int(4)}]?.click()`);
      if (rnd() < 0.7) await run(`document.querySelectorAll('#stagedlg[open] #stagegrid button')[${int(25)}]?.click()`); else await key(pick(['Escape', 'Enter', ' ']));
    }],
    ['시간 숨기기', 1, () => click('#btime')],
    ['빨리 갈아타기', 2, () => run(`for (const m of ['easy', 'hard', 'normal']) location.hash = '${''}' + (location.hash.slice(1).split('/')[0] || 'queens') + '/' + m`)],
  ];
  if (THEME) ROAM.push(['테마 켜고 끄기', 3, () => run(`{ document.getElementById('btheme')?.click(); const all = [...document.querySelectorAll('.themeopt, .tone')].filter((b) => b.offsetWidth); all[${Math.floor(rnd() * 1e6)} % all.length]?.click(); if (${rnd() < .8}) document.getElementById('themedlg')?.close(); T.stir(150); }`)]);
  const choose = (list) => { let k = rnd() * list.reduce((s, a) => s + a[1], 0); return list.find((a) => (k -= a[1]) < 0) || list[0]; };
  const closeDialogs = async () => { for (let i = 0; i < 3 && (await run("!!document.querySelector('dialog[open]')")); i++) { await key('Escape'); await wait(30); } };

  // ---------- 멈칫함 ----------
  let scale = 1;
  const worst = {}; // 동작 → 걸린 시간들 (느린 휴대폰으로 친 ms)
  const slowDown = async () => { // 느린 휴대폰만큼 느려지는 설정을 찾는다. 설정값과 실제 배율이 크게 다르므로 재면서 맞춘다
    let lo = 1, hi = 6, got = 0;
    for (let i = 0; i < 5; i++) {
      const rate = (lo + hi) / 2;
      await send('Emulation.setCPUThrottlingRate', { rate });
      got = await run('T.bench()');
      if (Math.abs(got - SLOW_INDEX) < 25) break;
      if (got > SLOW_INDEX) lo = rate; else hi = rate;
    }
    scale = got / SLOW_INDEX;
  };
  const timed = async (name, act, rest) => {
    if (!LAG) { await act(); return; }
    const t0 = await run('T.tasks.length = 0; performance.now()');
    await act();
    await wait(rest);
    for (const [at, ms] of await run('T.tasks')) if (at >= t0 - 5) (worst[name] ??= []).push(Math.round(ms * scale));
  };

  // ---------- 시작 ----------
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('HeapProfiler.enable');
  await send('Performance.enable');
  if (THEME) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] });
  await resize(412, 823);
  await load('');
  if (THEME) { for (let i = 0; i < 100 && !(await run(`document.documentElement.classList.contains('${THEME}')`)); i++) await wait(50); if (!(await run(`document.documentElement.classList.contains('${THEME}')`))) throw new Error('테마가 켜지지 않음: ' + THEME); }
  const ids = (await run('PZ.catalog.map((c) => c.id)')).filter((id) => which === 'all' || which.split(',').includes(id));
  if (!ids.length) throw new Error('그런 퍼즐이 없습니다: ' + which);
  console.log(`씨앗 ${SEED}, 퍼즐마다 ${COUNT}번`);

  for (const id of ids) {
    state = SEED ^ [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) | 0, 7);
    const before = problems.length;
    where = id;
    home = `#${id}/normal`;
    await resize(412, 823);
    await run('localStorage.clear(); sessionStorage.clear()');
    // 앞뒤 화살표와 번호 창이 갈 곳이 있게, 난이도마다 다른 데까지 깬 것으로 해 둔다
    const stages = () => run(`for (const [m, n] of [['easy', 60], ['normal', 24], ['hard', 0]]) localStorage.setItem('pz-stage-${id}-' + m, n)`);

    // 되돌리기와 이어 풀기
    const mode = pick(['easy', 'normal', 'hard']);
    await load(`#${id}/${mode}`);
    await calm();
    await closeDialogs();
    where = `${id}/${mode} 되돌리기`;
    const first = await run('T.saved()'), own = await run('!!T.ctrl.ownUndo'); // 수를 세는 퍼즐은 도로 민 수를 지우므로 기록이 하나하나 남지 않는다
    for (let i = 0; i < Math.min(40, COUNT); i++) { const a = choose(PLAY.slice(0, 8)); await a[2](); if (await run("!!document.querySelector('#done[open]')")) await closeDialogs(); }
    await wait(50);
    if (first !== null && !own) {
      for (let i = 0, s = ''; i < 400; i++) { await key('y', 2); const now = await run('T.saved()'); if (now === s) break; s = now; } // 되돌리다 만 것이 있으면 맨 끝부터
      const last = await run('T.saved()');
      for (let i = 0; i < 400 && !(await run("document.getElementById('bundo').disabled")); i++) await run("document.getElementById('bundo').click()");
      const back = await run('T.saved()');
      if (back !== first) fail(`끝까지 되돌렸는데 처음과 다름\n    처음 ${first}\n    지금 ${back}`);
      await run("document.activeElement?.blur(); document.querySelector('#board > svg').focus()");
      for (let i = 0, s = back; i < 400; i++) { await key('y', 2); const now = await run('T.saved()'); if (now === s) break; s = now; }
      const again = await run('T.saved()');
      if (again !== last) fail(`끝까지 다시 했는데 마지막과 다름\n    마지막 ${last}\n    지금 ${again}`);
    }
    // 끄는 도중에 되돌리면: 끌기가 끝난 뒤에도 되돌린 그대로이고, 다시 하기로 돌아올 수 있다
    if (first !== null && !own) {
      const shift = (type) => send('Input.dispatchKeyEvent', { type, key: 'Shift', windowsVirtualKeyCode: 16, modifiers: type === 'keyUp' ? 0 : 8 });
      for (let i = 0; i < 6; i++) {
        await shift('rawKeyDown');
        await key(pick(ARROWS), 8); await key(pick(ARROWS), 8);
        await key('z', 2);
        const back = await run('T.saved()');
        await shift('keyUp');
        if ((await run('T.saved()')) !== back) { fail('Shift로 끄는 도중 되돌렸더니, Shift를 뗄 때 판이 또 바뀜'); break; }
        await run("document.getElementById('bundo').disabled || document.getElementById('bundo').click()");
        const before = await run('T.saved()');
        if (before !== back) { await key('y', 2); if ((await run('T.saved()')) !== back) { fail('Shift로 끄는 도중 되돌린 뒤 다시 하기가 되지 않음'); break; } }
        await closeDialogs();
      }
    }
    const kept = await run('T.saved()');
    await check();
    await load(await run('location.hash')); // 번호까지 적는다: 마구 누르다 우연히 풀었으면 번호 없는 주소는 다음 스테이지를 연다
    await calm();
    const resumed = await run('T.saved()');
    if (resumed !== kept) fail(`새로 읽으니 풀던 상태와 다름\n    전 ${kept}\n    뒤 ${resumed}`);
    await check();

    // 창
    where = `${id} 창`;
    await closeDialogs();
    const still = await run('T.saved()');
    // 규칙 글을 아직 익히는 중이면 창이 조금 뒤에 열린다 (js/app/rules.js의 readyRules)
    const openRules = async () => {
      await click('#brules');
      for (let i = 0; i < 120 && !(await run("!!document.querySelector('#rulesdlg[open]')")); i++) await wait(25);
    };
    await openRules();
    if (!(await run("!!document.querySelector('#rulesdlg[open]')?.contains(document.activeElement)"))) fail('규칙 창을 열었는데 초점이 창 안에 없음');
    for (let i = 0; i < 4; i++) { await key('Tab', i % 2 ? 8 : 0); if (!(await run("document.querySelector('dialog[open]')?.contains(document.activeElement)"))) { fail('Tab을 누르니 초점이 창 밖으로 나감'); break; } }
    await key('ArrowRight'); await key('1');
    await tap(size[0] / 2, size[1] - 6); // 창 바깥
    await wait(60);
    if (await run("!!document.querySelector('dialog[open]')")) fail('바깥을 눌러도 창이 닫히지 않음');
    if ((await run('T.saved()')) !== still) fail('창이 열린 동안 판이 바뀜');
    await openRules(); await key('Escape'); await wait(30);
    if (await run("!!document.querySelector('dialog[open]')")) fail('Esc로 창이 닫히지 않음');
    // 다 푼 것으로 치고 다음 스테이지로
    await run("T.ctrl.check = () => ({ done: true, errors: 0, empty: 0 }); 0");
    for (let i = 0; i < 30 && !(await run("!!document.querySelector('#done[open]')")); i++) await choose(PLAY.slice(0, 8))[2]();
    if (await run("!!document.querySelector('#done[open]')")) {
      if (!(await run("document.getElementById('done').contains(document.activeElement)"))) fail('완료 창을 열었는데 초점이 창 안에 없음');
      const to = (await run('location.hash')).replace(/\d+$/, (n) => String(+n + 1));
      await run("document.getElementById('donenext').click()");
      for (let i = 0; i < 40 && (await run('location.hash')) !== to; i++) await wait(25);
      await calm('다음 스테이지');
      if ((await run('location.hash')) !== to) fail('다음 스테이지로 가지 않음: ' + (await run('location.hash')));
    }
    await check();

    // 스테이지 고르기: 60까지 깼으면 61까지 열린다
    where = `${id} 스테이지`;
    await stages();
    const at = async (n, what) => {
      for (let i = 0; i < 40 && !(await run(`location.hash === '#${id}/easy/${n}' && document.getElementById('stageno').textContent === '${n}'`)); i++) await wait(25);
      await calm();
      const got = await run("[location.hash.split('/')[2], document.getElementById('stageno').textContent, !!document.querySelector('dialog[open]'), document.activeElement.id].join()");
      if (!got.startsWith(`${n},${n},false,`)) fail(`${what}: 바란 것 ${n}, 나온 것 ${got}`);
      return got.split(',')[3];
    };
    await load(`#${id}/easy/60`);
    await calm();
    await closeDialogs();
    await click('#bnext');
    if ((await at(61, '다음 화살표')) !== 'bstage') fail('끝까지 가서 꺼진 화살표에서 초점이 사라짐');
    if (!(await run("document.getElementById('bnext').disabled"))) fail('안 열린 스테이지로 가는 화살표가 켜져 있음');
    await click('#bprev');
    await at(60, '이전 화살표');
    await click('#bstage');
    if ((await run("document.activeElement.dataset.n + document.querySelectorAll('#stagetabs button').length")) !== '603') fail('번호 창을 열었는데 지금 번호에 초점이 없거나 구간 수가 다름');
    await key('ArrowUp'); await key('ArrowLeft'); await key('ArrowRight'); await key('Enter');
    if ((await at(55, '화살표 키와 Enter로 고르기')) !== 'bstage') fail('번호를 고른 뒤 초점이 번호 단추로 돌아오지 않음');
    await click('#bstage');
    if (!(await run("document.querySelector('[data-n=\"62\"]').disabled && !document.querySelector('[data-n=\"61\"]').disabled"))) fail('열린 번호와 닫힌 번호가 맞지 않음');
    await click('[data-n="62"]');
    await wait(40);
    if (!(await run("!!document.querySelector('#stagedlg[open]')"))) fail('못 여는 번호를 눌렀는데 창이 닫힘');
    await click('#stagetab0');
    await click('[data-n="1"]');
    await at(1, '첫 구간에서 1 고르기');
    if (!(await run("document.getElementById('bprev').disabled"))) fail('1스테이지에서 이전 화살표가 켜져 있음');
    await click('#bstage'); await key('Enter'); await wait(40);
    await at(1, '지금 번호를 다시 고르기');
    // 난이도는 창에서 고르고, 번호를 눌러야 옮겨 간다
    await click('#bstage'); await click('#choose [data-mode="hard"]');
    if (!(await run(`location.hash === '#${id}/easy/1' && !document.querySelector('#stagegrid [aria-current]') && document.querySelector('#choose [aria-pressed="true"]').dataset.mode === 'hard'`))) fail('난이도를 눌렀는데 창에 그 난이도가 보이지 않거나 판이 바뀜');
    await click('[data-n="1"]');
    for (let i = 0; i < 40 && (await run("document.getElementById('stagemode').textContent")) !== '어려움'; i++) await wait(25);
    await calm();
    if ((await run("location.hash + document.getElementById('stagemode').textContent")) !== `#${id}/hard/1어려움`) fail('다른 난이도의 번호를 골랐는데 옮겨 가지 않음');
    await check();

    // 앞뒤로 가기: 목록 → 이 퍼즐 → 다른 난이도로 간 뒤, 아무 때나 뒤로·앞으로
    where = `${id} 앞뒤로`;
    await load('');
    await run(`location.hash = '${id}/${mode}'`);
    await wait(30);
    await calm();
    await closeDialogs();
    for (let i = 0; i < 6; i++) await choose(PLAY.slice(0, 8))[2]();
    await closeDialogs();
    await wait(50);
    await calm(); // 마구 누르다 스테이지 화살표를 눌렀으면 판이 바뀌는 중이다: 주소는 새것인데 판은 옛것인 때에 적지 않는다
    const mine = await run('T.saved()'), here = await run('location.hash'), other = mode === 'easy' ? 'normal' : 'easy';
    for (const when of ['다 놓은 뒤', '만드는 도중', '규칙 창이 열렸을 때', '완료 창이 열렸을 때']) {
      where = `${id} 앞뒤로(${when})`;
      await run(`location.hash = '${id}/${other}'`);
      if (when !== '만드는 도중') { await wait(30); await calm(); }
      if (when === '규칙 창이 열렸을 때') await openRules();
      if (when === '완료 창이 열렸을 때') await run("document.getElementById('done').show()");
      await run('history.back()');
      await wait(when === '만드는 도중' ? 60 : 40);
      await calm();
      await check();
      if ((await run('location.hash')) !== here) fail('뒤로 갔는데 주소가 ' + (await run('location.hash')) + ' (있어야 할 곳 ' + here + ')');
      if (await run("!!document.querySelector('dialog[open]')")) { fail('뒤로 갔는데 앞 화면의 창이 남음'); await closeDialogs(); }
      const now = await run('T.saved()');
      if (now !== mine) fail(`뒤로 오니 풀던 판이 다름\n    전 ${mine}\n    뒤 ${now}`);
    }
    for (let i = 0; i < 12; i++) { await run(`history.${pick(['back', 'forward'])}()`); await wait(int(50)); } // 빠르게 왔다 갔다
    await wait(100);
    await calm();
    await check();

    // 마구 누르기
    await stages();
    await load(`#${id}/${mode}`);
    await calm();
    if (LAG) { await slowDown(); }
    for (let i = 0; i < COUNT; i++) {
      const a = choose(rnd() < (LAG ? 0.12 : 0.2) ? ROAM : PLAY);
      where = `${id} ${i + 1}번째(${a[0]})`;
      if (!(await run('!!window.T'))) await calm();
      await timed(a[0], a[2], ROAM.includes(a) ? 900 : 120);
      if (rnd() < 0.3) await wait(int(40));
      if (i % 10 === 9) { await calm(); await check(); if (!(await run("document.getElementById('play').hidden === false")) && rnd() < 0.7) { await run(`location.hash = '${id}/${pick(['easy', 'normal', 'hard'])}'`); await wait(50); } }
    }
    await calm();
    await check();
    if (LAG) await send('Emulation.setCPUThrottlingRate', { rate: 1 });

    // 누수
    where = `${id} 누수`;
    await resize(412, 823);
    await load(`#${id}/easy`);
    await calm();
    const round = async () => {
      for (const h of [`${id}/normal`, `${id}/hard`, '', `${id}/easy`]) {
        await run(`location.hash = '${h}'`);
        await wait(30);
        await calm();
        if (h) { await closeDialogs(); for (let i = 0; i < 4; i++) await choose(PLAY.slice(0, 8))[2](); await closeDialogs(); await click('#breset'); }
      }
    };
    const measure = async () => {
      await wait(400); // 다음 스테이지 미리 만들기까지 끝나게
      for (let i = 0; i < 3; i++) await send('HeapProfiler.collectGarbage');
      const m = Object.fromEntries((await send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      return [m.Nodes, m.JSEventListeners, m.JSHeapUsedSize / 1024];
    };
    for (let i = 0; i < 3; i++) await round();
    const m0 = await measure();
    for (let i = 0; i < 6; i++) await round();
    const m1 = await measure();
    let grew = m1.map((v, i) => Math.round(v - m0[i]));
    const much = (g) => g[0] > 60 || g[1] > 8 || g[2] > 400;
    // 한 번 붙잡혔다 놓이는 판 하나와, 바꿀 때마다 쌓이는 누수를 가린다: 늘었으면 두 바퀴 묶음을 더 돌아 계속 느는지 본다
    if (much(grew)) {
      const steps = [grew];
      for (let k = 0, was = m1; k < 2; k++) {
        for (let i = 0; i < 6; i++) await round();
        const now = await measure();
        steps.push(now.map((v, i) => Math.round(v - was[i])));
        was = now;
      }
      grew = [0, 1, 2].map((i) => steps.map((s) => s[i]).sort((x, y) => x - y)[1]); // 가운데 값
      if (process.env.DEBUG) console.log('  여섯 바퀴마다 [요소, 듣는 이, KB]', JSON.stringify(steps));
      if (much(grew)) fail(`판을 18번 바꿀 때마다 요소 ${grew[0]}개, 듣는 이 ${grew[1]}개, 메모리 ${grew[2]}KB씩 늘어남`);
    }
    await check();

    // 엉터리 저장값: 이 퍼즐의 저장을 여러 꼴로 망가뜨려 연다
    const good = await run(`(() => { const s = T.saved(); return s; })()`);
    const JUNK = ['', 'null', '0', '[]', '{}', '"x"', '{"s":1}', '{"s":"null"}', '{"s":"[]","t":"x"}', '{"s":"{}","t":-5}', '{"s":"[[1,2],[3]]","t":1e99}', '{', JSON.stringify({ s: good && good.slice(0, -2) }), JSON.stringify({ s: good && good.replace(/\d+/g, '99999') }), JSON.stringify({ s: good && good.replace(/\d+/g, '-1') }), JSON.stringify({ s: good && good.replace(/\d+/g, 'null') })];
    const print = await run(`(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('pz-save-${id}/')); try { return JSON.parse(localStorage.getItem(k)).b; } catch (e) { return undefined; } })()`);
    for (let i = 0; i < 6; i++) {
      let junk = pick(JUNK);
      if (print) try { const o = JSON.parse(junk); if (o && typeof o === 'object' && !Array.isArray(o)) junk = JSON.stringify({ ...o, b: print }); } catch (e) { /* 일부러 깨진 글 */ }
      const all = pick(['[]', 'null', '{}', '3', '"x"', '[1,null,{}]', JSON.stringify([`${id}/easy/1`]), '{']);
      where = `${id} 망가진 저장 ${junk.slice(0, 80)} 목록 ${all}`;
      await run(`localStorage.setItem('pz-save-${id}/easy/1', ${JSON.stringify(junk)}); localStorage.setItem('pz-saves', ${JSON.stringify(all)}); localStorage.setItem('pz-stage-${id}-easy', ${JSON.stringify(pick(['', '-3', 'abc', '1e9', '0']))}); localStorage.setItem('pz-h-${id}-easy-21-21', ${JSON.stringify(pick(['{}', 'null', '{"b":-9,"p":"x"}', '7']))}); 0`);
      await load(`#${id}/easy/1`);
      await calm();
      for (let k = 0; k < 4; k++) await choose(PLAY.slice(0, 8))[2]();
      await wait(30);
      await check();
      await run("location.hash = ''");
      await wait(30);
      await check();
    }
    await run('localStorage.clear()');
    console.log(`${problems.length === before ? '✓' : '✗'} ${id.padEnd(11)} 늘어난 요소 ${grew[0]}, 듣는 이 ${grew[1]}, 메모리 ${grew[2]}KB`);
  }

  // 스테이지 번호는 숫자로만 적은 것만 읽는다. 아니면 열린 마지막 스테이지(151)로
  where = '스테이지 번호';
  await run("localStorage.setItem('pz-stage-pipes-easy', '150')");
  for (const [text, want] of [['100', 100], ['151', 151], ['152', 151], ['1e2', 151], ['0x64', 151], ['0100', 151], ['+100', 151], ['100.0', 151], ['%20100', 151], ['-3', 151], ['0', 151], ['NaN', 151], ['', 151], ['9'.repeat(400), 151]]) {
    await load('#pipes/easy/' + text);
    const got = await run('location.hash');
    if (got !== '#pipes/easy/' + want) fail(`'${text.slice(0, 12)}'을 넣었더니 ${got} (바란 것 ${want})`);
  }

  // 틀린 글자가 있는 판을 바꾸자마자 화면에서 떼어 낸다: 밑줄 긋기(PZ.errUnderline)가 끝없이 되풀이한 적이 있다. 되풀이하면 b.open의 hang이 잡기 전에 스스로 끊는다
  where = '떼어 낸 판의 밑줄';
  const lines = await run(`(async () => { const own = PZ.el, svg = own('svg', {}); let n = 0; document.body.append(svg); PZ.errUnderline(svg);
    PZ.el = (tag, ...rest) => { if (tag === 'line' && ++n > 50) throw new Error('끝없음'); return own(tag, ...rest); };
    const t = own('text', { x: 5, y: 5, class: 'err' }, svg, '3'); await new Promise((r) => setTimeout(r, 50)); const shown = n;
    t.classList.add('x'); svg.remove(); await new Promise((r) => setTimeout(r, 50)); PZ.el = own; return [shown, n - shown]; })()`);
  if (lines[0] !== 1 || lines[1]) fail('밑줄을 ' + lines + '번 그음 (바란 것 1,0)');

  // 엉터리 주소
  state = SEED;
  const BITS = ['', '/', '//', 'easy', 'hard', 'queens', 'pipes', '999', '-1', '0', '1e3', '1000', 'NaN', '%', '%00', '%ZZ', '"><b>', "']", '한글', '__proto__', 'constructor', 'toString', 'credits', ' ', '#', '?x=1', 'a'.repeat(3000)];
  for (let i = 0; i < Math.min(COUNT, 80); i++) {
    const hash = Array.from({ length: int(4) + 1 }, () => pick(BITS)).join(pick(['/', '/', '']));
    where = '엉터리 주소 #' + hash.slice(0, 60);
    if (rnd() < 0.4) await load('#' + encodeURI(hash).replace(/%25/g, '%')); else { await run(`location.hash = ${JSON.stringify(hash)}`); await wait(20); }
    await calm();
    await check();
    await closeDialogs();
  }

  if (LAG) {
    console.log(`\n동작마다 화면이 가장 오래 멈춘 시간 (느린 휴대폰, ${LIMIT}ms 넘으면 안 됨)`);
    for (const [name, list] of Object.entries(worst).sort((a, c) => Math.max(...c[1]) - Math.max(...a[1]))) {
      list.sort((x, y) => y - x);
      const over = list.filter((x) => x > LIMIT).length;
      console.log(`  ${name.padEnd(8)} 최대 ${list[0]}ms, 넘은 것 ${over}번`);
      if (over) problems.push(`${name}: ${LIMIT}ms 넘게 멈춤 ${over}번 (최대 ${list[0]}ms)`);
    }
  }
  await b.close();
  console.log(problems.length ? `\n문제 ${problems.length}개. 다시 해 보기: ${THEME && `THEME=${THEME} `}bun tests/monkey.js ${which} ${COUNT} ${SEED}` : '\n문제 없음');
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e, '\n있던 곳: ' + lost()); process.exit(1); });
