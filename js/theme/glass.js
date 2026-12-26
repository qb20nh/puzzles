// 유리 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 캔버스로 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 유리의 모양만 있다: 뒤가 휘어 보이는 유리 한 장을 막대·단추·창 자리마다 그린다.
// 애플 휴먼 인터페이스 지침의 Materials와 Motion을 따른다: 유리는 조작하는 것에만, 색은 주된 단추 하나에만 넣는다.
import { ROLE, pieces, bounce } from './pieces.js';
import { SHAPE, lerp, smooth, clamp, ready as prepare, shadersOf, start as run } from './theme.js';

/** 바탕에 까는 색의 세기 */
export const TINT = .3;
/** 유리 바탕의 밝기 한계 (0–1): 밝은 유리는 lo보다 어둡지 않게, 어두운 유리는 hi보다 밝지 않게. 앞은 막대와 단추, 뒤는 글이 많은 창. tests/contrast.js가 이 값으로 잰다 */
export const LIMITS = { light: { lo: [.84, .93], hi: [1, 1] }, dark: { lo: [0, 0], hi: [.3, .17] } };

/** 유리를 놓을 곳. css가 둘 이상이면 모두를 감싸는 한 장. deep: 두께 (창은 두껍게), main: 색을 넣는 주된 단추, on: 어느 창 위에 있는지, slide: 자리가 바뀌면 미끄러져 간다 */
const panes = [
  { css: ['.top'], twin: 1 }, { css: ['.playhead .back'], twin: 1 }, { css: ['.creditbar .back'], twin: 1 },
  { css: ['#brules'] }, { css: ['.stagenav'] }, { css: ['.statusinfo'], slide: 1 },
  { css: ['#bcheck'], main: true }, { css: ['#bundo', '#breset', '#bnew'] },
  { css: ['#rulesdlg'], deep: 1, slide: 1 }, { css: ['#stagedlg'], deep: 1, slide: 1 }, { css: ['#themedlg'], deep: 1, slide: 1 }, { css: ['#done'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg', main: true }, { css: ['#choose'], over: '#stagedlg' }, { css: ['#choose .chip.on'], over: '#stagedlg', slide: 1, thumb: true }, { css: ['#stagedlg .btn'], over: '#stagedlg' }, { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' }, { css: ['#themedlg .themeclear'], over: '#themedlg' },
  { css: ['#donenext'], over: '#done', main: true }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  { css: ['#toast'], deep: .4 },
];
/** 캔버스 안에 있는 단추와 아이콘. 글자는 그려진 내용에서 가져와 유리 위에 얹는다 */
const inside = '.key, .retry, .foot button, .cardicon';
/** 은은한 색 바탕 */
const field = `uniform vec3 hue[3]; uniform float tint;
vec3 field(vec2 p) {
  vec2 q = p / view; float k = view.x / view.y; vec3 c = paper;
  c = mix(c, hue[0], tint * smoothstep(.75, 0., length((q - vec2(.05, .08)) * vec2(min(k, 1.), 1))));
  c = mix(c, hue[1], tint * smoothstep(.8, 0., length((q - vec2(1., .45)) * vec2(min(k, 1.), 1))));
  return mix(c, hue[2], tint * smoothstep(.75, 0., length((q - vec2(.2, 1.)) * vec2(min(k, 1.), 1))));
}`;
const frag = (SCENE) => ({
  // 내용. 떠 있는 막대 쪽으로 갈수록 흐려진다 (edge: 위아래 막대의 높이, fade: 그 세기)
  page: SCENE + `uniform sampler2D soft; uniform vec2 edge, fade; uniform float sill;
    void main() {
      float a = max(edge.x > 0. ? smoothstep(edge.x * 1.25, edge.x * .55, at.y) * fade.x : 0., edge.y > 0. ? smoothstep(edge.y * 1.25, edge.y * .4, sill - at.y) * .7 * fade.y : 0.);
      vec3 c = scene(at); if (a > 0.) c = mix(c, mix(texture(soft, at / view).rgb, paper, .72), a);
      o = vec4(c, 1);
    }`,
  // 유리 한 장. 가장자리가 볼록한 두께를 가진 유리로 보고 빛이 꺾이는 대로(스넬의 법칙) 뒤의 장면을 옮겨 읽는다
  glass: SCENE + SHAPE + `uniform sampler2D soft, softer; uniform vec4 rect, accent, glow; uniform vec3 card, ink, label; uniform vec2 light; uniform float r, on, deep, plate, shift, milk, fill, lo, hi, disp; uniform int prism, taps;
    float sd(vec2 p) { return box1(p, rect, r, deep); }
    vec3 behind(vec2 p, float sharp) { vec3 c = mix(texture(soft, p / view).rgb, texture(softer, p / view).rgb, max(deep, plate)); return sharp > 0. ? mix(c, scene(p), sharp) : c; }
    void main() {
      float d = 0., low = 0.; vec2 n = vec2(0);
      for (int i = 0; i < taps; i++) { // 가장자리까지의 거리, 가장자리의 방향, 그림자. sd를 부르는 자리를 하나로 모아야 번역이 빠르다
        vec2 s = i == 1 ? vec2(.75, 0) : i == 2 ? vec2(-.75, 0) : i == 3 ? vec2(0, .75) : i == 4 ? vec2(0, -.75) : vec2(0);
        float v = sd(at + s - (i == 5 ? vec2(0, px * mix(4., 12., deep)) : vec2(0))); if (i == 0) d = v; else if (i == 5) low = v; else n += s * v;
      }
      vec3 back = texture(softer, at / view).rgb; float busy = abs(dot(texture(soft, at / view).rgb - back, Y)); // 뒤가 글자처럼 복잡하면 그림자를 짙게
      float shade = ((.07 + .08 * (1. - dot(back, Y)) + min(busy * .8, .1) + .08 * deep) * exp(-max(low, 0.) / (px * mix(7., 22., deep))) + .05 * exp(-max(d, 0.) / px)) * on * (1. - .82 * plate);
      float cover = clamp(.5 - d, 0., 1.);
      if (cover <= 0.) { o = vec4(0, 0, 0, shade); return; }
      n = normalize(n + 1e-5);
      float w = min(min(rect.z, rect.w) * .5, px * mix(16., 30., deep)), t = clamp(1. + d / w, 0., .985), t4 = t * t * t * t;
      float tall = pow(1. - t4, .25), slope = t * t * t / pow(1. - t4, .75);
      vec3 N = normalize(vec3(n * slope, 1.)), c = vec3(0);
      float sharp = label.z > 0. || plate > 0. ? 0. : smoothstep(.15, .8, t) * mix(.75, .35, deep) * (1. - fill), far = w * mix(.95, .8, deep) * (tall + .35) * on;
      for (int i = 0; i < prism; i++) { // 색마다 꺾이는 정도가 조금씩 달라 가장자리에 무지갯빛이 번진다
        vec3 R = refract(vec3(0, 0, -1), N, 1. / (1.5 + (float(i) - 1.) * disp));
        c += behind(at + R.xy / -R.z * far, sharp) * vec3(i == 0, i == 1, i == 2);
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
});

/** 판 받침의 색: 뒤의 색에 카드 색을 섞는 비율과 그 위에 글자색을 섞는 비율. tests/contrast.js가 이 값으로 잰다 */
export const BED = { light: [.55, .11], dark: [.74, .1] };
const bed = (i) => `mix(${BED.light[i].toFixed(2)}, ${BED.dark[i].toFixed(2)}, night)`;
/** 판의 재질: 두꺼운 색유리. 판은 뒤의 색이 비치는 유리 한 장, 칸은 거기에 얕게 판 자리, 조각은 볼록한 유리, 선은 유리관이다 */
const board = pieces({
  ring: 9, round: 22, puck: 3.9, pop: bounce(.55, 17, 9),
  r: { [ROLE.WELL]: 1.7, [ROLE.BLOCK]: 1.9, [ROLE.REGION]: 1, [ROLE.TILE]: 2.7, [ROLE.SHEET]: 2.4, [ROLE.MOVER]: 2.6, boxed: 2.6, 'bin v0': 2.7, 'seen v0': 2.7 },
  gap: { [ROLE.WELL]: .28, [ROLE.BLOCK]: .4, [ROLE.REGION]: .34, [ROLE.TILE]: .1, [ROLE.MOVER]: .45, boxed: 0, kgrid: 1, 'bin v0': .1, 'seen v0': .1 },
  look: `const vec2 SUN = vec2(-.503, -.864);
float high() { return K.y == MOVER ? 1.7 : K.y == BLOCK ? .7 : 1.; }
vec2 fall() { return shade1 > .5 ? -SUN * 2.2 * px * high() : vec2(0, 10. * px); }
vec4 outer(float d) { float s = .16 * exp(-max(D2, 0.) / (px * 13.)) * smoothstep(42. * px, 20. * px, d) + .10 * exp(-max(d, 0.) / (px * 1.6)), line = halo * clamp(2. - abs(d - 3.5 * px) / px, 0., 1.); return vec4(mix(drop * s, focus, line), mix(s, 1., line)); }
vec4 shadow() { // 색유리의 그림자에는 유리의 색이 비친다
  float r = K.y; if (r == PICK || r == FLAT || r == SHEET || r == REGION) return vec4(0);
  float up = high(), d = D2, a = (.30 * smoothstep(9. * px * up, -2. * px, d) + .14 * smoothstep(2.5 * px, -px, d)) * max(C.a, E.a > 0. ? .4 : 0.);
  return vec4(mix(C.rgb * .45, drop, night > .5 ? 1. : .35) * a, a) * (night > .5 ? 1.5 : 1.);
}
vec4 paint(float d) {
  float r = K.y; vec2 n = N; float lit = dot(n, SUN), line = smoothstep(-1.7 * px, -.2 * px, d), bent = clamp(1. + d / (r == SLAB ? 13. * px : min(min(R.z, R.w), 9. * px)), 0., 1.);
  vec3 back = ground(at - n * bent * bent * 36. * px); // 뒤의 색: 가장자리로 갈수록 꺾여 보인다
  if (r == FLAT) return vec4(C.rgb, 1);
  if (r == SLAB) {
    float t = clamp(1. + d / (13. * px), 0., 1.); vec3 c = mix(back, card, ${bed(0)}); c = mix(c, ink, ${bed(1)});
    c += line * (.10 + .75 * pow(max(lit, 0.), 3.) + .4 * pow(max(-lit, 0.), 4.)) * (night > .5 ? .5 : 1.) + .05 * t * t * max(lit, 0.) * (1. - night); return vec4(c, 1);
  }
  if (r == WELL || r == REGION) { // 유리에 얕게 판 자리: 빛 쪽 가장자리에 그늘, 맞은쪽에 빛
    float t = clamp(1. + d / (6. * px), 0., 1.); vec3 c = C.rgb; bool here = hotOn > 0. && all(lessThan(abs(mouse - R.xy), R.zw));
    c = mix(c, ink, (r == WELL ? .13 : .05) * t * t * max(lit, 0.)); c += line * .5 * max(-lit, 0.) * (night > .5 ? .25 : 1.); if (r == REGION) { c = mix(c, vec3(1), line * .55 * max(lit, 0.)); c = mix(c, ink, .18 * seam(.5 * px)); }
    if (r == WELL) c = fence(c, d); if (here) c = mix(c, focus, .10 * hotOn); return vec4(c, 1);
  }
  if (r == PICK) { float ring = clamp(d + 2.2 * px + .5, 0., 1.), t = clamp(1. + d / (9. * px), 0., 1.); vec3 c = mix(C.rgb, focus, .16 * t * t); return vec4(mix(c, focus, ring), 1); }
  float half1 = K.z == 2. ? K.x : K.z == 3. ? F.z : min(R.z, R.w), w = min(half1, px * (r == MOVER ? 13. : 9.)), t = clamp(1. + d / w, 0., 1.), t3 = t * t * t; vec3 c = C.rgb; float a = C.a;
  if (r == SHEET) { c = C.rgb; a = mix(C.a, min(1., C.a + .28), t3); c = mix(c, vec3(1), line * .5 * max(lit, 0.)); float e = rim(d); a = mix(a, 1., e); c = mix(c, E.rgb, e); return vec4(c * a, a); }
  float dark1 = 1. - dot(c, vec3(.2126, .7152, .0722));
  if (r == BLOCK) { c = joint(mix(c, back, .10 * t + .05)); }
  if (r == MOVER || r == TILE) c *= 1. + .07 * dot((at - R.xy) / R.zw, -SUN); // 두꺼운 색유리는 빛이 빠져나가는 쪽이 밝다
  // 볼록한 유리: 들어온 빛이 맞은편 가장자리에 모여 밝고, 빛 쪽 어깨에 또렷한 반사가 앉는다
  c = mix(c, c * .80, t3 * max(lit, 0.) * .7); c = mix(c, min(c * 1.32 + .08, 1.), t * t * max(-lit, 0.) * .75);
  float shoulder = smoothstep(.30, .62, t) * smoothstep(1., .72, t); c += shoulder * pow(max(lit, 0.), 2.) * mix(.12, .46, dark1);
  c += line * (.10 + .75 * pow(max(lit, 0.), 2.) + .35 * pow(max(-lit, 0.), 3.)) * mix(.35, .8, dark1);
  if (r == TUBE || r == PIPE) { float mid = smoothstep(.55, .05, abs((d + half1 * .78) / half1)); c += mid * .10; }
  if (r == PUCK || r == BEAD) { // 진주와 구슬: 빛 쪽 어깨에 둥근 반사, 맞은쪽 아래로 옅은 그늘
    vec2 q = (at - R.xy) / R.zw; c = mix(c, mix(c, ink, .16), smoothstep(-.1, 1.15, dot(q, -SUN)) * (1. - dark1)); c += smoothstep(.34, .05, length((q - SUN * .52) * vec2(1, 1.25))) * F.w * mix(.0, .55, smoothstep(.55, .95, dark1)); // 글자가 있는 구슬에는 반사를 얹지 않는다
    float e = rim(d); c = mix(c, E.rgb * (1. + .25 * max(-lit, 0.)) + .30 * pow(max(lit, 0.), 3.), e); a = mix(a, 1., e); if (a <= 0.) return vec4(0); }
  return vec4(clamp(c, 0., 1.) * a, a);
}`,
});

/** 그림자. 카드는 마우스를 올리면 조금 더 뜬다 (hot). 판은 흰 받침까지 */
const drops = /** @type {[string, any][]} */ ([
  ['.card', { near: [1, 2, 0, .05], far: [6, 20, 0, .06], hot: [[2, 4, 0, .06], [12, 32, 0, .12]] }], ['.stargets li', { near: [1, 6, 0, .09] }],
  ['#board.blank > .boardph', { ring: 7, body: 'card', far: [8, 30, 4, .1] }], ['.loading', { far: [4, 24, 0, .16] }],
]);
/** 막대의 아이콘 가장자리에서 빛이 도는 쪽이 빛난다. 돌아가는 그러데이션을 CSS로 두면 크롬이 처음 그릴 때 1초 넘게 멈추므로, 그래픽 장치를 거치지 않는 작은 그림에 직접 그린다 */
let lit = /** @type {HTMLCanvasElement | null} */ (null), litWas = '';
const glint = (brand, { dpr, colors, turn }) => {
  if (!lit) { lit = document.createElement('canvas'); lit.className = 'themelit'; litWas = ''; brand.append(lit); }
  const now = [dpr, turn, colors.card].join(); if (now === litWas) return; litWas = now;
  const n = lit.width = lit.height = Math.round(28 * dpr), c = /** @type {CanvasRenderingContext2D} */ (lit.getContext('2d', { willReadFrequently: true }));
  const g = c.createConicGradient((turn - 150) * Math.PI / 180, n / 2, n / 2), tone = (a) => 'rgb(' + colors.card.map((v) => Math.round(v * 255)).join(' ') + ' / ' + a + ')';
  for (const [at, a] of [[0, 0], [60, .85], [120, 0], [180, 0], [240, .5], [300, 0], [360, 0]]) g.addColorStop(at / 360, tone(a));
  c.fillStyle = g; c.beginPath(); c.roundRect(0, 0, n, n, 6.5 * dpr); c.roundRect(dpr, dpr, n - 2 * dpr, n - 2 * dpr, 5.5 * dpr); c.fill('evenodd');
};

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'glass', heavy: 3.2, panes, inside, field, frag, drops, board, glint, off: () => { lit?.remove(); lit = null; },
  colors: (rgb, { solid, sharp, options }) => { // options.clear: 사용자가 고른 것, 없으면 기기의 설정 (js/app/theme.js)
    const hue = (h) => rgb('oklch(var(--field-l) var(--field-c) ' + h + ')');
    return { hue: [...hue(285), ...hue(195), ...hue(45)], tint: sharp ? 0 : TINT, dusty: sharp ? 0 : 1, fill: sharp ? 1 : options.clear ? 0 : .9 };
  },
  press: { size: .09, px: 7, lean: 4 },
  springs: { press: [420, 24], open: [250, 25], close: [330, 34], view: [210, 29] },
  dim: (night) => (night ? .5 : .28),
  edge: (scrolled, view) => scrolled > 0 || view === 'play',
  flip: (l, old, night) => (night ? l > (old ? .5 : .62) : l < (old ? .45 : .33)),
  lay(draw, p, { q, on, inside, plate, pressed, rect, r, own, label, dpr, colors, light, glow, near1, beam, night, calm }) {
    const pal = night ? LIMITS.dark : LIMITS.light, alt = night ? LIMITS.light : LIMITS.dark, deep = p.deep || 0, k = deep === 1 ? 1 : 0, [x, y, w, h] = rect;
    const m = (p.icon ? 14 : inside || plate ? 26 : 46 * (1 + deep)) * dpr, box = [x - m, y - m, w + 2 * m, h + 2 * m], lo = lerp(pal.lo[k], alt.lo[k], p.flip), hi = lerp(pal.hi[k], alt.hi[k], p.flip);
    const card = colors.card.map((v, i) => lerp(v, colors.ink[i], p.flip));
    const knob = night ? card.map((v, i) => lerp(v, colors.ink[i], .26)) : card; // 고른 것은 늘 바탕보다 밝다
    if (p.icon) { draw('icon', box, { ...own, rect, r, on, light: beam, card, hi: pal.hi[0], tilt: [light.x + .5, light.y + .86], glow: [glow.x * dpr, glow.y * dpr, 70 * dpr, calm ? 0 : near1 * .22] }); return; }
    const grown = deep === 1 && p.src ? smooth(0, .5, p.morph.x) : 1;
    const heat = pressed ? glow.on * .3 : p.hot * .07 + (p.grow.x > .01 ? glow.on * .3 * clamp(p.grow.x) : 0);
    draw('glass', box, { ...own, prism: 3, taps: 6,
      rect, r, on: smooth(0, 1, on), deep, plate, disp: calm ? 0 : .045, light: beam, card, lo, hi, fill: p.thumb ? .94 : colors.fill,
      milk: inside ? .4 : plate ? .66 : lerp(.14, .66, deep * grown), label,
      accent: [...colors.main, p.main ? 1 : 0], glow: [glow.x * dpr, glow.y * dpr, 80 * dpr, heat], ...(p.thumb ? { card: knob, ink: knob } : {}),
    });
  },
};
export const ready = (work, idle) => prepare(skin, undefined, idle), shaders = () => shadersOf(skin);
export const start = (how) => run(skin, how);
