// 화면 공통: 요소 찾기, 스크립트 주소 규칙, 규칙 글 그리기, 창 바깥 누르기
export const $ = (id) => document.getElementById(id);

/** 긴 일을 나눌 때: 화면이 다른 일(그리기, 누르기)을 할 틈을 준다 @returns {Promise<void>} */
export const breathe = () => {
  const s = /** @type {any} */ (window).scheduler; // 없는 브라우저도 있다 (사파리)
  return s?.yield ? s.yield() : new Promise((r) => setTimeout(r));
};

export const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };

/** 이 화면이 쓰는 js/ 폴더가 있는 곳. 배포한 사이트에서는 버전마다 다른 폴더(v/<버전>/, tests/site.js)다 */
export const HOME = new URL('../../', import.meta.url).href;
// 보안 정책(Trusted Types)이 스크립트 주소에 요구하는 규칙: 이 버전의 js/ 파일과 사이트의 sw.js만 허락한다
const checkURL = (u) => {
  if (u === 'sw.js') return new URL(u, location.href).href;
  if (!/^js\/(seeds\/)?[\w-]+\.js$/.test(u)) throw new TypeError('허락하지 않은 스크립트 주소: ' + u);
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

// closedby="any"를 모르는 브라우저(사파리)에서도 창 바깥을 누르면 닫히게
export function lightDismiss() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
    dlg.addEventListener('click', (/** @type {MouseEvent} */ e) => {
      if (e.target !== dlg) return; // 창 안의 글·단추를 누른 것
      const r = dlg.getBoundingClientRect();
      if (r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right) return; // 창의 여백
      /** @type {HTMLDialogElement} */ (dlg).close();
    });
  }
}
