// 그리고 찢는 화면(draw/)을 크롬으로 본다: bun tests/draw.js
// 그리기, 찢기, 되돌리기, 다시 열기, 글쇠로 하기, 느린 휴대폰에서 멈추지 않는지, 마구 만져도 오류가 없는지. 찢는 셈만 보려면 tests/tear.js
const { open, wait } = require('./browser.js'), server = require('./serve.js');
const SLOW = 3.4; // 컴퓨터를 이만큼 느리게 한다 (tests/monkey.js와 같은 기준)
let bad = 0; const say = (ok, what) => { if (!ok) bad++; console.log((ok ? '  맞음: ' : '  틀림: ') + what); };
(async () => {
  await new Promise((r) => { server.listen(0, () => r()); }); const url = `http://localhost:${/** @type {any} */ (server.address()).port}/draw/`, b = await open({ hang: 30000 }), W = 390, H = 780;
  await b.send('Runtime.enable'); b.on.set('Runtime.exceptionThrown', (p) => say(false, '오류 ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text))); b.on.set('Runtime.consoleAPICalled', (p) => { if (/warn|error/.test(p.type)) say(false, '경고 ' + p.args.map((a) => a.value || a.description).join(' ')); });
  await b.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true }); await b.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.slow = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) slow.push([Math.round(e.duration), Math.round(e.startTime)]); }).observe({ type: "longtask", buffered: true });' });
  const ready = async () => { for (let i = 0; i < 200; i++) { if (await b.run('!!document.querySelector("#desk.ready")')) { await wait(300); return; } await wait(100); } throw new Error('종이가 준비되지 않음: ' + await b.run('document.querySelector("#wait").textContent')); };
  const still = async (name) => { const s = await b.run('slow.splice(0)'), worst = Math.max(0, ...s.map((e) => e[0])); say(worst < 100, `${name}: 가장 긴 멈춤 ${worst}ms`); };
  await b.send('Page.navigate', { url }); await ready(); await still('여는 동안');
  const mouse = (type, x, y) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }), said = () => b.run('document.querySelector("#said").textContent'), pick = (n, v) => b.run(`document.querySelector('[name=${n}][value="${v}"]').click()`);
  const [top, foot] = await b.run('[document.querySelector("#head").offsetHeight, document.querySelector("#tools").offsetHeight]'), P = (u, v) => [W / 2 + (u - .5) * (W - 28), (H - foot + top) / 2 + (v - .5) * (H - foot - top - 40)];
  const drag = async (pts) => { await mouse('mousePressed', pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], c = pts[i], n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 16)); for (let k = 1; k <= n; k++) { await mouse('mouseMoved', a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n); await wait(8); } } const l = pts.at(-1); await mouse('mouseReleased', l[0], l[1]); };
  await b.run(`window.view = () => { const c = document.querySelector('#desk'), o = new OffscreenCanvas(130, 260), x = o.getContext('2d'); x.drawImage(c, 0, 0, 130, 260); return [...x.getImageData(0, 0, 130, 260).data]; }; window.apart = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n; }; 0`);
  const zig = (u0, v0, u1, v1, n) => Array.from({ length: n }, (_, i) => P(i % 2 ? u1 : u0, v0 + (v1 - v0) * i / n));

  console.log('그리기'); await b.run('window.a = view(); 0'); await pick('size', 20); await pick('crayon', 0); await drag(zig(.1, .1, .9, .35, 12)); await wait(200); const drew = await b.run('window.b = view(), apart(a, b)'); say(drew > 2000, `그은 자리가 칠해짐 (${drew}점)`); await still('긋는 동안');
  await b.run('document.querySelector("#undo").click()'); await wait(700); const back = await b.run('apart(a, view())'); say(back === 0, `되돌리면 흰 종이 (다른 점 ${back})`); await drag(zig(.1, .1, .9, .35, 12));
  await pick('tool', 'rub'); await drag([P(.1, .2), P(.9, .25)]); await wait(200); const rubbed = await b.run('apart(b, view())'); say(rubbed > 200, `긁은 자리가 벗겨짐 (${rubbed}점)`);

  console.log('찢기'); await still('긁는 동안'); await b.run('window.c = view(); 0'); await pick('tool', 'tear'); await drag([P(-.03, .5), P(.3, .55), P(.6, .5)]); await wait(600); say(/조금 찢어/.test(await said()), '가다가 멈추면 틈만 남음'); const slit = await b.run('apart(c, view())'); say(slit < 200, `틈을 두고 제자리로 돌아옴 (다른 점 ${slit})`);
  await drag([P(.6, .5), P(.8, .45), P(1.04, .5), P(.9, .75)]); await wait(1200); say(/조각 2개/.test(await said()), '틈에서 이어 찢어 두 조각: ' + await said()); await still('찢는 동안');
  await b.run('sessionStorage.d = JSON.stringify(view()); 0'); await b.send('Page.reload'); await wait(300); await ready();
  { const n = await b.run("(() => { const c = document.querySelector('#desk'), o = new OffscreenCanvas(130, 260), x = o.getContext('2d'); x.drawImage(c, 0, 0, 130, 260); const e = x.getImageData(0, 0, 130, 260).data; return JSON.parse(sessionStorage.d).filter((v, i) => Math.abs(v - e[i]) > 24).length; })()"); say(n < 300, `다시 열어도 그대로 (다른 값 ${n})`); } await still('저장한 그림을 여는 동안');

  console.log('글쇠'); await b.run('document.querySelector("#clear").click()'); await wait(900); await pick('tool', 'tear'); await b.run('document.querySelector("#desk").focus()');
  const key = (k, code, n = 1) => (async () => { for (let i = 0; i < n; i++) { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, ' ': 32 }[k] }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code }); await wait(16); } })();
  await key('ArrowLeft', 'ArrowLeft', 13); await key(' ', 'Space'); await key('ArrowRight', 'ArrowRight', 30); await key(' ', 'Space'); await wait(900); say(/찢어졌습니다\. 조각 2개/.test(await said()), '화살표와 스페이스로 찢음: ' + await said()); await still('글쇠로 찢는 동안');

  console.log('마구 만지기'); let s = 12345; const rnd = () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return (s >>> 0) / 4294967296; };
  const until = Date.now() + 25000; let n = 0; for (; Date.now() < until; n++) {
    const what = rnd(); if (what < .08) await b.run('document.querySelector("#undo").click()'); else if (what < .1) await b.run('document.querySelector("#clear").click()'); else if (what < .12) await b.run('document.querySelector("#black").click()');
    else { await pick('tool', ['draw', 'tear', 'tear', 'move', 'rub'][Math.floor(rnd() * 5)]); let p = P(rnd() * 1.2 - .1, rnd() * 1.2 - .1); const pts = [p]; for (let i = 0; i < 1 + rnd() * 5; i++) { p = [Math.min(W - 2, Math.max(2, p[0] + (rnd() - .5) * 300)), Math.min(H - foot - 2, Math.max(2, p[1] + (rnd() - .5) * 400))]; pts.push(p); } pts[0] = pts[0].map((v) => Math.max(2, v)); if (pts[0][1] < H - foot) await drag(pts); }
  }
  await still(`${n}번 만지는 동안`); say(await b.run('document.querySelector("#desk").getContext("webgl2").getError() === 0'), '그래픽 오류 없음'); say(await b.run('document.querySelector("#wait").hidden'), '끝까지 살아 있음');

  console.log('숨은 문'); await b.send('Emulation.setCPUThrottlingRate', { rate: 1 }); const home = url.replace('draw/', '');
  const enter = async (theme) => {
    await b.send('Page.navigate', { url: home }); await wait(500); await b.run(`localStorage.setItem('pz-theme', '${theme}'); 0`); await b.send('Page.reload'); await wait(1000);
    if (theme) for (let i = 0; i < 100 && !(await b.run(`document.documentElement.classList.contains('${theme}') && !!document.querySelector('.themeglass')`)); i++) await wait(100);
    await wait(1500);
  }, at = (css) => b.run(`(() => { const r = document.querySelector('${css}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`), where = () => b.run('location.pathname + location.hash');
  const hold = async (css, ms) => { const [x, y] = await at(css); await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y); await wait(ms); await mouse('mouseReleased', x, y); await wait(700); return where(); };
  await enter('crayon'); let went = await hold('.mark', 3000); say(!went.startsWith('/draw/'), '크레용에서 아이콘을 3초만 누르면 안 열림: ' + went);
  went = await hold('.mark', 5300); say(went === '/draw/', '사이트 아이콘을 5초 누르면 열림: ' + went);
  await enter('crayon'); went = await hold('.cardicon', 5300); say(went === '/draw/', '퍼즐 아이콘을 5초 누르면 열림: ' + went);
  await enter('crayon'); { const [x, y] = await at('.cardicon'), touch = (type, points) => b.send('Input.dispatchTouchEvent', { type, touchPoints: points }); await b.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await touch('touchStart', [{ x, y }]); await wait(5300); await touch('touchEnd', []); await wait(700); went = await where(); say(went === '/draw/', '손가락으로 눌러도 열림: ' + went); await b.send('Emulation.setTouchEmulationEnabled', { enabled: false }); }
  await enter('crayon'); await b.run('document.querySelector(".brand").focus()'); { const press = (type) => b.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); await press('keyDown'); await wait(5300); await press('keyUp'); await wait(700); went = await where(); say(went === '/draw/', '스페이스를 눌러도 열림: ' + went); }
  await enter(''); went = await hold('.mark', 5300); say(!went.startsWith('/draw/'), '테마가 없으면 안 열림: ' + went);
  await b.close(); server.close(); console.log(bad ? `문제 ${bad}개` : '모두 통과'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
