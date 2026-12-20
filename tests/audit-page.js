// 브라우저에서 돌리는 색 점검 (개발 도구 콘솔이나 자동화 도구로 이 파일 내용을 그대로 실행).
// CSP가 eval을 막으므로 페이지가 불러오지 않는다. tests/contrast.js가 정해 둔 색 쌍만 재는 것과 달리,
// 화면에 실제로 그려진 것을 잰다:
//  - 판: SVG를 계산된 스타일 그대로 큰 그림으로 다시 그려, 서로 맞닿은 두 색(번진 테두리 화소는 건너뜀)을 모두 모은다
//  - 화면: 글자색과 그 뒤 배경색, 단추·카드의 바탕과 그 바깥 바탕
// 모든 쌍을 보통 눈과 적색맹·녹색맹·청색맹(Machado 2009, 정도 1.0)으로 보고 가장 나쁜 APCA Lc와 ΔEok를 낸다.
// 쓰는 법: await PZaudit.board({ scale: 24 })  /  PZaudit.page()  /  await PZaudit.keys(200, seed)
(() => {
  const lin = (c) => Math.pow(c / 255, 2.4);
  const Y = ([r, g, b]) => 0.2126729 * lin(r) + 0.7151522 * lin(g) + 0.072175 * lin(b);
  function apca(txt, bg) {
    let yt = Y(txt), yb = Y(bg);
    const clamp = (y) => (y > 0.022 ? y : y + Math.pow(0.022 - y, 1.414));
    yt = clamp(yt); yb = clamp(yb);
    if (Math.abs(yb - yt) < 0.0005) return 0;
    if (yb > yt) { const s = (Math.pow(yb, 0.56) - Math.pow(yt, 0.57)) * 1.14; return s < 0.1 ? 0 : (s - 0.027) * 100; }
    const s = (Math.pow(yb, 0.65) - Math.pow(yt, 0.62)) * 1.14;
    return s > -0.1 ? 0 : (s + 0.027) * 100;
  }
  const srgb = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const unsrgb = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
  const CVD = [null,
    [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
    [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]]];
  const NAMES = ['보통', '적색약', '녹색약', '청색약'];
  const sim = (c, m) => { if (!m) return c; const v = c.map(srgb); return m.map((r) => unsrgb(Math.min(1, Math.max(0, r[0] * v[0] + r[1] * v[1] + r[2] * v[2])))); };
  const oklab = (c) => {
    const [r, g, b] = c.map(srgb);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const dE = (a, b) => { const x = oklab(a), y = oklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  // 보통 눈과 세 가지 색약 가운데 가장 나쁜 값
  const measure = (a, b) => {
    let lc = Infinity, de = Infinity, worst = '';
    CVD.forEach((m, i) => { const x = sim(a, m), y = sim(b, m), l = Math.abs(apca(x, y)), d = dE(x, y); if (l < lc) { lc = l; worst = NAMES[i]; } de = Math.min(de, d); });
    return { lc: +lc.toFixed(1), de: +de.toFixed(3), worst };
  };
  const hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  // 계산된 색 문자열을 [r,g,b,a]로 (캔버스에 칠해 읽으면 color()·oklch()도 sRGB로 바뀐다)
  const cx1 = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (str) => { cx1.clearRect(0, 0, 1, 1); cx1.fillStyle = '#000'; cx1.fillStyle = str; cx1.fillRect(0, 0, 1, 1); const d = cx1.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (c, bg) => c.slice(0, 3).map((x, i) => x * c[3] + bg[i] * (1 - c[3]));

  const PROPS = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'fill-opacity', 'opacity', 'stroke-linecap', 'stroke-linejoin',
    'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'paint-order', 'visibility', 'display', 'filter', 'transform', 'transform-origin', 'transform-box', 'letter-spacing'];
  // 판 SVG를 계산된 스타일을 박아 넣은 그림으로 만들어 scale배로 그린다
  async function render(svg, scale) {
    const clone = svg.cloneNode(true);
    const a = [svg, ...svg.querySelectorAll('*')], b = [clone, ...clone.querySelectorAll('*')];
    a.forEach((el, i) => {
      const cs = getComputedStyle(el), st = PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';');
      b[i].setAttribute('style', st);
      b[i].removeAttribute('class');
    });
    const vb = svg.viewBox.baseVal, W = Math.round(vb.width * scale), H = Math.round(vb.height * scale);
    clone.setAttribute('width', W); clone.setAttribute('height', H);
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    const img = new Image(); img.src = url; await img.decode();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    // 판 뒤 바탕: 바탕색이 있는 가장 가까운 조상
    let e = svg, bg = 'transparent';
    while (e && (bg = getComputedStyle(e).backgroundColor) && rgba(bg)[3] === 0) e = e.parentElement;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, W, H);
  }
  // 맞닿은 두 색: 둘레 8칸이 모두 같은 색인 '평평한' 화소에서 오른쪽·아래로 몇 칸 가며 다른 평평한 색을 찾는다 (사이의 번진 화소는 건너뜀)
  function pairs(im, reach = 6) {
    const { data: d, width: W, height: H } = im, key = new Int32Array(W * H), flat = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) key[i] = (d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, k = key[i];
      flat[i] = key[i - 1] === k && key[i + 1] === k && key[i - W] === k && key[i + W] === k && key[i - W - 1] === k && key[i - W + 1] === k && key[i + W - 1] === k && key[i + W + 1] === k ? 1 : 0;
    }
    const out = new Map();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!flat[i]) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) for (let s = 1; s <= reach; s++) {
        const xx = x + dx * s, yy = y + dy * s;
        if (xx >= W || yy >= H) break;
        const j = yy * W + xx;
        if (!flat[j]) continue;
        if (key[j] !== key[i]) { const a = Math.min(key[i], key[j]), b = Math.max(key[i], key[j]), k = a + ',' + b; out.set(k, (out.get(k) || 0) + 1); }
        break;
      }
    }
    const rgb = (k) => [(k >> 16) & 255, (k >> 8) & 255, k & 255];
    return [...out].map(([k, n]) => { const [a, b] = k.split(',').map(Number); return { a: rgb(a), b: rgb(b), n }; });
  }
  async function board({ scale = 24, min = 30, minCount = 40 } = {}) {
    const svg = document.querySelector('main svg');
    if (!svg) return { error: '판 없음' };
    const im = await render(svg, scale);
    return pairs(im).filter((p) => p.n >= minCount).map((p) => ({ a: hex(p.a), b: hex(p.b), n: p.n, ...measure(p.a, p.b) }))
      .filter((p) => p.lc < min).sort((x, y) => x.lc - y.lc);
  }
  // 화면(판 밖): 글자색 / 뒤 바탕, 단추·카드·칩 바탕 / 바깥 바탕, 테두리 / 바깥 바탕
  function page({ min = 45 } = {}) {
    const bgOf = (el) => { let e = el.parentElement, c = [255, 255, 255]; const stack = []; while (e) { const x = rgba(getComputedStyle(e).backgroundColor); if (x[3] > 0) stack.push(x); if (x[3] === 1) break; e = e.parentElement; } for (let i = stack.length - 1; i >= 0; i--) c = stack[i][3] === 1 ? stack[i].slice(0, 3) : over(stack[i], c); return c; };
    const own = (el) => { const x = rgba(getComputedStyle(el).backgroundColor); return x[3] > 0 ? over(x, bgOf(el)) : bgOf(el); };
    const out = [];
    const vis = (el) => { const r = el.getClientRects(); const cs = getComputedStyle(el); return r.length && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.5; };
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg') || !vis(el)) continue;
      const cs = getComputedStyle(el);
      const text = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (text) { const fg = over(rgba(cs.color), own(el)), bg = own(el); out.push({ what: '글자', el, fg, bg, px: parseFloat(cs.fontSize), w: +cs.fontWeight }); }
      const b = rgba(cs.backgroundColor);
      if (b[3] > 0) out.push({ what: '바탕/바깥', el, fg: over(b, bgOf(el)), bg: bgOf(el) });
      if (parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') out.push({ what: '테두리/바깥', el, fg: over(rgba(cs.borderTopColor), bgOf(el)), bg: bgOf(el) });
    }
    return out.map((p) => ({ what: p.what, sel: p.el.tagName.toLowerCase() + (p.el.id ? '#' + p.el.id : '') + (p.el.classList.length ? '.' + [...p.el.classList].join('.') : ''), text: (p.el.textContent || '').trim().slice(0, 20), fg: hex(p.fg), bg: hex(p.bg), px: p.px, w: p.w, ...measure(p.fg, p.bg) }))
      .filter((p) => p.fg !== p.bg && p.lc < min);
  }
  // 아무 키나 눌러 판을 여러 상태로 만든다 (화살표·Enter·Space·숫자·Shift+화살표·Backspace). seed가 같으면 같은 순서
  async function keys(n = 120, seed = 1) {
    const el = document.querySelector('main .board, main svg'); el.focus();
    let s = seed; const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const K = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', '1', '2', '3', '4', '5', 'x', 'Backspace'];
    for (let i = 0; i < n; i++) {
      const k = K[Math.floor(r() * K.length)], shift = r() < 0.2 && k.startsWith('Arrow');
      const o = { key: k, code: k === ' ' ? 'Space' : k, shiftKey: shift, bubbles: true, cancelable: true };
      document.activeElement.dispatchEvent(new KeyboardEvent('keydown', o));
      if (shift && r() < 0.5) document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
      document.activeElement.dispatchEvent(new KeyboardEvent('keyup', o));
    }
    await new Promise((res) => setTimeout(res, 50));
  }
  window.PZaudit = { board, page, keys, measure, render, pairs };
  return 'PZaudit 준비';
})();
