// 스테이지 고르기: 앞뒤 화살표와, 가운데 단추("보통 7")를 누르면 열리는 번호 창. 난이도도 이 창에서 고른다
import { $, DIFF_NAMES, openTop } from './dom.js';
import { stageCleared, stageOpen } from './store.js';

const dlg = /** @type {HTMLDialogElement} */ ($('stagedlg'));
const prev = /** @type {HTMLButtonElement} */ ($('bprev')), next = /** @type {HTMLButtonElement} */ ($('bnext')), open = $('bstage');
const tabs = $('stagetabs'), grid = $('stagegrid'), modes = $('choose');
const PAGE = 25; // 한 구간에 보이는 스테이지 수

/** @type {{ id: string, mode: string, seed: number } | null} */
let at = null;
let view = ''; // 번호 창에 보이는 난이도. 번호를 골라야 옮겨 간다
const go = (n, mode = at.mode) => { location.hash = `${at.id}/${mode}/${n}`; };

/** 지금 스테이지를 적고, 갈 수 있는 화살표만 켠다 (깬 스테이지 다음 하나까지 열린다) */
export function showStage(id, mode, seed) {
  at = { id, mode, seed };
  $('stagemode').textContent = DIFF_NAMES[mode];
  $('stageno').textContent = String(seed);
  const was = document.activeElement;
  prev.disabled = seed <= 1;
  next.disabled = seed >= stageOpen(id, mode);
  // 끝까지 가서 꺼진 화살표에 초점이 있었으면 가운데 단추로 옮긴다 (초점이 사라지지 않게)
  if ((was === prev && prev.disabled) || (was === next && next.disabled)) open.focus({ preventScroll: true });
}
prev.addEventListener('click', () => { if (at) go(at.seed - 1); });
next.addEventListener('click', () => { if (at) go(at.seed + 1); });

// ---------- 번호 창 ----------
/** 보이는 난이도에서 지금 푸는 번호 (다른 난이도를 보고 있으면 0) */
const here = () => (view === at.mode ? at.seed : 0);
/** 구간 하나의 번호를 그린다 @param {number} page 0부터 */
function showPage(page) {
  const { id } = at, seed = here(), cleared = stageCleared(id, view), last = Math.max(stageOpen(id, view), seed); // 푸는 중에 기록이 지워졌어도 지금 번호는 열려 있다
  for (const t of tabs.children) {
    const on = +(/** @type {HTMLElement} */ (t).dataset.page) === page;
    t.setAttribute('aria-selected', String(on));
    t.setAttribute('tabindex', on ? '0' : '-1');
    if (on) grid.setAttribute('aria-labelledby', t.id);
  }
  grid.textContent = '';
  for (let n = page * PAGE + 1; n <= Math.min(PZ.BOARDS, (page + 1) * PAGE); n++) {
    const b = PZ.el('button', { type: 'button', class: 'stageb' + (n <= cleared ? ' cleared' : '') + (n === seed ? ' now' : '') }, grid, String(n));
    // 색으로만 알리지 않는다: 깬 것은 ✓, 못 여는 것은 점선과 disabled
    if (n <= cleared) { PZ.el('span', { 'aria-hidden': 'true', class: 'tick' }, b, '✓'); PZ.el('span', { class: 'visually-hidden' }, b, ' 깸'); }
    if (n === seed) { b.setAttribute('aria-current', 'true'); b.setAttribute('autofocus', ''); }
    b.disabled = n > last;
    b.dataset.n = String(n);
  }
}

/** 난이도 하나를 창에 펼친다: 지금 푸는 번호가 있는 구간, 다른 난이도면 아직 안 깬 번호가 있는 구간 */
function showMode(mode) {
  view = mode;
  const { id } = at, last = Math.max(stageOpen(id, mode), here()), page = Math.floor(((here() || last) - 1) / PAGE);
  for (const b of modes.querySelectorAll('.chip')) {
    const on = b.getAttribute('data-mode') === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  }
  $('stagesum').textContent = `${DIFF_NAMES[mode]} ${PZ.BOARDS}개 가운데 ${stageCleared(id, mode)}개 깸`;
  // 구간은 열린 데까지만 (못 여는 번호만 있는 구간은 볼 것이 없다)
  tabs.textContent = '';
  for (let p = 0; p * PAGE < last; p++) PZ.el('button', { type: 'button', role: 'tab', id: 'stagetab' + p, class: 'stagetab', 'aria-controls': 'stagegrid', 'data-page': p }, tabs, `${p * PAGE + 1}–${Math.min(PZ.BOARDS, (p + 1) * PAGE)}`);
  tabs.hidden = last <= PAGE;
  showPage(page);
  if (dlg.open) showTab(page);
}
const showTab = (page) => { if (page) tabs.children[page].scrollIntoView({ block: 'nearest', inline: 'center' }); };

/** 한가할 때 창의 내용을 미리 만들어 둔다. 처음 만들 때가 가장 느리고, 글자도 있어야 익혀 둘 수 있다 (js/app/session.js의 warmLater) */
export function prepareStages() {
  if (at && !dlg.open) showMode(at.mode);
}
open.addEventListener('click', () => {
  if (!at || dlg.open) return;
  showMode(at.mode);
  openTop(dlg);
  showTab(Math.floor((at.seed - 1) / PAGE));
});
modes.addEventListener('click', (e) => {
  const b = /** @type {Element} */ (e.target).closest('[data-mode]');
  if (b) showMode(b.getAttribute('data-mode'));
});
tabs.addEventListener('click', (e) => {
  const t = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest('[role=tab]'));
  if (t) showPage(+t.dataset.page);
});
grid.addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest('[data-n]'));
  if (!b) return;
  dlg.close(); // 먼저 닫아 초점을 번호 단추로 돌려놓는다. 지금 스테이지를 골랐으면 닫기만 한다
  if (+b.dataset.n !== here()) go(b.dataset.n, view);
});

// 화살표 키: 구간 탭은 좌우로, 번호는 줄과 칸으로 옮긴다. 갈 곳이 없으면 브라우저에 맡긴다 (굴리기)
dlg.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  const el = /** @type {HTMLElement} */ (e.target), inTabs = el.parentElement === tabs;
  if (!inTabs && el.parentElement !== grid) return;
  const all = [...el.parentElement.children], i = all.indexOf(el), cols = inTabs ? 0 : getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
  const to = /** @type {HTMLButtonElement | undefined} */ (e.key === 'Home' ? all[0] : e.key === 'End' ? all.filter((b) => !(/** @type {HTMLButtonElement} */ (b).disabled)).pop() : step ? all[i + step] : undefined);
  if (!to || to.disabled) return;
  e.preventDefault();
  if (inTabs) showPage(+to.dataset.page);
  to.focus();
});
