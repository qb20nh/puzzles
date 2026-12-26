// bun tests/contrast.js [--ref 커밋] [--md] [--diff 커밋]
// 글자·배경과 뜻이 있는 그림·배경 색 쌍의 명도 대비를 잽니다.
//  - APCA Lc (WCAG 3 초안, 0.0.98G-4g 상수): 글자 크기·굵기별 권장값(Bronze Simple Mode)을 넘는지
//  - WCAG 2 대비율: 한국형 웹 콘텐츠 접근성 지침(KWCAG) 2.2 5.4.3의 4.5:1(큰 글자 3:1), 그림은 3:1
// 색은 style.css에서 그대로 읽습니다 (--ref를 주면 그 커밋의 파일에서). 퍼즐 파일의 색 목록도 style.css의 색 이름을 쓴다.
// 밝은 화면과 어두운 화면(@media (prefers-color-scheme: dark))을 따로 한 번씩 잽니다.
// 글자 크기는 375px 휴대폰 화면, 가장 큰 판에서 잰 가장 작은 크기(px)입니다.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

// ---------- APCA 0.0.98G-4g ----------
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
// ---------- WCAG 2 ----------
const srgb = (c) => { c /= 255; return Math.abs(c) <= 0.04045 ? c / 12.92 : Math.sign(c) * Math.pow((Math.abs(c) + 0.055) / 1.055, 2.4); }; // 섞는 도중에는 sRGB를 벗어난 값(음수)도 온다
const L = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// ---------- 색약 (Machado 2009, 정도 1.0: 적색맹·녹색맹·청색맹) ----------
// 선형 sRGB에 행렬을 곱한다. 모든 쌍을 보통 눈과 세 가지 색약으로 보고 가장 나쁜 값을 쓴다
const CVD = {
  '': null,
  적색약: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  녹색약: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  청색약: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const unsrgb = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
const sim = (c, m) => {
  if (!m) return c;
  const v = c.slice(0, 3).map(srgb);
  return m.map((row) => unsrgb(Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2]))));
};
// OKLab 거리 (ΔEok). 보통 눈이 나란히 놓고 겨우 가르는 차이(JND)가 약 0.02
const oklab = (c) => {
  const [r, g, b] = c.slice(0, 3).map(srgb);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const dE = (a, b) => { const x = oklab(a), y = oklab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
// 그림(맞닿는 색)의 ΔEok 하한: JND의 몇 배. 글자는 밝기 대비(Lc)만 본다
const DE_MIN = { fine: 0.15, solid: 0.1, decor: 0.05 };

// ---------- 색 읽기 ----------
// style.css가 쓰는 꼴을 읽는다: #hex, rgb()/rgba(), transparent, oklch(L C H), color-mix(in oklab, A p%, B),
// calc(수 ± 수), var(--이름). get(이름)은 var()의 값(문자열)을 준다. 결과는 [r, g, b, a] (0–255, a는 0–1)
const split = (str, sep) => { // 괄호 밖의 sep로 나눈다
  const out = []; let d = 0, cur = '';
  for (const ch of str) { if (ch === '(') d++; if (ch === ')') d--; if (!d && sep.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; } else cur += ch; }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
const toGam = (c) => 255 * (Math.abs(c) <= 0.0031308 ? 12.92 * c : Math.sign(c) * (1.055 * Math.pow(Math.abs(c), 1 / 2.4) - 0.055));
const clip = (c) => c.map((v, i) => (i < 3 ? Math.min(255, Math.max(0, v)) : v));
const oklch = (L, C, H) => { const h = (H * Math.PI) / 180; return unlab(L, C * Math.cos(h), C * Math.sin(h)); };
/** OKLab → [r, g, b] (0–255). sRGB를 벗어난 값도 그대로 둔다: 브라우저는 다 섞은 뒤에야 자른다 (parseColor) */
function unlab(Lk, A, B) {
  const l = (Lk + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (Lk - 0.1055613458 * A - 0.0638541728 * B) ** 3, q = (Lk - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * q].map(toGam);
}
const parseColor = (str, get) => clip(mixed(str, get));
function mixed(str, get = () => undefined) {
  const val = (x) => { // var()·calc()를 풀어 문자열로
    x = x.trim();
    const v = /^var\((--[\w-]+)\)$/.exec(x);
    if (v) { const g = get(v[1]); if (g === undefined) throw new Error('정하지 않은 색 이름: ' + v[1]); return val(g); }
    const c = /^calc\((.*)\)$/.exec(x);
    if (c) { const p = split(c[1], /\s/); let n = num(p[0]); for (let i = 1; i < p.length; i += 2) n += (p[i] === '-' ? -1 : 1) * num(p[i + 1]); return String(n); }
    return x;
  };
  const num = (x) => parseFloat(val(x));
  str = val(str);
  let m = /^#([0-9a-f]{3,8})$/i.exec(str);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  if (str === 'transparent') return [0, 0, 0, 0];
  if (str === 'white') return [255, 255, 255, 1];
  if (str === 'black') return [0, 0, 0, 1];
  m = /^(rgba?|oklch|color-mix)\((.*)\)$/s.exec(str);
  if (!m) throw new Error('색을 읽지 못함: ' + str);
  if (m[1] === 'color-mix') {
    const [space, x, y] = split(m[2], /,/);
    if (space !== 'in oklab') throw new Error('oklab으로만 섞는다: ' + str);
    const part = (p) => { const w = split(p, /\s/); return w.length > 1 ? [mixed(w[0], get), num(w[1]) / 100] : [mixed(w[0], get), null]; };
    let [ca, pa] = part(x), [cb, pb] = part(y);
    if (pa === null) pa = pb === null ? 0.5 : 1 - pb;
    if (pb === null) pb = 1 - pa;
    // 알파를 곱해 섞고 (CSS Color 5) 다시 나눈다
    const al = ca[3] * pa + cb[3] * pb;
    if (!al) return [0, 0, 0, 0];
    const la = oklab(ca), lb = oklab(cb), [L, A, B] = [0, 1, 2].map((i) => (la[i] * ca[3] * pa + lb[i] * cb[3] * pb) / al);
    return [...unlab(L, A, B), al];
  }
  const p = split(m[2].replace(/\//g, ' / '), /[\s,]/).filter((x) => x !== '/');
  if (m[1] === 'oklch') return [...oklch(num(p[0]), num(p[1]), num(p[2])), p[3] === undefined ? 1 : num(p[3])];
  return [num(p[0]), num(p[1]), num(p[2]), p[3] === undefined ? 1 : num(p[3])];
}
// 반투명 색을 배경 위에 겹친다
const over = (c, bg) => { const a = c[3] === undefined ? 1 : c[3]; return [0, 1, 2].map((i) => Math.round(c[i] * a + bg[i] * (1 - a))); };

const ref = arg('--ref');
const read = (rel, at = ref) => {
  const text = at ? execFileSync('git', ['show', `${at}:${rel}`], { cwd: root, encoding: 'utf8' }) : fs.readFileSync(path.join(root, rel), 'utf8');
  return rel.endsWith('.css') ? text.replace(/@layer [\w, ]+;/g, '').replace(/:where\(\.board\) |:where\(dialog\)/g, '') : text; // 규칙은 한정하는 말을 뺀 이름으로 찾는다. 레이어의 차례는 파일에 적은 차례와 같다
};

// 어두운 화면 덩어리(@media (prefers-color-scheme: dark) { … })를 떼어 낸다: 밝은 화면은 그것 없이,
// 어두운 화면은 그것을 뒤에 붙여 (같은 이름의 값을 덮어써서) 잰다
function splitDark(css) {
  let dark = '';
  for (let i; (i = css.search(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/)) >= 0;) { // 레이어마다 하나씩 있다
    let k = css.indexOf('{', i) + 1, depth = 1;
    for (; depth && k < css.length; k++) depth += css[k] === '{' ? 1 : css[k] === '}' ? -1 : 0;
    dark += css.slice(css.indexOf('{', i) + 1, k - 1);
    css = css.slice(0, i) + css.slice(k);
  }
  return [css, dark];
}
// 테마(js/theme/<이름>.css)는 기본 규칙과 theme.css 위에 덮어쓴다. .themed와 .<이름> 아래의 규칙을 기본 규칙과 같은 이름으로 바꾸고 :is(…)를 풀어 뒤에 붙인다
function themeCss(name) {
  const plain = (sel) => { // :is(a, b)c → a c, b c
    const i = sel.indexOf(':is(');
    if (i < 0) return [sel];
    let k = i + 4, depth = 1;
    for (; depth; k++) depth += sel[k] === '(' ? 1 : sel[k] === ')' ? -1 : 0;
    return split(sel.slice(i + 4, k - 1), /,/).flatMap((x) => plain(sel.slice(0, i) + x + sel.slice(k)));
  };
  return ['theme', name].map((f) => read('js/theme/' + f + '.css', null)).join('\n').replace(/@font-face[^}]*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}@]+)\{([^{}]*)\}/g, (_, sel, decl) =>
    split(sel, /,/).flatMap(plain).map((x) => x.trim().replace(/^:root\.c64 (dialog )?/, '').replace(/^:root\.(themed|glass|material|winui|c64|crayon|aero)/, ':root').replace(/^\.(themed|glass|material|winui|c64|crayon|aero) (dialog |#stagedlg |\.tray |\.choose |:root )*/, '')).join(', ') + ' {' + decl + '}');
}
/** theme: 테마 이름, own: 테마가 <html>에 적는 변수 */
function load(at, dark = false, theme = '', own = {}) {
  const glass = theme === 'glass';
  const [light, darkCss] = splitDark(read('style.css', at).replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@media \(forced-colors: active\) \{(?:[^{}]*\{[^{}]*\})*\s*\}/, '')); // 고대비 모드의 색은 사용자가 고른다
  const [own1, own2] = theme ? splitDark(themeCss(theme)) : ['', ''];
  const css = dark ? light + darkCss + own1 + own2 : light + own1; // 테마의 :root.<이름>은 기본의 어두운 화면 :root보다 세다
  const { LIMITS, TINT } = glass ? glassNumbers() : { LIMITS: null, TINT: 0 }, limit = glass && LIMITS[dark ? 'dark' : 'light'];
  const vars = {}, rules = new Map();
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    for (const sel of m[1].split(',').map((x) => x.trim().replace(/\s+/g, ' '))) {
      if (sel === ':root') for (const k in decl) if (k.startsWith('--')) vars[k] = decl[k];
      rules.set(sel, { ...(rules.get(sel) || {}), ...decl });
    }
  }
  Object.assign(vars, own);
  const resolve = (v) => v.replace(/var\((--[\w-]+)\)/g, (_, k) => resolve(vars[k]));
  // ctx: 그 칸에만 정한 이름 (퍼즐 파일이 style로 주는 --c 따위)
  const col = (str, ctx = {}) => { const c = parseColor(str, (k) => ctx[k] ?? vars[k]); return theme === 'c64' && c[3] === 1 ? [...shown(c, dark), 1] : c; }; // 코모도어 64는 화면마다의 열여섯 색 가운데 가장 가까운 것으로 보인다
  const cssv = (sel, prop, inherit, ctx) => {
    const r = rules.get(sel);
    if (r && !r[prop] && r['--f'] && (prop === 'fill' || prop === 'stroke')) return col(r['--f'], ctx); // 칸 색을 --f로 정하고 fill·stroke가 함께 쓰는 규칙
    if ((!r || !r[prop]) && inherit) return inherit;
    if (glass && r && r[prop] === 'none' && prop === 'background') return [0, 1, 2].map(() => (dark ? limit.hi[0] : limit.lo[0]) * 255).concat(1); // 유리: 허락된 가장 나쁜 밝기
    if (theme && prop === 'background' && r && r['--fill'] && r[prop] === 'none') return col(r['--fill'], ctx); // 캔버스가 칠하는 바탕
    if (!r || !r[prop]) throw new Error(`style.css에 ${sel} { ${prop} } 없음`);
    const mine = Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith('--pal-'))); // 그 칸에서만 바꾼 선 색의 밝기와 선명함
    return col(r[prop].replace(/\s*!important/, ''), { ...mine, ...ctx });
  };
  const raw = (sel, prop) => (rules.get(sel) || {})[prop];
  // 퍼즐 파일의 색 목록: PZ.COLORS로 만든 것은 common.js의 PZ.HUES에서 다시 만든다
  const hues = Function(`return ${/PZ\.HUES\s*=\s*(\[[^\]]*\])/.exec(read('js/common.js', at))[1]}`)();
  const PZc = { COLORS: hues.map((h) => `oklch(var(--pal-l) var(--pal-c) ${h})`) };
  const jsv = (file, name) => {
    const m = new RegExp(`const\\s+${name}\\s*=\\s*(.*?);\\s*(//.*)?$`, 'm').exec(read('js/' + file, at));
    if (!m) throw new Error(`${file}에 ${name} 없음`);
    return Function('PZ', `return ${m[1]}`)(PZc);
  };
  const has = (sel, prop) => !!(rules.get(sel) || {})[prop];
  // 글자 크기(rem). 크기 토큰(var(--fs-…))도 풀어 읽는다. @media 안 값이 뒤에 있으면 그 값(좁은 화면)이 남는다
  const rem = (sel, dflt) => { const m = /([\d.]+)rem/.exec(resolve((rules.get(sel) || {})['font-size'] || '')); return m ? +m[1] : dflt; };
  const unit = (sel, dflt) => { const m = /([\d.]+)px/.exec((rules.get(sel) || {})['font-size'] || ''); return m ? +m[1] : dflt; };
  return { theme, glass: glass && { limit, TINT }, v: (k) => col(`var(${k})`), css: cssv, has, hex: (x) => col(x), col, raw, rem, unit, jsv, pal: PZc.COLORS };
}

// 머티리얼 테마의 색상마다 달라지는 변수는 테마가 스스로 계산한 것을 쓴다. 고를 수 있는 색과 퍼즐마다의 색을 모두 잰다
const { vars, TONES: PUZZLE_TONES } = require('../js/theme/material.js');
const { shown } = require('../js/theme/c64.js');
const crowded = /** @type {string[]} */ ([]);
const PICKS = Object.values(Function('return ' + /const TONES = (\{.*?\});/.exec(read('js/app/theme.js', null))[1])());
const TONES = [...new Set([...PUZZLE_TONES, ...PICKS])].filter((h) => h >= 0);
// 유리의 밝기 한계와 바탕색 세기는 js/theme/glass.js에 적힌 수를 그대로 읽는다
const glassNumbers = () => { const js = read('js/theme/glass.js', null), get = (k) => Function('return ' + new RegExp('export const ' + k + ' = (.*);').exec(js)[1])(); return { LIMITS: get('LIMITS'), TINT: get('TINT') }; };

// ---------- 목표값 (APCA Bronze Simple Mode) ----------
// body: 여러 문장의 본문. text: 본문이 아닌 글자 (제목·단추·이름표·판의 숫자).
// fine: 가는 선·작은 표시(×, 점, 테두리, 초점 표시). solid: 5.5px 넘는 꽉 찬 모양. decor: 구분만 하는 선(칸 격자)
function target(kind, px, w) {
  if (kind === 'fine') return 45;
  if (kind === 'solid') return 30;
  if (kind === 'decor') return 15;
  if (kind === 'body') return (px >= 18 && w >= 400) || (px >= 16 && w >= 500) || (px >= 14 && w >= 700) ? 75 : 90;
  if ((px >= 36 && w >= 400) || (px >= 24 && w >= 700)) return 45;
  if ((px >= 36 && w >= 300) || (px >= 24 && w >= 400) || (px >= 21 && w >= 500) || (px >= 18 && w >= 600) || (px >= 16 && w >= 700)) return 60;
  if ((px >= 15 && w >= 400) || (px >= 14 && w >= 700)) return 75;
  if (px >= 12) return 90;
  return 100; // 12px보다 작은 글자: 어떤 색으로도 권장값에 못 미친다 (크기를 키워야 한다)
}
// KWCAG 2.2 5.4.3(인증 기준)은 글자만 본다: 4.5:1, 큰 글자(24px 이상 또는 18.66px 이상 굵게)는 3:1.
// 그림은 WCAG 2.1 1.4.11의 3:1을 참고로만 적는다 (표에서 † 표시, 실패로 세지 않음)
const wcagMin = (kind, px, w) => (kind === 'fine' || kind === 'solid' || kind === 'decor' ? 0 : px >= 24 || (px >= 18.66 && w >= 700) ? 3 : 4.5);

// 네모 로직: 난이도마다 문제를 만들어 375px 화면(판 폭 343px)에서 가장 작은 단서 글자 크기.
// layout이 없는 예전 판은 단서 자리가 고정이라 15×15에서 8.8px이었다
function nonoPx(at) {
  const vm = require('vm');
  const ctx = vm.createContext({ console, Math, JSON, Date });
  for (const f of ['js/common.js', 'js/nonogram.js']) vm.runInContext(read(f, at), ctx);
  const P = ctx.PZ.puzzles.find((x) => x.id === 'nonogram');
  if (!P.layout) return 8.8;
  let lo = Infinity;
  for (const d of ['easy', 'normal', 'hard'])
    for (let i = 0; i < 40; i++) lo = Math.min(lo, P.layout(P.generate(d, ctx.PZ.rng(i * 7919 + 1))).px);
  return Math.floor(lo * 10) / 10;
}

// ---------- 색 쌍 ----------
// [이름, 글자(앞) 색, 배경 색, 종류, px, 굵기]
function pairs(C, at, chromeOnly = false) {
  const { v, css, has, hex, col, raw, jsv, pal: palette } = C;
  const read2 = (rel) => read(rel, at);
  const W = v('--card'), paper = v('--paper'), card = v('--card'), ink = v('--ink');
  const sel = css('.cell.sel', 'fill');
  const out = [];
  const add = (name, fg, bg, kind, px = 0, w = 400) => out.push({ name, fg: over(fg, bg), bg, kind, px, w });
  if (C.glass) glassPairs();
  if (C.theme === 'aero') { // 유리는 허락된 가장 나쁜 밝기에서, 단추는 번들거림이 가장 밝은 곳과 어두운 곳에서 잰다 (js/theme/aero.js)
    const js = read('js/theme/aero.js', null), num = (k) => Function('return ' + new RegExp('export const ' + k + ' = (.*);').exec(js)[1])(), night = ink[0] > 128, L = num('LIMITS')[night ? 'dark' : 'light'], [up, low] = num('GLOSS')[night ? 'dark' : 'light'], mix = (c, to, k) => c.map((x, i) => (i < 3 ? x + (to - x) * k : 1));
    for (const [n, c] of Object.entries({ 회색: [1, 1, 1], 하늘: [.6, 1, 1.3], 풀밭: [.9, 1.12, .3] })) { // 색이 달라도 밝기는 한계에 맞춘다
      const want = night ? L.hi : L.lo, l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], b = [...c.map((x) => Math.min(255, 255 * x * want / l)), 1];
      add('맑음: 글 / ' + n + ' 비치는 유리', ink, b, 'text', 17, 400); add('맑음: 강조 / ' + n + ' 비치는 유리', v('--accent'), b, 'text', 17, 700);
    }
    for (const [n, f, t] of [['단추', '--ctl', ink], ['주된 단추', '--main', v('--on-ink')]]) for (const [m, b] of [['가장 밝은 곳', mix(v(f), 255, up)], ['가장 어두운 곳', mix(v(f), 0, low)]]) add(`맑음: ${n} 글자 / ${m}`, t, b, 'text', 16, 600);
    add('맑음: 푼 수 / 꼬리표', ink, v('--pill'), 'text', 14, 700); add('맑음: 카드 제목 / 카드', v('--accent'), W, 'text', 19, 600);
  }
  if (C.theme === 'material') for (const [n, b] of Object.entries({ 목록: '--low', 막대: '--band', 단추: '--tonal', '푼 수': '--ter', '퍼즐 색 카드': '--pc' })) { add(`머티리얼: ${n} 바탕의 글`, ink, v(b), 'text', 16, 700); if (b !== '--ter') add(`머티리얼: ${n} 바탕의 흐린 글`, v('--muted'), v(b), 'text', 16, 400); }
  if (C.theme === 'winui') for (const [n, b] of Object.entries({ 카드: '--pane', '올린 카드': '--pane-over', 단추: '--ctl', '올린 단추': '--ctl-over', 창: '--layer', '비치는 판': '--fly', '푼 수': '--done' })) { add(`WinUI: ${n} 바탕의 글`, ink, v(b), 'text', 16, 400); if (b !== '--done') add(`WinUI: ${n} 바탕의 흐린 글`, v('--muted'), v(b), 'text', 16, 400); }
  if (C.theme === 'c64') { // 단추, 카드, 테두리, 누른 단추(색이 뒤집힌다), 제목
    for (const [n, c] of Object.entries({ 글: ink, 제목: v('--hi'), 강조: v('--accent') })) for (const [m, b] of Object.entries({ 바탕: paper, 카드: v('--card') })) add(`코모도어 64: ${m} 위의 ${n}`, c, b, 'text', 16, 700);
    add('코모도어 64: 누른 단추', v('--on-ink'), ink, 'text', 16, 700); add('코모도어 64: 단추 테두리', v('--rim'), paper, 'decor'); // 단추인 것은 테두리가 아니라 흰 글이 알린다
  }
  // 화면 글자
  add('본문 글자 / 바탕', ink, paper, 'body', 16, 400);
  add('목록 안내문 (.lead)', css('.lead', 'color'), paper, 'body', C.rem('.lead', 1.1) * 16, 400);
  add('만든 분들 설명 (.creditrow dd)', css('.creditrow dd', 'color'), paper, 'text', C.rem('.creditrow dd', 1) * 16, 400);
  add('바닥글 (.foot)', css('.foot', 'color'), paper, 'text', C.rem('.foot', 1) * 16, 400);
  add('카드 제목 / 카드', ink, card, 'text', C.rem('.cardtitle', 1.375) * 16, 800);
  if (C.theme === 'crayon') for (let i = 1; i <= 6; i++) { // 카드마다 다른 크레파스로 칠한다
    const c = v('--c' + i), t = css('.cardtitle', 'color', null, { '--cr': `var(--c${i})` }), on = v('--paper'); // 카드 안은 칠하지 않은 종이다
    add(`크레용 카드 ${i}: 제목 / 카드`, t, on, 'text', C.rem('.cardtitle', 1.375) * 16, 700); add(`크레용 카드 ${i}: 설명 / 카드`, css('.cardsub', 'color'), on, 'text', C.rem('.cardsub', 1) * 16, 700);
    add(`크레용 카드 ${i}: 제목 / 올린 카드`, t, v('--sel'), 'text', C.rem('.cardtitle', 1.375) * 16, 700); add(`크레용 카드 ${i}: 테두리 / 종이`, c, v('--paper'), 'fine');
  }
  add('카드 설명 (.cardsub)', css('.cardsub', 'color'), card, 'text', C.rem('.cardsub', 1) * 16, 400);
  add('푼 문제 수 (.cardbadge)', css('.cardbadge', 'color'), css('.cardbadge', 'background'), 'text', C.rem('.cardmarks', 0.875) * 16, 700);
  add('이어 풀기 (.cardresume)', css('.cardresume', 'color'), css('.cardresume', 'background'), 'text', C.rem('.cardmarks', 0.875) * 16, 700);
  add('규칙 창 글 (.rlist) / 창', ink, paper, 'body', C.rem('.rlist', 1) * 16, 400);
  add('규칙 창 키보드 안내 (.keyhelp) / 창', css('.keyhelp', 'color', ink), paper, 'body', C.rem('.keyhelp', 1) * 16, 400);
  add('규칙 단추 (.rulesbtn)', css('.rulesbtn', 'color'), css('.rulesbtn', 'background'), 'text', C.rem('.rulesbtn', 1) * 16, 700);
  add('난이도 단추 / 카드', ink, card, 'text', C.rem('.chip', 0.875) * 16, 700);
  add('스테이지 단추 (.stagenow)', css('.stagenow', 'color'), css('.stagenow', 'background'), 'text', C.rem('.chip', 0.875) * 16, 700);
  add('번호 창: 열린 번호', css('.stageb', 'color'), css('.stageb', 'background'), 'text', C.rem('.stageb', 1.0625) * 16, 700);
  add('번호 창: 깬 번호', css('.stageb', 'color'), css('.stageb.cleared:not(.now)', 'background'), 'text', C.rem('.stageb', 1.0625) * 16, 700);
  add('번호 창: 깬 표시 ✓', css('.stageb', 'color'), css('.stageb.cleared:not(.now)', 'background'), 'text', C.rem('.tick', 0.875) * 16, 700);
  add('번호 창: 지금 번호, 고른 구간', css('.stageb.now', 'color'), css('.stageb.now', 'background'), 'text', C.rem('.stagetab', 0.875) * 16, 700);
  add('번호 창: 요약', css('.stagesum', 'color'), paper, 'text', C.rem('.stagesum', 1) * 16, 400);
  add('고른 난이도 (.chip.on)', css('.chip.on', 'color'), css('.chip.on', 'background'), 'text', C.rem('.chip', 0.875) * 16, 700);
  add('상태 줄 (.status)', css('.status', 'color'), paper, 'text', 16, 400);
  add('단추 (.btn)', css('.btn', 'color'), css('.btn', 'background'), 'text', C.rem('.btn', 1.0625) * 16, 700);
  add('주 단추 (.btn.primary)', css('.btn.primary', 'color'), css('.btn.primary', 'background'), 'text', C.rem('.btn', 1.0625) * 16, 700);
  add('완료 창 시간 (.donetime)', css('.donetime', 'color'), paper, 'text', C.rem('.donetime', 1.0625) * 16, 400);
  add('알림 (.toast)', css('.toast', 'color'), css('.toast', 'background'), 'text', 16, 400);
  add('초점 테두리 / 바탕', v('--accent'), paper, 'fine');
  add('초점 테두리 / 카드', v('--accent'), card, 'fine');
  add('알림 닫기 초점 / 알림', C.glass || C.theme === 'winui' || C.theme === 'crayon' || C.theme === 'aero' ? ink : C.theme ? paper : v('--on-ink'), css('.toast', 'background'), 'fine');
  if (chromeOnly) return out;
  // 판 공통
  add('주어진 수 / 칸', ink, css('.cell', 'fill'), 'text', 22.8, 800);
  add('주어진 수 / 고른 칸', ink, sel, 'text', 22.8, 800);
  add('써넣은 수 (.num.user) / 칸', v('--accent'), css('.cell', 'fill'), 'text', 22.8, 700);
  add('써넣은 수 / 고른 칸', v('--accent'), sel, 'text', 22.8, 700);
  add('틀린 수 (.num.err) / 칸', v('--bad'), css('.cell', 'fill'), 'text', 22.8, 700);
  add('틀린 수 / 고른 칸', v('--bad'), sel, 'text', 22.8, 700);
  add('판 테두리 (.frame) / 칸', ink, css('.cell', 'fill'), 'fine');
  add('칸 격자 (.cell 선) / 칸', css('.cell', 'stroke'), css('.cell', 'fill'), 'decor');
  add('키보드 커서 / 칸', css('.kcur', 'stroke'), W, 'fine');
  add('오류 점선 (빨강) / 칸', v('--bad'), W, 'fine');
  // 빌딩 세우기·부등호
  add('빌딩 단서 / 바탕', ink, paper, 'text', 24, 800);
  add('부등호 / 바탕', ink, paper, 'text', 18.6, 800);
  add('틀린 단서 / 바탕', v('--bad'), paper, 'text', 24, 800);
  // 판을 캔버스가 그리는 테마: 칸 밖의 글과 선은 흰 칸이 아니라 짙은 받침 위에 놓인다 (js/theme/pieces.js)
  if (C.theme && has('.cell', 'fill') && (C.glass || raw(':root', '--slab') || ['material', 'winui'].includes(C.theme))) {
    const night = ink[0] > 128, B = C.glass && Function('return ' + /export const BED = (.*);/.exec(read('js/theme/glass.js', null))[1])()[night ? 'dark' : 'light'];
    const beds = B ? [285, 195, 45].map((h) => { const f = over([...col(`oklch(var(--field-l) var(--field-c) ${h})`).slice(0, 3), C.glass.TINT], paper); return over([...ink.slice(0, 3), B[1]], over([...card.slice(0, 3), B[0]], f)); }) : [v('--slab')];
    for (const [i, b] of beds.entries()) for (const [n, c, kind, px, w] of /** @type {any[]} */ ([
      ['빌딩 단서', ink, 'text', 24, 800], ['틀린 단서', v('--bad'), 'text', 24, 800], ['부등호', ink, 'fine'], ['틀린 부등호', v('--bad'), 'fine'], ['네모 로직 단서', css('.nclue', 'fill'), 'text', 17, 700], ['네모 로직 맞춘 단서', css('.nclue.ok', 'fill'), 'text', 17, 700], ['네모 로직 틀린 단서', css('.nclue.err', 'fill'), 'text', 17, 700],
      ['섬 잇기 점', css('.dot', 'fill'), 'decor'], ['다리', css('.bridge', 'stroke'), 'fine'], ['섬 잇기 끄는 선', css('.dragline', 'stroke'), 'fine'], ['다 이은 섬 테두리', css('.island.ok', 'stroke'), 'fine'], ['넘친 섬 테두리', css('.island.err', 'stroke'), 'fine'], ['구역선', css('.qwall', 'stroke'), 'fine'], ['블록 밀기 벽', css('.kwall', 'stroke'), 'fine'], ['새는 곳 물방울', css('.pleak', 'fill'), 'solid'],
      ...(night ? [] : [['칸', css('.cell', 'fill'), 'decor']]), ['칠한 칸', css('.ncell.on', 'fill'), 'solid'], ['초점 테두리', v('--accent'), 'fine'],
    ])) add(`받침 ${i + 1}: ${n}`, c, b, kind, px, w);
    if (night) for (const k of ['.cell', '.hcell', '.kbed', '.tcell', '.pcell']) add(`받침의 칸 테두리 / 칸 (${k})`, v('--line'), css(k, 'fill'), 'decor');
  }
  // 조각 스도쿠
  for (const [i, c] of jsv('jigsaw.js', 'TINTS').entries()) {
    const t = css('.cell.jig', 'fill', null, { '--c': c });
    add(`조각 스도쿠 구역색 ${i + 1}: 주어진 수`, ink, t, 'text', 23.4, 800);
    add(`조각 스도쿠 구역색 ${i + 1}: 써넣은 수`, v('--accent'), t, 'text', 23.4, 700);
    add(`조각 스도쿠 구역색 ${i + 1}: 틀린 수`, v('--bad'), t, 'text', 23.4, 700);
    add(`조각 스도쿠 구역색 ${i + 1}: 구역 벽`, ink, t, 'fine');
    add(`조각 스도쿠 구역색 ${i + 1}: 같은 수 동그라미`, css('.samering', 'stroke'), t, 'fine');
  }
  // 왕관 놓기: 구역 색끼리도 갈라져야 한다. 굵은 벽이 있어 하나하나의 대비는 재지 않지만, 섞는 비율을 바꾸다 모두 탁해지거나 같은 색으로 묶이면 여기서 걸린다
  const areas = jsv('queens.js', 'REGION_COLORS').map((c) => css('.qcell', 'fill', null, { '--c': c }).slice(0, 3)), gaps = areas.flatMap((a, i) => areas.slice(0, i).map((b) => dE(a, b)));
  const kinds = new Set(areas.map(String)).size, gap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (new Set(areas.slice(0, 6).map(String)).size < 6 || kinds < (C.theme === 'c64' ? 7 : areas.length) || gap < 0.0495) crowded.push(`${C.theme || '기본'} ${ink[0] > 128 ? '어두운' : '밝은'} 화면: 왕관 구역색이 서로 비슷함 (${kinds}가지, 평균 ΔE ${gap.toFixed(3)})`);
  for (const [i, c] of jsv('queens.js', 'REGION_COLORS').entries()) {
    const t = css('.qcell', 'fill', null, { '--c': c });
    add(`왕관 구역색 ${i + 1}: 손으로 놓은 ×`, css('.qx', 'stroke'), t, 'fine');
    add(`왕관 구역색 ${i + 1}: 저절로 생긴 ×`, css('.qx.auto', 'stroke'), t, 'fine');
    add(`왕관 구역색 ${i + 1}: 왕관`, ink, t, 'fine');
    add(`왕관 구역색 ${i + 1}: 틀린 왕관 (속 빈 테두리)`, css('.crown.err', 'stroke'), t, 'fine');
  }
  // 같은 숫자 잇기
  const pal = palette.map((c) => col(c)), alpha = (t, a) => [...t.slice(0, 3), a];
  for (const [i, t] of pal.entries()) {
    add(`선 색 ${i + 1}: 선 / 칸`, t, W, 'solid');
    add(`선 색 ${i + 1}: 끝 동그라미 테두리 / 칸`, t, W, 'fine');
  }
  add('같은 숫자 잇기 끝 숫자 / 끝 동그라미', ink, css('.end', 'fill'), 'text', 22.8, 700);
  // 칸 나누기
  add('칸 나누기 맞은 조각의 수', ink, over(css('.piece.good', 'fill'), W), 'text', 23.4, 800);
  add('칸 나누기 틀린 조각의 수', ink, over(css('.piece.bad', 'fill'), W), 'text', 23.4, 800);
  add('칸 나누기 맞은 조각 테두리', v('--good'), over(css('.piece.good', 'fill'), W), 'fine');
  add('칸 나누기 틀린 조각 안쪽 점 테두리', css('.errbox.on-card', 'stroke'), over(css('.piece.bad', 'fill'), W), 'fine');
  add('칸 나누기 끄는 중 크기 글자', css('.dragsize', 'fill'), over(css('.piece.drag', 'fill'), W), 'text', +(C.unit('.dragsize', 4) * 3.9).toFixed(1), 800);
  add('칸 나누기 끄는 중 테두리', css('.piece.drag', 'stroke'), over(css('.piece.drag', 'fill'), W), 'fine');
  add('칸 나누기 검은 칸 / 칸', css('.sblock', 'fill'), W, 'solid');
  // 섬 잇기
  add('섬 숫자 / 섬', ink, css('.island', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 고른 섬', ink, css('.island.sel', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 다 이은 섬', ink, css('.island.ok', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 넘친 섬', ink, css('.island.err', 'fill'), 'text', 18.7, 700);
  add('다 이은 섬 테두리', v('--good'), css('.island.ok', 'fill'), 'fine');
  // 섬 잇기 판은 칸 없이 화면 바탕(--paper) 위에 그린다.
  add('다리 / 바탕', ink, paper, 'fine');
  add('격자 점 (.dot) / 바탕', css('.dot', 'fill'), paper, 'decor');
  // 두 색 채우기
  const b0 = css('.bin.v0', 'fill'), b1 = css('.bin.v1', 'fill'), b2 = css('.bin.v2', 'fill');
  add('두 색: 노랑 / 빈칸', b1, b0, 'solid');
  add('두 색: 남색 / 빈칸', b2, b0, 'solid');
  add('두 색: 노랑 / 남색', b1, b2, 'solid');
  add('두 색: 주어진 칸 점 / 노랑', css('.pin', 'fill'), b1, 'fine');
  // 남색 칸의 점: 고친 뒤에는 밝은 점(.pin.light)을 쓴다
  add('두 색: 주어진 칸 점 / 남색', /'pin' \+ \(v === 2/.test(read2('js/binairo.js')) ? css('.pin.light', 'fill') : css('.pin', 'fill'), b2, 'fine');
  // 보이는 칸 세기
  const s0 = css('.seen.v0', 'fill'), s1 = css('.seen.v1', 'fill'), s2 = css('.seen.v2', 'fill');
  add('보이는 칸: 숫자 / 파랑', css('.seennum', 'fill'), s1, 'text', 19.5, 700);
  add('보이는 칸: 틀린 숫자 / 파랑', css('.seennum.err', 'fill'), s1, 'text', 19.5, 700);
  add('보이는 칸: 파랑 / 빈칸', s1, s0, 'solid');
  add('보이는 칸: 벽 / 빈칸', s2, s0, 'solid');
  add('보이는 칸: 파랑 / 벽', s1, s2, 'solid');
  add('보이는 칸: 주어진 칸 점 / 벽', css('.pin.onwall', 'fill'), s2, 'fine');
  // 네모 로직
  // 단서 크기는 판마다 다르다: 문제를 만들어 375px 화면에서 가장 작은 단서 크기를 잰다
  for (const px of [nonoPx(at)]) {
  add(`네모 로직 단서 / 바탕 (${px}px)`, css('.nclue', 'fill'), paper, 'text', px, 700);
  add(`네모 로직 맞춘 줄 단서 / 바탕 (${px}px)`, css('.nclue.ok', 'fill'), paper, 'text', px, 700);
  add(`네모 로직 틀린 줄 단서 / 바탕 (${px}px)`, css('.nclue.err', 'fill'), paper, 'text', px, 700);
  }
  add('네모 로직 칠한 칸 / 칸', css('.ncell.on', 'fill'), css('.ncell', 'fill'), 'solid');
  add('네모 로직 × / 칸', css('.qx', 'stroke'), css('.ncell', 'fill'), 'fine');
  // 가쿠로
  const kpx = C.unit('.kclue', 3.4) * 3.5; // 가쿠로 9×9 판: 단위 하나가 3.5px
  add('가쿠로 합계 / 검은 칸', css('.kclue', 'fill'), css('.kblack', 'fill'), 'text', +kpx.toFixed(1), 700);
  add('가쿠로 틀린 합계 / 검은 칸', css('.kclue.err', 'fill'), css('.kblack', 'fill'), 'text', +kpx.toFixed(1), 700);
  add('가쿠로 대각선 / 검은 칸', css('.kdiag', 'stroke'), css('.kblack', 'fill'), 'fine');
  const kin = css('.cell.kin:not(.sel)', 'fill');
  // 써넣는 칸과 합계 칸 사이에는 늘 경계선(.gline.kw)이 있어 두 칸 색은 서로 닿지 않는다. 경계선과 각 칸을 잰다
  add('가쿠로 칸 경계선 / 써넣는 칸', css('.gline.kw', 'stroke'), kin, 'fine');
  if (String(css('.gline.kw', 'stroke')) !== String(css('.kblack', 'fill'))) add('가쿠로 칸 경계선 / 합계 칸', css('.gline.kw', 'stroke'), css('.kblack', 'fill'), 'fine'); // 밝은 화면에서는 같은 색이라 이어진다
  add('가쿠로 써넣은 수 / 써넣는 칸', css('.num.user', 'fill'), kin, 'text', 22.8, 500);
  add('가쿠로 틀린 수 / 써넣는 칸', css('.num.user.err', 'fill', css('.num.err', 'fill')), kin, 'text', 22.8, 500);
  // 겹친 숫자 지우기
  add('겹친 숫자: 숫자 / 칸', css('.hnum', 'fill'), css('.hcell', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: 지운 칸 숫자 / 지운 칸', css('.hnum.off', 'fill'), css('.hcell.off', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: 지운 칸 숫자 / 틀린 지운 칸', css('.hnum.off', 'fill'), css('.hcell.off', 'fill'), 'text', 24.4, 700); // 틀린 지운 칸도 칠한 색은 그대로
  add('겹친 숫자: ○ / 칸', css('.hring', 'stroke'), css('.hcell', 'fill'), 'fine');
  add('겹친 숫자: 지운 칸 / 칸', css('.hcell.off', 'fill'), css('.hcell', 'fill'), 'solid');
  // 진주 고리
  add('진주 고리: 선 / 칸', css('.mline', 'stroke'), W, 'fine');
  add('진주 고리: 완성된 선 / 칸', css('.mline.mdone', 'stroke'), W, 'fine');
  add('진주 고리: 흰 진주 테두리 / 칸', css('.pearl', 'stroke'), W, 'fine');
  // 흰 진주와 검은 진주는 서로 밝기로 구분되고, 둘 다 테두리로 칸과 구분된다
  add('진주 고리: 흰 진주 / 검은 진주', css('.pearl.white', 'fill'), css('.pearl.black', 'fill'), 'solid');
  add('진주 고리: 진주 테두리 / 칸', css('.pearl', 'stroke'), W, 'fine');
  // 블록 밀기
  const kbed = css('.kbed', 'fill');
  for (const [k, c] of Object.entries(Object.fromEntries(Object.entries(jsv('klotski.js', 'COLORS')).map(([k, c]) => [k, (raw('.k' + k, '--c') || c).replace(' !important', '')])))) add(`블록 밀기 블록 ${k} / 판`, css('.kpiece rect', 'fill', null, { '--c': c }), kbed, 'solid');
  add('블록 밀기 출구 점선 / 판', css('.kgoal', 'stroke'), kbed, 'fine');
  // 출구 점선은 칸 가장자리에 있어 그 위로 지나는 블록과 맞닿는다
  for (const [k, c] of Object.entries(Object.fromEntries(Object.entries(jsv('klotski.js', 'COLORS')).map(([k, c]) => [k, (raw('.k' + k, '--c') || c).replace(' !important', '')])))) add(`블록 밀기 출구 점선 / 블록 ${k}`, css('.kgoal', 'stroke'), css('.kpiece rect', 'fill', null, { '--c': c }), 'decor');
  add('블록 밀기 벽 / 바탕', css('.kwall', 'stroke'), paper, 'fine');
  // 블록 기울이기
  const tcell = css('.tcell', 'fill');
  add('블록 기울이기 벽 / 칸', css('.twall', 'fill'), tcell, 'solid');
  const tnums = jsv('tilt.js', 'NUMS');
  for (const [i, c] of jsv('tilt.js', 'COLORS').entries()) {
    const t = css('.tblock rect', 'fill', null, { '--c': c });
    add(`블록 기울이기 블록 ${i + 1} / 칸`, t, tcell, 'solid');
    add(`블록 기울이기 목표 테두리 ${i + 1} / 칸`, css('.ttarget', 'stroke', null, { '--c': c }), tcell, 'fine');
    if (C.theme === 'aero' && has('.tnum', 'font-size')) { const js = read('js/theme/aero.js', null), num = (k) => Function('return ' + new RegExp('export const ' + k + ' = (.*);').exec(js)[1])(), k = num('GLOSS')[ink[0] > 128 ? 'dark' : 'light'][0] * 1.25 * num('QUIET'), shone = t.map((x, i) => (i < 3 ? x + (255 - x) * k : x)); add(`맑음: 번들거리는 블록 ${i + 1} 번호`, over(col(tnums[i]), shone), shone, 'text', C.unit('.tnum', 6) * 4.35, 800); }
    if (has('.tnum', 'font-size')) add(`블록 기울이기 블록 ${i + 1} 번호`, over(col(tnums[i]), t), t, 'text', C.unit('.tnum', 6) * 4.35, 800);
  }
  if (has('.ttnum', 'fill')) add('블록 기울이기 목표 칸 번호 / 칸', css('.ttnum', 'fill'), tcell, 'text', C.unit('.ttnum', 4) * 4.35, 800);
  // 배관 돌리기
  const pcell = css('.pcell', 'fill');
  add('배관: 물 안 닿은 관 / 칸', css('.pipe', 'stroke'), pcell, 'solid');
  add('배관: 새는 곳 물방울 / 칸', css('.pleak', 'fill'), pcell, 'solid');
  add('배관: 새는 곳 물방울 / 둘레 테', css('.pleak', 'fill'), css('.pleak', 'stroke'), 'solid');
  add('배관: 새는 곳 물방울 / 판 밖 바탕', css('.pleak', 'fill'), paper, 'solid');
  add('배관: 물 안 닿은 관 / 칸 선 (관이 칸 선을 가로지른다)', css('.pipe', 'stroke'), css('.pcell', 'stroke'), 'decor');
  add('배관: 물 닿은 관 / 칸 선', css('.ptile.lit .pipe', 'stroke', null, { '--c': raw('.ptile.lit', '--c') }), css('.pcell', 'stroke'), 'decor');
  add('배관: 물 닿은 관 / 칸', css('.ptile.lit .pipe', 'stroke', null, { '--c': raw('.ptile.lit', '--c') }), pcell, 'solid');
  // 물 닿은 관과 안 닿은 관은 굵기가 같아 색·밝기로만 구분된다 (두 관이 칸 경계에서 맞닿기도 한다)
  add('배관: 물 닿은 관 / 물 안 닿은 관', css('.ptile.lit .pipe', 'stroke', null, { '--c': raw('.ptile.lit', '--c') }), css('.pipe', 'stroke'), 'solid');
  add('배관: 다 이은 관 / 칸', css('.ptile.pdone .pipe', 'stroke', null, { '--c': raw('.ptile.pdone', '--c') }), pcell, 'solid');
  add('배관: 수도꼭지 / 칸', css('.psrc', 'fill'), pcell, 'solid');
  add('배관: 물 안 닿은 집 / 칸', css('.phouse', 'fill'), pcell, 'solid');
  add('배관: 물 닿은 집 / 칸', css('.phouse.lit', 'fill'), pcell, 'solid');
  // 둘레 덩어리 세기
  add('둘레 덩어리: 단서 / 칸', css('.tpclue', 'fill'), css('.tpcell', 'fill'), 'text', 18.9, 800);
  add('둘레 덩어리: 틀린 단서 / 칸', v('--bad'), css('.tpcell', 'fill'), 'text', 18.9, 800);
  add('둘레 덩어리: 칠한 칸 / 칸', css('.tpcell.on', 'fill'), css('.tpcell', 'fill'), 'solid');
  add('둘레 덩어리: 안 칠함 점 / 칸', css('.tpdot', 'fill'), css('.tpcell', 'fill'), 'fine');
  // 네 칸 조각 칠하기
  add('네 칸 조각: 칠한 칸 / 칸', css('.lcell.on', 'fill'), css('.lcell', 'fill'), 'solid');
  for (const [k, c] of Object.entries(jsv('lits.js', 'TINT'))) {
    const t = css('.lcell.shape', 'fill', null, { '--c': c });
    add(`네 칸 조각 ${k}: 모양 글자`, css('.lletter', 'fill'), t, 'text', C.unit('.lletter', 4) * 3.9, 800);
    add(`네 칸 조각 ${k}: 칸 / 빈칸`, t, css('.lcell', 'fill'), 'solid');
  }
  // 체스 말로 밝히기
  if (has('.ccell', 'fill')) {
    add('체스: 밝힌 칸 / 어두운 칸', css('.ccell.lit', 'fill'), css('.ccell', 'fill'), 'solid');
    add('체스: 벽 / 어두운 칸', css('.cwall', 'fill'), css('.ccell', 'fill'), 'solid');
    add('체스: 말 / 어두운 칸', css('.cpiece', 'fill'), css('.ccell', 'fill'), 'text', C.unit('.cpiece', 7.6) * 4.9, 400);
    add('체스: 말 / 밝힌 칸', css('.cpiece', 'fill'), css('.ccell.lit', 'fill'), 'text', C.unit('.cpiece', 7.6) * 4.9, 400);
    add('체스: 키보드 커서 / 어두운 칸', css('.kcur', 'stroke'), css('.ccell', 'fill'), 'fine');
    add('체스: 고른 말 단추', v('--on-ink'), ink, 'text', 16.8, 700);
  }
  // 셈 길 찾기: 6×6 판이 375px 화면(판 폭 343px)에서 단위 하나가 5.5px. 길 선은 글자 둘레에서 끊기므로 숫자·기호는 늘 칸 위에 놓인다. 칸은 칠하지 않는다
  if (has('.ssign', 'fill')) {
    const u = 343 / 62, sg = css('.ssign', 'fill');
    add('셈 길: 숫자 / 칸', ink, W, 'text', +(C.unit('.snum', 6) * u).toFixed(1), 700);
    add('셈 길: 기호 / 기호 칸', css('.ssym', 'fill'), sg, 'text', +(C.unit('.ssym', 6.6) * u).toFixed(1), 700);
    for (const [i, t] of pal.entries()) {
      add(`셈 길 ${i + 1}: 길 선 / 칸`, t, W, 'solid');
      add(`셈 길 ${i + 1}: 끝점 고리 / 고리 속`, t, css('.send', 'fill'), 'solid');
      add(`셈 길 ${i + 1}: 숫자 / 고리 속`, ink, css('.send', 'fill'), 'text', +(C.unit('.snum', 6) * u).toFixed(1), 700);
      add(`셈 길 ${i + 1}: 값 꼬리표 테두리 / 꼬리표`, t, css('.stag', 'fill'), 'fine');
      add(`셈 길 ${i + 1}: 길 값 / 꼬리표`, css('.sval', 'fill'), css('.stag', 'fill'), 'text', +(C.unit('.sval', 3) * u).toFixed(1), 800);
      add(`셈 길 ${i + 1}: 맞지 않는 길 값 / 꼬리표`, css('.sval.err', 'fill'), css('.stag', 'fill'), 'text', +(C.unit('.sval', 3) * u).toFixed(1), 800);
    }
    add('셈 길: 목표 수', ink, card, 'text', 20, 700);
    add('셈 길: 맞춘 목표 수', v('--on-ink'), ink, 'text', 20, 700);
    add('셈 길: 목표 숫자 개수', ink, card, 'text', C.rem('.stargets small', 0.8125) * 16, 600);
    add('셈 길: 맞춘 목표 숫자 개수', v('--on-ink'), ink, 'text', C.rem('.stargets small', 0.8125) * 16, 600);
  }
  if (!chromeOnly && has('.dragline', 'stroke')) overlays();
  return out;

  // 유리 테마: 유리와 색 바탕 위의 글자. 유리 뒤에 어떤 색이 와도 glass.js가 밝기를 한계 안으로 맞춘 결과를 잰다
  function glassPairs() {
    const { limit, TINT } = C.glass, muted = v('--muted'), backs = [];
    for (let i = 0; i < 8; i++) backs.push([i & 1, (i >> 1) & 1, i >> 2]);
    const held = (c, k) => { const l = .2126 * c[0] + .7152 * c[1] + .0722 * c[2], m = (l + Math.max(...c)) / 2, lo = limit.lo[k], hi = limit.hi[k]; return c.map((x) => 255 * (l < lo ? x + (1 - x) * (lo - l) / (1 - l) : m > hi ? x * hi / m : x)); };
    for (const [i, c] of backs.entries()) {
      add(`유리: 막대·단추 글자 / 뒤 색 ${i + 1}`, ink, held(c, 0), 'text', 16, 700);
      add(`유리: 창의 글 / 뒤 색 ${i + 1}`, ink, held(c, 1), 'body', 16, 400);
      add(`유리: 창의 흐린 글 / 뒤 색 ${i + 1}`, muted, held(c, 1), 'text', 17, 400);
    }
    for (const h of [285, 195, 45]) {
      const f = over([...col(`oklch(var(--field-l) var(--field-c) ${h})`).slice(0, 3), TINT], paper);
      add(`색 바탕 ${h}: 글`, ink, f, 'text', 16, 400); add(`색 바탕 ${h}: 안내문과 바닥글`, muted, f, 'text', 16, 400); add(`색 바탕 ${h}: 바닥글 링크`, v('--accent'), f, 'text', 16, 700);
    }
  }

  // 겹쳐 그리는 것: 다른 표시 위에 올라가는 선·테두리와 틀린 상태. 바탕만 재면 놓치는 것들
  function overlays() {
    const bad = v('--bad');
    // 섬 잇기: 끄는 선은 이미 놓인 다리 위를 지나간다
    add('섬 잇기 끄는 선 / 바탕', css('.dragline', 'stroke'), paper, 'fine');
    // 끄는 선 밑에는 판 바탕색 받침(.draghalo)을 깔아, 다리 위를 지나도 받침 위에 보인다
    add('섬 잇기 끄는 선 / 받침', css('.dragline', 'stroke'), css('.draghalo', 'stroke'), 'fine');
    add('섬 잇기 끄는 선 받침 / 다리', css('.draghalo', 'stroke'), css('.bridge', 'stroke'), 'fine');
    add('섬 잇기 넘친 섬 테두리 / 넘친 섬', css('.island.err', 'stroke'), css('.island.err', 'fill'), 'fine');
    add('섬 잇기 고른 섬 테두리 / 고른 섬', css('.island', 'stroke'), css('.island.sel', 'fill'), 'fine');
    // 다리는 어느 섬이든 테두리에 바로 닿아 이어져 보인다(검은 테두리 섬은 다리와 같은 색). 색 테두리는 바탕 위에서 보이면 된다
    for (const [n, s] of [['다 이은 섬', '.island.ok'], ['넘친 섬', '.island.err']]) add(`섬 잇기 ${n} 테두리 / 바탕`, css(s, 'stroke'), paper, 'fine');
    // 칸 나누기: 끄는 조각은 맞은 조각 위에도 그려진다
    const good = over(css('.piece.good', 'fill'), W), dragOnGood = over(css('.piece.drag', 'fill'), good);
    add('칸 나누기 끄는 중 테두리 / 맞은 조각', css('.piece.drag', 'stroke'), dragOnGood, 'fine');
    // 크기 글자는 바탕색 받침(stroke, paint-order) 위에 놓인다
    add('칸 나누기 끄는 중 크기 글자 / 받침', css('.dragsize', 'fill'), css('.dragsize', 'stroke'), 'text', +(C.unit('.dragsize', 4) * 3.9).toFixed(1), 800);
    // 틀린 칸: 틀린 색은 칠한 칸과 구분되어야 하고, 점 테두리는 틀린 칸 위에서 보여야 한다
    add('겹친 숫자: 틀린 칸 점 테두리', css('.errbox.on-card', 'stroke'), css('.hcell', 'fill'), 'fine');
    // 칠한 칸이 틀리면 칠한 색은 그대로 두고 점 테두리(빨강)로만 알린다: 테두리가 칠한 칸과 옆 빈칸 둘 다에서 보여야 한다
    add('겹친 숫자: 틀린 지운 칸 점 테두리', css('.errbox.on-shade', 'stroke'), css('.hcell.off', 'fill'), 'fine');
    add('겹친 숫자: 틀린 ○ / 칸', css('.hring.err', 'stroke'), css('.hcell', 'fill'), 'fine');
    add('둘레 덩어리: 틀린 칸 점 테두리', css('.errbox.on-shade', 'stroke'), css('.tpcell.on', 'fill'), 'fine');
    add('네 칸 조각: 틀린 칸 점 테두리', css('.errbox.on-paint', 'stroke'), css('.lcell.on', 'fill'), 'fine');
    add('네 칸 조각: 틀린 빈칸 점 테두리', css('.errbox.on-card', 'stroke'), css('.lcell', 'fill'), 'fine');
    // 틀린 칸 점 테두리(.errbox)는 칸 안쪽에 들여 그려 칸 색에만 닿는다
    add('두 색: 틀린 칸 테두리 / 빈칸', css('.errbox.on-card', 'stroke'), css('.bin.v0', 'fill'), 'fine');
    add('두 색: 틀린 칸 테두리 / 노랑', css('.errbox.on-light', 'stroke'), css('.bin.v1', 'fill'), 'fine');
    add('두 색: 틀린 칸 테두리 / 남색', css('.errbox.on-mid', 'stroke'), css('.bin.v2', 'fill'), 'fine');
    add('보이는 칸: 틀린 칸 테두리 / 빈칸', css('.errbox.on-card', 'stroke'), css('.seen.v0', 'fill'), 'fine');
    add('보이는 칸: 틀린 칸 테두리 / 파랑', css('.errbox.on-shade', 'stroke'), css('.seen.v1', 'fill'), 'fine');
    add('보이는 칸: 틀린 칸 테두리 / 벽', css('.errbox.on-grey', 'stroke'), css('.seen.v2', 'fill'), 'fine');
    // 맞닿는 서로 다른 색은 적어도 경계가 보여야 한다 (구분선 기준 Lc 15): 칸 선과 옅게 칠한 칸, 옅게 칠한 칸과 빈칸
    const line = css('.cell', 'stroke');
    add('고른 칸 / 칸 선', v('--sel'), line, 'decor');
    add('칸 선 / 빈칸', line, W, 'decor');
    add('부등호 / 바탕', css('.op', 'stroke'), paper, 'fine');
    add('틀린 부등호 / 바탕', css('.op.err', 'stroke'), paper, 'fine');
    add('네 칸 조각: 칸 선 / 칠한 칸', css('.gline', 'stroke'), css('.lcell.on', 'fill'), 'decor');
    add('네모 로직: 칠한 칸 사이 선 / 칠한 칸', css('.gline.on', 'stroke'), css('.ncell.on', 'fill'), 'decor');
    add('가쿠로: 검은 칸 사이 선 / 검은 칸', css('.gline.kb', 'stroke'), css('.kblack', 'fill'), 'decor');
    add('체스: 칸 선 / 어두운 칸', css('.gline.c', 'stroke'), css('.ccell', 'fill'), 'decor');
    add('체스: 칸 선 / 밝힌 칸', css('.gline.c', 'stroke'), css('.ccell.lit', 'fill'), 'decor');
    for (const [i, c] of jsv('jigsaw.js', 'TINTS').entries()) add(`조각 스도쿠 구역색 ${i + 1}: 칸 선`, line, css('.cell.jig', 'fill', null, { '--c': c }), 'decor');
    add('배관·기울이기: 칸 선 / 바닥', css('.pcell', 'stroke'), css('.pcell', 'fill'), 'decor');
    add('블록 밀기: 칸 선 / 바닥', css('.kgrid', 'stroke'), css('.kbed', 'fill'), 'decor');
    for (const [i, c] of jsv('queens.js', 'REGION_COLORS').entries()) { const t = css('.qcell', 'fill', null, { '--c': c }); add(`왕관 구역색 ${i + 1}: 칸 선`, over(css('.qgrid', 'stroke'), t), t, 'decor'); }
    add('칸 나누기 맞은 조각 바탕 / 칸', over(css('.piece.good', 'fill'), W), W, 'decor');
    add('칸 나누기 틀린 조각 바탕 / 칸', over(css('.piece.bad', 'fill'), W), W, 'decor');
    add('칸 나누기 끄는 조각 바탕 / 칸', over(css('.piece.drag', 'fill'), W), W, 'decor');

    add('진주 고리: 틀린 진주 테두리 / 칸', css('.pearl.err', 'stroke'), W, 'fine');
    add('진주 고리: 틀린 흰 진주 테두리 / 속', css('.pearl.err', 'stroke'), css('.pearl.white.err', 'fill', css('.pearl.white', 'fill')), 'fine');
    // 흰 진주를 밝게 칠하는 화면(어두운 화면)에서는 선 받침이 흰 진주 위의 선을 감싼다
    const halo = css('.mhalo', 'stroke'), pw = css('.pearl.white', 'fill');
    if (String(halo) !== String(pw)) add('진주 고리: 선 받침 / 흰 진주', halo, pw, 'decor');
    add('진주 고리: 틀린 검은 진주 / 칸', css('.pearl.black.err', 'fill'), W, 'solid');
    add('진주 고리: 끊긴 끝 / 칸', css('.mend', 'stroke'), W, 'fine');
    add('진주 고리: 틀린 점 / 칸', css('.mdot.err', 'fill'), W, 'fine');
    add('1부터 잇기: 이은 선 / 칸', css('.link', 'stroke'), W, 'decor');
    // 블록 밀기: 고른 블록 테두리는 블록 위에 그려진다
    for (const [k, c] of Object.entries(Object.fromEntries(Object.entries(jsv('klotski.js', 'COLORS')).map(([k, c]) => [k, (raw('.k' + k, '--c') || c).replace(' !important', '')]))))
      add(`블록 밀기 고른 블록 ${k} 테두리`, css('.kpiece .ksel', 'stroke'), css('.kpiece rect', 'fill', null, { '--c': c }), 'fine');
    void bad;
  }
}

function run(at) {
  const dark = splitDark(read('style.css', at))[1] ? pairs(load(at, true), at).map((p) => ({ ...p, name: '어두운 화면: ' + p.name })) : [];
  const looks = at ? [] : [['투명 테마', 'glass', {}], ['모던 테마', 'winui', {}], ['레트로 테마', 'c64', {}], ['크레용 테마', 'crayon', {}], ['맑음 테마', 'aero', {}], ...TONES.map((tone) => [`추상 테마 ${tone}`, 'material', vars({ tone })])];
  const themed = looks.flatMap(([title, theme, own]) => [false, true].flatMap((d) => pairs(load(at, d, theme, own), at).map((p) => ({ ...p, name: `${title}, ${d ? '어두운' : '밝은'} 화면: ${p.name}` }))));
  return [...pairs(load(at), at), ...dark, ...themed].map((p) => {
    // 보통 눈과 세 가지 색약 가운데 가장 나쁜 값
    let lc = Infinity, de = Infinity, worst = '';
    for (const [name, m] of Object.entries(CVD)) {
      const f = sim(p.fg, m), b = sim(p.bg, m), l = Math.abs(apca(f, b)), d = dE(f, b);
      if (l < lc) { lc = l; worst = name; }
      de = Math.min(de, d);
    }
    const cr = ratio(p.fg, p.bg), t = target(p.kind, p.px, p.w), wm = wcagMin(p.kind, p.px, p.w), dm = DE_MIN[p.kind] || 0;
    // 12px보다 작은 글자는 어떤 색으로도 권장값(목표 100)에 못 미친다: 실패다 (글자를 키워야 한다). size는 그 까닭을 적으려고 둔다
    const okLc = lc >= t - 0.05, okCr = cr >= wm - 0.005, okDe = de >= dm - 0.0005;
    return { ...p, lc, cr, de, dm, worst, t, wm, size: t === 100 && !okLc, ok: okLc && okCr && okDe };
  });
}
const hexOf = (c) => '#' + c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
const KIND = { body: '본문', text: '글자', fine: '가는 그림', solid: '꽉 찬 그림', decor: '구분선' };
const size = (p) => (p.px ? `${p.px}px/${p.w}` : '');

if (require.main !== module) { module.exports = { apca, ratio, parseColor, over, target, sim, CVD, dE }; return; }
const diff = arg('--diff');
if (diff) {
  const before = run(diff), after = run(null), bm = new Map(before.map((p) => [p.name, p]));
  console.log('| 색 쌍 | 종류·크기 | 목표 Lc | 전: 색 | 전: Lc | 전: 대비율 | 후: 색 | 후: Lc | 후: 대비율 |');
  console.log('| --- | --- | --: | --- | --: | --: | --- | --: | --: |');
  const only = process.argv.includes('--changed');
  for (const a of after) {
    const b = bm.get(a.name);
    const same = b && hexOf(b.fg) === hexOf(a.fg) && hexOf(b.bg) === hexOf(a.bg);
    if (only && same && b.ok) continue;
    const bold = (bad, x) => (bad ? `**${x}**` : x);
    const cell = (p) => (p ? [`${hexOf(p.fg)} / ${hexOf(p.bg)}`, bold(p.lc < p.t - 0.05, p.lc.toFixed(1)) + (p.size ? ' △' : ''), bold(p.cr < p.wm - 0.005, p.cr.toFixed(2)) + (!p.wm && p.kind !== 'decor' && p.cr < 3 ? ' †' : '')] : ['(없음)', '', '']);
    console.log(`| ${a.name} | ${KIND[a.kind]} ${size(a)} | ${a.t} | ${cell(b).join(' | ')} | ${cell(a).join(' | ')} |`);
  }
  process.exit(0);
}
const res = run(ref);
let fail = crowded.length, small = 0;
for (const c of crowded) console.log('✗ ' + c);
for (const p of res) {
  if (p.size) small++;
  if (!p.ok) fail++;
  if (!process.argv.includes('--quiet') || !p.ok)
    console.log(`${p.ok ? '  ' : p.size ? '△ ' : '✗ '}${p.name.padEnd(34)} ${hexOf(p.fg)} / ${hexOf(p.bg)}  Lc ${p.lc.toFixed(1).padStart(5)} (목표 ${p.t}${p.worst ? ', ' + p.worst : ''})  ${p.cr.toFixed(2).padStart(5)}:1 (최소 ${p.wm})  ΔE ${p.de.toFixed(3)}${p.dm ? ` (최소 ${p.dm})` : ''}  ${KIND[p.kind]} ${size(p)}`);
}
if (small) console.log(`△ 그 가운데 ${small}쌍은 12px보다 작은 글자: 색이 아니라 글자 크기를 키워야 합니다`);
console.log(fail ? `기준 미달 ${fail}쌍 / ${res.length}쌍` : `기준 통과 (${res.length}쌍)`);
process.exit(fail ? 1 : 0);
