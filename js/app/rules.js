// 규칙 창. 규칙은 판 위를 차지하지 않고 창으로 본다. 처음 여는 퍼즐이면 문제를 다 만든 뒤 저절로 한 번 연다
import { $, richText, breathe, openDialog, openTop } from './dom.js';
import { rulesShown, markRules } from './store.js';

/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {import('../types').CatalogEntry} CatalogEntry */

const dlg = /** @type {HTMLDialogElement} */ ($('rulesdlg'));
const rules = $('prules');
let auto = dlg.open; // 퍼즐 주소로 처음 열었으면 js/boot.js가 이미 열어 두었다
if (!auto) dlg.classList.remove('early'); // 이 파일이 오기 전에 닫았다
let onAutoClose = () => {};
/** 저절로 연 규칙 창을 닫을 때 부를 것 (읽는 동안은 걸린 시간에 넣지 않으려고) */
export const whenAutoClosed = (f) => { onAutoClose = f; };
dlg.addEventListener('close', () => {
  if (auto) onAutoClose();
  auto = false;
  // 화면과 함께 연 창은 닫을 때 돌아갈 초점이 없다: 퍼즐에 들어올 때와 같이 제목으로
  if (dlg.classList.contains('early') && document.activeElement === document.body) $('ptitle').focus();
  dlg.classList.remove('early');
});
$('brules').addEventListener('click', async () => {
  const from = location.hash;
  await soon(readyRules); // 대개 이미 익혀 두었다. 아직이면 화면을 멈추지 않고 마저 익힌 뒤 연다
  if (!openDialog() && !$('play').hidden && location.hash === from) openTop(dlg); // 그사이 다른 판으로 갔으면 열지 않는다
});

let wanted = ''; // 지금 보고 있는 퍼즐. 글을 익히는 사이 다른 퍼즐로 갔는지 안다
/** @param {Puzzle} p */
export function setRules(p) {
  wanted = p.id;
  if (rules.dataset.id === p.id) return;
  rules.dataset.id = p.id;
  $('rtitle').textContent = p.title;
  richText($('pgoal'), p.goal);
  for (const [ul, list] of /** @type {[HTMLElement, string[]][]} */ ([[rules, p.rules], [$('phowto'), p.howto]])) {
    ul.textContent = '';
    for (const s of list) richText(PZ.el('li', null, ul), s);
  }
  $('pkeys').textContent = p.keys || '';
}

/** 퍼즐 스크립트를 받기 전에도 규칙 창은 목표 한 줄로 열 수 있게 @param {CatalogEntry} c */
export function setGoalOnly(c) {
  wanted = c.id;
  if (rules.dataset.id === c.id) return;
  $('rtitle').textContent = c.title;
  $('pgoal').textContent = c.sub;
  for (const el of [rules, $('phowto'), $('pkeys')]) el.textContent = '';
  rules.dataset.id = '';
}

// 창을 열면 규칙 글을 한 번에 배치하느라 느린 휴대폰이 잠깐 멈춘다 (처음 보는 한글 글자마다 시간이 든다).
// 열기 전에 글 조각을 하나씩 재어 글자를 미리 익혀 둔다. 조각 사이에는 화면이 다른 일을 할 수 있다
let hurry = 0; // 규칙 창이 열리기를 기다리는 사람이 있다: 장면을 기다리지 않고 익힌다 (장면마다 기다리면 느린 기기에서 창이 몇 초 늦게 열린다)
/** @param {() => Promise<void>} job */
const soon = async (job) => { hurry++; try { await job(); } finally { hurry--; } };
/** @param {[string, Element][]} parts 글과, 그 글꼴로 보일 요소. 글 안의 <b>…</b>는 굵은 글씨로 잰다 @param {boolean} [mine] 규칙 창의 글인지. 창을 기다리는 동안 이것만 서두른다 (다른 창의 글까지 서두르면 순서가 섞여 더 늦다) */
export async function warm(parts, mine) {
  const ctx = document.createElement('canvas').getContext('2d');
  if (!ctx) return;
  let from = performance.now();
  for (const [text, el] of parts) {
    ctx.font = getComputedStyle(el).font;
    const plain = ctx.font;
    for (const [i, part] of text.split(/<\/?b>/).entries()) {
      ctx.font = (i % 2 ? 'bold ' : '') + plain;
      // 브라우저는 낱말마다 잰 것을 기억하므로 낱말 사이에서만 끊는다
      for (const bit of part.replace(/<br>/g, ' ').match(/\S+/g) || []) {
        // 서두를 때는 40ms마다만 비켜 준다: 낱말마다 비켜 주면 그때마다 느린 장면이 끼어든다.
        // rest(scheduler.yield)로 쉬면 크롬이 이어지는 조각을 일꾼 띄우기보다 먼저 돌려, 문제 만들기가 이 글을 다 익힐 때까지 시작도 못 한다 (느린 휴대폰에서 1초 넘게)
        if (!mine || !hurry) { await breathe(); from = performance.now(); } else if (performance.now() - from > 40) { await new Promise((r) => setTimeout(r)); from = performance.now(); }
        ctx.measureText(bit);
      }
    }
  }
}
export const textsIn = (box) => {
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), out = /** @type {[string, Element][]} */ ([]);
  while (walk.nextNode()) out.push([walk.currentNode.nodeValue, walk.currentNode.parentElement]);
  return out;
};

/** 지금 규칙 글의 글자를 익혀 둔다. 같은 퍼즐에서는 한 번만 한다 */
let readyFor = '', ready = Promise.resolve();
export function readyRules() {
  const id = rules.dataset.id || '';
  if (readyFor !== id) { readyFor = id; ready = warm(textsIn(dlg), true); }
  return ready;
}

/** 퍼즐 파일이 왔을 때: 미리 열어 둔 규칙 창(js/boot.js)에 규칙 글을 채운다 @param {Puzzle} p */
export async function fillEarly(p) {
  if (!dlg.classList.contains('wait')) return;
  await soon(() => warm([...p.rules, ...p.howto].map((s) => /** @type {[string, Element]} */ ([s, rules])).concat(textsIn(dlg)), true));
  if (wanted !== p.id) return; // 그사이 다른 퍼즐로 갔다: 그 퍼즐의 규칙을 덮어쓰지 않는다
  setRules(p);
  dlg.querySelector('.rwait')?.remove();
  dlg.classList.remove('wait');
}

/** 화면이 바뀌면서 창도 처음부터 열려 있어야 하는 테마(카드가 커져 판이 되는 것)에서: 처음 여는 퍼즐이면 화면을 바꾸기 전에 규칙 창을 열어 둔다. 퍼즐 파일이 아직이면 js/boot.js처럼 목표 한 줄만 보인다 @param {CatalogEntry} c @param {Puzzle | undefined} p */
export function rulesWith(c, p) {
  if (openDialog() || rulesShown(c.id)) return;
  markRules(c.id);
  if (p) setRules(p);
  else {
    setGoalOnly(c);
    dlg.classList.add('wait');
    const box = PZ.el('div', { class: 'rwait' });
    PZ.el('div', { class: 'loading go' }, box, '불러오는 중…');
    dlg.querySelector('.rwait')?.remove();
    $('pgoal').after(box);
  }
  dlg.classList.add('early');
  openTop(dlg, true);
  auto = true;
}

/** 처음 여는 퍼즐이면 규칙 창을 연다 (다른 창이 열려 있거나 그 퍼즐 화면이 아니면 그냥 넘어간다) @param {Puzzle} p @param {() => boolean} here 아직 그 판을 보고 있는지 */
export async function firstRules(p, here) {
  if (openDialog() || rulesShown(p.id)) return; // 판이 오기 전에 번호 창을 열었으면 규칙은 다음에 이 퍼즐을 열 때 보인다
  await soon(readyRules);
  if (here() && !openDialog() && !$('play').hidden) { markRules(p.id); openTop(dlg, true); auto = true; }
}
