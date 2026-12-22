// 퍼즐 목록과 '퍼즐을 처음 만든 분들' 화면
import { $, DIFF_NAMES } from './dom.js';
import { loadPuzzle } from './loader.js';
import { savedKeys, readSave, solvedCount } from './store.js';

const cards = $('cards');

export function buildCards() {
  // 카드는 index.html에 적혀 있다 (tests/readme.js). 저장해 둔 옛 index.html과 섞여 없으면 여기서 만든다
  for (const c of PZ.catalog) {
    let a = cards.querySelector(`a[href^="#${c.id}/"]`);
    if (!a) {
      a = PZ.el('a', { class: 'card', href: '#' + c.id + '/normal' }, PZ.el('li', null, cards));
      PZ.el('h2', { class: 'cardtitle' }, a, c.title);
      PZ.el('span', { class: 'cardsub' }, a, c.sub);
    }
    // 누르기 시작하거나 마우스를 올리면 퍼즐 스크립트를 미리 받기 시작한다 (느린 네트워크에서 손을 떼는 사이에 받는다)
    const warm = () => loadPuzzle(c).catch(() => {});
    a.addEventListener('pointerdown', warm);
    a.addEventListener('pointerenter', (/** @type {PointerEvent} */ e) => { if (e.pointerType === 'mouse') warm(); });
    a.addEventListener('focus', warm);
  }
}

// 목록에 돌아올 때마다 카드의 '풂' 수와 '이어 풀기'를 새로 적는다. 풀던 판이 있으면 카드가 그 판을 연다
export function refreshCards() {
  const saves = savedKeys();
  for (const a of cards.querySelectorAll('.card')) {
    const id = a.getAttribute('href').slice(1).split('/')[0];
    for (const el of a.querySelectorAll('.cardbadge, .cardresume')) el.remove();
    const open = saves.find((k) => k.startsWith(id + '/') && !readSave(k)?.done);
    a.setAttribute('href', '#' + (open || id + '/normal'));
    if (open) {
      const [, m, sd] = open.split('/');
      PZ.el('span', { class: 'cardresume' }, a, `풀던 문제 이어 풀기 · ${DIFF_NAMES[m]} 스테이지 ${sd}`);
    }
    const n = solvedCount(id);
    if (n) PZ.el('span', { class: 'cardbadge' }, a, `${n}문제 풂`);
  }
}

/** 퍼즐에서 목록으로 돌아오면 방금 하던 퍼즐 카드에 초점을 둔다 (초점이 사라지지 않게) */
export function focusCard(id) {
  const a = /** @type {HTMLElement} */ (cards.querySelector(`a[href^="#${id}/"]`));
  if (!a) return;
  // 이미 보이면 자리를 그대로 두고, 안 보일 때만 그 카드까지 굴린다
  const { top, bottom } = a.getBoundingClientRect();
  a.focus({ preventScroll: bottom > 0 && top < window.innerHeight });
}

// 퍼즐을 처음 만든 분들 (목록의 credit을 그대로 보인다)
export function fillCredits() {
  const dl = $('creditlist');
  if (dl.childElementCount) return;
  for (const c of PZ.catalog) {
    const row = PZ.el('div', { class: 'creditrow' }, dl);
    PZ.el('dt', {}, row, c.title);
    PZ.el('dd', {}, row, c.credit || '');
  }
}
