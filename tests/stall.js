// 느린 휴대폰에서 화면이 한 번에 오래 멈추는 곳을 찾는다: bun tests/stall.js [테마,…|all] [퍼즐]
//   테마 자리에 -를 적으면 기본 화면. 개발 서버(bun run dev)가 떠 있어야 하고, PC를 가만히 두고 잰다
//   모든 화면을 처음 여는 때를 본다: 글자와 그림을 처음 그릴 때가 가장 오래 걸리기 때문이다
//   스크립트·배치·그리기가 붙잡는 시간만 잰다. 막 깐 크롬이 그래픽 장치를 처음 준비하는 시간(0.5초쯤, 기기마다 한 번)은 어느 사이트에서나 들고, 여기에는 잡히지 않는다
const { open, wait } = require('./browser.js');

const SLOW = 3.4; // 이 PC보다 몇 배 느린 휴대폰으로 볼지 (저사양 휴대폰 기준)
const LIMIT = 100; // 한 번에 멈춰도 되는 시간(ms)
const FIRST = 150; // 테마를 켠 채 처음 열 때만: 글꼴을 처음 쓰는 글 한 마디, 화면에서 그래픽 장치 열기는 브라우저의 호출 하나라 나눌 수 없다
const FRESH = 5; // 새 브라우저에서 테마를 골라 켜 보는 번수. 그래픽 쪽과 때가 겹칠 때만 멈추므로 여러 번 본다
const NAMES = ['-', 'glass', 'material', 'winui', 'c64', 'crayon', 'aero'];
const [which = 'all', puzzle = 'queens'] = process.argv.slice(2), HOME = process.env.HOME_URL || 'http://localhost:8093/';
const names = which === 'all' ? NAMES : which.split(',');
if (names.some((n) => !NAMES.includes(n))) { console.error('그런 테마가 없습니다: ' + which); process.exit(1); }

const STEPS = [
  ['퍼즐 들어가기', `location.hash = '${puzzle}/hard/1'`],
  ['규칙 창', "document.getElementById('brules').click()"],
  ['창 닫기', "document.querySelector('dialog[open] button[value], dialog[open] .btn')?.click()"],
  ['번호 창', "document.getElementById('bstage').click()"],
  ['번호 고르기', "document.querySelector('#stagegrid button')?.click()"],
  ['확인', "document.getElementById('bcheck').click()"],
  ['목록으로', "location.hash = ''"],
  ['굴리기', 'scrollTo(0, 99999)'],
  ['만든 사람들', "location.hash = 'credits'"],
  ['뒤로', 'history.back()'],
  ['테마 창', "document.getElementById('btheme').click()"],
];

(async () => {
  const problems = [];
  for (const name of names) {
    let over = await once(name), again = over.length ? await once(name) : []; // 한 번은 PC의 다른 일 때문일 수 있다: 두 번 다 넘은 것만 문제로 친다
    over = over.filter(([step]) => again.some(([s]) => s === step));
    for (const [step, ms] of over) problems.push(`${name === '-' ? '기본' : name} ${step}: ${ms}ms`);
    if (name !== '-') { const ms = await pick(name); if (ms > LIMIT) problems.push(`${name} 골라서 켜기: ${ms}ms`); }
  }
  console.log(problems.length ? `\n오래 멈춤 ${problems.length}곳\n  ` + problems.join('\n  ') : '\n문제 없음');
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

/** 새 브라우저의 테마 창에서 골라 켤 때 가장 오래 멈춘 시간. 화면이 WebGL을 열며 그래픽 쪽의 일이 끝나기를 기다리는 것을 본다: 그래픽 쪽은 늦출 수 없으므로 이 PC의 빠르기 그대로 재고, 드물게 겹치므로 한 번이라도 넘으면 문제로 친다 @param {string} name */
async function pick(name) {
  const all = [];
  for (let k = 0; k < FRESH; k++) {
    const b = await open(), { send, run } = b;
    try {
      await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] });
      await send('Page.navigate', { url: HOME });
      await wait(1500);
      await run("window.long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push([e.startTime, e.duration]); }).observe({ type: 'longtask' }); document.getElementById('btheme').click()");
      await wait(400);
      all.push(await run(`(async () => {
        const b = document.querySelector('.themeopt[data-name=${name}]'), from = performance.now(); b.click();
        while (b.querySelector('.themestate').textContent !== '켜짐') { if (performance.now() - from > 15000) throw new Error('켜지지 않음: ${name}'); await new Promise((r) => setTimeout(r, 20)); }
        await new Promise((r) => setTimeout(r, 300));
        return Math.round(Math.max(0, ...long.filter(([at]) => at >= from).map(([, ms]) => ms)));
      })()`));
    } finally { await b.close(); }
  }
  const most = Math.max(...all);
  console.log(`${most > LIMIT ? '✗' : '✓'} 새 브라우저에서 골라서 켜기 ${FRESH}번  ${all.map((ms) => ms || '50 아래').join(' · ')}ms`);
  return most;
}

/** 처음부터 끝까지 한 번. 넘은 것을 [동작, ms]로 돌려준다 @param {string} name */
async function once(name) {
  const b = await open(), { send, run } = b, over = [];
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1.75, mobile: true });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }] });
    await send('Page.navigate', { url: HOME });
    await wait(1500);
    // 설정값과 실제 배율이 크게 다르므로 재면서 맞춘다
    const bench = `(() => { const all = []; for (let k = 0; k < 7; k++) { const t = performance.now(), box = document.createElement('div'); box.style.cssText = 'position:fixed;contain:strict;width:300px;height:100px;visibility:hidden'; for (let i = 0; i < 300; i++) { const p = document.createElement('p'); p.textContent = '가나다 라마 ' + i + ' ' + Math.random(); box.append(p); } document.body.append(box); void box.offsetHeight; all.push(performance.now() - t); box.remove(); } return all.sort((x, y) => x - y)[3]; })()`;
    const base = await run(bench); let lo = 1, hi = 2.5, got = 0;
    for (let i = 0; i < 6 && Math.abs(got - SLOW) > .5; i++) { const rate = (lo + hi) / 2; await send('Emulation.setCPUThrottlingRate', { rate }); got = await run(bench) / base; if (got > SLOW) hi = rate; else lo = rate; }
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('pz-rules-${puzzle}', '1'); ${name === '-' ? '' : `localStorage.setItem('pz-theme', '${name}'); localStorage.setItem('pz-themes', '["${name}"]');`} } catch (e) {}
      window.long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });` });
    await send('Page.navigate', { url: HOME + '?' + Date.now() });
    const ready = `document.documentElement?.classList.contains('routed') && !document.getElementById('board').hasAttribute('aria-busy') && ![...document.body.children].some((e) => e.style.zIndex === '99')` + (name === '-' ? '' : ` && document.documentElement.classList.contains('${name}')`);
    const calm = async () => { for (let i = 0; i < 300; i++) { if (await run(ready).catch(() => false)) return; await wait(50); } throw new Error('열리지 않음: ' + name); };
    console.log(`\n${name === '-' ? '기본' : name} (이 PC보다 ${got.toFixed(1)}배 느리게)`);
    const report = async (step) => {
      const ms = Math.round(await run('Math.max(0, ...long.splice(0))') * SLOW / got); // 늦추는 배율이 띄울 때마다 달라 기준 배율로 고쳐 센다
      const limit = step === '처음 열기' && name !== '-' ? FIRST : LIMIT;
      console.log(`${ms > limit ? '✗' : '✓'} ${step}  ${ms || '50 아래'}ms`);
      if (ms > limit) over.push([step, ms]);
    };
    await calm(); await wait(1200); await report('처음 열기');
    for (const [step, act] of STEPS) { await run(act); await wait(250); await calm(); await wait(600); await report(step); }
  } finally { await b.close(); }
  return over;
}
