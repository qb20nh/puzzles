// 이 기기에 적어 두는 것 (localStorage). 저장하지 못해도 푸는 데는 지장이 없으므로 실패는 조용히 넘긴다
const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
/** 이 탭에서만 기억하는 것 (sessionStorage). 저장소를 막은 브라우저에서는 읽기만 해도 오류가 나므로 늘 이것으로 쓴다 */
export const tabGet = (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
/** @param {string | null} v null이면 지운다 @returns {boolean} 적었는지 */
export const tabSet = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); return true; } catch (e) { return false; } };
const json = (k) => { try { return JSON.parse(get(k)); } catch (e) { return null; } };

// ---------- 이어 풀기 ----------
// 판 주소(퍼즐/난이도/번호)마다 상태와 걸린 시간을 적는다. 최근 SAVE_MAX판만 남긴다
/** @typedef {{ s: string, t: number, done: boolean, b?: string }} Save  s: 퍼즐 상태(JSON), t: 걸린 시간(ms), b: 판 지문 (같은 번호라도 생성기가 바뀌어 판이 달라졌으면 버린다) */
const SAVE_MAX = 30, LIST = 'pz-saves';
/** @returns {string[]} 최근에 푼 판 주소, 새것부터 */
export const savedKeys = () => { const l = json(LIST); return Array.isArray(l) ? l.filter((k) => /^[\w-]+\/(easy|normal|hard)\/\d+$/.test(k)) : []; };
/** 꼴이 맞지 않는 저장은 없는 것으로 친다 @returns {Save | null} */
export function readSave(k) {
  const v = json('pz-save-' + k);
  return v && typeof v.s === 'string' ? { ...v, t: v.t >= 0 && v.t < 1e12 ? +v.t : 0 } : null;
}
/** @param {Save | null} save  null이면 지운다 (손대지 않은 판) */
export function writeSave(k, save) {
  try {
    const list = savedKeys().filter((x) => x !== k);
    for (const old of list.splice(save ? SAVE_MAX - 1 : SAVE_MAX)) localStorage.removeItem('pz-save-' + old);
    if (!save) localStorage.removeItem('pz-save-' + k);
    // 저장소가 꽉 찼으면 가장 오래된 판부터 지워 자리를 만든다 (지금 푸는 판이 먼저다). 목록까지 적혀야 다 적은 것이다: 목록에 없는 판은 이어 풀 수도 지울 수도 없다
    for (;;) {
      try {
        if (save) localStorage.setItem('pz-save-' + k, JSON.stringify(save));
        localStorage.setItem(LIST, JSON.stringify(save ? [k, ...list] : list));
        break;
      } catch (e) {
        const old = list.pop();
        if (!old) throw e;
        localStorage.removeItem('pz-save-' + old);
      }
    }
  } catch (e) { /* 저장 못 해도 푸는 데는 지장 없다 */ }
}

// 판 번호를 스테이지 1~999(미리 골라 둔 씨앗, 쉬운 것부터)로 바꾸며 같은 번호의 판이 모두 바뀌었다. 그 전 이어 풀기는 한 번만 지운다
const BOARD_V = '3';
export function dropOldSaves() {
  if (get('pz-board-v') === BOARD_V) return;
  try {
    for (const k of savedKeys()) localStorage.removeItem('pz-save-' + k);
    localStorage.removeItem(LIST);
  } catch (e) { /* 저장소를 못 쓰면 지울 것도 없다 */ }
  set('pz-board-v', BOARD_V);
}

// ---------- 스테이지 ----------
// 퍼즐·난이도마다 1스테이지부터 차례로 깬다. 깬 가장 높은 스테이지만 적고, 그다음 하나까지 열린다
const kept = /** @type {Map<string, number>} */ (new Map()); // 저장소에 적지 못한 기록. 이것이 없으면 저장소를 막은 브라우저에서는 깨도 다음 스테이지가 열리지 않는다
const stageKey = (id, mode) => `pz-stage-${id}-${mode}`;
export const stageCleared = (id, mode) => Math.min(PZ.BOARDS, Math.max(0, Math.trunc(Number(get(stageKey(id, mode)))) || 0, kept.get(stageKey(id, mode)) || 0));
/** 지금 열 수 있는 가장 높은 스테이지 (깬 것 + 1, 999까지) */
export const stageOpen = (id, mode) => Math.min(PZ.BOARDS, stageCleared(id, mode) + 1);
export function clearStage(id, mode, n) {
  if (n <= stageCleared(id, mode)) return;
  const k = stageKey(id, mode), list = savedKeys();
  // 꽉 찼으면 가장 오래된 이어 풀기부터 지워 자리를 만든다 (깬 기록이 먼저다)
  while (!set(k, String(n))) {
    const old = list.pop();
    if (!old) { kept.set(k, n); return; }
    writeSave(old, null);
  }
}

/** 푼 문제 수: 세 난이도에서 깬 스테이지를 더한 것. 따로 세어 적으면 다시 푼 판까지 세어 스테이지 창의 수와 어긋난다 */
export const solvedCount = (id) => ['easy', 'normal', 'hard'].reduce((n, mode) => n + stageCleared(id, mode), 0);

// ---------- 설정 ----------
export const timeHidden = () => get('pz-time-hidden') === '1';
export const setTimeHidden = (on) => set('pz-time-hidden', on ? '1' : '0');
/** 고른 테마 (js/app/theme.js): 테마 이름, 'off' 기본으로 되돌림, null 고른 적 없음 */
export const themeOf = () => get('pz-theme');
export const setTheme = (v) => set('pz-theme', v);
/** 이 기기에서 받은 적이 있는 테마들. 목록을 적기 전에는 유리 하나뿐이었다 @returns {string[]} */
export const themesGot = () => { const l = json('pz-themes'); return Array.isArray(l) ? l : themeOf() ? ['glass'] : []; };
export const addTheme = (name) => { const l = themesGot(); if (!l.includes(name) || !json('pz-themes')) set('pz-themes', JSON.stringify([...new Set([...l, name])])); };
/** 머티리얼 테마의 색상 (0보다 작으면 퍼즐마다 다르게) */
export const tone = () => { const v = get('pz-tone'); return v !== null && +v >= -1 && +v < 360 ? +v : 258; };
export const setTone = (v) => set('pz-tone', String(v));
/** 기기에서 투명 효과를 꺼 두었어도 유리를 투명하게 볼지 */
/** 투명 테마의 단추를 투명하게 할지. 고른 적이 없으면 null @returns {boolean | null} */
export const glassClear = () => { const v = get('pz-glass-clear'); return v ? v === '1' : null; };
export const setGlassClear = (on) => set('pz-glass-clear', on ? '1' : '0');
/** 이 퍼즐의 규칙 창을 저절로 연 적이 있는지. 창을 정말 열 때 적는다 (열기 전에 떠났으면 다음에 연다) */
export const rulesShown = (id) => !!get('pz-rules-' + id);
export const markRules = (id) => set('pz-rules-' + id, '1');

// ---------- 판 높이 ----------
// 퍼즐·난이도·화면 폭마다 실제로 그려진 판·숫자판 높이 (만드는 동안 그만큼 자리를 잡아 두려고)
/** @typedef {{ b: number, p: number }} Size  b: 판, p: 숫자판 */
const sizeKey = (id, mode) => `pz-h-${id}-${mode}-${Math.round(innerWidth / 20)}-${Math.round(innerHeight / 40)}${PZ.lens ? '-c' : ''}`;
/** 적어 둔 것이 없으면 화면 크기를 묻지 않는다 (물으면 브라우저가 배치부터 해서 처음 여는 느린 휴대폰이 멈칫한다) @returns {Size | null} */
export const readSize = (id, mode) => {
  try { if (!Object.keys(localStorage).some((k) => k.startsWith(`pz-h-${id}-${mode}-`))) return null; } catch (e) { return null; }
  const v = json(sizeKey(id, mode));
  return v && v.b > 0 ? { b: +v.b, p: +v.p || 0 } : null;
};
/** @param {Size} size */
export const writeSize = (id, mode, size) => set(sizeKey(id, mode), JSON.stringify(size));
