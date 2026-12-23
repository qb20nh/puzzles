// 프루티거 에어로 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 모양만 있다.
// 2000년대 중반의 화면: 맑은 하늘과 풀밭, 물방울, 빛의 띠, 위쪽 반이 밝게 번들거리는 젤 단추, 뒤가 흐리게 비치는 유리 창틀.
// 풍경은 그림 파일이 아니라 셰이더가 크기와 색이 바뀔 때 한 번만 그려 둔다(wall). 물방울만 굴리는 만큼 천천히 따라 움직인다
import { GLSL, SHAPE, smooth, clamp, ready as prepare, start as run } from './theme.js';

/** 풍경과 유리의 밝기 한계 (0–1). 글이 바로 얹히므로 밝은 풍경은 lo보다 어둡지 않게, 어두운 풍경은 hi보다 밝지 않게. tests/contrast.js가 이 값으로 잰다 */
export const LIMITS = { light: { lo: .84, hi: 1 }, dark: { lo: 0, hi: .24 } };
/** 단추의 번들거림: 위쪽 반에 섞는 흰색과 아래쪽에 섞는 검은색의 가장 큰 비율. tests/contrast.js가 이 값으로 잰다 */
export const GLOSS = { light: [.16, .1], dark: [.12, .05] };

const panes = [
  { css: ['.playhead .back'] }, { css: ['.creditbar .back'] }, { css: ['#brules'] },
  { css: ['#bprev'] }, { css: ['#bstage'] }, { css: ['#bnext'] },
  { css: ['#bcheck'] }, { css: ['#bundo'] }, { css: ['#breset'] }, { css: ['#bnew'] },
  { css: ['#rulesdlg'], deep: 1 }, { css: ['#stagedlg'], deep: 1 }, { css: ['#themedlg'], deep: 1 }, { css: ['#done'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg' }, { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' }, { css: ['#stagedlg .sheetactions .btn'], over: '#stagedlg' },
  ...[1, 2, 3].map((i) => ({ css: [`#choose .chip:nth-child(${i})`], over: '#stagedlg', pick: '.on' })),
  { css: ['#donenext'], over: '#done' }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  { css: ['#toast'], deep: .4 },
];
const inside = '.card, .key, .tkey, .retry, .foot button, .cardicon';

const LUMA = `uniform float lo, hi;
// 어두우면 먼저 그 색 그대로 밝히고, 그래도 모자란 만큼만 흰색을 섞는다: 흰색만 섞으면 하늘빛이 바랜다
vec3 tame(vec3 c) { const vec3 K = vec3(.2126, .7152, .0722); float l = dot(c, K); if (l < lo) { c = min(c * mix(1., lo / max(l, .05), .6), 1.); l = dot(c, K); } return l < lo ? mix(c, vec3(1), (lo - l) / (1. - l)) : l > hi ? c * hi / l : c; }`;
// 반복 횟수를 실행할 때 정한다(airy는 여기서 늘 1). 수를 바로 적으면 번역기가 반복문을 모두 펼쳐 켜는 데 3초가 더 든다
const TIMES = 'int times(float n) { return int(n * airy + .5); }';
// 물방울: 둘레가 밝고 속은 비며, 왼쪽 위에 창문 모양 빛이 맺힌다. 굴리면 큰 것일수록 많이 움직인다
const field = `uniform sampler2D wall; uniform float airy, day;
const vec4 DROPS[8] = vec4[8](vec4(.075, .47, .052, .10), vec4(.93, .16, .036, .07), vec4(.88, .62, .075, .16), vec4(.03, .78, .030, .05), vec4(.13, 1.02, .062, .13), vec4(.97, .98, .026, .05), vec4(.80, .07, .018, .03), vec4(.015, .14, .022, .04));
${TIMES}
vec3 field(vec2 p) {
  vec3 c = texture(wall, p / view).rgb; if (airy <= 0.) return c;
  for (int i = 0; i < times(8.); i++) {
    vec4 b = DROPS[i]; float R = b.z * min(view.x * .8, view.y); vec2 m = vec2(b.x * view.x, (mod(b.y - roll / view.y * b.w + .2, 1.4) - .2) * view.y), v = (p - m) / R; float d = length(v);
    if (d > 1.03) continue;
    float in1 = smoothstep(1.02, .98, d), rim = pow(d, 7.), shine = smoothstep(.34, .05, length((v - vec2(-.38, -.46)) * vec2(1., 1.5))), low = smoothstep(.75, 0., length(v - vec2(.3, .5)));
    vec3 hue = mix(vec3(.75, .95, 1.), mix(vec3(1., .85, .95), vec3(.85, 1., .8), .5 + .5 * v.x), .5 + .5 * v.y);
    c = mix(c, mix(c, hue, day > .5 ? .8 : .35), in1 * (rim * .75 + .07)); c += in1 * (shine * .8 + low * .10) * (1. - c) * (day > .5 ? 1. : .3);
  }
  return c;
}`.replace('uniform sampler2D wall;', 'uniform sampler2D wall; uniform float roll;');

/** 풍경. 높이를 1로 하는 좌표에서 그리므로 좁은 화면에서도 언덕과 구름의 모양이 눌리지 않는다 */
const wall = GLSL + LUMA + `in vec2 at; out vec4 o; uniform vec2 view; uniform vec3 paper, high1, low1, far1, near2, tip; uniform float day, airy;
${TIMES}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); // 네 귀퉁이를 한꺼번에 셈한다: 하나씩 하면 번역이 네 배로 길어져 켜는 데 몇 초가 더 든다
  vec4 x = fract((i.x + vec4(0, 1, 0, 1)) * .1031), y = fract((i.y + vec4(0, 0, 1, 1)) * .1031), d = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33); vec4 n = fract((x + y + 2. * d) * (x + d)); return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < times(6.); i++) { s += a * value(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .5; } return s; }
float hill(float x, float y0, float a, float k, float t) { return y0 + a * sin(x * k + t) + a * .35 * sin(x * k * 2.3 + t * 1.7); }
void main() {
  if (airy <= 0.) { o = vec4(paper, 1); return; }
  float k = view.x / view.y; vec2 q = at / view, s = vec2((q.x - .5) * k, q.y), sun = vec2(.30 * k, .13);
  vec3 c = mix(high1, low1, smoothstep(0., .72, q.y));
  float ds = length(s - sun);
  if (day > .5) {
    c += (vec3(1., .99, .9) - c) * (exp(-ds * 5.) * .9 + exp(-ds * 1.6) * .35);
    vec2 w = s * vec2(1.5, 3.4) + vec2(4., 1.); float f = fbm(w + .5 * fbm(w * 1.7)), puff = smoothstep(.50, .78, f) * smoothstep(.02, .22, q.y) * smoothstep(.68, .42, q.y);
    float under = fbm(w + vec2(-.06, -.16)); c = mix(c, mix(vec3(.86, .94, .99), vec3(1), clamp(.75 + (f - under) * 3., 0., 1.)), puff * .92);
  } else {
    vec2 g = floor(at / 3.), h2 = vec2(hash(g), hash(g + 7.)); c += step(.9972, h2.x) * h2.y * smoothstep(.75, .2, q.y) * .8;
    for (int i = 0; i < times(3.); i++) { // 밤에는 오로라의 장막
      float n = float(i), y0 = .30 + .07 * n + .07 * sin(s.x * (1.7 + n * .5) + n * 2.1) + .03 * sin(s.x * 5. + n), up = y0 - q.y, fold = .55 + .45 * fbm(vec2(s.x * 9. + n * 5., n));
      c += mix(vec3(.10, .85, .55), vec3(.15, .55, .95), clamp(up * 3.5 + n * .2, 0., 1.)) * fold * smoothstep(-.012, .02, up) * exp(-max(up, 0.) * 6.) * .62;
    }
  }
  for (int i = 0; i < times(4.); i++) { // 하늘을 가로지르는 빛의 띠: 한쪽은 또렷하고 다른 쪽은 사라진다
    float n = float(i), y0 = .52 + .10 * sin(s.x * 1.5 + 1.2 + n * .33) - .05 * n * cos(s.x * .9 + .4), d = q.y - y0;
    c += (vec3(1) - c) * (smoothstep(-.0015, .0015, d) * exp(-max(d, 0.) * 16.) * .22 + exp(-abs(d) * 420.) * .4) * (day > .5 ? 1. : .16);
  }
  float a1 = hill(s.x, .755, .035, 2.1, .9), a2 = hill(s.x, .875, .050, 1.5, 3.6), e = 1.2 / view.y;
  float t1 = q.y - a1, t2 = q.y - a2;
  vec3 g1 = mix(mix(far1, low1, .35), far1, smoothstep(0., .12, t1)) + .05 * (fbm(s * 26.) - .5);
  c = mix(c, g1 + tip * .16 * exp(-max(t1, 0.) * 60.), smoothstep(-e, e, t1));
  // 앞의 풀밭: 가는 풀잎이 위로 휘어 자라고, 볕이 드는 꼭대기가 밝다
  float bow = 1.5 * value(vec2(s.x * 7., q.y * 9.)), tuft = .55 * value(vec2(s.x * 300. + bow * 9. + q.y * 60., q.y * 34.)) + .45 * value(vec2(s.x * 130. - bow * 7. - q.y * 50., q.y * 20.)), tall = .012 * pow(value(vec2(s.x * 330., 3.)), 2.) + .008 * value(vec2(s.x * 80., 8.)); t2 += tall;
  float roll1 = smoothstep(0., .16, t2); vec3 g2 = mix(near2 + tip * .22, near2, roll1); g2 *= 1. + (tuft - .5) * mix(.25, .55, roll1); g2 += max(tuft - .62, 0.) * .5 * tip; g2 += tip * .20 * smoothstep(.55, .75, fbm(s * vec2(3., 7.) + 9.)) * (1. - roll1 * .5);
  c = mix(c, g2, smoothstep(-e, e, t2));
  if (day > .5) for (int i = 1; i < times(6.); i++) { // 렌즈에 맺힌 빛
    float n = float(i); vec2 m = sun + (vec2(0, .5) - sun) * (.35 * n + .1 * sin(n * 4.)); float R = .018 + .028 * abs(sin(n * 2.3)), d = length(s - m) / R;
    c += (1. - c) * smoothstep(1., .93, d) * (.05 + .10 * d * d) * mix(vec3(.8, 1., .9), vec3(1., .95, .75), fract(n * .37));
  }
  o = vec4(tame(clamp(c, 0., 1.)), 1);
}`;

const frag = (SCENE) => ({
  wall,
  // 내용. 풍경 위의 글자 둘레는 뿌옇게 밝혀(밤에는 어둡게) 어떤 풍경 위에서도 또렷하게 한다: 그 시절 창 제목의 뒤에 있던 빛
  page: SCENE + `uniform vec3 halo;
    void main() {
      vec4 t = content(at); vec3 g = ground(at); float a = 0.;
      if (go.z >= 1.) for (int i = 0; i < 12; i++) { float w = float(i) * 2.3999; a += texture(page, (at + vec2(cos(w), sin(w)) * px * (1.5 + .55 * float(i))) / view).a * (1. - float(i) * .055); }
      g = mix(g, halo, min(a * .16, .72)); o = vec4(t.rgb + g * (1. - t.a), 1);
    }`,
  // 위아래 막대: 뒤가 흐리게 비치는 유리 띠. 안쪽 끝에 밝은 줄과 어두운 줄이 나란히 있다
  over: SCENE + LUMA + `uniform sampler2D softer; uniform vec2 edge, fade; uniform vec3 pane1; uniform float clear;
    void main() {
      float up = edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0., low = edge.y > 0. ? clamp(at.y - view.y + edge.y + .5, 0., 1.) * fade.y : 0., a = max(up, low); if (a <= 0.) discard;
      float y = up > 0. ? at.y / edge.x : (at.y - view.y + edge.y) / edge.y, d = up > 0. ? edge.x - at.y : at.y - view.y + edge.y;
      vec3 c = mix(texture(softer, at / view).rgb, pane1, clear); c = mix(c, vec3(1), (y < .5 ? .30 - .28 * y : .04) * (hi < 1. ? .16 : 1.)); c = tame(c);
      c = mix(c, vec3(1), smoothstep(2., 1.4, d / px) * step(1., d / px) * (hi < 1. ? .18 : .8)); c = mix(c, vec3(0, .12, .2), smoothstep(1.1, .9, d / px) * (hi < 1. ? .6 : .32));
      o = vec4(c, 1) * a;
    }`,
  // 젤 단추. 위쪽 반은 둥글게 번들거리고 아래에서는 빛이 올라온다. 올리면 하늘빛으로 달아오르고, 누르면 빛이 꺼지며 들어간다
  gel: SCENE + SHAPE + `uniform vec4 rect; uniform vec3 body, rim, warm, label; uniform vec2 gloss, spot; uniform float r, on, hot, down, off, shift, fall, night;
    void main() {
      float d = box1(at, rect, r, 0.), cover = clamp(.5 - d, 0., 1.); vec2 q = (at - rect.xy) / rect.zw;
      float under1 = off > .5 ? 0. : (1. - down) * .22 * smoothstep(3. * px, -1.5 * px, box1(at - vec2(0, 1.3 * px), rect, r, 0.)); vec3 aura = warm * hot * .55 * exp(-max(d, 0.) / (3.2 * px)); float aa = hot * .55 * exp(-max(d, 0.) / (3.2 * px));
      vec4 base = vec4(0, 0, 0, under1) * (1. - aa) + vec4(aura, aa);
      vec4 t = label.z > 0. ? texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, fall)) / view) : vec4(0);
      if (cover <= 0.) { o = base * on; return; }
      float split = .5 + .045 * cos((q.x - .5) * 3.1416), lit = 1. - down * .75; vec3 c = body;
      float top = smoothstep(split + .012, split - .012, q.y);
      c = mix(c, vec3(1), top * gloss.x * mix(1., .45, q.y / split) * lit);
      c = mix(c, vec3(0), (1. - top) * gloss.y * (1. - smoothstep(split, 1., q.y)) + down * .06);
      vec2 b = (at - vec2(rect.x + rect.z * .5, rect.y + rect.w * 1.02)) / vec2(rect.z * .55, rect.w * .55); c = mix(c, mix(vec3(1), warm, .55), exp(-dot(b, b) * 2.2) * mix(.16, .42, hot) * lit * gloss.x * 2.6);
      vec2 g = (at - spot) / (70. * px); c = mix(c, mix(vec3(1), warm, .5), hot * exp(-dot(g, g)) * gloss.x * .9);
      c -= down * .10 * exp(d / (3. * px) * 1.) * smoothstep(.6, 0., q.y);
      float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); c = mix(c, vec3(1), in1 * mix(.75, .3, q.y) * lit * (night > .5 ? .28 : 1.) * (1. - off));
      c = mix(c, mix(rim, warm * .7, hot * .5), smoothstep(-1.4 * px, -.6 * px, d) * (off > .5 ? .45 : 1.));
      c = c * (1. - t.a) + t.rgb;
      o = vec4(c * cover, cover) + base * (1. - cover); o *= on;
    }`,
  // 유리 판 한 장: 카드, 알림, 그리고 창. 창은 유리 틀 안에 불투명한 속이 있다. head: 속이 시작하는 높이 (0이면 속이 없다)
  pane: SCENE + SHAPE + LUMA + `uniform sampler2D softer; uniform vec4 rect; uniform vec3 body, pane1, rim, warm, label; uniform float r, on, hot, down, head, solid1, clear, deep, shift, fall;
    void main() {
      float d = box1(at, rect, r, 0.), cover = clamp(.5 - d, 0., 1.), n = hi < 1. ? 1. : 0.;
      float dark = mix(.16, .34, deep) * (1. + n * .6) * smoothstep(mix(9., 26., deep) * px, -mix(6., 18., deep) * px, box1(at - vec2(0, mix(3., 9., deep) * px), rect, r, 0.)) + .22 * exp(-max(d, 0.) / (1.2 * px)), aa = hot * .6 * exp(-max(d, 0.) / (4. * px));
      vec4 base = vec4(warm * aa, aa + dark * (1. - aa));
      if (cover <= 0.) { o = base * on; return; }
      vec2 q = (at - rect.xy) / rect.zw; vec3 back = texture(softer, at / view).rgb, c = mix(back, pane1, clear);
      float slant = (at.x - rect.x) + (at.y - rect.y) * .75, wide = rect.z + rect.w * .75, s = slant / wide; // 유리를 비스듬히 지나는 빛
      float streak = smoothstep(.10, .13, s) * smoothstep(.36, .30, s) + .6 * smoothstep(.42, .44, s) * smoothstep(.52, .49, s) + .4 * smoothstep(.72, .75, s) * smoothstep(.95, .85, s);
      if (head > 0.) {
        c = mix(c, vec3(1), (streak * .20 + .22 * exp(-(at.y - rect.y) / (15. * px))) * (1. - n * .78)); c = tame(c);
        vec4 inner = vec4(rect.x + 8. * px, head, rect.z - 16. * px, rect.y + rect.w - 8. * px - head); float e = box1(at, inner, 3. * px, 0.);
        c = mix(c, vec3(1), smoothstep(2.4 * px, 1.6 * px, e) * (n > .5 ? .16 : .7)); c = mix(c, rim, smoothstep(1.4 * px, .6 * px, e) * .85); c = mix(c, body, clamp(.5 - e, 0., 1.));
      } else {
        c = mix(c, body, solid1); float split = .46 + .07 * cos((q.x - .35) * 2.6), top = smoothstep(split + .01, split - .01, q.y);
        c = mix(c, vec3(1), top * mix(.55, .12, q.y / split) * (n > .5 ? .10 : 1.)); c = mix(c, pane1, (1. - top) * .16 * (1. - q.y)); c = mix(c, warm, hot * (.06 + .16 * smoothstep(.45, 1., q.y)) * (n > .5 ? .8 : 1.)); c = mix(c, vec3(0), down * .05); c = tame(c);
      }
      float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); c = mix(c, vec3(1), in1 * (n > .5 ? .24 : .85));
      c = mix(c, mix(rim, warm * .8, hot * .6), smoothstep(-1.4 * px, -.6 * px, d) * .9);
      vec4 t = label.z > 0. ? texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, fall)) / view) : vec4(0); c = c * (1. - t.a) + t.rgb;
      o = (vec4(c * cover, cover) + base * (1. - cover)) * on;
    }`,
  // 목록의 아이콘: 유리구슬 같은 판 위의 그림. 바닥에 비친 모습이 아래로 사라진다
  icon: SCENE + SHAPE + `uniform vec4 rect; uniform vec3 card, rim, label; uniform float r, on, hot, shift, fall, night;
    vec4 pic(vec2 p) { return texture(page, (label.xy + (p - label.xy) / label.z - vec2(shift, fall)) / view); }
    vec3 tile(vec2 p) {
      vec2 q = (p - rect.xy) / rect.zw; vec3 c = mix(card, mix(rim, card, .55), smoothstep(.1, 1., q.y) * .55); vec4 t = pic(p); c = c * (1. - t.a) + t.rgb;
      float split = .5 + .10 * cos((q.x - .5) * 3.1416); c = mix(c, vec3(1), smoothstep(split + .012, split - .012, q.y) * mix(.62, .16, q.y / split) * (night > .5 ? .34 : .9));
      vec2 b = (q - vec2(.5, 1.05)) / vec2(.6, .4); return mix(c, vec3(1), exp(-dot(b, b) * 2.) * (night > .5 ? .12 : .4) + hot * .10);
    }
    void main() {
      float base1 = rect.y + rect.w + 1.5 * px, d = box1(at, rect, r, 1.), cover = clamp(.5 - d, 0., 1.);
      vec3 c = vec3(0); float a = 0.;
      if (at.y > base1 - px) { vec2 m = vec2(at.x, 2. * base1 - at.y); float e = clamp(.5 - box1(m, rect, r, 1.), 0., 1.) * .34 * pow(max(0., 1. - (at.y - base1) / (rect.w * .30)), 1.6); if (e > 0.) { c = tile(m) * e; a = e; } }
      float dark = .20 * exp(-max(box1(at - vec2(0, px), rect, r, 1.), 0.) / (1.6 * px)) * (1. - a); a += dark;
      if (cover > 0.) { vec3 f = tile(at); float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); f = mix(f, vec3(1), in1 * (night > .5 ? .3 : .8)); f = mix(f, rim * .85, smoothstep(-1.4 * px, -.6 * px, d)); c = c * (1. - cover) + f * cover; a = a * (1. - cover) + cover; }
      o = vec4(c, a) * on;
    }`,
});

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'aero', panes, inside, field, frag, wall: true, pop: .93, enter: 36, pace: { hot: 170, came: 220, left: 140, sheet: 190 },
  drops: [['#board.blank > .boardph, #board:not(.blank) > .board', { ring: 9, body: 'card', near: [1, 2, 0, .30], far: [7, 24, 0, .22] }]],
  colors: (rgb, { solid, sharp }) => {
    const night = rgb('var(--ink)')[0] > .5, L = night ? LIMITS.dark : LIMITS.light, plain = solid || sharp;
    return { main: rgb('var(--accent)'), high1: rgb('var(--sky)'), low1: rgb('var(--haze)'), far1: rgb('var(--hill)'), near2: rgb('var(--grass)'), tip: rgb('var(--tip)'), pane1: rgb('var(--glass)'), rim: rgb('var(--rim)'), warm: rgb('var(--warm)'), halo: rgb('var(--paper)'),
      day: night ? 0 : 1, night: night ? 1 : 0, airy: sharp ? 0 : 1, lo: L.lo, hi: L.hi, clear: plain ? 1 : .42, dusty: sharp ? 0 : 1 };
  },
  press: { size: .02, px: 2, lean: 0 },
  springs: { press: [620, 32], open: [300, 27], close: [900, 58], view: [300, 34] },
  dim: (night) => (night ? .45 : .22),
  edge: (scrolled) => scrolled > 0,
  read(rgb, p, el) {
    const s = getComputedStyle(el);
    p.tint = rgb(s.getPropertyValue('--fill') || 'var(--card)'); p.off = /** @type {any} */ (el).disabled ? 1 : 0;
    if (p.deep === 1) { // 창: 제목은 유리 틀 위에, 나머지는 불투명한 속에
      const title = /** @type {HTMLElement | null} */ (el.querySelector('.sheettitle, .donebig'));
      p.head = Math.max(8, title ? title.offsetTop + title.offsetHeight + 7 - el.scrollTop : 8);
    }
  },
  lay(draw, p, { q, on, inside: within, rect, r, own, label, dpr, colors, night, glow }) {
    const [x, y, w, h] = rect, see = smooth(0, 1, on), hot = p.off ? 0 : p.hot, down = clamp(p.grow.x), text = within ? label : [0, 0, 0];
    const box = (m) => [x - m, y - m, w + 2 * m, h + 2 * m];
    if (p.icon) { draw('icon', [x - 5 * dpr, y - 5 * dpr, w + 10 * dpr, h * 1.32 + 5 * dpr], { ...own, label, rect, r, on: see, hot }); return; }
    const card = !!p.els[0]?.classList.contains('card'), sheet = p.deep === 1;
    if (p.deep || card) {
      const m = (sheet ? 60 : 24) * dpr;
      draw('pane', box(m), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, hot: card ? hot : 0, down: card ? down : 0, deep: sheet ? 1 : 0, solid1: card ? .86 : .8, head: sheet ? y + p.head * (q.box[3] / Math.max(p.box[3], 1)) * dpr : 0 });
      return;
    }
    draw('gel', box(16 * dpr), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, gloss: GLOSS[night ? 'dark' : 'light'], hot, down, off: p.off || 0, spot: [glow.x * dpr, glow.y * dpr] });
  },
};
export const ready = () => prepare(skin);
export const start = (how) => run(skin, how);
