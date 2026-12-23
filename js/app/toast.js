// 잠깐 뜨는 알림: 맨 위 층(popover)에 띄우고 화면 읽기 프로그램에도 알린다
// 4초 뒤 저절로 닫히지만, 마우스를 올리거나 초점이 들어가 있는 동안은 닫지 않는다 (KWCAG 6.2.1 응답시간 조절)
import { $ } from './dom.js';

const box = $('toast');
let hideTimer = 0;

/** 퍼즐 화면이면 단추 줄 바로 위 높이를 넘겨 둔다 (세로 화면에서 알림이 단추를 가리지 않게) */
let above = 0;
function lift(least = 24) {
  const bar = document.querySelector('.playing .playfoot .actions');
  if (!bar) return;
  above = Math.max(least, innerHeight - bar.getBoundingClientRect().top + 8);
  box.style.setProperty('--toast-above', `${above}px`);
}
document.addEventListener('pz-look', () => { if (box.matches(':popover-open')) lift(above); }); // 테마가 켜지거나 꺼지면 단추 줄의 높이도 달라진다. 떠 있는 알림은 단추를 가리게 될 때만 올린다

export function toast(text) {
  if (/** @type {HTMLDialogElement} */ ($('done')).open) return; // 완료 창이 열려 있으면 띄우지 않는다
  $('toasttext').textContent = text;
  lift();
  if (!box.matches(':popover-open')) box.showPopover();
  if (document.ariaNotify) document.ariaNotify(text);
  else { const a = $('announce'); a.textContent = ''; requestAnimationFrame(() => (a.textContent = text)); }
  hideLater();
}
/** 바로 닫는다 (다른 화면으로 옮길 때: 앞 화면의 알림이 따라오지 않게) */
export function hideToast() {
  clearTimeout(hideTimer);
  if (box.matches(':popover-open')) box.hidePopover();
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
