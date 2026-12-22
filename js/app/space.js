// 문제를 만드는 동안 판·숫자판 자리를 비우지 않는다 (아래 단추가 튀거나 스크롤이 움직이지 않게).
// 그려진 높이를 기억해 두었다가(store.js) 다음에 그만큼 자리를 잡아 둔다
import { $ } from './dom.js';
import { readSize, writeSize } from './store.js';

/** @typedef {import('../types').CatalogEntry} CatalogEntry */

const board = $('board'), pad = $('pad');
let shownId = null;
// 새 문제를 만드는 동안 옛 판이 빠지면 초점도 빠진다: 판에 초점이 있었으면 새 판에 다시 준다
let boardHadFocus = false;

// 만드는 동안 옛 판을 건드리지 못하게 한다. 판에는 inert를 걸지 않는다: 브라우저가 판의 모든 요소를 다시 계산해 느린 휴대폰이
// 0.3초 멈춘다. 대신 누르기를 여기서 삼키고, 키는 main.js가 막는다 (session.controller가 없다). 화면 읽기 프로그램에는 aria-busy로 알린다
const swallow = (e) => { if (board.hasAttribute('aria-busy')) { e.stopPropagation(); e.preventDefault(); } };
for (const t of ['pointerdown', 'pointermove', 'pointerup', 'click']) board.addEventListener(t, swallow, true);
export function busy(on) {
  pad.inert = on;
  for (const el of [board, pad]) {
    if (on) el.setAttribute('aria-busy', 'true'); else el.removeAttribute('aria-busy');
  }
}

/** 새 문제를 기다리는 동안 자리를 잡아 둔다 @param {CatalogEntry} c */
export function holdSpace(c, mode) {
  boardHadFocus = board.contains(document.activeElement);
  shownId = null; // 같은 퍼즐의 다른 판이어도 빈 판부터 보인다: 새 판을 그 뒤에서 조금씩 놓을 수 있어 느린 휴대폰이 멈추지 않는다
  busy(true);
  const ph = window.pzBlank?.(c.id, mode); // js/boot.js (index.html 안)
  if (!ph) return; // 퍼즐 주소로 열어 이미 그려 둔 빈 판
  const saved = readSize(c.id, mode);
  if (saved && saved.b) ph.style.height = saved.b + 'px';
  if (!saved) return;
  pad.hidden = !saved.p;
  pad.textContent = '';
  if (saved.p) PZ.el('div', { class: 'padph' }, pad).style.height = saved.p + 'px';
}

/** 받거나 만들지 못했을 때: 빈 판과 규칙 창에서 '불러오는 중' 표지를 뗀다 */
export const stopLoading = () => document.querySelectorAll('.loading, .rwait').forEach((e) => e.remove());

/** 새 판을 그린 뒤: 판에 초점이 있었으면 돌려주고, 높이를 기억한다 @param {SVGElement | null} svg */
export function placed(id, mode, svg) {
  if (svg && boardHadFocus) svg.focus({ preventScroll: true });
  boardHadFocus = false;
  shownId = id;
  requestAnimationFrame(() => {
    if (shownId !== id) return;
    writeSize(id, mode, {
      b: Math.round(board.getBoundingClientRect().height),
      p: pad.hidden ? 0 : Math.round(pad.getBoundingClientRect().height),
    });
  });
}
