// 스테이지 고르기와 진행의 논리를 브라우저 없이 돌려 본다: 주소, 열린 번호, 깬 기록, 이어 풀기, 다음 스테이지, 막힌 저장소
// 실행: bun tests/stages.js
// 앱의 main.js·session.js·stages.js·store.js를 그대로 쓰고, 화면(DOM)과 퍼즐은 필요한 만큼만 흉내 낸다. 생김새와 초점은 tests/monkey.js가 크롬에서 본다
const path = require('path');
const APP = path.join(__dirname, '..', 'js', 'app') + path.sep, G = /** @type {any} */ (globalThis);
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));

// ---------- 흉내 낸 화면 ----------
class El extends EventTarget {
  constructor(tag = 'div') {
    super();
    Object.assign(this, { tag, id: '', attrs: /** @type {Record<string, string>} */ ({}), children: /** @type {any[]} */ ([]), parentElement: null, hidden: false, disabled: false, returnValue: '', words: '' });
    /** @type {any} */ (this).style = { setProperty() {} };
    const names = new Set(), self = /** @type {any} */ (this);
    self.classList = { add: (...a) => a.forEach((x) => names.add(x)), remove: (...a) => a.forEach((x) => names.delete(x)), contains: (x) => names.has(x), toggle: (x, on = !names.has(x)) => { if (on) names.add(x); else names.delete(x); return on; } };
    self.dataset = new Proxy({}, { get: (_, k) => self.attrs['data-' + String(k)], set: (_, k, v) => { self.attrs['data-' + String(k)] = String(v); return true; }, deleteProperty: (_, k) => delete self.attrs['data-' + String(k)] });
  }
  get parentNode() { return /** @type {any} */ (this).parentElement; }
  get childElementCount() { return this.kids.length; }
  get kids() { return /** @type {any} */ (this).children; }
  get textContent() { return /** @type {any} */ (this).words + this.kids.map((c) => c.textContent).join(''); }
  set textContent(v) { for (const c of this.kids) c.parentElement = null; /** @type {any} */ (this).children = []; /** @type {any} */ (this).words = String(v); }
  setAttribute(k, v) { const me = /** @type {any} */ (this); me.attrs[k] = String(v); if (k === 'class') String(v).split(' ').filter(Boolean).forEach((x) => me.classList.add(x)); if (k === 'id') me.id = String(v); }
  getAttribute(k) { return /** @type {any} */ (this).attrs[k] ?? null; }
  removeAttribute(k) { delete /** @type {any} */ (this).attrs[k]; }
  append(...a) { for (const c of a) { c.remove?.(); c.parentElement = this; this.kids.push(c); } }
  appendChild(c) { if (c instanceof El) this.append(c); return c; }
  remove() { const p = /** @type {any} */ (this).parentElement; if (p) { p.children = p.children.filter((c) => c !== this); /** @type {any} */ (this).parentElement = null; } }
  matches(sel) {
    const me = /** @type {any} */ (this);
    return sel.split(',').some((s) => { const m = /^([a-z]*)((?:\.[\w-]+|\[[^\]]+\])*)$/.exec(s.trim()); return !!m && (!m[1] || me.tag === m[1]) && (m[2].match(/\.[\w-]+|\[[^\]]+\]/g) || []).every((x) => { if (x[0] === '.') return me.classList.contains(x.slice(1)); const [k, v] = x.slice(1, -1).split('='); return k in me.attrs && (v === undefined || me.attrs[k] === v.replace(/"/g, '')); }); });
  }
  closest(sel) { for (let e = /** @type {any} */ (this); e; e = e.parentElement) if (e.matches(sel)) return e; return null; }
  querySelectorAll(sel) { return this.kids.flatMap((c) => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)]); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  contains(e) { for (; e; e = e.parentElement) if (e === this) return true; return false; }
  focus() { G.document.activeElement = this; }
  scrollIntoView() {} getBoundingClientRect() { return { x: 0, y: 0, width: 1, height: 1 }; }
  get open() { return 'open' in /** @type {any} */ (this).attrs; }
  show() { this.setAttribute('open', ''); }
  close(v) { if (!this.open) return; this.removeAttribute('open'); if (v !== undefined) /** @type {any} */ (this).returnValue = v; queueMicrotask(() => this.dispatchEvent(new Event('close'))); }
  /** 누르기: 꺼진 단추는 듣지 않고, 위로 번진다 */
  click() { if (/** @type {any} */ (this).disabled) return; for (let e = /** @type {any} */ (this); e; e = e.parentElement) { const ev = new Event('click'); Object.defineProperty(ev, 'target', { value: this }); e.dispatchEvent(ev); } }
}

/** 저장소. mode: 'ok', 'blocked' 읽기부터 막힘, 'full' 적을 자리가 없음 */
const box = { mode: 'ok', data: /** @type {Map<string, string>} */ (new Map()), room: Infinity };
const storage = { getItem: (k) => { if (box.mode === 'blocked') throw new Error('막힘'); return box.data.get(k) ?? null; }, removeItem: (k) => { if (box.mode === 'blocked') throw new Error('막힘'); box.data.delete(k); },
  setItem: (k, v) => { if (box.mode === 'blocked') throw new Error('막힘'); let n = String(v).length + k.length; for (const [a, b] of box.data) if (a !== k) n += a.length + b.length; if (n > box.room) throw new Error('꽉 참'); box.data.set(k, String(v)); } };

const ids = new Map(), body = new El('body'), html = new El('html');
const byId = (id) => { if (!ids.has(id)) { const e = /** @type {any} */ (new El(['done', 'stagedlg', 'rules'].includes(id) ? 'dialog' : 'div')); e.id = id; ids.set(id, e); body.append(e); } return ids.get(id); };
let hash = '', reloads = 0;
const setHash = (v) => { const h = v ? '#' + String(v).replace(/^#/, '') : ''; if (h === hash) return; hash = h; setTimeout(() => G.dispatchEvent(new Event('hashchange'))); };
const events = new EventTarget();
const errors = /** @type {string[]} */ ([]);
const define = (k, value) => Object.defineProperty(G, k, { value, configurable: true, writable: true });
define('window', G);
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) define(k, events[k].bind(events));
define('document', Object.assign(new EventTarget(), { hidden: false, title: '', activeElement: body, body, documentElement: html, getElementById: byId, createElement: (t) => new El(t), createTextNode: (data) => ({ data }), querySelector: (s) => body.querySelector(s), querySelectorAll: (s) => body.querySelectorAll(s) }));
define('location', { get hash() { return hash; }, set hash(v) { setHash(v); }, href: 'http://localhost/', protocol: 'file:', reload() { reloads++; } });
define('history', { state: null, replaceState: (_, __, u) => { hash = u; } });
define('localStorage', storage); define('sessionStorage', { getItem: () => null, setItem() {}, removeItem() {} });
define('HTMLDialogElement', El); define('requestAnimationFrame', (f) => setTimeout(f)); define('scrollTo', () => {}); define('scrollY', 0); define('innerWidth', 400); define('innerHeight', 800);
define('getComputedStyle', () => ({ gridTemplateColumns: '1px 1px 1px 1px 1px' }));
const complain = console.error; console.error = (...a) => { errors.push(a.map((e) => e?.stack || e).join(' ')); };
process.on('uncaughtException', (e) => errors.push(e.stack || String(e))); process.on('unhandledRejection', (e) => errors.push(String(/** @type {any} */ (e)?.stack || e)));

// 창과 난이도 단추의 짜임
byId('stagedlg').append(byId('choose'), byId('stagetabs'), byId('stagegrid'));
for (const m of ['easy', 'normal', 'hard']) { const b = new El('button'); b.setAttribute('class', 'chip'); b.setAttribute('data-mode', m); byId('choose').append(b); }
byId('stage').append(byId('board')); byId('play').hidden = true;
G.CSS = { escape: (s) => s };

// ---------- 흉내 낸 퍼즐: 칸 셋을 모두 1로 채우면 풀린다 ----------
let board = /** @type {any} */ (null);
const puzzle = { id: 'toy', title: '시험', mount(el, q, api) {
  let s = [0, 0, 0]; const svg = new El('svg'); el.append(svg);
  board = { q, put: (i, v) => { s[i] = v; api.changed(); }, solve: () => { s = [1, 1, 1]; api.changed(); } };
  return { check: () => { const empty = s.filter((v) => !v).length; return { done: !empty, errors: 0, empty }; }, save: () => s, load: (v) => { s = [...v]; }, reset: () => { s = [0, 0, 0]; }, key() {} };
} };
const PZ = G.PZ = { BOARDS: 999, catalog: [{ id: 'toy', title: '시험' }, { id: 'other', title: '다른' }], puzzles: [puzzle], tallOf: () => 100, letterOf: (e) => e.key, el: (tag, at, parent, text) => { const e = new El(tag); for (const k in at || {}) e.setAttribute(k, at[k]); if (text !== undefined && text !== null) e.textContent = text; parent?.append(e); return e; } };
const toasts = /** @type {string[]} */ (G.TOASTS = []);
// 논리와 상관없는 모듈은 빈 것으로 바꾼다. 문제는 번호를 그대로 담는다
const FAKE = {
  toast: 'export const toast = (s) => TOASTS.push(s), hideToast = () => {};',
  rules: 'const no = () => {}; export const setRules = no, whenAutoClosed = no, warm = no, textsIn = () => [], readyRules = no, setGoalOnly = no, firstRules = no, fillEarly = no, rulesWith = no;',
  space: 'const no = () => {}; export const busy = no, placed = no, holdSpace = no, stopLoading = no;',
  menu: 'const no = () => {}; export const buildCards = no, refreshCards = no, unfoldCards = () => no, focusCard = no, fillCredits = no;',
  theme: 'export const startTheme = () => {}, themeOn = () => false;',
  loader: "const p = () => ({ ...PZ.puzzles[0] }); export const loadPuzzle = async (c) => ({ ...p(), id: c.id }), findPuzzle = (id) => ({ ...p(), id }), seedsOf = () => '', urlOf = () => '';",
  maker: "export const generate = async (c, p, mode, seed) => ({ of: c.id + '/' + mode + '/' + seed }), makeAhead = () => null, warmUp = () => {};",
};
Bun.plugin({ name: 'fake', setup(b) { b.onLoad({ filter: new RegExp(`[\\\\/]js[\\\\/]app[\\\\/](${Object.keys(FAKE).join('|')})\\.js$`) }, ({ path: p }) => ({ contents: FAKE[path.basename(p, '.js')], loader: 'js' })); } });

// ---------- 검사 ----------
let bad = 0, count = 0;
const same = (what, got, want) => { count++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`✗ ${what}: 바란 것 ${JSON.stringify(want)}, 나온 것 ${JSON.stringify(got)}`); } };
const quiet = (what) => { same(what + ' (오류 없음)', errors.splice(0).map((e) => e.slice(0, 300)), []); };
const settle = async () => { for (let i = 0; i < 6; i++) await wait(1); };
const open = async (h) => { board = null; if (hash === (h && '#' + h)) G.dispatchEvent(new Event('hashchange')); else setHash(h); for (let i = 0; i < 100 && !(board && !byId('btime').style.visibility); i++) { await wait(1); if (!h) break; } await settle(); };
const nav = () => [hash, byId('stageno').textContent, byId('bprev').disabled, byId('bnext').disabled, byId('bnew').disabled, byId('bnew').hidden];
const win = async () => { board.solve(); await settle(); };
const press = async (id) => { byId(id).click(); await settle(); };
const doneNext = async () => { byId('done').close('new'); await settle(); };
const fresh = (cleared = {}) => { box.mode = 'ok'; box.room = Infinity; box.data.clear(); box.data.set('pz-board-v', '3'); for (const k in cleared) box.data.set('pz-stage-' + k, String(cleared[k])); toasts.length = 0; };
const numbers = () => byId('stagegrid').children.map((b) => [+b.dataset.n, b.disabled, b.classList.contains('cleared'), b.classList.contains('now')]);

(async () => {
  fresh();
  const store = await import(APP + 'store.js');
  const session = await import(APP + 'session.js');
  await import(APP + 'main.js'); await settle();
  quiet('목록으로 시작');

  // 1. 처음부터 차례로: 풀기 전에는 다음이 막히고, 풀면 하나만 열린다
  await open('toy/easy'); same('번호 없는 주소는 1', nav(), ['#toy/easy/1', '1', true, true, true, false]);
  await press('bnext'); await press('bnew'); session.nextStage(); await settle(); same('안 푼 채로는 못 넘어감', hash, '#toy/easy/1');
  for (let n = 1; n <= 30; n++) {
    same(`${n}: 맞는 문제`, board.q.of, 'toy/easy/' + n);
    board.put(0, 1); await settle(); same(`${n}: 덜 풀면 안 깬 것`, store.stageCleared('toy', 'easy'), n - 1);
    await win(); same(`${n}: 깸, 완료 창`, [store.stageCleared('toy', 'easy'), byId('done').open, byId('donenext').textContent], [n, true, '다음 스테이지']);
    if (n % 3 === 0) { byId('done').close(''); await settle(); same(`${n}: 창만 닫음`, nav(), [`#toy/easy/${n}`, String(n), n === 1, false, false, false]); await press(n % 2 ? 'bnext' : 'bnew'); } else await doneNext();
    same(`${n}: 다음으로`, nav(), [`#toy/easy/${n + 1}`, String(n + 1), false, true, true, false]);
  }
  same('다른 난이도·퍼즐은 그대로', [store.stageCleared('toy', 'normal'), store.stageCleared('other', 'easy'), store.solvedCount('toy')], [0, 0, 30]);
  quiet('차례로 풀기');

  // 2. 이미 깬 것을 다시 풀어도 기록이 줄거나 뛰지 않는다. 저장한 판은 이어진다
  await open('toy/easy/5'); same('깬 판을 다시 열기', [nav(), toasts.at(-1)?.slice(0, 7), byId('done').open], [['#toy/easy/5', '5', false, false, false, false], '이미 다 푼 ', false]);
  session.reset(); await settle(); await win(); same('다시 풀어도 30 그대로', store.stageCleared('toy', 'easy'), 30); byId('done').close(''); await settle();
  await open('toy/easy/31'); board.put(1, 1); await settle(); await press('bprev'); same('이전 화살표', hash, '#toy/easy/30'); await press('bnext'); same('돌아오면 이어 풀기', [hash, session.controller().save()], ['#toy/easy/31', [0, 1, 0]]);
  session.undo(); session.redo(); session.undo(); same('되돌려도 기록은 그대로', store.stageCleared('toy', 'easy'), 30);
  quiet('다시 풀기');

  // 3. 주소
  for (const [h, want, told] of /** @type {[string, string, boolean][]} */ ([['toy/easy/32', '31', true], ['toy/easy/999999999999999999999', '31', true], ['toy/easy/0', '31', false], ['toy/easy/-1', '31', false], ['toy/easy/1e1', '31', false], ['toy/easy/007', '31', false], ['toy/easy/3.5', '31', false], ['toy/easy/', '31', false], ['toy/easy/7/x', '7', false], ['toy/easy/31', '31', false]])) {
    toasts.length = 0; await open(h); same('주소 ' + h, [hash, byId('stageno').textContent, toasts.some((t) => t.startsWith('아직 열리지'))], ['#toy/easy/' + want, want, told]);
  }
  await open('toy/constructor/3'); same('모르는 난이도는 보통', hash, '#toy/normal/1'); await open('nothing/easy/1'); same('모르는 퍼즐은 목록', byId('menu').hidden, false);
  quiet('주소');

  // 4. 번호 창
  fresh({ 'toy-easy': 30, 'toy-hard': 999 }); await open('toy/easy/31'); await press('bstage');
  same('구간 탭', byId('stagetabs').children.map((t) => t.textContent), ['1–25', '26–50']);
  same('번호: 깬 것, 지금, 닫힌 것', numbers().filter((x) => [26, 30, 31, 32, 50].includes(x[0])), [[26, false, true, false], [30, false, true, false], [31, false, false, true], [32, true, false, false], [50, true, false, false]]);
  byId('stagegrid').querySelector('[data-n="32"]').click(); await settle(); same('닫힌 번호는 듣지 않음', [hash, byId('stagedlg').open], ['#toy/easy/31', true]);
  byId('stagegrid').querySelector('[data-n="31"]').click(); await settle(); same('지금 번호는 창만 닫음', [hash, byId('stagedlg').open], ['#toy/easy/31', false]);
  await press('bstage'); await press('stagetab0'); byId('stagetabs').children[0].click(); byId('stagegrid').querySelector('[data-n="7"]').click(); await settle(); same('다른 구간의 번호', [hash, board.q.of], ['#toy/easy/7', 'toy/easy/7']);
  await press('bstage'); byId('choose').children[2].click(); same('다 깬 난이도', [hash, byId('stagetabs').childElementCount, numbers().at(-1), byId('stagesum').textContent], ['#toy/easy/7', 40, [999, false, true, false], '어려움 999개 가운데 999개 깸']);
  byId('choose').children[1].click(); same('손대지 않은 난이도', numbers().filter((x) => !x[1]).map((x) => x[0]), [1]);
  byId('stagegrid').querySelector('[data-n="1"]').click(); await settle(); same('난이도를 바꿔 고르기', [hash, byId('stagemode').textContent], ['#toy/normal/1', '보통']);
  quiet('번호 창');

  // 5. 끝: 998 → 999
  fresh({ 'toy-easy': 997 }); await open('toy/easy'); same('998', nav(), ['#toy/easy/998', '998', false, true, true, false]); await win(); await doneNext(); same('999', nav(), ['#toy/easy/999', '999', false, true, true, true]);
  await win(); same('마지막을 깸', [byId('donenext').textContent, store.stageCleared('toy', 'easy')], ['닫기', 999]); await doneNext(); same('끝에서는 그대로', nav(), ['#toy/easy/999', '999', false, true, false, true]);
  quiet('끝');

  // 6. 다른 탭: 다른 탭에서 이 판까지 깼으면 돌아왔을 때 화살표가 열린다
  const show = async (hidden) => { G.document.hidden = hidden; G.document.dispatchEvent(new Event('visibilitychange')); await settle(); };
  fresh(); await open('toy/easy/1'); await show(true); box.data.set('pz-stage-toy-easy', '4'); await show(false); same('다른 탭에서 4까지 깸', nav(), ['#toy/easy/1', '1', true, false, false, false]);
  // 7. 창을 띄운 채 사이트 데이터를 지웠다
  fresh({ 'toy-easy': 59 }); await open('toy/easy/60'); box.data.clear(); await press('bstage'); byId('stagedlg').close(); await settle(); quiet('기록이 지워진 뒤 번호 창');
  // 8. 저장소가 막혔거나 꽉 찼어도 이 탭에서는 이어서 풀 수 있다
  fresh(); box.mode = 'blocked'; await open('other/easy/1'); for (let n = 1; n <= 3; n++) { await win(); await doneNext(); same(`막힌 저장소: ${n} 다음`, [hash, byId('stageno').textContent], ['#other/easy/' + (n + 1), String(n + 1)]); } quiet('막힌 저장소');
  fresh(); for (let i = 1; i <= 6; i++) store.writeSave('old/easy/' + i, { s: '0'.repeat(80), t: 1, done: false }); // 꽉 찬 저장소: 오래된 이어 풀기를 지워 깬 기록을 적는다
  box.room = [...box.data].reduce((a, [k, v]) => a + k.length + v.length, 0); await open('other/hard/1'); for (let n = 1; n <= 3; n++) { await win(); await doneNext(); same(`꽉 찬 저장소: ${n} 다음`, hash, '#other/hard/' + (n + 1)); } same('꽉 차도 기록이 남음', box.data.get('pz-stage-other-hard'), '3'); quiet('꽉 찬 저장소');
  same('가장 새 이어 풀기는 남음', [box.data.has('pz-save-old/easy/1'), box.data.has('pz-save-other/hard/3')], [false, true]);
  // 9. 엉터리 기록
  for (const [v, want] of /** @type {[string, number][]} */ ([['abc', 0], ['-3', 0], ['1e9', 999], ['3000000000', 999], ['Infinity', 999], ['12.7', 12], ['', 0], ['null', 0]])) { fresh({ 'junk-easy': v }); same('기록 ' + v, store.stageCleared('junk', 'easy'), want); }

  console.error = complain;
  console.log(bad ? `스테이지 진행: 문제 ${bad}건 / ${count}가지` : `스테이지 진행: 통과 (${count}가지)`);
  process.exit(bad ? 1 : 0);
})();
