// 잠깐 뜨는 알림: 맨 위 층(popover)에 띄우고 화면 읽기 프로그램에도 알린다
// 4초 뒤 저절로 닫히지만, 마우스를 올리거나 초점이 들어가 있는 동안은 닫지 않는다 (KWCAG 6.2.1 응답시간 조절)
import { $ } from './dom.js';

const box = $('toast');
let hideTimer = 0;

export function toast(text) {
  if (/** @type {HTMLDialogElement} */ ($('done')).open) return; // 완료 창이 열려 있으면 띄우지 않는다
  $('toasttext').textContent = text;
  if (!box.matches(':popover-open')) box.showPopover();
  if (document.ariaNotify) document.ariaNotify(text);
  else { const a = $('announce'); a.textContent = ''; requestAnimationFrame(() => (a.textContent = text)); }
  hideLater();
}
function hideLater() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (box.matches(':hover, :focus-within')) return hideLater();
    if (box.matches(':popover-open')) box.hidePopover();
  }, 4000);
}
box.addEventListener('pointerenter', () => clearTimeout(hideTimer));
box.addEventListener('pointerleave', hideLater);
box.addEventListener('focusin', () => clearTimeout(hideTimer));
box.addEventListener('focusout', hideLater);
