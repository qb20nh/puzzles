// 테마 고르기 (js/theme/): 사용자가 고를 때만 받아서 켠다. 이 모듈은 고르는 창과 설정만 맡고, 공통 엔진은 js/theme/theme.js다.
// HTML-in-Canvas(크롬 157부터)가 없는 브라우저에서는 단추를 보이지 않는다
import { $, HOME, scriptURL, useSpare, openTop, drawn } from './dom.js';
import { themeOf, setTheme, themesGot, addTheme, glassClear, setGlassClear, tone, setTone } from './store.js';
import { toast } from './toast.js';

/** 테마 목록. kb: 이 테마만의 크기. font: 윈도우가 아닌 기기에서 함께 받는 글꼴(유리 테마의 것). 테마를 더할 때는 여기에 한 줄, js/theme/에 <이름>.js와 <이름>.css를 더한다 parts: 이 테마의 파일이 뒤늦게 부르는 파일들 (ahead). jobs: 일꾼이 만들 것들 [파일, 넘길 값] (work). @type {Record<string, { title: string, note: string, font?: number, bits?: boolean, kb: number, parts: string[], jobs?: [string, any][] }>} */
const THEMES = {
  glass: { title: '투명', note: '뒤가 비치고 휘어 보이는 단추', bits: true, parts: ['glass.woff2'], kb: 93 },
  material: { title: '추상', note: '둥글고 말랑한 도형과 부드러운 색', bits: true, parts: ['material.woff2', 'material-latin.woff2'], kb: 96 },
  winui: { title: '모던', note: '반듯한 네모와 은은한 색', font: 81, bits: true, parts: [], kb: 11 },
  c64: { title: '레트로', note: '사무실에 놓인 브라운관 모니터', parts: ['c64.woff2', 'c64-small.woff2'], kb: 40 },
  crayon: { title: '크레용', note: '도화지에 크레용으로 그린 그림', parts: ['crayon-draw.js', 'crayon.bin', 'crayon.woff2'], jobs: [['crayon-paper.js', 0], ['crayon-paper.js', 1]], kb: 62 },
  aero: { title: '맑음', note: '맑은 하늘과 물방울, 반들거리는 단추', font: 81, parts: [], kb: 29 },
};
const BITS = 10; // 판의 조각을 그리는 파일(js/theme/pieces.js)의 크기(KB). bits가 있는 테마들이 함께 쓴다
const SHARED = 64; // 처음 한 번만 받는 공통 파일의 크기(KB). 이 수와 kb는 tests/check.js가 확인한다
/** 머티리얼 테마의 색. 값은 색상(oklch)이고 0보다 작으면 퍼즐마다 다르다 */
const TONES = { 파랑: 258, 청록: 200, 초록: 150, 노랑: 95, 주황: 55, 빨강: 25, 분홍: 350, 보라: 300, '퍼즐마다 다르게': -1 };

const button = $('btheme'), sheet = /** @type {HTMLDialogElement} */ ($('themedlg')), list = $('themes');
const forced = matchMedia('(forced-colors: active)'), solid = matchMedia('(prefers-reduced-transparency: reduce)'), sharp = matchMedia('(prefers-contrast: more)');
/** 켜져 있는 테마. open: 덮은 막이 걷히기 시작할 때, close: 끄기 전에 하는 연출 (브라운관을 켜고 끄는 c64) @type {{ name: string, off(): void, set(options: any): void, open?: () => Promise<any>, close?: () => Promise<any> } | null} */
let live = null;
let busy = '';
/** 받는 중인 테마의 차례. 다른 것을 고르면 바뀌어, 먼저 고른 것은 다 받아도 켜지지 않는다. 0이면 받는 중이 아니다 (켜고 끄는 도중에는 그만둘 수 없다) */
let fetching = 0, turns = 0, waiting = 0; // waiting: 아직 끝나지 않은 받기의 수 (그만둔 것까지)
/** 켜고 끄는 도중에 고른 것. 끝나면 이어서 한다 @type {string | null} */
let next = null;
/** 받던 것을 그만둔다 @returns {boolean} 그만둘 것이 있었는지 */
const giveUp = () => { if (!fetching) return false; fetching = 0; busy = ''; step(); return true; };
const windows = /** @type {any} */ (navigator).userAgentData?.platform === 'Windows';

const supported = () => {
  const c = /** @type {any} */ (document.createElement('canvas'));
  c.setAttribute('content', 'drawable'); // 옛 크롬의 시험판은 메서드만 있고 이 속성을 모른다
  return c.content === 'drawable' && 'texElementSubImage2D' in WebGL2RenderingContext.prototype;
};
/** 고른 적이 없으면 기기의 설정(투명 효과 끄기)을 따른다 */
const clearNow = () => glassClear() ?? !solid.matches;
const options = () => ({ clear: clearNow(), tone: tone() });

// ---------- 고르는 창 ----------
/** @type {(() => void)[]} */
const redo = [];
const make = (tag, cls, text = '') => { const el = document.createElement(tag); el.className = cls; el.textContent = text; return el; };

// ---------- 기다리는 표지 ----------
// 테마를 고른 채 사이트를 열거나, 받는 동안 테마 창을 닫으면 아무 일도 없는 것처럼 보인다. 그래서 맨 위의 막대와 글로 어디까지 왔는지 알린다.
// 막대는 정말로 끝난 몫만큼 찬다: 파일 받기, 셰이더 번역(일꾼, 또는 js/theme/theme.js의 compile이 pz-step으로 알린다), 그래픽 깨우기, 켜기
const PART = { files: .4, shaders: .4, gpu: .1 };
const stage = { files: 0, gpu: 0, shaders: 0 };
const sign = make('div', 'themewait'), signText = make('span', '');
sign.setAttribute('role', 'status'); sign.append(make('i', ''), signText);
let slowly = 0, late = false; // 연결이 느리다고 알릴 때
const waitText = () => (stage.files < 1 ? (late ? '받는 중… (연결이 느립니다)' : '받는 중…') : '켜는 중…');
/** 끝난 몫을 적고 표지를 고친다 @param {Partial<typeof stage>} [more] */
const step = (more) => {
  Object.assign(stage, more);
  const on = busy && busy !== 'off', done = String(Object.entries(PART).reduce((sum, [k, part]) => sum + part * stage[k], .04));
  if (!on) { clearTimeout(slowly); slowly = 0; late = false; sign.remove(); return; }
  slowly ||= setTimeout(() => { late = true; step(); show(); }, 6000);
  if (!sign.isConnected) document.body.append(sign);
  sign.classList.toggle('aside', sheet.open); // 창이 떠 있으면 고른 항목에 보인다
  sign.style.setProperty('--done', done); /** @type {HTMLElement | null} */ (list.querySelector('[aria-busy]'))?.style.setProperty('--done', done);
  const text = `${THEMES[busy].title} 테마 ${waitText()}`;
  if (signText.textContent !== text) { signText.textContent = text; show(); }
};
document.addEventListener('pz-step', (e) => { if (stage.files === 1) step({ shaders: Math.max(stage.shaders, /** @type {CustomEvent} */ (e).detail) }); }); // 그만둔 테마의 것은 새로 고른 것의 준비가 여기까지 오기 전에 끝난다
function build() {
  const pick = (name, title, note) => {
    const b = /** @type {HTMLButtonElement} */ (make('button', 'themeopt')), state = make('span', 'themestate');
    b.type = 'button'; b.dataset.name = name; b.append(make('b', '', title), make('span', 'themenote', note), state);
    b.addEventListener('click', () => choose(name));
    redo.push(() => {
      const on = (live ? live.name : '') === name, t = THEMES[name], got = themesGot();
      b.setAttribute('aria-pressed', String(on)); b.autofocus = on; // 창을 열면 지금 켜진 것에 초점이 간다. 없으면 굴러가는 가운데(.sheetbody)가 받아 네모난 테두리가 생긴다
      const mine = !!busy && busy === name;
      if (mine) b.setAttribute('aria-busy', 'true'); else { b.removeAttribute('aria-busy'); b.style.removeProperty('--done'); }
      state.classList.toggle('waits', mine);
      state.textContent = mine ? waitText() : on ? '켜짐' : !t || got.includes(name) ? '' : `받기 ${t.kb + (windows || got.includes('glass') ? 0 : t.font || 0) + (got.length ? 0 : SHARED) + (t.bits && !got.some((n) => THEMES[n]?.bits) ? BITS : 0)}KB`;
    });
    list.append(b);
  };
  pick('', '기본', '기본 HTML 스타일');
  for (const [name, t] of Object.entries(THEMES)) pick(name, t.title, t.note);
  const clear = /** @type {HTMLButtonElement} */ (make('button', 'btn themeclear')); clear.type = 'button';
  clear.addEventListener('click', () => { setGlassClear(!clearNow()); live?.set(options()); show(); });
  const tones = make('div', 'tones'); tones.setAttribute('role', 'group'); tones.setAttribute('aria-label', '테마 색');
  for (const [name, hue] of Object.entries(TONES)) {
    const b = /** @type {HTMLButtonElement} */ (make('button', 'tone' + (hue < 0 ? ' many' : ''))); b.type = 'button'; b.title = name; b.setAttribute('aria-label', name); b.style.setProperty('--tone', String(hue));
    b.addEventListener('click', () => { setTone(hue); live?.set(options()); show(); });
    redo.push(() => b.setAttribute('aria-pressed', String(tone() === hue)));
    tones.append(b);
  }
  redo.push(() => {
    clear.hidden = live?.name !== 'glass' || sharp.matches; // 대비를 높인 화면에서는 늘 불투명하다
    clear.textContent = clearNow() ? '단추를 불투명하게' : '단추를 투명하게';
    tones.hidden = live?.name !== 'material';
  });
  list.after(tones, clear);
}
const show = () => { for (const f of redo) f(); };

// ---------- 받기 ----------
const styles = (name) => new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HOME + 'js/theme/' + name + '.css';
  link.onload = () => resolve(link);
  link.onerror = () => { link.remove(); reject(new Error(name + '.css')); };
  if (name === 'theme') document.head.insertBefore(link, document.querySelector('link[rel=stylesheet][href*="js/theme/"]')); else document.head.append(link); // 공통 규칙은 늘 테마의 것보다 앞에
});
/** 테마의 파일이 차례로 부를 파일들을 처음부터 함께 받는다. 앞의 것을 읽은 다음에야 부르면 먼 서버에서는 오가는 시간(0.3초쯤)이 세 번 든다 @param {string} name */
const ahead = (name) => {
  const t = THEMES[name], list = [...t.parts]; let came = 0;
  if (name !== 'c64') list.push('noise.bin');
  list.push('theme.js', 'scale.js');
  if (t.bits) list.push('pieces.js');
  if (t.font && !windows) list.push('glass.woff2');
  for (const file of list) {
    const link = document.createElement('link'), js = file.endsWith('.js');
    link.rel = js ? 'modulepreload' : 'preload'; link.href = HOME + 'js/theme/' + file; link.crossOrigin = 'anonymous';
    if (!js) link.as = file.endsWith('.woff2') ? 'font' : 'fetch';
    link.onload = link.onerror = () => { link.remove(); if (busy === name) step({ files: Math.max(stage.files, ++came / (list.length + 1)) }); }; // 못 받았으면 쓰는 쪽이 다시 받는다
    document.head.append(link);
  }
};
/** 첫 화면이 그려졌는지. 사이트를 열며 테마를 켤 때 그래픽 장치를 먼저 붙잡으면 첫 화면이 1초 넘게 늦어지므로, 그린 다음에 깨운다 */
const painted = () => new Promise((resolve) => {
  if (document.hidden) { resolve(0); return; } // 가려진 탭은 그리지 않는다
  setTimeout(resolve, 6000);
  try { new PerformanceObserver((_, o) => { o.disconnect(); resolve(0); }).observe({ type: 'paint', buffered: true }); } catch (e) { resolve(0); }
});
let warm = /** @type {{ awake: Promise<any>, quiet: (wanted: () => boolean) => Promise<void>, compile: (shaders: any, tell: (part: number) => void) => Promise<any[]>, rest: () => void } | null} */ (null);
/** 그래픽 장치를 뒤에서 깨운다 (까닭은 js/warm.js에). 테마 창을 열 때 시작해, 고를 때는 끝나 있게 한다. 깨우지 못해도 화면에서 여는 것이 느릴 뿐이므로 알리지 않는다 */
const wakeGL = () => {
  if (warm) return warm;
  let w = /** @type {Worker | null} */ (null);
  let answered = (_) => {}, parts = (/** @type {number} */ _, /** @type {number} */ __) => {}, dead = () => {}, all = () => {}, last = /** @type {Promise<any>} */ (Promise.resolve());
  const awake = new Promise((resolve) => {
    const hang = setTimeout(() => { w?.terminate(); w = null; resolve(0); dead(); all(); }, 4000); // 일꾼의 파일이 매달렸다: 기다리지 않고 화면이 스스로 한다
    answered = (v) => { clearTimeout(hang); resolve(v); };
    try {
      w = new Worker(scriptURL('js/warm.js'));
      w.onmessage = ({ data }) => { if (data?.part) parts(data.part, data.speed); else if (data?.rest) all(); else answered(data?.took || 0); };
      w.onerror = () => { w = null; answered(0); dead(); all(); };
    } catch (e) { resolve(0); }
  });
  /** 셰이더를 뒤에서 먼저 번역해 둔다. 너무 오래 걸리면 그냥 넘어간다: 화면이 스스로 번역한다. 돌려주는 것은 [나중에 와도 되는 것(later)을 시작하는 함수, 그래픽 장치의 빠르기]다. 함수로 주는 까닭: 저절로 시작하면 quiet가 그것까지 기다리고, 화면이 WebGL을 열다가 멈춘다 */
  const compile = (shaders, tell) => (last = new Promise((resolve) => {
    const rest = /** @type {any[]} */ ([() => (last = new Promise((r) => { all = () => r(undefined); setTimeout(all, 8000); if (w) w.postMessage('later'); else all(); }))]);
    if (!w) { resolve(rest); return; }
    const late = setTimeout(() => resolve(rest), 8000);
    dead = () => { clearTimeout(late); resolve(rest); };
    parts = (part, speed) => { tell(part); if (part === 1) { rest[1] = speed; dead(); } };
    w.postMessage(shaders);
  }));
  /** 그래픽 쪽이 한가해질 때까지 기다린다. 브라우저를 막 열면 화면을 처음 그릴 셰이더를 준비하느라 1~2초 동안 0.2~0.7초짜리 일이 줄줄이 이어진다.
      그 틈에 화면에서 WebGL을 열면 줄이 끝날 때까지 멈춘다. 한 번의 대답은 일과 일 사이에 끼었을 수 있으므로 두 번 이어 바로 대답해야 한가한 것으로 본다.
      묻기 전에 장면을 셋 보낸다: 방금 고친 화면(진행 막대 등)은 한두 장면 뒤에야 그래픽 쪽에 닿고, 처음 보는 그림이면 준비에 0.2초가 든다. 그보다 먼저 물으면 한가하다는 대답을 받고 WebGL을 열다가 그 준비가 끝날 때까지 멈춘다 */
  const quiet = async (wanted) => {
    const until = performance.now() + 4000;
    const frame = () => new Promise((r) => { if (document.hidden) setTimeout(r, 50); else { requestAnimationFrame(r); setTimeout(r, 500); } }); // 바쁠수록 장면이 늦게 온다. 짧게 끊으면 정작 바쁠 때 기다리지 않는다
    for (let ok = 0; ok < 2 && (await awake, w) && wanted() && performance.now() < until;) {
      for (let i = 0; i < 3; i++) await frame();
      const took = await new Promise((r) => { setTimeout(r, 1000, 1000); if (w) { answered = r; w.postMessage(0); } });
      ok = took < 30 ? ok + 1 : 0;
    }
  };
  return (warm = { awake, quiet, compile, rest: () => { warm = null; last.then(() => { w?.terminate(); w = null; }); } }); // 맡긴 번역은 마저 하고 끝낸다
};
/** @type {Record<string, Promise<any>>} */
const files = {};
/** 아직 오지 않은 파일들 */
const coming = new Set();
/** 한 번 받은 파일은 다시 받지 않는다. 받지 못한 것만 다음에 다시 */
const once = (key, get) => {
  if (!files[key]) { coming.add(key); files[key] = get().then((v) => { coming.delete(key); return v; }, (e) => { coming.delete(key); delete files[key]; throw e; }); }
  return files[key];
};
/** 일꾼에게 한 번만 시킨다. 다른 파일을 기다릴 까닭이 없으므로 고르자마자 시작해 두고(jobs), 테마는 ready에서 같은 것을 불러 결과를 받는다 @param {string} file @param {any} what */
const work = (file, what) => once(file + ' ' + what, () => new Promise((done, fail) => {
  const w = new Worker(scriptURL('js/theme/' + file));
  w.onmessage = ({ data }) => { w.terminate(); done(data); };
  w.onerror = (e) => { w.terminate(); fail(new Error(e.message || file)); };
  w.postMessage(what);
}));
const load = async (name) => {
  const [m] = await Promise.all([once(name, () => import(HOME + 'js/theme/' + name + '.js')), once('theme.css', () => styles('theme')), once(name + '.css', () => styles(name))]);
  return m;
};
const PATIENCE = 40000; // 받기와 준비가 이만큼(ms) 걸리면 매달린 것으로 본다
const letGL = (made) => made?.gl.getExtension('WEBGL_lose_context')?.loseContext(); // 쓰지 않게 된 그래픽 연결을 놓는다: 크롬은 열여섯 개가 넘으면 앞의 것을 끊는다
/** 받아서 켤 준비까지. 파일 하나가 매달리면 '받는 중'에서 헤어나지 못해 다른 테마도 고를 수 없으므로, 오래 걸리면 그만두고 다음에는 사본에서 받는다 @param {string} name @param {() => boolean} wanted 아직 이 테마를 켜려는지 */
const fetchTheme = (name, wanted) => new Promise((resolve, reject) => {
  let late = false;
  waiting++;
  const timer = setTimeout(() => { late = true; useSpare(); for (const key of coming) delete files[key]; coming.clear(); reject(new Error('오래 걸림')); }, PATIENCE);
  if (!files[name]) ahead(name);
  const jobs = (THEMES[name].jobs || []).map(([file, what]) => { const got = work(file, what); got.catch(() => {}); return /** @type {const} */ ([file + ' ' + what, got]); }); // 잘못되면 ready가 알린다
  const go = () => { if (!wanted()) throw new Error('stopped'); };
  const gpu = live ? Promise.resolve(null) : painted().then(() => (wanted() ? wakeGL() : null)); // 켜 둔 테마가 있으면 이미 깨어 있다
  load(name).then(async (m) => {
    go(); step({ files: 1 });
    const idle = (async () => { // 그래픽 쪽이 셰이더를 다 번역하고 한가해질 때까지. 그동안 테마는 그래픽이 필요 없는 준비(글꼴, 노이즈)를 한다
      const g = await gpu; go();
      const rest = g ? await g.compile(m.shaders(), (part) => { if (wanted()) step({ shaders: part }); }) : [];
      if (g) { await g.quiet(wanted); go(); }
      step({ gpu: 1 }); return rest;
    })();
    const made = await m.ready(work, idle);
    if (late) letGL(made); else resolve({ m, made });
  }).catch(reject).finally(() => { clearTimeout(timer); if (!--waiting) warm?.rest(); for (const [key, got] of jobs) if (files[key] === got) delete files[key]; }); // 만든 것은 그래픽 장치로 넘어갔다. 쥐고 있으면 테마를 꺼도 8MB가 남는다
});

// ---------- 켜고 끄기 ----------
/** 켜고 끌 때 바탕색으로 덮였다가 새 모습이 드러난다. 화면 전체의 투명도를 바꾸면 크롬이 처음에 0.2초 멈추므로 단색 막을 덮는다.
    startViewTransition은 바뀌는 동안 누른 것을 버리므로 쓰지 않는다 @param {() => void | Promise<void>} change */
/** @param {() => any} change @param {boolean} [boot] 사이트를 열며 켤 때는 어서 보이는 것이 먼저이므로 짧게 */
const blend = async (change, boot = false) => {
  const slow = document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : boot ? .55 : 1;
  const cover = make('div', ''); cover.style.cssText = 'position:fixed;inset:0;z-index:99'; cover.style.background = getComputedStyle(document.documentElement).backgroundColor; // 덮은 다음에 색이 튀지 않게 지금 색으로 굳힌다
  const word = make('div', 'loading go coverword', busy === 'off' ? '끄는 중…' : '켜는 중…'); word.setAttribute('aria-hidden', 'true'); cover.append(word); // 오래 덮여 있을 때만 나타난다 (style.css)
  document.body.append(cover);
  await cover.animate({ opacity: [0, 1] }, { duration: 110 * slow, easing: 'ease-in', fill: 'forwards' }).finished;
  try { await change(); } finally { live?.open?.(); cover.style.pointerEvents = 'none'; cover.animate({ opacity: [1, 0] }, { duration: 260 * slow, easing: 'ease-out', fill: 'forwards' }).finished.then(() => cover.remove()); }
};
/** 누르고 있던 것(끌기 등)을 뗄 때까지 기다린다: 손 밑에서 화면이 바뀌지 않게 */
const letGo = async () => { while (document.querySelector(':active')) await new Promise((r) => setTimeout(r, 50)); };
/** 보던 자리 지키기. 테마마다 목록의 길이가 달라 픽셀로 옮기면 다른 카드가 보인다: 화면의 한 줄(맨 위에서는 위 끝, 맨 아래에서는 아래 끝)에 걸린 것을 적어 두었다가 바꾼 다음 같은 줄에 놓는다.
    굴리지 않고 다시 바꾸면 처음 적은 것을 그대로 써서, 여러 번 바꿨다 돌아와도 제자리다 @type {{ key: string, k: number, el: Element | null, part: number } | null} */
let spot = null;
const spotKey = () => [scrollY, innerWidth, innerHeight, location.hash].join();
const hold = () => {
  const room = () => document.documentElement.scrollHeight - innerHeight;
  if (spot?.key !== spotKey()) {
    const max = room(), k = scrollY < 2 ? 0 : scrollY > max - 2 ? 1 : scrollY / max, line = innerHeight * k;
    let far = Infinity;
    spot = { key: '', k, el: null, part: 0 };
    for (const el of document.querySelectorAll('.cards > li, #menu > :not(.cards), #creditlist > *, #credits > :not(#creditlist), .foot')) {
      const q = el.getBoundingClientRect(), d = Math.max(q.top - line, line - q.bottom, 0);
      if (q.height && d < far) { far = d; spot.el = el; spot.part = (line - q.top) / q.height; }
    }
  }
  const was = /** @type {NonNullable<typeof spot>} */ (spot);
  return () => {
    const q = was.el?.getBoundingClientRect();
    scrollTo(0, was.k === 1 ? room() : was.k && q ? scrollY + q.top + was.part * q.height - innerHeight * was.k : 0);
    was.key = spotKey(); spot = was;
  };
};
const turnOff = () => { if (live) { const keep = hold(); live.off(); keep(); } live = null; show(); };
/** @param {boolean} [boot] 사이트를 열며 저절로 켜는 것인지. 저장해 둔 자리가 이미 이 테마의 것이라 픽셀 그대로 둔다 */
async function turnOn(name, boot = false) {
  if (busy === name || (busy && !fetching) || forced.matches) return;
  giveUp();
  if (live?.name === name) { show(); return; } // 다른 테마를 받다가 켜 둔 것을 다시 골랐다
  const me = fetching = ++turns, wanted = () => fetching === me;
  busy = name;
  Object.assign(stage, { files: 0, gpu: 0, shaders: 0 });
  show(); step();
  let made = /** @type {any} */ (null), sure = false; // sure: 받기를 마치고 켜기 시작했다
  try {
    const got = await fetchTheme(name, wanted), { m } = got;
    made = got.made;
    await letGo();
    if (!wanted()) { letGL(made); return; }
    fetching = 0; sure = true;
    if (forced.matches) throw new Error('forced-colors');
    await live?.close?.();
    await blend(async () => {
      turnOff();
      live = { name, ...await m.start({ made, options: options(), keep: boot ? undefined : hold(), from: button, lost: () => { turnOff(); toast('그래픽 연결이 끊겨 테마를 껐습니다.'); } }) };
    }, boot);
    if (forced.matches || made.gl.isContextLost()) { turnOff(); throw new Error('켜는 동안 바뀜'); }
    setTheme(name);
    addTheme(name);
  } catch (e) {
    letGL(made);
    if (!sure && !wanted()) return; // 그만둔 것이라 알릴 것이 없다
    fetching = 0;
    console.error(e);
    toast('테마를 켜지 못했습니다. 인터넷 연결을 확인하십시오.');
  }
  finish();
}
const finish = () => { const name = next; next = null; busy = ''; show(); step(); if (name !== null) choose(name); };
const choose = async (name) => {
  if (busy && !fetching) { next = name === busy ? null : name; return undefined; }
  if (name) return turnOn(name);
  if (giveUp() && !live) { setTheme('off'); show(); }
  if (!live) return undefined;
  busy = 'off'; setTheme('off');
  try { await live.close?.(); await blend(turnOff); } finally { finish(); }
  return undefined;
};

/** 테마가 켜져 있거나 켜는 중인지 */
export const themeOn = () => !!live || !!busy;

/** 켜 둔 테마가 있으면 켠다. 다 켜졌거나 그만두었을 때 끝나는 약속을 돌려준다 */
export async function startTheme() {
  if (!supported()) return;
  const allow = () => { button.hidden = forced.matches; if (forced.matches) { sheet.close(); giveUp(); turnOff(); } }; // 색을 직접 정한 화면(고대비)에서는 쓰지 않는다
  button.addEventListener('click', () => { if (!redo.length) { build(); if (!live) { list.classList.add('opening'); drawn().then(() => list.classList.remove('opening')); } } show(); openTop(sheet); step(); list.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }); if (!live && !busy) wakeGL(); });
  sheet.addEventListener('close', () => { step(); if (!waiting) warm?.rest(); });
  forced.addEventListener('change', allow);
  solid.addEventListener('change', () => { live?.set(options()); show(); });
  sharp.addEventListener('change', show);
  allow();
  const name = themeOf();
  if (name && Object.hasOwn(THEMES, name)) await turnOn(name, true);
}
