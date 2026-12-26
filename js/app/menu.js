// 퍼즐 목록과 '퍼즐을 처음 만든 분들' 화면
import { $, DIFF_NAMES, breathe, drawn } from './dom.js';
import { loadPuzzle } from './loader.js';
import { savedKeys, readSave, solvedCount } from './store.js';

const cards = $('cards');

export function buildCards() {
  // 카드는 index.html에 적혀 있다 (tests/readme.js). 저장해 둔 옛 index.html과 섞여 없으면 여기서 만든다 (그때는 아이콘 파일도 옛것이라 그림은 넣지 않는다)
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
    for (const type of ['focus', 'blur']) a.addEventListener(type, () => a.parentElement?.classList.toggle('aim', a.matches(':focus-visible'))); // 카드 뒤에 깔린 그림자를 드러낸다 (style.css)
  }
}

// 목록에 돌아올 때마다 카드 위 테두리에 짧은 꼬리표를 새로 붙인다: 푼 문제 수(✓ 12)와 풀던 판(▶ 보통 7). 화면 읽기 프로그램에는 온전한 말로 알린다.
// 글 자리를 쓰지 않아 표시가 생겨도 카드 크기가 그대로다 (style.css의 .cardmarks). 풀던 판이 있으면 카드가 그 판을 연다
/** 카드마다 지금 보이는 것. 그대로면 건드리지 않는다: 테마가 카드를 다시 그리지 않게 @type {Map<string, string>} */
const marked = new Map();
export function refreshCards() {
  const saves = savedKeys();
  for (const a of cards.querySelectorAll('.card')) {
    const id = a.getAttribute('href').slice(1).split('/')[0];
    const open = saves.find((k) => k.startsWith(id + '/') && readSave(k)?.done === false), n = solvedCount(id), now = `${n} ${open || ''}`;
    if (marked.get(id) === now) continue;
    marked.set(id, now);
    for (const el of a.querySelectorAll('.cardmarks')) el.remove();
    a.setAttribute('href', '#' + (open || id + '/normal'));
    if (!n && !open) continue;
    const box = PZ.el('span', { class: 'cardmarks' }, a);
    const mark = (cls, seen, said) => {
      const el = PZ.el('span', { class: cls }, box);
      PZ.el('span', { 'aria-hidden': 'true' }, el, seen);
      PZ.el('span', { class: 'visually-hidden' }, el, said);
    };
    if (n) mark('cardbadge', '✓ ' + n, ` ${n}문제 풂. `);
    if (open) {
      const [, m, sd] = open.split('/');
      mark('cardresume', `${DIFF_NAMES[m]} ${sd}`, ` 풀던 문제 이어 풀기: ${DIFF_NAMES[m]} 스테이지 ${sd}`);
    }
  }
}

// 감춰 두었던 목록을 한 번에 보이면 카드 글자를 다 배치하느라 느린 휴대폰이 1~3초 멈춘다. 카드 글을 덮어 두고(자리는 min-height가
// 지킨다) 화면에 보이는 카드부터 한 장씩 배치한다. 빠른 기기에서는 한 장면 안에 끝난다
let unfolding = 0;
/** 목록을 보이기 직전에 부른다. 돌려준 함수를 목록이 자리 잡은 뒤에 부르면 펴기 시작한다 */
export function unfoldCards() {
  if (!$('menu').hidden && !document.documentElement.classList.contains('playing')) return () => {}; // 이미 보고 있다
  const me = ++unfolding, items = [...cards.children];
  for (const li of items) li.classList.add('folded');
  return async () => {
    const far = new Map(items.map((li) => { const r = li.getBoundingClientRect(); return [li, r.bottom < 0 ? innerHeight - r.bottom : r.top]; }));
    for (const li of items.sort((a, b) => far.get(a) - far.get(b))) {
      await breathe();
      if (me !== unfolding) return;
      li.classList.remove('folded');
      li.getBoundingClientRect(); // 이 카드만 지금 배치한다
    }
  };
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
export async function fillCredits() {
  const dl = $('creditlist');
  if (dl.querySelector('.creditrow')) return;
  if (dl.dataset.busy) return;
  dl.dataset.busy = '1';
  // 처음 보는 글자는 배치하는 데 오래 걸려, 한꺼번에 넣으면 느린 휴대폰이 0.2초 멈춘다: 보이지 않는 곳에서 한 줄씩 배치해 보고 한 번에 넣는다 (보이는 채 한 줄씩 넣으면 넓은 화면에서 줄들이 단 사이를 옮겨 다닌다)
  const all = document.createDocumentFragment(), stage = PZ.el('dl', { class: 'creditlist creditstage', 'aria-hidden': 'true' }, /** @type {HTMLElement} */ (dl.parentNode));
  await drawn(); // 제목이 먼저 나온다
  for (const c of PZ.catalog) {
    const row = PZ.el('div', { class: 'creditrow yet' }, stage);
    PZ.el('dt', {}, row, c.title);
    PZ.el('dd', {}, row, c.credit || '');
    void stage.offsetHeight;
    await breathe();
    all.append(row);
  }
  stage.remove();
  dl.textContent = ''; // js/boot.js의 '불러오는 중' 표지
  dl.append(all);
  // 처음 보는 글자는 그리는 데도 오래 걸린다 (테마를 켜면 더): 자리는 잡아 두고 몇 줄씩 드러낸다
  const rows = [...dl.children];
  while (rows.length) { await drawn(); for (const row of rows.splice(0, 3)) row.classList.remove('yet'); }
}
