// 푸는 판 하나: 걸린 시간, 되돌리기·다시 하기, 이어 풀기 저장, 완료 확인.
// 퍼즐과는 mount가 돌려준 손잡이(Controller)로만 이야기한다 (js/types.d.ts)
import { $, breathe, openTop } from './dom.js';
import { toast } from './toast.js';
import { readSave, writeSave, timeHidden, setTimeHidden, stageCleared, clearStage } from './store.js';
import { setRules, whenAutoClosed, warm, textsIn, readyRules } from './rules.js';
import { busy, placed } from './space.js';
import { showStage, prepareStages } from './stages.js';

/** @typedef {import('../types').Controller} Controller */
/** @typedef {import('../types').Puzzle} Puzzle */
/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {{ c: CatalogEntry, p: Puzzle | null, mode: string, seed: number, next: number | null }} Game  next: 미리 만드는 다음 스테이지 번호 */

const done = /** @type {HTMLDialogElement} */ ($('done'));
const OWN_UNDO = new Set(['klotski', 'tilt']); // 숫자판에 '한 수 무르기'가 있는 퍼즐

/** @type {Controller | null} */
let ctrl = null;
/** @type {Game | null} */
let cur = null;

export const current = () => cur;
let placing = false; // 새 판을 빈 판 뒤에서 놓는 중 (behind): 그동안은 누르기·키를 받지 않는다
export const controller = () => (placing ? null : ctrl);
export const closeDone = () => { if (done.open) done.close(); };

// ---------- 걸린 시간 ----------
// 시간을 숨겼거나 탭이 안 보이면 글자를 바꾸지 않는다 (다시 보일 때 바로 맞춘다)
// 탭을 떠나 있던 동안은 세지 않는다: 숨을 때 시각을 적어 두고, 돌아오면 그만큼 시작 시각을 늦춘다
let started = 0, pausedAt = 0, spent = 0, timer = 0, finished = false;
const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
};
const elapsed = () => Math.max(0, (pausedAt || Date.now()) - started); // 기기의 시계가 뒤로 맞춰져도 0부터
const startClock = (from = 0) => { const now = Date.now(); started = now - from; pausedAt = document.hidden ? now : 0; }; // 뒤에 있는 탭에서 열었으면 볼 때부터 센다
const runClock = () => { clearInterval(timer); beat = Date.now(); if (!document.hidden) timer = setInterval(() => { skipSleep(); tick(); }, 1000); };
// 판을 띄운 채 기기가 잠들면 탭이 숨지 않아 잠든 시간까지 세게 된다. 매초 오던 것이 오래 비었거나 시계가 뒤로 갔으면 그만큼 뺀다
let beat = 0; // 마지막으로 깨어난 시각
const skipSleep = () => { const now = Date.now(), gap = now - beat; beat = now; if (gap < 0 || gap > 10000) started += gap - 1000; };
// 글자 마디의 내용만 고친다. textContent로 마디를 갈아 끼우면 :has() 규칙 때문에 브라우저가 판 전체의 모양을 매초 다시 계산한다
const clockText = $('ptime').appendChild(document.createTextNode(''));
const setTime = (ms) => { const s = fmt(ms); if (clockText.data !== s) clockText.data = s; };
function tick() { if (!finished && !document.hidden && !$('pstatus').classList.contains('notime')) setTime(elapsed()); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!pausedAt) pausedAt = Date.now(); persist(false); }
  else { if (pausedAt) { started += Date.now() - pausedAt; pausedAt = 0; } adopt(); }
  if (ctrl && !finished && !document.hidden) runClock(); else clearInterval(timer); // 보이지 않는 동안은 매초 깨어나지 않는다
  tick();
});
window.addEventListener('pagehide', () => persist(false));
// 걸린 시간은 알려 주기만 한다 (제한 시간 없음). 매초 바뀌는 글자가 거슬리면 숨길 수 있다 (KWCAG 6.2.2 정지 기능)
function showTimePref() {
  $('pstatus').classList.toggle('notime', timeHidden());
  tick();
}
$('btime').addEventListener('click', () => { setTimeHidden(!timeHidden()); showTimePref(); });
showTimePref();
// 처음 저절로 연 규칙을 읽는 동안은 걸린 시간에 넣지 않는다 (아직 판을 건드리지 않았으면 닫을 때 시간을 0부터)
whenAutoClosed(() => { if (ctrl && last === initial && !finished) { startClock(); tick(); } });

// ---------- 되돌리기와 이어 풀기 ----------
// 판이 바뀔 때마다 퍼즐의 상태(ctrl.save())를 글자로 적어 두고, 바뀌기 전 것을 쌓는다 (되돌리기).
// 지금 상태와 걸린 시간은 판 주소(퍼즐/난이도/번호)마다 저장해 다시 열면 이어 푼다
let hist = [], future = [], last = null, initial = null, boardId = '';
/** 이 탭이 마지막으로 읽었거나 적은 저장의 상태. 저장된 것이 이것과 다르면 다른 탭이 같은 판을 더 푼 것이다 @type {string | null} */
let stored = null;
// 판 지문: 문제(JSON)의 FNV-1a 해시. 같은 번호라도 생성기를 고쳐 판이 바뀌면 옛 저장을 새 판에 얹지 않는다
const fingerprint = (q) => {
  const s = JSON.stringify(q);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
const snap = () => (ctrl && ctrl.save ? JSON.stringify(ctrl.save()) : null);
/** 칸마다 값 하나를 적는 배열 */
const isCells = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => !x || typeof x !== 'object');
/** 저장한 상태가 처음 상태와 같은 꼴인지. 칸이나 줄의 수가 다르면 다른 판의 것이다 (선이나 조각의 목록은 길이가 달라지므로 배열인지만 본다) */
const sameKind = (state, first) => {
  if (!state || typeof state !== typeof first || Array.isArray(state) !== Array.isArray(first)) return false;
  if (isCells(first)) return isCells(state) && state.length === first.length;
  if (Array.isArray(first) && first.length && first.every(isCells)) return state.length === first.length && first.every((row, i) => isCells(state[i]) && state[i].length === row.length);
  return true;
};
const keyOf = () => cur && `${cur.c.id}/${cur.mode}/${cur.seed}`;
/** @param {boolean} [moved] 방금 판을 바꾸었는지. 아니면(탭이 가려질 때 등) 다른 탭이 적은 것을 덮어쓰지 않는다 */
function persist(moved = true) {
  const k = keyOf();
  if (!k || !ctrl || last === null) return;
  if (!moved && (readSave(k)?.s ?? null) !== stored) return;
  stored = last === initial && !finished ? null : last;
  writeSave(k, stored === null ? null : { s: last, t: finished ? spent : elapsed(), done: finished, b: boardId });
}
/** 저장한 상태와 시간을 판에 얹는다 @param {import('./store.js').Save} saved @returns {boolean} 얹었는지 (망가진 저장이면 판을 그대로 둔다) */
function resume(saved) {
  let solved = false;
  try {
    const state = JSON.parse(saved.s);
    if (!sameKind(state, JSON.parse(initial))) throw new TypeError('이 판의 저장이 아님');
    ctrl.load(state);
    solved = ctrl.check().done; // 얹을 수는 있어도 규칙 검사에서 넘어지는 망가진 저장도 여기서 거른다
  } catch (e) { ctrl.load(JSON.parse(last)); return false; }
  last = stored = saved.s;
  startClock(saved.t);
  finished = saved.done === true || solved;
  if (finished) { spent = saved.t; clearStage(cur.c.id, cur.mode, cur.seed); nextState(); }
  return true;
}
/** 돌아와 보니 다른 탭에서 같은 판을 더 풀었으면 거기서 잇는다 (되돌리기로 이 탭의 것으로 돌아올 수 있다) */
function adopt() {
  const saved = controller() && ctrl.load && !held() ? readSave(keyOf()) : null, was = last;
  if (!saved || saved.s === stored || saved.b !== boardId || !resume(saved)) return;
  hist.push(was); future = [];
  $('msg').textContent = '';
  setTime(finished ? spent : elapsed());
  setInfo();
  undoState();
}
function undoState() {
  const b = /** @type {HTMLButtonElement} */ ($('bundo'));
  b.hidden = !!(ctrl && ctrl.ownUndo) || !(ctrl && ctrl.save);
  b.disabled = !hist.length;
}
function commit() {
  const s = snap();
  if (s === null || s === last) return;
  if (last !== null) { hist.push(last); if (hist.length > 1000) hist.shift(); }
  future = [];
  last = s;
  persist();
  undoState();
}
function restore(s) {
  ctrl.load(JSON.parse(s));
  last = s;
  $('msg').textContent = '';
  // 다 푼 모습으로 돌아왔으면('처음부터'를 무른 것) 다 푼 판이다: 그때의 시간으로 되돌리고 시계를 멈춘다
  if (setInfo().done && !finished) { finished = true; clearInterval(timer); setTime(spent); }
  persist();
  undoState();
}
// 끄는 도중에 판을 통째로 바꾸면, 그 끌기가 끝나면서 바뀐 판에 옛 끌기를 얹고 다시 하기 목록도 지운다.
// 그래서 키로 끌던 것은 먼저 끝맺어 한 수로 쌓고, 손가락·마우스로 누르고 있는 동안은 판을 바꾸지 않는다
const settle = () => { if (PZ.settle) PZ.settle(); return !held(); };
export function undo() {
  if (!controller() || !settle() || !hist.length) return;
  future.push(last);
  restore(hist.pop());
}
export function redo() {
  if (!controller() || !settle() || !future.length) return;
  hist.push(last);
  restore(future.pop());
}
// 끄는 동안 바뀐 것은 손을 뗄 때 한 번에 쌓는다 (선 하나를 긋는 것이 되돌리기 한 번)
/** 판을 누르고 있는 손가락이나 마우스. 판은 첫 손가락만 받으므로 둘째 손가락이 닿거나 떨어지는 것은 세지 않는다 @type {number | null} */
let pressing = null;
let touched = false; // 누르고 있는 동안 판이 바뀌었는지
export const held = () => pressing !== null;
$('board').addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; if (PZ.settle) PZ.settle(); pressing = e.pointerId; }, true);
const release = (e) => { if (e.pointerId !== pressing) return; pressing = null; setTimeout(() => { if (held()) return; if (touched) changed(); else commit(); }); };
window.addEventListener('pointerup', release, true);
window.addEventListener('pointercancel', release, true);
// 끄는 도중에는 단추판(키보드로 누른 것)도 받지 않는다: 끌던 블록이 딴 데로 가 있어 놓을 때 겹친다
$('pad').addEventListener('click', (e) => { if (held()) { e.preventDefault(); e.stopPropagation(); } }, true);
// 창 밖에서 떼는 등으로 마우스를 뗀 것을 놓치면, 돌아온 마우스가 누르지 않았는데도 판을 이어 끈다: 그때 끌기를 끝맺는다
window.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pressing || e.buttons || e.pointerType !== 'mouse') return;
  ($('board').querySelector('svg') || window).dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, isPrimary: true, pointerId: e.pointerId, pointerType: e.pointerType }));
}, true);

// ---------- 상태 줄과 완료 ----------
// 스테이지 번호는 옆의 번호 단추에 있다 (stages.js). 좁은 화면에서는 뒤가 잘리므로 남은 수를 덧붙인 말보다 먼저 적는다
function setInfo() {
  if (!ctrl) return;
  const r = ctrl.check();
  let s;
  if (r.done) s = '완료!';
  else if (r.note && r.empty === 0) s = r.note;
  else if (r.empty) s = `남은 ${r.unit || '칸'} ${r.empty}` + (r.note ? ' · ' + r.note : '');
  else s = r.note || (r.errors ? '규칙에 어긋난 곳이 있습니다' : '');
  $('pinfo').textContent = s;
  return r;
}

// 퍼즐이 판이 바뀔 때마다 부른다 (MountApi.changed)
function changed() {
  const r = setInfo();
  $('msg').textContent = '';
  // 끄는 도중에는 지나가며 잠깐 풀린 모양이 될 수 있다: 풀렸는지는 손을 뗀 모습으로 정한다. 창도 그때 연다
  // (누르고 있을 때 열면 브라우저가 떼는 것을 '창 바깥 누르기'로 여겨 창을 도로 닫는다)
  touched = held();
  if (touched) return;
  const won = !!r && r.done && !finished;
  if (won) {
    finished = true;
    clearInterval(timer);
    spent = elapsed();
    setTime(spent);
    clearStage(cur.c.id, cur.mode, cur.seed);
    nextState();
    $('donetime').textContent = `스테이지 ${cur.seed} 완료 · 걸린 시간 ${fmt(spent)}`;
    $('donenext').textContent = cur.seed < PZ.BOARDS ? '다음 스테이지' : '닫기';
  }
  commit();
  if (won && !done.open) openTop(done);
}

// 확인 글·완료 창·목록의 글자를 한가할 때 미리 익혀 둔다. 처음 보는 한글 글자마다 배치 시간이 들어, 느린 휴대폰은 처음 보일 때 0.1초 넘게 멈춘다
let warmed = false;
export function warmLater() {
  setTimeout(readyRules, 1500); // 규칙 글은 퍼즐마다 다르다
  if (warmed) return;
  warmed = true;
  const msg = $('msg'), says = ['다 맞았습니다!', '규칙에 어긋난 곳이 있습니다. 점선 테두리나 밑줄이 붙은 곳을 보십시오.', '지금까지 틀린 곳은 없습니다. 남은 칸 0123456789.', '처음 상태로 돌렸습니다. 되돌리기를 누르면 방금 전으로 돌아갑니다.'];
  setTimeout(prepareStages, 1500);
  setTimeout(() => warm([...says.map((s) => /** @type {[string, Element]} */ ([s, msg])), ...textsIn(done), ...textsIn($('stagedlg')), ...textsIn($('menu'))]), 1600);
}

// '확인' 단추
export function check() {
  if (!controller()) return;
  const r = ctrl.check();
  const m = $('msg');
  if (r.done) m.textContent = '다 맞았습니다!';
  else if (r.errors) m.textContent = `규칙에 어긋난 곳이 ${r.errors}군데 있습니다. 점선 테두리나 밑줄이 붙은 곳을 보십시오.`;
  else if (r.note && !r.empty) m.textContent = r.note;
  else m.textContent = `지금까지 틀린 곳은 없습니다. 남은 ${r.unit || '칸'} ${r.empty}.`;
}

// '처음부터' 단추. 되돌리기로 무를 수 있으므로 묻지 않는다. 다 푼 판을 다시 풀 때만 시간을 새로 잰다
export function reset() {
  if (!controller() || !settle()) return;
  const was = last;
  ctrl.reset();
  if (finished) { finished = false; startClock(); runClock(); tick(); }
  setInfo();
  commit();
  $('msg').textContent = last !== was && ctrl.save && !ctrl.ownUndo ? '처음 상태로 돌렸습니다. 되돌리기를 누르면 방금 전으로 돌아갑니다.' : '';
}

// '다음 스테이지' 단추: 지금 스테이지를 깼을 때만 (999가 끝). 다음 스테이지는 푸는 동안 미리 만들어 둔다
function nextState() {
  const b = /** @type {HTMLButtonElement} */ ($('bnew'));
  b.hidden = !cur || cur.seed >= PZ.BOARDS;
  b.disabled = !cur || stageCleared(cur.c.id, cur.mode) < cur.seed;
  if (cur) showStage(cur.c.id, cur.mode, cur.seed);
}
export function nextStage() {
  if (!cur || cur.seed >= PZ.BOARDS || stageCleared(cur.c.id, cur.mode) < cur.seed) return;
  location.hash = `${cur.c.id}/${cur.mode}/${cur.seed + 1}`;
}

// ---------- 판 열고 닫기 ----------
/** 지금 판을 저장하고 닫는다 @returns {Game | null} 닫은 판 */
export function leave() {
  if (ctrl) settle();
  persist(false);
  clearInterval(timer);
  ctrl = null;
  touched = false;
  const was = cur;
  cur = null;
  return was;
}

/** 새 판을 기다리기 시작한다. 만드는 동안에도 시간·되돌리기 자리를 미리 잡아 둔다 @returns {Game} */
export function begin(c, mode, seed) {
  cur = { c, p: null, mode, seed, next: null };
  placing = false;
  $('board').style.height = $('board').style.contain = '';
  nextState();
  // 시간 자리는 보이지 않게 남겨 둔다 (나중에 시간이 나타나며 상태 줄이 두 줄로 바뀌지 않게)
  // 스스로 무르기 단추가 있는 퍼즐은 되돌리기 단추를 감춘다
  const b = /** @type {HTMLButtonElement} */ ($('bundo'));
  b.hidden = OWN_UNDO.has(c.id);
  b.disabled = true;
  setTime(0);
  $('pstatus').classList.remove('failed');
  $('btime').style.visibility = 'hidden';
  return cur;
}

// 빈 판 뒤에 보이지 않게 판을 놓는다: 크기부터 맞추고, 그린 것을 조금씩 넣으며 그때마다 배치까지 끝낸다. 그래서 바꿔 끼울 때는 그리기만 남는다
async function behind(svg, height) {
  await breathe();
  // 초점과 키는 다 놓을 때까지 막아 둔다 (placing)
  const tab = svg.getAttribute('tabindex'), parts = [...svg.children].filter((e) => !e.classList.contains('errline')); // 밑줄은 글자가 들어올 때 다시 그어진다 (PZ.errUnderline)
  svg.textContent = '';
  svg.removeAttribute('tabindex');
  const board = $('board');
  // 놓는 동안 판 자리의 크기를 못박는다: 판 안에서 크기가 바뀌어도 브라우저가 화면 전체를 다시 배치하지 않게
  board.style.height = height + 'px';
  board.style.contain = 'size layout';
  svg.dataset.behind = ''; // style.css
  svg.getBoundingClientRect(); // 판이 들어올 자리를 먼저 배치한다
  await breathe();
  window.dispatchEvent(new Event('resize')); // 자리가 생겼으니 크기를 맞춘다 (PZ.crisp)
  // 한 번에 놓는 양은 걸린 시간을 보고 정한다: 느린 기기에서도 한 번이 50ms(멈칫함이 느껴지는 길이)를 넘지 않게
  for (let i = 0, many = 24; i < parts.length;) {
    await breathe();
    const t0 = performance.now(), from = i;
    for (let n = 0; i < parts.length && n < many; i++) n += 1 + parts[i].getElementsByTagName('*').length; // 묶음(g)은 안의 것까지 센다
    svg.append(...parts.slice(from, i)); // PZ.crisp가 바로 뒤에 화소에 맞춘다
    await null;
    svg.getBoundingClientRect();
    const ms = performance.now() - t0;
    many = Math.max(12, Math.min(many * 2, Math.round(many * 25 / Math.max(ms, 1))));
  }
  if (tab !== null) svg.setAttribute('tabindex', tab);
  await breathe();
}

/** 만든 문제를 판에 그리고, 이 판을 풀던 적이 있으면 그 상태와 시간에서 잇는다 @param {Puzzle} p */
export async function show(p, q, mode) {
  const me = cur;
  // 처음 여는 판이면 규칙 글을 넣고 한 박자 쉰다 (판 만들기와 한 번에 하지 않게)
  setRules(p);
  if ($('board').querySelector('.boardph')) { await breathe(); if (cur !== me) return; }
  // 판·숫자판을 비우고 새로 그리는 동안 그 자리 높이를 붙잡아 둔다. 판 크기를 재는 사이 문서가 잠깐
  // 짧아지면 브라우저가 스크롤을 끌어올리고 되돌리지 않는다. 새 판이 자리 잡은 다음 장면에 놓는다
  const board = $('board'), pad = $('pad');
  const stage = /** @type {HTMLElement} */ (board.parentNode);
  stage.style.minHeight = PZ.tallOf(stage) + 'px';
  const height = PZ.tallOf(board);
  requestAnimationFrame(() => requestAnimationFrame(() => { stage.style.minHeight = ''; }));
  // 빈 판(js/boot.js)이 있으면 새 판을 그 뒤에서 만들어 조각조각 놓은 뒤 바꿔 끼운다 (한 번에 하면 느린 휴대폰이 0.2~0.5초 멈춘다)
  const blank = board.querySelector('.boardph');
  for (const e of [...board.children]) if (e !== blank) e.remove(); // 놓다가 그만둔 판도
  pad.textContent = '';
  pad.dataset.for = p.id; // style.css
  $('msg').textContent = '';
  closeDone();
  finished = false;
  $('ptitle').textContent = p.title;
  boardId = fingerprint(q); // mount 전에 (퍼즐이 q를 고쳐 쓰더라도 같은 지문이 나오게)
  const made = p.mount(board, q, { pad, changed, toast });
  // 풀던 상태를 되살리는 일은 한 박자 뒤에. 그 전에 떠나면 ctrl이 없으므로 저장해 둔 것을 건드리지 않는다
  placing = !!blank;
  if (blank) { await breathe(); if (cur !== me) return; }
  ctrl = made;
  pad.hidden = !pad.childElementCount;
  // 판 이름과 조작법 (화면 읽기 프로그램이 판에 들어갈 때 읽는다)
  const svg = board.querySelector('svg');
  if (svg) { svg.setAttribute('aria-label', p.title); svg.setAttribute('aria-describedby', 'phowto'); }
  startClock();
  hist = []; future = [];
  initial = last = snap();
  let saved = keyOf() && readSave(keyOf());
  // 지문이 다르면 다른 판의 저장이다. 지문 없는 옛 저장은 예전처럼 얹어 보되, 지문을 적기 전에 판이 거의 다 바뀐 단계면 버린다
  if (saved && saved.b !== boardId) { writeSave(keyOf(), null); saved = null; }
  stored = saved ? saved.s : null;
  const resumed = !!saved && saved.s !== initial && !!ctrl.load && resume(saved);
  if (blank && svg) {
    await behind(svg, height);
    if (cur !== me) return;
    blank.remove();
    board.classList.remove('blank');
    board.style.height = board.style.contain = '';
    delete svg.dataset.behind;
  }
  placing = false;
  busy(false);
  placed(p.id, mode, svg);
  clearInterval(timer);
  if (!finished) runClock();
  $('btime').style.visibility = '';
  setTime(finished ? spent : elapsed());
  tick();
  setInfo();
  undoState();
  if (resumed) toast(saved.done ? '이미 다 푼 판입니다. 처음부터를 누르면 다시 풀 수 있습니다.' : '풀던 곳에서 이어 풉니다. 처음부터를 눌러도 되돌리기로 돌아올 수 있습니다.');
}
