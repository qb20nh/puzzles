// 화면이 내는 빛의 양: 목록, 판, 창을 밝은 화면과 어두운 화면으로 찍어 화소의 휘도(0 검정 ~ 100 흰색)를 평균 낸다.
// 어두운 화면은 같은 화면의 밝은 것보다 어두워야 하고, DARK를 넘지 않아야 한다. 색 하나하나의 대비는 tests/contrast.js가 본다
// 실행: bun tests/glow.js [테마,…]   (기본은 '-', 모두 보면 1분쯤)
const fs = require('fs'), path = require('path'), { open, wait } = require('./browser.js'), server = require('./serve.js');
const DARK = 13; // 어두운 화면의 평균 휘도(%) 상한. 재면 3~12이고 가장 밝은 것은 파란 바탕의 레트로다
const all = ['-', ...fs.readdirSync(path.join(__dirname, '../js/theme')).filter((f) => f.endsWith('.css') && f !== 'theme.css').map((f) => f.slice(0, -4))];
const names = process.argv[2] ? process.argv[2].split(',') : all, SCREENS = [['목록', ''], ['구역 판', '#queens/easy/1'], ['숫자 판', '#kakuro/easy/1'], ['번호 창', '']];

(async () => {
  await new Promise((r) => { server.listen(0, () => r(undefined)); });
  const HOME = `http://localhost:${/** @type {import('net').AddressInfo} */ (server.address()).port}/`, b = await open(), { send, run } = b;
  let bad = 0;
  try {
    await send('Emulation.setDeviceMetricsOverride', { width: 412, height: 823, deviceScaleFactor: 1, mobile: true });
    const mode = (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    // 화소마다 sRGB를 풀어 휘도를 낸다. 화면과 같은 페이지에서 풀면 그림이 섞이므로 따로 띄운 빈 페이지가 아니라 화면 밖 캔버스를 쓴다
    const measure = `async (d) => { const bytes = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), i = await createImageBitmap(new Blob([bytes], { type: 'image/png' })), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); const p = c.getImageData(0, 0, i.width, i.height).data, f = Array.from({ length: 256 }, (_, v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); let s = 0; for (let k = 0; k < p.length; k += 4) s += .2126 * f[p[k]] + .7152 * f[p[k + 1]] + .0722 * f[p[k + 2]]; return s * 400 / p.length; }`;
    for (const name of names) {
      const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.clear(); for (const p of ['queens', 'kakuro']) localStorage.setItem('pz-rules-' + p, '1'); ${name === '-' ? '' : `localStorage.setItem('pz-theme', '${name}'); localStorage.setItem('pz-themes', '["${name}"]');`} } catch (e) {}` });
      for (const [title, hash] of SCREENS) {
        const got = [];
        if (title === '번호 창') await run(`document.getElementById('bstage').click()`);
        else await send('Page.navigate', { url: `${HOME}?${name}${title.length}${hash.length}${hash}` });
        for (const m of ['light', 'dark']) {
          await mode(m);
          const ready = `document.documentElement?.classList.contains('routed') && !document.getElementById('board').hasAttribute('aria-busy') && ![...document.body.children].some((e) => e.style.zIndex === '99')` + (name === '-' ? '' : ` && document.documentElement.classList.contains('${name}')`);
          for (let i = 0; !(await run(ready).catch(() => false)); i++) { if (i > 200) throw new Error(`열리지 않음: ${name} ${title}`); await wait(50); }
          await wait(m === 'light' ? 900 : 700); // 색이 바뀌는 움직임이 끝날 때까지
          got.push(await run(`(${measure})('${(await send('Page.captureScreenshot', { format: 'png' })).data}')`));
        }
        const [light, dark] = got, ok = dark < light && dark <= DARK;
        if (!ok) bad++;
        console.log(`${ok ? '✓' : '✗'} ${(name === '-' ? '기본' : name).padEnd(9)} ${title}: 밝은 화면 ${light.toFixed(1)}, 어두운 화면 ${dark.toFixed(1)} (밝은 것보다 어둡고 ${DARK} 아래여야 함)`);
      }
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    }
  } finally { await b.close(); server.close(); }
  console.log(bad ? `문제 ${bad}개` : '문제 없음');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
