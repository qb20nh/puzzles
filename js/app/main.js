// 화면 사이 길찾기와 단추·키 연결. 주소: #퍼즐id/난이도/번호, #credits, 빈 주소는 목록
import { $, DIFF_NAMES, scriptURL, dialogs, openDialog, breathe, drawn } from './dom.js';
import { buildCards, refreshCards, unfoldCards, focusCard, fillCredits } from './menu.js';
import { loadPuzzle, findPuzzle, seedsOf, urlOf } from './loader.js';
import { generate, makeAhead, warmUp } from './maker.js';
import { setGoalOnly, firstRules, fillEarly, rulesWith } from './rules.js';
import { holdSpace, stopLoading } from './space.js';
import * as session from './session.js';
import { dropOldSaves, stageOpen, tabGet, tabSet } from './store.js';
import { toast, hideToast } from './toast.js';
import { startTheme, themeOn } from './theme.js';

/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {import('../types').CatalogEntry} CatalogEntry */

const done = /** @type {HTMLDialogElement} */ ($('done'));
const play = $('play'), menu = $('menu'), credits = $('credits');
// 새 버전 파일을 받았으면, 사용자가 다른 화면으로 옮길 때 그 화면을 새 버전으로 연다 (푸는 중이면 목록으로 갈 때)
let updateReady = false;

// ---------- 화면 ----------
// 첫 화면(목록 또는 판)이 다 뜬 때. 급하지 않은 일(서비스 워커)은 이 뒤에 해서 느린 네트워크를 나눠 쓰지 않는다
let settle = () => {};
const settled = new Promise((r) => { settle = () => r(undefined); });
// 지금 바뀐 것이 그려진 다음에. 뒤에 있는 탭처럼 그리지 않는 화면에서는 기다리지 않는다
const afterPaint = (f) => {
  let ran = false;
  const run = () => { if (!ran) { ran = true; f(); } };
  requestAnimationFrame(() => setTimeout(run));
  setTimeout(run, 300);
};
let booted = false; // 첫 길찾기가 끝났는지. 퍼즐 주소로 바로 열 때는 급하지 않은 일을 뒤로 미룬다 (느린 휴대폰)
let cardsBuilt = false;
const readyCards = () => { if (!cardsBuilt) { cardsBuilt = true; buildCards(); } };

// 목록에서 보던 자리. 브라우저는 퍼즐 화면이 아직 보일 때 자리를 되돌려 엉뚱한 곳에 멈추므로, 목록을 다시 그린 뒤 직접 되돌린다.
// 새로 읽어도 남도록 탭마다 저장해 둔다
const LIST_Y = 'pz-list-y';
history.scrollRestoration = 'manual';
let listShown = false; // 첫 길찾기 전에는 목록이 보여도 아직 자리를 되돌리기 전이다
const keepListY = () => { if (listShown) tabSet(LIST_Y, String(Math.round(window.scrollY))); };
window.addEventListener('pagehide', keepListY);
document.addEventListener('visibilitychange', () => { if (!document.hidden && listShown) refreshCards(); }); // 다른 탭에서 푼 것을 돌아왔을 때 보인다

/** 화면 하나만 보인다. 어느 화면인지 html의 class로도 알린다 (style.css) @param {HTMLElement} view */
function only(view) {
  if (view === play && play.hidden) { // 목록에서 처음 들어갈 때: 첫 장면에는 제목과 빈 판만, 단추들은 바로 다음 장면에. 한꺼번에 배치하면 느린 휴대폰이 0.15초 멈춘다
    play.classList.add('opening'); drawn().then(() => play.classList.remove('opening'));
  }
  for (const v of [menu, play, credits]) v.hidden = v !== view;
  document.documentElement.classList.toggle('playing', view === play);
  document.documentElement.classList.toggle('crediting', view === credits);
  document.dispatchEvent(new Event('pz-view')); // 테마가 바뀐 높이를 바로 안다 (js/theme/theme.js)
}

function showCredits() {
  session.closeDone();
  only(credits);
  fillCredits();
  document.title = '퍼즐을 처음 만든 분들 · 심심풀이 퍼즐';
  window.scrollTo(0, 0);
  $('fcredits').setAttribute('aria-current', 'page');
  $('ctitle').focus();
  settle();
}

function showMenu(from) {
  const wasPlaying = !play.hidden;
  readyCards();
  const unfold = unfoldCards();
  only(menu);
  listShown = true;
  session.closeDone();
  document.title = '심심풀이 퍼즐';
  const y = Number(tabGet(LIST_Y)) || 0;
  window.scrollTo(0, y);
  const got = window.scrollY;
  if (wasPlaying && from) focusCard(from.c.id);
  // 카드 글은 접힌 채로 한 박자 뒤에 고친다 (화면 바꾸기와 한 번에 하지 않게)
  breathe().then(() => { refreshCards(); return unfold(); }).then(() => {
    // 목록을 처음 펴는 것이라 카드 높이를 몰랐으면 자리가 모자라 덜 굴렀을 수 있다. 그사이 사용자가 굴리지 않았으면 마저 굴린다
    if (got < y - 1 && !menu.hidden && window.scrollY === got) window.scrollTo(0, y);
  });
  settle();
}

/** @param {CatalogEntry} c */
function showPuzzle(c, mode, seed) {
  const entering = play.hidden || !booted; // 퍼즐 주소로 열면 js/boot.js가 이미 화면을 보여 두었다
  if (entering && booted) window.scrollTo(0, 0); // 목록에서 들어올 때는 맨 위부터 (처음 열었을 때는 이미 맨 위다)
  if (entering && booted && document.documentElement.classList.contains('themegrow')) rulesWith(c, findPuzzle(c.id));
  only(play);
  document.title = `${c.title} · 심심풀이 퍼즐`;
  const me = session.begin(c, mode, seed);
  $('ptitle').textContent = c.title;
  // 화면 읽기 프로그램이 새 화면의 제목부터 읽게. 초점을 주면 브라우저가 그 자리에서 배치까지 하므로, 새 화면을 그린 다음에 준다
  if (entering) afterPaint(() => { if (session.current() === me && document.activeElement === document.body) $('ptitle').focus({ preventScroll: true }); });
  holdSpace(c, mode);
  $('msg').textContent = '';
  session.closeDone();
  setGoalOnly(c);
  const pinfo = $('pinfo');
  const p0 = findPuzzle(c.id);
  let slow = 0;
  if (!p0) {
    pinfo.textContent = '받는 중…';
    slow = setTimeout(() => { if (session.current() === me && !me.p) pinfo.textContent = '받는 중… (연결이 느립니다)'; }, 4000);
  }
  (p0 ? Promise.resolve(p0) : loadPuzzle(c)).then(
    (p) => {
      clearTimeout(slow);
      if (session.current() !== me) return;
      if (!p) throw new Error('파일에 퍼즐이 없음: ' + c.id); // 옛 파일과 섞였거나 깨져 왔다
      me.p = p;
      pinfo.textContent = '만드는 중…';
      const making = generate(c, p, mode, seed); // 규칙을 채우기 전에 일꾼에게 맡긴다: 둘이 함께 나아가게
      fillEarly(p);
      return making.then(async (q) => {
        await breathe();
        if (session.current() !== me) return;
        await session.show(p, q, mode); // 난이도·번호는 단추에 보이므로 상태 줄은 한 줄로 짧게
        if (session.current() !== me) return;
        tabSet(RELOADED, null);
        // 판부터 그린다. 규칙 창까지 한 번에 그리면 느린 휴대폰이 그동안 멈춘다
        afterPaint(() => {
          settle();
          if (session.current() !== me) return;
          firstRules(p, () => session.current() === me);
          session.warmLater();
          // 푸는 동안 다음 스테이지를 미리 만들어 둔다 (깨고 넘어갈 때 기다리지 않게)
          me.next = seed < PZ.BOARDS ? makeAhead(c, p, mode, seed + 1, (s) => session.current()?.next === s) : null;
        });
      });
    },
    () => {
      clearTimeout(slow);
      settle();
      if (session.current() !== me) return;
      stopLoading();
      $('pstatus').classList.add('failed'); // 긴 안내와 단추가 잘리지 않게 (style.css)
      pinfo.textContent = '퍼즐을 받지 못했습니다. 인터넷 연결을 확인하십시오. ';
      PZ.el('button', { type: 'button', class: 'retry' }, pinfo, '다시 받기').addEventListener('click', route);
    },
  ).catch((e) => { console.error(e); recover(me); }); // 받기, 만들기, 그리기 어디서 잘못돼도 '만드는 중'에 멈춰 있지 않게
}

// 문제를 만들거나 그리다 실패했을 때. 흔한 까닭은 옛 파일과 새 파일이 섞인 것이다: 이 화면은 저장해 둔 옛 common.js로
// 떴는데, 처음 여는 퍼즐 파일은 서버에서 새 버전을 받았다. 서비스 워커가 새 파일을 다 받으면(updateReady) 다시 연다.
// 같은 주소에서 저절로 다시 여는 것은 한 번뿐이고, 그래도 안 되면 단추를 보인다 (같은 오류로 계속 다시 열지 않게)
const RELOADED = 'pz-reloaded';
function recover(me) {
  if (session.current() !== me) return;
  const pinfo = $('pinfo');
  if (tabGet(RELOADED) !== location.hash && tabSet(RELOADED, location.hash)) { // 적어 둘 수 없으면 끝없이 다시 열게 되므로 단추를 보인다
    pinfo.textContent = '새 버전을 받는 중…';
    const t0 = Date.now();
    const wait = () => {
      if (session.current() !== me) return;
      if (!updateReady && Date.now() - t0 < 8000) { setTimeout(wait, 250); return; }
      location.reload();
    };
    wait();
    return;
  }
  stopLoading();
  $('pstatus').classList.add('failed');
  pinfo.textContent = '문제를 열지 못했습니다. ';
  PZ.el('button', { type: 'button', class: 'retry' }, pinfo, '다시 열기').addEventListener('click', () => location.reload());
}

function route() {
  const [id, mode, seedStr] = location.hash.slice(1).split('/');
  const from = session.leave();
  if (booted) openDialog()?.close(); // 앞 화면의 창이 따라오지 않게 (처음 열 때 js/boot.js가 연 규칙 창은 둔다)
  hideToast();
  keepListY();
  listShown = false;
  document.documentElement.classList.remove('deep'); // js/boot.js
  document.documentElement.classList.add('routed');
  if (updateReady && !themeOn()) { location.reload(); return; } // 새 버전은 사용자가 화면을 옮길 때에만, 옮겨 갈 화면으로 읽는다
  if (id === 'credits') { showCredits(); return; }
  $('fcredits').removeAttribute('aria-current');
  const c = PZ.catalog.find((x) => x.id === id);
  if (!c) showMenu(from);
  else {
    const n = /^[1-9]\d*$/.test(seedStr) ? +seedStr : 0; // 숫자로만 적은 것만 번호로 읽는다 ('1e2'나 '0x64'는 100이 아니다)
    const m = Object.keys(DIFF_NAMES).includes(mode) ? mode : 'normal'; // 'constructor' 같은 이름에 속지 않게
    // 스테이지는 차례로 연다: 깬 스테이지 다음 하나까지. 번호가 없으면 아직 안 깬 스테이지, 안 열린 번호면 열린 데까지
    const open = stageOpen(c.id, m);
    const seed = n && n <= open ? n : open;
    if (n > open) toast(`아직 열리지 않은 스테이지입니다. 스테이지 ${open}부터 깨십시오.`);
    // 고친 번호로 주소를 바꿔 둔다 (방문 기록은 그대로)
    const want = `#${c.id}/${m}/${seed}`;
    if (location.hash !== want) history.replaceState(history.state, '', want);
    showPuzzle(c, m, seed);
  }
}

// ---------- 단추 ----------
$('bcheck').addEventListener('click', session.check);
$('breset').addEventListener('click', session.reset);
$('bundo').addEventListener('click', session.undo);
$('bnew').addEventListener('click', session.nextStage);
// 완료 창 단추는 <form method="dialog">로 닫힌다. '다음 스테이지'면 값이 'new'
done.addEventListener('close', () => {
  const v = done.returnValue;
  done.returnValue = '';
  if (v === 'new') session.nextStage();
});
// 본문 바로가기: 주소(#)를 바꾸면 화면이 바뀌므로 초점만 옮긴다
$('skip').addEventListener('click', (e) => {
  e.preventDefault();
  (!play.hidden ? $('ptitle') : $('main')).focus();
});
dialogs();

// ---------- 키 ----------
// 판 조작 키는 판(또는 아무 곳도 고르지 않은 상태)과 숫자판에서만 받는다. 다른 단추·링크에 초점이 있으면
// 숫자·화살표 키는 그쪽 것이다 (KWCAG 6.1.4 문자 단축키: 한 글자 키가 엉뚱한 곳에서 판을 바꾸지 않게)
const boardKeys = (e) => {
  const t = e.target, board = $('board');
  if (board.contains(t)) return true;
  if (t === document.body || t === document.documentElement) {
    // 아무 곳에도 초점이 없을 때: 화살표만 받아 초점을 판으로 옮긴다 (그다음 키부터는 판이 받는다)
    const svg = board.querySelector('svg');
    if (!svg || !/^Arrow/.test(e.key)) return false;
    svg.focus({ preventScroll: true });
    return true;
  }
  return $('pad').contains(t) && e.key !== ' ' && e.key !== 'Enter';
};
document.addEventListener('keydown', (e) => {
  const ctrl = session.controller();
  if (!ctrl || openDialog() || play.hidden) return;
  // Ctrl+Z 되돌리기, Ctrl+Y·Ctrl+Shift+Z 다시 하기 (스스로 무르기가 있는 퍼즐은 그 퍼즐이 받는다)
  if (!ctrl.ownUndo && (e.ctrlKey || e.metaKey) && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(/** @type {Element} */ (e.target).tagName)) {
    const k = PZ.letterOf(e);
    if (k === 'z' && !e.shiftKey) { session.undo(); e.preventDefault(); return; }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { session.redo(); e.preventDefault(); return; }
  }
  if (session.held()) return; // 마우스나 손가락으로 끄는 도중에는 키로 판을 바꾸지 않는다
  if (e.altKey || ((e.ctrlKey || e.metaKey) && PZ.letterOf(e) !== 'z') || !boardKeys(e)) return;
  ctrl.key(e);
});

// ---------- 시작 ----------
dropOldSaves();
window.addEventListener('hashchange', route);
route();
booted = true;
const themed = startTheme();
settled.then(readyCards);
warmUp(!!session.current());

// 한 번 받은 파일을 저장해 두어 느린 네트워크·오프라인에서도 바로 열리게 (sw.js). 저절로 새로 읽지 않는다 (KWCAG 7.2.1)
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.updated) { updateReady = true; renew(); } });
  // 테마를 켠 채 새로 읽으면 기본 모양이 비쳤다가 테마가 다시 켜진다. 그래서 목록을 띄워 둔 채 다른 탭에 가 있어 보이지 않을 때 읽는다.
  // 그때까지는 가지고 있는 버전으로 그대로 쓴다 (다음에 사이트를 열면 새 버전이다)
  const renew = () => { if (updateReady && themeOn() && document.hidden && play.hidden) location.reload(); };
  document.addEventListener('visibilitychange', renew);
  const conn = /** @type {any} */ (navigator).connection;
  const saving = !!(conn && conn.saveData), slowNet = !!(conn && /2g|3g/.test(conn.effectiveType || ''));
  const loaded = new Promise((r) => { if (document.readyState === 'complete') r(undefined); else window.addEventListener('load', r); });
  Promise.all([loaded, settled, themed]).then(() => {
    navigator.serviceWorker.register(scriptURL('sw.js')).then(() => navigator.serviceWorker.ready).then((reg) => {
      // 씨앗 표는 작으므로(모두 85KB) 받아 두고, 빠른 연결이면 남은 퍼즐 파일도 조용히 받아 두어 어느 퍼즐이든 바로, 오프라인에서도 열리게 한다.
      // 데이터 절약 모드에서는 아무것도 미리 받지 않는다 (열어 본 퍼즐만 저장된다)
      if (reg.active && !saving) reg.active.postMessage({ precache: [...PZ.catalog.map(seedsOf), ...(slowNet ? [] : ['entry.js', ...PZ.catalog.map((c) => c.file)])].map(urlOf) });
    }).catch(() => {});
  });
}
