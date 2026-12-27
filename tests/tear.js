// 종이를 찢는 셈(js/draw/tear.js)을 브라우저 없이 본다: bun tests/tear.js
// 어떻게 찢어도 넓이의 합은 그대로이고, 종이의 모든 점은 꼭 한 조각에만 들어야 한다
import { page, weigh, inside, leave, nearest, fibre, Crack } from '../js/draw/tear.js';
import { grit } from '../js/theme/crayon.js';
const noise = fibre(grit()), W = 400, H = 520; let bad = 0, made = 0, looped = 0;
const say = (ok, what) => { if (!ok) { bad++; console.log('틀림: ' + what); } };
const dice = (s) => () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return (s >>> 0) / 4294967296; };
/** 한 조각을 길을 따라 찢는다 */
const rip = (ring, pts) => { // 종이가 없는 쪽으로 당기면 그대로다
  const from = nearest(ring, pts[0][0], pts[0][1], [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]]); if (!from) return { ring, done: null }; const c = new Crack(ring, from, [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]], noise);
  for (const p of pts) { c.pull(p[0], p[1]); c.run(); const h = !c.done && c.halves(); if (h) { const all = weigh(c.ring).area, sum = h.sides.reduce((s, r) => s + weigh(r).area, 0); say(Math.abs(all - sum) < .5, `찢는 중 넓이 ${all} → ${sum}`); } }
  for (let i = 0; i < 40 && !c.done; i++) c.run(400, true);
  return c;
};
const whole = (rings, name) => {
  const sum = rings.reduce((s, r) => s + weigh(r).area, 0); say(Math.abs(sum - W * H) < 1, `${name}: 넓이의 합 ${sum.toFixed(1)}`);
  for (let y = 3.37; y < H; y += 13.1) for (let x = 3.71; x < W; x += 13.3) { const n = rings.filter((r) => inside(r, x, y)).length; if (n !== 1) return say(false, `${name}: (${x.toFixed(1)}, ${y.toFixed(1)})이 조각 ${n}개에 듦`); }
};
{ const c = rip(page(W, H), [[-5, 200], [100, 210], [250, 260], [420, 240]]); say(!!c.done, '가로로 다 찢김'); whole(c.done, '가로'); say(c.done.every((r) => weigh(r).area > 5e4), '가로로 찢은 두 쪽이 다 큼'); }
{ const c = rip(page(W, H), [[200, -4], [200, 120], [230, 200]]); say(!c.done, '가운데서 멈추면 붙어 있음'); say(Math.abs(weigh(c.ring).area - W * H) < 1, '틈은 넓이가 없음');
  const d = rip(c.ring, [[c.tip.x, c.tip.y], [250, 330], [260, 530]]); say(!!d.done, '틈에서 이어 찢음'); whole(d.done, '이어 찢기'); }
{ const c = rip(page(W, H), [[-3, 100], [120, 110], [260, 180], [260, 320], [130, 330], [110, 180], [130, 60]]); say(!!c.done, '고리를 그리면 구멍이 남'); whole(c.done, '구멍'); }
say(leave(page(10, 10), 5, 5, 50, 5)?.i === 1, '오른쪽 변으로 나감');
for (let seed = 1; seed <= 60; seed++) { // 아무렇게나 거듭 찢는다
  const rnd = dice(seed * 7919); let rings = [page(W, H)];
  for (let k = 0; k < 9; k++) {
    const at = Math.floor(rnd() * rings.length), ring = rings[at], b = ring[Math.floor(rnd() * ring.length)], pts = [[b.x, b.y]]; let a = rnd() * 6.3;
    for (let i = 0; i < 12; i++) { a += (rnd() - .5) * 2.4; const p = pts.at(-1); pts.push([p[0] + Math.cos(a) * 60, p[1] + Math.sin(a) * 60]); }
    const c = rip(ring, pts); rings.splice(at, 1, ...(c.done || [c.ring])); made += c.done ? 1 : 0; looped += c.done && c.done.some((r) => r.every((p) => p.f)) ? 1 : 0;
  }
  whole(rings, '마구 찢기 ' + seed);
}
say(made > 200 && looped > 5, `두루 찢어 봄 (${made}번 떨어짐, 구멍 ${looped}번)`);
console.log(bad ? `문제 ${bad}개` : `찢기 모두 통과 (${made}번 떨어짐, 구멍 ${looped}번)`); process.exit(bad ? 1 : 0);
