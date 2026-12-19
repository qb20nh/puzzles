// 규칙 창. 규칙은 판 위를 차지하지 않고 창으로 본다. 처음 여는 퍼즐이면 문제를 다 만든 뒤 저절로 한 번 연다
import { $, richText } from './dom.js';
import { firstVisit } from './store.js';

/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {import('../types').CatalogEntry} CatalogEntry */

const dlg = /** @type {HTMLDialogElement} */ ($('rulesdlg'));
const rules = $('prules');
let auto = false;
let onAutoClose = () => {};
/** 저절로 연 규칙 창을 닫을 때 부를 것 (읽는 동안은 걸린 시간에 넣지 않으려고) */
export const whenAutoClosed = (f) => { onAutoClose = f; };
dlg.addEventListener('close', () => {
  if (auto) onAutoClose();
  auto = false;
});
$('brules').addEventListener('click', () => { if (!dlg.open) dlg.showModal(); });

/** @param {Puzzle} p */
export function setRules(p) {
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
  if (rules.dataset.id === c.id) return;
  $('rtitle').textContent = c.title;
  $('pgoal').textContent = c.sub;
  for (const el of [rules, $('phowto'), $('pkeys')]) el.textContent = '';
  rules.dataset.id = '';
}

/** 처음 여는 퍼즐이면 규칙 창을 연다 (다른 창이 열려 있거나 퍼즐 화면이 아니면 그냥 넘어간다) @param {Puzzle} p */
export function firstRules(p) {
  if (!firstVisit(p.id)) return;
  if (!dlg.open && !(/** @type {HTMLDialogElement} */ ($('done')).open) && !$('play').hidden) { dlg.showModal(); auto = true; }
}
