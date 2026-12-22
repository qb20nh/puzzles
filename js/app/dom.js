// 화면 공통: 요소 찾기, 스크립트 주소 규칙, 규칙 글 그리기, 창 바깥 누르기
export const $ = (id) => document.getElementById(id);

/** 긴 일을 나눌 때: 화면이 다른 일(그리기, 누르기)을 할 틈을 준다 @returns {Promise<void>} */
export const breathe = () => {
  const s = /** @type {any} */ (window).scheduler; // 없는 브라우저도 있다 (사파리)
  return s?.yield ? s.yield() : new Promise((r) => setTimeout(r));
};

export const DIFF_NAMES = { easy: '쉬움', normal: '보통', hard: '어려움' };

// 보안 정책(Trusted Types)이 스크립트 주소에 요구하는 규칙: 이 사이트의 js/ 파일과 sw.js만 허락한다
const base = new URL('./', location.href).href;
const checkURL = (u) => {
  const href = new URL(u, base).href, rest = href.slice(base.length);
  if (!href.startsWith(base) || !/^(js\/(seeds\/)?[\w-]+\.js|sw\.js)$/.test(rest)) throw new TypeError('허락하지 않은 스크립트 주소: ' + u);
  return href;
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
