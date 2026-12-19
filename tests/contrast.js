// bun tests/contrast.js [--ref 커밋] [--md] [--diff 커밋]
// 글자·배경과 뜻이 있는 그림·배경 색 쌍의 명도 대비를 잽니다.
//  - APCA Lc (WCAG 3 초안, 0.0.98G-4g 상수): 글자 크기·굵기별 권장값(Bronze Simple Mode)을 넘는지
//  - WCAG 2 대비율: 한국형 웹 콘텐츠 접근성 지침(KWCAG) 2.2 5.4.3의 4.5:1(큰 글자 3:1), 그림은 3:1
// 색은 style.css와 퍼즐 파일에서 그대로 읽습니다 (--ref를 주면 그 커밋의 파일에서).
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
const srgb = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const L = ([r, g, b]) => 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ---------- 색 읽기 ----------
function parseColor(s) {
  s = s.trim();
  let m = /^#([0-9a-f]{3,8})$/i.exec(s);
  if (m) {
    let h = m[1];
    if (h.length <= 4) h = [...h].map((x) => x + x).join('');
    const n = (i) => parseInt(h.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; }
  if (s === 'white' || s === '#fff') return [255, 255, 255, 1];
  if (s === 'black') return [0, 0, 0, 1];
  throw new Error('색을 읽지 못함: ' + s);
}
// 반투명 색을 배경 위에 겹친다
const over = (c, bg) => { const a = c[3] === undefined ? 1 : c[3]; return [0, 1, 2].map((i) => Math.round(c[i] * a + bg[i] * (1 - a))); };

const ref = arg('--ref');
const read = (rel, at = ref) => (at ? execFileSync('git', ['show', `${at}:${rel}`], { cwd: root, encoding: 'utf8' }) : fs.readFileSync(path.join(root, rel), 'utf8'));

// 어두운 화면 덩어리(@media (prefers-color-scheme: dark) { … })를 떼어 낸다: 판 색은 밝은 화면 값으로 재고,
// 화면 글자·단추는 따로 어두운 값으로 한 번 더 잰다
function splitDark(css) {
  const i = css.search(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{/);
  if (i < 0) return [css, ''];
  let k = css.indexOf('{', i) + 1, depth = 1;
  for (; depth && k < css.length; k++) depth += css[k] === '{' ? 1 : css[k] === '}' ? -1 : 0;
  return [css.slice(0, i) + css.slice(k), css.slice(css.indexOf('{', i) + 1, k - 1)];
}
function load(at, dark = false) {
  const [light, darkCss] = splitDark(read('style.css', at).replace(/\/\*[\s\S]*?\*\//g, ''));
  const css = dark ? light + darkCss : light;
  const vars = {}, rules = new Map();
  for (const m of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    const decl = {};
    for (const d of m[2].split(';')) { const i = d.indexOf(':'); if (i > 0) decl[d.slice(0, i).trim()] = d.slice(i + 1).trim(); }
    for (const sel of m[1].split(',').map((x) => x.trim().replace(/\s+/g, ' '))) {
      if (sel === ':root') for (const k in decl) if (k.startsWith('--')) vars[k] = decl[k];
      rules.set(sel, { ...(rules.get(sel) || {}), ...decl });
    }
  }
  const resolve = (v) => v.replace(/var\((--[\w-]+)\)/g, (_, k) => resolve(vars[k]));
  const cssv = (sel, prop, inherit) => {
    const r = rules.get(sel);
    if ((!r || !r[prop]) && inherit) return inherit;
    if (!r || !r[prop]) throw new Error(`style.css에 ${sel} { ${prop} } 없음`);
    return parseColor(resolve(r[prop].replace(/\s*!important/, '')));
  };
  const jsConst = (file, name) => {
    const src = read('js/' + file, at), m = new RegExp(`(?:const|PZ\\.)\\s*${name}\\s*=\\s*([\\[{][^;]*?[\\]}]);`).exec(src);
    if (!m) throw new Error(`${file}에 ${name} 없음`);
    return Function(`return ${m[1]}`)();
  };
  const has = (sel, prop) => !!(rules.get(sel) || {})[prop];
  // 글자 크기(rem). 크기 토큰(var(--fs-…))도 풀어 읽는다. @media 안 값이 뒤에 있으면 그 값(좁은 화면)이 남는다
  const rem = (sel, dflt) => { const m = /([\d.]+)rem/.exec(resolve((rules.get(sel) || {})['font-size'] || '')); return m ? +m[1] : dflt; };
  const unit = (sel, dflt) => { const m = /([\d.]+)px/.exec((rules.get(sel) || {})['font-size'] || ''); return m ? +m[1] : dflt; };
  return { v: (k) => parseColor(resolve(vars[k])), css: cssv, js: jsConst, has, hex: parseColor, rem, unit };
}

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
  const { v, css, js, has, hex } = C;
  const read2 = (rel) => read(rel, at);
  const W = hex('#fff'), paper = v('--paper'), card = v('--card'), ink = v('--ink');
  const sel = css('.cell.sel', 'fill');
  const out = [];
  const add = (name, fg, bg, kind, px = 0, w = 400) => out.push({ name, fg: over(fg, bg), bg, kind, px, w });
  // 화면 글자
  add('본문 글자 / 바탕', ink, paper, 'body', 16, 400);
  add('목록 안내문 (.lead)', css('.lead', 'color'), paper, 'body', C.rem('.lead', 1.1) * 16, 400);
  add('만든 분들 설명 (.creditrow dd)', css('.creditrow dd', 'color'), paper, 'text', C.rem('.creditrow dd', 1) * 16, 400);
  add('바닥글 (.foot)', css('.foot', 'color'), paper, 'text', C.rem('.foot', 1) * 16, 400);
  add('카드 제목 / 카드', ink, card, 'text', C.rem('.cardtitle', 1.375) * 16, 800);
  add('카드 설명 (.cardsub)', css('.cardsub', 'color'), card, 'text', C.rem('.cardsub', 1) * 16, 400);
  add('푼 문제 수 (.cardbadge)', css('.cardbadge', 'color'), card, 'text', C.rem('.cardbadge', 0.85) * 16, 700);
  add('이어 풀기 (.cardresume)', css('.cardresume', 'color'), card, 'text', C.rem('.cardresume', 0.875) * 16, 700);
  add('규칙 창 글 (.rlist) / 창', ink, paper, 'body', C.rem('.rlist', 1) * 16, 400);
  add('규칙 창 키보드 안내 (.keyhelp) / 창', css('.keyhelp', 'color', ink), paper, 'body', C.rem('.keyhelp', 1) * 16, 400);
  add('규칙 단추 (.rulesbtn)', css('.rulesbtn', 'color'), css('.rulesbtn', 'background'), 'text', C.rem('.rulesbtn', 1) * 16, 700);
  add('난이도 단추 / 카드', ink, card, 'text', C.rem('.chip', 0.875) * 16, 700);
  add('난이도 크기 (.chip small)', css('.chip small', 'color', ink), card, 'text', C.rem('.chip small', 0.8125) * 16, 500);
  add('고른 난이도 (.chip.on)', css('.chip.on', 'color'), css('.chip.on', 'background'), 'text', C.rem('.chip', 0.875) * 16, 700);
  add('고른 난이도 크기 (.chip.on small)', css('.chip.on small', 'color'), css('.chip.on', 'background'), 'text', C.rem('.chip small', 0.8125) * 16, 500);
  add('상태 줄 (.status)', css('.status', 'color'), paper, 'text', 16, 400);
  add('단추 (.btn)', css('.btn', 'color'), css('.btn', 'background'), 'text', C.rem('.btn', 1.0625) * 16, 700);
  add('주 단추 (.btn.primary)', css('.btn.primary', 'color'), css('.btn.primary', 'background'), 'text', C.rem('.btn', 1.0625) * 16, 700);
  add('완료 창 시간 (.donetime)', css('.donetime', 'color'), paper, 'text', C.rem('.donetime', 1.0625) * 16, 400);
  add('알림 (.toast)', css('.toast', 'color'), css('.toast', 'background'), 'text', 16, 400);
  add('초점 테두리 / 바탕', v('--accent'), paper, 'fine');
  add('초점 테두리 / 카드', v('--accent'), card, 'fine');
  add('알림 닫기 초점 / 알림', v('--on-ink'), css('.toast', 'background'), 'fine');
  if (chromeOnly) return out;
  // 판 공통
  add('주어진 수 / 칸', ink, css('.cell', 'fill'), 'text', 22.8, 800);
  add('주어진 수 / 고른 칸', ink, sel, 'text', 22.8, 800);
  add('써넣은 수 (.num.user) / 칸', v('--accent'), css('.cell', 'fill'), 'text', 22.8, 700);
  add('써넣은 수 / 고른 칸', v('--accent'), sel, 'text', 22.8, 700);
  add('써넣은 수 / 같은 수 칸', v('--accent'), css('.cell.same', 'fill'), 'text', 22.8, 700);
  add('틀린 수 (.num.err) / 칸', v('--bad'), css('.cell', 'fill'), 'text', 22.8, 700);
  add('틀린 수 / 고른 칸', v('--bad'), sel, 'text', 22.8, 700);
  add('판 테두리 (.frame) / 칸', ink, css('.cell', 'fill'), 'fine');
  add('칸 격자 (.cell 선) / 칸', css('.cell', 'stroke'), css('.cell', 'fill'), 'decor');
  add('키보드 커서 / 칸', v('--accent'), W, 'fine');
  add('오류 점선 (빨강) / 칸', v('--bad'), W, 'fine');
  // 빌딩 세우기·부등호
  add('빌딩 단서 / 바탕', ink, paper, 'text', 24, 800);
  add('부등호 / 바탕', ink, paper, 'text', 18.6, 800);
  add('틀린 단서 / 바탕', v('--bad'), paper, 'text', 24, 800);
  // 조각 스도쿠
  for (const [i, t] of js('jigsaw.js', 'TINTS').entries()) {
    add(`조각 스도쿠 구역색 ${i + 1} ${t}: 주어진 수`, ink, hex(t), 'text', 23.4, 800);
    add(`조각 스도쿠 구역색 ${i + 1}: 써넣은 수`, v('--accent'), hex(t), 'text', 23.4, 700);
    add(`조각 스도쿠 구역색 ${i + 1}: 틀린 수`, v('--bad'), hex(t), 'text', 23.4, 700);
    add(`조각 스도쿠 구역색 ${i + 1}: 구역 벽`, ink, hex(t), 'fine');
  }
  // 왕관 놓기
  for (const [i, t] of js('queens.js', 'REGION_COLORS').entries()) {
    add(`왕관 구역색 ${i + 1} ${t}: 손으로 놓은 ×`, css('.qx', 'stroke'), hex(t), 'fine');
    add(`왕관 구역색 ${i + 1}: 저절로 생긴 ×`, css('.qx.auto', 'stroke'), hex(t), 'fine');
    add(`왕관 구역색 ${i + 1}: 왕관`, ink, hex(t), 'fine');
    add(`왕관 구역색 ${i + 1}: 틀린 왕관`, v('--bad'), hex(t), 'fine');
  }
  // 같은 숫자 잇기
  for (const [i, t] of js('common.js', 'COLORS').entries()) {
    add(`선 색 ${i + 1} ${t}: 선 / 칸`, hex(t), over(hex(t + '22'), W), 'solid');
    add(`선 색 ${i + 1}: 끝 동그라미 테두리 / 흰 바탕`, hex(t), W, 'fine');
  }
  add('같은 숫자 잇기 끝 숫자 / 흰 동그라미', hex('#000'), css('.end', 'fill'), 'text', 22.8, 700);
  // 칸 나누기
  add('칸 나누기 맞은 조각의 수', ink, over(css('.piece.good', 'fill'), W), 'text', 23.4, 800);
  add('칸 나누기 틀린 조각의 수', ink, over(css('.piece.bad', 'fill'), W), 'text', 23.4, 800);
  add('칸 나누기 맞은 조각 테두리', v('--good'), over(css('.piece.good', 'fill'), W), 'fine');
  add('칸 나누기 틀린 조각 테두리', v('--bad'), over(css('.piece.bad', 'fill'), W), 'fine');
  add('칸 나누기 끄는 중 크기 글자', css('.dragsize', 'fill'), over(css('.piece.drag', 'fill'), W), 'text', 15.6, 800);
  add('칸 나누기 끄는 중 테두리', css('.piece.drag', 'stroke'), over(css('.piece.drag', 'fill'), W), 'fine');
  add('칸 나누기 검은 칸 / 칸', css('.sblock', 'fill'), W, 'solid');
  // 섬 잇기
  add('섬 숫자 / 섬', ink, css('.island', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 고른 섬', ink, css('.island.sel', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 다 이은 섬', ink, css('.island.ok', 'fill'), 'text', 18.7, 700);
  add('섬 숫자 / 넘친 섬', ink, css('.island.err', 'fill'), 'text', 18.7, 700);
  add('다 이은 섬 테두리', v('--good'), css('.island.ok', 'fill'), 'fine');
  add('다리 / 바탕', ink, W, 'fine');
  add('격자 점 (.dot) / 바탕', css('.dot', 'fill'), W, 'decor');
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
  add('보이는 칸: 틀린 숫자 / 파랑', css('.seennum.err', 'fill'), s1, 'text', 21.8, 700);
  add('보이는 칸: 파랑 / 빈칸', s1, s0, 'solid');
  add('보이는 칸: 벽 / 빈칸', s2, s0, 'solid');
  add('보이는 칸: 파랑 / 벽', s1, s2, 'solid');
  add('보이는 칸: 주어진 칸 점 / 파랑', css('.pin.light', 'fill'), s1, 'fine');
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
  // 겹친 숫자 지우기
  add('겹친 숫자: 숫자 / 칸', css('.hnum', 'fill'), css('.hcell', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: 지운 칸 숫자 / 지운 칸', css('.hnum.off', 'fill'), css('.hcell.off', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: 숫자 / 틀린 칸', css('.hnum', 'fill'), css('.hcell.err', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: 지운 칸 숫자 / 틀린 지운 칸', css('.hnum.off', 'fill'), css('.hcell.off.err', 'fill'), 'text', 24.4, 700);
  add('겹친 숫자: ○ / 칸', css('.hring', 'stroke'), css('.hcell', 'fill'), 'fine');
  add('겹친 숫자: 지운 칸 / 칸', css('.hcell.off', 'fill'), css('.hcell', 'fill'), 'solid');
  // 진주 고리
  add('진주 고리: 선 / 칸', css('.mline', 'stroke'), W, 'fine');
  add('진주 고리: 완성된 선 / 칸', css('.mline.done', 'stroke'), W, 'fine');
  add('진주 고리: 흰 진주 테두리 / 칸', css('.pearl', 'stroke'), W, 'fine');
  add('진주 고리: 검은 진주 / 칸', css('.pearl.black', 'fill'), W, 'solid');
  // 블록 밀기
  const kbed = css('.kbed', 'fill');
  for (const [k, t] of Object.entries(js('klotski.js', 'COLORS'))) add(`블록 밀기 블록 ${k} ${t} / 판`, hex(t), kbed, 'solid');
  add('블록 밀기 출구 점선 / 판', css('.kgoal', 'stroke'), kbed, 'fine');
  add('블록 밀기 벽 / 바탕', css('.kwall', 'stroke'), paper, 'fine');
  // 블록 기울이기
  const tcell = css('.tcell', 'fill');
  add('블록 기울이기 벽 / 칸', css('.twall', 'fill'), tcell, 'solid');
  for (const [i, t] of js('tilt.js', 'COLORS').entries()) {
    add(`블록 기울이기 블록 ${i + 1} ${t} / 칸`, hex(t), tcell, 'solid');
    add(`블록 기울이기 목표 테두리 ${i + 1} / 칸`, hex(t), over(css('.ttarget', 'fill'), tcell), 'fine');
    if (has('.tnum', 'font-size')) add(`블록 기울이기 블록 ${i + 1} 번호`, hex(js('tilt.js', 'NUMS')[i]), hex(t), 'text', C.unit('.tnum', 6) * 4.35, 800);
  }
  if (has('.ttnum', 'fill')) add('블록 기울이기 목표 칸 번호 / 칸', css('.ttnum', 'fill'), tcell, 'text', C.unit('.ttnum', 4) * 4.35, 800);
  // 배관 돌리기
  const pcell = css('.pcell', 'fill');
  add('배관: 물 안 닿은 관 / 칸', css('.pipe', 'stroke'), pcell, 'solid');
  add('배관: 물 닿은 관 / 칸', css('.ptile.lit .pipe', 'stroke'), pcell, 'solid');
  add('배관: 다 이은 관 / 칸', css('.ptile.done .pipe', 'stroke'), pcell, 'solid');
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
  for (const [k, t] of Object.entries(js('lits.js', 'TINT'))) {
    add(`네 칸 조각 ${k} ${t}: 모양 글자`, css('.lletter', 'fill'), hex(t), 'text', C.unit('.lletter', 4) * 3.9, 800);
    add(`네 칸 조각 ${k}: 칸 / 빈칸`, hex(t), css('.lcell', 'fill'), 'solid');
  }
  // 체스 말로 밝히기
  if (has('.ccell', 'fill')) {
    add('체스: 밝힌 칸 / 어두운 칸', css('.ccell.lit', 'fill'), css('.ccell', 'fill'), 'solid');
    add('체스: 벽 / 어두운 칸', css('.cwall', 'fill'), css('.ccell', 'fill'), 'solid');
    add('체스: 말 / 어두운 칸', css('.cpiece', 'fill'), css('.ccell', 'fill'), 'text', C.unit('.cpiece', 7.6) * 4.9, 400);
    add('체스: 말 / 밝힌 칸', css('.cpiece', 'fill'), css('.ccell.lit', 'fill'), 'text', C.unit('.cpiece', 7.6) * 4.9, 400);
    add('체스: 키보드 커서 / 어두운 칸', v('--accent'), css('.ccell', 'fill'), 'fine');
    add('체스: 고른 말 단추', hex('#fff'), ink, 'text', 16.8, 700);
  }
  // 셈 길 찾기: 6×6 판이 375px 화면(판 폭 343px)에서 단위 하나가 5.5px. 숫자·기호는 반투명(80%) 길 선 위에도 놓인다
  if (has('.ssign', 'fill')) {
    const u = 343 / 62, sg = css('.ssign', 'fill'), alpha = (t, a) => [...hex(t).slice(0, 3), a];
    add('셈 길: 숫자 / 칸', ink, W, 'text', +(C.unit('.snum', 6) * u).toFixed(1), 700);
    add('셈 길: 기호 / 기호 칸', css('.ssym', 'fill'), sg, 'text', +(C.unit('.ssym', 6.6) * u).toFixed(1), 700);
    for (const [i, t] of js('common.js', 'COLORS').entries()) {
      const tint = over(hex(t + '24'), W), line = over(alpha(t, 0.8), tint);
      add(`셈 길 ${i + 1} ${t}: 길 선 / 칠한 칸`, line, tint, 'solid');
      // 길 선 위의 숫자·기호는 흰 테두리(.snum·.ssym의 stroke) 위에 놓인다
      add(`셈 길 ${i + 1}: 숫자·기호 / 길 선 위 흰 테두리`, ink, css('.snum', 'stroke'), 'text', +(C.unit('.snum', 6) * u).toFixed(1), 700);
      add(`셈 길 ${i + 1}: 흰 테두리 / 길 선 (글자 둘레가 보이는지)`, css('.snum', 'stroke'), line, 'decor');
      add(`셈 길 ${i + 1}: 끝점 고리 / 칠한 칸`, hex(t), tint, 'solid');
      add(`셈 길 ${i + 1}: 길 값 / 칠한 칸`, css('.sval', 'fill'), tint, 'text', +(C.unit('.sval', 3) * u).toFixed(1), 800);
      add(`셈 길 ${i + 1}: 맞지 않는 길 값 / 칠한 칸`, css('.sval.err', 'fill'), tint, 'text', +(C.unit('.sval', 3) * u).toFixed(1), 800);
    }
    add('셈 길: 목표 수', ink, card, 'text', 20, 700);
    add('셈 길: 맞춘 목표 수', hex('#fff'), ink, 'text', 20, 700);
    add('셈 길: 목표 숫자 개수', ink, card, 'text', C.rem('.stargets small', 0.8125) * 16, 600);
    add('셈 길: 맞춘 목표 숫자 개수', v('--on-ink'), ink, 'text', C.rem('.stargets small', 0.8125) * 16, 600);
  }
  return out;
}

function run(at) {
  const dark = splitDark(read('style.css', at))[1] ? pairs(load(at, true), at, true).map((p) => ({ ...p, name: '어두운 화면: ' + p.name })) : [];
  return [...pairs(load(at), at), ...dark].map((p) => {
    const lc = apca(p.fg, p.bg), cr = ratio(p.fg, p.bg), t = target(p.kind, p.px, p.w), wm = wcagMin(p.kind, p.px, p.w);
    // 12px보다 작은 글자는 어떤 색으로도 권장값(목표 100)에 못 미친다: 실패다 (글자를 키워야 한다). size는 그 까닭을 적으려고 둔다
    const okLc = Math.abs(lc) >= t - 0.05, okCr = cr >= wm - 0.005;
    return { ...p, lc: Math.abs(lc), cr, t, wm, size: t === 100 && !okLc, ok: okLc && okCr };
  });
}
const hexOf = (c) => '#' + c.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('');
const KIND = { body: '본문', text: '글자', fine: '가는 그림', solid: '꽉 찬 그림', decor: '구분선' };
const size = (p) => (p.px ? `${p.px}px/${p.w}` : '');

if (require.main !== module) { module.exports = { apca, ratio, parseColor, over, target }; return; }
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
let fail = 0, small = 0;
for (const p of res) {
  if (p.size) small++;
  if (!p.ok) fail++;
  if (!process.argv.includes('--quiet') || !p.ok)
    console.log(`${p.ok ? '  ' : p.size ? '△ ' : '✗ '}${p.name.padEnd(34)} ${hexOf(p.fg)} / ${hexOf(p.bg)}  Lc ${p.lc.toFixed(1).padStart(5)} (목표 ${p.t})  ${p.cr.toFixed(2).padStart(5)}:1 (최소 ${p.wm})  ${KIND[p.kind]} ${size(p)}`);
}
if (small) console.log(`△ 그 가운데 ${small}쌍은 12px보다 작은 글자: 색이 아니라 글자 크기를 키워야 합니다`);
console.log(fail ? `기준 미달 ${fail}쌍 / ${res.length}쌍` : `기준 통과 (${res.length}쌍)`);
process.exit(fail ? 1 : 0);
