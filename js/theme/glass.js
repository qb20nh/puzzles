// 유리 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 크롬 157부터 되는 HTML-in-Canvas로 화면의 내용(목록, 판)을
// 캔버스에 그리고, 떠 있는 막대·단추·창 자리마다 뒤가 휘어 보이는 유리를 그 위에 그린다. 막대와 창의 글자는 캔버스 위의 진짜 요소 그대로다.
// 애플 휴먼 인터페이스 지침의 Materials와 Motion을 따른다: 유리는 조작하는 것에만, 색은 주된 단추 하나에만 넣는다.
// 무엇도 갑자기 나타나거나 사라지지 않는다: 화면은 밀려 오가고, 창은 누른 단추에서 자라나고, 판은 앞 모습에서 녹아들며 바뀐다.
// 그동안에도 조작은 바로 듣는다 (진짜 요소는 이미 새 자리에 있고, 그림만 따라간다).
// 배포한 사이트에서는 js/app/이 한 파일로 묶이므로 여기서 그쪽 모듈을 부르지 않는다

const GLSL = '#version 300 es\nprecision highp float;';
const VERT = GLSL + `
uniform vec4 box; uniform vec2 view; uniform float up; out vec2 at; // box: 그릴 자리(화소, 위에서부터)
void main() { at = box.xy + box.zw * vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(at.x / view.x * 2. - 1., (1. - at.y / view.y * 2.) * up, 0, 1); }`;
// 유리 뒤의 장면: 은은한 색 바탕 위에 내용. 화면을 옮기는 동안에는 앞 화면(prev)과 새 화면(page)이 함께 있다
const SCENE = GLSL + `
in vec2 at; out vec4 o;
uniform vec2 view; uniform sampler2D page, prev; uniform vec4 go; uniform vec3 paper, hue[3]; uniform float tint, px;
vec4 one(sampler2D s, vec2 p) { return p.x < 0. || p.x > view.x ? vec4(0) : texture(s, p / view); }
vec4 shaded(vec4 c, float d) { float s = .16 * exp(-d / (px * 26.)) * min(1., 4. * (1. - go.z)) * min(1., 6. * go.z); return c * (1. - s) + vec4(0, 0, 0, s); } // 위에 있는 화면이 아래 화면에 드리우는 그림자
vec4 content(vec2 p) { // go: 새 화면이 밀린 만큼, 앞 화면이 밀린 만큼, 새 화면이 나타난 정도, 0 녹아듦·1 새 화면이 덮음·2 앞 화면이 걷힘
  if (go.z >= 1.) return texture(page, p / view);
  vec4 a = one(page, p - vec2(go.x, 0)), b = one(prev, p - vec2(go.y, 0));
  if (go.w < .2) return mix(b, a, go.z);
  if (go.w < .5) return b * (1. - smoothstep(0., .42, go.z)) + a * smoothstep(.22, 1., go.z); // 화면을 통째로 바꿀 때는 둘이 겹쳐 비치지 않게, 앞 화면이 먼저 물러난다
  float d = p.x - (go.w < 1.5 ? go.x : go.y), k = smoothstep(-px, px, d);
  return go.w < 1.5 ? mix(shaded(b, max(-d, 0.)), a, k) : mix(shaded(a, max(-d, 0.)), b, k);
}
vec3 field(vec2 p) {
  vec2 q = p / view; float k = view.x / view.y; vec3 c = paper;
  c = mix(c, hue[0], tint * smoothstep(.75, 0., length((q - vec2(.05, .08)) * vec2(min(k, 1.), 1))));
  c = mix(c, hue[1], tint * smoothstep(.8, 0., length((q - vec2(1., .45)) * vec2(min(k, 1.), 1))));
  return mix(c, hue[2], tint * smoothstep(.75, 0., length((q - vec2(.2, 1.)) * vec2(min(k, 1.), 1))));
}
vec3 scene(vec2 p) { vec4 t = content(p); return t.rgb + field(p) * (1. - t.a); }`;
const SHAPE = `
const vec3 Y = vec3(.2126, .7152, .0722);
// 둥근 네모까지의 거리. 큰 판과 아이콘은 모서리가 이어지듯 휜다 (원보다 조금 더 네모난 곡선)
float box1(vec2 p, vec4 b, float r, float soft) { vec2 q = abs(p - b.xy - b.zw * .5) - b.zw * .5 + r, m = max(q, 0.); float n = mix(2., 2.6, soft); return pow(pow(m.x, n) + pow(m.y, n), 1. / n) + min(max(q.x, q.y), 0.) - r; }`;
const FRAG = {
  flat: SCENE + 'void main() { o = content(at); }', // 지금 보이는 내용을 그대로 떠 둔다 (다음 바뀜의 앞 모습)
  // 화면에 내보내기. 16비트로 섞은 색을 8비트로 줄일 때 띠가 지지 않게 시공간 블루 노이즈로 반 단계 안쪽만 흔든다 (이미 8비트에 딱 맞는 색은 그대로다)
  show: GLSL + `in vec2 at; out vec4 o; uniform vec2 view; uniform sampler2D from, noise; uniform float beat;
    float n(ivec2 p, int c) { p += ivec2(11, 19) * c; return texelFetch(noise, ivec2(p.x & 31, (p.y & 31) + 32 * (int(beat) & 15)), 0).r * 255. / 256.; }
    void main() { ivec2 p = ivec2(at); o = vec4(texelFetch(from, ivec2(gl_FragCoord.xy), 0).rgb + (vec3(n(p, 0), n(p, 1), n(p, 2)) - .498) / 255., 1); }`,
  dark: GLSL + 'in vec2 at; out vec4 o; uniform float dim; void main() { o = vec4(0, 0, 0, dim + at.x * 0.); }',
  // 작게 줄이기 (네 곳을 이웃과 함께 읽어 고르게)
  small: SCENE + `uniform float step1; void main() { vec4 s = vec4(0); for (int i = 0; i < 4; i++) s += content(at + (vec2(i & 1, i >> 1) - .5) * step1 * .5); s /= 4.; o = vec4(s.rgb + field(at) * (1. - s.a), 1); }`,
  blur: GLSL + `in vec2 at; out vec4 o; uniform vec2 view, dir; uniform sampler2D from;
    void main() { vec2 q = at / view; vec3 s = texture(from, q).rgb * .227; s += (texture(from, q + dir * 1.385).rgb + texture(from, q - dir * 1.385).rgb) * .316; s += (texture(from, q + dir * 3.231).rgb + texture(from, q - dir * 3.231).rgb) * .0703; o = vec4(s, 1); }`,
  // 내용. 떠 있는 막대 쪽으로 갈수록 흐려진다 (edge: 위아래 막대의 높이, fade: 그 세기)
  page: SCENE + `uniform sampler2D soft; uniform vec2 edge, fade;
    void main() {
      float a = max(edge.x > 0. ? smoothstep(edge.x * 1.25, edge.x * .55, at.y) * fade.x : 0., edge.y > 0. ? smoothstep(edge.y * 1.25, edge.y * .4, view.y - at.y) * .7 * fade.y : 0.);
      vec3 c = scene(at); if (a > 0.) c = mix(c, mix(texture(soft, at / view).rgb, paper, .72), a);
      o = vec4(c, 1);
    }`,
  // 유리 한 장. 가장자리가 볼록한 두께를 가진 유리로 보고 빛이 꺾이는 대로(스넬의 법칙) 뒤의 장면을 옮겨 읽는다
  glass: SCENE + SHAPE + `uniform sampler2D soft, softer; uniform vec4 rect, accent, glow; uniform vec3 card, ink, label; uniform vec2 light; uniform float r, on, deep, plate, shift, milk, fill, lo, hi, disp;
    float sd(vec2 p) { return box1(p, rect, r, deep); }
    vec3 behind(vec2 p, float sharp) { vec3 c = mix(texture(soft, p / view).rgb, texture(softer, p / view).rgb, max(deep, plate)); return sharp > 0. ? mix(c, scene(p), sharp) : c; }
    void main() {
      float d = sd(at);
      vec3 back = texture(softer, at / view).rgb; float busy = abs(dot(texture(soft, at / view).rgb - back, Y)); // 뒤가 글자처럼 복잡하면 그림자를 짙게
      float shade = ((.07 + .08 * (1. - dot(back, Y)) + min(busy * .8, .1) + .08 * deep) * exp(-max(sd(at - vec2(0, px * mix(4., 12., deep))), 0.) / (px * mix(7., 22., deep))) + .05 * exp(-max(d, 0.) / px)) * on * (1. - .82 * plate);
      float cover = clamp(.5 - d, 0., 1.);
      if (cover <= 0.) { o = vec4(0, 0, 0, shade); return; }
      vec2 e = vec2(.75, 0), n = normalize(vec2(sd(at + e.xy) - sd(at - e.xy), sd(at + e.yx) - sd(at - e.yx)) + 1e-5);
      float w = min(min(rect.z, rect.w) * .5, px * mix(16., 30., deep)), t = clamp(1. + d / w, 0., .985), t4 = t * t * t * t;
      float tall = pow(1. - t4, .25), slope = t * t * t / pow(1. - t4, .75);
      vec3 N = normalize(vec3(n * slope, 1.)), c;
      float sharp = label.z > 0. || plate > 0. ? 0. : smoothstep(.15, .8, t) * mix(.75, .35, deep) * (1. - fill), far = w * mix(.95, .8, deep) * (tall + .35) * on;
      for (int i = 0; i < 3; i++) { // 색마다 꺾이는 정도가 조금씩 달라 가장자리에 무지갯빛이 번진다
        vec3 R = refract(vec3(0, 0, -1), N, 1. / (1.5 + (float(i) - 1.) * disp));
        c[i] = behind(at + R.xy / -R.z * far, sharp)[i];
      }
      float g = dot(c, Y);
      c = mix(vec3(g), c, 1.35);                                    // 뒤의 색이 유리에 짙게 밴다
      c = mix(c, card, milk);
      c = mix(c, accent.rgb * mix(.92, 1.08, 1. - at.y / view.y), accent.a * .88);
      c = mix(c, mix(card, accent.rgb, accent.a), fill);
      // 글자가 읽히게 밝기를 맞춘다: 밝은 유리는 lo보다 어둡지 않게, 어두운 유리는 hi보다 밝지 않게 (tests/contrast.js가 이 값으로 잰다)
      { float l = dot(c, Y), m = mix(l, max(c.r, max(c.g, c.b)), .5); c = mix(l < lo ? mix(c, vec3(1), (lo - l) / (1. - l)) : m > hi ? c * hi / m : c, c, accent.a); }
      c = mix(c, ink, plate * .07 * (1. - accent.a)); // 창 위의 단추는 창보다 한 겹 짙다
      // 빛: 빛이 오는 쪽과 그 맞은쪽 가장자리가 가늘게 빛나고, 안쪽에는 옅은 반사가 돈다
      float side = dot(n, light), edge = smoothstep(1.6 * px, 0., -d), bevel = smoothstep(w * .55, 0., -d), dim = mix(.62, 1., step(1., hi));
      c += (1. - fill) * dim * (edge * (.12 + .78 * pow(max(side, 0.), 3.) + .5 * pow(max(-side, 0.), 4.)) + bevel * .10 * pow(max(side, 0.), 2.));
      c -= (1. - fill) * bevel * (1. - edge) * (.05 + .05 * plate) * max(-side, 0.);
      vec2 q = (at - glow.xy) / glow.z; c += glow.w * exp(-dot(q, q)) * mix(vec3(1), c, .4);
      if (label.z > 0.) { vec4 t1 = texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, 0)) / view); c = c * (1. - t1.a) + t1.rgb; } // 캔버스 안의 단추: 글자를 유리 위에 다시 얹는다
      float a = cover * on; o = vec4(clamp(c, 0., 1.) * a, a + shade * (1. - a));
    }`,
  // 목록의 아이콘. 그림의 조각마다 두께가 있는 유리로 보고, 바탕 유리 위에 띄워 그림자와 가장자리 빛을 준다. 색은 그대로 둔다
  icon: SCENE + SHAPE + `uniform sampler2D soft; uniform vec4 rect; uniform vec3 card; uniform vec4 glow; uniform vec2 light, tilt; uniform float r, on, hi, fill, shift;
    vec4 pic(vec2 p) { return texture(page, (p - vec2(shift, 0)) / view); }
    float body(vec2 p) { vec4 t = pic(p); return t.a * smoothstep(.02, .16, distance(t.rgb, card)); } // 카드 바탕과 다른 곳이 그림이다
    void main() {
      float d = box1(at, rect, r, 1.), cover = clamp(.5 - d, 0., 1.);
      float shade = (.10 * exp(-max(box1(at - vec2(0, 2.5 * px), rect, r, 1.), 0.) / (px * 4.)) + .10 * exp(-max(d, 0.) / (px * .7))) * on;
      if (cover <= 0.) { o = vec4(0, 0, 0, shade); return; }
      vec2 mid = rect.xy + rect.zw * .5, v = (at - mid) / rect.zw * 2., e = vec2(.75, 0);
      vec2 n = normalize(vec2(box1(at + e.xy, rect, r, 1.) - box1(at - e.xy, rect, r, 1.), box1(at + e.yx, rect, r, 1.) - box1(at - e.yx, rect, r, 1.)) + 1e-5);
      vec3 bleed = texture(soft, (at - n * smoothstep(-10. * px, 0., d) * 9. * px) / view).rgb;
      float day = step(1., hi);
      vec3 c = mix(mix(card, bleed, .55), mix(vec3(0), card, .96), mix(.35, .62, day)) + mix(.05, .02, day) * (1. - v.y); // 바탕 유리: 그림의 색이 옅게 밴다
      vec2 lift = -light * 1.6 * px, up = tilt * 1.5 * px; // 기울이면 그림이 바탕보다 조금 더 움직여 떠 있는 듯하다
      float dark1 = 0.; // 그림이 바탕에 드리우는 그림자: 빛의 반대쪽으로
      for (int i = 0; i < 9; i++) dark1 += body(at - up * .4 - lift - vec2(0, px) + (vec2(i % 3, i / 3) - 1.) * 1.3 * px);
      c *= 1. - .30 * dark1 / 9.;
      vec4 t = pic(at - up); float m = body(at - up);
      vec2 k = vec2(px, 0) * .9, s = vec2(body(at - up + k.xy) - body(at - up - k.xy), body(at - up + k.yx) - body(at - up - k.yx)); // 조각의 가장자리가 기운 쪽
      vec3 f = t.rgb * (1. + .07 * dot(v, light)); // 두꺼운 유리: 빛 쪽이 조금 밝다
      f += (.55 * max(dot(-s, light), 0.) + .16 * max(dot(s, light), 0.)) * mix(vec3(1), t.rgb, .25);
      f -= .10 * max(dot(s, light), 0.);
      c = mix(c, f, m);
      float side = dot(n, light), edge = smoothstep(1.5 * px, 0., -d);
      c += (1. - fill) * mix(.6, 1., day) * edge * (.14 + .8 * pow(max(side, 0.), 3.) + .45 * pow(max(-side, 0.), 4.));
      c += (1. - fill) * .13 * smoothstep(.8, 0., abs(dot(v, vec2(.55, .83)) - .2 + dot(tilt, vec2(1.3, 1.6))) * 2.) * mix(.35, 1., m); // 비스듬히 지나가는 반사
      vec2 q = (at - glow.xy) / glow.z; c += glow.w * exp(-dot(q, q)) * mix(vec3(1), c, .5);
      float a = cover * on; o = vec4(clamp(c, 0., 1.) * a, a + shade * (1. - a));
    }`,
};
/** 바탕에 까는 색의 세기 */
export const TINT = .3;
/** 유리 바탕의 밝기 한계 (0–1): 밝은 유리는 lo보다 어둡지 않게, 어두운 유리는 hi보다 밝지 않게. 앞은 막대와 단추, 뒤는 글이 많은 창. tests/contrast.js가 이 값으로 잰다 */
export const LIMITS = { light: { lo: [.84, .93], hi: [1, 1] }, dark: { lo: [0, 0], hi: [.3, .17] } };

/** 유리를 놓을 곳. css가 둘 이상이면 모두를 감싸는 한 장. deep: 두께 (창은 두껍게), main: 색을 넣는 주된 단추, on: 어느 창 위에 있는지, slide: 자리가 바뀌면 미끄러져 간다 */
const PANES = [
  { css: ['.top'], twin: 1 }, { css: ['.playhead .back'], twin: 1 }, { css: ['.creditbar .back'], twin: 1 },
  { css: ['#brules'] }, { css: ['.stagenav'] }, { css: ['.statusinfo'], slide: 1 },
  { css: ['#bcheck'], main: true }, { css: ['#bundo', '#breset', '#bnew'] },
  { css: ['#rulesdlg'], deep: 1, slide: 1 }, { css: ['#stagedlg'], deep: 1, slide: 1 }, { css: ['#done'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg', main: true }, { css: ['#choose'], over: '#stagedlg' }, { css: ['#choose .chip.on'], over: '#stagedlg', slide: 1, thumb: true }, { css: ['#stagedlg .btn'], over: '#stagedlg' },
  { css: ['#donenext'], over: '#done', main: true }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  { css: ['#toast'], deep: .4 },
];
/** 캔버스 안에 있는 단추와 아이콘. 글자는 그려진 내용에서 가져와 유리 위에 얹는다 */
const INSIDE = '.key, .retry, .foot button, .cardicon';
/** 스스로 움직이는 조각이 있는 퍼즐: 판이 바뀔 때 앞 모습을 겹치면 조각이 둘로 보인다 */
const MOVING = ['klotski', 'tilt', 'pipes'];

let noise = /** @type {Uint8Array | null} */ (null);
/** 켜기 전에 뒤에서 다 마쳐 둘 것: 노이즈(tests/noise.js)를 받고 셰이더를 번역한다. 다 된 다음에 화면을 넘겨받으므로 빈 화면이 비치지 않는다. 돌려주는 것을 start에 넘긴다 */
export async function ready() {
  if (!noise) {
    const r = await fetch(new URL('noise.bin', import.meta.url)); if (!r.ok) throw new Error('noise.bin');
    noise = new Uint8Array(await r.arrayBuffer());
  }
  const canvas = /** @type {any} */ (document.createElement('canvas'));
  canvas.setAttribute('content', 'drawable'); canvas.className = 'glasspage';
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('WebGL2 없음');
  const aside = gl.getExtension('KHR_parallel_shader_compile'), rest = (ms) => new Promise((r) => setTimeout(r, ms));
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const vert = shader(gl.VERTEX_SHADER, VERT), prog = {};
  for (const [name, text] of Object.entries(FRAG)) {
    const p = gl.createProgram(), at = {};
    gl.attachShader(p, vert); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, text)); gl.linkProgram(p);
    prog[name] = { p, at };
  }
  // 다 됐는지는 기다리지 않고 묻는다: 바로 결과를 물으면 번역이 끝날 때까지 화면이 멈춘다
  for (let i = 0; aside && i < 400 && Object.values(prog).some(({ p }) => !gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR)); i++) await rest(16);
  for (const [name, { p, at }] of Object.entries(prog)) { // 다 맡긴 뒤에 묻는다: 하나씩 물으면 번역을 차례로 기다리게 된다
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p) + gl.getShaderInfoLog(gl.getAttachedShaders(p)[1]));
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i); at[u.name.replace('[0]', '')] = [gl.getUniformLocation(p, u.name), u.type]; }
  }
  return { canvas, gl, prog };
}

/** 용수철: 놓으면 살짝 지나쳤다가 돌아온다 */
const spring = (x = 0, to = 0, near = .002) => ({ x, to, v: 0, step(dt, stiff, damp) {
  for (let left = dt / 1000; left > 0; left -= .004) { const h = Math.min(.004, left); this.v += (stiff * (this.to - this.x) - damp * this.v) * h; this.x += this.v * h; }
  if (Math.abs(this.v) < near * 8 && Math.abs(this.to - this.x) < near) { this.x = this.to; this.v = 0; return false; }
  return true;
} });
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;

/** 켠다. made: ready가 준비한 것, clear: 기기에서 투명 효과를 껐어도 투명하게, lost: 그래픽 연결이 끊기면 부른다 @param {{ made: any, clear: boolean, lost: () => void }} how */
export function start({ made, clear, lost }) {
  const doc = document, root = doc.documentElement, $ = (id) => /** @type {any} */ (doc.getElementById(id));
  const make = (tag, name) => { const e = doc.createElement(tag); e.className = name; return e; };
  const { canvas, gl, prog } = made, world = make('div', 'glassworld'), tall = make('div', 'glasstall'), foot = make('div', 'playfoot glassfoot'), cbar = make('div', 'creditbar'), probe = make('i', ''), thumb = make('div', 'glassbar');
  world.setAttribute('drawable', ''); probe.hidden = true; thumb.setAttribute('aria-hidden', 'true');

  const stop = new AbortController();

  // ---------- 요소 옮기기 ----------
  // 내용은 캔버스 안으로, 떠 있는 단추들은 밖으로. 문서 안의 차례는 그대로라 Tab 순서도 같다
  const main = $('main'), head = doc.querySelector('.playhead'), acts = $('bcheck').parentNode, foots = doc.querySelector('.foot'), cback = doc.querySelector('.credits .back'), brand = /** @type {HTMLElement} */ (doc.querySelector('.brand'));
  const homes = [main, foots, head, acts, cback].map((el) => { const mark = doc.createComment(''); el.before(mark); return [el, mark]; });
  const move = (to, el, before = null) => (to.moveBefore ? to.moveBefore(el, before) : to.insertBefore(el, before));
  main.before(canvas); canvas.append(world); canvas.before(cbar); canvas.after(foot, tall, probe, thumb);
  move(world, main); move(world, foots); move(doc.body, head, canvas); move(foot, acts); move(cbar, cback);
  root.classList.add('glass');
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (world.querySelectorAll('img[loading=lazy]'))) img.loading = 'eager'; // 캔버스 안의 그림은 화면에 들어와도 브라우저가 알지 못해 늦게 받기(lazy)가 끝나지 않는다
  const bars = [doc.querySelector('.top'), head, foot, cbar];

  // ---------- 그래픽 ----------
  const SET = { [gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' };
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = () => ({ t: tex(), f: gl.createFramebuffer(), w: 0, h: 0 });
  const deepColor = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); // 색을 16비트로 섞을 수 있는지
  const room = (s, w, h, fine = false) => { // 그림을 담을 자리. 크기가 같으면 그대로 쓴다
    if (s.w === w && s.h === h) return;
    s.w = w; s.h = h;
    gl.bindTexture(gl.TEXTURE_2D, s.t); gl.texImage2D(gl.TEXTURE_2D, 0, fine && deepColor ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, fine && deepColor ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0);
  };
  const page = target(), whole = target(), small = [target(), target(), target(), target()]; // 둘은 1/4, 둘은 1/8 크기
  let prev = target(), spare = target();
  const grain = tex(); // 노이즈 열여섯 장을 세로로 이어 둔 그림
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 32, 512, 0, gl.RED, gl.UNSIGNED_BYTE, noise); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  let go = [0, 0, 1, 0];
  // 작은 그림에 그릴 때는 위아래가 뒤집히지 않게 좌표를 바꾼다: 텍스처의 첫 줄이 화면의 맨 위다
  /** 한 번 그리기 @param {any} to 그릴 곳 (없으면 화면) */
  const pass = (name, to, box, values) => {
    const { p, at } = prog[name]; let unit = 0;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
    for (const [k, v] of Object.entries({ ...colors, box, up: to && to !== whole ? -1 : 1, view: [W, H], px: dpr, page: page.t, prev: prev.t, go, soft: small[0].t, softer: small[2].t, ...values })) {
      const u = at[k]; if (!u) continue;
      if (u[1] === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u[0], unit++); } else gl[SET[u[1]]](u[0], [].concat(v));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  // ---------- 색 ----------
  const media = (q) => matchMedia(q), dark = media('(prefers-color-scheme: dark)'), calm = media('(prefers-reduced-motion: reduce)');
  const solid = media('(prefers-reduced-transparency: reduce)'), sharp = media('(prefers-contrast: more)');
  let colors = /** @type {any} */ ({});
  const readColors = () => {
    const c = /** @type {any} */ (new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true }));
    const rgb = (v) => { probe.style.color = v; c.fillStyle = getComputedStyle(probe).color; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x / 255); };
    const hue = (h) => rgb('oklch(var(--field-l) var(--field-c) ' + h + ')');
    colors = { paper: rgb('var(--paper)'), card: rgb('var(--card)'), ink: rgb('var(--ink)'), main: rgb('var(--accent)'), hue: [...hue(285), ...hue(195), ...hue(45)], tint: sharp.matches ? 0 : TINT,
      fill: sharp.matches ? 1 : solid.matches && !clear ? .9 : 0 };
  };

  // ---------- 크기와 굴리기 ----------
  let W = 0, H = 0, dpr = 1, wide = 0, high = 0, scrolled = -1, stale = true, filled = false, top = 0, bottom = 0;
  const fitTall = () => { tall.style.height = world.offsetHeight + 'px'; };
  const place = () => { // 누르는 자리와 잰 자리(getBoundingClientRect)가 그림과 늘 같게
    const y = Math.round(scrollY * dpr) / dpr;
    if (y === scrolled) return;
    if (scrolled >= 0 && performance.now() > quiet) showThumb();
    scrolled = y; stale = true; canvas.updateElementGeometry(world, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 0, -y]) });
  };
  const size = () => {
    const d = devicePixelRatio || 1, w = root.clientWidth, h = innerHeight;
    if (d !== dpr || w !== wide || h !== high) {
      dpr = d; wide = w; high = h; W = canvas.width = Math.round(w * d); H = canvas.height = Math.round(h * d);
      room(page, W, H); room(whole, W, H, true); small.forEach((s, i) => room(s, Math.ceil(w / (i < 2 ? 4 : 8)), Math.ceil(h / (i < 2 ? 4 : 8)), true));
      scrolled = -1; stale = true; filled = false; trans = null; go = [0, 0, 1, 0]; snap = true;
    }
    fitTall(); place(); wake(0);
  };
  // 굴림 막대: 맥과 아이폰처럼 자리를 차지하지 않고 굴릴 때만 떴다가 사라진다. 자리를 차지하면 내용이 긴 화면과 짧은 화면을 오갈 때 모든 것이 옆으로 밀린다
  let thumbTimer = 0, held = null, quiet = 0; // quiet: 화면을 바꾸며 우리가 굴린 것에는 띄우지 않는다
  const showThumb = () => {
    const all = Math.max(root.scrollHeight, 1), track = high - 8, len = Math.max(36, track * high / all), room1 = all - high;
    if (room1 < 1) return;
    thumb.style.height = len + 'px'; thumb.style.translate = '0 ' + (4 + (track - len) * clamp(scrollY / room1)) + 'px';
    thumb.classList.add('show'); clearTimeout(thumbTimer); thumbTimer = setTimeout(() => { if (!held && !thumb.matches(':hover')) thumb.classList.remove('show'); else showThumb(); }, 900);
  };

  // ---------- 바뀜: 앞 모습에서 이어지게 ----------
  let trans = /** @type {any} */ (null), ghosts = /** @type {any[]} */ ([]), armed = 0;
  /** 지금 보이는 내용을 떠 두고 새 내용으로 옮겨 간다. kind: 0 녹아듦, 1 새 화면이 밀려 들어와 덮음, 2 앞 화면이 걷힘. far: 녹아들며 밀리는 거리, ms: 정해 두면 그 시간에 */
  const begin = (kind, far, ms = 0) => {
    if (!filled || colors.fill === 1) return;
    room(spare, W, H); room(prev, W, H); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    pass('flat', spare, [0, 0, W, H], {});
    [prev, spare] = [spare, prev];
    trans = { kind: calm.matches ? 0 : kind, far: calm.matches ? 0 : far, ms: calm.matches ? 160 : ms, s: spring(0, 1, .001), t: 0 };
    steer(); wake(0);
  };
  const steer = () => {
    if (!trans) { go = [0, 0, 1, 0]; return; }
    const k = trans.ms ? 1 - (1 - trans.t) ** 3 : clamp(trans.s.x, 0, .9999), far = trans.kind ? W : trans.far * dpr;
    go = trans.kind === 1 ? [(1 - k) * far, -k * far * .3, k, 1] : trans.kind === 2 ? [-(1 - k) * far * .3, k * far, k, 2] : [(1 - k) * far, -k * far * .5, Math.min(k, .9999), trans.view ? .3 : 0];
    go[0] = Math.round(go[0]); go[1] = Math.round(go[1]); // 화소에 맞춰 글자가 흐려지지 않게
  };

  // ---------- 유리 자리 ----------
  const pane = (p, els) => ({ ...p, els, on: 0, want: 0, box: [0, 0, 0, 0], r: 0, at: [0, 0, 0, 0].map((v) => spring(v, v, .1)), put: /** @type {any} */ (null), flip: 0, flipTo: 0, hot: 0, hotTo: 0,
    grow: spring(), lean: [0, 0], morph: spring(1, 1), from: /** @type {any} */ (null) });
  const panes = PANES.map((p) => pane(p, p.css.map((c) => /** @type {HTMLElement} */ (doc.querySelector(c)))));
  const sheets = panes.filter((p) => p.deep === 1), ptitle = $('ptitle');
  const keys = /** @type {Map<HTMLElement, any>} */ (new Map());
  const light = { x: -.5, y: -.86, tx: -.5, ty: -.86 }, glow = { x: 0, y: 0, on: 0, want: 0 }, fade = [0, 0];
  let pressed = /** @type {any} */ (null), opener = /** @type {any} */ (null), snap = true, start0 = [0, 0], was = '', wasHash = '', dim = 0;
  const viewOf = () => (root.classList.contains('playing') ? 'play' : root.classList.contains('crediting') ? 'credits' : 'list');
  /** 우리가 건 변형을 뺀 제자리 */
  const bare = (q, put) => (put ? { left: put.x + (q.left - put.x - put.dx) / put.s, top: put.y + (q.top - put.y - put.dy) / put.s, right: put.x + (q.right - put.x - put.dx) / put.s, bottom: put.y + (q.bottom - put.y - put.dy) / put.s } : q);
  const around = (els, puts) => {
    let l = 1e9, t = 1e9, r = 0, b = 0;
    for (const el of els) { if (!el) continue; let q = el.getBoundingClientRect(); if (!q.width || !q.height) continue; for (const put of puts) q = bare(q, put); l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom); }
    return r > l + 1 ? [l, t, r - l, b - t] : null;
  };
  const corner = (el, h) => Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, h / 2);
  const measureKeys = () => {
    const seen = new Set();
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (world.querySelectorAll(INSIDE))) {
      const q = el.getBoundingClientRect();
      if (!q.width || !q.height || q.bottom < -60 || q.top > high + 60) continue;
      let p = keys.get(el);
      if (!p) { p = pane({ icon: el.classList.contains('cardicon') }, [el]); p.r = corner(el, q.height); if (p.icon || trans) p.on = 1; keys.set(el, p); }
      p.box = [q.left, q.top, q.width, q.height]; p.want = 1; seen.add(el);
      if (!p.icon) p.main = el.getAttribute('aria-pressed') === 'true';
    }
    for (const [el, p] of keys) if (!seen.has(el)) { if (p.icon) keys.delete(el); else p.want = 0; }
  };
  const measure = () => {
    root.classList.toggle('glassopen', !!doc.querySelector('dialog[open]'));
    const gone = /** @type {any} */ ({ came: null, left: null });
    for (const p of panes) {
      const sheet = p.deep === 1, el = p.thumb ? doc.querySelector(p.css[0]) : p.els[0], over = p.over && panes.find((s) => s.css[0] === p.over);
      if (p.thumb) p.els = [el];
      const open = sheet ? el.open : p.over ? over.els[0].open : p.deep ? el.matches(':popover-open') : getComputedStyle(p.els[p.els.length - 1]).getPropertyValue('--off') !== '1';
      let b = open || !p.on ? around(p.els, [over && over.put, p.put]) : null;
      if (sheet && open && p.put && b) b = [p.box[0], p.box[1] + (p.box[3] - el.offsetHeight) / (getComputedStyle(el).marginBottom === '0px' || p.low ? 1 : 2), p.box[2], el.offsetHeight]; // 자라는 동안에는 크기만 다시 잰다
      const want = b && open ? 1 : 0;
      if (want !== p.want) {
        if (sheet) { // 창은 누른 단추가 커지며 나타나고, 닫으면 그 단추로 되돌아간다. 저절로 열린 창은 제자리에서 떠오른다
          if (want) { p.src = opener && opener.want ? opener : null; if (!p.on) { p.morph.x = 0; p.morph.v = 0; } }
          p.morph.to = want;
          if (calm.matches) { p.morph.x = 1; p.morph.to = 1; }
        } else if (p.twin) gone[want ? 'came' : 'left'] = p;
        p.want = want;
      }
      if (b && open) {
        p.box = b; p.r = corner(el, b[3]);
        p.at.forEach((s, i) => { s.to = b[i]; if (!p.slide || snap || !p.on || calm.matches) { s.x = s.to; s.v = 0; } });
      }
    }
    // 윗막대는 다음 화면의 '목록' 단추로 줄어들고, 돌아오면 다시 펴진다
    if (gone.came && gone.left && gone.left.on && !calm.matches) { gone.came.from = { box: gone.left.box, r: gone.left.r }; gone.came.morph.x = 0; gone.came.morph.v = 0; gone.came.morph.to = 1; gone.came.on = 1; gone.left.on = 0; }
    snap = false;
    // 위아래 막대가 화면 폭을 다 차지할 때만 그 높이만큼 내용을 띄우고 흐린다 (옆 칸 배치에서는 아니다)
    const v = viewOf(), side = getComputedStyle(foot).getPropertyValue('--side-by-side') === '1', upper = v === 'play' && !side ? head : v === 'credits' && !side ? cbar : bars[0];
    top = getComputedStyle(upper).getPropertyValue('--off') === '1' ? 0 : upper.offsetTop + upper.offsetHeight; // 감춘 막대 쪽은 흐릴 까닭이 없다
    bottom = v === 'play' && !side && foot.offsetHeight ? high - foot.offsetTop : 0;
    for (const [k, n] of [['--glass-top', top], ['--glass-bottom', bottom]]) { const s = Math.ceil(/** @type {number} */ (n)) + 'px'; if (root.style.getPropertyValue(String(k)) !== s) { root.style.setProperty(String(k), s); fitTall(); } }
    measureKeys();
  };

  // ---------- 한 박자 ----------
  // 바뀐 것이 있을 때만 움직인다: 내용이 바뀜(paint), 굴림, 유리가 나타나거나 사라짐, 누름. 자리와 글자는 여기서, 그림은 draw에서
  let until = 0, last = 0, frame = 0, remeasure = true, draws = 0, hold = [0, 0];
  /** ms 동안 이어서 그린다 (0이면 한 번) */
  const wake = (ms) => { until = Math.max(until, performance.now() + ms); remeasure = true; next(); };
  const next = () => { if (!frame && !stop.signal.aborted) frame = requestAnimationFrame(tick); };
  const near = (from, to, by) => (from < to ? Math.min(to, from + by) : Math.max(to, from - by));
  const tick = () => {
    frame = 0; if (stop.signal.aborted) return;
    const now = performance.now(), dt = now - last < 100 ? Math.min(34, now - last) : 16; last = now;
    let moving = now < until; const go1 = (v) => { moving = v || moving; };
    place();
    if (remeasure || moving) { remeasure = false; measure(); }
    if (trans) {
      if (trans.ms) { trans.t = Math.min(1, trans.t + dt / trans.ms); if (trans.t >= 1) trans = null; } else if (!trans.s.step(dt, 210, 29)) trans = null;
      if (!trans) ghosts = [];
      steer(); moving = true;
    }
    for (const p of [...panes, ...keys.values()]) {
      const sheet = p.deep === 1, want = sheet && !calm.matches ? (p.want || (p.src && p.morph.x > .03) ? 1 : 0) : p.want;
      p.on = near(p.on, want, dt / (sheet ? (p.src ? 60 : 200) : 220)); go1(p.on !== want);
      p.flip = near(p.flip, p.flipTo, dt / 200); go1(p.flip !== p.flipTo);
      p.hot = near(p.hot, p.hotTo, dt / 160); go1(p.hot !== p.hotTo);
      go1(p.grow.step(dt, 420, 24)); go1(sheet && !p.want ? p.morph.step(dt, 330, 34) : p.morph.step(dt, 250, 25));
      if (p.slide) for (const s of p.at) go1(s.step(dt, 420, 34));
    }
    for (const [el, p] of keys) if (!p.want && p.on <= 0) keys.delete(el);
    near1 = near(near1, lamp, dt / 260); go1(near1 !== lamp); // 목록 위의 마우스가 아이콘을 비춘다
    glow.on = near(glow.on, glow.want, dt / (glow.want ? 90 : 420)); go1(glow.on !== glow.want);
    dim = Math.max(...sheets.map((p) => p.on * smooth(0, .8, p.src ? p.morph.x : 1)));
    { const a = [top && (scrolled > 0 || viewOf() === 'play') ? 1 : 0, bottom ? 1 : 0], b = [top, bottom || hold[1]]; fade.forEach((f, i) => { fade[i] = near(f, a[i], dt / 220); go1(fade[i] !== a[i]); if (!hold[i]) hold[i] = b[i]; hold[i] += (b[i] - hold[i]) * Math.min(1, dt / 70); if (Math.abs(b[i] - hold[i]) < .5) hold[i] = b[i]; else moving = true; }); }
    { const dx = light.tx - light.x, dy = light.ty - light.y; if (Math.abs(dx) + Math.abs(dy) > .01) { light.x += dx * Math.min(1, dt / 110); light.y += dy * Math.min(1, dt / 110); moving = true; } }
    dress();
    canvas.requestPaint();
    if (moving) next();
  };
  /** 지금 그릴 네모와 배율 */
  const shape = (p) => {
    let [x, y, w, h] = p.slide ? p.at.map((s) => s.x) : p.box, r = p.r; const m = p.morph.x;
    if (p.deep === 1 && m !== 1) { // 창: 누른 단추에서, 저절로 열렸으면 조금 작고 낮은 자리에서
      const f = p.src ? p.src.box : [x + w * .04, y + h * .04 + 26, w * .92, h * .92], fr = p.src ? p.src.r : r;
      const wideFirst = m < 1 ? 1 - (1 - m) ** 2 : m; // 옆으로 먼저 벌어지고 아래로 뒤따라 내려온다
      [x, y, w, h] = [x, y, w, h].map((v, i) => lerp(f[i], v, i & 1 ? m : wideFirst)); r = lerp(fr, r, clamp(m));
    } else if (p.from && m !== 1) { [x, y, w, h] = [x, y, w, h].map((v, i) => lerp(p.from.box[i], v, m)); r = lerp(p.from.r, r, clamp(m)); }
    const g = p.grow.x, k = 1 + g * Math.min(.09, 7 / Math.max(w, h, 1)), dx = p.lean[0] * g, dy = p.lean[1] * g;
    const s = p.deep === 1 || p.icon ? k : k * lerp(.84, 1, smooth(0, 1, p.on)); // 나타날 때는 조금 작은 데서 커진다
    return { box: [x + w / 2 - w * s / 2 + dx, y + h / 2 - h * s / 2 + dy, Math.max(1, w * s), Math.max(1, h * s)], r: Math.max(1, Math.min(r * s, h * s / 2, w * s / 2)), s: k, dx, dy, cx: x + w / 2, cy: y + h / 2 };
  };
  /** 창 안의 글이 드러난 정도: 창이 거의 다 자란 뒤에 */
  const reveal = (p) => smooth(.74, .99, p.morph.x);
  const css = (el, name, v) => { if (el && el.style[name] !== v) el.style[name] = v; };
  /** 유리 위의 진짜 글자를 유리와 함께 움직인다 */
  const dress = () => {
    const f = dim > 0 ? 'brightness(' + (1 - dim * (dark.matches ? .5 : .28)).toFixed(3) + ')' : '';
    for (const b of bars) css(b, 'filter', f);
    const cover = sheets.filter((p) => p.on > .5).map((p) => ({ p, q: shape(p) }));
    for (const p of panes) {
      if (p.deep === 1) { // 창 안의 글은 창과 함께 커지며, 창이 제 모습을 갖출 때쯤 드러난다
        const el = p.els[0], q = shape(p), [x, y, w, h] = p.box, still = p.morph.x === 1 && p.grow.x === 0 && !p.at.some((s) => s.x !== s.to);
        css(el, 'opacity', p.want || p.on ? (p.src && !calm.matches ? reveal(p) * p.on : p.on).toFixed(3) : '0');
        css(el, 'willChange', still && p.want ? '' : 'transform, opacity');
        if (still || !w) { css(el, 'transform', ''); css(el, 'maskImage', ''); p.put = null; continue; }
        // 글의 크기는 바꾸지 않는다: 배율이 달라질 때마다 브라우저가 글자를 새로 그려 창이 멈칫한다. 단추에서 자라는 창은 유리만 자라고 글은 처음부터 마지막 자리에 있다:
        // 움직이는 동안 눌러도 보고 누른 바로 그것이 눌린다. 아직 유리가 닿지 않은 아래쪽은 마스크로 부드럽게 감춘다.
        // clip-path로 오리면 그곳을 누른 것이 창 바깥을 누른 것이 되어, 열자마자 누르면 창이 닫힌다
        const dx = p.src ? 0 : q.box[0] + q.box[2] / 2 - x - w / 2, dy = p.src ? 0 : q.box[1] - y, end = q.box[1] + q.box[3] - y - dy - Math.max(0, 1 - p.morph.x) * h * .3;
        css(el, 'transform', dx || dy ? 'translate(' + dx + 'px,' + dy + 'px)' : '');
        css(el, 'maskImage', end < h && reveal(p) > 0 ? 'linear-gradient(#000 ' + Math.max(0, end - 24) + 'px, transparent ' + Math.max(0, end) + 'px)' : '');
        p.put = { x, y, dx, dy, s: 1 };
      } else if (!p.deep && !p.thumb) {
        const q = shape(p), still = q.s === 1 && !q.dx && !q.dy;
        for (const el of p.els) {
          if (!still) css(el, 'transformOrigin', (q.cx - p.box[0] - el.offsetLeft + p.els[0].offsetLeft) + 'px ' + (q.cy - p.box[1] - el.offsetTop + p.els[0].offsetTop) + 'px');
          css(el, 'transform', still ? '' : 'translate(' + q.dx + 'px,' + q.dy + 'px) scale(' + q.s + ')');
        }
        p.put = still ? null : { x: q.cx, y: q.cy, dx: q.dx, dy: q.dy, s: q.s };
      }
    }
    // 막대의 글자는 캔버스보다 위에 있다: 창이 덮은 만큼 오려 내어 창 아래에 있게 한다
    const cut = (el, src) => {
      if (!el) return;
      let path = '', see = '';
      for (const { p, q } of cover) {
        if (p.src && src === p.src && p.morph.x < .35) { see = (1 - p.on).toFixed(3); continue; }
        const e = el.getBoundingClientRect(), [x, y, w, h] = q.box, k = q.r;
        if (e.right < x || e.left > x + w || e.bottom < y || e.top > y + h) continue;
        const X = x - e.left, Y1 = y - e.top;
        path += 'M' + (X + k) + ' ' + Y1 + 'h' + (w - 2 * k) + 'a' + k + ' ' + k + ' 0 0 1 ' + k + ' ' + k + 'v' + (h - 2 * k) + 'a' + k + ' ' + k + ' 0 0 1 ' + -k + ' ' + k + 'h' + -(w - 2 * k) + 'a' + k + ' ' + k + ' 0 0 1 ' + -k + ' ' + -k + 'v' + -(h - 2 * k) + 'a' + k + ' ' + k + ' 0 0 1 ' + k + ' ' + -k + 'z';
      }
      css(el, 'clipPath', path ? 'path(evenodd, "M-99 -99h9999v9999h-9999z' + path + '")' : ''); css(el, 'opacity', see);
    };
    if (cover.length || cutting) { for (const p of panes) if (!p.deep && !p.over) for (const el of p.els) cut(el, p); cut(ptitle, null); }
    cutting = cover.length > 0;
    css(brand, 'filter', f);
    brand.style.setProperty('--lit', Math.round(Math.atan2(light.y, light.x) * 180 / Math.PI + 90) + 'deg');
  };
  let cutting = false;

  // ---------- 그리기 ----------
  const lumas = watchLuma();
  const draw = (e) => {
    const changed = e.changedElements && e.changedElements.length;
    place();
    if (stale || changed) {
      // 누른 뒤에 판이 바뀌었으면 앞 모습에서 짧게 녹아든다
      if (changed && armed > performance.now() && !trans) { armed = 0; begin(0, 0, 150); }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, page.t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // 반투명한 점은 알파를 곱하지 않은 채로 온다: 곱해 두지 않으면 그림자와 글자 둘레가 하얗게 뜬다
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world, { sx: 0, sy: scrolled, swidth: W / dpr, sheight: H / dpr, width: W, height: H });
      if (changed) measureKeys(); // 카드가 떠오르거나 눌려 작아지는 동안 아이콘도 함께
      filled = true;
    }
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    if (stale || changed || go[2] < 1 || blurry) {
      stale = false; blurry = go[2] < 1; // 바뀜이 끝난 다음 한 번 더 흐린다
      const all = (s) => [0, 0, s.w, s.h], both = (i, dirs) => { for (const k of dirs) { const [a, b] = [small[i], small[i + 1]], v = [a.w, a.h]; pass('blur', b, all(a), { view: v, from: a.t, dir: [k / a.w, 0] }); pass('blur', a, all(a), { view: v, from: b.t, dir: [0, k / a.h] }); } };
      pass('small', small[0], [0, 0, W, H], { step1: 4 * dpr }); both(0, [1]);
      pass('blur', small[2], all(small[2]), { view: [small[2].w, small[2].h], from: small[0].t, dir: [0, 0] }); both(2, [1, 1.6, 2.6, 4]);
      lumas.ask();
    }
    pass('page', whole, [0, 0, W, H], { edge: hold.map((v) => v * dpr), fade });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const len = Math.hypot(light.x, light.y), beam = [light.x / len, light.y / len], pal = dark.matches ? LIMITS.dark : LIMITS.light, alt = dark.matches ? LIMITS.light : LIMITS.dark;
    const lay = (p, more = {}) => { // 유리 한 장
      const on = p.on * (more.on ?? 1); if (on <= .003) return;
      const q = more.shape || shape(p), [x, y, w, h] = q.box.map((v) => v * dpr), ox = more.dx || 0, deep = p.deep || 0, plate = p.over ? 1 : 0, inside = !!more.inside, k = deep === 1 ? 1 : 0;
      const m = (p.icon ? 14 : inside || plate ? 26 : 46 * (1 + deep)) * dpr, box = [x + ox - m, y - m, w + 2 * m, h + 2 * m], lo = lerp(pal.lo[k], alt.lo[k], p.flip), hi = lerp(pal.hi[k], alt.hi[k], p.flip);
      const card = colors.card.map((v, i) => lerp(v, colors.ink[i], p.flip));
      const knob = dark.matches ? card.map((v, i) => lerp(v, colors.ink[i], .26)) : card; // 고른 것은 늘 바탕보다 밝다
      const own = { page: more.old ? prev.t : page.t, shift: ox };
      if (p.icon) { pass('icon', whole, box, { ...own, rect: [x + ox, y, w, h], r: q.r * dpr, on, light: beam, card, hi: pal.hi[0], tilt: [light.x + .5, light.y + .86], glow: [glow.x * dpr, glow.y * dpr, 70 * dpr, calm.matches ? 0 : near1 * .22] }); return; }
      const grown = deep === 1 && p.src ? smooth(0, .5, p.morph.x) : 1;
      const heat = pressed === p ? glow.on * .3 : p.hot * .07 + (p.grow.x > .01 ? glow.on * .3 * clamp(p.grow.x) : 0);
      pass('glass', whole, box, { ...own,
        rect: [x + ox, y, w, h], r: q.r * dpr, on: smooth(0, 1, on), deep, plate, disp: calm.matches ? 0 : .045, light: beam, card, lo, hi, fill: p.thumb ? .94 : colors.fill,
        milk: inside ? .4 : plate ? .66 : lerp(.14, .66, deep * grown), label: inside ? [q.cx * dpr + ox + q.dx * dpr, q.cy * dpr + q.dy * dpr, q.s] : [0, 0, 0],
        accent: [...colors.main, p.main ? 1 : 0], glow: [glow.x * dpr, glow.y * dpr, 80 * dpr, heat], ...(p.thumb ? { card: knob, ink: knob } : {}),
      });
    };
    // 캔버스 안의 단추와 아이콘은 제 화면과 함께 밀려 다닌다
    const clip = (x0, x1) => { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, x0), 0, Math.max(0, x1 - Math.max(0, x0)), H); };
    const under = (p) => { const y = p.box[1] + p.box[3] / 2; return 1 - Math.max(hold[0] ? smooth(hold[0] * 1.15, hold[0] * .5, y) * fade[0] : 0, hold[1] ? smooth(hold[1] * 1.1, hold[1] * .4, high - y) * fade[1] : 0); };
    if (trans && trans.view) {
      if (go[3] === 1) clip(0, go[0]); else if (go[3] === 2) clip(go[1], W);
      for (const p of ghosts) lay(p, { inside: true, old: true, dx: go[1], on: (go[3] >= 1 ? 1 : 1 - smooth(0, .42, go[2])) * under(p) });
      if (go[3] === 1) clip(go[0], W); else if (go[3] === 2) clip(0, go[1]);
      for (const p of keys.values()) lay(p, { inside: true, dx: go[0], on: (go[3] >= 1 ? 1 : smooth(.22, 1, go[2])) * under(p) });
      gl.disable(gl.SCISSOR_TEST);
    } else for (const p of keys.values()) lay(p, { inside: true, on: under(p) });
    for (const p of panes) if (!p.deep && !p.over) lay(p);
    if (dim > 0) pass('dark', whole, [0, 0, W, H], { dim: dim * (dark.matches ? .5 : .28) });
    for (const p of sheets) {
      if (p.on <= 0) continue;
      lay(p);
      const q = shape(p), s = p.put ? p.put.s : 1, [bx, by] = p.put ? [p.put.x, p.put.y] : [0, 0], [tx, ty] = p.put ? [p.put.x + p.put.dx, p.put.y + p.put.dy] : [0, 0], text = p.src && !calm.matches ? reveal(p) : 1;
      gl.enable(gl.SCISSOR_TEST); gl.scissor(q.box[0] * dpr, H - (q.box[1] + q.box[3]) * dpr, q.box[2] * dpr, q.box[3] * dpr); // 창 안에서 굴러 나간 단추는 창 밖에 그리지 않는다
      for (const b of panes) if (b.over === p.css[0]) { const z = shape(b); lay(b, { on: text * p.on, shape: { ...z, box: [tx + (z.box[0] - bx) * s, ty + (z.box[1] - by) * s, z.box[2] * s, z.box[3] * s], r: z.r * s } }); }
      gl.disable(gl.SCISSOR_TEST);
    }
    for (const p of panes) if (p.deep && p.deep !== 1) lay(p);
    gl.disable(gl.BLEND); pass('show', null, [0, 0, W, H], { from: whole.t, noise: grain, beat: draws }); // 노이즈는 그릴 때마다 다음 장으로. 멈춘 화면은 다시 그리지 않으므로 마지막 장 그대로다
    draws++;
  };
  let blurry = false, near1 = 0;
  // 작은 유리는 뒤가 반대로 어둡거나 밝아지면 글자색까지 뒤집는다. 뒤의 밝기는 줄인 그림에서 기다리지 않고 읽는다 (바로 읽으면 화면이 멈칫한다)
  function watchLuma() {
    const buffer = gl.createBuffer(); let wait = null, timer = 0, again = false, bytes = 0;
    const busy = () => frame || dim > 0 || performance.now() - last < 90;
    const read = () => {
      timer = 0; if (!wait || stop.signal.aborted) return;
      // 다 됐다고 해도 가져오는 순간에 그래픽이 바쁘면 그동안 멈춘다: 움직이는 것이 하나도 없을 때만 가져온다
      if (busy() || gl.getSyncParameter(wait.sync, gl.SYNC_STATUS) !== gl.SIGNALED) { timer = setTimeout(read, 60); return; }
      const { w, h, sync } = wait, data = deepColor ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4), full = deepColor ? 1 : 255; wait = null; gl.deleteSync(sync);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      let changed = false;
      for (const p of panes) {
        if (p.deep || p.main || p.over || !p.want) continue;
        let sum = 0, n = 0; const [x, y, bw, bh] = p.box.map((v) => v / 8);
        for (let j = Math.max(0, y | 0); j < Math.min(h, y + bh); j++) for (let i = Math.max(0, x | 0); i < Math.min(w, x + bw); i++) { const k = (j * w + i) * 4; sum += .2126 * data[k] + .7152 * data[k + 1] + .0722 * data[k + 2]; n++; }
        const l = n ? sum / n / full : .5, old = p.flipTo;
        p.flipTo = +(dark.matches ? l > (old ? .5 : .62) : l < (old ? .45 : .33));
        if (old !== p.flipTo) { changed = true; for (const el of p.els) el.classList.toggle('glassflip', !!p.flipTo); }
      }
      if (changed) next();
      if (again) ask(); // 읽는 사이 또 바뀌었으면 마지막 모습으로 한 번 더
    };
    const take = () => {
      timer = 0; again = false; if (stop.signal.aborted) return;
      if (busy()) { timer = setTimeout(take, 120); return; }
      const s = small[2], n = s.w * s.h * (deepColor ? 16 : 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      if (bytes !== n) { bytes = n; gl.bufferData(gl.PIXEL_PACK_BUFFER, n, gl.STREAM_READ); } // 자리를 다시 잡으면 그때마다 기다리게 된다
      gl.readPixels(0, 0, s.w, s.h, gl.RGBA, deepColor ? gl.FLOAT : gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      wait = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), w: s.w, h: s.h }; gl.flush(); timer = setTimeout(read, 40);
    };
    const ask = () => { if (wait) again = true; else { clearTimeout(timer); timer = setTimeout(take, 120); } }; // 굴리거나 끄는 동안에는 읽지 않고, 멈춘 뒤에 한 번
    return { ask };
  }

  // ---------- 듣기 ----------
  const on = (to, type, f, more = {}) => to.addEventListener(type, f, { signal: stop.signal, ...more });
  on(canvas, 'paint', draw);
  on(window, 'scroll', () => wake(0), { passive: true });
  on(window, 'resize', size);
  // 화면을 바꾼 바로 뒤 (js/app/main.js): 아직 새 화면을 그리기 전이라 앞 화면의 그림이 남아 있다
  on(doc, 'pz-view', () => {
    const now = viewOf(), hash = location.hash.slice(1), [id, , n] = hash.split('/'), [id0, , n0] = wasHash.split('/'), far = wide >= 700;
    if (now !== was) { // 들어갈 때는 오른쪽에서 덮고, 돌아올 때는 오른쪽으로 걷힌다. 넓은 화면을 통째로 밀면 눈이 피곤하므로 조금만 밀며 녹인다
      const back = now === 'list'; ghosts = [...keys.values()].filter((p) => p.want); keys.clear();
      begin(far ? 0 : back ? 2 : 1, back ? -56 : 56); if (trans) { trans.view = true; steer(); }
    } else if (now === 'play' && hash !== wasHash) begin(0, id === id0 && +n < +n0 ? -28 : 28); // 다음 스테이지는 앞에서, 이전 스테이지는 뒤에서
    was = now; wasHash = hash; armed = 0; quiet = performance.now() + 250; thumb.classList.remove('show');
    measure(); fitTall(); wake(300); // 굴린 자리를 되돌리기 전에 높이부터 맞춘다
  });
  for (const m of [dark, solid, sharp, calm]) on(m, 'change', () => { readColors(); stale = true; snap = true; wake(0); });
  on($('toast'), 'toggle', () => wake(350));
  /** 이 단추가 놓인 유리 */
  const ownerOf = (t) => {
    const b = t instanceof Element && t.closest('button:enabled, a'); if (!b) return null;
    return keys.get(/** @type {any} */ (b)) || panes.find((p) => !p.deep && p.els.some((el) => el && el.contains(b))) || null;
  };
  // 누른 뒤의 바뀜은 앞 모습에서 이어지게 한다
  const arm = (e) => { const t = e.target; if (was === 'play' && t instanceof Element && !MOVING.includes(wasHash.split('/')[0]) && t.closest('#board, #pad, .actions')) armed = performance.now() + 160; };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) on(window, type, arm, { capture: true });
  on(window, 'pointerdown', (e) => {
    const p = ownerOf(e.target); if (!p) return;
    pressed = p; start0 = [e.clientX, e.clientY]; p.lean = [0, 0]; p.grow.to = calm.matches ? 0 : 1;
    glow.x = e.clientX; glow.y = e.clientY; glow.want = 1; next();
  }, { capture: true });
  on(window, 'click', (e) => {
    const p = ownerOf(e.target); if (!p) return;
    if (!e.detail && !calm.matches) { p.grow.v += 11; next(); } // 키보드로 눌러도 유리가 튄다
    if (!p.over) { opener = p; setTimeout(() => { if (opener === p) opener = null; }, 400); }
  }, { capture: true });
  let hot = /** @type {any} */ (null), lamp = 0;
  const warm = (p) => { if (p !== hot) { if (hot) hot.hotTo = 0; hot = p; if (p) p.hotTo = 1; next(); } };
  on(window, 'pointermove', (e) => {
    if (held) { scrollTo(0, held.y + (e.clientY - held.at) * held.k); return; }
    if (pressed) { // 누른 채 끌면 유리가 손가락 쪽으로 늘어난다
      const pull = (v) => 4 * Math.tanh(v / 60);
      pressed.lean = calm.matches ? [0, 0] : [pull(e.clientX - start0[0]), pull(e.clientY - start0[1])];
      glow.x = e.clientX; glow.y = e.clientY; next();
    } else if (e.pointerType === 'mouse' && !e.buttons) {
      const p = ownerOf(e.target); warm(p); // 마우스를 올리면 빛이 마우스를 따라 유리 안을 지나간다
      lamp = +(was === 'list'); if (p || lamp) { glow.x = e.clientX; glow.y = e.clientY; next(); }
      if (!calm.matches && (was === 'list' || e.clientY < top + 90 || e.clientY > high - bottom - 90 || root.classList.contains('glassopen'))) aim(-.5 + (e.clientX / wide - .5) * 1.5, -.86 + (e.clientY / high - .5) * .7); // 유리 가까이에서는 빛이 마우스를 따라 돈다
    }
  }, { passive: true });
  on(root, 'pointerleave', () => { warm(null); lamp = 0; next(); });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { held = null; if (pressed) { pressed.grow.to = 0; pressed = null; glow.want = 0; next(); } }, { capture: true });
  const aim = (x, y) => { if (Math.hypot(x - light.tx, y - light.ty) > .06) { light.tx = x; light.ty = y; next(); } };
  // 휴대폰을 기울이면 빛도 돈다. 손떨림으로는 그리지 않게 몇 도 넘게 기울 때만
  on(window, 'deviceorientation', (e) => { if (e.gamma !== null && !calm.matches) aim(-.5 + clamp(e.gamma / 35, -1, 1) * 1.1, -.86 + clamp((e.beta - 45) / 90, -.6, .6)); });
  on(thumb, 'pointerdown', (e) => { held = { y: scrollY, at: e.clientY, k: (root.scrollHeight - high) / Math.max(1, high - 8 - thumb.offsetHeight) }; e.preventDefault(); });
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse' && e.clientX > wide - 14 && !e.buttons) showThumb(); }, { passive: true }); // 오른쪽 끝에 마우스를 대면 굴림 막대가 나온다
  // 캔버스 안의 요소로 초점이 가도 브라우저가 화면을 굴려 주지 않는다: 막대에 가리지 않는 자리까지 직접 굴린다
  on(world, 'focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    const r = e.target.getBoundingClientRect(), t = top + 12, b = high - bottom - 12;
    if (r.top < t || r.height > b - t) scrollBy(0, r.top - t); else if (r.bottom > b) scrollBy(0, r.bottom - b);
  });
  on(canvas, 'webglcontextlost', () => lost());
  const seen = new MutationObserver(() => wake(60));
  for (const p of sheets) { seen.observe(p.els[0], { attributeFilter: ['open'] }); on(p.els[0], 'scroll', () => wake(0), { passive: true }); }
  seen.observe(root, { attributeFilter: ['class'] }); seen.observe($('choose'), { attributeFilter: ['class'], subtree: true });
  // 새 판이 다 놓여 빈 판을 걷을 때도 녹아들며 바뀐다
  const board = $('board'), ready = new MutationObserver((list) => { if (!board.classList.contains('blank') && list.some((m) => /\bblank\b/.test(m.oldValue || '')) && !trans) begin(0, 0, 260); });
  ready.observe(board, { attributeFilter: ['class'], attributeOldValue: true });
  // 여기서 바로 높이를 고치면 잰 것이 또 달라져 브라우저가 경고한다: 다음 장면에서 한 번에 고친다
  let later = 0;
  const sized = new ResizeObserver(() => { later = later || requestAnimationFrame(() => { later = 0; if (stop.signal.aborted) return; if (root.clientWidth !== wide) size(); else { fitTall(); wake(0); } }); });
  for (const el of [world, head, foot, ...panes.flatMap((p) => p.els)]) if (el) sized.observe(el);
  was = viewOf(); wasHash = location.hash.slice(1);
  readColors(); size(); measure(); size();
  for (const name of Object.keys(FRAG)) for (const to of name === 'show' ? [null] : name === 'flat' ? [page] : [whole]) { gl.enable(gl.BLEND); pass(name, to, [0, 0, 1, 1], { from: small[0].t, noise: grain, step1: 1, beat: 0, rect: [0, 0, 1, 1], card: colors.card, light: [0, 1], label: [0, 0, 1], accent: [0, 0, 0, 0], glow: [0, 0, 1, 0] }); } // 셰이더는 처음 쓸 때 준비하느라 멈칫한다: 켤 때 한 번씩 써 둔다
  for (const p of sheets) if (p.want) { p.morph.x = 1; p.on = 1; }
  doc.dispatchEvent(new Event('pz-look')); // 판을 새 자리와 새 굵기에 맞춘다 (PZ.crisp)
  // 크롬도 어둡게 하기·오려 내기·녹이기를 처음 쓸 때 그래픽을 준비하느라 0.1~0.2초 멈춘다. 창을 여는 순간이 아니라 켜는 순간에 하도록, 보이지 않게 한 번 써 둔다
  const drill = make('div', 'glassdrill'), part = make('p', ''); part.textContent = '가 1'; const pit = make('div', 'glasspit'); const shades = make('div', 'glassshade'); shades.append(make('i', ''), make('i', '')); const lone = make('div', 'glassshade'), veil = make('div', 'glassshade glassveil'); lone.textContent = '다'; veil.textContent = '라';
  pit.append(make('b', '')); drill.append(part); const warmers = [drill, pit, shades, lone, veil]; doc.body.append(...warmers);
  setTimeout(() => { for (const el of warmers) el.remove(); }, 1000); // 테마가 떠오르는 동안(js/app/theme.js)에는 다른 길로 그려지므로 그 뒤까지 둔다
  doc.fonts.ready.then(() => { if (!stop.signal.aborted) wake(100); });

  const off = () => {
    stop.abort(); seen.disconnect(); ready.disconnect(); sized.disconnect(); cancelAnimationFrame(frame); clearTimeout(thumbTimer);
    const y = scrollY;
    for (const el of doc.querySelectorAll('.glassflip')) el.classList.remove('glassflip');
    for (const el of [...bars, brand, ptitle, ...panes.flatMap((p) => p.els)]) if (el) for (const k of ['transform', 'willChange', 'transformOrigin', 'clipPath', 'maskImage', 'opacity', 'filter', '--lit']) if (k[0] === '-') el.style.removeProperty(k); else el.style[k] = '';
    for (const [el, mark] of homes) { move(mark.parentNode, el, mark); mark.remove(); }
    for (const el of [...warmers, canvas, foot, cbar, tall, probe, thumb]) el.remove();
    root.classList.remove('glass', 'glassopen'); root.style.removeProperty('--glass-top'); root.style.removeProperty('--glass-bottom');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    scrollTo(0, y); doc.dispatchEvent(new Event('pz-look'));
  };
  const setClear = (v) => { clear = v; readColors(); stale = true; wake(0); };
  return { off, setClear, draws: () => draws };
}
