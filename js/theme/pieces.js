// 판을 테마의 재질로 그린다. 추상, 모던 테마가 함께 쓴다 (Skin의 board).
// 브라우저는 판의 숫자와 표시만 그리고(theme.css의 '판의 조각'), 칸·조각·선·동그라미는 SVG에서 자리와 색만 읽어 여기서 한 번에 그린다.
// 그래서 숫자는 늘 맨 위에 또렷하고, 그 밑의 것은 그림자와 두께와 움직임을 마음대로 가질 수 있다. 색은 CSS의 fill과 stroke 그대로라 tests/contrast.js가 그대로 잰다.
// 차례: 그림자(가장 짙은 것 하나만) → 그 밑에 칸과 판 → 그 위에 조각들 → 맨 위에 브라우저가 그린 글.
import { GLSL, clamp, oklab, spring } from './theme.js';

/** 쓰임. 셰이더의 K.y */
export const ROLE = { SLAB: 0, WELL: 1, BLOCK: 2, REGION: 3, TILE: 4, BEAD: 5, TUBE: 6, PIPE: 7, SHEET: 8, PICK: 9, MOVER: 10, PUCK: 11, FLAT: 12 };
const { SLAB, WELL, BLOCK, REGION, TILE, BEAD, TUBE, PIPE, SHEET, PICK, MOVER, PUCK, FLAT } = ROLE;
const FORM = { BOX: 0, JOINED: 1, TUBE: 2, PIPE: 3, COOKIE: 4 }, SIZE = 20, CELL = 10;
const DEFS = Object.entries(ROLE).map(([k, v]) => `const float ${k} = ${v}.;`).join(' ');

const VERTEX = (pop) => GLSL + `${DEFS}
layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; layout(location = 2) in vec4 c; layout(location = 3) in vec4 e; layout(location = 4) in vec4 f;
uniform vec2 view; uniform vec3 mat; uniform float up, px, clock, shade1, calm1; // mat: 판의 단위 하나의 화소 수, 판이 시작하는 자리
flat out vec4 R, C, E, F; flat out vec4 K; out vec2 at; // R: 가운데와 반폭(화소), C: 색, E: 테두리, F: 모양마다 다른 값, K: 둥글기, 쓰임, 모양, 나이(ms)
float pop(float t) { ${pop} }
void main() {
  float form = mod(b.y, 8.), role = floor(b.y / 8.), age = clock - b.z, s = 1.; vec4 q = vec4(a.xy * mat.x + mat.yz, a.zw * mat.x);
  C = c; E = vec4(e.rgb, e.a * mat.x); F = f; K = vec4(b.x * mat.x, role, form, age);
  float m = shade1 > .5 ? px * 26. : form == 1. ? 0. : role == SLAB ? px * 44. : 1.5 * px; vec2 lo, hi;
  if (form == 2.) { // 선: 양 끝과 이웃한 점
    R = vec4(a.xy * mat.x + mat.yz, a.zw * mat.x + mat.yz); F = f * mat.x + mat.yzyz; lo = min(R.xy, R.zw) - K.x; hi = max(R.xy, R.zw) + K.x;
  } else {
    if (role > 1. && role != PICK) s = calm1 > .5 ? 1. : pop(age);
    if (b.w >= 0.) { float k = clamp((clock - b.w) / 150., 0., 1.); s *= 1. - k * k * .5; C.a *= 1. - k; E.a *= 1. - k; }
    R = vec4(q.xy + q.zw * .5, q.zw * .5 * s); K.x *= s; if (form == 1.) F.y *= mat.x; else if (form == 3.) F.z *= mat.x;
    lo = R.xy - R.zw; hi = R.xy + R.zw;
  }
  at = mix(lo - m, hi + m, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(at.x / view.x * 2. - 1., (1. - at.y / view.y * 2.) * up, 0, 1);
}`;
const FRAGMENT = (SCENE, look) => SCENE + `${DEFS}
flat in vec4 R, C, E, F, K; uniform float shade1, clock, halo, hotOn, night; uniform vec2 mouse; uniform int taps; uniform vec3 card, ink, focus, drop, grid;
float seg(vec2 p, vec2 a, vec2 b) { vec2 v = b - a, w = p - a; return length(w - v * clamp(dot(w, v) / max(dot(v, v), 1e-4), 0., 1.)); }
bool has(float bit) { return mod(floor(F.x / bit + .001), 2.) > .5; }
float corner(vec2 q, float r) { q += r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
float ends = 1.; // 0이면 관의 잘린 끝을 없는 셈 친다: 이웃한 칸의 관과 빛이 이어진다
/** 가장자리까지의 거리(화소). 안쪽이 0보다 작다 */
float geo(vec2 p0) {
  if (K.z == 2.) return seg(p0, R.xy, R.zw) - K.x;
  vec2 p = p0 - R.xy;
  if (K.z == 1.) { // 이어지는 칸: 같은 무리의 이웃 쪽은 틈 없이 잇고, 안으로 꺾인 구석도 둥글린다. 이웃: 위 1, 오른쪽 2, 아래 4, 왼쪽 8, 그 사이 구석 16·32·64·128 (오른쪽 위부터)
    bool h = has(p.x > 0. ? 2. : 8.), v = has(p.y > 0. ? 4. : 1.), dd = has(p.x > 0. ? (p.y > 0. ? 32. : 16.) : (p.y > 0. ? 64. : 128.)); vec2 q = abs(p), e = R.zw - F.y;
    if (shade1 > .5) return corner(q - vec2(h ? R.z : e.x, v ? R.w : e.y), h && v ? 0. : K.x);
    if (h && v) { if (dd) return -R.z; vec2 k = e + F.y - q; return -(length(max(k, 0.)) + min(max(k.x, k.y), 0.) - F.y); }
    return h ? q.y - e.y : v ? q.x - e.x : corner(q - e, K.x);
  }
  if (K.z == 3.) { // 관: 가운데에서 뻗은 팔들 (F.x: 어느 쪽인지, F.y: 돌아간 각도, F.z: 반굵기)
    float s = sin(-F.y), c = cos(F.y), d = 1e5; p = mat2(c, s, -s, c) * p;
    for (int i = 0; i < 4; i++) if (has(exp2(float(i)))) { vec2 g = i == 0 ? vec2(0, -1) : i == 1 ? vec2(1, 0) : i == 2 ? vec2(0, 1) : vec2(-1, 0); d = min(d, max(seg(p, vec2(0), g * R.z * (2. - ends)) - F.z, (dot(p, g) - R.z) * ends - (1. - ends) * 1e4)); }
    return d;
  }
  if (K.z == 4.) { // 물결진 동그라미 (F.x: 골의 수, F.y: 깊이, F.z: 돌아간 각도)
    float l = length(p), t = atan(p.x, -p.y) * F.x + F.z, r = R.z * (1. - F.y + F.y * cos(t)), k = R.z * F.y * F.x * sin(t) / max(l, 1.); return (l - r) / sqrt(1. + k * k);
  }
  return corner(abs(p) - R.zw, min(K.x, min(R.z, R.w)));
}
vec2 N = vec2(0); float D2 = 0.; // N: 가장 가까운 가장자리 쪽, D2: look의 fall()만큼 옮긴 자리의 거리 (그림자)
/** 같은 무리의 칸 사이 이음매: 1이면 선 위 */
float seam(float wide) { if (K.z != 1.) return 0.; vec2 q = at - R.xy, k = R.zw - abs(q); return max(has(q.x > 0. ? 2. : 8.) ? clamp(wide + .5 - k.x, 0., 1.) : 0., has(q.y > 0. ? 4. : 1.) ? clamp(wide + .5 - k.y, 0., 1.) : 0.); }
/** 칠한 칸의 이음매. 몇 칸인지 셀 수 있게 또렷하다 (CSS의 .gline.on과 같은 색) */
vec3 joint(vec3 c) { return F.w > 0. ? mix(c, F.w > 1.5 && night > .5 ? ink : card, .42 * seam(.6 * px)) : c; }
/** 어두운 화면의 칸 테두리: 짙은 색끼리는 밝기만으로 칸이 갈리지 않는다 */
vec3 fence(vec3 c, float d) { return mix(c, grid, night * clamp(d + px + .5, 0., 1.)); }
/** 테두리: 가장자리 안쪽 E.a 화소 */
float rim(float d) { return E.a > 0. ? clamp(d + E.a + .5, 0., 1.) : 0.; }
${look}
void main() {
  // geo는 여기서만 부른다: 부르는 자리마다 통째로 펼쳐지고 상수 횟수의 반복도 펼쳐져 번역이 몇 초씩 걸린다. 그래서 횟수(taps, 늘 6)를 밖에서 받는다
  float d = 0., mean = 0.;
  for (int i = shade1 > .5 ? 5 : 0; i < taps; i++) {
    ends = i == 0 || i == 5 ? 1. : 0.; vec2 s = i == 1 ? vec2(.75, 0) : i == 2 ? vec2(-.75, 0) : i == 3 ? vec2(0, .75) : i == 4 ? vec2(0, -.75) : vec2(0);
    float v = geo(at + (i == 5 ? -fall() : s)); if (i == 0) d = v; else if (i == 5) D2 = v; else { N += s * v; mean += v * .25; }
  }
  if (shade1 > .5) { o = shadow(); return; }
  N = normalize(N + 1e-5); float cover = clamp(.5 - d, 0., 1.);
  if (cover <= 0.) { if (K.y == SLAB) { o = outer(d); return; } discard; }
  if (K.z == 2.) { float s = d + K.x; if ((E.x != 0. && seg(at, F.xy, R.xy) < s + E.x) || (E.y != 0. && seg(at, R.zw, F.zw) < s + E.y)) discard; } // 꺾인 자리는 가까운 토막이 그린다. 똑같이 가까우면 E가 정한 한쪽만 그린다 (둘 다 안 그리면 빗금이 남는다). 이웃이 없으면 E가 0이다. F와 R이 같은지로 보면 안 된다: 따로 셈한 값이라 휴대폰에서는 끝자리가 달라 선의 둥근 끝이 잘린다
  if (K.z == 3.) d = mean;
  vec4 c = paint(d); o = c * cover; if (K.y == SLAB) { vec4 u = outer(d); o += u * (1. - o.a); }
}`;

/** @param {{ pop: string, look: string, ring: number, r: Record<string, number>, gap: Record<string, number>, forms?: Record<string, number[]>, round: number, puck?: number, values?: () => any }} look
 *  pop: 놓일 때의 크기 (GLSL, t는 밀리초), look: vec2 fall() (그림자가 떨어지는 거리), vec4 paint(float d), vec4 shadow(), vec4 outer(float d)를 적은 GLSL. geo는 부르지 말고 N과 D2를 쓴다, ring: 판 둘레의 너비(px), round: 판의 둥글기(px),
 *  r·gap: 쓰임이나 클래스마다의 둥글기와 칸 가장자리에서 들여 그리는 너비(판의 단위), forms: 물결진 모양으로 그릴 클래스 [골의 수, 깊이] */
export const pieces = (look) => ({
  frag: (SCENE) => ({ bit: [VERTEX(look.pop), FRAGMENT(SCENE, look.look)] }),
  /** @param {{ gl: any, rgb: (css: string) => number[], calm: () => boolean }} how */
  start({ gl, rgb, calm }) {
    const vao = gl.createVertexArray(), buffer = gl.createBuffer(); let room = 0;
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    const from = performance.now(), clock = () => performance.now() - from;
    let svg = /** @type {any} */ (null), dirty = true, until = 0, moving = false, counts = [0, 0, 0], mouse = [-1e4, -1e4], over = '', hot = 0, hotTo = 0;
    let looks = new Map(), memo = new WeakMap(), alive = new Map(), dead = /** @type {any[]} */ ([]); // alive: 자리마다 지금 있는 조각 [색, 태어난 때, 값들]
    const pick = { on: false, s: [0, 0, 0, 0].map(() => spring(0, 0, .02)), tint: [0, 0, 0, 1], edge: [0, 0, 0, 0] };

    /** 'rgb(…)', 'oklab(…)' → [r, g, b, a] */
    const parse = (v) => {
      if (v === 'none') return [0, 0, 0, 0];
      const mixed = oklab(v); if (mixed) return mixed;
      const alpha = /[/,]\s*([\d.]+)\)$/.exec(v), srgb = /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/.exec(v), a = v.includes('/') || v.startsWith('rgba') ? +(alpha || [0, 1])[1] : 1;
      return srgb ? [+srgb[1], +srgb[2], +srgb[3], a] : [...rgb(a < 1 ? v.replace(/\s*[/,]\s*[\d.]+\)$/, ')').replace('rgba', 'rgb') : v), a];
    };
    /** 요소의 색. 같은 클래스와 같은 style이면 한 번만 읽는다 */
    const styleOf = (el, name) => {
      const g = el.parentNode, key = name + '|' + (g === svg ? '' : g.getAttribute('class')) + '|' + (el.getAttribute('style') || '').replace(/stroke-width[^;]*;?/, ''); let v = looks.get(key);
      if (!v) { const s = getComputedStyle(el); v = { fill: parse(s.fill), stroke: parse(s.stroke), wide: parseFloat(s.strokeWidth) || 0 }; looks.set(key, v); }
      return v;
    };
    const num = (el, k) => +el.getAttribute(k) || 0;
    const inset = (what, role) => look.gap[what] ?? look.gap[role] ?? 0, bend = (what, role) => look.r[what] ?? look.r[role] ?? 0;

    /** 요소 하나 → 조각들 { role, form, at: [x, y, w, h], r, tint, edge, more, group, name } */
    const read = (el) => {
      const cls = el.getAttribute('class') || '', g = el.parentNode, own = g === svg ? '' : g.getAttribute('class') || '', key = cls + '|' + own + '|' + (el.getAttribute('d') || '').length; const old = memo.get(el);
      if (old && old.key === key) return old.list;
      const list = /** @type {any[]} */ ([]), put = (v) => list.push(v), has = (k) => (' ' + cls + ' ').includes(' ' + k + ' '), first = cls.split(' ')[0], tag = el.tagName;
      const box = () => [num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height')], none = [0, 0, 0, 0];
      const cell = (role, what, at = box(), s = styleOf(el, cls)) => { // 칸 하나
        const i = inset(what, role), form = look.forms?.[what];
        put({ role, form: form ? FORM.COOKIE : FORM.BOX, at: [at[0] + i, at[1] + i, at[2] - 2 * i, at[3] - 2 * i], r: bend(what, role), tint: s.fill, edge: s.stroke[3] && role !== WELL ? [...s.stroke.slice(0, 3), s.wide] : none, more: form ? [form[0], form[1], form[2] || 0, 0] : none, name: what });
      };
      const joined = (role, what) => { const s = styleOf(el, cls); put({ role, form: FORM.JOINED, at: box(), r: bend(what, role), tint: s.fill, edge: s.stroke[3] ? [...s.stroke.slice(0, 3), s.wide] : none, more: [0, inset(what, role), 0, what === 'kblack' ? 2 : what === 'ncell' || what === 'tpcell' || what === 'lcell' ? 1 : 0], group: what + s.fill.join(), name: what }); };
      const round = (role, what) => { const s0 = styleOf(el, cls), dotted = first === 'island' && has('err'), s = dotted ? { ...s0, stroke: none } : s0, r = num(el, 'r') + (s.stroke[3] ? s.wide / 2 : 0), form = dotted ? null : look.forms?.[what]; /* 틀린 섬의 점선 테두리는 브라우저가 그린다 */ put({ role, form: form ? FORM.COOKIE : FORM.BOX, at: [num(el, 'cx') - r, num(el, 'cy') - r, 2 * r, 2 * r], r, tint: s.fill, edge: s.stroke[3] ? [...s.stroke.slice(0, 3), s.wide] : none, more: [...(form ? [form[0], form[1], form[2] || 0] : [0, 0, 0]), what.startsWith('pearl') ? 1 : 0] /* 1: 위에 글자가 없다 */, name: what }); };
      const line = (role, what, runs) => { // 이어진 선: 토막마다 앞뒤 점을 알려 주어 꺾인 자리가 매끈하다
        const s = styleOf(el, cls), segs = runs.flatMap((pt) => pt.slice(1).map((p, i) => [pt[i], p])), ends = new Map(), id = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2);
        segs.forEach((g2, i) => g2.forEach((p, k) => { const l = ends.get(id(p)); if (l) l.push([i, k]); else ends.set(id(p), [[i, k]]); }));
        const other = (i, k) => { const p = segs[i][k], n = (ends.get(id(p)) || []).find(([j]) => j !== i); return n ? [segs[n[0]][1 - n[1]], n[0] < i ? .02 : -.02] : [p, 0]; };
        segs.forEach(([p, q], i) => { const [a, ta] = other(i, 0), [b, tb] = other(i, 1); put({ role, form: FORM.TUBE, at: [...p, ...q], r: s.wide / 2, tint: s.stroke, edge: [ta, tb, 0, 0], more: [...a, ...b], name: what }); });
      };
      const pathOf = () => { // M, L, H, V만 쓰는 선
        const runs = /** @type {number[][][]} */ ([]);
        for (const [, k, rest] of (el.getAttribute('d') || '').matchAll(/([MLHV])([^MLHV]*)/g)) { const n = rest.trim().split(/[\s,]+/).map(Number), run = runs[runs.length - 1], last = run && run[run.length - 1]; if (k === 'M') runs.push([n]); else run.push(k === 'H' ? [n[0], last[1]] : k === 'V' ? [last[0], n[0]] : n); }
        return runs;
      };
      switch (first) {
        case 'cell': has('jig') ? joined(REGION, 'jig') : cell(WELL, has('boxed') ? 'boxed' : 'cell'); if (has('sel')) list[0].pick = true; break;
        case 'bin': case 'seen': cell(has('v0') ? WELL : TILE, first + ' ' + cls.split(' ')[1]); if (list[0].role === TILE) list.unshift({ ...list[0], role: WELL, form: FORM.BOX, r: bend(first + ' v0', WELL), tint: null, edge: none }); break;
        case 'hcell': case 'tpcell': case 'lcell': has('off') || has('on') ? joined(BLOCK, first) : cell(WELL, 'cell'); break;
        case 'ncell': case 'pcell': if (has('on')) joined(BLOCK, first); else { const [x, y, w, h] = box(); for (let r = 0; r < h - 1; r += CELL) for (let c = 0; c < w - 1; c += CELL) cell(WELL, first === 'pcell' ? 'pcell' : 'cell', [x + c, y + r, CELL, CELL]); } break;
        case 'tcell': case 'ccell': cell(WELL, first); break;
        case 'kgrid': cell(WELL, 'kgrid', box(), styleOf(svg.querySelector('.kbed'), 'kbed')); break;
        case 'kblack': case 'twall': case 'cwall': case 'sblock': joined(BLOCK, first); break;
        case 'qcell': joined(REGION, first); break;
        case 'piece': if (!has('drag')) { const s = styleOf(el, cls); put({ role: SHEET, form: FORM.BOX, at: box(), r: bend('piece', SHEET), tint: s.fill, edge: s.stroke[3] ? [...s.stroke.slice(0, 3), s.wide] : none, more: none, name: 'piece' }); } break;
        case 'end': case 'island': case 'pearl': case 'mend': case 'send': case 'psrc': round(BEAD, first === 'pearl' ? cls.split(' ').slice(0, 2).join(' ') : first); break;
        case 'pjoint': if (has('end')) round(BEAD, 'pjoint'); break;
        case 'mendhalo': case 'dot': round(FLAT, first); break;
        case 'path': case 'spath': line(TUBE, first, tag === 'polyline' ? [(el.getAttribute('points') || '').split(' ').map((p) => p.split(',').map(Number))] : pathOf()); break;
        case 'mline': case 'kwall': case 'link': line(TUBE, first, pathOf()); break;
        case 'kexit': cell(FLAT, 'kexit'); break;
        case 'mhalo': case 'kgoal': line(FLAT, first, pathOf()); break;
        case 'bridge': case 'qwall': case 'nfive': line(first === 'bridge' ? TUBE : FLAT, first, [[[num(el, 'x1'), num(el, 'y1')], [num(el, 'x2'), num(el, 'y2')]]]); break;
        case 'pipe': { const runs = pathOf(), [x, y] = runs[0][0], s = styleOf(el, cls), arms = runs.reduce((m, [, [a, b]]) => m | (b < y ? 1 : a > x ? 2 : b > y ? 4 : 8), 0); put({ role: PIPE, form: FORM.PIPE, at: [x - CELL / 2, y - CELL / 2, CELL, CELL], r: 0, tint: s.stroke, edge: none, more: [arms, 0, s.wide / 2, 0], name: 'pipe', turns: true }); break; }
        case 'cpiece': case 'crown': if (look.puck) { const m = /translate\(([\d.-]+)[ ,]+([\d.-]+)/.exec(el.getAttribute('transform') || ''), r = look.puck; if (m) put({ role: PUCK, form: FORM.BOX, at: [+m[1] - r, +m[2] - r + (first === 'crown' ? .2 : 0), 2 * r, 2 * r], r, tint: null, edge: none, more: none, name: 'puck' }); } break;
        default: if ((own === 'kpiece' || own.startsWith('kpiece ')) && !has('ksel')) cell(MOVER, 'kpiece', [num(el, 'x') - .4, num(el, 'y') - .4, num(el, 'width') + .8, num(el, 'height') + .8]); else if (own.startsWith('tblock') && tag === 'rect') cell(MOVER, 'tblock', [0, 0, CELL, CELL]);
      }
      memo.set(el, { key, list }); return list;
    };

    /** SVG에서 모든 조각을 모아 그래픽 쪽에 넘긴다 */
    const collect = (opts) => {
      const now = clock(), base = svg.getScreenCTM(), all = [], cells = new Map(), next = new Map(), picks = [], where = new Map(); moving = false;
      if (!base) return;
      for (const el of svg.querySelectorAll('rect, circle, path, line, polyline')) {
        const g = el.parentNode; let shift = null;
        const list = read(el); if (!list.length) continue;
        if (g !== svg) { // 움직이는 묶음: 지금 있는 자리와 돌아간 각도
          shift = where.get(g); if (!shift) { const m = g.getScreenCTM(); shift = { x: (m.e - base.e) / base.a, y: (m.f - base.f) / base.a, m, turn: Math.atan2(m.b, m.a) }; where.set(g, shift); }
        }
        for (const p of list) {
          let q = p; if (shift) { moving = true; q = p.role === PIPE ? { ...p, more: [p.more[0], shift.turn, p.more[2], 0] } : shift.turn || p.name === 'pjoint' ? p : { ...p, at: [p.at[0] + shift.x, p.at[1] + shift.y, p.at[2], p.at[3]] }; }
          if (p.group || p.pick) cells.set(Math.round(p.at[0] / CELL * 2) + ',' + Math.round(p.at[1] / CELL * 2), p.pick ? '*' : p.group);
          if (p.pick) { picks.push(p); q = { ...q, tint: opts.card }; }
          all.push(q);
        }
      }
      const wells = [], tops = [], write = (to, p, born, died) => to.push(...p.at, p.r, p.role * 8 + p.form, born, died, ...(p.tint || opts.card), ...p.edge, ...p.more);
      const AROUND = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8], [1, -1, 16], [1, 1, 32], [-1, 1, 64], [-1, -1, 128]], late = -1e5;
      for (const p of all) {
        if (p.group) { const x = Math.round(p.at[0] / CELL * 2), y = Math.round(p.at[1] / CELL * 2); let mask = 0; for (const [dx, dy, bit] of AROUND) { const g = cells.get((x + 2 * dx) + ',' + (y + 2 * dy)); if (g === p.group || (g === '*' && p.role === REGION)) mask |= bit; } p.more[0] = mask; }
        if (p.role === WELL || p.role === REGION) { write(p.role === WELL ? wells : tops, p, late, -1); continue; }
        if (p.role === TUBE || p.role === PIPE || p.role === FLAT || p.role === MOVER) { write(tops, p, late, -1); continue; }
        const key = p.role + p.name + p.at.map((v) => v.toFixed(1)), tone = (p.tint || []).join(), old = alive.get(key), born = old && old[0] === tone ? old[1] : fresh ? late : now;
        next.set(key, [tone, born, p]); write(tops, p, born, -1);
      }
      if (!fresh && !calm()) for (const [key, [, , p]] of alive) if (!next.has(key)) dead.push([now, p]);
      dead = dead.filter(([t]) => now - t < 150); const gone = []; for (const [t, p] of dead) write(gone, p, late, t);
      alive = next; if ([...next.values()].some(([, t]) => t === now) || dead.length) until = Math.max(until, now + 520);
      // 고른 칸: 표지가 앞 칸에서 새 칸으로 미끄러져 간다
      if (picks.length === 1) { const p = picks[0]; pick.tint = p.tint; p.at.forEach((v, i) => { const s = pick.s[i]; s.to = v; if (!pick.on || fresh || calm()) { s.x = v; s.v = 0; } }); pick.r = p.r; }
      pick.on = picks.length === 1; const chosen = []; if (pick.on) write(chosen, { at: pick.s.map((s) => s.x), r: pick.r, role: PICK, form: FORM.BOX, tint: pick.tint, edge: [...opts.main, .5], more: [0, 0, 0, 0] }, late, -1);
      const { left, top, width, height } = opts.box, ring = clamp(Math.min(left, innerWidth - left - width) - 5, 0, look.ring), k = base.a, slab = []; write(slab, { at: [(left - ring - base.e) / k, (top - ring - base.f) / k, (width + 2 * ring) / k, (height + 2 * ring) / k], r: look.round / k, role: SLAB, form: FORM.BOX, tint: opts.card, edge: [0, 0, 0, 0], more: [0, 0, 0, 0] }, late, -1);
      // 고른 칸의 표지는 구역 색보다 위, 조각보다 아래에 있다
      const n = tops.findIndex((_, i) => i % SIZE === 5 && Math.floor(tops[i] / 8) !== REGION), cut = n < 0 ? tops.length : n - 5, data = new Float32Array([...slab, ...wells, ...tops.slice(0, cut), ...chosen, ...gone, ...tops.slice(cut)]);
      counts = [1, wells.length / SIZE, data.length / SIZE - 1 - wells.length / SIZE];
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer); if (data.byteLength > room) { room = data.byteLength * 2; gl.bufferData(gl.ARRAY_BUFFER, room, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      fresh = false; dirty = false;
    };
    let fresh = true;
    return {
      /** 판이 바뀌었다. 조각이 미끄러지는 동안(CSS transition)에는 장면마다 다시 잰다 */
      changed() { dirty = true; until = Math.max(until, clock() + 480); },
      /** 색이 바뀌었다 */
      forget() { looks = new Map(); memo = new WeakMap(); alive = new Map(); fresh = dirty = true; },
      /** 마우스가 판 위에 있다. 다시 그려야 하면 참 */
      hover(x, y, inside) { const want = inside ? 1 : 0, key = inside ? x + ',' + y : ''; if (key === over && want === hotTo) return false; over = key; hotTo = want; if (inside) mouse = [x, y]; return true; },
      /** 한 박자. 아직 움직이면 참 */
      step(dt) {
        if (!svg) return false;
        let on = clock() < until; for (const s of pick.s) if (s.step(dt, 520, 38)) on = dirty = true;
        const v = hot + (hotTo - hot) * Math.min(1, dt / 60); if (Math.abs(v - hotTo) > .01) { hot = v; on = true; } else hot = hotTo;
        return on || hot !== hotTo;
      },
      /** @param {any} next 지금 판 (없으면 null) @param {(name: string, values: any, many: number[]) => void} draw @param {any} opts @returns {boolean} 그렸는지 */
      draw(next, draw, opts) {
        if (next !== svg) { svg = next; fresh = dirty = true; alive = new Map(); dead = []; pick.on = false; }
        if (!svg) return false;
        const { dpr } = opts; opts.box = svg.getBoundingClientRect(); if (!opts.box.width) return false;
        if (dirty || (moving && clock() < until) || dead.length) collect(opts);
        const m = svg.getScreenCTM(); if (!m || !counts[2] && !counts[1]) return false;
        const values = { mat: [m.a * dpr, m.e * dpr, m.f * dpr], clock: clock(), calm1: calm() ? 1 : 0, mouse: mouse.map((v) => v * dpr), hotOn: hot, taps: 6, grid: opts.grid, halo: svg.matches(':focus-visible') ? 1 : 0, ...look.values?.() };
        const many = (first, n, shade1) => { if (!n) return; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let i = 0; i < 5; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, first * SIZE * 4 + i * 16); draw('bit', { ...values, shade1 }, [4, n]); gl.bindVertexArray(null); };
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.MAX); many(1 + counts[1], counts[2], 1); // 그림자는 겹쳐도 더 짙어지지 않는다
        gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); many(1, counts[1], 0); many(0, 1, 0); // 그림자 밑에 칸, 그 밑에 판
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); many(1 + counts[1], counts[2], 0);
        return true;
      },
      off() { gl.deleteBuffer(buffer); gl.deleteVertexArray(vao); },
    };
  },
});
/** 놓이며 튀는 크기 (GLSL): from에서 시작해 튀었다가 제 크기로. wave: 튀는 빠르기, fade: 잦아드는 빠르기 */
export const bounce = (from, wave, fade) => `if (t > 600.) return 1.; t *= .001; return 1. - ${(1 - from).toFixed(2)} * exp(-t * ${fade.toFixed(1)}) * cos(t * ${wave.toFixed(1)});`;
export { clamp };
