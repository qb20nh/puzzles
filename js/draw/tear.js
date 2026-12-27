// 종이의 모양과 찢김. 화면 없이 셈만 한다 (tests/tear.js가 본다).
// 종잇조각은 꼭짓점의 고리다. 꼭짓점의 f는 거기서 다음으로 가는 변의 종류: 0 처음부터 있던 반듯한 변, 1과 -1 찢긴 변 (찢어 나간 쪽으로 갈 때 1, 되돌아올 때 -1).
// 찢는 중인 틈도 고리의 일부다: 틈의 끝까지 갔다가 같은 자리로 되돌아온다. 그래서 가장자리에서 시작한 틈이 다른 가장자리나 제 자신과 만나면 고리를 두 고리로 나누기만 하면 된다.
// 종이는 늘 변의 나아가는 쪽에서 볼 때 turn이 양수인 쪽에 있다. 꼭짓점은 고치지 않고 새로 만들어 바꾼다: 되돌리기가 옛 고리를 그대로 쓴다
/** @typedef {{ x: number, y: number, f: number }} Dot */
/** @typedef {Dot[]} Ring */

const turn = (ax, ay, bx, by) => ax * by - ay * bx;
/** @returns {Ring} */
export const page = (w, h) => [{ x: 0, y: 0, f: 0 }, { x: w, y: 0, f: 0 }, { x: w, y: h, f: 0 }, { x: 0, y: h, f: 0 }];

/** 넓이와 무게중심 @param {Ring} ring */
export const weigh = (ring) => {
  let s = 0, x = 0, y = 0; const o = ring[0];
  for (let i = 1; i < ring.length - 1; i++) { const a = ring[i], b = ring[i + 1], k = turn(a.x - o.x, a.y - o.y, b.x - o.x, b.y - o.y); s += k; x += k * (a.x + b.x + o.x); y += k * (a.y + b.y + o.y); }
  return { area: s / 2, x: s ? x / s / 3 : o.x, y: s ? y / s / 3 : o.y };
};
/** 고리를 담는 네모 [왼쪽, 위, 오른쪽, 아래] @param {Ring} ring */
export const bounds = (ring) => { const b = [1e9, 1e9, -1e9, -1e9]; for (const p of ring) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.y); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.y); } return b; };
/** @param {Ring} ring */
export const inside = (ring, x, y) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) on = !on; } return on; };
/** 가장 가까운 가장자리. head: 거기서 찢어 갈 쪽. 겹쳐 있는 틈의 두 변 가운데 그쪽에 종이가 있는 변을 고른다 @param {Ring} ring @param {number[]} [head] @returns {{ i: number, x: number, y: number, far: number, tip?: boolean } | null} i: 몇째 변 */
export const nearest = (ring, x, y, head) => {
  const best = { i: 0, x: 0, y: 0, far: 1e9 }, n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], z = ring[(i + n - 1) % n];
    if (a.f === -1 && z.f === 1 && Math.hypot(z.x - b.x, z.y - b.y) < .01) { const far = Math.hypot(a.x - x, a.y - y) - .01; if (far < best.far) Object.assign(best, { i, x: a.x, y: a.y, far, tip: true }); continue; } // 틈의 끝: 어느 쪽으로든 이어 찢을 수 있다
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy; if (l < 1e-6 || head && turn(dx, dy, head[0], head[1]) <= 0) continue;
    const edge = Math.min(.5, .02 / Math.sqrt(l)), t = Math.min(1 - edge, Math.max(edge, ((x - a.x) * dx + (y - a.y) * dy) / l)), px = a.x + dx * t, py = a.y + dy * t, far = Math.hypot(px - x, py - y); // 꼭짓점은 비킨다: 두 변에 걸치면 어느 쪽이 안인지 헷갈린다
    if (far < best.far) Object.assign(best, { i, x: px, y: py, far, tip: false });
  }
  return best.far < 1e8 ? best : null; // 어느 변도 그쪽에 종이가 없다: 거기서는 찢을 수 없다
};
/** a에서 b로 가다가 종이 밖으로 나가는 첫 자리. 안에서 밖으로 지나는 변만 세므로, 겹쳐 있는 틈의 두 변 가운데 내 쪽의 것과 만난다 @param {Ring} ring @returns {{ i: number, x: number, y: number, t: number } | null} */
export const leave = (ring, ax, ay, bx, by) => {
  let best = null; const dx = bx - ax, dy = by - ay, x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i], q = ring[i + 1 === n ? 0 : i + 1]; if (p.x < x0 && q.x < x0 || p.x > x1 && q.x > x1 || p.y < y0 && q.y < y0 || p.y > y1 && q.y > y1) continue;
    const ex = q.x - p.x, ey = q.y - p.y, d = turn(ex, ey, dx, dy); if (d >= 0) continue;
    const t = turn(ex, ey, p.x - ax, p.y - ay) / d, s = turn(dx, dy, p.x - ax, p.y - ay) / d; if (t <= 1e-7 || t > 1 || s < 0 || s > 1) continue;
    if (!best || t < best.t) best = { i, x: ax + dx * t, y: ay + dy * t, t };
  }
  return best;
};
/** 가장자리의 한 점에서 찢기 시작할 자리를 만든다. 돌려주는 수는 그 꼭짓점의 차례 @param {Ring} ring @param {{ i: number, x: number, y: number, tip?: boolean }} at */
export const enter = (ring, { i, x, y, tip }) => { if (tip) return i; ring.splice(i + 1, 0, { x, y, f: ring[i].f }); return i + 1; };
/** 틈을 (x, y)까지 늘인다. t: 지금 끝의 차례. 새 끝의 차례를 돌려준다 @param {Ring} ring */
export const extend = (ring, t, x, y) => { const a = ring[t]; ring.splice(t, 1, { x: a.x, y: a.y, f: 1 }, { x, y, f: -1 }, { x: a.x, y: a.y, f: a.f }); return t + 1; };
/** 틈의 끝(t)에서 변 i 위의 점까지 갈라 두 고리로 나눈다. edge: 새 변의 종류 (아직 찢기지 않은 가상의 선은 9) @param {Ring} ring @returns {[Ring, Ring]} */
export const part = (ring, t, { i, x, y }, edge = 1) => {
  const n = ring.length, a = ring[t], one = [{ x: a.x, y: a.y, f: edge }, { x, y, f: ring[i].f }], two = [{ x, y, f: edge === 9 ? 9 : -edge }];
  for (let k = (i + 1) % n; k !== t; k = (k + 1) % n) one.push(ring[k]);
  for (let k = t; ; k = (k + 1) % n) { two.push(ring[k]); if (k === i) break; }
  return [one, two];
};

/** 종이 결의 잡음: 찢긴 종이 셰이더(js/theme/crayon.js의 TORN)와 같은 셈이다 @param {Uint8Array} grit */
export const fibre = (grit) => {
  const at = (x, y) => grit[((y & 127) * 128 + (x & 127)) * 4] / 255;
  const grain = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  const bundle = (x, y) => { const h = grain(x, y), t = Math.min(1, Math.max(0, (h - .36) / .28)); return (h + t * t * (3 - 2 * t)) / 2 - .5; };
  /** 찢긴 끝이 곧은 선에서 벗어나는 만큼(px) */
  const front = (x, y) => { y *= .86; let s = 5.6 * (grain(x / 150, y / 150) - .5); for (const [k, w, o] of [[4.2, 71, 9], [3, 33, 21], [2.1, 15.3, 40], [1.6, 7.1, 63], [1.3, 3.3, 80]]) s += k * bundle(x / w + o, y / w + o); return s; };
  return { grain, front };
};

const STEP = 1.7, NEAR = 9; // 한 번에 찢기는 길이, 지나온 것으로 치는 거리
/** 찢는 중인 틈. 끝은 손가락이 지나간 길을 따라가되, 종이가 버티다 한꺼번에 뜯기고 결을 따라 조금씩 샌다 */
export class Crack {
  /** @param {Ring} ring @param {{ i: number, x: number, y: number, tip?: boolean }} from @param {number[]} head 처음 나아갈 쪽 @param {ReturnType<typeof fibre>} noise */
  constructor(ring, from, head, noise) {
    this.ring = ring.slice(); this.t = enter(this.ring, from); this.noise = noise; this.x = from.x; this.y = from.y; const l = Math.hypot(head[0], head[1]) || 1; this.hx = head[0] / l; this.hy = head[1] / l; this.long = 0; this.slip = false; const a = ring[from.i], b = ring[(from.i + 1) % ring.length]; this.edge = from.tip ? null : [b.x - a.x, b.y - a.y]; // 시작한 변. 첫걸음은 반드시 종이 안으로 딛는다
    this.trail = /** @type {number[][]} */ ([]); this.done = /** @type {[Ring, Ring] | null} */ (null);
  }
  get tip() { return this.ring[this.t]; }
  pull(x, y) { const l = this.trail.at(-1); if (!l || Math.hypot(l[0] - x, l[1] - y) > 3) this.trail.push([x, y]); }
  /** 손이 당긴 만큼 찢는다. 움직였는지를 돌려준다. rest: 손을 뗐으니 버티지 않는다 */
  run(most = 90, rest = false) {
    let moved = false;
    for (; most > 0 && !this.done && this.trail.length; most--) {
      const [gx, gy] = this.trail[0], last = this.trail.length === 1, far = Math.hypot(gx - this.x, gy - this.y);
      if (!last && far < NEAR) { this.trail.shift(); continue; }
      if (last && far < (this.slip ? 4 : 7 + 9 * this.noise.grain(this.x / 9, this.y / 9)) * (rest ? .5 : 1)) { this.slip = false; break; }
      this.slip = moved = true; this.step(gx, gy);
    }
    return moved;
  }
  step(gx, gy) {
    const off = Math.atan2(turn(this.hx, this.hy, gx - this.x, gy - this.y), this.hx * (gx - this.x) + this.hy * (gy - this.y)), a = Math.max(-.24, Math.min(.24, off * .4)) + (this.noise.grain(this.x / 26 + 5, this.y / 26) - .5) * .13, c = Math.cos(a), s = Math.sin(a);
    [this.hx, this.hy] = [this.hx * c - this.hy * s, this.hx * s + this.hy * c]; this.x += this.hx * STEP; this.y += this.hy * STEP; this.long += STEP;
    const k = this.noise.front(this.x, this.y) * Math.min(1, this.long / 14), p = this.tip; let x = this.x - this.hy * k, y = this.y + this.hx * k;
    if (this.edge) { const [ex, ey] = this.edge, l = Math.hypot(ex, ey); if (turn(ex, ey, x - p.x, y - p.y) < l * .3) { x = p.x + this.hx * STEP * .3 - ey / l * STEP; y = p.y + this.hy * STEP * .3 + ex / l * STEP; this.x = x; this.y = y; } this.edge = null; }
    const out = leave(this.ring, p.x, p.y, x, y); if (out) { this.done = part(this.ring, this.t, out); return; }
    // 거의 다 찢겨 실낱만 남으면 끊어진다
    const over = leave(this.ring, p.x, p.y, x + this.hx * 5, y + this.hy * 5); if (over && this.long > 12) { this.done = part(this.ring, this.t, over); return; }
    if (Math.hypot(x - p.x, y - p.y) > .4) this.t = extend(this.ring, this.t, x, y);
  }
  /** 지금 찢겨 나가는 두 쪽. 틈의 끝에서 나아가는 쪽으로 곧게 그은 선에서 나눈다 @returns {{ sides: [Ring, Ring], to: { x: number, y: number } } | null} */
  halves() { const p = this.tip, to = leave(this.ring, p.x, p.y, p.x + this.hx * 1e4, p.y + this.hy * 1e4); return to && { sides: part(this.ring, this.t, to, 9), to }; }
}
