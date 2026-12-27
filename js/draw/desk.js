// 책상 위의 종이를 그린다. 종이의 결, 왁스가 묻는 셈, 찢긴 가장자리의 섬유는 크레용 테마의 것을 그대로 쓴다 (js/theme/crayon*.js).
// 종이 한 장(sheet)은 왁스 그림 한 장이고, 조각(piece)은 그 종이의 한 구역이다. 조각마다 가장자리까지의 거리를 적은 그림(field)을 두어 찢긴 끝과 그림자를 셈한다.
// 조각은 납작한 그림이 아니라 잘게 나눈 그물이다: 찢는 동안 벌어지고 들리며, 떨어지면 휘어서 내려앉는다
import { breath, compile, GLSL } from '../theme/theme.js';
import { KM, strokes, sink } from '../theme/crayon-draw.js';
import { field as SHEET, TORN, grit } from '../theme/crayon.js';

const REACH = 32, GRID = 36, SIZE = 20; // 거리를 적는 폭(px), 그물의 칸 수, 획의 토막 하나에 드는 수
const FULL = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., 0, 1); }`;
// 변마다 네모를 깔아 가장 가까운 변까지의 거리를 적는다 (가까운 것이 깊이 검사에서 이긴다). 틈의 두 변은 겹쳐 있으므로 제 쪽의 변이 이긴다
const EDGE = [`#version 300 es
layout(location=0) in vec2 a; layout(location=1) in float f; layout(location=2) in vec2 b; uniform vec4 box; uniform vec2 band; out vec2 p; flat out vec4 e; flat out float kind;
void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., d = normalize(b - a + 1e-6), n = vec2(-d.y, d.x); p = (k.x < 0. ? a : b) + (d * k.x + n * k.y) * band.y; e = vec4(a, b); kind = f; gl_Position = vec4((p - box.xy) / box.zw * 2. - 1., 0, f > 8. ? 2. : 1.); if (f > 8.) gl_Position = vec4(2, 2, 2, 1); }`, `#version 300 es
precision highp float; in vec2 p; flat in vec4 e; flat in float kind; uniform vec2 band; out vec4 o;
void main() { vec2 d = e.zw - e.xy, r = p - e.xy; float t = clamp(dot(r, d) / max(dot(d, d), 1e-6), 0., 1.), far = length(r - d * t); if (far > band.y || far < band.x) discard; gl_FragDepth = far / 40. + (d.x * r.y - d.y * r.x < 0. ? .0005 : 0.); o = vec4(far, kind == 0. ? .1 : kind, 0, 1); }`];
const FILL = [`#version 300 es
layout(location=0) in vec2 a; uniform vec4 box; void main() { gl_Position = vec4((a - box.xy) / box.zw * 2. - 1., 0, 1); }`, `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(1); }`];
// 아직 찢기지 않은 앞쪽은 두 쪽이 이어져 있다. 두 쪽을 조금씩 넓혀 겹치고 가장자리의 그늘을 지워, 이음매가 보이지 않게 한다
const FLIP = `#version 300 es
precision highp float; out vec4 o; void main() { o = vec4(-1, 1, 1, 1); }`;
const SEAM = [`#version 300 es
uniform vec4 box, line; out vec2 p; void main() { vec2 k = vec2(gl_VertexID & 1, gl_VertexID >> 1), d = normalize(line.zw - line.xy + 1e-6), n = vec2(-d.y, d.x); p = vec2(k.y * 2. - 1.) * 5.; p = vec2(p.y, 0); vec2 q = mix(line.xy, line.zw, k.x) + n * p.x; gl_Position = vec4((q - box.xy) / box.zw * 2. - 1., 0, 1); }`, `#version 300 es
precision highp float; in vec2 p; out vec4 o; void main() { o = vec4(abs(p.x) - 5., 0, 0, 1); }`];
const FUSE = `#version 300 es
precision highp float; uniform sampler2D low, top; uniform float rub, deep16; out vec4 o;${KM}
void main() { ivec2 q = ivec2(gl_FragCoord.xy); vec4 a = texelFetch(low, q, 0), b = texelFetch(top, q, 0); if (rub > .5) { o = a * (1. - b.a); return; }
  vec4 c = b + a * (1. - b.a); if (deep16 < .5 || c.a < .001) { o = c; return; } o = vec4(c.rgb / c.a, 1) * (1. - exp(-3.5 * (bulk(a.a) * (1. - .75 * b.a) + bulk(b.a)))); }`; // 위 획이 지나가며 깎은 아래층의 두께까지 한 층으로 합친다 (crayon-draw.js의 WAX와 같은 셈)
const COPY = `#version 300 es
precision highp float; uniform sampler2D from; out vec4 o; void main() { o = texelFetch(from, ivec2(gl_FragCoord.xy), 0); }`;

// 조각의 그물. q: 종이 위의 자리. 찢는 동안에는 틈의 끝을 중심으로 두 쪽이 벌어지고, 들린 쪽은 끝에서 멀수록 높이 뜬다
const PLACE = `uniform vec2 pos, piv, tip, head, tilt, res; uniform vec4 box, curl; uniform float ang, high, spread, lift, side; uniform vec3 cam;
vec2 spin(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
vec3 place(vec2 q) {
  float z = high; if (side != 0.) { vec2 v = q - tip; float a = atan(head.x * v.y - head.y * v.x, dot(head, v)); a += a * side < -1.5708 ? 6.28319 * side : 0.; float t = clamp(a * side / 3.14159, 0., 1.35), r = length(v); t = t * t * (3. - 2. * min(t, 1.)); q = tip + spin(v, -side * spread * t); z += lift * t * (1. - exp(-r / 110.)) * 58.; }
  vec2 m = spin(q - piv, ang); z += dot(m, tilt) + curl.z * pow(dot(m, curl.xy) + curl.w, 2.); return vec3(pos + m, max(z, 0.)); }
vec4 seat(vec3 w) { vec2 c = res * .5 / cam.x - cam.yz; return vec4(((c + (w.xy - c) * (1. + w.z / 1500.) + cam.yz) * cam.x / res * 2. - 1.) * vec2(1, -1), 0, 1); }`;
const NET = `#version 300 es
precision highp float; layout(location=0) in vec2 uv; ${PLACE} uniform float shade; out vec2 q; out float z; out vec2 slope;
void main() { q = box.xy + box.zw * uv; vec3 w = place(q), x = place(q + vec2(4, 0)) - w, y = place(q + vec2(0, 4)) - w; float d = x.x * y.y - x.y * y.x; d = abs(d) < 1. ? 16. : d; slope = vec2(x.z * y.y - y.z * x.y, y.z * x.x - x.z * y.x) / d; z = w.z; gl_Position = seat(shade > 0. ? vec3(w.xy + vec2(.42, .78) * (w.z * shade + 1.3), 0.) : w); }`;
// 그림자: 높이 뜬 곳일수록 멀리, 흐리게 진다
const DUSK = `#version 300 es
precision highp float; in vec2 q; in float z; in vec2 slope; uniform sampler2D dist; uniform vec4 zone; uniform float dark, ajar; out vec4 o;
void main() { float soft = min(2.4 + z * .42, 30.), d = texture(dist, (q - zone.xy) / zone.zw).r; o = vec4(0, 0, 0, dark * mix(1., smoothstep(0., 5., z), ajar) * smoothstep(soft, -soft, d) / (1. + z * .012)); }`;
const PAPER = `${GLSL}uniform vec3 paper; uniform float px; ${SHEET}${TORN}
${KM}
in vec2 q; in float z; in vec2 slope; out vec4 o; uniform sampler2D dist, low, top; uniform vec4 zone; uniform vec2 page, slide; uniform float live, rub, deep16, fade;
vec4 wax(vec2 u) { vec4 a = textureLod(low, u, 0.); if (live < .5) return a; vec4 b = textureLod(top, u, 0.); return rub > .5 ? a * (1. - b.a) : b + a * (1. - b.a); }
float tall(vec2 u) { float a = bulk(textureLod(low, u, 0.).a); if (live < .5) return a; float t = textureLod(top, u, 0.).a; return rub > .5 ? a * (1. - t) : a * (1. - .75 * t) + bulk(t); }
float far(vec2 p) { return textureLod(dist, (p - zone.xy) / zone.zw, 0.).r; }
void main() {
  vec2 e = textureLod(dist, (q - zone.xy) / zone.zw, 0.).rg; float b = e.x; if (b > 22.) discard; vec2 s = q + slide; float day = step(.5, dot(paper, vec3(.3, .59, .11)));
  vec3 c = sheetOf(s); vec2 u = q / page, one = 1. / vec2(textureSize(low, 0)); vec4 w = wax(u);
  if (w.a > .002) { vec3 k = w.rgb / w.a; if (deep16 > .5) k = seen(k); vec2 up = vec2(tall(u + vec2(one.x, 0)) - tall(u - vec2(one.x, 0)), tall(u + vec2(0, one.y)) - tall(u - vec2(0, one.y))); c = mix(c, clamp(k + clamp(dot(up, vec2(.7)) * .045, -.06, .06), 0., 1.), min(w.a, 1.)); }
  float a = smoothstep(.5 / px, -.5 / px, b);
  if (abs(e.y) > .3 && b > -20.) { // 찢긴 변. 겉과 속이 서로 다른 데서 끊긴다: 한쪽에는 속살이 남고, 맞은편은 겉만 얇게 남아 둘을 맞추면 꼭 들어맞는다
    vec2 n = vec2(far(q + vec2(1.5, 0)) - far(q - vec2(1.5, 0)), far(q + vec2(0, 1.5)) - far(q - vec2(0, 1.5))); n = dot(n, n) > .01 ? normalize(n) : vec2(0, 1);
    float turns = clamp((grain(s / 83. + 17.) - .5) * 7. + (grain(s / 19. + 55.) - .5) * .8, -1., 1.) * sign(e.y), wide = bareOf(s) * 1.45 * turns, w1 = max(wide, 1.3), hair = bristle(s, n), d = b - w1 - hair + .7, k = b + bundle(s / 2.3 + 5.) * .7, ply = b - w1 * .55 + 1.6 * bundle(s / 5. + 71.);
    vec3 core = mix(mix(paper, vec3(.93, .91, .87), .46), vec3(.955, .952, .941), day) * (1. + mix(.2, .07, day) * pulp(s)) * mix(mix(1.14, 1.04, day), 1., smoothstep(-.4, .4, ply)) * (1. - .1 * smoothstep(1.2, 0., abs(ply)));
    core *= 1. - .2 * smoothstep(2.6, 0., k) * step(0., k) * min(1., w1 / 4.); // 들린 겉이 드리운 그늘
    c = mix(c * (1. + mix(.16, .035, day) * smoothstep(-1.8, -.2, k) * smoothstep(.4, -.2, k)), core, smoothstep(-.35, .35, k));
    float thin = clamp(-wide / 6., 0., 1.) * smoothstep(wide, 0., b); // 속이 떨어져 나가 겉만 남은 자리: 얇아서 비치고 가장자리가 말린다
    c *= 1. - .07 * thin * smoothstep(-.2, -3., b); a = smoothstep(.55, -.75, d) * (1. - .16 * thin) * mix(1., .9, smoothstep(-1.6, 0., d) * min(1., w1 / 3.));
  } else if (e.y > .05) c *= 1. - .1 * smoothstep(-1.6, 0., b);
  c *= 1. + clamp(dot(slope, vec2(.5, .86)) * .55, -.3, .1); if (a < .004) discard; o = vec4(c, 1) * a * fade;
}`;
// 책상: 나뭇결이 은은한 판. 종이 아래에는 남은 종이 묶음의 가장자리가 보인다
const DESK = `${GLSL}uniform vec3 paper, desk; uniform float px; ${SHEET}${TORN}
 uniform vec2 res, page; uniform vec3 cam; uniform vec4 home; out vec4 o;
float box1(vec2 p, vec2 h, float r) { vec2 k = abs(p) - h + r; return length(max(k, 0.)) + min(max(k.x, k.y), 0.) - r; }
void main() {
  vec2 p = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / cam.x - cam.yz, v = gl_FragCoord.xy / res; float ring = p.y / 17. + 5. * grain(p / vec2(420., 90.)) + 1.2 * grain(p / vec2(130., 14.)), streak = grain(vec2(p.x / 90., p.y / 1.3)) * .6 + grain(vec2(p.x / 34. + 9., p.y / .7)) * .4;
  vec3 c = desk * (1. + .075 * (sin(ring * 2.6) * .5) * (.4 + grain(p / 60.)) + .11 * (streak - .5) - .16 * smoothstep(.72, .95, streak) * grain(p / vec2(50., 6.))); c *= 1.07 - .3 * length((v - vec2(.32, .8)) * vec2(.8, .7));
  vec2 m = p - home.xy, h = page * .5; if (home.z > .5) {
    float d = box1(m - vec2(5., 9.), h, 2.); c *= 1. - .34 * smoothstep(17., -13., d); c *= 1. - .3 * smoothstep(4., -1., box1(m - vec2(3.2, 5.), h, 1.));
    for (float i = 4.; i > 0.; i--) { float e = box1(m - vec2(.5 * sin(i * 9.), i * 1.15), h, .6); c = mix(c, paper * (.9 - .05 * i + .05 * grain(p / 3. + i * 7.)), smoothstep(.5, -.5, e * px)); }
  }
  o = vec4(c, 1);
}`;

/** 셰이더 전부. 일꾼(js/warm.js)이 먼저 번역해 두게 따로 내준다 */
export const shaders = { vertex: FULL, frags: { stroke: strokes.stroke, edge: EDGE, fill: FILL, flip: FLIP, seam: SEAM, fuse: FUSE, copy: COPY, dusk: [NET, DUSK], sheet: [NET, PAPER], desk: DESK } };

/** @typedef {{ w: number, rub: boolean, body: number[], pts: number[][], clip: import('./tear.js').Ring }} Stroke */
/** @typedef {{ id: number, paper: number[], slide: number[], strokes: Stroke[], wax: any }} Sheet */

/** @param {{ canvas: HTMLCanvasElement, size: number[], work: (which: number) => Promise<{ size: number, data: Uint8Array }> }} from size: 종이의 크기 (px) */
export const open = async ({ canvas, size: [PW, PH], work }) => {
  const gl = /** @type {any} */ (canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true })); if (!gl) throw new Error('WebGL2 없음'); // 달라진 자리만 다시 그리므로 앞 장면을 남겨 둔다
  const deep = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); if (!deep) throw new Error('16비트 그림 없음');
  const maps = Promise.all([work(0), work(1)]); maps.catch(() => {});
  const prog = await compile(gl, shaders.vertex, shaders.frags);
  const [land, worn] = await maps; await breath();

  // 종이 1px에 담을 점의 수. 크게 볼수록 촘촘하게, 그러나 기억할 자리가 넘치지 않게
  const most = innerWidth * innerHeight < 5e5 ? 1.4e6 : 3.2e6, px = Math.max(1, Math.min(devicePixelRatio || 1, 2, Math.sqrt(most / PW / PH))), W = Math.round(PW * px), H = Math.round(PH * px);
  const texture = (w, h, inner, format, type, data = null, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, wrap); return t; };
  gl.activeTexture(gl.TEXTURE0);
  const still = (size, data) => texture(size, size, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data, gl.REPEAT), tiles = /** @type {any} */ ({ land: still(land.size, land.data) }); await breath(); tiles.worn = still(worn.size, worn.data); await breath(); Object.assign(tiles, { grit: still(128, grit()) }); const none = texture(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const buffer = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
  const layer = () => { const t = texture(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), f = buffer(t); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f }; };
  const mask = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, mask); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, W, H);
  const top = layer(), mixed = layer();

  let now = /** @type {any} */ (null), unit = 0;
  const use = (name) => { now = prog[name]; unit = 0; gl.useProgram(now.p); };
  const u = (name, ...v) => { const a = now.at[name]; if (a) gl['uniform' + v.length + 'f'](a[0], ...v); };
  const tex = (name, t) => { const a = now.at[name]; if (!a) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(a[0], unit++); gl.activeTexture(gl.TEXTURE0); };
  const quad = () => { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };

  // 획의 토막들
  const pen = gl.createVertexArray(), ink = gl.createBuffer(); let room = 0; gl.bindVertexArray(pen); gl.bindBuffer(gl.ARRAY_BUFFER, ink);
  for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, SIZE * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  // 고리의 꼭짓점: 변마다 네모 하나 (a, 종류, 다음 꼭짓점)
  const rim = gl.createVertexArray(), fan = gl.createVertexArray(), dots = gl.createBuffer(); let dotRoom = 0;
  gl.bindVertexArray(rim); gl.bindBuffer(gl.ARRAY_BUFFER, dots); for (const [i, n, at] of [[0, 2, 0], [1, 1, 8], [2, 2, 12]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 12, at); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(fan); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
  const net = gl.createVertexArray(); { gl.bindVertexArray(net); const v = [], n = []; for (let y = 0; y <= GRID; y++) for (let x = 0; x <= GRID; x++) { v.push(x / GRID, y / GRID); if (x < GRID && y < GRID) { const o = y * (GRID + 1) + x; n.push(o, o + 1, o + GRID + 1, o + 1, o + GRID + 2, o + GRID + 1); } }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(n), gl.STATIC_DRAW); gl.bindVertexArray(null); }
  /** 고리들을 올린다. 돌려주는 것은 [처음, 개수]들. 고리마다 첫 꼭짓점을 끝에 한 번 더 적는다 */
  const load = (rings) => {
    const n = rings.reduce((s, r) => s + r.length + 1, 0), d = new Float32Array(n * 3), at = /** @type {[number, number][]} */ ([]); let o = 0;
    for (const r of rings) { at.push([o / 3, r.length]); for (let i = 0; i <= r.length; i++) { const p = r[i === r.length ? 0 : i]; d[o++] = p.x; d[o++] = p.y; d[o++] = p.f; } }
    gl.bindBuffer(gl.ARRAY_BUFFER, dots); if (n > dotRoom) { dotRoom = n * 2; gl.bufferData(gl.ARRAY_BUFFER, dotRoom * 12, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); return at;
  };
  /** 멀리서 볼 거리는 성긴 변으로 재도 된다. 남길 꼭짓점은 자리로 고른다: 틈의 두 변이 같은 점을 남겨야 서로 겹친다 */
  const coarse = (ring) => { const out = ring.filter((p, i) => p.f !== ring[i ? i - 1 : ring.length - 1].f || !p.f || !((Math.round(p.x * 50) * 7 + Math.round(p.y * 50) * 13) % 5)); return out.length > 2 ? out : ring; };
  /** 지금 스텐실에 고리의 안쪽을 1로 적는다 (변이 겹치거나 꼬여도 된다) */
  const cover = (box, [from, n]) => {
    use('fill'); u('box', ...box); gl.bindVertexArray(fan); gl.colorMask(false, false, false, false); gl.disable(gl.DEPTH_TEST); gl.enable(gl.STENCIL_TEST); gl.stencilMask(1); gl.stencilFunc(gl.ALWAYS, 0, 1); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT);
    gl.drawArrays(gl.TRIANGLE_FAN, from, n); gl.colorMask(true, true, true, true); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); gl.stencilFunc(gl.EQUAL, 1, 1);
  };
  const shapes = /** @type {{ t: any, f: any, w: number, h: number, on: boolean }[]} */ ([]); // 거리 그림의 묶음: 크기가 맞으면 다시 쓴다
  const claim = (w, h) => { let s = shapes.find((s) => !s.on && s.w === w && s.h === h); if (!s) { const t = texture(w, h, gl.RG16F, gl.RG, gl.HALF_FLOAT), f = buffer(t), d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, d); s = /** @type {any} */ ({ t, f, w, h, d, on: false }); shapes.push(s); } s.on = true; return s; };
  /** 조각의 가장자리까지의 거리를 그린다. seam: 아직 붙어 있는 선 [x, y, x, y] @param {import('./tear.js').Ring} ring @param {number[] | null} seam @param {any} [old] 다시 쓸 그림 */
  const outline = (ring, box, seam = null, old = null, fine = px) => {
    const up = (v) => Math.ceil(v * fine / 64) * 64, w = up(box[2]), h = up(box[3]), zone = [box[0], box[1], w / fine, h / fine]; let s = old; if (s && (s.w !== w || s.h !== h)) { s.on = false; s = null; } s ||= claim(w, h);
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.viewport(0, 0, w, h); gl.clearColor(REACH, 0, 0, 0); gl.clearDepth(1); gl.clearStencil(0); gl.stencilMask(255); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.disable(gl.BLEND);
    const big = coarse(ring), at = load([ring, big]); use('edge'); u('box', ...zone); gl.bindVertexArray(rim); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
    for (const [k, near, far] of [[0, 0, 6], [1, 5, seam ? 22 : REACH]]) { u('band', near, far); const [from, n] = at[k]; for (const [i, c, o] of [[0, 2, 0], [1, 1, 8], [2, 2, 12]]) gl.vertexAttribPointer(i, c, gl.FLOAT, false, 12, from * 12 + o); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    cover(zone, at[0]); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); use('flip'); quad(); gl.disable(gl.STENCIL_TEST); // 안쪽의 거리는 음수로
    if (seam) { const [a, b, c, d] = seam, l = Math.hypot(c - a, d - b) || 1, k = 5 / l; if (l > 14) { use('seam'); u('box', ...zone); u('line', a + (c - a) * k, b + (d - b) * k, c - (c - a) * k, d - (d - b) * k); gl.colorMask(true, false, false, false); gl.blendEquation(gl.MIN); quad(); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); gl.colorMask(false, true, false, false); quad(); gl.colorMask(true, true, true, true); } }
    gl.disable(gl.BLEND); return Object.assign(s, { zone });
  };

  // ---- 긋기 ----
  /** 점들을 토막으로. 이웃 토막과는 꺾인 자리의 한가운데 선에서 나눈다 (crayon-draw.js의 Pad.stroke와 같다). from부터 to까지의 토막만 @param {Stroke} s */
  const cut = (s, from, to) => {
    const { pts } = s, d = new Float32Array((to - from) * SIZE), dir = (i) => { const a = pts[i], b = pts[i + 1]; if (!a || !b) return null; const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1e-3; return [x / l, y / l]; }; let o = 0;
    for (let i = from; i < to; i++) { const a = pts[i], b = pts[i + 1], e = dir(i), p = dir(i - 1), q = dir(i + 1); d.set([a[0], a[1], b[0], b[1], p ? p[0] + e[0] : 0, p ? p[1] + e[1] : 0, q ? q[0] + e[0] : 0, q ? q[1] + e[1] : 0, a[3], 1e6, s.w, sink(b[2]), ...s.body, s.body[0] * 311 + s.w * 7 + (s.rub ? 2000 : 0), -1, 1], o); o += SIZE; }
    return d;
  };
  const area = (s, from, to) => { const m = s.w + 4, b = [1e9, 1e9, -1e9, -1e9]; for (let i = from; i <= to; i++) { const [x, y] = s.pts[i]; b[0] = Math.min(b[0], x - m); b[1] = Math.min(b[1], y - m); b[2] = Math.max(b[2], x + m); b[3] = Math.max(b[3], y + m); } const x = Math.max(0, Math.floor(b[0] * px)), y = Math.max(0, Math.floor(b[1] * px)); return [x, y, Math.max(0, Math.min(W, Math.ceil(b[2] * px)) - x), Math.max(0, Math.min(H, Math.ceil(b[3] * px)) - y)]; };
  /** 긋는 중인 획의 새 토막을 위층에 묻힌다 @param {Sheet} sheet @param {Stroke} s @param {any} [under] 아래층 */
  const lay = (sheet, s, from, to, under = sheet.wax) => {
    if (to <= from) return; const d = cut(s, from, to); gl.bindBuffer(gl.ARRAY_BUFFER, ink); if (d.length > room) { room = d.length * 2; gl.bufferData(gl.ARRAY_BUFFER, room * 4, gl.DYNAMIC_DRAW); } gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, top.f); gl.viewport(0, 0, W, H); use('stroke'); tex('land', tiles.land); tex('low', under ? under.t : none); tex('worn', tiles.worn);
    u('view', W, H); u('off', 0, 0); u('px', px); u('zoom', 1); u('up', -1); u('now', 0); u('step1', 1 / px); u('many', px < 1.5 ? 8 : 4); u('sharp', 0); u('deep16', 1); u('second', under ? 1 : 0); u('slide', ...sheet.slide);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(pen); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from); gl.disable(gl.BLEND);
  };
  const wipe = (/** @type {number[]} */ [x, y, w, h]) => { gl.bindFramebuffer(gl.FRAMEBUFFER, top.f); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); };
  /** 다 그은 획을 종이에 합친다. 그 조각 안에만 묻는다: 다른 조각은 같은 그림의 다른 구역을 쓴다 @param {Sheet} sheet @param {Stroke} s */
  const keep = (sheet, s, wax = sheet.wax) => {
    if (s.pts.length < 2) return; const at = area(s, 0, s.pts.length - 1); if (!at[2] || !at[3]) return; gl.disable(gl.BLEND); gl.enable(gl.SCISSOR_TEST); gl.scissor(at[0], at[1], at[2], at[3]); gl.viewport(0, 0, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mixed.f); use('fuse'); tex('low', wax.t); tex('top', top.t); u('rub', s.rub ? 1 : 0); u('deep16', 1); quad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, wax.f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, mask); gl.clearStencil(0); gl.stencilMask(255); gl.clear(gl.STENCIL_BUFFER_BIT); cover([0, 0, PW, PH], load([s.clip])[0]); use('copy'); tex('from', mixed.t); quad(); gl.disable(gl.STENCIL_TEST); gl.disable(gl.SCISSOR_TEST); wipe(at);
  };
  /** @param {Sheet} sheet */
  const wet = (sheet) => { sheet.wax ||= layer(); };
  /** 종이의 획을 처음부터 다시 긋는다 (되돌리기, 저장한 그림 열기). 조금씩 나눠 하고, 다 될 때까지는 앞 그림을 둔다 @param {Sheet} sheet @param {() => Promise<any>} breathe */
  const redo = async (sheet, breathe) => {
    const list = sheet.strokes.slice(), fresh = list.length ? layer() : null; let from = performance.now(), cost = 0;
    for (const s of list) { lay(sheet, s, 0, s.pts.length - 1, fresh); keep(sheet, s, fresh); cost += s.pts.length; if (cost > 700 || performance.now() - from > 8) { await breathe(); cost = 0; from = performance.now(); } }
    drop(sheet); sheet.wax = fresh;
  };
  /** @param {Sheet} sheet */
  const drop = (sheet) => { if (!sheet.wax) return; gl.deleteTexture(sheet.wax.t); gl.deleteFramebuffer(sheet.wax.f); sheet.wax = null; };

  // ---- 화면 ----
  let res = [1, 1], cam = [1, 0, 0]; // cam: 확대, 옮김 (책상의 가운데가 0, 0)
  const resize = (w, h, dots, shift) => { if (canvas.width !== w) canvas.width = w; if (canvas.height !== h) canvas.height = h; res = [w, h]; cam = [dots, shift[0], shift[1]]; };
  /** 조각 하나. p: { sheet, field, box, x, y, piv, a, z, tilt, curl, side, tip, head, spread, lift, live, rub, fade } */
  const setup = (p) => { u('res', ...res); u('cam', ...cam); u('zone', ...p.field.zone); u('box', ...p.box); u('pos', p.x, p.y); u('piv', ...p.piv); u('ang', p.a); u('high', p.z); u('tilt', ...p.tilt); u('curl', ...p.curl); u('side', p.side || 0); u('tip', ...(p.tip || [0, 0])); u('head', ...(p.head || [1, 0])); u('spread', p.spread || 0); u('lift', p.lift || 0); gl.bindVertexArray(net); };
  const mesh = () => gl.drawElements(gl.TRIANGLES, GRID * GRID * 6, gl.UNSIGNED_SHORT, 0);
  const calm = { t: null, f: null, w: 0, h: 0, key: '' }; // 움직이는 조각 아래의, 움직이지 않는 것들을 그려 둔 그림
  /** 화면을 그린다. area: 다시 그릴 자리 [왼쪽, 위, 오른쪽, 아래] (책상의 px). 없으면 전부. rest: 움직이지 않는 조각이 아래부터 몇 개인지와 그 모습의 이름. 같은 이름이면 그려 둔 것을 옮겨 붙이기만 한다 @param {any[]} pieces 아래부터 @param {{ desk: number[], paper: number[] }} look @param {number[] | null} area @param {[number, string] | null} rest */
  const paint = (pieces, look, area = null, rest = null) => {
    if (rest) {
      if (calm.w !== res[0] || calm.h !== res[1]) { if (calm.t) { gl.deleteTexture(calm.t); gl.deleteFramebuffer(calm.f); } calm.t = texture(res[0], res[1], gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); calm.f = buffer(calm.t); [calm.w, calm.h] = res; calm.key = ''; }
      if (calm.key !== rest[1]) { calm.key = rest[1]; draw(calm.f, pieces.slice(0, rest[0]), look, null, false); }
    }
    draw(null, rest ? pieces.slice(rest[0]) : pieces, look, area, !!rest);
  };
  const draw = (to, pieces, look, area, copied) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.viewport(0, 0, res[0], res[1]); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    if (area) { const [x0, y0, x1, y1] = [area[0] + cam[1], area[1] + cam[2], area[2] + cam[1], area[3] + cam[2]].map((v) => v * cam[0]), x = Math.max(0, Math.floor(x0)), y = Math.max(0, Math.floor(res[1] - y1)); gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, Math.max(0, Math.min(res[0], Math.ceil(x1)) - x), Math.max(0, Math.min(res[1], Math.ceil(res[1] - y0)) - y)); } else gl.disable(gl.SCISSOR_TEST);
    if (copied) { use('copy'); tex('from', calm.t); quad(); }
    else { use('desk'); tex('land', tiles.land); tex('worn', tiles.worn); tex('grit', tiles.grit); u('paper', ...look.paper); u('desk', ...look.desk); u('px', cam[0]); u('res', ...res); u('cam', ...cam); u('page', PW, PH); u('home', 0, 0, 1, 0); quad(); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const p of pieces) {
      if (!p.flat) { use('dusk'); tex('dist', p.field.t); setup(p); for (const [far, dark] of p.ajar === false ? [[1, .4]] : [[1, .3], [.35, .2]]) { u('shade', far); u('dark', dark * (p.fade ?? 1)); u('ajar', p.ajar ? 1 : 0); /* 찢는 중에 들린 쪽: 아직 붙어 있는 데에는 그림자가 없다 */ mesh(); } } // 넓은 그림자와, 닿은 자리의 짙은 그림자
      use('sheet'); tex('dist', p.field.t); tex('low', p.sheet.wax ? p.sheet.wax.t : none); tex('top', p.live ? top.t : none); tex('land', tiles.land); tex('worn', tiles.worn); tex('grit', tiles.grit); setup(p); u('shade', 0); u('live', p.live ? 1 : 0); u('rub', p.rub ? 1 : 0); u('deep16', 1); u('px', cam[0]); u('page', PW, PH); u('slide', ...p.sheet.slide); u('paper', ...p.sheet.paper); u('fade', p.fade ?? 1); mesh();
    }
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null);
  };
  const rested = () => { if (calm.t) { gl.deleteTexture(calm.t); gl.deleteFramebuffer(calm.f); Object.assign(calm, { t: null, f: null, w: 0, h: 0, key: '' }); } }; // 움직임이 끝나면 화면만 한 그림을 쥐고 있지 않는다
  const giveBack = (field) => { field.on = false; const idle = shapes.filter((s) => !s.on); for (const s of idle.slice(0, Math.max(0, idle.length - 4))) { shapes.splice(shapes.indexOf(s), 1); gl.deleteTexture(s.t); gl.deleteFramebuffer(s.f); gl.deleteRenderbuffer(/** @type {any} */ (s).d); } };
  return { px, resize, rested, paint, outline, giveBack, lay, keep, wet, redo, drop, wipe };
};
