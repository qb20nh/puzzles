// 푸는 판 하나: 걸린 시간, 되돌리기·다시 하기, 이어 풀기 저장, 완료 확인.
// 퍼즐과는 mount가 돌려준 손잡이(Controller)로만 이야기한다 (js/types.d.ts)
import { $ } from './dom.js';
import { toast } from './toast.js';
import { readSave, writeSave, addSolved, timeHidden, setTimeHidden, stageCleared, clearStage } from './store.js';
import { setRules, whenAutoClosed } from './rules.js';
import { busy, placed } from './space.js';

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
export const controller = () => ctrl;
export const closeDone = () => { if (done.open) done.close(); };

// ---------- 걸린 시간 ----------
// 시간을 숨겼거나 탭이 안 보이면 글자를 바꾸지 않는다 (다시 보일 때 바로 맞춘다)
// 탭을 떠나 있던 동안은 세지 않는다: 숨을 때 시각을 적어 두고, 돌아오면 그만큼 시작 시각을 늦춘다
let started = 0, pausedAt = 0, spent = 0, timer = 0, finished = false, solvedOnce = false;
const fmt = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`;
};
const elapsed = () => (pausedAt || Date.now()) - started;
const startClock = (from = 0) => { started = Date.now() - from; pausedAt = 0; };
const runClock = () => { clearInterval(timer); timer = setInterval(tick, 1000); };
function tick() { if (!finished && !document.hidden && !$('pstatus').classList.contains('notime')) $('ptime').textContent = fmt(elapsed()); }
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (!pausedAt) pausedAt = Date.now(); persist(); }
  else if (pausedAt) { started += Date.now() - pausedAt; pausedAt = 0; }
  tick();
});
window.addEventListener('pagehide', () => persist());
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
let hist = [], future = [], last = null, initial = null, pressing = false, boardId = '';
// 판 지문: 문제(JSON)의 FNV-1a 해시. 같은 번호라도 생성기를 고쳐 판이 바뀌면 옛 저장을 새 판에 얹지 않는다
const fingerprint = (q) => {
  const s = JSON.stringify(q);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};
const snap = () => (ctrl && ctrl.save ? JSON.stringify(ctrl.save()) : null);
const keyOf = () => cur && `${cur.c.id}/${cur.mode}/${cur.seed}`;
function persist() {
  const k = keyOf();
  if (!k || !ctrl || last === null) return;
  writeSave(k, last === initial && !finished ? null : { s: last, t: finished ? spent : elapsed(), done: finished, b: boardId });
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
  setInfo();
  persist();
  undoState();
}
export function undo() {
  if (!ctrl || !hist.length) return;
  future.push(last);
  restore(hist.pop());
}
export function redo() {
  if (!ctrl || !future.length) return;
  hist.push(last);
  restore(future.pop());
}
// 끄는 동안 바뀐 것은 손을 뗄 때 한 번에 쌓는다 (선 하나를 긋는 것이 되돌리기 한 번)
$('board').addEventListener('pointerdown', () => { pressing = true; }, true);
const release = () => { if (!pressing) return; pressing = false; setTimeout(commit); };
window.addEventListener('pointerup', release, true);
window.addEventListener('pointercancel', release, true);

// ---------- 상태 줄과 완료 ----------
// 스테이지 번호는 늘 앞에 둔다. 좁은 화면에서는 뒤가 잘리므로 남은 수를 덧붙인 말보다 먼저 적는다
function setInfo() {
  if (!ctrl) return;
  const r = ctrl.check();
  let s;
  if (r.done) s = '완료!';
  else if (r.note && r.empty === 0) s = r.note;
  else if (r.empty) s = `남은 ${r.unit || '칸'} ${r.empty}` + (r.note ? ' · ' + r.note : '');
  else s = r.note || (r.errors ? '규칙에 어긋난 곳이 있습니다' : '');
  $('pinfo').textContent = `스테이지 ${cur.seed}` + (s ? ' · ' + s : '');
  return r;
}

// 퍼즐이 판이 바뀔 때마다 부른다 (MountApi.changed)
function changed() {
  const r = setInfo();
  $('msg').textContent = '';
  if (r && r.done && !finished) {
    finished = true;
    clearInterval(timer);
    spent = elapsed();
    $('ptime').textContent = fmt(spent);
    clearStage(cur.c.id, cur.mode, cur.seed);
    nextState();
    $('donetime').textContent = `스테이지 ${cur.seed} 완료 · 걸린 시간 ${fmt(spent)}`;
    $('donenext').textContent = cur.seed < PZ.BOARDS ? '다음 스테이지' : '닫기';
    if (!done.open) done.showModal();
    if (!solvedOnce) { solvedOnce = true; addSolved(cur.p.id); }
  }
  if (!pressing) commit();
}

// '확인' 단추
export function check() {
  if (!ctrl) return;
  const r = ctrl.check();
  const m = $('msg');
  if (r.done) m.textContent = '다 맞았습니다!';
  else if (r.errors) m.textContent = `규칙에 어긋난 곳이 ${r.errors}군데 있습니다. 점선 테두리나 밑줄이 붙은 곳을 보십시오.`;
  else if (r.note && !r.empty) m.textContent = r.note;
  else m.textContent = `지금까지 틀린 곳은 없습니다. 남은 ${r.unit || '칸'} ${r.empty}.`;
}

// '처음부터' 단추. 되돌리기로 무를 수 있으므로 묻지 않는다. 다 푼 판을 다시 풀 때만 시간을 새로 잰다
export function reset() {
  if (!ctrl) return;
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
}
export function nextStage() {
  if (!cur || cur.seed >= PZ.BOARDS || stageCleared(cur.c.id, cur.mode) < cur.seed) return;
  location.hash = `${cur.c.id}/${cur.mode}/${cur.seed + 1}`;
}

// ---------- 판 열고 닫기 ----------
/** 지금 판을 저장하고 닫는다 @returns {Game | null} 닫은 판 */
export function leave() {
  persist();
  clearInterval(timer);
  ctrl = null;
  const was = cur;
  cur = null;
  return was;
}

/** 새 판을 기다리기 시작한다. 만드는 동안에도 시간·되돌리기 자리를 미리 잡아 둔다 @returns {Game} */
export function begin(c, mode, seed) {
  cur = { c, p: null, mode, seed, next: null };
  nextState();
  // 시간 자리는 보이지 않게 남겨 둔다 (나중에 시간이 나타나며 상태 줄이 두 줄로 바뀌지 않게)
  // 스스로 무르기 단추가 있는 퍼즐은 되돌리기 단추를 감춘다
  const b = /** @type {HTMLButtonElement} */ ($('bundo'));
  b.hidden = OWN_UNDO.has(c.id);
  b.disabled = true;
  $('ptime').textContent = '0분 00초';
  $('btime').style.visibility = 'hidden';
  return cur;
}

/** 만든 문제를 판에 그리고, 이 판을 풀던 적이 있으면 그 상태와 시간에서 잇는다 @param {Puzzle} p */
export function show(p, q, mode) {
  // 판·숫자판을 비우고 새로 그리는 동안 그 자리 높이를 붙잡아 둔다. 판 크기를 재는 사이 문서가 잠깐
  // 짧아지면 브라우저가 스크롤을 끌어올리고 되돌리지 않는다. 새 판이 자리 잡은 다음 장면에 놓는다
  const board = $('board'), pad = $('pad');
  const stage = /** @type {HTMLElement} */ (board.parentNode);
  stage.style.minHeight = stage.getBoundingClientRect().height + 'px';
  requestAnimationFrame(() => requestAnimationFrame(() => { stage.style.minHeight = ''; }));
  board.textContent = '';
  pad.textContent = '';
  $('msg').textContent = '';
  closeDone();
  finished = false;
  solvedOnce = false;
  $('ptitle').textContent = p.title;
  setRules(p);
  busy(false);
  boardId = fingerprint(q); // mount 전에 (퍼즐이 q를 고쳐 쓰더라도 같은 지문이 나오게)
  ctrl = p.mount(board, q, { pad, changed, toast });
  pad.hidden = !pad.childElementCount;
  // 판 이름과 조작법 (화면 읽기 프로그램이 판에 들어갈 때 읽는다)
  const svg = board.querySelector('svg');
  if (svg) { svg.setAttribute('aria-label', p.title); svg.setAttribute('aria-describedby', 'phowto'); }
  placed(p.id, mode, svg);
  startClock();
  hist = []; future = [];
  initial = last = snap();
  let saved = keyOf() && readSave(keyOf());
  // 지문이 다르면 다른 판의 저장이다. 지문 없는 옛 저장은 예전처럼 얹어 보되, 지문을 적기 전에 판이 거의 다 바뀐 단계면 버린다
  if (saved && saved.b !== boardId) { writeSave(keyOf(), null); saved = null; }
  let resumed = false;
  if (saved && saved.s !== initial && ctrl.load) {
    try {
      ctrl.load(JSON.parse(saved.s));
      last = saved.s;
      startClock(saved.t || 0);
      resumed = true;
      if (saved.done) { finished = solvedOnce = true; spent = saved.t || 0; clearStage(cur.c.id, cur.mode, cur.seed); nextState(); }
    } catch (e) { ctrl.load(JSON.parse(initial)); last = initial; }
  }
  clearInterval(timer);
  if (!finished) runClock();
  $('btime').style.visibility = '';
  $('ptime').textContent = fmt(finished ? spent : elapsed());
  tick();
  setInfo();
  undoState();
  if (resumed) toast(saved.done ? '이미 다 푼 판입니다. 처음부터를 누르면 다시 풀 수 있습니다.' : '풀던 곳에서 이어 풉니다. 처음부터를 눌러도 되돌리기로 돌아올 수 있습니다.');
}
