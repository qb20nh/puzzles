// 프루티거 에어로 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 모양만 있다.
// 2000년대 중반의 화면: 짙푸른 하늘과 뭉게구름, 물가의 유리 도시, 볕이 든 풀잎, 떠다니는 물방울, 위쪽 반이 번들거리는 젤 단추, 뒤가 흐리게 비치는 유리.
// 풍경은 그림 파일이 아니라 셰이더가 크기와 색이 바뀔 때 한 번만 그려 둔다(wall). 글은 풍경에 바로 얹지 않고 모두 유리 위에 두므로 풍경은 제 빛깔을 그대로 낸다.
// 물방울만 살아 움직인다(air). 조작이 멈추면 몇 초에 걸쳐 잦아들어, 가만히 있으면 아무것도 그리지 않는다
import { GLSL, SHAPE, smooth, clamp, ready as prepare, start as run } from './theme.js';

/** 글이 얹히는 유리의 밝기 한계 (0–1). 뒤의 풍경이 어떻든 밝은 유리는 lo보다 어둡지 않게, 어두운 유리는 hi보다 밝지 않게. tests/contrast.js가 이 값으로 잰다 */
export const LIMITS = { light: { lo: .84, hi: 1 }, dark: { lo: 0, hi: .24 } };
/** 단추의 번들거림: 위쪽 반에 섞는 흰색과 아래쪽에 섞는 검은색의 가장 큰 비율. tests/contrast.js가 이 값으로 잰다 */
export const GLOSS = { light: [.16, .1], dark: [.12, .05] };

/** 블록에 적힌 숫자 자리에 남기는 광택의 비율. tests/contrast.js가 이 값으로 잰다 */
export const QUIET = .25;

const panes = [
  { css: ['.playhead .titlebar', '.playhead .stagenav', '.statusinfo'], plate: 1, pad: 10 }, { css: ['#bcheck', '#bundo', '#breset', '#bnew'], plate: 1, pad: 10 }, // 옆 칸의 유리판
  { css: ['.playhead .back'] }, { css: ['.creditbar .back'] }, { css: ['#brules'] },
  { css: ['#bprev'] }, { css: ['#bstage'] }, { css: ['#bnext'] },
  { css: ['#bcheck'] }, { css: ['#bundo'] }, { css: ['#breset'] }, { css: ['#bnew'] },
  { css: ['#rulesdlg'], deep: 1 }, { css: ['#stagedlg'], deep: 1 }, { css: ['#themedlg'], deep: 1 }, { css: ['#done'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg' }, { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' }, { css: ['#stagedlg .sheetactions .btn'], over: '#stagedlg' },
  ...[1, 2, 3].map((i) => ({ css: [`#choose .chip:nth-child(${i})`], over: '#stagedlg', pick: '.on' })),
  { css: ['#donenext'], over: '#done' }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  { css: ['#toast'], deep: .4 },
];
const BLOCKS = '.kpiece rect:not(.ksel), .tblock rect'; // 판 위의 블록: 광택만 얹는다
const inside = BLOCKS + ', .lead, .pagetitle, .creditlist, .msg:not(:empty), .foot, .card, .key, .tkey, .retry, .foot button, .cardicon';

/** 내용 안에서 누를 수 없는 유리판에 놓는 글 */
const PLATES = '.lead, .pagetitle, .creditlist, .msg, .foot';

const LUMA = `uniform float lo, hi;
// 어두우면 먼저 그 색 그대로 밝히고, 그래도 모자란 만큼만 흰색을 섞는다: 흰색만 섞으면 하늘빛이 바랜다
vec3 tame(vec3 c) { const vec3 K = vec3(.2126, .7152, .0722); float l = dot(c, K); if (l < lo) { c = min(c * mix(1., lo / max(l, .05), .6), 1.); l = dot(c, K); } return l < lo ? mix(c, vec3(1), (lo - l) / (1. - l)) : l > hi ? c * hi / l : c; }`;
// 반복 횟수를 실행할 때 정한다(airy는 여기서 늘 1). 수를 바로 적으면 번역기가 반복문을 모두 펼쳐 켜는 데 3초가 더 든다
const TIMES = 'int times(float n) { return int(n * airy + .5); }';
// 물방울. 속은 뒤가 조금 커져 비치고, 가장자리로 갈수록 뒤집힌 풍경과 무지갯빛 막이 진해진다. drops: 자리(화소), 반지름, 터진 정도(0–1). bend: 움직이는 쪽으로 늘어난 만큼
const COUNT = 12;
const field = `uniform sampler2D wall; uniform float airy, day; uniform vec4 drops[${COUNT}]; uniform vec2 bend[${COUNT}];
${TIMES}
vec3 field(vec2 p) {
  vec3 c = texture(wall, p / view).rgb; if (airy <= 0.) return c;
  for (int i = 0; i < times(${COUNT}.); i++) {
    vec4 b = drops[i]; vec2 v = p - b.xy, u = bend[i]; float R = b.z * (1. + b.w * .35), far = dot(v, v); if (R < 1. || far > R * R * 1.7) continue;
    float l = length(u) + 1e-5; vec2 n = u / l; float along = dot(v, n); v += n * along * (1. / (1. + l) - 1.) + (v - n * along) * (l * .5); v /= R;
    float d = length(v), edge = 1.6 / R, in1 = smoothstep(1., 1. - edge * 1.4, d), lit = day > .5 ? 1. : .55; if (d > 1.02) continue;
    float rim = pow(min(d, 1.), 6.), thin = pow(min(d, 1.), 2.4), live = pow(1. - b.w, 4.);
    vec3 back = texture(wall, (b.xy + v * R * (.82 + .18 * d * d)) / view).rgb, flip = texture(wall, clamp((b.xy - v * R * 2.4) / view, .002, .998)).rgb; // 물방울 안쪽 벽에 맺힌 풍경은 거꾸로 선다
    vec3 film = .5 + .5 * cos(6.2832 * (vec3(0., .33, .67) + d * 1.15 + v.y * .28 + v.x * .16)); film = mix(vec3(.72, .93, 1.), film, .55);
    vec3 g = mix(back, flip, rim * .55); g = mix(g, film, (rim * .62 + thin * .12) * lit); g += (1. - g) * smoothstep(.20, 0., abs(d - .93)) * .30 * lit;
    vec2 w = (v - vec2(-.40, -.50)) * mat2(.80, -.60, .60, .80); float pane = smoothstep(.33, .24, abs(w.x)) * smoothstep(.20, .12, abs(w.y + w.x * w.x * .9)) * (1. - .55 * smoothstep(.03, .0, abs(w.x + .02)));
    g += (1. - g) * pane * (day > .5 ? .92 : .50); g += (1. - g) * smoothstep(.32, .0, length((v - vec2(.42, .55)) * vec2(1., 1.4))) * .38 * lit; g += (1. - g) * smoothstep(.09, .03, length(v - vec2(.60, .30))) * .7 * lit;
    c = mix(c, g, in1 * live);
    if (b.w > 0.) { float a = atan(v.y, v.x) * 1.5915, k = abs(fract(a) - .5), m = floor(a), q = length(vec2(d - .55 - b.w * .42, k * .9)); c += (1. - c) * smoothstep(.11, .04, q * (1. + b.w)) * (1. - b.w); } // 터지면 잔방울이 흩어진다
  }
  return c;
}`;

/** 풍경의 네 겹(뒤부터: 하늘, 물가, 언덕, 풀밭)이 함께 쓰는 머리. 하나로 합치면 번역이 한 줄로 밀려 처음 켤 때 3초가 넘게 걸린다. 높이를 1로 하는 좌표(s)에서 그리므로 좁은 화면에서도 구름과 언덕의 모양이 눌리지 않는다 */
const LAND = GLSL + `in vec2 at; out vec4 o; uniform vec2 view; uniform vec3 paper, high1, low1, far1, near2, tip; uniform float day, airy, px;
${TIMES}
float hash(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); // 네 귀퉁이를 한꺼번에 셈한다: 하나씩 하면 번역이 네 배로 길어져 켜는 데 몇 초가 더 든다
  vec4 x = fract((i.x + vec4(0, 1, 0, 1)) * .1031), y = fract((i.y + vec4(0, 0, 1, 1)) * .1031), d = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33); vec4 n = fract((x + y + 2. * d) * (x + d)); return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < times(6.); i++) { s += a * value(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .5; } return s; }
float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0., 1.)); }
void over(inout vec4 c, vec3 v, float a) { c = c * (1. - a) + vec4(v * a, a); } // 앞의 겹은 비치는 만큼(알파)을 함께 적는다
`;

/** 하늘. 물에 비친 것도 뒤집은 자리에서 같은 식으로 한 번만 셈한다 */
const wall = LAND + `void main() {
  if (airy <= 0.) { o = vec4(paper, 1); return; }
  float k = view.x / view.y, e = 1. / view.y, SEA = .640; vec2 q = at / view, s = vec2((q.x - .5) * k, q.y), sun = vec2(min(.30 * k, .42), .15), r = s;
  bool lit = day > .5; float deep = max(s.y - SEA, 0.), wet = step(SEA, s.y); // 물에 비친 것: 뒤집고 잔물결로 흔든다
  if (wet > 0.) { float w = value(vec2(s.x * 16., s.y * 260.)) - .5; r = vec2(s.x + w * (.006 + deep * .10), SEA - deep * 1.9 - abs(w) * .02); }
  // 하늘
  vec3 c = mix(high1, low1, pow(smoothstep(-.05, SEA + .02, r.y), 1.25)); float ds = length(r - sun);
  if (lit) {
    c += (vec3(1., .99, .90) - c) * (exp(-ds * 13.) * .95 + exp(-ds * 3.2) * .38);
    // 뭉게구름: 위는 둥글게 부풀고 아래는 반듯하다. 해 쪽이 희고 반대쪽은 푸른 그늘이 진다
    vec2 w = vec2(r.x * 2.3 + 7.3, r.y * 4.3); w += .22 * vec2(value(w * 2.2), value(w * 2.2 + 9.)); vec3 puffs = vec3(0); for (int i = 0; i < times(3.); i++) puffs += fbm(i == 0 ? w : i == 1 ? w + vec2(.10, -.13) : vec2(r.x * 1.3 - r.y * 1.8, r.y * 9. + r.x * 2.) + 20.) * vec3(i == 0, i == 1, i == 2); // 세 번 부르면 번역이 세 배로 길어진다
    float f = puffs.x, side = puffs.y, place = smoothstep(.02, .20, r.y) * smoothstep(.62, .40, r.y), need = mix(.70, .50, place), puff = smoothstep(need, need + .11, f) * smoothstep(.62, .50, r.y);
    float shade = clamp(.62 + (f - side) * 4.2, 0., 1.); vec3 cloud = mix(mix(high1, vec3(.80, .90, .98), .72), vec3(1.), shade); cloud = mix(cloud, vec3(1., .98, .92), exp(-ds * 4.) * .6); c = mix(c, cloud, puff * .96);
    c += (1. - c) * smoothstep(.55, .85, puffs.z) * smoothstep(.40, .05, r.y) * .32; // 높은 새털구름
  } else {
    vec2 g = floor(vec2(r.x, r.y) / (3. * e)), h2 = vec2(hash2(g), hash2(g + 7.)); c += step(.9965, h2.x) * h2.y * smoothstep(.60, .10, r.y) * .95;
    float dm = length(r - sun); c += vec3(.55, .75, .95) * exp(-dm * 9.) * .34; c = mix(c, vec3(.93, .97, 1.) * (.86 + .14 * value(r * 60.)), smoothstep(.034, .034 - 1.6 * e, dm)); // 달
    for (int i = 0; i < times(3.); i++) { // 오로라의 장막
      float n = float(i), y0 = .30 + .07 * n + .07 * sin(r.x * (1.7 + n * .5) + n * 2.1) + .03 * sin(r.x * 5. + n), up = y0 - r.y, fold = .30 + .95 * value(vec2(r.x * 22. + n * 5. + up * 3., n)) * (.5 + value(vec2(r.x * 70., n)));
      c += mix(vec3(.12, .95, .58), vec3(.24, .42, 1.), clamp(up * 4.2 + n * .22, 0., 1.)) * fold * smoothstep(-.012, .02, up) * exp(-max(up, 0.) * 5.2) * .62;
    }
  }
  o = vec4(clamp(c, 0., 1.), 1);
}`;

/** 물가 너머의 산과 유리 도시, 물빛과 윤슬, 하늘을 가로지르는 빛의 띠 */
const shore = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y, SEA = .640; vec2 q = at / view, s = vec2((q.x - .5) * k, q.y), sun = vec2(min(.30 * k, .42), .15), r = s;
  bool lit = day > .5; float deep = max(s.y - SEA, 0.), wet = step(SEA, s.y); // 물에 비친 것: 뒤집고 잔물결로 흔든다
  if (wet > 0.) { float w = value(vec2(s.x * 16., s.y * 260.)) - .5; r = vec2(s.x + w * (.006 + deep * .10), SEA - deep * 1.9 - abs(w) * .02); } vec4 c = vec4(0);
  // 물가 너머의 산과 유리 도시. 멀수록 하늘빛에 잠긴다
  float ridge = SEA - .035 - .055 * value(vec2(r.x * 3.2 + 2., 1.)) - .018 * value(vec2(r.x * 13., 4.)); over(c, mix(low1, high1, lit ? .42 : .30), smoothstep(-e, e, r.y - ridge) * (lit ? .62 : .8));
  float col = floor(r.x / .017), inx = fract(r.x / .017), town = exp(-pow((r.x + .30 * k) / .15, 2.)) + .75 * exp(-pow((r.x - .36 * k) / .11, 2.)), tall = SEA - (.02 + .15 * hash(col + 3.)) * town * (.45 + .55 * hash(col + 40.)) - .006 * step(.5, hash(col)) * (1. - abs(inx - .5) * 2.);
  if (town > .10) { float b = smoothstep(-e, e, r.y - tall) * step(.10, inx); vec3 glassy = lit ? mix(mix(high1, vec3(.62, .86, .98), .55), vec3(1.), smoothstep(.62, .20, abs(inx - .34)) * .72) : mix(high1, low1, .5) * (.7 + .5 * inx);
    float win = step(.35, fract(inx * 4.)) * step(.35, fract(r.y / .0075)); if (!lit) glassy += vec3(1., .82, .45) * win * step(.52, hash2(vec2(floor(r.x / .00425), floor(r.y / .0075)))) * .85; else glassy = mix(glassy, high1, win * .16); over(c, glassy, b * (lit ? .74 : .92)); }
  if (wet > 0.) { // 물: 하늘을 비추되 깊은 쪽은 옥빛이고, 해 아래에는 윤슬이 부서진다
    over(c, lit ? mix(vec3(.10, .62, .78), vec3(.03, .42, .66), smoothstep(0., .16, deep)) : mix(low1, high1, .55), lit ? .42 : .30); float rip = value(vec2(s.x * 42., s.y * 420.)) * value(vec2(s.x * 90. + 5., s.y * 300.));
    over(c, vec3(1), smoothstep(.34, .62, rip) * exp(-pow((s.x - sun.x) / (.05 + deep * .8), 2.)) * (lit ? .95 : .5)); over(c, vec3(1), smoothstep(.0022, 0., deep) * (lit ? .7 : .2));
  }
  for (int i = 0; i < times(5.); i++) { // 하늘을 가로지르는 빛의 띠: 한쪽은 또렷하고 다른 쪽은 사라진다
    float n = float(i), y0 = .50 + .11 * sin(s.x * 1.7 + 1.1 + n * .30) - .045 * n * cos(s.x * 1.1 + .4), d = s.y - y0; vec3 hue = lit ? mix(vec3(1.), vec3(.70, 1., .82), n * .16) : mix(vec3(.3, .8, 1.), vec3(.4, 1., .6), n * .22);
    over(c, hue, (smoothstep(-e, e, d) * exp(-max(d, 0.) * 15.) * .20 + exp(-abs(d) / (1.3 * e)) * .42) * (lit ? 1. : .26));
  }
  o = c;
}`;

const hills = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y; vec2 s = vec2((at.x / view.x - .5) * k, at.y / view.y), sun = vec2(min(.30 * k, .42), .15); bool lit = day > .5; vec4 c = vec4(0);
  // 언덕: 뒤의 것은 왼쪽에서, 앞의 것은 오른쪽에서 내려온다. 등성이에 볕이 걸린다
  float a1 = .735 + .055 * sin(s.x * 2.0 + 2.6) + .018 * sin(s.x * 5.1 + 1.), a2 = .800 - .050 * sin(s.x * 1.9 + .5) + .014 * sin(s.x * 4.3 + 3.), t1 = s.y - a1, t2 = s.y - a2;
  for (int i = 0; i < times(3.); i++) { // 바람개비 발전기
    float n = float(i), x0 = (.455 - .062 * n) * k - .012 * n * n, H = .200 - .040 * n, y0 = .800 - .050 * sin(x0 * 1.9 + .5) + .014 * sin(x0 * 4.3 + 3.); vec2 hub = vec2(x0, y0 - H); float w = .0021 - .0003 * n, d = seg(s, vec2(x0, y0 + .01), hub) - w * mix(.7, 1.35, clamp((s.y - hub.y) / H, 0., 1.));
    for (int j = 0; j < times(3.); j++) { float a = float(j) * 2.0944 + n * .8 + .35; vec2 v = vec2(sin(a), -cos(a)); d = min(d, seg(s, hub, hub + v * H * .50) - w * (1.05 - .8 * clamp(dot(s - hub, v) / (H * .5), 0., 1.))); } d = min(d, length(s - hub) - w * 1.9);
    over(c, lit ? mix(vec3(.80, .89, .95), vec3(1.), smoothstep(w, -w, s.x - x0)) : mix(low1, vec3(.6, .8, .9), .35), smoothstep(e * .7, -e * .7, d)); if (!lit) c.rgb += vec3(1., .2, .15) * exp(-length(s - hub) / .004) * .9;
  }
  vec3 g1 = mix(mix(far1, tip, .42), far1 * .86, smoothstep(0., .11, t1)); g1 *= .90 + .20 * fbm(vec2(s.x * 9., t1 * 40.)); g1 = mix(g1, low1, .16); over(c, g1, smoothstep(-e, e, t1));
  vec3 g2 = mix(mix(near2, tip, .55), near2 * .80, smoothstep(0., .13, t2)); g2 *= .84 + .32 * fbm(vec2(s.x * 16. + t2 * 30., t2 * 70.)); over(c, g2, smoothstep(-e, e, t2 + .003 * value(vec2(s.x * 420., 2.))));
  o = c;
}`;

const meadow = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y; vec2 s = vec2((at.x / view.x - .5) * k, at.y / view.y), sun = vec2(min(.30 * k, .42), .15); bool lit = day > .5; vec4 c = vec4(0);
  // 앞의 풀잎을 하나하나. 뒤의 줄부터 다섯 겹, 앞으로 올수록 크다
  if (s.y > .80) for (int i = 0; i < times(5.); i++) {
    float n = float(i) / 4., dense = mix(118., 34., n), base = .905 + .115 * n + .012 * sin(s.x * 3. + n * 4.), x = s.x * dense; over(c, mix(near2 * .62, near2 * .34, n), smoothstep(-.02, .035, s.y - base) * .9);
    for (int j = 0; j < times(5.); j++) {
      float id = floor(x) + float(j) - 2., h1 = hash(id + 31. * float(i)), h2 = hash(id * 1.7 + 11. + 57. * float(i)), H = mix(.055, .175, n) * (.55 + .75 * h1), u = (base - s.y) / H; if (u < 0. || u > 1.) continue;
      float cx = (id + .5 + (h2 - .5) * .9) / dense + (h2 - .5) * H * 1.15 * u * u, wide = .40 / dense * pow(1. - u, .62), d = s.x - cx, in1 = smoothstep(e, -e, abs(d) - wide); if (in1 <= 0.) continue;
      vec3 b = mix(near2 * .50, mix(near2, tip, .34 + .42 * h1), pow(u, .75)); b *= 1. + .30 * (d < 0. ? 1. : -1.) * smoothstep(0., e * 1.5, abs(d)) * (1. - n * .3); b += tip * smoothstep(.75, .2, abs(d / max(wide, 1e-4) + .45)) * u * .20; // 잎맥의 한쪽이 볕을 받는다
      float dew = length((vec2(d, s.y - (base - H * (.35 + .4 * h2))) ) / vec2(.32 / dense, .36 / dense)); if (n > .45 && h1 > .66) b += (1. - b) * smoothstep(1., .55, dew) * (.35 + .6 * smoothstep(.5, .1, length(vec2(d, s.y - (base - H * (.35 + .4 * h2))) * dense * 3. + vec2(.3, .35)))); // 이슬
      over(c, b, in1);
    }
    if (i < 1 || i > 3) continue; // 풀 사이의 들꽃
    float cell = .125 - .015 * float(i), fid = floor(s.x / cell), a = hash(fid + 9. * float(i)); if (a < .42) continue; float R = mix(.0085, .0155, n) * (.8 + .4 * a); vec2 m = vec2((fid + .25 + .5 * hash(fid + 77.)) * cell, base - mix(.050, .135, n) * (.65 + .3 * a)), v = (s - m) / vec2(R, R * .78);
    float da = length(v), pet = .70 + .30 * abs(cos(atan(v.y, v.x) * 4. + a * 6.)); over(c, near2 * .7, smoothstep(e * 1.5, 0., seg(s, m, vec2(m.x, base)) - .0009) * step(m.y, s.y)); vec3 white = lit ? mix(vec3(.84, .90, .98), vec3(1.), smoothstep(-.8, .6, -v.y)) : vec3(.34, .52, .62); over(c, white, smoothstep(pet, pet - e / R * 1.5, da)); over(c, lit ? mix(vec3(.96, .66, .05), vec3(1., .90, .25), smoothstep(.2, -.3, v.y)) : vec3(.55, .60, .30), smoothstep(.34, .26, da));
  }
  if (lit) for (int i = 1; i < times(7.); i++) { // 렌즈에 맺힌 빛
    float n = float(i); vec2 m = sun + (vec2(-.12 * k, .62) - sun) * (.17 * n + .07 * sin(n * 4.)); float R = .016 + .034 * abs(sin(n * 2.3)), d = length(s - m) / R;
    over(c, mix(vec3(.75, 1., .85), vec3(1., .92, .70), fract(n * .37)), smoothstep(1., .94, d) * (.05 + .13 * d * d * d));
  } else for (int i = 0; i < times(16.); i++) { // 풀숲의 반딧불
    float n = float(i); vec2 m = vec2((hash(n + 2.) - .5) * k, .74 + .24 * hash(n + 60.)); float d = length(s - m) / (.6 + .8 * hash(n)); c.rgb += vec3(.72, 1., .35) * (exp(-d * 420.) * 1.1 + exp(-d * 75.) * .30);
  }
  o = c;
}`;

const frag = (SCENE) => ({
  wall, shore, hills, meadow,
  page: SCENE + 'void main() { o = vec4(scene(at), 1); }',
  // 위아래 막대: 뒤가 흐리게 비치는 유리 띠. 안쪽 끝에 밝은 줄과 어두운 줄이 나란히 있다
  over: SCENE + LUMA + `uniform sampler2D softer; uniform vec2 edge, fade; uniform vec3 pane1; uniform float clear;
    void main() {
      float up = edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0., low = edge.y > 0. ? clamp(at.y - view.y + edge.y + .5, 0., 1.) * fade.y : 0., a = max(up, low); if (a <= 0.) discard;
      float y = up > 0. ? at.y / edge.x : (at.y - view.y + edge.y) / edge.y, d = up > 0. ? edge.x - at.y : at.y - view.y + edge.y, night1 = hi < 1. ? 1. : 0.;
      vec3 c = mix(texture(softer, at / view).rgb, pane1, clear); float s = (at.x + at.y * .8) / view.x, streak = smoothstep(.04, .07, s) * smoothstep(.26, .16, s) + .7 * smoothstep(.34, .355, s) * smoothstep(.42, .40, s) + .5 * smoothstep(.66, .70, s) * smoothstep(.93, .76, s);
      c = mix(c, vec3(1), ((y < .5 ? .42 - .30 * y : .06 + .16 * smoothstep(.7, 1., y)) + streak * .16) * (1. - night1 * .84)); c = tame(c);
      c = mix(c, vec3(1), smoothstep(2., 1.4, d / px) * step(1., d / px) * (hi < 1. ? .22 : .9)); c = mix(c, vec3(0, .12, .2), smoothstep(1.1, .9, d / px) * (hi < 1. ? .6 : .34));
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
      float split = .5 + .05 * cos((q.x - .5) * 3.1416), lit = 1. - down * .75; vec3 c = body;
      // 번들거림은 글자가 놓이는 가운데에서는 한계(gloss)를 지키고, 글자가 닿지 않는 맨 위와 맨 아래에서만 더 세다
      float top = smoothstep(split + .012, split - .012, q.y), brim = smoothstep(.24, .04, q.y), foot1 = smoothstep(.80, 1., q.y);
      c = mix(c, vec3(1), top * gloss.x * mix(1., .45, q.y / split) * lit); c = mix(c, vec3(1), brim * gloss.x * 2.4 * lit * (1. - off));
      c = mix(c, vec3(0), (1. - top) * gloss.y * (1. - smoothstep(split, 1., q.y)) + down * .06);
      vec2 b = (at - vec2(rect.x + rect.z * .5, rect.y + rect.w * 1.06)) / vec2(rect.z * .50, rect.w * .50); c = mix(c, mix(vec3(1), warm, .62), exp(-dot(b, b) * 2.2) * mix(.16, .42, hot) * lit * gloss.x * 2.6 + foot1 * exp(-b.x * b.x * 1.6) * gloss.x * mix(2.2, 3.4, hot) * lit * (1. - off));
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
        // 마우스를 올리면 유리를 지나는 빛이 오른쪽으로 미끄러진다
        float s2 = s - hot * .55, sweep = smoothstep(.08, .12, s2) * smoothstep(.34, .27, s2) + .65 * smoothstep(.39, .41, s2) * smoothstep(.49, .455, s2); vec2 far2 = (at - vec2(rect.x + rect.z * .5, rect.y + rect.w * 1.1)) / vec2(rect.z * .62, max(rect.w * .55, 30. * px));
        c = mix(c, body, solid1); float split = clamp(.46 + .07 * cos((q.x - .35) * 2.6), 0., 1.) * min(rect.w, 150. * px), y1 = at.y - rect.y, top = smoothstep(split + px, split - px, y1);
        c = tame(c); c = mix(c, vec3(1), (top * mix(.62, .10, clamp(y1 / split, 0., 1.)) + sweep * .34) * (n > .5 ? .11 : 1.)); c = mix(c, warm, hot * (.05 + .26 * exp(-dot(far2, far2) * 1.5)) * (n > .5 ? .8 : 1.)); c = mix(c, vec3(0), down * .05); c = tame(c);
      }
      float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); c = mix(c, vec3(1), in1 * (n > .5 ? .24 : .85));
      c = mix(c, mix(rim, warm * .8, hot * .6), smoothstep(-1.4 * px, -.6 * px, d) * .9);
      vec4 t = label.z > 0. ? texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, fall)) / view) : vec4(0); c = c * (1. - t.a) + t.rgb;
      o = (vec4(c * cover, cover) + base * (1. - cover)) * on;
    }`,
  // 목록의 아이콘: 유리구슬 같은 판 위의 그림. 바닥에 비친 모습이 아래로 사라진다
  icon: SCENE + SHAPE + `uniform vec4 rect; uniform vec3 card, body, rim, label; uniform float r, on, hot, shift, fall, night;
    vec4 pic(vec2 p) { return texture(page, (label.xy + (p - label.xy) / label.z - vec2(shift, fall)) / view); }
    vec3 tile(vec2 p) {
      vec2 q = (p - rect.xy) / rect.zw; float round1 = length((q - vec2(.5, .42)) * vec2(1., .92)); vec3 c = mix(card, body, smoothstep(.30, .80, round1) * (night > .5 ? .55 : .85)); vec4 t = pic(p); c = c * (1. - t.a) + t.rgb;
      float split = .50 + .12 * cos((q.x - .5) * 3.1416); c = mix(c, vec3(1), smoothstep(split + .012, split - .012, q.y) * mix(.72, .12, q.y / split) * (night > .5 ? .30 : .9));
      vec2 b = (q - vec2(.5, 1.02)) / vec2(.52, .34); return mix(c, mix(body, vec3(1), .72), exp(-dot(b, b) * 2.) * (night > .5 ? .30 : .75) + hot * .12);
    }
    void main() {
      float base1 = rect.y + rect.w + 1.5 * px, d = box1(at, rect, r, 1.), cover = clamp(.5 - d, 0., 1.);
      vec3 c = vec3(0); float a = 0.;
      if (at.y > base1 - px) { vec2 m = vec2(at.x, 2. * base1 - at.y); float e = clamp(.5 - box1(m, rect, r, 1.), 0., 1.) * .34 * pow(max(0., 1. - (at.y - base1) / (rect.w * .30)), 1.6); if (e > 0.) { c = tile(m) * e; a = e; } }
      float dark = .20 * exp(-max(box1(at - vec2(0, px), rect, r, 1.), 0.) / (1.6 * px)) * (1. - a); a += dark;
      if (cover > 0.) { vec3 f = tile(at); float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); f = mix(f, vec3(1), in1 * (night > .5 ? .3 : .8)); f = mix(f, mix(rim, body * .62, .7), smoothstep(-1.4 * px, -.6 * px, d)); c = c * (1. - cover) + f * cover; a = a * (1. - cover) + cover; }
      o = vec4(c, a) * on;
    }`,
  // 블록의 광택: 단추와 같은 빛. 블록의 색과 글자는 이미 그려져 있고 그 위에 흰빛과 그늘만 얹는다
  shine: SCENE + SHAPE + `uniform vec4 rect; uniform vec2 gloss; uniform float r, on, hot, quiet, night;
    void main() {
      float d = box1(at, rect, r, 0.), cover = clamp(.5 - d, 0., 1.); if (cover <= 0.) { o = vec4(0, 0, 0, .20 * exp(-max(box1(at - vec2(0, 1.5 * px), rect, r, 0.), 0.) / (2. * px))) * on; return; }
      vec2 q = (at - rect.xy) / rect.zw; float y = (at.y - rect.y) / min(rect.w, rect.z), split = .46 + .05 * cos((q.x - .5) * 3.1416), top = smoothstep(split + .01, split - .01, y);
      float w = top * gloss.x * mix(1.25, .5, y / split) + smoothstep(.16, .02, y) * gloss.x * 1.8; vec2 b = vec2((q.x - .5) / .5, (rect.y + rect.w * 1.04 - at.y) / (min(rect.w, rect.z) * .34)); w += exp(-dot(b, b) * 1.6) * gloss.x * 1.9; w *= mix(1., quiet, smoothstep(.46, .32, abs(q.x - .5)) * smoothstep(.44, .30, abs(q.y - .5))); // 숫자가 있는 가운데는 조용히
      w = max(w, smoothstep(-3. * px, -2. * px, d) * smoothstep(-.8 * px, -1.6 * px, d) * mix(.75, .25, q.y) * (night > .5 ? .5 : 1.)); w += hot * .08; float k = smoothstep(-1.5 * px, -.5 * px, d) * .34;
      o = vec4(vec3(w), w) * (1. - k) + vec4(0, 0, 0, k); o *= cover * on;
    }`,
  // 판을 두른 유리 액자. 안쪽(판)은 비워 둔다
  frame: SCENE + SHAPE + LUMA + `uniform sampler2D softer; uniform vec4 rect; uniform vec3 pane1, rim, body, focus; uniform float ring, on, clear, halo;
    void main() {
      vec4 big = rect + vec4(-ring, -ring, 2. * ring, 2. * ring); float R = ring * .95, d = box1(at, big, R, 0.), in1 = box1(at, rect, 2. * px, 0.), cover = clamp(.5 - d, 0., 1.), n = hi < 1. ? 1. : 0.;
      float dark = .34 * (1. + n * .6) * smoothstep(26. * px, -16. * px, box1(at - vec2(0, 9. * px), big, R, 0.)) + .24 * exp(-max(d, 0.) / (1.4 * px)); vec4 base = vec4(0, 0, 0, dark);
      if (in1 < -.5) discard; vec2 q = (at - big.xy) / big.zw; float s = (q.x + q.y * .75) / 1.75, streak = smoothstep(.06, .10, s) * smoothstep(.34, .24, s) + .7 * smoothstep(.42, .435, s) * smoothstep(.52, .49, s) + .5 * smoothstep(.74, .77, s) * smoothstep(.96, .85, s);
      vec3 c = mix(texture(softer, at / view).rgb, pane1, clear * .8); c = mix(c, vec3(1), (.16 + streak * .55 + .30 * smoothstep(.16, 0., q.y)) * (1. - n * .78));
      float a1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d), a2 = smoothstep(2.6 * px, 1.8 * px, in1); c = mix(c, vec3(1), max(a1, a2) * (n > .5 ? .30 : .88)); c = mix(c, rim, max(smoothstep(-1.4 * px, -.6 * px, d), smoothstep(1.2 * px, .4 * px, in1)) * .9);
      float line = halo * clamp(2. - abs(d + 3. * px) / px, 0., 1.); c = mix(c, focus, line); o = (vec4(c * cover, cover) + base * (1. - cover)) * on * clamp(in1 + .5, 0., 1.);
    }`,
});

// ---------- 물방울 ----------
/** 제자리 [가로(0–1), 세로(0–1), 반지름, 굴릴 때 따라가는 정도]. 앞의 것일수록 크고 많이 움직인다 */
const HOMES = [[.075, .44, .056, .16], [.93, .20, .040, .10], [.885, .60, .082, .24], [.035, .74, .032, .08], [.14, .92, .066, .20], [.965, .90, .030, .07], [.80, .085, .020, .05], [.018, .16, .024, .06], [.985, .42, .017, .04], [.115, .245, .015, .04], [.86, .80, .022, .06], [.19, .66, .013, .03]];
const float = HOMES.map(([,, r], i) => ({ x: 0, y: 0, vx: 0, vy: 0, at: [0, 0], r: 0, size: r, turn: i * 2.4, pop: 0, born: 1, up: 0 }));
let stir1 = 1, wide1 = 0, hand0 = /** @type {number[] | null} */ (null), wind = [0, 0], dots = /** @type {number[]} */ (new Array(COUNT * 4).fill(0)), bent = /** @type {number[]} */ (new Array(COUNT * 2).fill(0));
const air = {
  /** 물방울은 숨 쉬듯 떠다니다 마우스가 스치면 그 바람에 밀린다 (가만히 대면 밀리지 않아 눌러 터뜨릴 수 있다). 조작이 멈추고 4초가 지나면 2초에 걸쳐 잦아들어 멈춘다 */
  step(dt, { wide, high, dpr, scrolled, mouse, idle, calm, cheer }) {
    const want = calm ? 0 : 1 - smooth(4000, 6000, idle), h = dt / 1000; stir1 = calm ? 0 : clamp(want, stir1 - h, stir1 + h * 1.5); let moving = stir1 > 0 && !calm; const span = Math.min(wide * .8, high);
    wind = wind.map((v, i) => v * Math.exp(-h * 9) + (mouse && hand0 ? clamp(mouse[i] - hand0[i], -60, 60) : 0)); hand0 = mouse; // 마우스가 움직인 만큼 부는 바람
    if (wide1 !== wide) { wide1 = wide; moving = true; }
    float.forEach((b, i) => {
      const [hx, hy, r, near] = HOMES[i], lap = high * 1.36, R = r * span; b.turn += h * stir1 * (.55 + 6 * r); if (cheer && !calm) b.up += h * stir1 * high * (.24 + r * 2.2); // 다 맞히면 솟아오르다 함께 잦아든다
      const home = ((hy * high - scrolled * near - b.up + high * .18) % lap + lap) % lap - high * .18, cx = hx * wide + Math.sin(b.turn) * R * .22, cy = home + Math.sin(b.turn * 1.37 + i) * R * .30;
      let fx = -26 * b.x - 3.4 * b.vx, fy = -26 * b.y - 3.4 * b.vy;
      if (mouse && !calm) { const dx = cx + b.x - mouse[0], dy = cy + b.y - mouse[1], l = Math.hypot(dx, dy) || 1, reach = R + 110; if (l < reach) { const push = (1 - l / reach) * 9; fx += wind[0] * push; fy += wind[1] * push; } }
      if (calm) { b.x = b.y = b.vx = b.vy = 0; } else { b.vx += fx * h; b.vy += fy * h; b.x += b.vx * h; b.y += b.vy * h; if (Math.hypot(b.vx, b.vy) > 1.5 || Math.hypot(b.x, b.y) > .4) moving = true; else if (!moving) b.vx = b.vy = 0; }
      if (b.pop > 0) { b.pop += h * 3.4; moving = true; if (b.pop >= 1) { b.pop = 0; b.born = 0; } } else if (b.born < 1) { b.born = Math.min(1, b.born + h * .55); moving = true; } // 터진 자리에는 작은 물방울이 새로 부풀어 오른다
      b.r = R * (b.born < 1 ? 1 - (1 - smooth(.15, 1, b.born)) ** 2 : 1); b.at = [cx + b.x, cy + b.y];
      dots.splice(i * 4, 4, b.at[0] * dpr, b.at[1] * dpr, b.r * dpr, b.pop); const k = .16 * Math.tanh(Math.hypot(b.vx, b.vy) / 500) / (Math.hypot(b.vx, b.vy) || 1); bent.splice(i * 2, 2, b.vx * k, b.vy * k);
    });
    return moving;
  },
  values: () => ({ drops: dots, bend: bent }),
  /** 물방울을 누르면 터진다 */
  tap(x, y) { const b = float.find((o) => !o.pop && o.born === 1 && Math.hypot(x - o.at[0], y - o.at[1]) < Math.max(o.r, 16)); if (b) b.pop = .001; return !!b; },
};

/** 아이콘 구슬의 색상 (oklch). 이웃한 카드가 서로 다르게 돌아간다 */
const ORBS = [232, 145, 62, 200, 300, 105, 20];

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'aero', panes, inside, field, air, frag, wall: true, layers: ['shore', 'hills', 'meadow'], pop: .93, enter: 36, pace: { hot: 170, came: 220, left: 140, sheet: 190 },
  drops: [['#board.blank > .boardph, #board:not(.blank) > .board', { mine: true }]],
  colors: (rgb, { solid, sharp }) => {
    const night = rgb('var(--ink)')[0] > .5, L = night ? LIMITS.dark : LIMITS.light, plain = solid || sharp;
    return { main: rgb('var(--accent)'), high1: rgb('var(--sky)'), low1: rgb('var(--haze)'), far1: rgb('var(--hill)'), near2: rgb('var(--grass)'), tip: rgb('var(--tip)'), pane1: rgb('var(--glass)'), rim: rgb('var(--rim)'), warm: rgb('var(--warm)'), focus: rgb('var(--accent)'),
      day: night ? 0 : 1, night: night ? 1 : 0, airy: sharp ? 0 : 1, lo: L.lo, hi: L.hi, clear: plain ? 1 : .30, haze1: plain ? 1 : 0, dusty: sharp ? 0 : 1 };
  },
  press: { size: .02, px: 2, lean: 0 },
  springs: { press: [620, 32], open: [300, 27], close: [900, 58], view: [300, 34] },
  dim: (night) => (night ? .45 : .22),
  edge: () => true, // 막대의 글도 유리 위에 있어야 하므로 맨 위에서도 바탕을 둔다
  read(rgb, p, el) {
    if (p.icon) { const all = [...document.querySelectorAll('.cardicon')], i = all.indexOf(el); p.tint = rgb('oklch(' + (rgb('var(--ink)')[0] > .5 ? '.58 .13 ' : '.76 .14 ') + ORBS[(i + (i >> 1)) % ORBS.length] + ')'); return; }
    const s = getComputedStyle(el);
    if (el instanceof SVGGraphicsElement) { p.shine = 1; p.on = 1; p.quiet = el.closest('.tblock') ? QUIET : 1; p.round = (parseFloat(s.rx) || 0) * (el.getScreenCTM()?.a || 1); return; }
    p.tint = rgb(s.getPropertyValue('--fill') || 'var(--card)'); p.off = /** @type {any} */ (el).disabled ? 1 : 0;
    if (p.deep === 1) { // 창: 제목은 유리 틀 위에, 나머지는 불투명한 속에
      const title = /** @type {HTMLElement | null} */ (el.querySelector('.sheettitle, .donebig'));
      p.head = Math.max(8, title ? title.offsetTop + title.offsetHeight + 7 - el.scrollTop : 8);
    }
  },
  lay(draw, p, { q, on, inside: within, rect, r, own, label, dpr, colors, night, glow }) {
    const [x, y, w, h] = rect, see = smooth(0, 1, on), hot = p.off ? 0 : p.hot, down = clamp(p.grow.x), text = within ? label : [0, 0, 0];
    const box = (m) => [x - m, y - m, w + 2 * m, h + 2 * m];
    if (p.icon) { draw('icon', [x - 5 * dpr, y - 5 * dpr, w + 10 * dpr, h * 1.32 + 5 * dpr], { ...own, label, rect, r, on: see, hot, body: p.ink || colors.card }); return; }
    if (p.shine) { draw('shine', box(8 * dpr), { ...own, rect, r: Math.max(1, p.round * dpr), on: see, gloss: GLOSS[night ? 'dark' : 'light'], hot: 0, quiet: p.quiet }); return; }
    const low = innerHeight <= 560; // 가로로 눕힌 휴대폰: 옆 칸과 판 사이가 좁다
    if (p.drop) { const ring = Math.max(3, Math.min(low ? 5 : 13, p.box[0] - 3)) * dpr; draw('frame', box(ring + 44 * dpr), { ...own, rect, on: see, ring, halo: p.halo || 0 }); return; }
    if (p.plate) { const m = (low ? 4 : p.pad) * dpr; draw('pane', box(m + 24 * dpr), { ...own, label: [0, 0, 0], rect: box(m), r: 14 * dpr, on: see, body: colors.card, hot: 0, down: 0, deep: .3, solid1: colors.haze1 || .22, head: 0 }); return; }
    const card = !!p.els[0]?.classList.contains('card'), still = !!p.els[0]?.matches(PLATES), sheet = p.deep === 1;
    if (p.deep || card || still) {
      const m = (sheet ? 60 : 24) * dpr;
      draw('pane', box(m), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, hot: card ? hot : 0, down: card ? down : 0, deep: sheet ? 1 : 0, solid1: colors.haze1 || (card ? .34 : still ? .22 : .7), head: sheet ? y + p.head * (q.box[3] / Math.max(p.box[3], 1)) * dpr : 0 });
      return;
    }
    draw('gel', box(16 * dpr), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, gloss: GLOSS[night ? 'dark' : 'light'], hot, down, off: p.off || 0, spot: [glow.x * dpr, glow.y * dpr] });
  },
};
export const ready = () => prepare(skin);
export const start = (how) => run(skin, how);
