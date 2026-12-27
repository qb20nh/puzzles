// 때가 어긋날 때: 드물게만 겹치는 일을 일부러 겹쳐 본다. 아무렇게나 누르는 것(tests/monkey.js)으로는 좀처럼 나오지 않는 것들이다
//   bun tests/race.js [이름의 일부 …]     예: bun tests/race.js 테마 저장
// 하나하나가 실제로 있었거나 고치기 전에 일어나는 것을 확인한 문제다. 새 문제를 찾으면 고치기 전에 여기에 먼저 적어 일어나는지 본다
const { open, wait } = require('./browser.js');
const server = require('./serve.js');

const only = process.argv.slice(2); // 여럿이면 그 가운데 하나라도 든 것

// 화면이 뜨기 전에 넣는 것: 오류 모으기, 퍼즐 손잡이(Controller)와 changed 붙잡기
const INJECT = `(() => {
  if (!location.protocol.startsWith('http')) return;
  const T = window.T = { errors: [], ctrl: null, api: null, hidden: false };
  addEventListener('error', (e) => T.errors.push(e.message));
  addEventListener('unhandledrejection', (e) => T.errors.push('받지 않은 거절: ' + (e.reason && e.reason.message || e.reason)));
  let pz;
  Object.defineProperty(window, 'PZ', { configurable: true, get: () => pz, set(v) {
    pz = v;
    let register;
    Object.defineProperty(v, 'register', { configurable: true, get: () => register, set(f) {
      register = (p) => { const mount = p.mount; p.mount = (...a) => { T.api = a[2]; return (T.ctrl = mount(...a)); }; return f(p); };
    } });
  } });
  // 다른 탭으로 갔다가 돌아온 척
  Object.defineProperty(document, 'hidden', { get: () => T.hidden });
  T.hide = (on) => { T.hidden = on; document.dispatchEvent(new Event('visibilitychange')); };
  T.saved = () => (T.ctrl && T.ctrl.save ? JSON.stringify(T.ctrl.save()) : null);
  T.busy = () => !document.documentElement.classList.contains('routed') || document.getElementById('board').hasAttribute('aria-busy');
})()`;
/** 느린 기기: 일을 나누는 틈마다 오래 걸린다 */
const SLOW = `if (window.scheduler) scheduler.yield = () => new Promise((r) => setTimeout(r, window.SLOW || 0));{ const P = CanvasRenderingContext2D.prototype, f = P.measureText; P.measureText = function (s) { const t = performance.now(); while (performance.now() - t < (window.SLOW || 0)); return f.call(this, s); }; }`; // 쉬는 것과 글자 재는 것을 함께 늦춘다

(async () => {
  await new Promise((r) => { server.listen(0, () => r(undefined)); });
  const HOME = `http://localhost:${/** @type {any} */ (server.address()).port}/`;
  const b = await open({ hang: 30000 });
  const { send, run } = b;
  const bad = [];
  /** 바꿔 보낼 파일: 주소의 끝 → 내용. null이면 받지 못한 것으로, undefined면 매달린 것으로 @type {Record<string, string | null | undefined>} */
  let swap = {};
  /** 매달아 둔 요청들 @type {string[]} */
  let hung = [];
  b.on.set('Fetch.requestPaused', (p) => {
    const hit = Object.keys(swap).find((k) => p.request.url.split('?')[0].endsWith(k));
    if (hit === undefined) send('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
    else if (swap[hit] === undefined) hung.push(p.requestId); // 대답하지 않는다
    else if (swap[hit] === null) send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' }).catch(() => {});
    else send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }], body: Buffer.from(/** @type {string} */ (swap[hit])).toString('base64') }).catch(() => {});
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await send('Network.enable');
  await send('Network.setBypassServiceWorker', { bypass: true });
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: INJECT });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true });

  // ---------- 손발 ----------
  const until = async (what, ms = 5000) => { for (let i = 0; i < ms / 25; i++) { if (await run(`!!(${what})`)) return true; await wait(25); } return false; };
  /** 새로 연다. before: 앱이 돌기 전에 할 일, routed: 앱이 뜰 때까지 기다릴지 */
  const load = async (hash, before = '', routed = true) => {
    await send('Page.navigate', { url: 'about:blank' });
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.protocol.startsWith('http')) { ${before} }` });
    await send('Page.navigate', { url: HOME + hash });
    await until(routed ? "window.T && document.documentElement?.classList.contains('routed')" : "window.T && document.querySelector('.foot')");
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  };
  const ready = async () => { await until('!T.busy()'); await wait(80); };
  const clear = async () => { swap = {}; await load(''); await run("localStorage.clear(); sessionStorage.clear(); localStorage.setItem('pz-board-v', '3'); for (const c of PZ.catalog) localStorage.setItem('pz-rules-' + c.id, '1'); 0"); };
  const cell = (r, c, n) => run(`(() => { const q = document.querySelector('#board > svg').getBoundingClientRect(); return [q.x + q.width * (${c} + .5) / ${n}, q.y + q.height * (${r} + .5) / ${n}]; })()`);
  const mouse = (type, [x, y], buttons = type === 'mouseReleased' ? 0 : 1) => send('Input.dispatchMouseEvent', { type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1 });
  const touch = (type, points) => send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const KEYS = { ArrowRight: 39, ArrowDown: 40, Shift: 16, Enter: 13 };
  const key = (type, k, modifiers = 0, more = {}) => send('Input.dispatchKeyEvent', { type: type === 'down' ? (k === 'Enter' ? 'keyDown' : 'rawKeyDown') : 'keyUp', key: k, code: k, windowsVirtualKeyCode: KEYS[k], modifiers, ...(k === 'Enter' && type === 'down' ? { text: '\r' } : {}), ...more });
  /** 처음 상태까지 되돌리는 데 드는 횟수 */
  const undos = () => run("(() => { let n = 0; const u = document.getElementById('bundo'); while (!u.disabled && n < 50) { u.click(); n++; } return n; })()");

  /** @type {[string, () => Promise<string | void>][]} 이름, 하는 일 (잘못됐으면 글로 돌려준다) */
  const CASES = [
    ['저장소를 막은 브라우저: 목록과 퍼즐이 열린다', async () => {
      const shut = "for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get() { throw new DOMException('막음', 'SecurityError'); } });";
      await load('', shut);
      if (!(await until("!document.getElementById('menu').hidden && !document.querySelector('.folded')", 2000))) return '목록이 다 펴지지 않음';
      await run("location.hash = 'queens/easy/1'");
      if (!(await until("!T.busy() && document.querySelector('#board > svg')", 4000))) return '퍼즐이 열리지 않음: ' + (await run("document.getElementById('pinfo').textContent"));
      await run("location.hash = ''");
      if (!(await until("!document.getElementById('menu').hidden", 1000))) return '목록으로 돌아가지 않음';
    }],
    ['퍼즐 파일이 비어서 왔다: 다시 열기 단추가 나온다', async () => {
      swap = { 'js/queens.js': '' };
      await run("sessionStorage.setItem('pz-reloaded', '#queens/easy/1')");
      await run("location.hash = 'queens/easy/1'");
      if (!(await until("document.querySelector('#pinfo .retry')", 3000))) return '멈춘 채로 있음: ' + (await run("document.getElementById('pinfo').textContent"));
    }],
    ['일꾼도 화면도 문제를 만들지 못했다: 다시 열기 단추가 나온다', async () => {
      swap = { 'js/worker.js': 'throw 1' };
      await load('');
      await run("sessionStorage.setItem('pz-reloaded', '#queens/easy/1'); PZ.build = () => { throw new Error('일부러'); }; location.hash = 'queens/easy/1'");
      const ok = await until("document.querySelector('#pinfo .retry')", 9000);
      await run('T.errors.length = 0');
      if (!ok) return '멈춘 채로 있음: ' + (await run("document.getElementById('pinfo').textContent"));
    }],
    ['글자도 장면도 느린 기기에서 규칙을 눌렀다: 창이 바로 열린다', async () => {
      await load('#numbrix/easy/1', 'window.HEAVY = 0; const drag = () => { const t = performance.now(); while (performance.now() - t < HEAVY); requestAnimationFrame(drag); }; requestAnimationFrame(drag); { const P = CanvasRenderingContext2D.prototype, f = P.measureText; P.measureText = function (s) { const t = performance.now(); while (HEAVY && performance.now() - t < 9); return f.call(this, s); }; }');
      await until("!T.busy() && document.querySelector('#board > svg')");
      await run("window.HEAVY = 70; document.getElementById('brules').click()"); // 규칙 글을 미리 익히기 전(1.5초)에 누른다
      const t0 = Date.now(), ok = await until("document.querySelector('#rulesdlg[open]')", 9000), took = Date.now() - t0;
      await run('window.HEAVY = 0');
      if (!ok || took > 2000) return ok ? `열리기까지 ${took}ms` : '9초 안에 열리지 않음';
    }],
    ['규칙을 채우는 사이 다른 퍼즐로 갔다: 규칙은 지금 퍼즐의 것이다', async () => {
      await run("localStorage.removeItem('pz-rules-pipes')");
      await load('#pipes/easy/1', SLOW + 'window.SLOW = 12;');
      await until("document.querySelector('#rulesdlg.wait') && PZ.puzzles.length", 3000);
      await wait(150);
      if (!(await run("!!document.querySelector('#rulesdlg.wait')"))) return '(규칙을 너무 일찍 채워서 시험이 되지 않음)';
      await run("location.hash = 'queens/easy/1'");
      await until("!T.busy() && document.getElementById('ptitle').textContent === PZ.catalog.find((c) => c.id === 'queens').title", 9000);
      await run('window.SLOW = 0');
      await wait(1500);
      const [title, want, goal, wait1] = await run("[document.getElementById('rtitle').textContent, PZ.catalog.find((c) => c.id === 'queens').title, document.getElementById('prules').childElementCount, !!document.querySelector('.rwait')]");
      if (title !== want) return `규칙 창의 제목이 ${title} (바란 것 ${want})`;
      if (!goal || wait1) return '규칙이 비었거나 불러오는 중 표지가 남음';
    }],
    ['앱이 오기 전에 카드를 누르고 되돌아갔다 다른 카드를 누른다: 누른 것이 바로 보이고, 앱이 오면 그 퍼즐이 열린다', async () => {
      const sign = "document.querySelector('.boardph .loading, .rwait .loading')?.checkVisibility()", titleOf = (id) => `document.querySelector('.card[href*="${id}"] .cardtitle').textContent`;
      await run("localStorage.removeItem('pz-rules-queens')");
      swap = { 'js/app/main.js': undefined };
      try {
        await load('', '', false);
        await run("document.querySelector('.card[href*=shikaku]').click()");
        if (!(await until(`document.getElementById('ptitle').textContent === ${titleOf('shikaku')} && ${sign}`, 1500))) return '누른 퍼즐의 빈 판이 나오지 않음';
        await run('history.back()');
        if (!(await until("!document.getElementById('menu').hidden && document.getElementById('play').hidden && document.querySelector('.card').checkVisibility()", 1500))) return '목록으로 돌아가지 않음';
        await run("document.querySelector('.card[href*=queens]').click()");
        if (!(await until(`document.querySelector('#rulesdlg[open]') && ${sign}`, 1500))) return '처음 여는 퍼즐의 규칙 창이 나오지 않음';
      } finally { swap = {}; for (const requestId of hung.splice(0)) await send('Fetch.continueRequest', { requestId }).catch(() => {}); }
      if (!(await until("!T.busy() && document.querySelector('#board > svg') && !document.querySelector('.rwait')", 9000))) return '앱이 온 뒤 퍼즐이 열리지 않음';
      if (!(await run(`document.getElementById('ptitle').textContent === ${titleOf('queens')} && document.getElementById('prules').childElementCount > 0`))) return '다른 퍼즐이 열림';
    }],
    ['앱이 오기 전에 만든 사람들 주소로 열었다: 기다리는 표지가 보이다가 글로 바뀐다', async () => {
      swap = { 'js/app/main.js': undefined };
      try {
        await load('#credits', '', false);
        if (!(await until("document.querySelector('#creditlist .loading')?.checkVisibility() && !document.getElementById('menu').checkVisibility()", 1500))) return '표지가 나오지 않음';
      } finally { swap = {}; for (const requestId of hung.splice(0)) await send('Fetch.continueRequest', { requestId }).catch(() => {}); }
      if (!(await until("document.querySelectorAll('.creditrow').length > 5 && !document.querySelector('#creditlist .loading')", 5000))) return '글로 바뀌지 않음';
    }],
    ['테마를 받는 동안: 창을 닫아도, 켠 채 다시 열어도 기다리는 표지가 보이고, 켜지면 사라진다', async () => {
      const sign = "document.querySelector('.themewait')?.checkVisibility()", on = "document.documentElement.classList.contains('material')";
      const free = async () => { swap = {}; for (const requestId of hung.splice(0)) await send('Fetch.continueRequest', { requestId }).catch(() => {}); };
      try {
        swap = { 'js/theme/material.js': undefined };
        await load('');
        await run("document.getElementById('btheme').click(); document.querySelector('[data-name=material]').click()");
        if (!(await until("document.querySelector('[data-name=material][aria-busy=true] .waits')", 1500))) return '창의 항목에 표지가 없음';
        await run("document.getElementById('themedlg').close()");
        if (!(await until(sign, 1500))) return '창을 닫자 표지가 없음';
        await free();
        if (!(await until(`${on} && !(${sign})`, 9000))) return '켜진 뒤에도 표지가 남음';
        swap = { 'js/theme/material.js': undefined };
        await load('');
        if (!(await until(sign, 2500))) return '켠 채 열 때 표지가 없음';
        await free();
        if (!(await until(`${on} && !(${sign})`, 9000))) return '켠 채 연 뒤에도 표지가 남음';
      } finally { await free(); await run("localStorage.removeItem('pz-theme')"); }
    }],
    ['브라우저를 막 열어 그래픽 쪽이 바쁘다: 한가해진 다음에 화면에서 WebGL을 연다 (일꾼이 죽어도 테마는 켜진다)', async () => {
      const spy = "window.GL = 0; { const f = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (...a) { if (a[0] === 'webgl2') window.GL ||= performance.now(); return f.apply(this, a); }; const W = Worker; window.Worker = class extends W { constructor(u) { super(u); if (/warm/.test(u)) this.addEventListener('message', (e) => { if (e.data === 'busy') window.BUSY = performance.now(); }); } }; }";
      // 첫 대답은 바로, 그다음 두 번은 0.4초씩 늦게: 일과 일 사이의 틈에 대답한 것과 같다
      swap = { 'js/warm.js': "let n = 0; const a = () => { const k = ++n; setTimeout(() => postMessage(k === 2 || k === 3 ? 'busy' : 1), k === 2 || k === 3 ? 400 : 0); }; onmessage = ({ data }) => { if (data) { postMessage({ part: 1 }); postMessage({ rest: true }); } else a(); }; a();" };
      await run("localStorage.setItem('pz-theme', 'c64')");
      try {
        await load('', spy);
        if (!(await until("document.documentElement.classList.contains('c64')", 9000))) return '테마가 켜지지 않음';
        if (!(await run('window.BUSY && GL > BUSY'))) return '바쁜데 화면에서 WebGL을 열었음';
        swap = { 'js/warm.js': 'throw 1' };
        await load('', spy);
        if (!(await until("document.documentElement.classList.contains('c64')", 9000))) return '일꾼이 죽자 테마가 켜지지 않음';
        swap = { 'js/warm.js': undefined };
        await load('');
        if (!(await until("document.documentElement.classList.contains('c64')", 9000))) return '일꾼의 파일이 매달리자 테마가 켜지지 않음';
        hung = [];
        await run('T.errors.length = 0');
      } finally { swap = {}; await run("localStorage.removeItem('pz-theme')"); }
    }],
    ['테마의 일꾼이 도화지를 만들지 못했다: 기본 화면이 남고, 다시 고르면 켜진다', async () => {
      const pick = "document.querySelector('[data-name=crayon]').click()", idle = "!/(받|켜)는 중/.test(document.getElementById('themes').textContent)";
      swap = { 'crayon-paper.js': 'throw 1' };
      try {
        await load('');
        await run("document.getElementById('btheme').click(); " + pick);
        if (!(await until(idle, 9000))) return "'받는 중'에서 헤어나지 못함";
        if (await run("document.documentElement.classList.contains('crayon')")) return '도화지 없이 켜짐';
        if ((await run('T.errors')).some((e) => e.startsWith('받지 않은 거절'))) return '일꾼의 실패를 받지 않음';
        await run('T.errors.length = 0');
        swap = {};
        await run(pick);
        if (!(await until("document.documentElement.classList.contains('crayon') && " + idle, 9000))) return '다시 골라도 켜지지 않음';
      } finally { swap = {}; await run("localStorage.removeItem('pz-theme')"); }
    }],
    ['테마를 켠 채 화면보다 긴 창: 굴려도 제목과 단추가 창 안에 있고, 끌면 닫힌다', async () => {
      const size = (height) => send('Emulation.setDeviceMetricsOverride', { width: 360, height, deviceScaleFactor: 1.75, mobile: true }), on = "document.getElementById('themedlg').open";
      const where = () => run(`(() => { const d = document.getElementById('themedlg'), q = d.getBoundingClientRect(), all = [d.querySelector('h2'), d.querySelector('.sheetactions .btn')].map((e) => e.getBoundingClientRect());
        return document.activeElement.matches('.sheetbody') ? '굴리는 자리가 초점을 받음' : q.top < 0 || q.bottom > innerHeight + 1 ? '창이 화면 밖에 있음' : all.some((r) => r.top < q.top || r.bottom > q.bottom) ? '제목이나 단추가 창 밖에 있음' : ''; })()`);
      const pull = async (y0, y1) => { await touch('touchStart', [[180, y0]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[180, y0 + (y1 - y0) * i / 8]]); await wait(20); } await touch('touchEnd', []); await wait(700); };
      const title = () => run("(() => { const q = document.querySelector('#themedlg h2').getBoundingClientRect(); return q.top + q.height / 2; })()");
      try {
        for (const name of ['material', 'crayon', 'aero']) {
          await size(600); await run(`localStorage.setItem('pz-theme', '${name}')`); await load('');
          if (!(await until(`document.documentElement.classList.contains('${name}')`, 9000))) return name + ': 켜지지 않음';
          await wait(900); await run("document.getElementById('btheme').click()"); await wait(700);
          for (const act of ['', "document.querySelector('#themedlg .sheetbody').scrollTop = 9999", "document.querySelector('#themedlg .sheetbody').scrollTop = 0"]) { if (act) { await run(act); await wait(200); } const bad1 = await where(); if (bad1) return name + ': ' + bad1; }
          await size(700); await wait(500); { const bad1 = await where(); if (bad1) return name + ', 높이가 바뀐 뒤: ' + bad1; }
          if (name !== 'material') continue;
          let y = await title(); await pull(y, y + 40); if (!(await run(on))) return '조금만 내렸는데 닫힘';
          if (Math.abs((await title()) - y) > 2) return '손을 뗐는데 제자리로 돌아오지 않음';
          await pull(y, y - 90); if ((await title()) > y - 20) return '올려도 커지지 않음'; { const bad1 = await where(); if (bad1) return '키운 뒤: ' + bad1; }
          y = await title(); await pull(y, y + 450); if (await run(on)) return '끝까지 내려도 닫히지 않음';
        }
      } finally { await run("localStorage.removeItem('pz-theme')"); await size(823); await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true }); }
    }],
    ['규칙이 뜨기 전에 떠난 퍼즐: 다음에 열 때 규칙이 뜬다', async () => {
      await run("localStorage.removeItem('pz-rules-queens')");
      await load('', SLOW + 'window.SLOW = 12;');
      await run("location.hash = 'queens/easy/1'");
      await until('!T.busy()', 9000);
      await wait(200);
      if (await run("!!document.querySelector('dialog[open]')")) return '(규칙이 너무 일찍 떠서 시험이 되지 않음)';
      await run("location.hash = ''");
      await wait(100);
      await run("window.SLOW = 0; location.hash = 'queens/easy/1'");
      if (!(await until("document.querySelector('#rulesdlg[open]')", 4000))) return '규칙이 다시 뜨지 않음';
    }],
    ['뒤에 있는 탭에서 열었다: 보지 않은 시간은 세지 않는다', async () => {
      await load('#queens/easy/1', 'T.hidden = true;');
      await ready();
      await wait(2300);
      await run('T.hide(false)');
      const time = await run("document.getElementById('ptime').textContent");
      if (!/0분 0[01]초/.test(time)) return '돌아오자마자 ' + time;
    }],
    ['판을 띄운 채 기기가 잠들었다: 잠든 시간은 세지 않는다', async () => {
      await load('#tilt/easy/1');
      await ready();
      await run("{ const now = Date.now; Date.now = () => now() + 8 * 3600e3; }");
      await wait(1300);
      const t = await run("document.getElementById('ptime').textContent");
      if (!/^0분/.test(t)) return '걸린 시간이 ' + t;
    }],
    ['한글이나 대문자 자판에서 Ctrl+Z를 눌렀다: 그래도 무른다', async () => {
      const press = (more) => run(`document.querySelector('#board > svg').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...${JSON.stringify(more)} }))`);
      for (const [hash, move] of [['#tilt/easy/1', { key: 'ArrowRight' }], ['#queens/easy/1', { key: 'Enter' }]]) for (const key of ['z', 'Z', 'ㅋ']) {
        await load(hash);
        await ready();
        const was = await run('T.saved()');
        await run("document.querySelector('#board > svg').focus()");
        await press(move);
        if ((await run('T.saved()')) === was) return '(시험이 걸리지 않음: ' + hash + ')';
        await press({ key, code: 'KeyZ', ctrlKey: true });
        if ((await run('T.saved()')) !== was) return hash + '에서 ' + key + '로 되돌리지 못함';
      }
    }],
    ['마우스로 누른 채 Space를 눌렀다 뗐다: 칸이 두 번 바뀌지 않는다', async () => {
      await load('#queens/easy/1');
      await ready();
      const at = await cell(2, 2, 6), space = (type) => run(`document.querySelector('#board > svg').dispatchEvent(new KeyboardEvent('${type}', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))`);
      await mouse('mousePressed', at);
      const was = await run('T.saved()');
      await space('keydown'); await space('keyup');
      const now = await run('T.saved()');
      await mouse('mouseReleased', at); await wait(60);
      if (now !== was) return '누르고 있는 동안 Space로 칸이 또 바뀜';
      await space('keydown'); await space('keyup');
      if ((await run('T.saved()')) === was) return '손을 뗀 뒤에는 Space가 들어야 함';
    }],
    ['키보드만으로 가쿠로를 푼다: 모든 흰 칸에 갈 수 있다', async () => {
      await load('#kakuro/easy/1');
      await ready();
      const left = await run(`(() => {
        const svg = document.querySelector('#board > svg'), p = T.ctrl.save(), h = p.length, w = p[0].length;
        const go = (key) => svg.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        svg.focus();
        // 줄마다 훑으며 숫자를 넣는다. 내려간 뒤에는 그 열에서 다시 옆으로 (검은 칸은 건너뛴다)
        for (let k = 0; k < h * w; k++) { for (let i = 0; i < w; i++) { go('1'); go('ArrowRight'); } go('ArrowDown'); if (k % h === h - 1) go('ArrowRight'); }
        return +(document.getElementById('pinfo').textContent.match(/남은 칸 (\\d+)/)?.[1] || 0);
      })()`);
      if (left) return '숫자를 넣지 못한 칸 ' + left;
    }],
    ['다 푼 판을 처음부터로 비웠다가 되돌렸다: 다 푼 판으로 돌아온다', async () => {
      await load('#queens/easy/1');
      await ready();
      const found = await run(`(() => {
        const go = (left, at) => {
          if (!left.length) { T.ctrl.load(at.map((c) => at.map((_, i) => (i === c ? 2 : 0)))); return T.ctrl.check().done; }
          return left.some((c) => go(left.filter((x) => x !== c), [...at, c]));
        };
        const ok = go(T.ctrl.save().map((_, i) => i), []);
        T.api.changed();
        return ok;
      })()`);
      if (!found || !(await run("document.getElementById('done').open"))) return '(시험이 걸리지 않음)';
      await run("document.getElementById('done').close(); document.getElementById('breset').click(); document.getElementById('bundo').click()");
      const time = () => run("document.getElementById('ptime').textContent"), was = await time();
      await wait(2200);
      if ((await time()) !== was) return '다 풀었는데 시간이 계속 감';
      await run("location.hash = ''");
      await wait(300);
      if (await run("!!document.querySelector('.cardresume')")) return '다 푼 판이 풀던 판으로 적힘';
    }],
    ['두 창을 나란히 두고 한쪽에서 더 풀었다: 다른 쪽이 목록으로 가도 덮어쓰지 않는다', async () => {
      await load('#queens/easy/1');
      await ready();
      await mouse('mousePressed', await cell(0, 0, 6)); await mouse('mouseReleased', await cell(0, 0, 6)); await wait(60);
      const more = await run(`(() => {
        const k = 'pz-save-queens/easy/1', v = JSON.parse(localStorage.getItem(k)), g = JSON.parse(v.s);
        g[3][3] = 1; v.s = JSON.stringify(g);
        localStorage.setItem(k, JSON.stringify(v));
        return v.s;
      })()`);
      await run("location.hash = ''");
      await wait(300);
      if ((await run("JSON.parse(localStorage.getItem('pz-save-queens/easy/1')).s")) !== more) return '다른 창에서 푼 것이 사라짐';
    }],
    ['저장소가 꽉 찼다: 오래된 판을 지우고 지금 판을 적는다', async () => {
      await load('');
      await run(`(() => {
        const keys = [];
        for (let i = 1; i <= 12; i++) { keys.push('pipes/easy/' + i); localStorage.setItem('pz-save-pipes/easy/' + i, JSON.stringify({ s: '[' + '0,'.repeat(1000) + '0]', t: 1, done: false, b: 'x' })); }
        localStorage.setItem('pz-saves', JSON.stringify(keys));
        for (let n = 1 << 20; n >= 1; n >>= 1) for (let i = 0; ; i++) { try { localStorage.setItem('fill' + n + '-' + i, 'x'.repeat(n)); } catch (e) { break; } }
      })()`);
      await run("location.hash = 'queens/easy/1'");
      await until("!T.busy() && document.querySelector('#board > svg')");
      await mouse('mousePressed', await cell(0, 0, 6)); await mouse('mouseReleased', await cell(0, 0, 6)); await wait(100);
      const [now, kept] = await run("[localStorage.getItem('pz-save-queens/easy/1'), JSON.parse(localStorage.getItem('pz-saves'))]");
      if (!now) return '지금 판이 적히지 않음';
      if (kept[0] !== 'queens/easy/1' || !kept.includes('pipes/easy/1')) return '목록이 틀림: ' + kept;
    }],
    ['판을 적고 나니 목록을 적을 자리가 없다: 지금 판이 목록에서 빠지지 않는다', async () => {
      await load('');
      await run(`(() => {
        const keys = [];
        for (let i = 1; i <= 12; i++) { keys.push('pipes/easy/' + i); localStorage.setItem('pz-save-pipes/easy/' + i, JSON.stringify({ s: '[0]', t: 1, done: false, b: 'x' })); }
        localStorage.setItem('pz-saves', JSON.stringify(keys));
        const f = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (k === 'pz-saves' && JSON.parse(v).length > 10) throw new DOMException('꽉 참', 'QuotaExceededError'); return f.call(this, k, v); };
      })()`);
      await run("location.hash = 'queens/easy/1'");
      await until("!T.busy() && document.querySelector('#board > svg')");
      await mouse('mousePressed', await cell(0, 0, 6)); await mouse('mouseReleased', await cell(0, 0, 6)); await wait(100);
      const [kept, all] = await run("[JSON.parse(localStorage.getItem('pz-saves')), Object.keys(localStorage).filter((k) => k.startsWith('pz-save-')).length]");
      if (kept[0] !== 'queens/easy/1') return '지금 판이 목록에 없음: ' + kept[0];
      if (all !== kept.length) return `목록은 ${kept.length}판인데 저장은 ${all}판`;
    }],
    ['목록을 띄워 둔 채 다른 탭에서 풀었다: 돌아오면 카드에 보인다', async () => {
      await load('');
      await wait(300);
      await run(`T.hide(true); localStorage.setItem('pz-stage-queens-easy', '3'); localStorage.setItem('pz-saves', '["queens/easy/4"]'); localStorage.setItem('pz-save-queens/easy/4', '{"s":"[]","t":1,"done":false}'); T.hide(false)`);
      await wait(300);
      const seen = await run("(() => { const a = document.querySelector('.card[href^=\"#queens/\"]'); return a.getAttribute('href') + ' ' + [...a.querySelectorAll('.cardmarks [aria-hidden]')].map((e) => e.textContent).join(); })()");
      if (seen !== '#queens/easy/4 ✓ 3,쉬움 4') return '카드에 ' + seen;
    }],
    ['저장된 기록이 망가졌다: 목록에 엉뚱한 글자가 나오지 않는다', async () => {
      await run(`localStorage.setItem('pz-saves', '["pipes/foo/3", 7, null, "pipes/easy/x"]'); localStorage.setItem('pz-stage-pipes-easy', 'abc'); for (const k of ['foo/3', 'easy/x']) localStorage.setItem('pz-save-pipes/' + k, '{"s":"[]","t":1,"done":false}')`);
      await load('');
      await wait(300);
      const seen = await run("[...document.querySelectorAll('.cardmarks')].map((e) => e.textContent).join()");
      if (seen) return '카드에 ' + seen;
    }],
    ['다 푼 판을 다시 풀었다: 카드의 푼 수는 깬 스테이지 수와 같다', async () => {
      await run("localStorage.setItem('pz-stage-queens-normal', '4')");
      const solve = `(() => {
        const go = (left, at) => {
          if (!left.length) { T.ctrl.load(at.map((c) => at.map((_, i) => (i === c ? 2 : 0)))); return T.ctrl.check().done; }
          return left.some((c) => go(left.filter((x) => x !== c), [...at, c]));
        };
        const ok = go(T.ctrl.save().map((_, i) => i), []);
        T.api.changed();
        document.getElementById('done').close();
        return ok;
      })()`;
      for (let i = 0; i < 2; i++) {
        await load('#queens/easy/1');
        await ready();
        if (!(await run(solve))) return '(시험이 걸리지 않음)';
        await run("document.getElementById('breset').click()");
      }
      await run("location.hash = ''");
      await wait(300);
      const seen = await run("document.querySelector('.card[href^=\"#queens/\"] .cardbadge [aria-hidden]')?.textContent");
      if (seen !== '✓ 5') return '카드에 ' + seen + ' (깬 스테이지는 쉬움 1 + 보통 4)';
    }],
    ['그림 파일을 새 탭에서 바로 열었다: 서비스 워커가 첫 화면을 내주지 않는다', async () => {
      await send('Network.setBypassServiceWorker', { bypass: false });
      try {
        await load('');
        if (!(await until("navigator.serviceWorker.controller", 9000))) return '(서비스 워커가 뜨지 않음)';
        await send('Page.navigate', { url: HOME + 'icons/all.svg' });
        await wait(500);
        const type = await run('document.contentType');
        if (type !== 'image/svg+xml') return '그림 대신 ' + type;
      } finally {
        await load('');
        await run("navigator.serviceWorker.getRegistrations().then((l) => Promise.all(l.map((r) => r.unregister())))");
        await send('Network.setBypassServiceWorker', { bypass: true });
      }
    }],
    ['두 탭에서 같은 판: 오래된 탭이 새 기록을 지우지 않는다', async () => {
      await load('#queens/easy/1');
      await ready();
      const tap = async (r, c) => { const p = await cell(r, c, 6); await mouse('mousePressed', p); await mouse('mouseReleased', p); await wait(40); };
      await tap(0, 0);
      const mine = await run("localStorage.getItem('pz-save-queens/easy/1')");
      await tap(2, 3); await tap(4, 1);
      const other = await run("localStorage.getItem('pz-save-queens/easy/1')");
      await run("document.getElementById('bundo').click(); document.getElementById('bundo').click()");
      if (mine === other) return '(판이 바뀌지 않아 시험이 되지 않음)';
      await run(`localStorage.setItem('pz-save-queens/easy/1', ${JSON.stringify(other)}); T.hide(true)`); // 다른 탭이 더 풀었다
      const s = (v) => JSON.parse(v || '{"s":"지워짐"}').s;
      const kept = await run("localStorage.getItem('pz-save-queens/easy/1')");
      if (s(kept) !== s(other)) return '가려질 때 다른 탭의 기록을 덮어씀';
      await run('T.hide(false)');
      if ((await run('T.saved()')) !== s(other)) return '돌아왔는데 다른 탭에서 푼 것이 보이지 않음';
    }],
    ['두 번째 손가락을 떼었다: 끌기 하나는 되돌리기 한 번이다', async () => {
      await load('#queens/hard/1');
      await ready();
      // 크롬 도구로는 한 손가락만 뗄 수 없다: 끌기는 마우스로 하고, 둘째 손가락은 지어낸 이벤트로
      await mouse('mousePressed', await cell(2, 1, 10)); await mouse('mouseMoved', await cell(2, 3, 10));
      await run("for (const type of ['pointerdown', 'pointerup']) document.querySelector('#board > svg').dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 99, pointerType: 'touch', isPrimary: false })); 0"); await wait(60);
      const mid = await run("document.getElementById('bundo').disabled");
      await mouse('mouseMoved', await cell(2, 6, 10)); await mouse('mouseReleased', await cell(2, 6, 10)); await wait(60);
      const n = await undos();
      if (n !== 1 || !mid) return `되돌리기 ${n}번, 끄는 동안 되돌리기 단추가 ${mid ? '꺼짐' : '켜짐'}`;
    }],
    ['떼는 것을 놓쳤다(창 밖에서 뗌): 다시 들어온 마우스가 이어 칠하지 않는다', async () => {
      await load('#queens/hard/1', "addEventListener('pointerup', (e) => e.stopImmediatePropagation(), true);"); // 떼는 것은 늘 놓친다
      await ready();
      await mouse('mousePressed', await cell(2, 1, 10)); await mouse('mouseMoved', await cell(2, 3, 10));
      const was = await run('T.saved()');
      await mouse('mouseMoved', await cell(6, 5, 10), 0); await mouse('mouseMoved', await cell(7, 7, 10), 0); await wait(60);
      const now = await run('T.saved()');
      if (now !== was) return '누르지 않은 마우스를 따라 칠해짐';
      if (await run("document.getElementById('bundo').disabled")) return '끌기가 끝나지 않아 되돌릴 수 없음';
    }],
    ['블록을 끄는 도중 키보드로 방향 단추를 눌렀다: 블록이 겹치지 않는다', async () => {
      await load('#klotski/easy/1');
      await ready();
      // 한 칸이라도 밀 수 있는 블록을 찾아 끌고, 놓기 전에 같은 쪽 단추를 누른다
      const all = await run('T.ctrl.save().pieces.length');
      for (let i = 0; i < all; i++) for (const [dy, dx, to] of [[0, 1, 1], [1, 0, 2], [0, -1, 3], [-1, 0, 0]]) {
        const [x, y, s] = await run(`(() => { const g = document.querySelectorAll('#board .kpiece')[${i}].getBoundingClientRect(); return [g.x + g.width / 2, g.y + g.height / 2, document.querySelector('#board > svg').getBoundingClientRect().width / 4]; })()`);
        await mouse('mousePressed', [x, y]); await mouse('mouseMoved', [x + dx * s * .9, y + dy * s * .9]);
        await run(`document.querySelectorAll("#pad button")[${to}].click()`);
        await mouse('mouseReleased', [x + dx * s * .9, y + dy * s * .9]);
        const over = await run("(() => { const SIZE = { B: [2, 2], V: [2, 1], H: [1, 2], S: [1, 1] }, seen = new Set(); for (const { t, r, c } of T.ctrl.save().pieces) for (let y = 0; y < SIZE[t][0]; y++) for (let x = 0; x < SIZE[t][1]; x++) { const k = (r + y) + ',' + (c + x); if (seen.has(k) || r + y > 4 || c + x > 3 || r < 0 || c < 0) return k; seen.add(k); } return ''; })()");
        if (over) return '블록 둘이 같은 칸에 놓임: ' + over;
      }
    }],
    ['Shift로 끄는 도중 판을 눌렀다: 끌기가 먼저 끝난다', async () => {
      await load('#queens/hard/1');
      await ready();
      await run("document.querySelector('#board > svg').focus()");
      await key('down', 'Shift', 8);
      for (let i = 0; i < 2; i++) { await key('down', 'ArrowRight', 8); await key('up', 'ArrowRight', 8); }
      const p = await cell(6, 6, 10);
      await mouse('mousePressed', p); await mouse('mouseReleased', p); await wait(60);
      const was = await run('T.saved()');
      await key('up', 'Shift'); await wait(60);
      if ((await run('T.saved()')) !== was) return 'Shift를 뗄 때 판이 또 바뀜';
      const n = await undos();
      if (n !== 2) return `되돌리기 ${n}번 (바란 것 2)`;
    }],
    ['손을 떼자마자 떠났다: 마지막 수가 남는다', async () => {
      await load('#queens/easy/1');
      await ready();
      await run("addEventListener('pointerup', () => { T.last = T.saved(); dispatchEvent(new HashChangeEvent('hashchange')); }, { once: true }); 0"); // 떼는 바로 그때 화면이 바뀐다
      const p = await cell(1, 1, 6);
      await mouse('mousePressed', p); await mouse('mouseReleased', p); await wait(60);
      const [last, kept] = await run("[T.last, JSON.parse(localStorage.getItem('pz-save-queens/easy/1') || '{}').s]");
      if (last !== kept) return '저장한 것이 마지막 상태와 다름';
    }],
    ['끄는 도중 잠깐 풀렸다: 손을 뗀 때를 보고 정한다', async () => {
      await load('#queens/easy/1');
      await ready();
      await run("T.real = T.ctrl.check; T.ctrl.check = () => ({ done: true, errors: 0, empty: 0 }); 0");
      const p = await cell(1, 1, 6);
      await mouse('mousePressed', p);
      await run('T.api.changed(); T.ctrl.check = T.real; T.api.changed()'); // 지나가며 풀렸다가 다시 어긋났다
      await mouse('mouseReleased', p); await wait(80);
      if (await run("!!document.querySelector('#done[open]')")) return '풀리지 않은 판에 완료 창이 뜸';
      if (await run("localStorage.getItem('pz-stage-queens-easy')")) return '풀리지 않은 스테이지를 깬 것으로 적음';
    }],
    ['Enter를 누르고 있는 동안 풀렸다: 다음 스테이지로 휩쓸려 가지 않는다', async () => {
      await load('#queens/easy/1');
      await ready();
      await run("document.querySelector('#board > svg').focus(); T.ctrl.check = () => ({ done: true, errors: 0, empty: 0 }); 0");
      await key('down', 'Enter');
      for (let i = 0; i < 4; i++) { await wait(40); await key('down', 'Enter', 0, { autoRepeat: true }); }
      await key('up', 'Enter'); await wait(80);
      if ((await run('location.hash')) !== '#queens/easy/1') return '완료 창을 보지 못하고 넘어감';
      if (!(await run("!!document.querySelector('#done[open]')"))) return '완료 창이 바로 닫힘';
    }],
    ['목록에만 있고 내용은 없는 저장: 이어 풀기 표시를 붙이지 않는다', async () => {
      await run("localStorage.setItem('pz-saves', '[\"queens/hard/7\"]')");
      await load('');
      await wait(400);
      if (await run("!!document.querySelector('a[href=\"#queens/hard/7\"]')")) return '없는 저장을 이어 풀라고 함';
    }],
    ['알림이 떠 있을 때 창을 열었다: 알림이 창의 단추를 가리지 않는다', async () => {
      await load('#skyscraper/easy/1');
      await ready();
      await run("T.api.toast('시험 알림'); 0");
      if (!(await run("document.getElementById('toast').matches(':popover-open')"))) return '(시험이 걸리지 않음)';
      await run("document.getElementById('bstage').click()");
      await wait(300);
      if (await run("document.getElementById('toast').matches(':popover-open')")) return '창 위에 앞의 알림이 남음';
    }],
    ['안 열린 스테이지의 주소로 처음 들어왔다: 규칙 창이 저절로 열려도 까닭을 알리는 알림이 남는다', async () => {
      await load('', '');
      await run("localStorage.removeItem('pz-rules-pipes'); location.hash = '#pipes/easy/50'");
      if (!(await until("document.getElementById('rulesdlg').open"))) return '(규칙 창이 열리지 않음)';
      if (!(await run("document.getElementById('toast').matches(':popover-open')"))) return '알림을 읽기 전에 닫힘';
    }],
    ['이제 없는 테마를 켜 둔 채 다시 왔다: 기본 화면이 나오고 다른 테마를 고를 수 있다', async () => {
      await load('', "localStorage.setItem('pz-theme', 'glass'); localStorage.setItem('pz-themes', '[\"glass\"]');");
      await wait(500);
      if (await run("document.documentElement.classList.contains('themed') || !!document.querySelector('.themewait') || document.getElementById('toast').matches(':popover-open')")) return '없는 테마를 켜려고 함';
      await run("document.getElementById('btheme').click()");
      if ((await run("document.querySelector('#themes [aria-pressed=true]').dataset.name")) !== '') return '기본이 고른 것으로 보이지 않음';
      await run("document.querySelector('[data-name=winui]').click()");
      if (!(await until("document.documentElement.classList.contains('winui') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '다른 테마가 켜지지 않음';
    }],
    ['마우스를 쓰는 좁은 창에서 테마 창을 연 채 모던에서 추상으로 바꿨다: 닫기 단추의 바탕이 글자와 같은 자리에 있다', async () => {
      await send('Emulation.setTouchEmulationEnabled', { enabled: false }); // 터치 화면에서는 다른 일로 다시 재어 드러나지 않는다
      await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
      try {
        await load('');
        await run("document.getElementById('btheme').click()");
        for (const name of ['winui', 'material']) {
          await run(`document.querySelector('[data-name=${name}]').click()`);
          if (!(await until(`document.documentElement.classList.contains('${name}') && ![...document.body.children].some((e) => e.style.zIndex === '99')`, 9000))) return '(테마가 켜지지 않음)';
          await wait(600);
        }
        // 단추의 왼쪽 가운데에서 위아래로 재어, 창의 색과 다른 곳이 단추의 바탕이다. 반올림으로 색이 한 단계쯤 다를 수 있다
        const off = await run("(() => { const c = document.querySelector('.themelid'), q = document.querySelector('#themedlg .sheetactions .btn').getBoundingClientRect(), k = c.width / c.clientWidth, x = Math.round((q.left + 40) * k), g = c.getContext('2d'), at = (y) => g.getImageData(x, Math.round(y * k), 1, 1).data, same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 4), body = at(q.top + q.height / 2), under = at(q.top - 8); return same(body, under) ? '바탕이 없음' : !same(at(q.top + 4), body) || !same(at(q.bottom - 4), body) ? '바탕이 어긋남' : ''; })()");
        if (off) return off;
      } finally { await send('Emulation.setTouchEmulationEnabled', { enabled: true }); await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true }); }
    }],
    ['모던에서 셈 길을 그었다: 토막이 둥근 끝까지 그려진다', async () => {
      await load('#sumpath/normal/1', "localStorage.setItem('pz-theme', 'winui');");
      if (!(await until("document.documentElement.classList.contains('winui') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '(테마가 켜지지 않음)';
      await ready();
      const way = []; for (const [r, c] of [[1, 3], [1, 4], [2, 4], [3, 4], [3, 3]]) way.push(await cell(r, c, 5));
      for (const [i, p] of way.entries()) { await touch(i ? 'touchMove' : 'touchStart', [p]); await wait(40); }
      await touch('touchEnd', []); await wait(700);
      const shot = (await send('Page.captureScreenshot', { format: 'png' })).data;
      // 토막마다 둥근 끝의 안쪽 네 곳이 가운데와 같은 색인지 본다
      return run(`(async () => {
        const i = new Image(); i.src = 'data:image/png;base64,${shot}'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
        const path = document.querySelector('#board .spath'), m = path.getScreenCTM(), k = i.width / innerWidth, at = (x, y) => [...g.getImageData(Math.round((m.a * x + m.e) * k), Math.round((m.d * y + m.f) * k), 1, 1).data], runs = [...path.getAttribute('d').matchAll(/M([^L]+)L([^M]+)/g)].map((v) => [v[1], v[2]].map((p) => p.split(',').map(Number)));
        if (runs.length !== 4) return '(길이 그어지지 않음)';
        let lost = 0;
        for (const [a, b] of runs.slice(1, 3)) { const body = at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); for (const [p, out] of [[a, -1], [b, 1]]) for (const side of [-.7, .7]) { const q = at(p[0] + side, p[1] + out * .6); if (q.some((v, n) => Math.abs(v - body[n]) > 24)) lost++; } }
        return lost ? '둥근 끝이 잘린 곳 ' + lost + '개' : '';
      })()`);
    }],
    ['추상에서 비치는 선이 꺾이고 칸 사이를 지난다: 선 전체가 한 가지 색이다', async () => {
      await load('#numbrix/easy/1', "localStorage.setItem('pz-theme', 'material');");
      if (!(await until("document.documentElement.classList.contains('material') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '(테마가 켜지지 않음)';
      await ready();
      await run("{ const s = document.querySelector('#board > svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('class', 'link'); p.setAttribute('d', 'M5,5L25,5L25,15L15,15L15,35L45,35L45,45L5,45L5,25'); s.append(p); for (const e of s.querySelectorAll('text')) e.style.visibility = 'hidden'; } 0");
      await wait(700);
      const shot = (await send('Page.captureScreenshot', { format: 'png' })).data;
      return run(`(async () => {
        const i = new Image(); i.src = 'data:image/png;base64,${shot}'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
        const path = document.querySelector('#board .link'), m = path.getScreenCTM(), k = i.width / innerWidth, long = path.getTotalLength(), at = (x, y) => [...g.getImageData(Math.round((m.a * x + m.e) * k), Math.round((m.d * y + m.f) * k), 1, 1).data], body = at(10, 5), away = at(5, 15);
        if (body.every((v, n) => Math.abs(v - away[n]) < 12)) return '(선이 그려지지 않음)';
        let odd = 0;
        for (let s = 0; s <= long; s += .15) { const p = path.getPointAtLength(s); for (const [x, y] of [[0, 0], [.5, .5], [-.5, .5], [.5, -.5], [-.5, -.5]]) if (at(p.x + x, p.y + y).some((v, n) => Math.abs(v - body[n]) > 8)) odd++; }
        return odd ? '선 안에서 색이 다른 곳 ' + odd + '개' : '';
      })()`);
    }],
    ['테마를 켠 채 열린 창 위에 알림이 떴다: 알림에 제 바탕이 있다', async () => {
      await load('', "localStorage.setItem('pz-theme', 'winui');");
      if (!(await until("document.documentElement.classList.contains('winui') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '(테마가 켜지지 않음)';
      swap = { 'js/theme/material.js': null };
      await run("document.getElementById('btheme').click(); document.querySelector('[data-name=material]').click()");
      if (!(await until("document.getElementById('toast').matches(':popover-open')"))) return '(시험이 걸리지 않음)';
      swap = {};
      await wait(300);
      if (await run("!!document.querySelector('dialog[open]') && /^(rgba\\(0, 0, 0, 0\\)|transparent)$/.test(getComputedStyle(document.getElementById('toast')).backgroundColor)")) return '바탕이 없어 창의 글과 겹쳐 보임';
    }],
    ['레트로를 켠 휴대폰에서 알림이 떴다: 단추를 가리지 않는다', async () => {
      await run("localStorage.setItem('pz-theme', 'c64')");
      await load('#klotski/easy/1');
      if (!(await until("document.documentElement.classList.contains('c64') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '(테마가 켜지지 않음)';
      await ready();
      await run("document.querySelector('#pad button').click()"); // 블록을 고르지 않고 밀기: 알림이 뜬다
      await wait(200);
      const [up, bottom, top] = await run("[document.getElementById('toast').classList.contains('up'), document.getElementById('toast').getBoundingClientRect().bottom, document.querySelector('.playfoot .actions').getBoundingClientRect().top]");
      if (!up) return '(알림이 뜨지 않음)';
      if (bottom > top) return `알림 아래 끝 ${bottom}이 단추 위 끝 ${top}보다 아래`;
      if (top - bottom > 40) return `알림이 단추에서 ${top - bottom}만큼 떨어져 판을 가림`;
    }],
    ['레트로에서 화면이 바뀌는 동안 마우스를 옮겼다: 커서가 앞 화면에 남아 둘로 보이지 않는다', async () => {
      const move = (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none' }), shot = async () => run(`(async () => { const i = new Image(); i.src = 'data:image/png;base64,${(await send('Page.captureScreenshot', { format: 'png' })).data}'; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: 80, height: 80 }).getContext('2d'); c.drawImage(i, -230, -520); return c.getImageData(0, 0, 80, 80).data.join(); })()`); // 오려 찍으면 창의 크기가 바뀌므로 다 찍은 다음 옛 자리만 본다
      try {
        await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });
        await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-contrast', value: 'more' }] }); // 잡음과 잔상 없이 그리게 해 그림끼리 견준다
        await run("localStorage.setItem('pz-theme', 'c64')");
        await load('#pipes/easy/1', '{ const real = performance.now.bind(performance), raf = window.requestAnimationFrame; let base = 0, at = 0, k = 1; const slow = (t) => base + (t - at) * k; performance.now = () => slow(real()); window.requestAnimationFrame = (f) => raf((t) => f(slow(t))); T.slow = (v) => { const t = performance.now(); at = real(); base = t; k = v; }; }');
        if (!(await until("document.documentElement.classList.contains('c64') && ![...document.body.children].some((e) => e.style.zIndex === '99')", 9000))) return '(테마가 켜지지 않음)';
        await ready(); await move(700, 200); await wait(700); const bare = await shot();
        await move(265, 555); await wait(300); if (await shot() === bare) return '(커서가 그려지지 않음)';
        await run("T.slow(.05); location.hash = ''"); await wait(500); await move(700, 200); await wait(900);
        if (await shot() !== bare) return '옛 자리에 커서가 남음';
      } finally { await send('Emulation.setEmulatedMedia', { features: [] }); await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true }); }
    }],
    ['테마 창에서 Tab을 눌렀다: 감춘 단추에서 멈추지 않고 한 바퀴 돈다', async () => {
      await load('');
      await run("document.getElementById('btheme').click()");
      await wait(100);
      const names = await run(`(() => {
        const out = [];
        for (let i = 0; i < 9; i++) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })); out.push(document.activeElement.textContent.slice(0, 3)); }
        document.getElementById('themedlg').close();
        return out;
      })()`);
      if (!names.includes('닫기')) return '닫기에 닿지 못함: ' + names.join(' → ');
    }],
    ['테마 파일 하나가 매달렸다: 그만두고 다른 테마를 고를 수 있다', async () => {
      await load('', "{ const f = window.setTimeout; window.setTimeout = (g, ms, ...a) => f(g, ms === 40000 ? 700 : ms, ...a); }"); // 기다리는 40초를 줄인다
      swap = { 'js/theme/c64.js': undefined };
      await run("document.getElementById('btheme').click(); document.querySelector('[data-name=c64]').click()");
      await wait(300);
      if (!(await run("/(받|켜)는 중/.test(document.getElementById('themes').textContent)"))) return '(시험이 걸리지 않음)';
      if (!(await until("!/(받|켜)는 중/.test(document.getElementById('themes').textContent)", 2000))) return '계속 받는 중이라고 함';
      swap = {};
    }],
    ...[['기본을', '', 'off'], ['다른 테마를', 'winui', 'winui']].map(([what, to, kept]) => /** @type {[string, () => Promise<string | void>]} */ ([`테마를 받는 동안 마음을 바꿔 ${what} 골랐다: 나중에 고른 것이 된다`, async () => {
      await load('');
      swap = { 'js/theme/c64.js': undefined };
      try {
        await run("document.getElementById('btheme').click(); document.querySelector('[data-name=c64]').click()");
        await wait(300);
        const state = (name) => run(`document.querySelector('[data-name="${name}"] .themestate').textContent`);
        if ((await state('c64')) !== '받는 중…') return '(시험이 걸리지 않음)';
        await run(`document.querySelector('[data-name="${to}"]').click()`);
        if ((await state('c64')) === '받는 중…') return '그만둔 테마를 계속 받는 중이라고 함';
        if (to && !(await until(`document.documentElement.classList.contains('${to}')`, 9000))) return '나중에 고른 테마가 켜지지 않음';
        await until("!/(받|켜)는 중/.test(document.getElementById('themes').textContent)");
        // 매달렸던 것이 뒤늦게 온다
        swap = {};
        for (const requestId of hung.splice(0)) await send('Fetch.continueRequest', { requestId }).catch(() => {});
        await wait(1500);
        if (await run("document.documentElement.classList.contains('c64')")) return '그만둔 테마가 켜짐';
        if ((await run("localStorage.getItem('pz-theme')")) !== kept) return '적어 둔 테마가 다름';
        if (await run("document.getElementById('toast').matches(':popover-open')")) return '그만둔 것을 실패라고 알림';
      } finally { swap = {}; await run("localStorage.removeItem('pz-theme')"); }
    }])),
    ...[['켜지는', ''], ['꺼지는', "document.querySelector('[data-name=\"\"]').click()"]].map(([when, act]) => /** @type {[string, () => Promise<string | void>]} */ ([`레트로가 ${when} 도중에 다른 테마를 골랐다: 이어서 그것이 된다`, async () => {
      const covered = "[...document.body.children].some((e) => e.style.zIndex === '99')", on = (name) => `document.querySelector('[data-name=${name}] .themestate').textContent === '켜짐' && !${covered}`;
      await load('');
      try {
        await run("document.getElementById('btheme').click(); document.querySelector('[data-name=c64]').click()");
        if (when === '꺼지는') { if (!(await until(on('c64'), 9000))) return '(레트로가 켜지지 않음)'; await run(act); }
        if (!(await until(covered, 9000))) return '(시험이 걸리지 않음)';
        await run("document.querySelector('[data-name=winui]').click()");
        if (!(await until(on('winui'), 9000))) return '고른 것이 버려짐';
      } finally { await run("localStorage.removeItem('pz-theme')"); }
    }])),
    // 휴대폰은 굴릴 때 주소창과 아래 막대가 접히고 펴지며 창의 높이가 바뀐다. 두 높이(100svh, 100lvh)는 흉내로는 창의 높이와 함께 흔들리므로 767px과 823px로 못박는다
    ...['material', 'winui', 'crayon', 'aero', 'c64'].map((name) => /** @type {[string, () => Promise<string | void>]} */ ([`테마(${name})에서 휴대폰의 막대가 접히고 펴짐: 화면을 비우지 않고, 창과 판의 크기가 그대로고, ${name === 'c64' ? '손가락으로 굴려도 막대가 움직이지 않는다' : '단추 줄이 막대와 함께 움직인다'}`, async () => {
      const LOW = 767, TALL = 823, high = (h) => send('Emulation.setDeviceMetricsOverride', { width: 412, height: h, deviceScaleFactor: 1.75, mobile: true }).then(() => send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: h - LOW }));
      try {
        await high(LOW); await run(`localStorage.setItem('pz-theme', '${name}')`);
        await load('', `const s = new CSSStyleSheet(); s.replaceSync('.themepage, .themeglass, .themelid { height: ${TALL}px !important } i[style*=lvh] { height: ${TALL}px !important } .c64low { height: ${LOW}px !important }'); document.adoptedStyleSheets = [s];
          T.wiped = 0; T.cancels = 0; addEventListener('pointercancel', () => { T.cancels++; }, true);
          for (const k of ['width', 'height']) { const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, k); Object.defineProperty(HTMLCanvasElement.prototype, k, { ...d, set(v) { if (this.isConnected) T.wiped++; d.set.call(this, v); } }); }`);
        if (!(await until(`document.documentElement.classList.contains('${name}') && ![...document.body.children].some((e) => e.style.zIndex === '99')`, 9000))) return '(테마가 켜지지 않음)';
        await wait(400); await run('scrollTo(0, 300); T.wiped = 0');
        for (const h of [TALL, LOW, TALL, LOW]) { await high(h); await wait(120); }
        const wiped = await run('T.wiped'); if (wiped) return `막대가 네 번 바뀌는 동안 캔버스를 ${wiped}번 비움`;
        if (name === 'c64') {
        const from = await run('scrollY'), x = 200; await touch('touchStart', [[x, 600]]);
        for (let y = 580; y >= 400; y -= 20) { await touch('touchMove', [[x, y]]); await wait(16); }
        await touch('touchEnd', []); await wait(80); const mid = await run('scrollY'); await wait(1500); const end = await run('scrollY');
        if (await run('T.cancels')) return '브라우저가 굴림 (막대가 접힘)';
        if (mid - from < 140 || end <= mid) return `손가락을 따라가지 않음: ${from} → ${mid} → ${end}`;
        if (await run("document.documentElement.classList.contains('playing')")) return '굴리던 손가락이 카드를 눌렀음';
        }
        await run("document.getElementById('btheme').click()"); await wait(700);
        const box = () => run("(() => { const q = document.getElementById('themedlg').getBoundingClientRect(); return [q.width, q.height].map(Math.round).join('×'); })()"), a = await box();
        await high(TALL); await wait(300); const b2 = await box(); if (a !== b2) return `테마 창의 크기가 바뀜: ${a} → ${b2}`;
        await high(LOW); await run("document.getElementById('themedlg').close(); location.hash = 'chess/hard/1'"); await ready(); await wait(700);
        const size = () => run("Math.round(document.querySelector('#board > svg').getBoundingClientRect().width)"), c = await size();
        await high(TALL); await wait(300); const d = await size(); if (c !== d) return `판의 크기가 바뀜: ${c} → ${d}`;
        if (name !== 'c64') { // 움직이는 동안 innerHeight는 그대로고 visualViewport의 높이만 장면마다 바뀐다
          await high(LOW); await wait(400); await run("Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true, get: () => T.live }); 0");
          const foot = (h) => run(`(async () => { T.live = ${h}; visualViewport.dispatchEvent(new Event('resize')); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return ${h} - document.getElementById('bcheck').getBoundingClientRect().bottom; })()`), gap = await foot(LOW);
          for (let h = LOW; h <= TALL; h += 8) { const now = await foot(h); if (Math.abs(now - gap) > 1) return `막대가 ${h}px까지 움직였을 때 단추 줄이 ${Math.round(now - gap)}px 어긋남`; }
          if (await run('T.wiped') > 0) return '막대를 따라가며 캔버스를 비움';
        }
      } finally { await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true }); await send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: 0 }); }
    }])),
    ...['winui', 'crayon', 'c64'].flatMap((name) => /** @type {[string, () => Promise<string | void>][]} */ ([
      ['오류가 남', "f.call(this, ...a); if (T.arm && document.documentElement.matches('.themed, .c64') && ++T.n > 3) { T.arm = false; throw new Error('일부러'); }"],
      ['그래픽 연결이 끊김', "f.call(this, ...a); if (T.arm && document.documentElement.matches('.themed, .c64') && ++T.n > 3) { T.arm = false; this.getExtension('WEBGL_lose_context').loseContext(); }"],
    ]).map(([what, js]) => /** @type {[string, () => Promise<string | void>]} */ ([`테마(${name})를 켜는 도중 ${what}: 기본 화면이 그대로 남는다`, async () => {
      await load('');
      const shape = `(() => { const names = (e) => [...e.children].filter((x) => !/^(SCRIPT|LINK)$/.test(x.tagName) && x.id !== 'toast').map((x) => x.tagName + '#' + x.id + '.' + [...x.classList].filter((c) => c !== 'folded')); return JSON.stringify([document.documentElement.className, names(document.body), names(document.getElementById('play')), !!document.getElementById('toast').popover, [...document.querySelectorAll('.cards > li')].filter((e) => e.style.contentVisibility).length]); })()`;
      await run("document.getElementById('btheme').click(); document.getElementById('themedlg').close()");
      await wait(300);
      const was = await run(shape);
      await run(`T.n = 0; T.arm = true; { const P = WebGL2RenderingContext.prototype; for (const k of ['bindTexture', 'useProgram']) { const f = P[k]; P[k] = function (...a) { ${js} }; } } document.querySelector('[data-name=${name}]').click()`);
      await until("!T.arm", 9000);
      const armed = await run('T.arm');
      await until("![...document.body.children].some((e) => e.style.zIndex === '99') && !/(받|켜)는 중/.test(document.getElementById('themes').textContent)", 6000);
      await wait(600);
      const now = await run(shape);
      await run('T.errors.length = 0');
      if (armed) return '(시험이 걸리지 않음)';
      if (now !== was) return `화면이 달라짐\n    전 ${was}\n    뒤 ${now}`;
      await run("location.hash = 'queens/easy/1'");
      if (!(await until("!T.busy() && document.querySelector('#board > svg')?.getBoundingClientRect().width > 50", 5000))) return '그 뒤로 퍼즐이 열리지 않음';
    }]))),
  ];

  for (const [name, f] of CASES) {
    if (only.length && !only.some((s) => name.includes(s))) continue;
    await clear();
    let said;
    try { said = await f(); } catch (e) { said = '검사 오류: ' + e.message; }
    if (!said) { const errors = await run('window.T ? T.errors : []'); if (errors.length) said = '오류: ' + errors.join(' / '); }
    console.log(`${said ? '✗' : '✓'} ${name}${said ? '\n    ' + said : ''}`);
    if (said) bad.push(name);
  }
  await b.close();
  console.log(bad.length ? `\n문제 ${bad.length}개` : '\n문제 없음');
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
