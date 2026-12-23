// 유리 테마 (js/theme/): 사용자가 받겠다고 할 때만 받아서 켠다. 이 모듈은 단추와 설정만 맡는다.
// HTML-in-Canvas(크롬 157부터)가 없는 브라우저에서는 단추를 보이지 않는다
import { $, HOME } from './dom.js';
import { themeOf, setTheme, glassClear, setGlassClear } from './store.js';
import { toast } from './toast.js';

const button = $('btheme'), clear = $('bclear');
const forced = matchMedia('(forced-colors: active)'), solid = matchMedia('(prefers-reduced-transparency: reduce)');
/** @type {{ off(): void, setClear(on: boolean): void } | null} 켜져 있는 테마 */
let live = null;
let busy = false;

const supported = () => {
  const c = /** @type {any} */ (document.createElement('canvas'));
  c.setAttribute('content', 'drawable'); // 옛 크롬의 시험판은 메서드만 있고 이 속성을 모른다
  return c.content === 'drawable' && 'texElementSubImage2D' in WebGL2RenderingContext.prototype;
};
const label = () => {
  button.textContent = busy ? '유리 테마 받는 중…' : live ? '유리 테마 끄기' : themeOf() ? '유리 테마 켜기' : '유리 테마 받기 (120KB)'; // 크기는 tests/check.js가 확인한다
  clear.hidden = !live || !solid.matches; // 기기에서 투명 효과를 꺼 둔 사람에게만
  clear.textContent = glassClear() ? '불투명하게' : '투명하게';
};
const styles = () => new Promise((resolve, reject) => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = HOME + 'js/theme/glass.css';
  link.onload = () => resolve(link);
  link.onerror = () => { link.remove(); reject(new Error('glass.css')); };
  document.head.append(link);
});
/** @type {Promise<any> | null} */
let files = null;
const load = () => (files = files || Promise.all([import(HOME + 'js/theme/glass.js'), styles()]).then(([m]) => m).catch((e) => { files = null; throw e; }));

/** 켜고 끌 때 옅어졌다가 새 모습으로 다시 떠오른다. startViewTransition은 바뀌는 동안 누른 것을 버리므로 쓰지 않는다 @param {() => void} change */
const blend = async (change) => {
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const fade = document.body.animate({ opacity: [1, 0] }, { duration: 110, easing: 'ease-in', fill: 'forwards' });
  await fade.finished;
  try { change(); } finally { document.body.animate({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out' }); fade.cancel(); }
};
/** 누르고 있던 것(끌기 등)을 뗄 때까지 기다린다: 손 밑에서 화면이 바뀌지 않게 */
const letGo = async () => { while (document.querySelector(':active')) await new Promise((r) => setTimeout(r, 50)); };
async function turnOn() {
  if (busy || live || forced.matches) return;
  busy = true;
  label();
  try {
    const m = await load(), made = await m.ready();
    await letGo();
    if (forced.matches) throw new Error('forced-colors');
    await blend(() => { live = m.start({ made, clear: glassClear(), lost: () => { turnOff(); toast('그래픽 연결이 끊겨 유리 테마를 껐습니다.'); } }); });
    setTheme('glass');
  } catch (e) {
    console.error(e);
    toast('유리 테마를 켜지 못했습니다. 인터넷 연결을 확인하십시오.');
  }
  busy = false;
  label();
}
function turnOff() {
  live?.off();
  live = null;
  label();
}

export function startTheme() {
  if (!supported()) return;
  const show = () => { button.hidden = forced.matches; if (forced.matches) turnOff(); label(); }; // 색을 직접 정한 화면(고대비)에서는 쓰지 않는다
  button.addEventListener('click', () => { if (live) { setTheme('off'); blend(turnOff); } else turnOn(); });
  clear.addEventListener('click', () => { setGlassClear(!glassClear()); live?.setClear(glassClear()); label(); });
  forced.addEventListener('change', show);
  solid.addEventListener('change', label);
  show();
  if (themeOf() === 'glass') turnOn();
}
