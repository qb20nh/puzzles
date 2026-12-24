// 잠깐 뜨는 알림: 맨 위 층(popover)에 띄우고 화면 읽기 프로그램에도 알린다
// 4초 뒤 저절로 닫히지만, 마우스를 올리거나 초점이 들어가 있는 동안은 닫지 않는다 (KWCAG 6.2.1 응답시간 조절)
import { $ } from './dom.js';

const box = $('toast');
/** 화면 전체를 캔버스에 담는 테마(js/theme/c64.js)에서는 맨 위 층이 캔버스 밖이라 popover를 떼고 클래스로 띄운다 */
const up = () => (box.popover ? box.matches(':popover-open') : box.classList.contains('up'));
const open = (on) => { if (!box.popover) box.classList.toggle('up', on); else if (on) box.showPopover(); else box.hidePopover(); };
let hideTimer = 0;

/** 퍼즐 화면이면 단추 줄 바로 위 높이를 넘겨 둔다 (세로 화면에서 알림이 단추를 가리지 않게) */
let above = 0;
function lift(least = 24) {
  const bar = document.querySelector('.playing .playfoot .actions');
  if (!bar) return;
  // 캔버스에 담는 테마에서는 창이 아니라 그 안의 화면 끝부터 재고, 확대해 비추는 만큼 나눈다
  const home = box.popover ? null : /** @type {HTMLElement} */ (box.parentElement.offsetParent), r = home?.getBoundingClientRect();
  above = Math.max(least, ((r ? r.bottom : innerHeight) - bar.getBoundingClientRect().top) / (r ? r.height / home.offsetHeight : 1) + 8);
  box.style.setProperty('--toast-above', `${above}px`);
}
document.addEventListener('pz-view', () => { if (up()) lift(); }); // 퍼즐을 열기 바로 전에 띄운 알림은 단추 줄이 나타난 이때 자리를 잡는다
document.addEventListener('pz-look', () => { if (up()) lift(above); }); // 테마가 켜지거나 꺼지면 단추 줄의 높이도 달라진다. 떠 있는 알림은 단추를 가리게 될 때만 올린다

export function toast(text) {
  if (/** @type {HTMLDialogElement} */ ($('done')).open) return; // 완료 창이 열려 있으면 띄우지 않는다
  $('toasttext').textContent = text;
  lift();
  if (!up()) open(true);
  if (document.ariaNotify) document.ariaNotify(text);
  else { const a = $('announce'); a.textContent = ''; requestAnimationFrame(() => (a.textContent = text)); }
  hideLater();
}
/** 바로 닫는다 (다른 화면으로 옮기거나 창을 열 때: 앞의 알림이 따라오거나 창을 가리지 않게) */
export function hideToast() {
  clearTimeout(hideTimer);
  if (up()) open(false);
}
document.addEventListener('pz-dialog', hideToast);
function hideLater() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    if (box.matches(':hover, :focus-within')) return hideLater();
    if (up()) open(false);
  }, 4000);
}
box.querySelector('.toastx')?.addEventListener('click', hideToast);
box.addEventListener('pointerenter', () => clearTimeout(hideTimer));
box.addEventListener('pointerleave', hideLater);
box.addEventListener('focusin', () => clearTimeout(hideTimer));
box.addEventListener('focusout', hideLater);
