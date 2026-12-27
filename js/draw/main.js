// 크레용으로 그리고 종이를 찢는 화면 (draw/index.html). 셈은 tear.js, 그리기는 desk.js가 하고, 여기서는 손과 종이의 움직임, 되돌리기, 저장을 맡는다
import { $, scriptURL, drawn } from '../app/dom.js';
import { oklab } from '../theme/theme.js';
import { grit } from '../theme/crayon.js';
import { page, weigh, bounds, inside, nearest, leave, fibre, Crack } from './tear.js';
import { open, shaders } from './desk.js';
import { governor } from '../theme/scale.js';

// 크레용 [이름, 빨강, 초록, 파랑]: 화면의 색이 아니라 왁스에 든 안료의 색이다
const CRAYONS = /** @type {[string, number, number, number][]} */ ([['빨강', .8, .11, .1], ['주황', .95, .45, .1], ['노랑', 1, .8, .1], ['연두', .5, .75, .2], ['초록', .08, .45, .2], ['하늘', .3, .68, .9], ['파랑', .08, .26, .68], ['보라', .42, .18, .6], ['분홍', .96, .52, .68], ['갈색', .45, .24, .12], ['검정', .12, .11, .12], ['흰색', .98, .97, .94]]);
const PAPERS = { white: [.992, .976, .933], black: [.137, .145, .161] };
const HINTS = { draw: '종이 위에서 끌면 그려집니다.', rub: '끌면 크레용이 긁힙니다.', tear: '가로질러 끌면 찢어집니다.', move: '귀퉁이를 끌면 돌아갑니다.' };
const KEY = 'pz-draw', calm = matchMedia('(prefers-reduced-motion: reduce)'), night = matchMedia('(prefers-color-scheme: dark)');
const canvas = /** @type {HTMLCanvasElement} */ ($('desk')), say = (text) => { $('said').textContent = text; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (dt, k) => 1 - Math.exp(-dt * k);
const spin = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

/** @typedef {import('./desk.js').Sheet} Sheet */
/** @typedef {{ sheet: Sheet, ring: import('./tear.js').Ring, piv: number[], area: number, x: number, y: number, a: number, z: number, up: number, vz: number, tilt: number[], sway: number[], curl: number[], fresh?: boolean, field?: any, box?: number[], side?: number, tip?: number[], head?: number[], spread?: number, lift?: number, gone?: number, fade?: number, was?: number[], rev?: number, moved?: number }} Piece */
let pieces = /** @type {Piece[]} */ ([]), size = /** @type {number[]} */ ([]), ids = 0, desk = /** @type {Awaited<ReturnType<typeof open>>} */ (/** @type {any} */ (null));
const past = /** @type {any[]} */ ([]); let noise = /** @type {ReturnType<typeof fibre>} */ (/** @type {any} */ (null));
let tool = 'draw', crayon = 6, wide = 9, black = night.matches;

// ---------- 종이 ----------
/** @returns {Sheet} */
const sheetOf = (id = ids++) => ({ id, paper: PAPERS[black ? 'black' : 'white'], slide: [(id * 397) % 1900, (id * 611) % 1700], strokes: [], wax: null });
/** @returns {Piece} */
const pieceOf = (sheet, ring, more = {}) => { const { area, x, y } = weigh(ring); return { sheet, ring, piv: [x, y], area, x: 0, y: 0, a: 0, z: 0, up: 0, vz: 0, tilt: [0, 0], sway: [0, 0], curl: [1, 0, 0, 0], ...more }; };
const freshen = () => { if (!pieces[0]?.fresh) pieces.unshift(pieceOf(sheetOf(), page(size[0], size[1]), { fresh: true })); };
const touch = (p) => { if (p.fresh) { p.fresh = false; freshen(); } };
const boxOf = (ring, m = 24) => { const b = bounds(ring); return [b[0] - m, b[1] - m, b[2] - b[0] + m * 2, b[3] - b[1] + m * 2]; };
const shape = (p) => { if (!p.field) { p.box = boxOf(p.ring); p.field = desk.outline(p.ring, p.box); } return p; };
const toDesk = (p, x, y) => { const [a, b] = spin(x - p.piv[0], y - p.piv[1], p.a); return [p.x + a, p.y + b]; };
const toSheet = (p, x, y) => { const [a, b] = spin(x - p.x, y - p.y, -p.a); return [p.piv[0] + a, p.piv[1] + b]; };
/** (x, y)에 놓인 맨 위의 조각. reach: 이만큼 벗어나도 가장자리로 친다 */
const under = (x, y, reach = 0) => {
  for (let i = pieces.length - 1; i >= 0; i--) { const p = pieces[i]; if (p.gone) continue; const [u, v] = toSheet(p, x, y); if (inside(p.ring, u, v)) return p; }
  if (reach) for (let i = pieces.length - 1; i >= 0; i--) { const p = pieces[i]; if (p.gone) continue; const [u, v] = toSheet(p, x, y), at = nearest(p.ring, u, v); if (at && at.far < reach) return p; }
  return null;
};
const discard = (list) => { for (const p of list) { if (p.field) desk.giveBack(p.field); p.field = null; } for (const s of new Set(list.map((p) => p.sheet))) if (!pieces.some((p) => p.sheet === s)) desk.drop(s); };
/** 왁스가 묻은 종이가 너무 많아지면 가장 오래된 것부터 치운다. 그림 하나가 수십 MB라 휴대폰의 기억을 넘긴다 */
const crowd = () => {
  const most = clamp(Math.floor(2.2e8 / (size[0] * size[1] * desk.px ** 2 * 8)), 3, 10), used = [...new Set(pieces.filter((p) => p.sheet.wax && !p.gone).map((p) => p.sheet))].sort((a, b) => a.id - b.id);
  if (used.length <= most) return; for (const p of pieces) if (p.sheet === used[0]) p.gone = 1e-3; say('종이가 많아 가장 오래된 종이를 치웠습니다.');
};

// ---------- 되돌리기와 저장 ----------
const mark = () => { past.push({ pieces: pieces.filter((p) => !p.gone).map((p) => ({ p, now: { sheet: p.sheet, ring: p.ring, piv: p.piv, area: p.area, x: p.x, y: p.y, a: p.a, curl: p.curl, fresh: p.fresh } })), strokes: new Map(pieces.map((p) => [p.sheet, p.sheet.strokes.length])) }); if (past.length > 80) past.shift(); buttons(); };
let busy = false;
const undo = async () => {
  if (busy || hand) return; const was = past.pop(); buttons(); if (!was) return; const old = pieces;
  pieces = was.pieces.map(({ p, now }) => { if (p.ring !== now.ring && p.field) { desk.giveBack(p.field); p.field = null; } return Object.assign(p, now, { z: 0, up: 0, vz: 0, tilt: [0, 0], sway: [0, 0], side: 0, spread: 0, lift: 0, gone: 0, fade: 1 }); });
  discard(old.filter((p) => !pieces.includes(p))); busy = true;
  for (const [sheet, n] of was.strokes) if (pieces.some((p) => p.sheet === sheet) && (sheet.strokes.length !== n || n && !sheet.wax)) { sheet.strokes.length = n; await desk.redo(sheet, drawn); }
  busy = false; all(); store(); say('되돌렸습니다.');
};
let saving = 0;
const store = () => { clearTimeout(saving); saving = window.setTimeout(save, 700); };
const save = () => {
  clearTimeout(saving); if (!desk) return; const rings = [], index = new Map(), of = (ring) => { if (!index.has(ring)) { index.set(ring, rings.length); rings.push(ring.flatMap((p) => [Math.round(p.x * 100), Math.round(p.y * 100), p.f])); } return index.get(ring); }, alive = pieces.filter((p) => !p.gone);
  const text = JSON.stringify({ v: 1, size, sheets: [...new Set(alive.map((p) => p.sheet))].map((s) => ({ id: s.id, paper: s.paper, strokes: s.strokes.map((k) => ({ w: k.w, rub: k.rub, body: k.body, clip: of(k.clip), pts: k.pts.flatMap((p) => [Math.round(p[0] * 10), Math.round(p[1] * 10), Math.round(p[2] * 100)]) })) })), pieces: alive.map((p) => ({ s: p.sheet.id, r: of(p.ring), at: [p.x, p.y, p.a], curl: p.curl, fresh: p.fresh })), rings });
  try { localStorage.setItem(KEY, text); } catch (e) { /* 저장할 자리가 없거나 막혀 있다: 그림은 화면에만 남는다 */ }
};
const restore = () => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d?.v !== 1) return false;
    const rings = d.rings.map((r) => { const out = []; for (let i = 0; i < r.length; i += 3) out.push({ x: r[i] / 100, y: r[i + 1] / 100, f: r[i + 2] }); return out; }), sheets = new Map();
    for (const s of d.sheets) { const sheet = sheetOf(s.id); ids = Math.max(ids, s.id + 1); sheet.paper = s.paper; sheet.strokes = s.strokes.map((k) => { const pts = []; let u = 0; for (let i = 0; i < k.pts.length; i += 3) { const x = k.pts[i] / 10, y = k.pts[i + 1] / 10, l = pts.at(-1); if (l) u += Math.hypot(x - l[0], y - l[1]); pts.push([x, y, k.pts[i + 2] / 100, u]); } return { w: k.w, rub: k.rub, body: k.body, clip: rings[k.clip], pts }; }); sheets.set(s.id, sheet); }
    pieces = d.pieces.map((p) => pieceOf(sheets.get(p.s), rings[p.r], { x: p.at[0], y: p.at[1], a: p.at[2], curl: p.curl, fresh: p.fresh })); size = d.size; return pieces.length > 0;
  } catch (e) { return false; }
};

// ---------- 화면 ----------
const pilot = governor(1, .5); // 느린 기기에서는 해상도를 저절로 낮춰 매끄럽게 움직인다 (js/theme/scale.js)
let zoom = 1, shift = [0, 0], frame = 0, last = 0, worked = 0, dirty = /** @type {number[] | null | undefined} */ (undefined), tone = [.5, .4, .3];
const free = () => { const top = $('head').offsetHeight, foot = $('tools').offsetHeight; return [innerWidth, innerHeight - top - foot, top]; };
const wake = () => { if (!frame && desk) frame = requestAnimationFrame(tick); };
const all = () => { version++; dirty = null; wake(); }; // 전부 다시 그린다
const spot = (b) => { if (dirty === null) return; dirty = dirty ? [Math.min(dirty[0], b[0]), Math.min(dirty[1], b[1]), Math.max(dirty[2], b[2]), Math.max(dirty[3], b[3])] : b; };
const fit = () => {
  const [w, h, top] = free(); zoom = Math.min(1, (w - 20) / size[0], (h - 20) / size[1]); shift = [w / 2 / zoom, (top + h / 2) / zoom];
  const most = innerWidth * innerHeight < 5e5 ? 1.5e6 : 5e6, dots = Math.min(devicePixelRatio || 1, Math.sqrt(most / innerWidth / innerHeight)) * pilot.scale, W = Math.round(innerWidth * dots), H = Math.round(innerHeight * dots);
  desk.resize(W, H, W / innerWidth * zoom, shift); all();
};
const look = () => { tone = (oklab(getComputedStyle(canvas).backgroundColor) || tone).slice(0, 3); all(); };
/** 조각이 화면에서 차지하는 자리. 그림자와 들린 만큼 넉넉하게 */
const reach = (p) => { const b = boxOf(p.ring, 6), m = 34 + p.z * 1.6 + (p.lift || 0) * 90 + (p.spread || 0) * Math.max(b[2], b[3]) * 1.2 + (Math.abs(p.tilt[0]) + Math.abs(p.tilt[1])) * 300, c = [[b[0], b[1]], [b[0] + b[2], b[1]], [b[0], b[1] + b[3]], [b[0] + b[2], b[1] + b[3]]].map(([x, y]) => toDesk(p, x, y)); return [Math.min(...c.map((q) => q[0])) - m, Math.min(...c.map((q) => q[1])) - m, Math.max(...c.map((q) => q[0])) + m, Math.max(...c.map((q) => q[1])) + m]; };
let turn = 0, version = 0; // 몇째 장면인지, 화면 전체의 모습이 바뀐 횟수
/** 조각이 움직였다 */
const stir = (p) => { p.rev = (p.rev || 0) + 1; p.moved = turn; const b = reach(p); spot(b); if (p.was) spot(p.was); p.was = b; };

const tick = (t) => {
  frame = 0; turn++; const began = performance.now(), gap = last && t - last, dt = Math.min(.04, last ? (t - last) / 1000 : .016); last = t; let more = false;
  if (hand?.step) more = hand.step(dt) || more;
  for (const p of pieces.slice()) {
    if (p.gone) { p.gone += dt; p.x += dt * (900 + p.gone * 4200); p.y -= dt * 260; p.a += dt * .5; p.z += dt * 120; p.fade = clamp(1.4 - p.gone * 2.6, 0, 1); stir(p); more = true; if (p.gone > .55 || calm.matches) { pieces = pieces.filter((q) => q !== p); discard([p]); all(); } continue; }
    const held = hand?.piece === p && hand.lifted, aim = held ? 30 : 0; let move = false;
    if (p.side && !(hand?.crack && hand.piece === p)) { p.spread *= 1 - ease(dt, 9); p.lift *= 1 - ease(dt, held ? 5 : 8); move = true; if (p.spread < .002 && p.lift < .01) { p.side = 0; p.spread = p.lift = 0; } }
    if (Math.abs(p.z - aim) > .05 || Math.abs(p.vz) > .5) { p.vz += ((aim - p.z) * (held ? 160 : 60) - p.vz * (held ? 22 : 11)) * dt; p.z = Math.max(0, p.z + p.vz * dt); if (!p.z && p.vz < 0) p.vz = 0; move = true; } else { p.z = aim; p.vz = 0; } // 내려앉을 때는 공기에 떠서 천천히
    for (const i of [0, 1]) if (Math.abs(p.tilt[i]) > .0004 || Math.abs(p.sway[i]) > .002) { p.sway[i] += (-p.tilt[i] * 130 - p.sway[i] * 9) * dt; p.tilt[i] = clamp(p.tilt[i] + p.sway[i] * dt, -.35, .35) * (p.z < 2 && !held ? 1 - ease(dt, 14) : 1); move = true; } else p.tilt[i] = 0;
    if (move) { stir(p); more = true; }
  }
  if (dirty !== undefined) { const area = dirty; dirty = undefined; show(area); }
  if (gap && pilot.frame(gap, worked, t)) fit(); worked = performance.now() - began; if (more || dirty !== undefined) wake(); else { last = 0; desk.rested(); }
};
const flat = (p) => p.ring.length === 4 && !p.x && !p.y && !p.a && p.z < .3 && !p.side && !p.gone && !(hand?.piece === p && hand.crack);
const show = (area) => {
  const from = pieces.findLastIndex(flat), list = /** @type {any[]} */ ([]); // 온전한 종이 아래의 것은 보이지 않는다
  let n = pieces.findIndex((p, i) => i >= from && p.moved >= turn - 1); if (hand?.stroke) n = -1; let rest = 0; // n: 움직이는 첫 조각. 그 아래는 그려 둔 것을 쓴다
  for (let i = Math.max(0, from); i < pieces.length; i++) {
    const p = pieces[i]; if (i === n) rest = list.length; if (n < 0 && area && (p.was ||= reach(p)) && (p.was[0] > area[2] || p.was[2] < area[0] || p.was[1] > area[3] || p.was[3] < area[1])) continue;
    if (hand?.crack && hand.piece === p && hand.sides) { list.push(...hand.sides); continue; }
    list.push(Object.assign(shape(p), { flat: i === from && flat(p), live: hand?.stroke && hand.piece === p, rub: hand?.stroke?.rub }));
  }
  desk.paint(list, { desk: tone, paper: pieces[0].sheet.paper }, area, n < 0 ? null : [rest, version + '/' + pieces.slice(Math.max(0, from), n).map((p) => p.sheet.id + '.' + p.rev + '.' + p.ring.length).join()]);
};

// ---------- 손 ----------
let hand = /** @type {any} */ (null); // 지금 하고 있는 일. { piece, move, end, step }
const START = { draw: (x, y, f) => scribble(x, y, f, false), rub: (x, y, f) => scribble(x, y, f, true), tear: (x, y) => rip(x, y), move: (x, y) => take(under(x, y, 16), x, y) };

/** 긋기. 손이 지나간 점들을 매끄럽게 이어 왁스를 묻힌다 */
const scribble = (x, y, force, rub) => {
  let p = under(x, y); const raw = /** @type {number[][]} */ ([]), s = /** @type {import('./desk.js').Stroke} */ ({ w: rub ? Math.max(7, wide * 1.1) : wide, rub, body: rub ? [0, 0, 0] : CRAYONS[crayon].slice(1), pts: [], clip: [] }); let laid = 0;
  const add = (x, y, load) => { const l = s.pts.at(-1), d = l ? Math.hypot(x - l[0], y - l[1]) : 0; if (l && d < .8) return; s.pts.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(load * 100) / 100, l ? l[3] + d : 0]); };
  const flow = (upto) => { if (upto <= laid) return; desk.lay(p.sheet, s, laid, upto); const m = s.w + 6, b = [1e9, 1e9, -1e9, -1e9]; for (let i = laid; i <= upto; i++) { const [u, v] = toDesk(p, s.pts[i][0], s.pts[i][1]); b[0] = Math.min(b[0], u - m); b[1] = Math.min(b[1], v - m); b[2] = Math.max(b[2], u + m); b[3] = Math.max(b[3], v + m); } laid = upto; spot(b); wake(); };
  const begin = () => { mark(); touch(p); desk.wet(p.sheet); crowd(); s.clip = p.ring; me.piece = p; me.stroke = s; };
  const me = { piece: p, stroke: /** @type {any} */ (null),
    move(x, y, force) {
      if (!me.piece) { p = under(x, y); if (!p) return; begin(); } const [u, v] = toSheet(p, x, y), a = raw.at(-2), b = raw.at(-1); if (b && Math.hypot(u - b[0], v - b[1]) < 1.4) return; raw.push([u, v, force]); if (!b) return;
      const from = a ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b, to = [(b[0] + u) / 2, (b[1] + v) / 2], n = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / 3.6));
      for (let i = a ? 1 : 0; i <= n; i++) { const t = i / n, k = 1 - t; add(k * k * from[0] + 2 * k * t * b[0] + t * t * to[0], k * k * from[1] + 2 * k * t * b[1] + t * t * to[1], b[2] + (force - b[2]) * t); }
      flow(s.pts.length - 2);
    },
    end() {
      if (!me.piece) return; const l = raw.at(-1); if (raw.length > 1) add(l[0], l[1], l[2]); if (s.pts.length < 2) { s.pts = []; for (const [i, [a, b]] of [[-1, -.6], [1, .2], [-.6, .9], [.7, -.8]].entries()) s.pts.push([l[0] + a * s.w * .16, l[1] + b * s.w * .16, .8, i * 2]); } // 톡 찍은 점
      flow(s.pts.length - 1); desk.keep(p.sheet, s); p.sheet.strokes.push(s); spot(reach(p)); store();
    } };
  if (p) begin(); me.move(x, y, force); return me;
};

/** 들어 옮기기. 잡은 자리가 가운데에서 멀수록 끌려오며 돌아간다 */
const take = (p, x, y, torn = false) => {
  if (!p) return null; if (!torn) { mark(); touch(p); } pieces = pieces.filter((q) => q !== p); pieces.push(p); let gx = x, gy = y, tx = x, ty = y, went = 0;
  const [u, v] = toSheet(p, x, y), full = p.ring.length === 4;
  return { piece: p, lifted: true, fresh: torn,
    move(x, y) { tx = x; ty = y; },
    turn(a) { const [cx, cy] = toDesk(p, u, v); p.a += a; const [nx, ny] = toDesk(p, u, v); p.x += cx - nx; p.y += cy - ny; stir(p); wake(); },
    step(dt) {
      const k = calm.matches ? 1 : ease(dt, 24), mx = (tx - gx) * k, my = (ty - gy) * k; gx += mx; gy += my; went += Math.hypot(mx, my);
      const [rx, ry] = spin(u - p.piv[0], v - p.piv[1], p.a), long = Math.sqrt(p.area), da = clamp((rx * my - ry * mx) / (rx * rx + ry * ry + long * long * .3), -.12, .12) * (full ? .35 : 1); p.a += da; const [nx, ny] = spin(u - p.piv[0], v - p.piv[1], p.a); p.x = gx - nx; p.y = gy - ny; // 잡은 자리는 손에 붙어 있고, 나머지는 마찰로 뒤처진다
      if (!calm.matches) { const s = clamp(90 / long, .15, 1); p.sway[0] += mx * .07 * s; p.sway[1] += my * .07 * s; } stir(p); return Math.hypot(tx - gx, ty - gy) > .2;
    },
    end() {
      p.x += tx - gx; p.y += ty - gy; const [w, h] = [innerWidth / zoom, innerHeight / zoom], X = p.x + shift[0], Y = p.y + shift[1]; if (!torn && went < 1) { past.pop(); buttons(); }
      if (X < -20 || Y < -20 || X > w + 20 || Y > h + 20) { p.gone = 1e-3; say('종이를 책상 밖으로 치웠습니다.'); } else if (calm.matches) p.z = 0; else { p.sway[0] += (Math.random() - .5) * 1.1; p.sway[1] += (Math.random() - .5) * 1.1; }
      stir(p); store(); wake();
    } };
};

/** 찢기. 안쪽에서 끌기 시작해도, 끌고 온 쪽의 가장자리에서부터 찢겨 온다 */
const rip = (x, y) => {
  let p = under(x, y, 26), piece = /** @type {any} */ (null), wide = 0, up = .5, open = 0; const first = [x, y], fine = innerWidth * innerHeight < 5e5 ? 1 : 0; let X = x, Y = y, entered = false, fields = [null, null];
  const me = /** @type {any} */ ({ piece: null, crack: null, sides: null,
    move(x, y) {
      X = x; Y = y; if (piece) { piece.move(x, y); return; }
      if (!me.crack) {
        const far = Math.hypot(x - first[0], y - first[1]); if (far < 9) return; if (!p) { p = under(x, y); if (!p) { first[0] = x; first[1] = y; return; } }
        const [u, v] = toSheet(p, first[0], first[1]), [u1, v1] = toSheet(p, x, y), h = [u1 - u, v1 - v]; let from = nearest(p.ring, u, v, h);
        if (inside(p.ring, u, v) && !(from && from.far < (from.tip ? 40 : 30))) { const l = Math.hypot(h[0], h[1]), out = leave(p.ring, u, v, u - h[0] / l * 4e3, v - h[1] / l * 4e3); if (out) from = nearest(p.ring, out.x, out.y, h); }
        if (!from) { first[0] = x; first[1] = y; return; } mark(); touch(p); me.piece = p; me.crack = new Crack(p.ring, from, h, noise); if (from.far > 3 && inside(p.ring, u, v)) me.crack.pull(u, v);
      }
      const [a, b] = toSheet(p, x, y); if (entered ||= inside(p.ring, a, b)) me.crack.pull(a, b); wake(); // 손이 아직 종이 밖에 있으면 기다린다: 그리로 당기면 귀퉁이만 떨어진다
    },
    step(dt) {
      if (piece) return piece.step(dt); const c = me.crack; if (!c) return false; const moved = c.run(calm.matches ? 400 : 70); if (c.done) { split(c.done); return true; }
      const half = c.halves(); if (!half) return moved; const [one, two] = half.sides.map((r) => weigh(r).area), aim = one < two ? 1 : 0; up += (aim - up) * ease(dt, 7); const goal = calm.matches ? 0 : .05 + 22 / (c.long + 80); wide += (goal * Math.min(1, c.long / 30) - wide) * ease(dt, 10); open += (Math.min(1, c.long / 160) - open) * ease(dt, 8);
      const settled = Math.abs(aim - up) < .004 && Math.abs(goal * Math.min(1, c.long / 30) - wide) < .001; if (!moved && settled && me.sides) return false;
      const box = boxOf(c.ring), { tip } = c; p.box = box; me.sides = half.sides.map((ring, i) => {
        const weight = i ? 1 - up : up, seam = [tip.x, tip.y, half.to.x, half.to.y]; if (moved || !fields[i]) fields[i] = desk.outline(ring, box, seam, fields[i], fine || undefined);
        return { sheet: p.sheet, field: fields[i], box: boxOf(ring), x: p.x, y: p.y, a: p.a, piv: p.piv, z: p.z, tilt: p.tilt, curl: p.curl, side: i ? -1 : 1, tip: [tip.x, tip.y], head: [c.hx, c.hy], spread: wide * (.12 + .88 * weight), lift: calm.matches ? 0 : open * smooth(weight), weight, ajar: weight > .5 };
      }).sort((a, b) => a.weight - b.weight);
      const m = { ...p, spread: wide, lift: 1 }; const b = reach(/** @type {any} */ (m)); spot(b); if (p.was) spot(p.was); p.was = b; return true;
    },
    end() {
      if (piece) { piece.end(); return; } const c = me.crack; if (!c) return; for (let i = 0; i < 20 && !c.done; i++) if (!c.run(300, true)) break; if (c.done) { split(c.done); if (piece) piece.end(); return; }
      for (const f of fields) if (f) desk.giveBack(f); const s = me.sides?.[0]; if (p.field) desk.giveBack(p.field); p.field = null; p.ring = c.ring; void s; stir(p); all(); store(); say('종이가 조금 찢어졌습니다. 이어서 찢을 수 있습니다.'); // 틈만 남는다
    } });
  /** 두 조각으로 떨어졌다. 작은 쪽이 손에 남는다 */
  const split = (rings) => {
    const c = me.crack, was = me.sides, kids = rings.map((ring, i) => { const { x, y } = weigh(ring), [dx, dy] = toDesk(p, x, y), from = was?.find((s) => s.side === (i ? -1 : 1)); return pieceOf(p.sheet, ring, { x: dx, y: dy, a: p.a, z: p.z, side: from ? from.side : 0, tip: from?.tip, head: from?.head, spread: from?.spread || 0, lift: from?.lift || 0, was: p.was && [...p.was] }); }).filter((k) => k.area > 14);
    for (const f of fields) if (f) desk.giveBack(f); fields = [null, null]; me.sides = null; me.crack = null; const at = pieces.indexOf(p); kids.sort((a, b) => b.area - a.area); pieces.splice(at, 1, ...kids); if (p.field) desk.giveBack(p.field); p.field = null;
    const small = kids.at(-1), home = kids[0]; if (!small) return; for (const k of kids) if (k !== home || k.area < size[0] * size[1] * .5) { const a = Math.random() * 6.3; k.curl = calm.matches ? k.curl : [Math.cos(a), Math.sin(a), Math.min(2.4e-4, 9 / k.area), 0]; } // 찢긴 종이는 조금 말린다
    say(`종이가 찢어졌습니다. 조각 ${pieces.filter((q) => !q.fresh && !q.gone).length}개.`); void c; if (kids.length < 2) { all(); store(); return; }
    piece = take(small, X, Y, true); me.piece = small; me.lifted = true; all(); store();
  };
  return me;
};
const smooth = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };

// ---------- 누르기 ----------
const at = (e) => [e.clientX / zoom - shift[0], e.clientY / zoom - shift[1]];
let swift = 0, point = [0, 0, 0];
const forceOf = (e) => { if (e.pointerType === 'pen' && e.pressure) return clamp(.12 + e.pressure * 1.25, .12, 1.4); const d = Math.hypot(e.clientX - point[0], e.clientY - point[1]), dt = Math.max(1, e.timeStamp - point[2]); if (d) swift += (Math.min(4, d / dt) - swift) * .25; point = [e.clientX, e.clientY, e.timeStamp]; return .74 - Math.min(.26, swift * .1); }; // 빨리 그으면 덜 눌린다
let finger = -1;
const press = (x, y, force) => { if (!desk || busy || hand) return; hand = START[tool](x, y, force); wake(); }, release = () => { const h = hand; if (!h) return; h.end(); hand = null; wake(); };
canvas.addEventListener('pointerdown', (e) => { if (e.button || finger >= 0) return; finger = e.pointerId; try { canvas.setPointerCapture(finger); } catch (err) { /* 벌써 뗀 손가락 */ } aim(null); swift = 0; point = [e.clientX, e.clientY, e.timeStamp]; const [x, y] = at(e); release(); press(x, y, forceOf(e)); });
canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== finger || !hand) return; const list = e.getCoalescedEvents?.() || []; for (const c of list.length ? list : [e]) { const [x, y] = at(c); hand?.move(x, y, forceOf(c)); } wake(); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (e) => { if (/** @type {PointerEvent} */ (e).pointerId !== finger) return; finger = -1; release(); });

// 글쇠: 화살표로 손을 옮기고, 스페이스로 대고 뗀다
let key = /** @type {number[] | null} */ (null);
const aim = (to) => { key = to; $('aim').hidden = !to; if (to) $('aim').style.setProperty('translate', `${(to[0] + shift[0]) * zoom}px ${(to[1] + shift[1]) * zoom}px`); };
const DOWN = { draw: '크레용을 댔습니다.', rub: '긁기 시작합니다.', tear: '종이를 잡았습니다. 화살표로 찢으십시오.', move: '종이를 들었습니다.' };
canvas.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || !desk) return; const go = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (go) { e.preventDefault(); const k = e.shiftKey ? 3 : 14, [w, h] = [innerWidth / zoom, innerHeight / zoom], c = key || [0, 0]; aim([clamp(c[0] + go[0] * k, -shift[0], w - shift[0]), clamp(c[1] + go[1] * k, -shift[1], h - shift[1])]); if (hand && finger < 0) { for (let i = 1; i <= 3; i++) hand?.move(c[0] + (key[0] - c[0]) * i / 3, c[1] + (key[1] - c[1]) * i / 3, .66); wake(); } }
  else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (e.repeat || finger >= 0) return; if (!key) aim([0, 0]); if (hand) { release(); if (tool === 'draw' || tool === 'move') say('떼었습니다.'); } else { press(key[0], key[1], .66); say(hand ? DOWN[tool] : '여기에는 종이가 없습니다.'); } }
  else if ((e.key === '[' || e.key === ']') && hand?.turn) { e.preventDefault(); hand.turn(e.key === '[' ? -.1 : .1); }
  else if (e.key === 'Escape') { release(); aim(null); }
});
canvas.addEventListener('blur', () => { if (finger < 0) release(); aim(null); });
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } });

// ---------- 도구 ----------
const buttons = () => { /** @type {HTMLButtonElement} */ ($('undo')).disabled = !past.length; };
const crayons = $('crayons');
CRAYONS.forEach(([name, ...c], i) => {
  const label = document.createElement('label'), input = document.createElement('input'), stick = document.createElement('span'), text = document.createElement('span'); label.className = 'crayon'; label.title = name; input.type = 'radio'; input.name = 'crayon'; input.value = String(i); input.checked = i === crayon; stick.className = 'stick'; stick.style.setProperty('--c', `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`); text.className = 'visually-hidden'; text.textContent = name; label.append(input, stick, text); crayons.append(label);
});
const pick = (name) => { tool = name; canvas.dataset.tool = name; $('hint').textContent = HINTS[name]; $('tools').dataset.tool = name; };
$('tools').addEventListener('change', (e) => {
  const t = /** @type {HTMLInputElement} */ (e.target); if (t.name === 'tool') pick(t.value); if (t.name === 'size') wide = +t.value;
  if (t.name === 'crayon') { crayon = +t.value; if (tool !== 'draw') { /** @type {HTMLInputElement} */ (document.querySelector('[name=tool][value=draw]')).checked = true; pick('draw'); } } // 크레용을 집으면 그리려는 것이다
  if (t.id === 'black') { black = t.checked; if (pieces[0]?.fresh) { pieces[0].sheet.paper = PAPERS[black ? 'black' : 'white']; all(); store(); } }
});
$('undo').addEventListener('click', undo);
$('clear').addEventListener('click', () => { if (!desk || busy) return; release(); if (pieces.every((p) => p.fresh)) { say('이미 새 종이입니다.'); return; } mark(); pieces.forEach((p, i) => { if (!p.fresh) p.gone = 1e-3 + (i % 3) * .02; }); freshen(); all(); store(); say('종이를 치우고 새 종이를 놓았습니다.'); });
$('photo').addEventListener('click', () => { if (!desk) return; show(null); canvas.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = '크레용 그림.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); say('그림을 저장했습니다.'); }); });

// ---------- 시작 ----------
const work = (which) => new Promise((r, no) => { const w = new Worker(scriptURL('js/theme/crayon-paper.js')); w.onmessage = (e) => { r(e.data); w.terminate(); }; w.onerror = () => no(new Error('crayon-paper.js')); w.postMessage(which); });
/** 그래픽 장치를 일꾼에서 깨우고 셰이더를 먼저 번역한다 (js/warm.js). 화면에서 바로 하면 그동안 아무것도 누를 수 없다. 돌려주는 것은 그래픽 장치의 빠르기(GFLOPS). 깨우지 못해도 화면에서 여는 것이 느릴 뿐이다 */
const warm = () => new Promise((r) => { const w = new Worker(scriptURL('js/warm.js')), done = (speed) => { clearTimeout(late); r(speed); setTimeout(() => w.terminate(), 3000); }, late = setTimeout(done, 12000, 0); w.onerror = () => done(0); w.onmessage = ({ data }) => { if (data.part === 1) done(data.speed || 0); }; w.postMessage(shaders); });
/** 종이의 크기: 처음 연 화면에 넉넉히 들어가게 */
const measure = () => { const [w, h] = free(), pw = Math.min(w - 28, 760), ph = Math.min(h - 32, pw * 1.36); return [Math.round(Math.min(pw, ph * 1.42)), Math.round(ph)]; };
(async () => {
  try {
    const paper = [0, 1].map(work), speed = warm(); for (const p of paper) p.catch(() => {}); await drawn(); noise = fibre(grit()); await drawn(); // 첫 화면을 배치하는 일과 떼어 놓는다
    /** @type {HTMLInputElement} */ ($('black')).checked = black; if (!restore()) { pieces = []; size = measure(); } const fast = await speed; if (fast && fast < 60) pilot.scale = .7; desk = await open({ canvas, size, work: (which) => paper[which] }); freshen();
    for (const s of new Set(pieces.map((p) => p.sheet))) if (s.strokes.length) await desk.redo(s, drawn);
    fit(); look(); pick(tool); $('wait').hidden = true; canvas.classList.add('ready'); buttons();
    new ResizeObserver(fit).observe($('tools')); addEventListener('resize', fit); night.addEventListener('change', look); addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); save(); }); canvas.addEventListener('webglcontextrestored', () => location.reload());
  } catch (e) { console.warn(e); $('wait').textContent = '이 브라우저에서는 종이를 그리지 못합니다. 그래픽 가속을 켜거나 다른 브라우저로 열어 주십시오.'; }
})();
