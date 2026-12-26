// 화면 공통: 요소 찾기, 스크립트 주소 규칙, 규칙 글 그리기, 창 바깥 누르기
export const $ = (id) => document.getElementById(id);

/** 누르기 같은 급한 일에만 잠깐 자리를 비켜 준다. 화면은 그리지 않을 수 있다 @returns {Promise<void>} */
export const rest = () => {
  const s = /** @type {any} */ (window).scheduler; // 없는 브라우저도 있다 (사파리)
  return s?.yield ? s.yield() : new Promise((r) => setTimeout(r));
};
let worked = 0, since = 0, share = 8; // 지난번 그린 뒤로 일한 시간, 지금 조각을 시작한 때, 한 장면에 일할 시간(ms)
/** 한 장면이 그려질 때까지 (안 그리는 탭에서는 50ms만 기다린다) */
export const drawn = () => new Promise((r) => { const late = setTimeout(r, 50); requestAnimationFrame(() => setTimeout(() => { clearTimeout(late); r(undefined); })); });
/** 긴 일을 나눌 때: 화면이 다른 일(그리기, 누르기)을 할 틈을 준다 */
export const breathe = async () => {
  // rest로 이은 조각은 브라우저가 그리기보다 먼저 돌려 한 장면 안에 줄줄이 붙는다. 그래서 share 넘게 일했으면 정말로 한 장면을 그리게 한다 (안 그리는 탭에서는 50ms만 기다린다)
  // 쉬는 동안은 일한 시간에 넣지 않는다: 넣으면 그리기가 느린 기기에서는 조각마다 한 장면씩 기다려 몇십 초가 걸린다
  const now = performance.now();
  worked += now - since;
  if (document.hidden || worked <= share) await rest();
  else {
    worked = 0;
    await drawn();
    share = Math.min(Math.max(8, (performance.now() - now) / 4), 40); // 그리기가 느린 기기에서는 기다린 시간의 1/4까지 일한다: 8ms로 묶으면 일이 거의 나아가지 않는다
  }
  since = performance.now();
};

export const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };

/** 이 화면이 쓰는 js/ 폴더가 있는 곳. 배포한 사이트에서는 버전마다 다른 폴더(v/<버전>/, tests/site.js)다 */
export let HOME = new URL('../../', import.meta.url).href;
/** 받던 파일이 매달렸다: 이제부터 같은 파일의 사본(배포한 사이트에만, tests/site.js)에서 받는다 (까닭은 js/boot.js의 spare에) @returns {boolean} 옮길 사본이 있었는지 */
export const useSpare = () => { const from = HOME; HOME = from.replace(/(\/v\/[0-9a-f]{10})\/$/, '$1b/'); return HOME !== from; };
// 보안 정책(Trusted Types)이 스크립트 주소에 요구하는 규칙: 이 버전의 js/ 파일과 사이트의 sw.js만 허락한다
const checkURL = (u) => {
  if (u === 'sw.js') return new URL(u, location.href).href;
  if (!/^js\/(seeds\/|theme\/)?[\w-]+\.js$/.test(u)) throw new TypeError('허락하지 않은 스크립트 주소: ' + u);
  return HOME + u;
};
const tt = /** @type {any} */ (window).trustedTypes; // 아직 lib.dom에 없다
const policy = tt && tt.createPolicy('pz', { createScriptURL: checkURL });
/** @returns {any} 스크립트 src·Worker·serviceWorker.register에 넘길 주소 */
export const scriptURL = (u) => (policy ? policy.createScriptURL(u) : checkURL(u));

// 규칙 글에 쓰는 굵은 글씨(<b>)와 줄바꿈(<br>)만 요소로 만든다 (innerHTML을 쓰지 않는다)
export function richText(el, str) {
  el.textContent = '';
  let bold = false;
  for (const part of str.split(/(<\/?b>|<br>)/)) {
    if (part === '<b>') bold = true;
    else if (part === '</b>') bold = false;
    else if (part === '<br>') el.append(document.createElement('br'));
    else if (part) el.append(bold ? PZ.el('b', null, null, part) : part);
  }
}

/** 열려 있는 창 (규칙, 스테이지 고르기, 완료) @returns {HTMLDialogElement | null} */
export const openDialog = () => document.querySelector('dialog[open]');

/** 창을 연다. 창은 모두 이것으로 열어 늘 하나만 떠 있게 한다 (다른 창이 있으면 닫고 연다). 사람이 연 창이면 떠 있던 알림을 창을 가리지 않게 거둔다 (pz-dialog: toast.js). 단추에 초점이 가면 브라우저가 거기까지 굴려, 화면보다 긴 창은 제목이 잘린 채 열리므로 맨 위로 되돌린다 @param {HTMLDialogElement} dlg @param {boolean} [auto] 저절로 여는 것인지. 그러면 아직 읽지 못한 알림을 남긴다 */
export const openTop = (dlg, auto) => { const was = openDialog(); if (was && was !== dlg) was.close(); if (!auto) document.dispatchEvent(new Event('pz-dialog')); dlg.show(); for (const e of [dlg, dlg.querySelector('.sheetbody')]) if (e) e.scrollTop = 0; };

// 창은 showModal이 아니라 show로 연다. showModal은 바깥을 모두 잠그느라 브라우저가 판의 모든 요소를 다시 계산해, 느린 휴대폰이
// 여닫을 때마다 0.2~0.6초 멈춘다. 모달이 하던 일은 이렇게 나눠 맡는다:
// - 바깥을 누르지 못하게: 창 바로 뒤의 .shade가 화면을 덮는다 (index.html, style.css)
// - 화면 읽기 프로그램: aria-modal
// - 초점이 창 밖으로 나가지 않게, Esc·바깥 누르기로 닫기: 여기
export function dialogs() {
  const native = 'closedBy' in HTMLDialogElement.prototype; // 모르는 브라우저(사파리)에서는 Esc와 바깥 누르기를 직접 받는다
  document.addEventListener('keydown', (e) => {
    const dlg = openDialog();
    if (!dlg) return;
    if (e.key === 'Enter' && e.repeat) e.preventDefault(); // 판에서 누르고 있던 Enter가 막 열린 창의 단추까지 누르지 않게
    if (e.key === 'Escape' && !native) dlg.close();
    if (e.key !== 'Tab') return;
    // 감춘 단추(테마 색 따위)는 뺀다: 초점이 가지 않아 Tab이 그 앞에서 멈춘다
    const all = [.../** @type {NodeListOf<HTMLElement>} */ (dlg.querySelectorAll('button:not(:disabled, [tabindex="-1"])'))].filter((b) => b.getClientRects().length), i = all.indexOf(/** @type {any} */ (document.activeElement));
    e.preventDefault();
    if (!all.length) return;
    const to = all[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + all.length) % all.length]; to.focus();
    to.scrollIntoView({ block: 'nearest' }); // 단추가 하나뿐이면 초점이 이미 거기 있어 브라우저가 굴려 주지 않는다
  });
  if (!native) for (const s of document.querySelectorAll('.shade')) s.addEventListener('click', () => openDialog()?.close());
}
