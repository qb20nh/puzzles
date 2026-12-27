// 크레용 테마의 그리기: 화면의 요소를 하나하나 크레용 획으로 바꾸어 도화지에 긋는다. 브라우저가 그린 화면은 쓰지 않는다.
// 1. 읽기(sketch): 상자, SVG 도형, 글자마다 자리와 색을 읽어 획의 목록을 만든다. 칠은 왔다 갔다 하는 지그재그 한 획, 테두리는 이어 그은 선, 글자는 필순대로 그은 획(crayon.bin, tests/strokes.js)이다
// 2. 긋기(ink): 획마다 GPU가 지나간 자리를 칸 없이 화면의 점마다 셈한다. 크레용의 끝은 둥글고, 손의 힘과 종이가 되미는 힘이 같아지는 깊이까지 눌린다(훅의 법칙).
//    종이의 솟은 결 가운데 그 깊이에 닿은 것만 왁스를 긁어 가고, 오르막 쪽에 더 많이 묻는다. 닳은 크레용의 골은 획을 따라 줄로 남는다.
// 왁스가 묻는 모형은 Rudolf, Mould, Neufeld, "A Bidirectional Deposition Model of Wax Crayons" (Computer Graphics Forum 24(1), 2005)를 따른다
import { oklab } from './theme.js';

const SIZE = 20; // 토막 하나에 드는 수
/** 늘 같은 떨림이 나오게 하는 난수 (0~1) */
const rnd = (a, b = 0) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
const mix = (a, b, k) => a + (b - a) * k;
/** 손의 힘(닿은 칸마다 눌리는 평균 깊이) → 크레용이 내려가는 높이. 결의 높낮이가 고르게 퍼져 있으면(표준편차 1) 눌린 깊이의 합 φ(z) - z(1 - Φ(z))가 힘과 같아지는 z다 */
export const sink = (() => {
  const phi = (z) => Math.exp(-z * z / 2) / 2.5066, tail = (z) => { const t = 1 / (1 + .2316419 * Math.abs(z)), p = phi(z) * t * (.31938 + t * (-.35656 + t * (1.78148 + t * (-1.82126 + t * 1.33027)))); return z > 0 ? p : 1 - p; };
  const table = Array.from({ length: 201 }, (_, i) => { let a = -5, b = 4; for (let k = 0; k < 24; k++) { const z = (a + b) / 2; if (phi(z) - z * tail(z) > i / 50) a = z; else b = z; } return a; });
  return (f) => { const k = Math.min(199.99, Math.max(0, f * 50)), i = k | 0; return mix(table[i], table[i + 1], k - i); };
})();

/** 층으로 나눈 획을 담아 그래픽 쪽으로 보낼 그릇 */
let spare = new Float32Array(0);
/** 떨림을 재는 기준점 */
let home = [0, 0];
/** 획을 모으는 공책. 무엇을 그리는지(item)마다 늘 같은 떨림을 쓰고, 처음 보는 것은 그은 때를 적어 눈앞에서 그어지게 한다 */
export class Pad {
  constructor() { this.data = new Float32Array(SIZE * 4096); this.count = 0; this.known = new WeakMap(); this.log = /** @type {any[] | null} */ (null); this.open(new Map(), -1); }
  /** 새 쪽. old: 지난번에 그린 것들, now: 지금 (음수면 이미 그려져 있던 것으로 친다) */
  open(old, now) { this.n = 0; this.washes = /** @type {number[][]} */ ([]); /* 칠한 곳: [첫 획, 끝, 자리] */ this.seed = 1; this.base = 0; this.redo = this.rush = 0; /* rush: 움직이는 중이라 획을 새로 긋지 않는다 */ this.index = /** @type {Map<string, any[]> | null} */ (null); this.old = old; this.keys = new Map(); this.now = now; this.end = -1; this.at = -1; this.last = /** @type {any} */ (null); /* 바로 앞에 칠한 것 */ }
  /** 이제부터 그릴 것. part: 그 요소의 어느 부분, look: 모양과 색, box: 자리 [x0, y0, x1, y1], tint: 색, line: 선과 글자의 종류와 굵기 (칠에는 없다. 자리와 이것이 같으면 색만 바뀐 것이므로 다시 긋지 않고 제자리에서 색만 바꾼다).
   *  판은 바뀐 도형을 새 요소로 갈아 끼우므로 같은 자리의 앞 그림을 찾아 잇는다: 모양이 같으면 옮긴 것, 다르면 자라거나 줄어든 것이다. 떨림의 기준점(home)을 물려받아 그대로인 부분은 획도 그대로다 */
  item(el, part, look, box, tint, line = '') {
    this.close(); const [x, y] = box, key = part + look + '@' + x.toFixed() + ',' + y.toFixed(); let mine = el && this.known.get(el), it = this.redo ? null : mine && mine[part]; if (it && it.last !== this.old && it.last !== this.keys) it = null; // 바로 앞 그림에 없던 것(마우스를 뗐다가 다시 올린 칠)은 다시 긋는다
    if (!it || it.look !== look) {
      const was = this.old.get(key); if (was) it = was; else { const kin = it && (it.tint === tint || line && it.line === line) ? it : this.kin(String(part)[0] + tint, box, look) || (line ? this.kin('=' + line, box, look) : null); it = kin && kin.look === look ? kin : { id: kin ? kin.id : ++this.count, look, tint, line, born: this.rush ? -1 : this.redo ? this.now + this.redo * rnd(this.count, 21) : this.now, home: kin ? kin.home : [x, y], pen: kin?.pen, x, y, box }; }
      if (el) { if (!mine) this.known.set(el, mine = {}); mine[part] = it; }
    }
    if (it.x !== x || it.y !== y) { it.home = [it.home[0] + x - it.x, it.home[1] + y - it.y]; it.x = x; it.y = y; it.box = box; it.segs = null; }
    it.last = this.keys; this.keys.set(key, it); this.log?.push([key, it]); this.seed = it.id * 16 % 9973; this.it = it; this.at = this.n; this.owner = el; this.part = part; this.inside = /** @type {number[][]} */ ([]); home = it.home;
  }
  /** 앞 그림에서 같은 색으로 반 넘게 겹치는 것 */
  kin(name, [x0, y0, x1, y1], look) {
    let best = null, most = 0; for (const o of this.near(name)) { const [a, b, c, e] = o.box, w = Math.min(x1, c) - Math.max(x0, a) + 1, h = Math.min(y1, e) - Math.max(y0, b) + 1; if (w <= 0 || h <= 0) continue; const s = w * h / Math.min((x1 - x0 + 1) * (y1 - y0 + 1), (c - a + 1) * (e - b + 1)) + (o.look === look ? .3 : 0); if (s > .5 && s > most) { most = s; best = o; } }
    return best;
  }
  near(key) { if (!this.index) { this.index = new Map(); for (const [k, o] of this.old) for (const n of o.line ? [k[0] + o.tint, o.tint, '=' + o.line] : [k[0] + o.tint, o.tint]) { const l = this.index.get(n); if (l) l.push(o); else this.index.set(n, [o]); } } return this.index.get(key) || []; }
  /** 토막마다: 같은 색 왁스나 같은 굵기의 선이 이미 있는 자리면 1 */
  covered({ box: [x0, y0, x1, y1], segs, tint, line }) {
    const n = segs.length / 5, out = new Uint8Array(n), by = [...this.near(tint), ...(line ? this.near('=' + line) : [])].filter((o) => o.segs && o.segs !== segs && o.box[0] < x1 + 4 && o.box[2] > x0 - 4 && o.box[1] < y1 + 4 && o.box[3] > y0 - 4); if (!by.length) return out;
    for (let i = 0; i < n; i++) { let hit = 0; for (const t of [.17, .5, .83]) {
      const o = i * 5, x = segs[o] + (segs[o + 2] - segs[o]) * t, y = segs[o + 1] + (segs[o + 3] - segs[o + 1]) * t;
      find: for (const { segs: q } of by) for (let j = 0; j < q.length; j += 5) { const ux = q[j + 2] - q[j], uy = q[j + 3] - q[j + 1], k = Math.min(1, Math.max(0, ((x - q[j]) * ux + (y - q[j + 1]) * uy) / (ux * ux + uy * uy || 1))), near = (segs[o + 4] + q[j + 4]) * .32; if ((x - q[j] - ux * k) ** 2 + (y - q[j + 1] - uy * k) ** 2 < near * near) { hit++; break find; } }
    } out[i] = hit > 1 ? 1 : 0; }
    return out;
  }
  /** 그은 때를 나눠 적는다: 한 가지를 그리는 획들은 차례로 이어서 긋는다. 이미 왁스가 있는 곳은 건너뛴다 */
  close() {
    const from = this.at, it = this.it, d = this.data; this.at = -1; if (from < 0 || this.n === from) return;
    if (!it.segs) { const s = it.segs = new Float32Array((this.n - from) * 5); for (let i = from; i < this.n; i++) { const o = i * SIZE, q = (i - from) * 5; s[q] = d[o]; s[q + 1] = d[o + 1]; s[q + 2] = d[o + 2]; s[q + 3] = d[o + 3]; s[q + 4] = d[o + 10]; } }
    if (it.born < 0) return; const skip = it.skip?.length === this.n - from ? it.skip : it.skip = this.covered(it);
    // 꺾인 곳까지가 한 번의 움직임(leg)이다. 짧은 움직임은 느리고 긴 움직임은 빨라 걸리는 시간은 길이만큼 늘지 않는다 (등시성)
    const legs = []; let go = false; for (let i = from; i < this.n; i++) { if (skip[i - from]) { go = false; continue; } const o = i * SIZE, l = Math.hypot(d[o + 2] - d[o], d[o + 3] - d[o + 1]); if (!go || !d[o + 8] || Math.hypot(d[o + 4], d[o + 5]) < 1.2) legs.push([i, d[o + 8], 0, i]); go = true; const g = legs[legs.length - 1]; g[2] += l; g[3] = i; }
    if (this.inside.length) { const inner = (g) => +this.inside.some(([a, b]) => g[0] >= a && g[0] < b); legs.sort((a, b) => inner(a) - inner(b)); } // 사람은 테두리를 먼저 긋고 속을 칠한다. 쌓이는 차례는 그대로라 테두리가 칠에 묻히지 않는다
    let all = 0, long = 0; for (const g of legs) { all += Math.sqrt(g[2]); long += g[2]; } if (!all) return; const ms = Math.min(300, 90 + long * .22); let sum = 0;
    for (const [a, u, l, b] of legs) { const t = Math.sqrt(l); for (let i = a; i <= b; i++) { const o = i * SIZE; d[o + 16] = it.born + ms * sum / all; d[o + 17] = Math.max(1, ms * t / all); d[o + 18] = u; d[o + 19] = l; } sum += t; }
    this.end = Math.max(this.end, it.born + ms); if (this.part === 'f') this.last = { el: this.owner, it, from, n: this.n, ms }; else if (this.part === 's' && this.last?.el === this.owner) this.after(it.born + ms * .85);
  }
  /** 방금 새로 칠한 것은 테두리를 다 그을 무렵(when)부터 칠한다. 전부터 있던 칠은 건드리지 않는다 */
  after(when) { const f = this.last, late = f ? when - f.it.born : 0; if (!f || f.it.born < this.now || late <= 0) return; f.it.born += late; for (let i = f.from; i < f.n; i++) { const o = i * SIZE + 16; if (this.data[o] >= 0) this.data[o] += late; } this.end = Math.max(this.end, f.it.born + f.ms); }
  /** 지금부터 적는 것을 떼어 둘 준비. keep을 부르면 그사이의 획을 돌려준다 */
  mark() { this.close(); this.log = []; return [this.n, this.washes.length]; }
  keep([from, first]) { this.close(); const kept = { data: this.data.slice(from * SIZE, this.n * SIZE), washes: this.washes.slice(first).map(([a, b, ...box]) => [a - from, b - from, ...box]), items: this.log }; this.log = null; return kept; }
  /** 떼어 둔 획을 그대로 붙인다 */
  paste({ data, washes, items }) { this.close(); const from = this.n, n = data.length / SIZE; this.grow(n); this.data.set(data, from * SIZE); this.n += n; for (const [a, b, ...box] of washes) this.washes.push([a + from, b + from, ...box]); for (const [key, it] of items) { it.last = this.keys; this.keys.set(key, it); if (it.born >= 0) this.end = Math.max(this.end, it.born + 300); } }
  /** from부터 지금까지가 칠이다 */
  wash(from) {
    if (this.n === from) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const d = this.data;
    for (let i = from; i < this.n; i++) { const o = i * SIZE; x0 = Math.min(x0, d[o], d[o + 2]); x1 = Math.max(x1, d[o], d[o + 2]); y0 = Math.min(y0, d[o + 1], d[o + 3]); y1 = Math.max(y1, d[o + 1], d[o + 3]); }
    this.washes.push([from, this.n, x0 + 2, y0 + 2, x1 - 2, y1 - 2]);
  }
  /** 두 층으로 나눈다: 칠과, 나중에 칠이 덮는 자리의 선은 아래층. 토막마다 정하므로 어디에 칠이 하나 늘어도 다른 곳의 선은 층이 바뀌지 않는다 (바뀌면 모양이 달라져 다시 그은 듯 보인다) */
  layers() {
    const { data: d, n, washes } = this, out = spare.length < n * SIZE ? spare = new Float32Array(n * SIZE * 1.5 | 0) : spare, up = []; let low = 0, k = 0;
    for (let i = 0; i < n; i++) {
      while (k < washes.length && washes[k][1] <= i) k++; let under = k < washes.length && washes[k][0] <= i; const o = i * SIZE;
      if (!under && k < washes.length) { const x = (d[o] + d[o + 2]) / 2, y = (d[o + 1] + d[o + 3]) / 2; for (let j = k; j < washes.length; j++) { const w = washes[j]; if (x > w[2] && x < w[4] && y > w[3] && y < w[5]) { under = true; break; } } }
      if (under) out.set(d.subarray(o, o + SIZE), low++ * SIZE); else up.push(i);
    }
    up.forEach((i, j) => out.set(d.subarray(i * SIZE, (i + 1) * SIZE), (low + j) * SIZE)); return { out, low };
  }
  grow(n) { if ((this.n + n) * SIZE > this.data.length) { const more = new Float32Array(Math.max(this.data.length * 2, (this.n + n) * SIZE * 2)); more.set(this.data); this.data = more; } }
  /** 한 획. pts: 지나는 점들, w: 크레용 끝의 폭, load: 손의 힘, body: 왁스의 색. dense: 1이면 글자처럼 꼼꼼히, 2면 왁스를 긁어낸 자국 */
  stroke(pts, w, load, body, dense = 0) {
    const n = pts.length; if (n < 2) return; this.grow(n);
    const seed = this.seed++ % 977 + dense * 1000, dir = []; let whole = this.base;
    for (let i = 1; i < n; i++) { const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], l = Math.hypot(dx, dy) || 1e-3; dir.push([dx / l, dy / l, l]); whole += l; }
    const z = sink(load), d = this.data; let u = this.base; this.base = 0;
    for (let i = 0; i < n - 1; i++) { // 이웃 토막과는 꺾인 자리의 한가운데 선에서 나눈다: 겹치면 이음매마다 왁스가 두 번 묻는다
      const e = dir[i], p = dir[i - 1], q = dir[i + 1]; let o = this.n++ * SIZE;
      d[o++] = pts[i][0]; d[o++] = pts[i][1]; d[o++] = pts[i + 1][0]; d[o++] = pts[i + 1][1]; d[o++] = p ? p[0] + e[0] : 0; d[o++] = p ? p[1] + e[1] : 0; d[o++] = q ? q[0] + e[0] : 0; d[o++] = q ? q[1] + e[1] : 0;
      d[o++] = u; d[o++] = whole; d[o++] = w; d[o++] = z; d[o++] = body[0]; d[o++] = body[1]; d[o++] = body[2]; d[o++] = seed; d[o++] = -1; d[o] = 1; u += e[2];
    }
  }
}

// ---------- 모양 → 획 ----------
/** 반듯한 선도 손으로 그으면 휜다. 잔떨림이 아니라 90px쯤마다 한 번 벗어나고 그 사이는 매끄럽다 (Meraj 외, Mimicking Hand-Drawn Pencil Lines, 2008: 몇 점만 옆으로 옮기고 Catmull-Rom으로 잇는다).
 * 옮기는 만큼은 선의 끝이 아니라 기준점에서 잰 자리로 정한다: 선이 길어져도 그어 둔 부분은 그대로다 */
const drift = (s, seed) => { const i = Math.floor(s / 90), t = s / 90 - i, [a, b, c, e] = [-1, 0, 1, 2].map((k) => rnd(seed + (i + k) * 7.3, 2) * 2 - 1); return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t); };
const hand = (x0, y0, x1, y1, seed, loose = 1) => {
  const l = Math.hypot(x1 - x0, y1 - y0); if (l < 24) return [[x0, y0], [x1, y1]];
  const ux = (x1 - x0) / l, uy = (y1 - y0) / l, back = ux + uy < 0 ? -1 : 1, at = ((x0 - home[0]) * ux + (y0 - home[1]) * uy) * back, side = Math.round(Math.abs((x0 - home[0]) * uy - (y0 - home[1]) * ux) / 6) * 3.7 + (Math.abs(ux) > .7 ? 50 : 0), out = [];
  const stops = [0]; for (let s = Math.ceil((Math.min(at, at + l * back) + 8) / 30) * 30, e = Math.max(at, at + l * back) - 8; s < e; s += 30) stops.push((s - at) * back); stops.sort((a, b) => a - b); stops.push(l);
  for (const s of stops) { const v = drift(at + s * back, seed % 97 + side) * 1.3 * loose * back; out.push([x0 + ux * s - uy * v, y0 + uy * s + ux * v]); }
  return out;
};
/** 닫힌 테두리: 한 번에 돌아 긋고 처음 자리를 조금 지나친다. 모서리는 멈췄다 꺾는다 */
const around = (loop, seed, loose = 1) => {
  const out = []; for (let i = 0; i < loop.length; i++) { const a = loop[i], b = loop[(i + 1) % loop.length], part = Math.hypot(b[0] - a[0], b[1] - a[1]) > 30 ? hand(a[0], a[1], b[0], b[1], seed, loose) : [a, b]; out.push(...part.slice(i ? 1 : 0));
    const c = loop[(i + 2) % loop.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1; // 뾰족한 모서리는 조금 지나치거나 못 미쳐서 꺾는다
    if (l > 14 && m > 14 && ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / l / m < .5) { const past = (rnd(seed + i * 5.7, 9) - .3) * 2.2 * loose, e = out[out.length - 1]; out[out.length - 1] = [e[0] + (b[0] - a[0]) / l * past, e[1] + (b[1] - a[1]) / l * past]; } }
  const a = out[0], b = out[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, more = Math.min(1, 7 / l); out[out.length - 1] = [a[0] + .8, a[1] - .8]; out.push([a[0] + (b[0] - a[0]) * more + .8, a[1] + (b[1] - a[1]) * more - .8]); return out;
};
const boxLoop = (x, y, w, h, r) => {
  r = Math.min(r, w / 2, h / 2); if (r < 3) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const out = [], n = r > 14 ? 4 : 2; for (const [cx, cy, a] of [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]]) for (let i = 0; i <= n; i++) { const t = a + i / n * Math.PI / 2; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } return out;
};
/** 칠하기: 손을 떼지 않고 왔다 갔다 하는 지그재그. 획의 끝은 조금 모자라거나 넘친다. open: 줄 사이를 크레용 폭의 몇 배로 벌릴지 (1보다 크면 줄 사이로 종이가 보인다) */
const scribble = (pad, loops, w, load, body, seed, over = 1, dense = 0, open = 1.15, odd = false) => {
  const turn = [-.86, -.86, -.5, -1.2, .7][Math.floor(rnd(seed, 3) * 5)] + (rnd(seed, 8) - .5) * .3, // 아이는 여러 방향으로 칠한다. 오른손의 빗금이 가장 많다
     c = Math.cos(turn), s = Math.sin(turn), [hx, hy] = home, spin = loops.map((l) => l.map(([x, y]) => [(x - hx) * c + (y - hy) * s, (y - hy) * c - (x - hx) * s])); let top = Infinity, low = -Infinity;
  for (const l of spin) for (const [, y] of l) { if (y < top) top = y; if (y > low) low = y; }
  const gap = w * open, tilt = gap * .3, back = (x, y) => [hx + x * c - y * s, hy + x * s + y * c]; let line = []; const flush = () => { if (line.length > 1) pad.stroke(line, w, load, body, dense); line = []; };
  for (let k = Math.floor(top / gap) - 1, y; (y = (k + .5 + (rnd(seed + k, 4) - .5) * .35) * gap) < low; k++) {
    if (y <= top) continue; const way = k & 1 ? 1 : -1;
    const cross = []; for (const l of spin) for (let i = 0; i < l.length; i++) { const [x0, y0] = l[i], [x1, y1] = l[(i + 1) % l.length]; if ((y0 <= y) !== (y1 <= y)) cross.push([x0 + (x1 - x0) * (y - y0) / (y1 - y0), y0 < y1 ? 1 : -1]); }
    cross.sort((a, b) => a[0] - b[0]); const runs = []; let wind = 0, from = 0; for (const [x, d] of cross) { if (!wind) from = x; wind = odd ? 1 - wind : wind + d; if (!wind) runs.push([from, x]); }
    if (runs.length !== 1) flush();
    for (const [a0, b0] of runs) {
      const slip = (i) => (rnd(seed + k * 2.7, i) - .55) * 3.4 * over - w * .3, a = a0 - slip(5), b = b0 + slip(6); if (b - a < 1) continue;
      // 손목을 가운데로 돌아 줄이 함께 휜다. 휘는 만큼도 기준점에서 잰다
      const wrist = (x) => drift(x * .8, seed % 97) * 3, inner = []; for (let x = Math.ceil((a + 12) / 44) * 44; x < b - 12; x += 44) inner.push(back(x, y + wrist(x) + tilt * (2 * (x - a) / (b - a) - 1) * way)); if (way < 0) inner.reverse();
      const ends = way > 0 ? [back(a, y - tilt + wrist(a)), ...inner, back(b, y + tilt + wrist(b))] : [back(b, y - tilt + wrist(b)), ...inner, back(a, y + tilt + wrist(a))]; // 줄마다 비스듬해 양 끝이 뾰족하게 꺾인다
      const last = line[line.length - 1]; if (last && Math.hypot(last[0] - ends[0][0], last[1] - ends[0][1]) > w * 2.4) flush(); line.push(...ends); if (line.length > 60) { const keep = line[line.length - 1]; flush(); line = [keep]; } if (runs.length !== 1) flush();
    }
  }
  flush();
};
/** SVG 경로 → 꺾은선들 { pts, shut } */
// 푼 것은 외워 둔다. 노노그램처럼 판과 칠한 모양마다 긴 경로가 새로 생기는 판이 있으므로, 글자 수로 한도를 두고 묶음 둘을 번갈아 쓴다: 새 묶음이 차면 헌 묶음을 버리고, 헌 묶음의 것은 다시 쓰일 때 새 묶음으로 옮긴다
const PATHS = 30000; // 묶음 하나에 외우는 경로의 글자 수
let paths = new Map(), older = new Map(), held = 0;
const flat = (d) => {
  let out = paths.get(d); if (out) return out; out = older.get(d);
  if (held > PATHS) { older = paths; paths = new Map(); held = 0; } const known = out; out ||= []; paths.set(d, out); held += d.length; if (known) return out;
  const all = d.match(/[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []; let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = '', cx = 0, cy = 0, now = /** @type {any} */ (null); const num = () => +all[i++], add = (p, q) => { if (!now) { now = { pts: [[x, y]], shut: false }; out.push(now); } now.pts.push([p, q]); x = p; y = q; };
  const curve = (ax, ay, bx, by, ex, ey) => { const x0 = x, y0 = y, n = Math.max(2, Math.min(12, Math.ceil((Math.hypot(ax - x0, ay - y0) + Math.hypot(bx - ax, by - ay) + Math.hypot(ex - bx, ey - by)) / 9))); for (let k = 1; k <= n; k++) { const t = k / n, m = 1 - t; add(m * m * m * x0 + 3 * m * m * t * ax + 3 * m * t * t * bx + t * t * t * ex, m * m * m * y0 + 3 * m * m * t * ay + 3 * m * t * t * by + t * t * t * ey); } };
  while (i < all.length) {
    if (/[a-z]/i.test(all[i])) cmd = all[i++]; const low = cmd.toLowerCase(), rel = cmd === low, ox = rel ? x : 0, oy = rel ? y : 0;
    if (low === 'm') { x = ox + num(); y = oy + num(); sx = x; sy = y; now = null; cmd = rel ? 'l' : 'L'; if (i >= all.length || /[a-z]/i.test(all[i])) { /* 점 하나 */ } }
    else if (low === 'z') { if (now) now.shut = true; x = sx; y = sy; now = null; }
    else if (low === 'l') add(ox + num(), oy + num()); else if (low === 'h') add(ox + num(), y); else if (low === 'v') add(x, oy + num());
    else if (low === 'c') { const v = [num(), num(), num(), num(), num(), num()].map((n, k) => n + (k & 1 ? oy : ox)); cx = v[2]; cy = v[3]; curve(v[0], v[1], v[2], v[3], v[4], v[5]); cx = 2 * x - cx; cy = 2 * y - cy; continue; }
    else if (low === 's') { const v = [num(), num(), num(), num()].map((n, k) => n + (k & 1 ? oy : ox)), a = cx, b = cy; curve(a, b, v[0], v[1], v[2], v[3]); cx = 2 * x - v[0]; cy = 2 * y - v[1]; continue; }
    else if (low === 'q' || low === 't') { const a = low === 'q' ? ox + num() : cx, b = low === 'q' ? oy + num() : cy, p = ox + num(), q = oy + num(), x0 = x, y0 = y; curve(x0 + (a - x0) * 2 / 3, y0 + (b - y0) * 2 / 3, p + (a - p) * 2 / 3, q + (b - q) * 2 / 3, p, q); cx = 2 * p - a; cy = 2 * q - b; continue; }
    else if (low === 'a') {
      let rx = Math.abs(num()), ry = Math.abs(num()); const tilt = num() * Math.PI / 180, big = num(), sweep = num(), p = ox + num(), q = oy + num(), c = Math.cos(tilt), s = Math.sin(tilt), hx = (x - p) / 2, hy = (y - q) / 2, x1 = c * hx + s * hy, y1 = c * hy - s * hx, over = Math.sqrt(x1 * x1 / rx / rx + y1 * y1 / ry / ry); if (over > 1) { rx *= over; ry *= over; }
      const k = (big === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1) / (rx * rx * y1 * y1 + ry * ry * x1 * x1 || 1))), mx = k * rx * y1 / ry, my = -k * ry * x1 / rx, ax = c * mx - s * my + (x + p) / 2, ay = s * mx + c * my + (y + q) / 2, a0 = Math.atan2((y1 - my) / ry, (x1 - mx) / rx); let a1 = Math.atan2((-y1 - my) / ry, (-x1 - mx) / rx) - a0; if (sweep && a1 < 0) a1 += 2 * Math.PI; if (!sweep && a1 > 0) a1 -= 2 * Math.PI;
      const n = Math.max(3, Math.min(28, Math.ceil(Math.abs(a1) * Math.max(rx, ry) / 5))); for (let j = 1; j <= n; j++) { const t = a0 + a1 * j / n, u = Math.cos(t) * rx, v = Math.sin(t) * ry; add(ax + c * u - s * v, ay + s * u + c * v); }
    } else break;
    cx = x; cy = y;
  }
  for (const o of out) if (o.pts.length < 2) o.pts.push([o.pts[0][0] + .1, o.pts[0][1]]); return out;
};
const ring = (cx, cy, rx, ry, seed = 0) => { const n = Math.max(8, Math.min(26, Math.round((rx + ry) * .9))), a = rnd(seed, 8) * 6; return Array.from({ length: n }, (_, i) => { const t = a + i / n * 2 * Math.PI, k = 1 + (rnd(seed + i, 9) - .5) * .05; return [cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]; }); };
/** 점선: 길이대로 끊는다 */
const dashed = (pts, on, off) => { const out = []; let left = on, draw = true, part = [pts[0]]; for (let i = 1; i < pts.length; i++) { let [x, y] = pts[i - 1]; const [p, q] = pts[i]; for (let l = Math.hypot(p - x, q - y); l > 0;) { const s = Math.min(l, left); x += (p - x) * s / l; y += (q - y) * s / l; l -= s; left -= s; if (draw) part.push([x, y]); if (left <= 1e-6) { if (draw && part.length > 1) out.push(part); draw = !draw; left = draw ? on : off; part = [[x, y]]; } } } if (draw && part.length > 1) out.push(part); return out; };

// ---------- 화면 읽기 ----------
const SHEET = '.sheet, .done, .toast', BUTTON = '.playhead :is(.back, .rulesbtn, .stagestep, .stagenow), .credits .back, .themefoot .btn, dialog .btn, dialog .chip, ' + SHEET;
/** 글꼴에 없는 기호 */
export const MARKS = { '`': [[[.16, .4], [.28, .5]]], 'ü': [[[.12, .6], [.12, .82], [.22, .95], [.34, .92], [.43, .8]], [[.44, .6], [.45, .96]], [[.17, .43], [.19, .44]], [[.37, .42], [.39, .43]]], '‹': [[[.4, .5], [.16, .72], [.4, .95]]], '›': [[[.14, .5], [.38, .72], [.14, .95]]], '–': [[[.08, .74], [.62, .73]]], '↑': [[[.4, .98], [.4, .42]], [[.18, .64], [.4, .42], [.62, .64]]], '↓': [[[.4, .42], [.4, .98]], [[.18, .76], [.4, .98], [.62, .76]]], '°': [[[.2, .32], [.32, .4], [.22, .5], [.1, .42], [.2, .32]]], '○': [[[.42, .44], [.68, .56], [.66, .86], [.4, .98], [.14, .84], [.14, .56], [.42, .44]]], '©': [[[.42, .4], [.72, .54], [.7, .88], [.4, 1], [.1, .86], [.1, .54], [.42, .4]], [[.54, .6], [.34, .58], [.3, .78], [.54, .82]]], '✕': [[[.12, .42], [.7, .98]], [[.7, .44], [.14, .96]]], '×': [[[.14, .55], [.5, .92]], [[.5, .56], [.15, .9]]], '−': [[[.1, .74], [.52, .73]]], '✓': [[[.1, .7], [.3, .95], [.72, .4]]], '·': [[[.13, .7], [.16, .72]]], '…': [[[.12, .93], [.15, .95]], [[.4, .93], [.43, .95]], [[.68, .93], [.71, .95]]], '←': [[[.75, .7], [.12, .7]], [[.36, .48], [.12, .7], [.36, .93]]], '→': [[[.12, .7], [.75, .7]], [[.5, .48], [.75, .7], [.5, .93]]], '’': [[[.16, .3], [.12, .45]]], '‘': [[[.12, .3], [.16, .45]]] };
/** 글자의 획(crayon.bin을 푼 것)을 읽는다: 글자 → 획들. 점은 글자 크기를 1로 볼 때의 [x, y]이고, 한글에는 섞을 세 글꼴이 네 글꼴의 평균에서 벗어난 만큼이 여섯 수로 더 붙는다. 적는 꼴은 tests/strokes.js에 있다 @param {Uint8Array} b @returns {Map<string, number[][][]>} */
export const unpack = (b) => {
  const two = (i) => b[i] | b[i + 1] << 8, plain = two(0), all = plain + two(2), heads = Array.from({ length: all }, (_, i) => [two(4 + 3 * i), b[6 + 3 * i], i < plain ? 0 : 1]), counts = 4 + 3 * all, points = counts + heads.reduce((s, h) => s + h[1], 0);
  let count = 0; for (let i = counts; i < points; i++) count += b[i]; let from = counts, p = 0, q = 0; const more = (b.length - points - 2 * count) / 6, tail = points + 2 * count;
  return new Map(heads.map(([c, k, mixed]) => [String.fromCharCode(c), Array.from({ length: k }, () => {
    let x = 80, y = 80; const off = [0, 0, 0, 0, 0, 0]; // 앞 점과의 차이로 적혀 있다
    return Array.from({ length: b[from++] }, () => { x += b[points + p] << 24 >> 24; y += b[points + count + p++] << 24 >> 24; const at = [x / 160, y / 160]; if (mixed) { for (let f = 0; f < 6; f++) at.push((off[f] += b[tail + f * more + q] << 24 >> 24) / 80); q++; } return at; });
  })]));
};
/** @param {{ letters: Map<string, number[][][]>, rgb: (css: string) => number[] }} from rgb: CSS 색 → [빨강, 초록, 파랑, 알파] (0~1) */
export const sketcher = ({ letters, rgb }) => {
  const glyphs = new Map(letters); for (const [c, all] of Object.entries(MARKS)) if (!glyphs.has(c)) glyphs.set(c, all);
  let texts = new WeakMap(), kept = new WeakMap(), paper = [1, 1, 1], shift = '', drawn = /** @type {any[] | null} */ (null), moving = new Set(); // kept: 바뀌지 않은 SVG 요소의 획. shift: 그 판의 자리와 배율
  const range = document.createRange();
  const far = (c) => Math.hypot(c[0] - paper[0], c[1] - paper[1], c[2] - paper[2]);
  /** 옅은 색은 짙은 왁스를 살살 묻힌 것이다: 왁스의 색과 손의 힘으로 나눈다 */
  const wax = (c, alpha = c[3]) => { const mixed = c.slice(0, 3).map((v, i) => mix(paper[i], v, alpha)), d = far(mixed), k = d < .001 ? 1 : Math.min(3.2, Math.max(1, .62 / d)); return { body: mixed.map((v, i) => Math.min(1, Math.max(0, paper[i] + (v - paper[i]) * k))), load: mix(1.05, .32, Math.min(1, (k - 1) / 1.6)), far: d }; };
  /** 종이와 거의 같은 색인가: 짙은 칠 위에만 쓰는 색이다 */
  const scraped = (c, alpha = 1) => c[3] * alpha > .6 && far(c) < .3;
  /** 글 마디에서 끌어 고른 자리 [처음, 끝] */
  const picked = (node) => { const sel = getSelection(); if (!sel || sel.isCollapsed || !sel.rangeCount) return [0, 0]; const r = sel.getRangeAt(0); if (!r.intersectsNode(node)) return [0, 0]; return [node === r.startContainer ? r.startOffset : 0, node === r.endContainer ? r.endOffset : node.data.length]; };
  /** 글자를 쓸 때마다 네 글꼴을 다른 비율로 섞는다. 하나에 치우치지 않게 저마다 10~50%다. 비율의 합이 1이라 넷째 글꼴의 몫은 나머지 셋에 담긴다 */
  const blend = (all, id) => { if (all[0][0].length < 3) return all; const part = [14, 15, 16, 17].map((i) => .5 + rnd(id, i)), sum = part[0] + part[1] + part[2] + part[3], [a, b, c] = part.map((v) => (v - part[3]) / sum); return all.map((l) => l.map((p) => [p[0] + a * p[2] + b * p[4] + c * p[6], p[1] + a * p[3] + b * p[5] + c * p[7]])); };
  /** 글: 글자마다 자리를 재서(한 번만) 필순대로 긋는다. 글꼴의 높이가 곧 글자의 크기다 (위 .76, 아래 .24) */
  const write = (pad, node, el, s, fade) => {
    const text = node.data; if (!text.trim()) return; const host = el.getBoundingClientRect(), svg = el instanceof SVGElement; let own = texts.get(node); const key = text + '|' + (host.width * this_.k).toFixed(1) + '|' + s.fontSize;
    if (!own || own.key !== key) { own = { key, at: [] }; for (let i = 0; i < text.length; i++) { if (text[i] <= ' ') continue; range.setStart(node, i); range.setEnd(node, i + 1); const q = range.getBoundingClientRect(); if (q.width) own.at.push([text[i], (q.left - host.left) * this_.k, (q.top - host.top) * this_.k, q.height * this_.k, q.width * this_.k, i]); } texts.set(node, own); }
    const [from, to] = svg ? [0, 0] : picked(node), css0 = svg ? s.fill : s.color, inks = [css0, from < to ? s.getPropertyValue('--ink').trim() : css0].map((css) => ({ css, ink: wax(rgb(css), fade * rgb(css)[3] * (svg ? +s.fillOpacity : 1)), raw: rgb(css) })), [ox, oy] = put(host.left, host.top); // 짙은 칠 위의 종이색 글자는 긁어서 쓴다. 밝은 왁스를 얹으면 밑의 색이 배어 묻힌다
    if (from < to) { const mark = s.getPropertyValue('--mark').trim(), body = rgb(mark).slice(0, 3); for (let k = 0; k < own.at.length; k++) { // 고른 글: 글자 뒤를 크레용으로 한 번씩 문지른다. 글자마다 따로 그려 더 끌면 더한 만큼만 칠해진다
      const [, dx, dy, em, wide, i] = own.at[k]; if (i < from || i >= to) continue; const next = own.at[k + 1], x = ox + dx, y = oy + dy + em * .47, end = next && next[5] < to && Math.abs(next[2] - dy) < 2 ? ox + next[1] : x + wide, start = pad.n;
      pad.item(node, 'h' + i, mark + em.toFixed(1) + (end - x).toFixed(), [x, y - em / 2, end, y + em / 2], mark); for (const v of [-.24, .02, .27]) pad.stroke([[x - 1, y + em * v], [end + 1, y + em * v]], em * .36, 1.3, body); pad.wash(start);
    } }
    for (let k = 0; k < own.at.length; k++) {
      const [c, dx, dy, em, , i] = own.at[k], { css, ink, raw } = inks[i >= from && i < to ? 1 : 0], load = Math.max(ink.load, .8), etch = scraped(raw, fade), form = glyphs.get(c); if (!form) { missing.add(c); continue; } const x = ox + dx, y = oy + dy - em * .19, w = Math.max(1.9, em * .098) * (etch ? 1.4 : 1); // 긁어 쓴 글은 둘레의 결이 파고들어 가늘어 보인다
      pad.item(node, k, c + css + fade + em.toFixed(1), [x, y, x + em, y + em], css, c + em.toFixed(1)); const id = pad.seed, all = blend(form, id), turn = (rnd(id, 11) - .5) * .09, big = 1 + (rnd(id, 12) - .5) * .09, cx = x + em * .42, cy = y + em * .6;
      for (let j = 0; j < all.length; j++) pad.stroke(all[j].map(([u, v], i) => { const a = (x + u * em - cx) * big + (rnd(id + i, j) - .5) * em * .022, b = (y + v * em - cy) * big + (rnd(id + i, j + 9) - .5) * em * .022; return [cx + a - b * turn, cy + b + a * turn]; }), w * mix(.94, 1.12, rnd(id, j)), load * mix(1.5, 1, Math.min(1, w / 5)), etch ? raw.slice(0, 3) : ink.body, etch ? 2 : 1);
    }
  };
  /** 목록의 점: 브라우저가 붙이는 것이라 글 마디가 없다. 첫 줄 앞에 작게 한 번 돌려 칠한다 */
  const bullet = (pad, el, s, fade) => {
    if (s.display !== 'list-item' || s.listStyleType !== 'disc') return;
    const q = el.getBoundingClientRect(), em = parseFloat(s.fontSize) * this_.k, [left, top] = put(q.left, q.top), x = left - em * .7, y = top + (parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.5) * this_.k / 2, r = em * .09, ink = wax(rgb(s.color), fade);
    pad.item(el, 'm', s.color + fade + em.toFixed(1), [x - em * .2, y - em * .2, x + em * .2, y + em * .2], s.color);
    pad.stroke([0, 1.6, 3.2, 4.8, 6.4].map((a) => [x + Math.cos(a) * r, y + Math.sin(a) * r]), em * .2, Math.max(ink.load, .8) * 1.4, ink.body);
  };
  const this_ = { x: 0, y: 0, k: 1 }, put = (x, y) => [(x - this_.x) * this_.k, (y - this_.y) * this_.k], missing = new Set(); let edges = new Map();
  /** 이웃한 네모들이 함께 쓰는 변은 하나로 이어 긴 선 하나로 긋는다: 사람은 칸을 하나씩 그리지 않는다 */
  const edge = (across, at, a, b, w, css) => { const key = `${across} ${Math.round(at * 2)} ${w.toFixed(1)} ${css}`; let e = edges.get(key); if (!e) edges.set(key, e = { across, at, w, css, runs: [] }); e.runs.push([a, b]); drawn?.push([across, at, a, b, w, css]); };
  const rule = (pad) => { if (!edges.size) return; const all = [...edges.values()]; edges = new Map(); for (const e of all) { e.runs.sort((a, b) => a[0] - b[0]); const c = wax(rgb(e.css)), runs = []; if (c.far < .02) continue; for (const [a, b] of e.runs) { const l = runs[runs.length - 1]; if (l && a <= l[1] + 1.5) l[1] = Math.max(l[1], b); else runs.push([a, b]); }
    for (const [a, b] of runs) { pad.item(null, 'r', [+e.across, (b - a).toFixed(), e.w, e.css].join(), e.across ? [a, e.at, b, e.at] : [e.at, a, e.at, b], e.css, 'r' + +e.across + e.w.toFixed(1)); home = [0, 0]; const s = pad.seed = (+e.across * 4001 + Math.round(e.at) * 31) % 9973; pad.base = a + 1e4; // 이어진 선은 자리로 떨림을 정한다: 한 칸이 바뀌어 선이 끊기거나 이어져도 나머지는 그대로다
      pad.stroke(e.across ? hand(a - rnd(s) * 1.5, e.at, b + rnd(s, 1) * 1.5, e.at, s) : hand(e.at, a - rnd(s) * 1.5, e.at, b + rnd(s, 1) * 1.5, s), Math.max(1.9, e.w * 1.25), Math.max(e.w > 3 ? .72 : .42, c.load * .9), c.body); } } };
  const outline = (pad, pts, shut, w, css, fade, dash, etch = false, thin = 0) => {
    const c = wax(rgb(css), rgb(css)[3] * fade); if (etch) c.body = rgb(css).slice(0, 3); else if (c.far < .02) return; const pen = thin || Math.max(1.9, w * 1.2), load = Math.max(thin ? 1.35 : .72, c.load), dense = etch ? 2 : pen < 3.2 ? 1 : 0, s = pad.seed;
    if (dash) { for (const p of dashed(shut ? [...pts, pts[0]] : pts, dash[0], dash[1])) pad.stroke(p, pen, load, c.body, dense); return; }
    if (shut) pad.stroke(around(pts, s), pen, load, c.body, dense); else pad.stroke(pts.length === 2 ? hand(pts[0][0], pts[0][1], pts[1][0], pts[1][1], s) : pts, pen, load, c.body, dense);
  };
  const fill = (pad, loops, css, fade, least, how = {}) => { const from = pad.n; paint(pad, loops, css, fade, least, how); if (pad.n > from) pad.inside.push([from, pad.n]); };
  const paint = (pad, loops, css, fade, least, { etch = false, pack = false, thin = 0, over = false } = {}) => { const c0 = rgb(css), c = wax(c0, c0[3] * fade); if (etch || over) c.body = c0.slice(0, 3); /* 진한 왁스를 살살이 아니라 옅은 왁스를 꽉 */ else if (c.far < .018) return; if (thin || etch) { const from = pad.n; scribble(pad, loops, thin || Math.max(1.4, least / 5), Math.max(1.35, c.load), c.body, pad.seed, 0, etch ? 2 : 1, .8, true); if (!etch && !over) pad.wash(from); return; } const from = pad.n, w = pad.it.pen = pad.it.pen && pad.it.pen < least * .4 ? pad.it.pen : Math.max(2.4, Math.min(7.5, least / 5)), push = c.load * mix(1.6, 1, Math.min(1, least / 34)); scribble(pad, loops, w, push, c.body, pad.seed, Math.min(1, least / 40), least < 26 ? 1 : 0, mix(1.15, .82, Math.min(1, c.far)) * (pack ? .72 : 1)); pad.wash(from); }; // 짙은 색은 촘촘히: 그 위의 흰 글을 읽을 수 있게
  /** 선 위에 놓인 속이 찬 동그라미들: 왁스로는 밑의 선을 가릴 수 없으므로 선을 그 테두리에서 멈춘다 */
  let lids = /** @type {{ x: number, y: number, r: number }[]} */ ([]), lidKey = '', walls = /** @type {number[][]} */ ([]); // walls: 가로세로 선이 들어가지 않을 그림의 자리 (배관의 집과 수도꼭지)
  const lidsOf = (svg) => {
    const all = [...svg.children]; let i = all.length - 1; const out = []; if (!all.some((e) => e.tagName === 'line')) return out;
    for (; i >= 0 && all[i].tagName !== 'line'; i--) { const e = all[i]; if (e.tagName !== 'circle') continue; const s = getComputedStyle(e); if (s.fill === 'none' || rgb(s.fill)[3] * +s.fillOpacity * +s.opacity < .98) continue; out.push({ x: +e.getAttribute('cx'), y: +e.getAttribute('cy'), r: +e.getAttribute('r') + (s.stroke === 'none' ? 0 : parseFloat(s.strokeWidth) / 2 || 0) }); }
    return out;
  };
  /** GLYPH: 작은 그림은 가는 획으로 테두리를 긋고 속을 꼼꼼히 채운다. PACKED: 위에 글이 있어 빈틈없이 칠할 곳. ETCHED: 짙은 칠 위의 종이색 표시. TURNED: 이미 칠한 칸이 뜻만 바뀌는 것이라 획은 두고 색만 바꿀 칠 */
  const GLYPH = '.cpiece, .ticon path', PACKED = '.seen.v1, .seen.given, .bin.given, .hcell.off, .tblock rect', TURNED = '.lcell.on', ETCHED = '.ksel, .errbox, .pin, .tdot';
  /** SVG 도형 하나 */
  const shape = (pad, el, s, m, fade) => {
    const X = (x, y) => put(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f), k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * this_.k, v = (n) => +(el.getAttribute(n) || 0) || (el[n]?.baseVal?.value ?? 0), tag = el.tagName; let parts = /** @type {{ pts: number[][], shut: boolean }[]} */ ([]), square = false, round = false, least = 0;
    if (tag === 'rect') { const w = v('width'), h = v('height'), r = v('rx') || v('ry'); if (!(w > 0 && h > 0)) return; square = r * k < 3 && Math.abs(m.b) < .001; parts = [{ pts: boxLoop(v('x'), v('y'), w, h, r).map(([x, y]) => X(x, y)), shut: true }]; }
    else if (tag === 'circle' || tag === 'ellipse') { const r = v('r') || v('rx'); if (!(r > 0)) return; const [x, y] = X(v('cx'), v('cy')); round = true; parts = [{ pts: ring(x, y, r * k, (v('ry') || r) * k, (x * 7 + y * 3) % 97 | 0), shut: true }]; }
    else if (tag === 'line') {
      const ax = v('x1'), ay = v('y1'), dx = v('x2') - ax, dy = v('y2') - ay, l2 = dx * dx + dy * dy || 1; let free = [[0, 1]];
      for (const q of lids) { const t = ((q.x - ax) * dx + (q.y - ay) * dy) / l2, off = q.r * q.r - (ax + dx * t - q.x) ** 2 - (ay + dy * t - q.y) ** 2; if (off <= 0) continue; const h = Math.sqrt(off / l2); free = free.flatMap(([a, b]) => [[a, Math.min(b, t - h)], [Math.max(a, t + h), b]].filter(([m, n]) => n - m > .001)); }
      parts = free.map(([a, b]) => ({ pts: [X(ax + dx * a, ay + dy * a), X(ax + dx * b, ay + dy * b)], shut: false }));
    }
    else if (tag === 'path') parts = flat(getComputedStyle(el).d?.replace(/^path\("|"\)$/g, '') || el.getAttribute('d') || '').map((p) => ({ pts: p.pts.map(([x, y]) => X(x, y)), shut: p.shut }));
    else if (tag === 'polygon' || tag === 'polyline') { const n = (el.getAttribute('points') || '').match(/[-\d.]+/g) || [], pts = []; for (let i = 0; i + 1 < n.length; i += 2) pts.push(X(+n[i], +n[i + 1])); if (pts.length) parts = [{ pts, shut: tag === 'polygon' }]; }
    if (!parts.length) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of parts) for (const [x, y] of p.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } least = Math.min(x1 - x0, y1 - y0); void round;
    const size = tag + (x1 - x0).toFixed() + 'x' + (y1 - y0).toFixed() + fade.toFixed(1), where = [x0, y0, x1, y1];
    if (s.fill !== 'none' && tag !== 'line') { if (least > 1.5 && rgb(s.fill)[3] * +s.fillOpacity > .02) { pad.item(el, 'f', size + s.fill + s.fillOpacity, where, s.fill + s.fillOpacity, el.matches(TURNED) ? 'fill' + size : ''); const etch = scraped(rgb(s.fill), fade) && el.matches(GLYPH + ',' + ETCHED), thin = el.matches(GLYPH) || s.glyph && least < 14 ? Math.min(2.4, Math.max(1.1, least * .055)) : 0;
      fill(pad, parts.map((p) => p.pts), s.fill, fade * +s.fillOpacity, least, { etch, thin, pack: el.matches(PACKED) }); if (thin && !s.glyph) for (const p of parts) outline(pad, p.pts, true, thin, s.fill, fade, null, etch, thin); } }
    if (s.stroke !== 'none') {
      const w = (parseFloat(s.strokeWidth) || 0) * (s.vectorEffect === 'non-scaling-stroke' ? 1 : k), clear = +s.strokeOpacity * fade; if (w < .1 || clear < .02 || rgb(s.stroke)[3] < .02) return;
      const dash = s.strokeDasharray === 'none' ? null : s.strokeDasharray.split(/[ ,]+/).map((n) => parseFloat(n) * k);
      if (square && !dash && w < 5 && clear > .98 && parts[0].pts[1][0] - parts[0].pts[0][0] > 12) { const [[ax, ay], , [bx, by]] = parts[0].pts; edge(true, ay, ax, bx, w, s.stroke); edge(true, by, ax, bx, w, s.stroke); edge(false, ax, ay, by, w, s.stroke); edge(false, bx, ay, by, w, s.stroke); if (pad.redo) { pad.close(); if (pad.last?.el === el) pad.after(pad.now + pad.redo * .8 + 120); } return; } // 이은 선은 나중에 한꺼번에 긋지만 시간은 칠보다 앞선다
      // 가로세로로만 가는 선(이은 길, 고리, 구역 벽)도 자리로 정하는 선으로: 한 토막을 잇거나 끊어도 나머지는 그대로다
      if (tag === 'path' && !s.glyph && !dash && clear > .98 && s.fill === 'none' && parts.every((p) => (p.shut ? [...p.pts, p.pts[0]] : p.pts).every(([a, b], i, l) => !i || (Math.abs(a - l[i - 1][0]) < .01 || Math.abs(b - l[i - 1][1]) < .01)))) {
        for (const p of parts) { const l = p.shut ? [...p.pts, p.pts[0]] : p.pts; for (let i = 1; i < l.length; i++) { const [a, b] = l[i - 1], [c, d] = l[i], flat = Math.abs(b - d) < .01; let runs = [flat ? [Math.min(a, c), Math.max(a, c)] : [Math.min(b, d), Math.max(b, d)]]; const at = flat ? b : a;
          for (const q of walls) { const [m, n, o, r] = flat ? [q[1], q[3], q[0], q[2]] : [q[0], q[2], q[1], q[3]]; if (at > m && at < n) runs = runs.flatMap(([g, h]) => [[g, Math.min(h, o)], [Math.max(g, r), h]]); }
          for (const [g, h] of runs) if (h - g > .5) edge(flat, at, g, h, w, s.stroke); } }
        return;
      }
      pad.item(el, 's', size + s.stroke + w.toFixed(1), where, s.stroke, tag + w.toFixed(1)); for (const p of parts) outline(pad, p.pts, p.shut, w, s.stroke, clear, dash && [Math.max(dash[0], w * .7), Math.max(dash[1] ?? dash[0], w * 2)], scraped(rgb(s.stroke), clear) && el.matches(ETCHED), s.glyph ? Math.max(1.6, w) : 0); // 작은 그림은 글씨처럼 꾹 눌러 긋는다. 종이 결이 선만큼 굵어 모양이 뭉개진다
    }
  };
  /** HTML 상자 하나: 바탕, 테두리, 초점 테두리. 캔버스가 바탕을 그리던 단추는 색을 --fill, --rim, --hatch에서 읽는다 */
  const box = (pad, el, s, fade) => {
    const own = el.matches(BUTTON), v = (k) => s.getPropertyValue(k).trim(), hot = own && !(/** @type {any} */ (el).disabled) && el.matches(':hover, :active'), lit = own ? (hot ? v('--hatch') : v('--fill')) : s.backgroundColor, rim = own ? v('--rim') : s.borderTopColor;
    const back = rgb(lit), w = own ? (el.matches(SHEET) ? 0 : 2.7) /* 창과 알림은 찢은 종이라 선을 긋지 않는다 (crayon.js의 sheet) */ : s.borderTopStyle === 'none' ? 0 : parseFloat(s.borderTopWidth), out = s.outlineStyle !== 'none' ? parseFloat(s.outlineWidth) : 0, low = s.borderBottomStyle === 'none' ? 0 : parseFloat(s.borderBottomWidth); if (back[3] < .02 && !w && !out && !low) return;
    const q = el.getBoundingClientRect(), [x, y] = put(q.left, q.top), W = q.width * this_.k, H = q.height * this_.k; if (!W || !H) return; const r = own ? Math.min(12, H / 2) : Math.min(parseFloat(s.borderTopLeftRadius) || 0, 40), in1 = own ? w / 2 + 1.5 : w / 2, size = W.toFixed() + 'x' + H.toFixed(), where = [x, y, x + W, y + H], loop = boxLoop(x + in1, y + in1, W - 2 * in1, H - 2 * in1, r);
    if (el.matches('.cardbadge, .cardresume')) { // 카드 테두리에 걸친 꼬리표: 종이쪽지를 덧댄 듯 밑의 선을 가리고 그 위에 촘촘히 칠한다
      pad.item(el, 'n', size + lit, where, lit); fill(pad, [loop], 'rgb(' + paper.map((c) => c * 255).slice(0, 3).join(', ') + ')', 1, Math.min(W, H), { etch: true }); pad.item(el, 'f', size + lit + fade, where, lit); fill(pad, [loop], lit, fade, Math.min(W, H), { thin: 5, over: true });
      if (el.matches('.cardresume')) { const a = x + 9 * this_.k, b = y + H / 2, h = 5 * this_.k, tri = [[a, b - h], [a + h * 1.6, b], [a, b + h]]; pad.item(el, 'g', size + s.color, where, s.color); fill(pad, [tri], s.color, fade, h, { thin: 1.6 }); outline(pad, tri, true, 1.6, s.color, fade, null, false, 1.6); }
    } else if (back[3] >= .02 && !el.matches(SHEET)) { pad.item(el, 'f', size + lit + fade, where, lit); fill(pad, [loop], lit, fade, Math.min(W, H)); }
    if (w && rgb(rim)[3] > .02) { pad.item(el, 's', size + rim + w, where, rim, 'b' + w); if (own || parseFloat(s.borderLeftWidth)) outline(pad, loop, true, w, rim, fade, s.borderTopStyle === 'dashed' ? [7, 6] : null); else outline(pad, [[x, y], [x + W, y]], false, w, rim, fade, null); }
    else if (low) { pad.item(el, 's', size + s.borderBottomColor, where, s.borderBottomColor); outline(pad, [[x, y + H], [x + W, y + H]], false, low, s.borderBottomColor, fade, null); }
    if (out > 0) { const d = (parseFloat(s.outlineOffset) || 0) + out / 2; pad.item(el, 'o', size + s.outlineColor, where, s.outlineColor); outline(pad, boxLoop(x - d, y - d, W + 2 * d, H + 2 * d, r + d), true, out, s.outlineColor, 1, null); }
  };
  /** root 안의 모든 것을 획으로. x, y, k: 화면의 자리에서 빼고 곱할 것, alone: 안의 요소는 빼고 제 상자와 제 글만, skip: 이 요소는 빼고, icon: 그림 요소를 대신 그린다.
   *  ms: 새로 만드는 데 쓸 시간. 넘으면 도중에 멈추고 false를 돌려준다. 만든 SVG 도형은 kept에, 상자와 글은 hold에 기억해 두므로 다시 부르면 거기서 이어진다 */
  const walk = (pad, root, { x, y, k = 1, alone = false, skip = null, icon, ms = Infinity, hold = new Map() }) => {
    this_.x = x; this_.y = y; this_.k = k; let left = ms;
    /** 상자 하나나 글 마디 하나 */
    const unit = (node, make) => { const was = hold.get(node); if (was) { pad.paste(was); return; } if (left <= 0) return; const begun = performance.now(), on = pad.mark(); make(); hold.set(node, pad.keep(on)); left -= performance.now() - begun; };
    // 움직이는 도형과 그 안의 것만 그릴 때마다 새로 만든다 (shift를 비우면 기억하지 않는다)
    const go = (el, fade) => { if (moving.size && moving.has(el)) { const was = shift; shift = ''; pad.rush++; draw(el, fade); pad.close(); pad.rush--; shift = was; } else draw(el, fade); };
    const draw = (el, fade) => {
      if (left <= 0 || el === skip) return; if (!shift) kept.delete(el);
      const under = lids.length && el.tagName === 'line' ? lidKey : '', old = shift && kept.get(el); if (old && old.shift === shift + fade + under) { if (old.rule) rule(pad); for (const e of old.edges) edge(...e); if (old.items.length) pad.paste(old); return; }
      const s = getComputedStyle(el); if (s.display === 'none') return; if (el !== root) fade *= +s.opacity; if (fade < .02 || s.contentVisibility === 'hidden') return; const seen = s.visibility === 'visible' || el === root;
      if (el instanceof SVGElement) {
        const tag = el.tagName; if (tag === 'defs' || tag === 'style' || tag === 'title' || tag === 'desc' || tag === 'mask' || tag === 'clipPath') return;
        if (tag === 'svg' || tag === 'g') {
          const was = shift; if (tag === 'svg') { if (seen) box(pad, el, s, fade); const m = /** @type {any} */ (el).getScreenCTM(); moving = new Set(el.getAnimations({ subtree: true }).map((a) => /** @type {any} */ (a.effect)?.target)); shift = m ? [m.a * k, m.b, (m.e - x) * k, (m.f - y) * k, k].map((v) => v.toFixed(2)).join() + ' ' : ''; }
          if (tag === 'svg') { lids = lidsOf(el); walls = [...el.querySelectorAll('.phouse, .psrc')].map((e) => { const q = e.getBoundingClientRect(), [a, b] = put(q.left, q.top); return [a, b, a + q.width * k, b + q.height * k]; }); lidKey = lids.map((q) => [q.x, q.y, q.r].join()).join(); }
          for (const c of el.children) go(c, fade); shift = was; if (tag === 'svg') lids = walls = []; return;
        }
        if (!seen) return; const from = shift + fade + under, cut = tag !== 'rect', begun = performance.now(), on = shift ? pad.mark() : null; drawn = []; if (cut) rule(pad); const start = on && pad.mark();
        if (tag === 'text') { const each = (n) => { const own = getComputedStyle(n); for (const c of n.childNodes) if (c.nodeType === 3) write(pad, c, n, own, fade); else if (c.nodeType === 1) each(c); }; each(el); } else shape(pad, el, s, /** @type {any} */ (el).getScreenCTM(), fade);
        if (start) kept.set(el, { ...pad.keep(start), edges: drawn, rule: cut, shift: from }); drawn = null; if (start) left -= performance.now() - begun; return;
      }
      if (s.position === 'absolute' && s.clipPath !== 'none') return; // 화면 읽기 프로그램만 읽는 글
      if (seen) { if (el.tagName === 'IMG') { unit(el, () => { icon?.(pad, el); rule(pad); }); return; } /* 이은 선(rule)까지 함께 기억한다 */ unit(el, () => { box(pad, el, s, fade); bullet(pad, el, s, fade); }); if (alone) { for (const c of el.childNodes) if (c.nodeType === 3) unit(c, () => write(pad, c, el, s, fade)); return; } }
      for (const c of el.childNodes) if (c.nodeType === 1) { go(c, fade); rule(pad); } else if (c.nodeType === 3 && seen) unit(c, () => write(pad, c, el, s, fade));
    };
    go(root, 1); rule(pad); pad.close(); return left > 0;
  };
  return { walk, fill, outline, shape, put, missing, look(p) { paper = p; }, forget() { texts = new WeakMap(); kept = new WeakMap(); },
  /** 바뀐 요소의 기억을 지운다. deep: 안의 것도 */
  touch(el, deep) { for (let e = el; e && e.tagName !== 'svg' && e instanceof SVGElement; e = e.parentElement) kept.delete(e); if (deep) for (const e of el.querySelectorAll('svg *, :scope *')) kept.delete(e); },
  /** 그림: [경로, 선 색, 칠 색, 선 굵기] 들을 자리와 배율에 맞춰 긋는다 */
    picture(pad, list, x, y, k, tilt = 0) { let i = 0; const c = Math.cos(tilt) * k, s = Math.sin(tilt) * k; for (const [d, line, inside, w = 5] of list) { pad.item(null, 'p', d + line + i++, [x, y, x + 100 * k, y + 100 * k], line || inside); const parts = flat(d).map((p) => ({ pts: p.pts.map(([a, b]) => [x + a * c - b * s, y + a * s + b * c]), shut: p.shut })); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of parts) for (const [a, b] of p.pts) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
      if (inside) fill(pad, parts.map((p) => p.pts), inside, 1, Math.min(x1 - x0, y1 - y0)); if (line) for (const p of parts) outline(pad, p.pts, p.shut, w * k, line, 1, null); } } };
};

// ---------- 긋기 ----------
const VERT = `#version 300 es
layout(location=0) in vec4 seg; layout(location=1) in vec4 cut; layout(location=2) in vec4 pen; layout(location=3) in vec4 tint; layout(location=4) in vec4 when;
uniform vec2 view, off; uniform float px, zoom, up; out vec2 p; flat out vec4 a, b, c, d; flat out vec4 e;
void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., dir = normalize(seg.zw - seg.xy + 1e-5), n = vec2(-dir.y, dir.x); float r = pen.z * .5 + 1.6; p = (k.x < 0. ? seg.xy : seg.zw) + (dir * k.x + n * k.y) * r;
  a = seg; b = cut; c = pen; d = tint; e = when; vec2 q = (p * zoom + off) * px / view * 2. - 1.; gl_Position = vec4(q.x, -q.y * up, 0, 1); }`;
// 왁스는 두 층에 쌓는다: 아래(칠한 곳)와 위(그 뒤의 선과 글자). 위층의 획은 아래층을 읽어, 채워진 골 위를 미끄러지고 지나온 자리의 색을 묻혀 간다.
// 층에는 색 대신 쿠벨카-뭉크의 K/S(빛을 먹는 정도 / 흩는 정도)를 적는다. 섞인 안료의 K/S는 양에 따른 평균이라 파랑 위의 노랑이 풀빛이 된다. WAX가 그것을 다시 색으로 바꾼다
export const KM = `
float bulk(float a) { return -log(max(1. - a, 6e-4)) / 3.5; } // 묻은 정도를 1 - exp(-두께)로 쌓으므로, 여러 번 겹친 뒤에도 두께의 합을 그대로 되돌려 셈할 수 있다
vec3 ks(vec3 c) { vec3 r = clamp(mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)), .01, 1.); return (1. - r) * (1. - r) / (2. * r); }
vec3 seen(vec3 k) { vec3 r = 1. + k - sqrt(k * k + 2. * k); return mix(r * 12.92, 1.055 * pow(max(r, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, r)); }`;
const FRAG = `#version 300 es
precision highp float; in vec2 p; flat in vec4 a, b, c, d; flat in vec4 e; out vec4 o; uniform sampler2D land, worn, low; uniform float sharp, now, step1, many, second, deep16, px, zoom, up; uniform vec2 slide, view;${KM}
float noise(vec2 p) { return textureLod(land, p / 64., 0.).b; }
void main() {
  vec2 q = a.zw - a.xy, r = p - a.xy; float len = length(q); vec2 dir = q / max(len, 1e-3); float t = clamp(dot(r, dir), 0., len);
  if ((b.x != 0. || b.y != 0.) && dot(r, b.xy) < 0. || (b.z != 0. || b.w != 0.) && dot(p - a.zw, b.zw) >= 0.) discard; // 이웃 토막의 몫
  float beat = clamp((now - e.x) / e.y, 0., 1.), reach = e.x < 0. || beat >= 1. ? 1e9 : e.z + e.w * beat * beat * beat * (10. - 15. * beat + 6. * beat * beat), small = step(1000., d.w), seed = mod(d.w, 1000.), u = c.x + t; if (u > reach || now < e.x) discard; // 아직 크레용이 닿지 않았다
  if (sharp > .5) { float k = clamp((1. - length(r - dir * t) / (c.z * .5)) * c.z * .5 / step1 + .5, 0., 1.); o = vec4(deep16 > .5 ? ks(d.rgb) : d.rgb, 1) * k; return; }
  if (d.w >= 2000.) { // 뾰족한 것으로 긁어낸 자리: 결과 상관없이 왁스가 걷히고 찌꺼기만 조금 남는다
    float k = clamp((1. - length(r - dir * t) / (c.z * .5)) * c.z * .5 / step1 + .5, 0., 1.) * (1. - .22 * smoothstep(.62, .9, noise(p * 1.7))); o = vec4(deep16 > .5 ? ks(d.rgb) : d.rgb, 1) * k; return;
  }
  // 손의 힘: 처음에 꾹, 가다가 고르지 않게, 끝에서 들어 올린다
  float lift = mix(1., .35, small) * (smoothstep(9., 0., c.y - u) * .75 - .3 * smoothstep(7., 0., u)) * min(1., c.y / 24.), sway = (noise(vec2(u / 40., seed)) - .5) * mix(0.97, .4, small), stay = (1. - small) * (step(.001, dot(b.xy, b.xy)) * smoothstep(1.2, .3, length(b.xy)) * smoothstep(9., 0., t) + step(.001, dot(b.zw, b.zw)) * smoothstep(1.2, .3, length(b.zw)) * smoothstep(9., 0., len - t)), tiny = small * smoothstep(8., 2.4, c.z), fine = mix(1.75, 1.85, small), rough = 1. - .45 * tiny, light = dot(d.rgb, vec3(.3, .59, .11));
  vec4 under = vec4(0); float full = 0.; // 아래층: 조금 앞서 지나온 자리의 색과 여기 쌓인 두께
  if (second > .5) { vec2 at = gl_FragCoord.xy / view; under = textureLod(low, at - dir * vec2(1, -up) * px * zoom * 2.5 / view, 0.); full = bulk(textureLod(low, at, 0.).a); rough *= 1. - .4 * min(1., full); }
  vec4 hurt = textureLod(worn, (p + slide) / 2048., 0.); float bent = ((hurt.r - .5) * 5. * dot(dir, vec2(-.7)) - hurt.b * 1.1) * mix(1., .3, small); rough *= 1. + hurt.b * .9 * (1. - small); // 접히고 구겨진 자리의 오르막에는 더 묻고 내리막은 건너뛴다. 섬유가 터진 자리는 거칠어 덜 묻는다
  float cover = 0., thick = 0., lod = max(0., log2(2. * fine * step1) - .5 * log2(many)); // 반복문 안에서 기울기를 재는 texture()는 그래픽 쪽 번역을 몇 배로 늘린다
  for (float i = 0.; i < many; i++) { // 화면의 점 하나를 여러 자리로 나눠 셈한다 (many: 여덟, 화소가 촘촘한 화면은 넷)
    vec2 s = p + (fract(vec2(.7549, .5698) * i + .5) - .5) * step1, m = s - a.xy; float w = clamp(dot(m, dir), 0., len), side = dot(m, vec2(-dir.y, dir.x)), v = length(m - dir * w) / (c.z * .5);
    // 종이: 솟은 높이(결의 표준편차가 1)와 크레용이 얹히는 둘레의 평균 높이. 오르막 쪽에 더 많이 긁힌다
    vec2 at = (s + slide) * fine / 512.; vec2 g = (textureLod(land, at, lod).rg - .5) * 8.; float ahead = (textureLod(land, at + dir * 1.1 * fine / 512., lod).r - .5) * 8.;
    float worn = (noise(vec2(side * 2.4 + seed * 3.1, (c.x + w) / 70.)) - .5) * mix(1.1, .3, small); // 닳은 크레용의 골은 획을 따라 줄로 남는다
    float deep = (g.x - g.y * .7) * rough - c.w - lift + bent + sway + .3 * stay - worn - mix(1.7, 1.2, small) * v * v * v * v + tiny * .35;
    if (deep > 0. && v < 1.25) { float wax = deep * .75 * (1. + clamp((ahead - g.x) * .35, -.5, .8)); thick += wax; cover += 1. - exp(-wax * mix(4.2, 2.8, light) * mix(1., 1.7, small)); }
  }
  cover /= many; thick /= many;
  // 밀려난 왁스: 크레용이 지나간 자리의 아래층은 깎여 나가고, 깎인 만큼 제 색 그대로 양옆과 멈춘 끝에 쌓인다
  float rim = length(r - dir * t) / (c.z * .5) - 1.04, pile = second > .5 ? under.a * min(1., full * .7) * exp(-rim * rim * 40.) * mix(.55 + .45 * smoothstep(14., 0., c.y - u), .15, small) * clamp(1. - c.w * .4, .3, 1.) * step(.5, deep16) : 0.;
  if (cover + pile <= .002) discard;
  vec3 own = clamp(d.rgb * (1.04 - .17 * smoothstep(.3, 2.2, thick)) + .05 * (1. - cover), 0., 1.);
  if (deep16 < .5) { o = vec4(own, 1) * cover; return; } // 16비트로 그리지 못하는 기기: 색을 그대로 섞는다
  float strong = 1. + 2.5 * light; vec3 k = mix(ks(own), under.rgb / max(under.a, .01), under.a * mix(.2, .05, small) / strong * smoothstep(0., 10., u)); // 밝은 안료는 빛을 많이 흩어 덮는 힘이 세다
  float all = mix(cover, cover * strong / (cover * strong + 1. - cover), under.a), side = pile * (1. - all); o = vec4(k, 1) * all + vec4(under.rgb / max(under.a, .01), 1) * side;
}`;
/** 두 층을 겹쳐 K/S를 색으로 바꾸고, 왁스가 솟은 가장자리에 빛과 그늘을 준다 */
const WAX = [`#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., 0, 1); }`, `#version 300 es
precision highp float; out vec4 o; uniform sampler2D low, top; uniform float on, deep16, up;${KM}
float high(ivec2 q) { q = clamp(q, ivec2(0), textureSize(low, 0) - 1); float t = texelFetch(top, q, 0).a; return bulk(texelFetch(low, q, 0).a) * (1. - .75 * t) + bulk(t); } // 위 획이 지나간 자리의 아래층은 깎였다
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); vec4 b = texelFetch(top, q, 0), c = b + texelFetch(low, q, 0) * (1. - b.a); if (c.a < .002) discard;
  vec3 k = c.rgb / c.a; if (deep16 > .5) k = seen(k);
  vec2 tilt = vec2(high(q + ivec2(1, 0)) - high(q - ivec2(1, 0)), (high(q + ivec2(0, 1)) - high(q - ivec2(0, 1))) * -up);
  o = vec4(clamp(k + clamp(dot(tilt, vec2(.7)) * .045, -.06, .06), 0., 1.), 1) * c.a * on;
}`];
/** 크레용을 쥔 손: 요소들을 조각(카드 하나, 판 하나…)으로 나눠 획을 만들어 두고, 달라진 조각만 다시 만들어 긋는다. land: 종이의 결, icons: 아이콘 파일의 도형들, wake: 다음 장면을 부탁한다
 * @param {{ gl: any, prog: any, wax: any, deep: boolean, land: any, worn: any, letters: Map<string, number[][][]>, icons: SVGSVGElement, world: HTMLElement, others: HTMLElement[], wake: () => void, scenery: (tools: any) => void }} from */
export const artist = ({ gl, prog, wax, deep, land, worn, letters, icons, world, others, wake, scenery }) => {
  const { p: program, at } = prog, root = document.documentElement, dot = /** @type {any} */ (new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })), read = new Map();
  /** CSS 색 → [빨강, 초록, 파랑, 알파] */
  const rgb = (css) => {
    let c = read.get(css) || oklab(css); if (c) { read.set(css, c); return c; } const m = /^(rgba?|color\(srgb)[( ]([^)]+)\)$/.exec(css);
    if (m) { const n = m[2].split(/[ ,/]+/).filter(Boolean).map(Number), k = m[1][0] === 'r' ? 255 : 1; c = [n[0] / k, n[1] / k, n[2] / k, n[3] ?? 1]; }
    else { dot.clearRect(0, 0, 1, 1); dot.fillStyle = '#0000'; dot.fillStyle = css; dot.fillRect(0, 0, 1, 1); c = [...dot.getImageData(0, 0, 1, 1).data].map((v) => v / 255); }
    read.set(css, c); return c;
  };
  const kit = sketcher({ letters, rgb }), pad = new Pad(), calm = matchMedia('(prefers-reduced-motion: reduce)'), sharp = matchMedia('(prefers-contrast: more)'), stop = new AbortController();
  const page = () => { const vao = gl.createVertexArray(), buffer = gl.createBuffer(); let room = 0; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, i * 16); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    return { n: 0, split: 0, vao, aim(from) { gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let i = 0; i < 5; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, (from * SIZE + i * 4) * 4); }, load() { this.n = pad.n; this.split = 0; if (!pad.n) return; const { out, low } = pad.layers(); this.split = low; gl.bindBuffer(gl.ARRAY_BUFFER, buffer); if (pad.n * SIZE > room) { room = pad.n * SIZE * 1.4 | 0; gl.bufferData(gl.ARRAY_BUFFER, room * 4, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, out, 0, pad.n * SIZE); }, drop() { gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); } }; };
  /** 조각들 */
  const parts = /** @type {Map<Element | string, any>} */ (new Map()); let now = 0, busy = 0, stuck = performance.now(), behind = 0, turned = stuck;
  /** 그림의 시계. 켜는 동안에는 멈춰 있다: 획을 미리 다 만들어 두고, 도화지가 드러날 때(start) 시계를 풀어 하나씩 그어지는 것이 보인다 */
  const clock = () => stuck || performance.now() - behind, later = () => Math.max(now, turned + (stuck ? 100 : 190));
  const partOf = (el, alone = false, skip = null) => { let c = parts.get(el); if (!c) parts.set(el, c = { el, alone, skip, keys: new Map(), page: null, w: 0, h: 0, dirty: true, fresh: true, redo: (stuck || world.contains(el)) && clock() < turned + 900, end: -1, seen: 0 }); return c; };
  /** 아이콘 파일의 도형을 칸마다 모아 둔다 */
  const pictures = new Map(); { const o = icons.getBoundingClientRect(); for (const el of /** @type {any} */ (icons.querySelectorAll('path'))) { const m = el.getCTM(), b = el.getBBox(), x = b.x + b.width / 2 + m.e, y = b.y + b.height / 2 + m.f, key = Math.floor((x + 17) / 100) + ',' + Math.floor((y + 17) / 100); void o; if (!pictures.has(key)) pictures.set(key, []); pictures.get(key).push([el, m]); } }
  const icon = (to, img) => {
    const v = /viewBox\(([-\d., ]+)\)/.exec(img.src); if (!v) return; const [vx, vy, vw] = v[1].split(/[ ,]+/).map(Number), q = img.getBoundingClientRect(), k = q.width / vw, list = pictures.get(Math.floor((vx + 17) / 100) + ',' + Math.floor((vy + 17) / 100)); if (!list || !k) return;
    for (const [el, m] of list) { const s = getComputedStyle(el); kit.shape(to, el, { fill: s.fill, stroke: s.stroke, fillOpacity: s.fillOpacity, strokeOpacity: s.strokeOpacity, strokeWidth: s.strokeWidth, strokeDasharray: s.strokeDasharray, vectorEffect: 'none', glyph: true }, { a: m.a * k, b: m.b * k, c: m.c * k, d: m.d * k, e: q.left + (m.e - vx) * k, f: q.top + (m.f - vy) * k }, 1); }
  };
  const list = /** @type {any[]} */ ([]), WHOLE = '.card, svg, p, h1, h2, h3, #pad, .lead, .loading, .credits section';
  const gather = (el) => {
    if (el.style.contentVisibility === 'hidden' || getComputedStyle(el).display === 'none') return;
    if (el.matches(WHOLE) || !el.firstElementChild) { list.push(partOf(el)); return; }
    list.push(partOf(el, true)); for (const c of el.children) gather(c);
  };
  // 한 장면에 획을 만드는 시간. 내용, 막대, 창이 함께 쓰고 남은 조각은 다음 장면에 만든다. owed: 지난 장면에 막대나 창이 차례를 얻지 못했다, rest: 화면을 막 바꾼 장면은 배치만으로도 바쁘므로 쉰다
  const SPAN = 16; let left = SPAN, owed = false, rest = true;
  /** 조각의 획을 새로 만든다. scroll: 안에서 굴린 만큼, k: 화면에서 줄거나 커 보이는 만큼 되돌린다. 시간이 모자라면 하던 데까지만 하고 앞 그림을 그대로 둔다 */
  const sketch = (c, q, k = 1, scroll = 0) => {
    const from = performance.now(), redo = c.redo && !calm.matches; if (redo && !c.begun) kit.touch(c.el, true); c.begun = true; pad.open(redo ? new Map() : c.keys, calm.matches || c.fresh && !redo ? -1 : redo ? later() : now); if (redo) pad.redo = stuck ? 520 : 240; // 화면이 바뀌었으면 지우개가 지나간 뒤에 저마다 조금씩 다른 때 긋는다
    const whole = kit.walk(pad, c.el, { x: q.left, y: q.top - scroll, k, alone: c.alone, skip: c.skip, icon, ms: left, hold: c.hold ||= new Map() }); left -= performance.now() - from; if (!whole) { busy = Infinity; return; }
    c.made = ++made; c.hold = null; c.begun = false; c.redo = !!stuck; c.keys = pad.keys; c.end = pad.end; c.fresh = c.dirty = false; if (pad.n && !c.page) c.page = page(); c.page?.load(); if (c.page) c.page.n = pad.n; };
  let view = /** @type {any} */ (null), made = 0; // made: 지금까지 만든 조각의 수
  // 두 층. 저마다 색(K/S)과 묻은 정도를 담는다. 그림을 둘씩 두면 크롬이 처음 그릴 때 셰이더를 다시 번역하느라 0.7초 멈춘다
  const layer = () => ({ f: gl.createFramebuffer(), t: (() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; })() });
  const low = layer(), top = layer(); let sized = '', queue = /** @type {any[]} */ ([]);
  const room = ({ W, H }) => {
    if (sized === W + 'x' + H) return; sized = W + 'x' + H;
    for (const l of [low, top]) { gl.bindFramebuffer(gl.FRAMEBUFFER, l.f); gl.bindTexture(gl.TEXTURE_2D, l.t); gl.texImage2D(gl.TEXTURE_2D, 0, deep ? gl.RGBA16F : gl.RGBA8, W, H, 0, gl.RGBA, deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.t, 0); }
  };
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  /** 그릴 조각을 줄 세운다. 실제로는 lay가 층마다 한꺼번에 긋는다 */
  const draw = (c, off, slide, zoom = 1) => { if (!c.page || !c.page.n || c.dirty && c.redo && !stuck && !calm.matches) return; /* 화면이 바뀌었는데 아직 새로 만들지 못한 조각은 앞 화면의 획을 비추지 않는다 */ if (c.end > now) busy = Math.max(busy, c.end); queue.push([c.page, off, slide, zoom]); };
  /** 줄 세운 조각을 두 층에 긋고 지금 그리던 곳에 얹는다. area: 화면에서 쓰는 자리 [x, y, w, h] (없으면 전체) */
  const lay = (area = /** @type {number[] | null} */ (null), on = 1) => {
    const all = queue; queue = []; if (!all.length || on < .003) return; const { W, H, dpr } = view, to = gl.getParameter(gl.FRAMEBUFFER_BINDING), cut = gl.isEnabled(gl.SCISSOR_TEST);
    if (area && !cut) { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(area[0] * dpr), Math.floor(H - (area[1] + area[3]) * dpr), Math.ceil(area[2] * dpr), Math.ceil(area[3] * dpr)); }
    room(view); gl.viewport(0, 0, W, H); gl.useProgram(program); const u = (n, ...v) => gl['uniform' + v.length + 'f'](at[n][0], ...v);
    bind(0, land); gl.uniform1i(at.land[0], 0); gl.uniform1i(at.low[0], 1); gl.uniform1i(at.worn[0], 2); bind(2, worn); u('view', W, H); u('px', dpr); u('up', view.up); u('now', now); u('step1', 1 / dpr); u('many', dpr < 1.5 ? 8 : 4); u('sharp', sharp.matches ? 1 : 0); u('deep16', deep ? 1 : 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    for (const second of [0, 1]) {
      bind(1, second ? low.t : land); gl.bindFramebuffer(gl.FRAMEBUFFER, (second ? top : low).f); gl.clear(gl.COLOR_BUFFER_BIT); u('second', second); // 그리는 중인 층은 읽을 수 없으므로 첫 층에서는 종이를 대신 꽂아 둔다
      for (const [p, off, slide, zoom] of all) { const from = second ? p.split : 0, n = second ? p.n - p.split : p.split; if (n <= 0) continue; p.aim(from); u('off', off[0], off[1]); u('slide', slide[0], slide[1]); u('zoom', zoom); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    }
    gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.useProgram(wax.p); [low.t, top.t].forEach((t, i) => { bind(i, t); gl.uniform1i(wax.at[['low', 'top'][i]][0], i); });
    gl.uniform1f(wax.at.on[0], on); gl.uniform1f(wax.at.deep16[0], deep ? 1 : 0); gl.uniform1f(wax.at.up[0], view.up); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    for (let i = 2; i >= 0; i--) bind(i, null); if (area && !cut) gl.disable(gl.SCISSOR_TEST);
  };
  /** 고른 글이 바뀌면 그 글이 있는 조각만 다시 그린다 */
  let chosen = /** @type {any[]} */ ([]);
  const choose = () => { const sel = getSelection(), r = sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0) : null, was = chosen; chosen = r ? [...parts.values()].filter((c) => c.el && r.intersectsNode(c.el)) : []; if (!was.length && !chosen.length) return; for (const c of new Set([...was, ...chosen])) { c.dirty = true; c.hold = null; } wake(); };
  document.addEventListener('selectionchange', choose);
  const spoil = (t, live = false) => { for (let e = t; e; e = e.parentElement) { const c = parts.get(e); if (c && !(c.alone && e !== t)) { c.dirty = true; c.hold = null; if (live) c.live = clock() + 260; wake(); return; } } };
  // 달라진 요소가 든 조각만 다시 만든다. 우리가 옮기느라 적은 style은 빼고 본다
  const held = new Set([world, ...others]), watch = new MutationObserver((all) => { for (const m of all) { const t = /** @type {any} */ (m.target.nodeType === 1 ? m.target : m.target.parentElement); if (t && !(m.attributeName === 'style' && (held.has(t) || t.closest('.themefoot, .playhead')))) { kit.touch(t, m.type === 'attributes' && !!t.firstElementChild); spoil(t); } } });
  for (const el of held) watch.observe(el, { attributes: true, childList: true, characterData: true, subtree: true });
  for (const type of ['pointerover', 'pointerout', 'pointerdown', 'pointerup', 'pointercancel', 'focusin', 'focusout', 'transitionrun', 'load']) addEventListener(type, (e) => { if (e.target instanceof Element) { if (e.target instanceof SVGElement) kit.touch(e.target, false); spoil(e.target, type === 'transitionrun'); } }, { signal: stop.signal, passive: true, capture: true });
  const forget = () => { read.clear(); kit.forget(); for (const c of parts.values()) { c.dirty = c.fresh = true; c.hold = null; } const sky = parts.get('sky'); if (sky) sky.kept = null; };
  return {
    forget, missing: kit.missing,
    /** 화면이 바뀌었다: 내용을 처음부터 다시 긋는다 */
    start() { if (!stuck) return; behind = performance.now() - stuck; stuck = 0; for (const c of parts.values()) if (!c.dirty) c.redo = false; wake(); }, // 켜는 동안 다 만든 조각은 이제 처음부터 다시 긋지 않는다. 표시를 남기면 처음 마우스를 올릴 때 통째로 다시 그어진다
    anew() { turned = clock(); rest = true; for (const c of parts.values()) if (c.el && world.contains(c.el)) { c.fresh = c.dirty = c.redo = true; c.begun = false; c.hold = null; } const sky = parts.get('sky'); if (sky) { sky.dirty = sky.redo = true; sky.kept = null; } },
    paper(css) { kit.look(rgb(css)); },
    begin() { now = clock(); busy = 0; left = rest ? 0 : SPAN; if (rest) busy = Infinity; }, busy: () => busy === Infinity || !stuck && busy > clock() - 20,
    /** 내용. scrolled: 굴린 만큼 */
    world({ W, H, dpr, scrolled }) {
      view = { W, H, dpr, up: -1 }; const w = W / dpr, h = H / dpr; list.length = 0; for (const el of world.children) gather(el);
      const spare = owed ? left : 0; if (owed) left = 0; owed = false; // 막대와 창이 밀렸으면 이번 장면은 그쪽에 준다
      let sky = parts.get('sky'); const size = [w, world.offsetHeight, root.classList.contains('playing'), root.classList.contains('crediting'), location.hash.split('/')[0]].join(); // 창이 열린 표시 같은 것으로 바뀌면 안 된다: 낙서가 다시 그려진다
      if (!sky) parts.set('sky', sky = { keys: new Map(), page: page(), size: '', redo: !!stuck });
      // 낙서도 하나씩 만들어 두고 이어 간다. 켜는 동안에는 카드가 펼쳐지며 높이가 바뀌므로 정해질 때까지 기다린다
      const settled = sky.size === size; if (!settled) { sky.size = size; sky.dirty = true; sky.kept = null; } if (sky.dirty && (left <= 0 || stuck && !settled)) busy = Infinity; else if (sky.dirty) {
        const kept = sky.kept ||= new Map(); let whole = true; const picture = (to, art, ...at) => { const key = at + art.join(), was = kept.get(key); if (was) { to.paste(was); return; } if (left <= 0) { whole = false; return; } const from = performance.now(), on = to.mark(); kit.picture(to, art, ...at); kept.set(key, to.keep(on)); left -= performance.now() - from; };
        pad.open(sky.redo ? new Map() : sky.keys, sky.redo && !calm.matches ? later() : -1); if (sky.redo) pad.redo = stuck ? 520 : 240; scenery({ pad, kit: { picture }, rgb, w, h, world, scrolled }); pad.close();
        if (whole) { sky.dirty = false; sky.redo = !!stuck; sky.kept = null; sky.keys = pad.keys; sky.end = pad.end; sky.page.load(); } else busy = Infinity;
      } draw(sky, [0, -scrolled], [0, 0]);
      for (const c of list) {
        const q = c.el.getBoundingClientRect(); if (!q.width || q.bottom < -30 || q.top > h + 30) continue; if (Math.abs(q.width - c.w) + Math.abs(q.height - c.h) > .5) { c.w = q.width; c.h = q.height; c.dirty = true; c.hold = null; }
        if (!c.dirty && (c.live > now || !c.alone && c.el.tagName === 'svg' && c.el.getAnimations({ subtree: true }).some((a) => a.playState === 'running'))) { c.dirty = true; if (c.live > now) busy = Math.max(busy, c.live); }
        if (c.dirty && left <= 0) busy = Infinity; // 아직 만들 조각이 남았다
        if (c.dirty && left > 0) sketch(c, q); draw(c, [q.left, q.top], [q.left, q.top + scrolled]);
      }
      lay(); left += spare; rest = false;
      for (const [el, c] of parts) if (el instanceof Element && !el.isConnected) { c.page?.drop(); parts.delete(el); }
    },
    /** 지금 그린 모습의 이름. 같으면 다시 그려도 같은 그림이다. 아직 긋는 중이면 빈 글 @param {any} el */
    mark(el) {
      const inner = el.tagName === 'DIALOG' ? el.querySelector('.sheetbody') : null, one = (node) => { const c = parts.get(node); return !c || c.dirty || c.live > now || c.end > now ? '' : [c.made, node.offsetWidth, node.scrollHeight, node.scrollTop].join(); };
      const a = one(el), b = inner ? one(inner) : '-'; return a && b && a + '/' + b;
    },
    /** 떠 있는 것 (막대, 창, 알림). box: 지금 그릴 자리와 크기, on: 보이는 정도 */
    over(el, { W, H, dpr, box, on }) {
      const q = el.getBoundingClientRect(), width = el.offsetWidth; if (!q.width || !width) return; view = { W, H, dpr, up: 1 };
      // 창은 둘로 나눈다: 제자리에 있는 제목과 단추, 굴러가는 가운데(.sheetbody)
      const inner = el.tagName === 'DIALOG' ? /** @type {HTMLElement | null} */ (el.querySelector('.sheetbody')) : null, [bx, by, bw] = box || [q.left, q.top, q.width], zoom = bw / width, bh = box ? box[3] : q.height;
      const piece = (c, node, tall, scroll) => {
        const q = node.getBoundingClientRect(), width = node.offsetWidth, k = width / q.width; if (!q.width) return null;
        if (Math.abs(width - c.w) + Math.abs(tall - c.h) > .5) { c.w = width; c.h = tall; c.dirty = true; c.hold = null; } if (c.live > now) { c.dirty = true; busy = Math.max(busy, c.live); }
        const due = c.dirty && !(c.page && el.matches('dialog:not([open])')); if (due && left <= 0) { owed = true; busy = Infinity; }
        if (due && left > 0) { // 닫히는 창은 있던 획 그대로 물러난다. 자리는 늘 제 크기일 때의 것으로 잰다: 창이 커지거나 작아지는 도중에 재면 소수점이 달라져, 여닫을 때마다 획이 조금씩 달라진다
          const moved = el.style.transform; if (moved) el.style.transform = ''; const r = moved ? node.getBoundingClientRect() : q, k1 = moved ? width / r.width : k; sketch(c, r, k1, scroll / k1); if (moved) el.style.transform = moved;
        }
        return q;
      };
      const put = (c, node, tall, scroll) => { const n = piece(c, node, tall, scroll); if (!n) return null; const x = bx + (n.left - q.left) * bw / q.width, y = by + (n.top - q.top) * bw / q.width; draw(c, [x, y - scroll * zoom], [x, y - scroll * zoom], zoom); return [x, y, n.width * bw / q.width, n.height * bw / q.width]; };
      put(partOf(el, false, inner), el, el.scrollHeight, el.scrollTop); lay([bx - 12, by - 12, bw + 24, bh + 24], on);
      const at = inner && put(partOf(inner), inner, inner.scrollHeight, inner.scrollTop); if (!at) return;
      const cut = gl.isEnabled(gl.SCISSOR_TEST), was = cut && gl.getParameter(gl.SCISSOR_BOX), y0 = Math.max(at[1], by), y1 = Math.min(at[1] + at[3], by + bh); // 창 밖으로 굴러 나간 것은 그리지 않는다
      const low = Math.max(Math.floor(H - y1 * dpr), was ? was[1] : 0), top = Math.min(Math.ceil(H - y0 * dpr), was ? was[1] + was[3] : H); // 이미 오려 둔 데가 있으면 그 안에서만 (커지는 상자 안의 창)
      gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(at[0] * dpr), low, Math.ceil(at[2] * dpr), Math.max(0, top - low)); lay(null, on); if (was) gl.scissor(was[0], was[1], was[2], was[3]); else gl.disable(gl.SCISSOR_TEST);
    },
    /** 화면을 가로지르는 선 하나 (막대의 가장자리) */
    line(y, on, css, { W, H, dpr }) { view = { W, H, dpr, up: 1 }; const key = 'line' + css + (W / dpr | 0); let c = parts.get(key); if (!c) { parts.set(key, c = { page: page(), keys: new Map(), end: -1 }); pad.open(new Map(), -1); pad.item(null, 'l', key, [0, 0, W / dpr, 0], css); kit.put(0, 0); const n = Math.ceil(W / dpr / 60), pts = Array.from({ length: n + 1 }, (_, i) => [-6 + i * (W / dpr + 12) / n, (rnd(i, 5) - .5) * 2]); pad.stroke(pts, 3.4, .7, rgb(css).slice(0, 3)); c.page.load(); } draw(c, [0, y], [0, 0]); lay([0, y - 8, W / dpr, 16], on); },
    off() { stop.abort(); watch.disconnect(); document.removeEventListener('selectionchange', choose); icons.remove(); },
  };
};
export const strokes = { stroke: [VERT, FRAG], wax: WAX };
