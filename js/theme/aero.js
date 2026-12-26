// 프루티거 에어로 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 모양만 있다.
// 2000년대 중반의 화면: 짙푸른 하늘과 뭉게구름, 물가의 유리 도시, 볕이 든 풀잎, 떠다니는 물방울, 위쪽 반이 번들거리는 젤 단추, 뒤가 흐리게 비치는 유리.
// 풍경은 그림 파일이 아니라 셰이더가 크기와 색이 바뀔 때 한 번만 그려 둔다(wall). 글은 풍경에 바로 얹지 않고 모두 유리 위에 두므로 풍경은 제 빛깔을 그대로 낸다.
// 그 위에서 물이 반짝이고(live), 구름, 오로라, 바람개비, 풀, 나비, 물방울은 하나하나 따로 그린다(air).
// 조작이 멈추면 바람이 몇 초에 걸쳐 잦아들어, 가만히 있으면 아무것도 그리지 않는다
import { GLSL, SHAPE, smooth, clamp, ready as prepare, shadersOf, start as run } from './theme.js';

/** 글이 얹히는 유리의 밝기 한계 (0–1). 뒤의 풍경이 어떻든 밝은 유리는 lo보다 어둡지 않게, 어두운 유리는 hi보다 밝지 않게. tests/contrast.js가 이 값으로 잰다 */
export const LIMITS = { light: { lo: .82, hi: 1 }, dark: { lo: 0, hi: .28 } };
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
/** 해와 달의 자리 (높이를 1로 하는 좌표). 달은 넓은 화면에서 카드와 옆 칸에 가리지 않는 곳에 둔다 */
const SUN = '#define SUN(k) (day > .5 ? vec2(min(.30 * k, .42), .15) : vec2(min(.405 * k, .72), k > 1. ? .32 : .18))\n';
const TIMES = SUN + 'int times(float n) { return int(n * airy + .5); }';
// 비눗방울. 막이 얇아 속은 뒤가 휘지 않고 그대로 보이고, 비스듬히 보이는 가장자리일수록 하늘과 땅을 많이 되비춘다. drops: 자리(화소), 반지름, 터진 정도(0–1). bend: 움직이는 쪽으로 늘어난 만큼
const COUNT = 24, FLIES = 3;
const field = 'uniform sampler2D wall; vec3 field(vec2 p) { return texture(wall, p / view).rgb; }';

/** live와 오로라가 함께 쓰는 머리와, 물에 비친 자리(r)를 셈하는 앞부분 */
const BREEZE = (lit) => GLSL + `in vec2 at; out vec4 o; const float day = ${lit}.; uniform vec2 view; uniform sampler2D wall; uniform float airy, tide, stir, aspect; uniform vec3 gust;
${TIMES}
float any1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 x = fract((i.x + vec4(0, 1, 0, 1)) * .1031), y = fract((i.y + vec4(0, 0, 1, 1)) * .1031), d = x * (y + 33.33) + y * (x + 33.33) + x * (x + 33.33), n = fract((x + y + 2. * d) * (x + d)); return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y); }
`;
// aspect: 그려 둔 풍경(wall)의 가로세로 비율. 화면 크기가 바뀌면 새 풍경을 다 그릴 때까지 앞의 것을 쓰는데, 화면의 비율로 읽으면 달이 늘어난다. 높이만 맞추고 제 비율대로 읽는다
const MIRROR = `  float k = aspect, e = 1. / view.y; vec2 s = vec2((p.x - .5 * view.x) * e, p.y * e), r = s, sun = SUN(k); bool lit = day > .5;
  float shore1 = min(.735 + .055 * sin(s.x * 2.0 + 2.6) + .018 * sin(s.x * 5.1 + 1.), .800 - .050 * sin(s.x * 1.9 + .5) + .014 * sin(s.x * 4.3 + 3.)), deep = max(s.y - .640, 0.), sea = step(.640, s.y) * smoothstep(0., .004, shore1 - s.y), wave = 0.;
  // 호수: 물가 위의 풍경을 뒤집어 비춘다. 멀리서는 물결이 촘촘하고 얕아 또렷하고, 가까울수록 물결이 커져 길게 번진다
  if (sea > 0.) { float z = 1. / (deep + .028); vec2 q = vec2(s.x * z, z * 1.5); wave = noise(q * vec2(1.7, 1.) + vec2(tide * .30, tide * .75)) - .5 + .55 * (noise(q * vec2(4.1, 2.4) + vec2(-tide * .55, tide * 1.2)) - .5); r = vec2(s.x + wave * (.003 + deep * .13), min(.638 - deep * 2.2 - wave * (.004 + deep * .50), .638)); }
`;
/** 바람이 부는 풍경. 낮(1)과 밤(0)을 따로 만든다: 하나에 담으면 번역이 0.4초쯤 더 걸린다 (theme.js가 움직일 때만 한 번 그려 두고, 나머지는 그것을 읽는다) */
const live = (lit) => BREEZE(lit) + `// 바람이 부는 풍경. tide: 바람이 분 시간, gust: 마우스가 일으킨 바람 [자리, 세기]. 언덕과 해의 자리는 아래의 풍경(LAND)과 같은 식이다
vec3 live(vec2 p) {
${MIRROR}  float blade = smoothstep(.775, .840, s.y) * smoothstep(1.04, .86, s.y), breeze = sin(s.x * 5. - tide * 1.3) + .5 * sin(s.x * 13. - tide * 2.2 + 1.);
  vec2 w = r; // 하늘 그림은 움직이지 않는다: 구름과 오로라는 따로 그린다
  vec2 look = vec2(w.x / k + .5, w.y); vec3 c = texture(wall, look).rgb;
  if (sea > 0.) { vec2 blur = vec2(wave * .004, .006 + deep * .16); c = (c + texture(wall, vec2(look.x + blur.x, min(look.y + blur.y, .638))).rgb + texture(wall, look - blur).rgb) / 3.; }
  c *= 1. + blade * .07 * breeze; // 눕는 잎이 볕을 더 받아 물결처럼 밝아진다
  if (lit) { vec2 v = w - sun; float far = length(v), a = atan(v.y, v.x), ray = (.5 + .5 * sin(a * 11. + tide * .16)) * (.5 + .5 * sin(a * 17. - tide * .13 + 2.)) + .35 * (.5 + .5 * sin(a * 29. + tide * .21)); // 구름 사이로 내리는 빛줄기
    c += (1. - c) * vec3(1., .97, .86) * ray * smoothstep(.02, .16, far) * exp(-far * 2.3) * .42;
  } else if (r.y < .60) {
    float dark = smoothstep(.56, .34, r.y) * smoothstep(.046, .066, length(w - sun)) * (1. - .7 * sea);
    for (int i = 0; i < times(2.); i++) { // 별: 크기와 빛깔(뜨거우면 푸르고 식으면 붉다)이 저마다 다르고, 따로따로 깜박인다. 밝은 별에는 빛살이 선다
      float cell = i == 0 ? .019 : .062, h, m, tw, size; vec2 g = w / cell + float(i) * 7.3, id = floor(g), v; h = any1(id + 1.); if (h < .52) continue; m = pow((h - .52) / .48, 3.); v = (fract(g) - .25 - .5 * vec2(any1(id + 5.), any1(id + 9.))) * cell;
      size = e * (i == 0 ? .62 + .50 * m : .80 + 1.10 * m); tw = .74 + .26 * sin(tide * (1.2 + 3. * h) + h * 90.); float d = length(v), beam = i == 0 ? 0. : m * (exp(-abs(v.x) / (e * .55) - abs(v.y) / (size * 3.6)) + exp(-abs(v.y) / (e * .55) - abs(v.x) / (size * 3.6))) * .55 * tw;
      c += mix(vec3(1., .80, .60), vec3(.66, .82, 1.), any1(id + 3.)) * dark * tw * ((.30 + .95 * m) * exp(-d * d / (size * size)) + beam + (i == 0 ? 0. : m * .22 * exp(-d / (size * 2.6)))); }
    float turn = tide / 8., f = fract(turn) * 8., id = floor(turn), side = any1(vec2(id, 3.)) < .5 ? -1. : 1.; vec2 to = normalize(vec2(side, .34)), v = w - vec2((any1(vec2(id, 7.)) - .5) * k * .7 - side * .12, .04 + .14 * any1(vec2(id, 5.))) - to * f * .62; float tail = -dot(v, to); // 이따금 별똥별
    c += vec3(.86, .95, 1.) * step(0., tail) * smoothstep(.17, 0., tail) * exp(-abs(v.x * to.y - v.y * to.x) / (e * .75)) * smoothstep(0., .12, f) * smoothstep(.85, .45, f) * stir * dark;
  }
  if (sea > 0.) { float lane = (s.x - sun.x - wave * .06) / (.035 + deep * .75), glint = smoothstep(.10, .34, wave) * exp(-lane * lane) + smoothstep(.34, .50, wave) * (lit ? .30 : .12) * exp(-deep * 8.); vec3 body1 = lit ? mix(vec3(.10, .58, .74), vec3(.02, .38, .60), smoothstep(0., .13, deep)) : vec3(.01, .07, .16); // 가까운 물은 속빛이 비치고, 먼 물은 하늘을 되비춘다
    c = mix(c, body1, clamp((lit ? .16 : .12) + (lit ? 2.6 : 2.2) * deep - wave * .30, .06, .62)); c += (1. - min(c, 1.)) * (lit ? vec3(1., .99, .93) : vec3(.72, .88, 1.)) * (glint * (lit ? .95 : .60) + smoothstep(.0020, 0., deep) * (lit ? .45 : .16));
    if (!lit) { vec3 lamp = vec3(0); for (int i = 0; i < times(8.); i++) lamp += max(texture(wall, vec2(look.x + wave * .008 + (float(i) - 3.5) * .0004, .632 - .0085 * float(i))).rgb - .30, 0.); c += (1. - c) * lamp * .30 * exp(-deep * 17.) * (.62 + 1.1 * wave) * smoothstep(0., .006, deep); } // 도시의 불빛은 잔물결에 세로로 길게 번진다
    c = mix(texture(wall, vec2(s.x / k + .5, s.y)).rgb, c, sea); }
  if (s.y > .52) { vec2 g = (s - vec2(tide * .010, -tide * .014)) / .11, id = floor(g), f = fract(g); float h = any1(id + 3.), h2 = any1(id + 41.); // 낮에는 볕에 뜬 꽃가루, 밤에는 숨 쉬듯 빛나는 반딧불
    if (h > .46) { float d = length(f - .5 - .20 * vec2(sin(tide * .5 + h * 40.), cos(tide * .4 + h2 * 40.))) * .11, seen = smoothstep(.52, .66, s.y);
      if (lit) { float R = .0022 + .0070 * h2 * h2; c += (1. - c) * vec3(1., .99, .84) * seen * smoothstep(R, R * .72, d) * (.16 + .30 * smoothstep(R * .4, R, d)); }
      else c += vec3(.70, 1., .36) * seen * (exp(-d * 520.) * 1.3 + exp(-d * 120.) * .34) * (.25 + .75 * pow(.5 + .5 * sin(tide * 1.6 + h * 70.), 2.)) * smoothstep(.032, .020, d); } }
  return c;
}
void main() { o = vec4(airy > 0. ? live(at) : texture(wall, at / view).rgb, 1); }`;

/** 방울 하나. drop: 자리(화소), 반지름, 터진 정도(0–1). bend: 움직이는 쪽으로 늘어난 만큼 */
/** 오로라. 하늘과 따로 흐르는 겹이고, 호수에도 비친다. 풍경에서 떼어 두어야 번역이 나란히 되어 빨리 켜진다 */
const polar = BREEZE(0) + `void main() {
  vec2 p = at; ${MIRROR.trimStart()}  if (r.y > .56) { o = vec4(0); return; }
  vec3 veil = vec3(0); for (int i = 0; i < times(3.); i++) { // 오로라: 접힌 커튼. 커튼을 비스듬히 보는 자리(fold)일수록 겹쳐서 밝고, 아래 끝은 빛줄기마다 들쭉날쭉하고 위로 갈수록 풀어지며 보랏빛이 된다
      float n = float(i), x = r.x * (1. + .22 * n) + n * 3.1, a1 = x * 3.1 + tide * .20 + n, a2 = x * 7.7 - tide * .31, u = x + .19 * sin(a1) + .062 * sin(a2), fold = 1. / (.42 + abs(1. + .589 * cos(a1) + .477 * cos(a2)));
      float up = .315 + .062 * n + .055 * sin(x * 1.9 + tide * .11 + n * 2.) + .026 * sin(x * 5.3 - tide * .17 + n) + .045 * noise(vec2(u * 21. + n * 7., tide * .16)) - r.y, tall = .055 + .19 * noise(vec2(u * 6. + n * 9., tide * .13)), rays = .25 + 1.15 * noise(vec2(u * 34. + n * 5., tide * .22)) * (.45 + .9 * noise(vec2(u * 118., tide * .5 + n))); float t = max(up, 0.) / tall;
      veil += (mix(mix(vec3(.10, 1., .50), vec3(.10, .72, .92), smoothstep(.2, 1.1, t)), vec3(.55, .25, 1.), smoothstep(.7, 2.4, t)) + vec3(.85, .10, .42) * exp(-pow((up - .004) / .007, 2.)) * .35) * rays * fold * smoothstep(-.006, .034, up) * exp(-t * 1.15) * (1. - .22 * n); }
    veil = (1. - exp(-veil * .62)) * .80; veil *= smoothstep(.56, .46, r.y) * (s.y > .640 ? sea * (.48 - .34 * noise(vec2(p.x * 5. / view.y, p.y * 90. / view.y))) : 1.); // 밝아도 결이 뭉개지지 않게 눌러 담는다. 달보다 가까우므로 달 위에도 그대로 얹는다
  o = vec4(veil, .30 * max(veil.g, max(veil.r, veil.b))); // 물감처럼 덮지 않고 빛으로 더한다
}`;

const bubble = GLSL + `in vec2 at; out vec4 o; uniform vec2 view, bend; uniform vec4 drop; uniform float day, tide, seed;
// 방울이 되비추는 둘레: 하늘과 구름, 지평선의 빛, 풀밭, 해(1보다 밝다)
vec3 around(vec3 r, vec3 sunny, float seed, float sharp1) {
  float up = -r.y, puffs = smoothstep(.15, .75, sin(r.x * 2.6 + seed) * sin(r.x * 4.3 + up * 5. + seed * 2.) + .25); bool lit = day > .5;
  vec3 c = lit ? mix(mix(vec3(.97, .995, 1.), vec3(.26, .60, .96), smoothstep(0., .75, up)), vec3(1.), puffs * .75) : mix(vec3(.16, .62, .66), vec3(.03, .10, .30), smoothstep(0., .6, up)) + vec3(.10, .75, .45) * puffs * .6;
  c = mix(lit ? mix(vec3(.46, .70, .26), vec3(.12, .30, .08), smoothstep(0., .7, -up)) : vec3(.02, .13, .10), c, smoothstep(-.05, .07, up)); float s = max(dot(r, sunny), 0.), bank = smoothstep(.72, .98, dot(r, normalize(vec3(sunny.x * .9, -.93, .22)))) * (.55 + .45 * puffs); // 머리 위의 환한 하늘: 둥근 면에 비쳐 테두리를 따라 초승달처럼 휜다
  return c + bank * (lit ? 1.05 : .30) + (pow(s, sharp1) * 3.2 + pow(s, 14.) * .35) * (lit ? 1. : .5);
}
void main() {
  vec2 v = at - drop.xy; float R = drop.z * (1. + drop.w * .35), l = length(bend) + 1e-5; vec2 n = bend / l; float along = dot(v, n); v += n * along * (1. / (1. + l) - 1.) + (v - n * along) * (l * .5); v /= R;
  v *= 1. + .010 * sin(v.x * 3. + tide * 1.9 + seed) * sin(v.y * 2.6 - tide * 1.5 + seed); float d = length(v); o = vec4(0); if (d > 1.02) return; // 막은 늘 조금 출렁인다
  float nz = sqrt(max(1. - d * d, 0.)), whole1 = smoothstep(1., 1. - 2.1 / R, d) * pow(1. - drop.w, 4.); vec3 sunny = normalize(vec3((min(.30 * view.x / view.y, .42) - (drop.x - .5 * view.x) / view.y) * .8, -.60, .62));
  vec2 w = v * 1.7 + seed; w += .55 * sin(w.yx * 1.9 + tide * .33 + seed); w += .40 * sin(w.yx * 3.1 - tide * .27); // 막이 흘러내리며 소용돌이친다: 위는 얇고 아래는 두껍다
  float thick = (.36 + .17 * v.y + .085 * sin(w.x * 1.6) + .05 * sin(w.y * 3.3 + w.x)) * sqrt(1. - d * d * .56); vec3 film = sin(8.357 * thick / vec3(.650, .545, .450)); film *= film; // 얇은 막의 간섭: 빛깔마다 파장이 달라 두께에 따라 다르게 보인다
  float skin1 = .055 + .80 * pow(1. - nz, 2.4); vec3 front = around(vec3(2. * nz * v, 2. * nz * nz - 1.), sunny, seed, 260.), back = around(vec3(-2. * nz * v, 2. * nz * nz - 1.), sunny, seed + 2., 90.); // 볼록한 앞면에는 바로, 오목한 뒷면에는 거꾸로 비친다
  vec3 glow = min((front * .95 + back * .60) * mix(vec3(.55), film * 1.25, .82) * skin1, 1.), hi = min((max(front - 1., 0.) + max(back - 1., 0.) * .32) * mix(vec3(1.), film, .14), 1.); float h = dot(hi, vec3(.333));
  o = vec4(glow * (1. - h) + hi, 1. - (1. - skin1 * .62) * (1. - h)) * whole1;
  if (drop.w > 0.) { float a = atan(v.y, v.x) * 1.5915, k = abs(fract(a) - .5), q = length(vec2(d - .55 - drop.w * .42, k * .9)), s = smoothstep(.11, .04, q * (1. + drop.w)) * (1. - drop.w); o = o * (1. - s) + s; } // 터지면 잔방울이 흩어진다
}`;

/** 옆에서 본 나비 한 마리. fly: 자리(화소)와 크기. face: 보는 쪽(-1 왼쪽, 1 오른쪽, 돌아설 때는 그 사이), pitch: 머리를 든 각도, open: 날개를 세운 정도(1이면 몸 위에서 맞붙는다), pair: 날개의 수(2), kind: 날개의 빛깔 (0 푸른빛, 1 주황, 2 옥빛) */
const butterfly = GLSL + `in vec2 at; out vec4 o; uniform vec4 fly; uniform float day, open, kind, face, pitch, pair;
void main() {
  vec2 v = (at - fly.xy) / fly.z; float ee = 1.3 / fly.z, sn = sin(pitch), cs = cos(pitch); bool lit = day > .5; o = vec4(0); v.x /= (face < 0. ? -1. : 1.) * max(abs(face), .16); v = vec2(cs * v.x - sn * v.y, cs * v.y + sn * v.x); // 이제 늘 오른쪽을 본다
  vec3 deep1 = kind < .5 ? vec3(.02, .16, .78) : kind < 1.5 ? vec3(.86, .27, .02) : vec3(.02, .44, .46), pale = kind < .5 ? vec3(.22, .86, 1.) : kind < 1.5 ? vec3(1., .74, .18) : vec3(.56, 1., .78);
  float th = (1. - open) * 2.15; vec4 back = vec4(0);
  for (int i = 0; i < int(pair); i++) { // 먼 날개부터. 조금 위에서 보므로 날개를 내리면 가까운 것은 몸 아래로, 먼 것은 몸 너머로 눕는다
    float near1 = float(i), lift = cos(th) + (near1 < .5 ? .30 : -.30) * sin(th); lift = (lift < 0. ? -1. : 1.) * max(abs(lift), .07);
    vec2 m = v - vec2(near1 < .5 ? .09 : .02, .37), w = vec2(-m.y / lift, -m.x - .10 * (1. - abs(lift))); // w: 몸에서 날개 끝 쪽, 꼬리 쪽
    // 앞날개와 뒷날개의 테두리를 어깨에서 본 각도로 적는다. 뒷날개 끝은 물결지고 짧은 꼬리가 있다
    float a = atan(-w.y, w.x), rr = length(w), f1 = max(cos(clamp((a - .60) * 1.62, -1.6, 1.6)), 0.), f2 = max(cos(clamp((a + .72) * 1.50, -1.6, 1.6)), 0.), fore = 1.10 * pow(f1, .52) * (1. - .07 * smoothstep(.10, .0, abs(a - .36))), hind = .80 * pow(f2, .42) * (1. + .035 * cos(a * 26.)) + .16 * exp(-pow((a + 1.0) / .085, 2.)), edge = max(fore, hind), t = rr / max(edge, .02);
    float soft = ee * 1.4 / max(abs(lift), .22), in1 = smoothstep(soft, -soft, (rr - edge) * .8) * step(.01, edge); bool front = fore >= hind; float own = front ? a - .60 : a + .72, under = near1 > .5 ? smoothstep(-.1, .5, lift) : 0.; // 세운 날개는 아랫면이 보인다: 조금 옅고 덜 반짝인다
    float shine = .5 + .5 * sin(2.4 * lift + near1 * .7 + a * 1.6 + rr * 2.6); vec3 c = mix(pale, deep1, smoothstep(.18, .88, t)); c = mix(c, pale + .12, shine * shine * .42 * smoothstep(.95, .4, t) * (1. - .5 * under)); // 보는 각도에 따라 빛깔이 옮겨 가는 비늘
    float vein = smoothstep(.10 + ee * 1.6, .02, abs(sin(own * (front ? 7.5 : 6.5))) * rr) * smoothstep(.28, .5, t), rim1 = smoothstep(front ? .76 : .80, front ? .90 : .92, t + .025 * cos(own * 30.)); c = mix(c, deep1 * .22, max(vein * .62, rim1)); c = mix(c, pale * .72 + .22, under * .24 * (1. - rim1));
    float dots1 = smoothstep(.36, .62, cos(own * (front ? 19. : 17.)) - abs(t - .93) * 9.); c = mix(c, vec3(.94, .98, 1.), dots1 * .92); if (!front) c = mix(c, kind > .5 && kind < 1.5 ? vec3(.15, .30, .80) : vec3(1., .52, .20), smoothstep(.055, .030, length(w - vec2(.34, .42)))); // 가장자리의 흰 점과 뒷날개의 눈 무늬
    c *= (.82 + .18 * smoothstep(0., .30, rr)) * (near1 < .5 ? .66 : .92 + .08 * lift); if (!lit) c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, .55) * vec3(.34, .43, .56); // 밤에는 달빛만 받는다: 빛깔이 죽고 푸르스름하다
    back = back * (1. - in1 * .97) + vec4(clamp(c, 0., 1.), 1.) * in1 * .97;
  }
  o = back;
  // 몸: 털이 난 가슴, 뒤로 갈수록 가늘고 살짝 처지는 배, 눈이 있는 머리
  vec2 b = v - vec2(0., .37); float tail = clamp((.06 - b.x) / .50, 0., 1.), belly = abs(b.y - .10 * tail * tail - .01) - .060 * sqrt(max(1. - tail * tail, 0.)) * (1. - .30 * tail), body = min(b.x > .06 || b.x < -.44 ? 1. : belly, min((length((b - vec2(.13, .005)) / vec2(.150, .088)) - 1.) * .088, length(b - vec2(.31, -.030)) - .066));
  vec3 fur = vec3(.05, .06, .10) + .24 * smoothstep(.02, -.07, b.y - .10 * tail * tail) + .06 * step(b.x, .04) * sin(b.x * 90.); fur = mix(fur, vec3(.85, .93, 1.), smoothstep(.020, .008, length(b - vec2(.335, -.050))) * .9); if (!lit) fur *= .45; o = mix(o, vec4(clamp(fur, 0., 1.), 1.), smoothstep(ee, -ee, body));
  // 더듬이 둘: 앞으로 뻗으며 위로 휘고 끝이 도톰하다. 대롱 같은 입은 말려 있다
  vec2 q = b - vec2(.35, -.075); float y1 = clamp(q.x / .40, 0., 1.), f3 = q.x > 0. && q.x < .40 ? min(abs(q.y + .34 * pow(y1, .75)), abs(q.y + .20 * pow(y1, .85))) * .72 - .009 : 1.; f3 = min(f3, min(length(q - vec2(.40, -.34)), length(q - vec2(.40, -.20))) - .024); f3 = min(f3, abs(length(b - vec2(.375, .030)) - .026) - .007);
  o = mix(o, vec4(.05, .06, .10, 1.), smoothstep(ee, -ee, f3) * .9);
}`;

/** 구름. 한 덩이씩 따로 그린다: 저마다 자리, 크기, 빠르기가 다르고(멀수록 작고 느리다), 겹겹의 결이 서로 다른 쪽으로 흘러 모양이 스스로 바뀐다. 뒤의 many벌은 호수에 비친 모습이다.
 * 하늘 그림 한 장을 밀거나 휘지 않는다 */
const CLOUDS = 13;
const cloud = [GLSL + `uniform vec2 view; uniform float up, tide, many, span; flat out vec4 lot; flat out vec3 kind, puff[11]; out vec2 at; // puff: 뭉게구름의 봉우리마다 [가로, 세로, 반지름] (화소마다 셈하지 않게 여기서 한 번만). lot: 자리와 반폭, 반높이. kind: 씨앗, 갈래(0 새털, 1 먼 뭉게, 2 가까운 뭉게), 비친 것인지
float hash(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
void main() {
  float id = float(gl_InstanceID), n = mod(id, many), h = hash(n + 11.), h2 = hash(n + 47.), sort = n < 3. ? 0. : n < 7. ? 1. : 2., wide = sort < .5 ? .34 + .16 * h : sort < 1.5 ? .11 + .07 * h : .19 + .15 * h;
  float speed = sort < .5 ? .0016 + .0010 * h2 : sort < 1.5 ? .0030 + .0014 * h2 : .0062 + .0050 * h2; kind = vec3(n * 7.31 + 3., sort, step(many, id));
  lot = vec4((fract(n * .618 + .21 * h + .30 + tide * speed / span) - .5) * span, sort < .5 ? .07 + .15 * h2 : sort < 1.5 ? .36 + .09 * h2 : .10 + .20 * fract(n * .41), wide, wide * (sort < .5 ? .26 : .46));
  for (int i = 0; i < 11; i++) { // 밑줄에 나란한 다섯, 솟은 큰 봉우리 셋, 그 위의 잔봉우리 셋
    float p = float(i), h1 = hash(kind.x * 13. + p), h3 = hash(kind.x * 29. + p * 3.7 + 100.), x = i < 5 ? p * .30 - .60 + (h1 - .5) * .10 : (h1 - .5) * (i < 8 ? .70 : .95), dome = 1. - x * x;
    puff[i] = i < 5 ? vec3(x, .13 - .04 * h1, .17 + .08 * h3 * dome + .04 * dome) : i < 8 ? vec3(x, .02 - .20 * h3 * dome, .14 + .10 * h3 * dome) : vec3(x, -.01 - .15 * h3 * dome * dome, .11);
  }
  vec2 v = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., s = lot.xy + v * lot.zw;
  if (kind.z > .5) s = vec2(s.x + v.x * .04, clamp(.638 + (.638 - s.y) / 2.2 - v.y * .03, .638, .88)); // live의 물과 같은 비율로 뒤집힌다
  at = vec2(s.x * view.y + .5 * view.x, s.y * view.y); gl_Position = vec4(s.x * 2. * view.y / view.x, (1. - s.y * 2.) * up, 0, 1);
}`, BREEZE(1) + `flat in vec4 lot; flat in vec3 kind, puff[11];
float heap(vec2 p) { float s = 0., a = .5; for (int i = 0; i < times(5.); i++) { float n = noise(p + tide * .030 * vec2(cos(float(i) * 2.4), sin(float(i) * 2.4))); s += a * (i == 0 ? n : abs(2. * n - 1.)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= .47; } return s; } // 둥근 혹과 깊은 골: 꽃양배추 같은 뭉게구름의 결
void main() {
  vec2 p = at; ${MIRROR.trimStart()}  o = vec4(0); if (kind.z > .5) { if (sea <= 0.) return; } else r = s;
  vec2 v = (r - lot.xy) / lot.z, u = (r - lot.xy) / lot.zw, beam = normalize(sun - lot.xy + vec2(0., -.12)); if (max(abs(u.x), abs(u.y)) > 1.) return;
  bool thin = kind.y < .5; vec2 d = vec2(0); for (int i = 0; i < times(2.); i++) { vec2 z = thin ? vec2(v.x * 1.6 - v.y * 2.2, v.y * 11. + v.x * .8) : v * 2.5 + (i == 1 ? beam * .13 : vec2(0)); float e = heap(z + kind.x) - .40; d += e * vec2(i == 0, i == 1); } // 두 번 부르지 않고 돌려 부른다 (번역 시간)
  float a, shade; vec3 c;
  if (thin) { a = smoothstep(-.02, .30, d.x + .10 - dot(u, u) * .34) * smoothstep(1., .55, length(u)) * .42; c = vec3(1.); }
  else {
    // 둥근 봉우리들을 부드럽게 붙인다. 봉우리마다 볕을 받는 쪽과 그늘진 쪽이 있고, 밑은 반듯하고 어둡다
    vec3 lump[11] = vec3[11](${[...Array(11).keys()].map((i) => `puff[${i}]`)}); // 받은 배열을 바로 변수로 골라 읽으면 윈도우의 번역기가 한 번 실패하고 느리게 다시 한다
    vec2 N = vec2(0), v2 = v + .16 * (vec2(noise(v * 4.5 + kind.x), noise(v * 4.5 + kind.x + 9.)) - .5); float S = 0.; for (int i = 0; i < times(11.); i++) { vec2 q = (v2 - lump[i].xy) / lump[i].z; float f = exp(4. * clamp(1. - dot(q, q), -9., 1.)); S += f; N += f * q; }
    N /= S + 1e-9; float body = min(log(S + 1e-9) * .25 + d.x * 1.7, (.215 - mix(v.y, v2.y, .4)) * 7. + d.x * .8);
    a = smoothstep(-.02, kind.y < 1.5 ? .34 : .40, body) * smoothstep(1., .86, abs(u.x)) * smoothstep(-1., -.84, u.y); shade = clamp(.60 + dot(N, beam) * .36 + (d.x - d.y) * 2.3 - smoothstep(-.10, .26, v.y) * .46 + (1. - smoothstep(0., .6, body)) * .20, 0., 1.);
    c = mix(vec3(.55, .67, .83), vec3(1.), smoothstep(.04, .80, shade)); c = mix(c, vec3(1., .97, .89), exp(-length(r - sun) * 4.5) * .6); if (kind.y < 1.5) { c = mix(c, vec3(.80, .92, .99), .40); a *= .86; } a *= .97;
  }
  a *= smoothstep(.02, .07, r.y + .02) * smoothstep(.56, .47, r.y); if (kind.z > .5) a *= sea * .52 * smoothstep(.17, .02, deep);
  o = vec4(c * a, a);
}`];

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

/** 바람개비 발전기 한 대: 기둥, 축, 날개 셋. 앞 언덕의 등성이에 서 있으므로 물과, 물에 비친 구름과 오로라를 다 그린 다음에 얹는다. 언덕 그림(hills)에 넣으면 물이 기둥을 덮어 물 건너편에 선 것처럼 보인다 */
const MILLS = 3;
const mill = [GLSL + `uniform vec2 view; uniform float up; flat out vec4 post; out vec2 s; // post: 선 자리, 높이, 차례
void main() {
  float n = float(gl_InstanceID), k = view.x / view.y, x0 = (.455 - .062 * n) * k - .012 * n * n, y0 = .800 - .050 * sin(x0 * 1.9 + .5) + .014 * sin(x0 * 4.3 + 3.), H = .200 - .040 * n; post = vec4(x0, y0, H, n);
  s = vec2(x0 + (float(gl_VertexID & 1) * 2. - 1.) * H * .56, mix(y0 - H * 1.56, y0 + .006, float(gl_VertexID >> 1))); gl_Position = vec4(s.x * 2. * view.y / view.x, (1. - s.y * 2.) * up, 0, 1);
}`, GLSL + `flat in vec4 post; in vec2 s; out vec4 o; uniform vec2 view; uniform float day, tide;
void main() {
  float e = 1. / view.y, n = post.w, H = post.z, w = .0021 - .0003 * n; vec2 v = s - vec2(post.x, post.y - H); float r = length(v); bool lit = day > .5; o = vec4(0);
  float pole = max(max(abs(v.x) - w * mix(.7, 1.35, clamp(v.y / H, 0., 1.)), -v.y), v.y - H - .003), a1 = smoothstep(e * .7, -e * .7, min(pole, r - w * 1.9)); vec3 c1 = lit ? mix(vec3(.80, .89, .95), vec3(1.), smoothstep(w, -w, v.x)) : mix(vec3(.13, .29, .39), vec3(.25, .46, .57), smoothstep(w, -w, v.x));
  o = vec4(c1 * a1, a1);
  float a = mod(atan(v.x, -v.y) - tide * (.75 + .12 * n) - n * .8 - .35 + 1.0472, 2.0944) - 1.0472, u = r * cos(a), t = (.0021 - .0003 * n) * (1.15 - .85 * clamp(u / (H * .5), 0., 1.)), a2 = smoothstep(e * .8, -e * .5, abs(r * sin(a)) - t) * smoothstep(H * .5 + e, H * .5, u);
  o = o * (1. - a2) + vec4((lit ? vec3(.97, .985, 1.) : vec3(.27, .50, .62)) * a2, a2); if (!lit) o.rgb += vec3(1., .2, .15) * exp(-r / .004) * .9; // 밤에는 축에 붉은 등이 켜진다
}`];

/** 하늘의 빛깔, 해와 달. 구름은 cloud, 오로라는 polar, 별과 물에 비친 것은 live가 그린다 */
const wall = LAND + `void main() {
  if (airy <= 0.) { o = vec4(paper, 1); return; }
  float k = view.x / view.y, e = 1. / view.y, SEA = .640; vec2 q = at / view, s = vec2((q.x - .5) * k, q.y), sun = SUN(k), r = s;
  bool lit = day > .5;
  // 하늘
  vec3 c = mix(high1, low1, pow(smoothstep(-.05, SEA + .02, r.y), 1.25)); float ds = length(r - sun);
  if (lit) {
    c += (vec3(1., .99, .90) - c) * (exp(-ds * 13.) * .95 + exp(-ds * 3.2) * .38);
  } else {
    float band = dot(r - vec2(-.12 * k, .20), vec2(.52, .854)), dust = fbm(r * vec2(5., 7.) + 4.); c += (mix(vec3(.30, .42, .85), vec3(.85, .62, .78), dust) * exp(-band * band * 70.) * smoothstep(.30, .85, dust) * .55) * smoothstep(.60, .25, r.y); // 은하수
    // 달: 어두운 바다와 밝은 고원, 운석 자국. 볕을 비스듬히 받아 한쪽이 그늘지고, 둘레에는 달무리가 옅게 번진다
    float R = .044, dm = length(r - sun); vec2 v = (r - sun) / R; float z = sqrt(max(1. - dot(v, v), 0.)); c += vec3(.50, .68, .95) * (exp(-max(dm - R, 0.) * 26.) * .26 + exp(-dm * 7.) * .13 + exp(-pow((dm - .150) / .012, 2.)) * .030);
    if (z > 0.) { vec2 m = v / (.62 + .38 * z); float seas = smoothstep(.40, .62, value(m * 1.7 + 11.3) * .62 + value(m * 3.9 + 2.) * .38), rough = value(m * 11.) * .6 + value(m * 27.) * .4, pits = 0.;
      for (int i = 0; i < times(9.); i++) { float n = float(i); vec2 p = vec2(hash(n + 3.), hash(n + 31.)) * 1.7 - .85; float q = length(m - p) / (.05 + .13 * hash(n + 12.)); pits += (smoothstep(.25, 0., abs(q - 1.)) - .7 * smoothstep(1., .5, q)) * (.4 + .6 * hash(n + 50.)); }
      float sunlit = smoothstep(-.10, .55, dot(vec3(v, z), normalize(vec3(-.62, -.34, .70)))); vec3 face = vec3(1., .975, .92) * (.80 + .20 * z) * (1. - .34 * seas) * (.90 + .20 * rough) + pits * .085; c = mix(c, mix(vec3(.035, .05, .09), face, sunlit), smoothstep(R, R - 1.6 * e, dm)); }
  }
  o = vec4(clamp(c, 0., 1.), 1);
}`;

/** 물가 너머의 산과 낮 하늘을 가로지르는 빛의 띠. 도시(town)와 한 셰이더에 담으면 번역이 0.7초 더 걸린다 */
const shore = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y, SEA = .640; vec2 q = at / view, s = vec2((q.x - .5) * k, q.y), sun = SUN(k), r = s;
  bool lit = day > .5; vec4 c = vec4(0);
  if (lit) for (int i = 0; i < times(5.); i++) { // 낮 하늘을 가로지르는 빛의 띠: 한쪽은 또렷하고 다른 쪽은 사라진다
    float n = float(i), y0 = .50 + .11 * sin(s.x * 1.7 + 1.1 + n * .30) - .045 * n * cos(s.x * 1.1 + .4), d = s.y - y0; vec3 hue = mix(vec3(1.), vec3(.70, 1., .82), n * .16);
    over(c, hue, (smoothstep(-e, e, d) * exp(-max(d, 0.) * 15.) * .16 + exp(-abs(d) / (2.2 * e)) * .16));
  }
  // 산은 멀수록 하늘빛에 잠긴다
  float y = SEA - r.y; if (y > -.01) for (int i = 0; i < times(2.); i++) { // 산줄기 둘: 골짜기마다 그늘이 지고 발치는 안개에 잠긴다
    float n = float(i), top = (.112 - .054 * n) * (.22 + .78 * smoothstep(.12, .88, value(vec2(r.x * (3.1 + 1.6 * n) + 2.3 + 9. * n, 1.)))) + (.050 - .016 * n) * (fbm(vec2(r.x * (8. + 5. * n), 4. + n)) - .5); vec2 z = vec2(r.x * 26. + y * 14. * sin(r.x * 9. + n * 2.), y * 40. + 7. * n); float fold = 0.; for (int j = 0; j < times(2.); j++) fold += (j == 0 ? 1. : -1.) * fbm(z - float(j) * vec2(.26, -.30));
    over(c, mix(low1, lit ? mix(high1, vec3(.20, .42, .56), .55) : high1 * .8, (lit ? .40 : .55) + .16 * n) * (1. + (lit ? .30 : .4) * fold), smoothstep(-e, e, top - y) * mix(.30, .92, smoothstep(0., .05, y)));
  }
  o = c;
}`;

/** 물가의 유리 도시와 나무, 물의 바탕 */
const town = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y, SEA = .640; vec2 s = vec2((at.x / view.x - .5) * k, at.y / view.y), r = s;
  bool lit = day > .5; vec4 c = vec4(0); float y = SEA - r.y;
  if (y > 0. && y < .20) for (int i = 0; i < times(3.); i++) { // 도시: 뒤에서부터 세 줄. 낮은 집이 많고 높은 건물은 드물며, 폭과 지붕과 빛깔이 저마다 다르다
    float n = float(i), W = .027 - .005 * n, x = r.x + 9. + .011 * n, id = floor(x / W), h1 = hash(id + 71. * n + 3.), h2 = hash(id * 1.7 + 37. * n + 40.), h3 = hash(id * 2.3 + 13. * n + 90.), cx = (id + .5) * W - 9. - .011 * n;
    float wide = min(1., k * .8), town = exp(-pow((cx + .31 * k) / (.21 * wide), 2.)) + .85 * wide * exp(-pow((cx - .37 * k) / (.16 * wide), 2.)), H = town * (.012 + .026 * h1 + (.150 - .035 * n) * mix(.72, 1., wide) * pow(h2, 3.6)), w = W * (.27 + .21 * h3), u = x - (id + .5) * W;
    float slim = H > .052 && y > H * (.62 + .2 * h1) ? .64 : 1., roof = H + (h3 > .72 ? .35 * u : h3 < .2 ? -abs(u) * .8 : 0.), b = smoothstep(e * .6, -e * .6, abs(u) - w * slim) * smoothstep(e * .6, -e * .6, y - roof); if (h1 > .45 && H > .062) b = max(b, smoothstep(e * .9, 0., abs(u) - .0003) * step(y, H + .012 + .020 * h1) * .8);
    float face = smoothstep(-e, e, u - w * (h1 * .9 - .55)), wx = clamp(2.6 * e, .0019, .0030), wy = clamp(3.6 * e, .0030, .0046); vec2 g = vec2(u / wx + 40., y / wy), f = fract(g); float win = smoothstep(.12, .30, f.x) * smoothstep(.98, .80, f.x) * smoothstep(.20, .38, f.y) * smoothstep(1., .84, f.y); vec3 body;
    if (lit) { body = h2 > .55 || h1 < .5 ? mix(vec3(.36, .60, .80), vec3(.70, .87, .95), h3) : mix(vec3(.90, .88, .84), vec3(.97), h3); body *= mix(.74, 1.08, face); body = mix(body, body * vec3(.70, .82, .92), win * .55); body = mix(body, vec3(1), exp(-pow((y - H * (.35 + .5 * h3)) / .016, 2.)) * face * .34); body = mix(body, low1, .46 - .13 * n + .30 * exp(-y / .012)); }
    else { float on1 = hash2(floor(g) + id * 7. + n); body = mix(high1 * .55, low1, .20 + .16 * (2. - n)) * (.62 + .38 * face); body += mix(vec3(1., .70, .34), vec3(.86, .93, 1.), step(.72, h3) * .8 + .2 * on1) * win * step(.42 + .38 * h1, on1) * (.30 + .60 * hash2(floor(g).yx + 3.)) * (.65 + .15 * n); body += vec3(1., .62, .30) * .16 * exp(-y / .010); }
    over(c, body, b * step(.06, town) * (lit ? .96 : 1.));
  }
  if (y > 0. && y < .03) { float park = .0045 + .0085 * value(vec2(r.x * 62., 3.)) + .003 * value(vec2(r.x * 190., 9.)), t1 = exp(-pow(r.x / (.62 * k), 6.)); over(c, lit ? mix(vec3(.16, .42, .34), low1, .34) * (.72 + .36 * value(r * vec2(230., 290.)) + .24 * value(r * vec2(520., 610.) + 5.)) : mix(vec3(.01, .05, .07), high1, .3), smoothstep(-e, e, park * t1 - y)); } // 물가의 나무
  over(c, lit ? mix(low1, vec3(.10, .55, .74), .5) : low1 * .5, smoothstep(0., e, s.y - SEA)); // 물의 바탕 (비친 것은 live가 얹는다)
  o = c;
}`;

const hills = LAND + `void main() {
  if (airy <= 0.) { o = vec4(0); return; }
  float k = view.x / view.y, e = 1. / view.y; vec2 s = vec2((at.x / view.x - .5) * k, at.y / view.y), sun = SUN(k); bool lit = day > .5; vec4 c = vec4(0);
  // 언덕: 뒤의 것은 왼쪽에서, 앞의 것은 오른쪽에서 내려온다. 등성이에 볕이 걸린다
  float a1 = .735 + .055 * sin(s.x * 2.0 + 2.6) + .018 * sin(s.x * 5.1 + 1.), a2 = .800 - .050 * sin(s.x * 1.9 + .5) + .014 * sin(s.x * 4.3 + 3.), t1 = s.y - a1, t2 = s.y - a2;
  vec3 g1 = mix(mix(far1, tip, .42), far1 * .86, smoothstep(0., .11, t1)); g1 *= .90 + .20 * fbm(vec2(s.x * 9., t1 * 40.)); g1 = mix(g1, low1, .16); over(c, g1, smoothstep(-e, e, t1));
  vec3 g2 = mix(mix(near2, tip, .55), near2 * .80, smoothstep(0., .13, t2)); g2 *= .84 + .32 * fbm(vec2(s.x * 16. + t2 * 30., t2 * 70.)); over(c, g2, smoothstep(-e, e, t2 + .003 * value(vec2(s.x * 420., 2.))));
  if (lit) for (int i = 1; i < times(7.); i++) { // 렌즈에 맺힌 빛
    float n = float(i); vec2 m = sun + (vec2(-.12 * k, .62) - sun) * (.17 * n + .07 * sin(n * 4.)); float R = .016 + .034 * abs(sin(n * 2.3)), d = length(s - m) / R;
    over(c, mix(vec3(.75, 1., .85), vec3(1., .92, .70), fract(n * .37)), smoothstep(1., .94, d) * (.05 + .13 * d * d * d));
  }
  o = c;
}`;

/** 앞의 풀밭. 잎과 줄기마다 뿌리에서 끝까지 휘는 선을 따로 셈해 진짜 조각으로 그린다: 뿌리는 땅에 박혀 있고, 바람을 받는 때와 휘는 정도가 잎마다 다르다.
 * 뒤에서부터 일곱 줄(row)이고, 한 줄에서 0번은 흙과 그늘, 그다음 blades개는 잎, 나머지는 들꽃(짝수는 줄기, 홀수는 꽃) */
const SEG = 9, ROWS = 7, rowOf = (i) => ({ dense: 150 + (24 - 150) * (i / 6) ** .8, cell: .105 - .009 * i });
const grass = [GLSL + `uniform vec2 view; uniform float up, row, dense, cell, tide, blades, wideK, seg; uniform vec3 gust; // seg: 마디의 수. 상수로 적으면 번역기가 반복문을 펼쳐 켜기가 늦어진다
flat out vec4 h; flat out vec3 kind; flat out float root; out vec3 leaf; out vec2 s, v; out float shine; // kind: 갈래(0 땅, 1 잎, 2 줄기, 3 꽃), 꽃의 종류, 크기. leaf: 가운데에서의 거리, 반폭, 뿌리에서의 높이(0–1)
float hash(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float soft1(float p) { float i = floor(p), f = fract(p); return mix(hash(i + 500.), hash(i + 501.), f * f * (3. - 2. * f)); }
void main() {
  float n = row / 6., e = 1. / view.y, blur = e * (row > 5.5 ? 4.5 : 1.2), id = float(gl_InstanceID) - 1., side = float(gl_VertexID & 1) * 2. - 1., at1 = float(gl_VertexID >> 1); int part = gl_InstanceID == 0 ? 0 : id < blades ? 1 : int(mod(id - blades, 2.)) + 2;
  leaf = vec3(0); v = vec2(0); h = vec4(0); kind = vec3(part, 0, 0); root = 0.; shine = 0.;
  if (part == 0) s = vec2(side * wideK, mix(.855 + .150 * n, 1.02, min(at1, 1.)));
  else {
    float cellid, H, lean, droop, wide, x0;
    if (part == 1) { cellid = mod(id * 2., blades) - floor(blades * .5); h = vec4(hash(cellid + 31. * row + 900.), hash(cellid * 1.7 + 911. + 57. * row), hash(cellid * 2.3 + 929. + 31. * row), hash(cellid * 3.7 + 947. + row)); // 건너뛰며 그려 이웃한 잎의 앞뒤가 섞이게 한다
      H = mix(.050, .215, n) * (.50 + .85 * h.x); lean = (h.y - .5) * 1.9; droop = h.z > .66 ? (h.z - .66) * 3.4 * sign(lean) : 0.; x0 = (cellid + .5 + (h.z - .5) * .9) / dense; wide = (.24 + .26 * h.w) / dense; }
    else { float many = floor((id - blades) * .5); cellid = many - floor(wideK / cell); float a = hash(cellid + 9. * row + 700.); h = vec4(a, hash(cellid * 3.1 + 705. + 31. * row), hash(cellid + 777.), hash(cellid + 721.)); if (a < .40) { gl_Position = vec4(2, 2, 2, 1); return; }
      H = mix(.050, .165, n) * (.62 + .35 * a); lean = (h.w - .5) * .5; droop = 0.; x0 = (cellid + .25 + .5 * h.z) * cell; wide = mix(.0006, .0013, n); kind.y = h.y; }
    root = x0; float base = .895 + .150 * n + .010 * sin(x0 * 3. + n * 4.), near1 = (x0 - gust.x) * 5.;
    // 바람: 넓은 돌풍이 풀밭을 가로질러 오고, 그 속에서 잎마다 제 빠르기로 떤다. 굵은 잎은 덜 휜다
    float blow = soft1(x0 * 1.7 - tide * .62 + n * .4), puff = blow * blow * .62 + .22 * soft1(x0 * 6. - tide * 1.5 + 40.), flutter = sin(tide * (1.7 + 2.2 * h.x) + h.y * 6.283 + x0 * 5.) * (.035 + .13 * blow), bend = ((puff - .16) * (.55 + .75 * h.w) + flutter) * (part == 1 ? 1. : .55) + gust.y * 42. * exp(-near1 * near1) * (.6 + .6 * h.x);
    float last = part == 3 ? seg : min(at1, seg), th = 0.; vec2 c = vec2(x0, base); // 뿌리에서부터 조금씩 나아간다: 휘어도 잎의 길이는 그대로다
    for (int i = 0; i < int(seg); i++) { if (float(i) >= last) break; float u = (float(i) + .5) / seg; th = lean * pow(u, .8) + droop * pow(u, 4.) + bend * pow(u, 1.25); c += vec2(sin(th), -cos(th)) * H / seg; }
    float u = last / seg; shine = puff + flutter * .8;
    if (part == 3) { float R = kind.y < .30 ? mix(.012, .027, n) : mix(.0065, .0155, n) * (.75 + .45 * h.x), top = min(at1, 1.) * 2. - 1.; kind.z = R; v = vec2(side, top) * 1.18; s = c + mat2(cos(th), sin(th), -sin(th), cos(th)) * v * R; }
    else { float w = part == 1 ? wide * pow(1. - u, .75) * (.72 + 1.3 * u * (1. - u)) : wide, d = side * (w + blur); leaf = vec3(d, w, u); kind.z = part == 1 ? wide : H; h.w = part == 1 ? H : h.w; s = c + vec2(cos(th), sin(th)) * d; v.x = lean + bend; }
  }
  gl_Position = vec4(s.x * 2. * view.y / view.x, (1. - s.y * 2.) * up, 0, 1);
}`, GLSL + `flat in vec4 h; flat in vec3 kind; flat in float root; in vec3 leaf; in vec2 s, v; in float shine; out vec4 o; uniform vec2 view; uniform vec3 near2, tip; uniform float day, row;
${SUN}
void main() {
  float n = row / 6., e = 1. / view.y, a = 1.; bool lit = day > .5; vec2 sun = SUN(view.x / view.y); vec3 b;
  if (kind.x < .5) { b = mix(near2 * .58, near2 * .20, n); a = smoothstep(-.03, .045, s.y - .895 - .150 * n - .010 * sin(s.x * 3. + n * 4.)) * .92; }
  else if (kind.x < 1.5) { // 잎: 푸른 풀부터 누른 풀까지. 가운데가 접혀 한쪽만 볕을 받고, 해를 등진 얇은 끝에는 볕이 비친다
    float u = leaf.z, soft = e * (row > 5.5 ? 4.5 : 1.), q = clamp(leaf.x / max(leaf.y, 1e-4), -1., 1.), sunny = clamp(1. - abs(s.x - sun.x) * .9, 0., 1.); a = smoothstep(soft, -soft, abs(leaf.x) - leaf.y); vec3 hue = mix(near2 * vec3(.62, .95, .95), mix(near2, tip, .55), h.y);
    b = mix(hue * mix(.34, .16, n), hue * 1.06, smoothstep(0., .85, u)); b *= .87 + .26 * smoothstep(-.25, .25, -q * sign(v.x + .01)); b *= 1. - .22 * smoothstep(.16, .0, abs(q)); b *= 1. + .34 * (shine - .30) * u; // 눕는 잎은 볕을 더 받는다
    b = mix(b, mix(tip, vec3(1., 1., .72), .25), smoothstep(.35, 1., u) * (.22 + .42 * sunny) * (.45 + .55 * h.x)); b += (1. - b) * smoothstep(.70, .98, abs(q)) * step(0., q * (sun.x - root)) * u * (lit ? .34 : .10);
    if (n > .4 && row < 5.5 && h.x > .70) { float r1 = .30 * kind.z + .0011; vec2 m = vec2(leaf.x + kind.z * .15, (u - .40 - .35 * h.y) * h.w) / r1; float dew = length(m); b *= 1. - .25 * smoothstep(1.35, .9, length(m + vec2(0., .35))); b = mix(b, b * 1.25 + .16, smoothstep(1., .8, dew)); b += (1. - b) * (smoothstep(.34, .16, length(m - vec2(-.35, .38))) + .33 * smoothstep(.95, .55, length(m - vec2(.25, -.45))) * smoothstep(1., .85, dew)) * (lit ? 1. : .5); } // 이슬
  } else if (kind.x < 2.5) { b = near2 * .62; a = smoothstep(e, -e, abs(leaf.x) - leaf.y); }
  else if (kind.y < .30) { float t = .5 - v.y * .5, grain = abs(fract(t * 6. + step(0., v.x) * .5) - .5); b = lit ? mix(vec3(.80, .74, .36), vec3(1., .96, .70), grain * 2.) : vec3(.16, .28, .24); a = smoothstep(e, -e, abs(v.x) * kind.z - mix(.0014, .0040, n) * sin(clamp(t, 0., 1.) * 3.1416) * (.62 + grain)) * step(0., t) * step(t, 1.); } // 이삭
  else { // 데이지, 분홍 코스모스
    vec2 p = vec2(v.x, v.y / (.62 + .30 * h.w)); float da = length(p), an = atan(p.y, p.x), many = kind.y < .72 ? 6.5 : 2.5, fold = abs(cos(an * many + h.x * 6.)), pet = kind.y < .72 ? .74 + .26 * sqrt(fold) : .66 + .34 * sqrt(fold);
    b = kind.y < .72 ? mix(vec3(.80, .87, .97), vec3(1.), smoothstep(.25, .85, da) * smoothstep(1., -.6, p.y)) : mix(vec3(.93, .36, .66), vec3(1., .74, .88), smoothstep(.25, 1., da)); b *= 1. - .16 * smoothstep(.55, .0, fold); if (!lit) b *= vec3(.24, .38, .50);
    vec3 eye = mix(vec3(.92, .56, .03), vec3(1., .90, .26), smoothstep(.22, -.25, p.y + .3 * p.x)); b = mix(b, lit ? eye : eye * vec3(.34, .42, .36), smoothstep(.31, .24, length(p + vec2(0., .06)))); a = smoothstep(pet, pet - e / kind.z * 1.6, da);
  }
  o = vec4(clamp(b, 0., 1.) * a, a);
}`];

const frag = (SCENE) => ({
  wall, shore, town, hills, live1: live(1), live0: live(0), polar, cloud, mill, grass, bubble, butterfly,
  page: SCENE + 'void main() { o = vec4(scene(at), 1); }',
  // 위아래 막대: 뒤가 흐리게 비치는 유리 띠. 안쪽 끝에 밝은 줄과 어두운 줄이 나란히 있다
  over: SCENE + LUMA + `uniform sampler2D softer; uniform vec2 edge, fade; uniform float sill; uniform vec3 pane1; uniform float clear;
    void main() {
      float up = edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0., low = edge.y > 0. ? clamp(at.y - sill + edge.y + .5, 0., 1.) * fade.y : 0., a = max(up, low); if (a <= 0.) discard;
      float y = up > 0. ? at.y / edge.x : (at.y - sill + edge.y) / edge.y, d = up > 0. ? edge.x - at.y : at.y - sill + edge.y, night1 = hi < 1. ? 1. : 0.;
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
  pane: SCENE + SHAPE + LUMA + `uniform sampler2D softer; uniform vec4 rect; uniform vec3 body, pane1, rim, warm, label, tone1; uniform float toned; uniform float r, on, hot, down, head, solid1, clear, deep, shift, fall;
    void main() {
      float d = box1(at, rect, r, 0.), cover = clamp(.5 - d, 0., 1.), n = hi < 1. ? 1. : 0.;
      float dark = mix(.16, .34, deep) * (1. + n * .6) * smoothstep(mix(9., 26., deep) * px, -mix(6., 18., deep) * px, box1(at - vec2(0, mix(3., 9., deep) * px), rect, r, 0.)) + .22 * exp(-max(d, 0.) / (1.2 * px)), aa = hot * .6 * exp(-max(d, 0.) / (4. * px));
      vec4 base = vec4(warm * aa, aa + dark * (1. - aa));
      if (cover <= 0.) { o = base * on; return; }
      vec2 q = (at - rect.xy) / rect.zw; // 유리의 두께: 가장자리에서는 뒤의 풍경이 안쪽으로 휘어 들어오고, 붉은빛과 푸른빛이 조금 갈라진다
      vec2 m1 = at - rect.xy - rect.zw * .5, e1 = abs(m1) - rect.zw * .5 + r, e2 = max(e1, 0.), n1 = sign(m1) * (e2.x + e2.y > 0. ? normalize(e2 + 1e-4) : e1.x > e1.y ? vec2(1, 0) : vec2(0, 1)); float lens = smoothstep(-15. * px, 0., d); lens *= lens; vec2 far1 = n1 * lens * 46. * px;
      vec3 back = vec3(texture(softer, (at - far1 * 1.18) / view).r, texture(softer, (at - far1) / view).g, texture(softer, (at - far1 * .84) / view).b), c = mix(back, pane1, clear);
      float slant = (at.x - rect.x) + (at.y - rect.y) * .75, wide = rect.z + rect.w * .75, s = slant / wide; // 유리를 비스듬히 지나는 빛
      float streak = smoothstep(.10, .13, s) * smoothstep(.36, .30, s) + .6 * smoothstep(.42, .44, s) * smoothstep(.52, .49, s) + .4 * smoothstep(.72, .75, s) * smoothstep(.95, .85, s);
      if (head > 0.) {
        c = mix(c, vec3(1), (streak * .20 + .22 * exp(-(at.y - rect.y) / (15. * px))) * (1. - n * .78)); c = tame(c);
        vec4 inner = vec4(rect.x + 8. * px, head, rect.z - 16. * px, rect.y + rect.w - 8. * px - head); float e = box1(at, inner, 3. * px, 0.);
        c = mix(c, vec3(1), smoothstep(2.4 * px, 1.6 * px, e) * (n > .5 ? .16 : .7)); c = mix(c, rim, smoothstep(1.4 * px, .6 * px, e) * .85); c = mix(c, body, clamp(.5 - e, 0., 1.));
      } else {
        // 마우스를 올리면 유리를 지나는 빛이 오른쪽으로 미끄러진다
        float s2 = s - hot * .55, sweep = smoothstep(.08, .12, s2) * smoothstep(.34, .27, s2) + .65 * smoothstep(.39, .41, s2) * smoothstep(.49, .455, s2); vec2 far2 = (at - vec2(rect.x + rect.z * .5, rect.y + rect.w * 1.1)) / vec2(rect.z * .62, max(rect.w * .55, 30. * px));
        vec2 low2 = vec2((q.x - .12) / .62, (rect.y + rect.w - at.y) / max(rect.w * .62, 26. * px)); c = mix(c, body, solid1); c = mix(c, tone1, toned * (.10 + .55 * exp(-dot(low2, low2) * 1.4)) * mix(.8, 1.15, hot)); // 아이콘의 빛깔이 유리에 물든다
        float split = clamp(.46 + .07 * cos((q.x - .35) * 2.6), 0., 1.) * min(rect.w, 150. * px), y1 = at.y - rect.y, top = smoothstep(split + px, split - px, y1);
        c = tame(c); c = mix(c, vec3(1), (top * mix(.62, .10, clamp(y1 / split, 0., 1.)) + sweep * .34) * (n > .5 ? .11 : 1.)); c = mix(c, warm, hot * (.05 + .26 * exp(-dot(far2, far2) * 1.5)) * (n > .5 ? .8 : 1.)); c = mix(c, vec3(0), down * .05); c = tame(c);
      }
      float in1 = smoothstep(-2.6 * px, -1.9 * px, d) * smoothstep(-.7 * px, -1.3 * px, d); c = mix(c, vec3(1), in1 * (n > .5 ? .24 : .85) * mix(1., .55, q.y)); c = mix(c, vec3(1), lens * .30 * smoothstep(-1.5 * px, -5. * px, d) * (n > .5 ? .25 : 1.));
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
let night1 = false, stir1 = 1, wide1 = 0, high1 = 1, hand0 = /** @type {number[] | null} */ (null), wind = [0, 0], tide = 3, puff = 0, dots = /** @type {number[]} */ (new Array(COUNT * 4).fill(0)), bent = /** @type {number[]} */ (new Array(COUNT * 2).fill(0));
/** 누른 자리와 다 맞혔을 때 솟는 작은 물방울. HOMES 뒤의 자리를 돌려 쓴다 */
const sprays = Array.from({ length: COUNT - HOMES.length }, () => ({ x: 0, y: 0, vx: 0, vy: 0, r: 0, life: 0, pop: 0 })); let turn1 = 0;
const spray = (x, y, r, vx, vy) => Object.assign(sprays[turn1++ % sprays.length], { x, y, vx, vy, r, life: 1, pop: 0 });
/** 나비 [머무는 자리의 가로, 세로, 나는 폭, 크기]. 마우스가 다가가면 달아났다가 돌아온다 */
const NESTS = [[.09, .60, .055, .031], [.90, .38, .06, .025], [.95, .74, .04, .020]];
const flock = NESTS.map((_, i) => ({ x: 0, y: 0, vx: 0, vy: 0, a: 0, face: i % 2 ? -1 : 1, to: i % 2 ? -1 : 1, beat: i, lx: 0, ly: 0 })), fly = /** @type {number[]} */ (new Array(FLIES * 4).fill(0)), wing = /** @type {number[]} */ (new Array(FLIES * 3).fill(1)); let blow = [0, 0];
const air = {
  /** 물방울은 숨 쉬듯 떠다니다 마우스가 스치면 그 바람에 밀린다 (가만히 대면 밀리지 않아 눌러 터뜨릴 수 있다). 조작이 멈추고 4초가 지나면 2초에 걸쳐 잦아들어 멈춘다 */
  step(dt, { wide, high, dpr, scrolled, mouse, idle, calm, cheer }) {
    const want = calm ? 0 : 1 - smooth(4000, 6000, idle), h = dt / 1000; stir1 = calm ? 0 : clamp(want, stir1 - h, stir1 + h * 1.5); let moving = stir1 > 0 && !calm; const span = Math.min(wide * .8, high);
    wind = wind.map((v, i) => v * Math.exp(-h * 9) + (mouse && hand0 ? clamp(mouse[i] - hand0[i], -60, 60) : 0)); hand0 = mouse; // 마우스가 움직인 만큼 부는 바람
    if (wide1 !== wide || high1 !== high) { wide1 = wide; high1 = high; moving = true; }
    tide += h * stir1; if (mouse) blow[0] = (mouse[0] / wide - .5) * wide / high; blow[1] += (clamp(wind[0] * .00035, -.022, .022) * (calm ? 0 : 1) - blow[1]) * Math.min(1, h * 5); if (Math.abs(blow[1]) > 2e-4) moving = true; else blow[1] = 0;
    if (cheer && !calm && stir1 > .5 && (puff -= h) < 0) { puff = .16; spray(wide * Math.random(), high + 12, 5 + 13 * Math.random(), 60 * (Math.random() - .5), -high * (.35 + .3 * Math.random())); }
    sprays.forEach((b, i) => {
      if (b.life > 0) { moving = true; b.life -= h * .42; b.vy += (-high * .16 - b.vy) * Math.min(1, h * 1.6); b.vx += (Math.sin(tide * 3 + i * 2) * 26 - b.vx) * Math.min(1, h * 2); b.x += b.vx * h; b.y += b.vy * h; if (b.life <= 0) b.pop = .001; }
      else if (b.pop > 0) { moving = true; b.pop += h * 3.4; if (b.pop >= 1) { b.pop = 0; b.r = 0; } }
      dots.splice((HOMES.length + i) * 4, 4, b.x * dpr, b.y * dpr, b.r * smooth(1, .86, b.life) * dpr, b.pop);
    });
    flock.forEach((b, i) => {
      const [hx, hy, far, size] = NESTS[i], t = tide * (.42 + .07 * i) + i * 2.1, R = Math.max(size * span, 11), gx = hx * wide + Math.sin(t) * far * wide + Math.sin(t * 2.7) * R, gy = hy * high + Math.sin(t * 1.63 + 1) * far * high * 1.5 + Math.sin(t * 4.1) * R * .8;
      if (!b.lx) { b.lx = gx; b.ly = gy; } let fx = -9 * b.x - 3 * b.vx, fy = -9 * b.y - 3 * b.vy;
      if (mouse && !calm) { const dx = gx + b.x - mouse[0], dy = gy + b.y - mouse[1], l = Math.hypot(dx, dy) || 1; if (l < 130) { fx += dx / l * (130 - l) * 34; fy += dy / l * (130 - l) * 34; } }
      if (calm) b.x = b.y = b.vx = b.vy = 0; else { b.vx += fx * h * stir1; b.vy += fy * h * stir1; const slow = Math.exp(-h * 6 * (1 - stir1)); b.vx *= slow; b.vy *= slow; b.x += b.vx * h; b.y += b.vy * h; if (Math.hypot(b.vx, b.vy) > 1.5) moving = true; }
      const x = gx + b.x, y = gy + b.y, vx = x - b.lx, vy = y - b.ly, go1 = Math.hypot(vx, vy); b.lx = x; b.ly = y; if (go1 > .02 && go1 < 80) { if (Math.abs(vx) > R * .5 * h) b.to = Math.sign(vx); b.a += (clamp(Math.atan2(-vy, Math.abs(vx) + R * .2 * h) * .5, -.55, .55) - b.a) * Math.min(1, h * 4); } b.face += (b.to - b.face) * Math.min(1, h * 6 * stir1); // 나는 쪽으로 돌아서고, 오를 때 머리를 든다
      const flap = smooth(-.55, .25, Math.sin(tide * (1.1 + .23 * i) + i * 2)); b.beat += h * stir1 * (4 + 15 * flap); wing.splice(i * 3, 3, b.face, b.a, 1 - stir1 * (.16 + .64 * flap) * (.5 - .5 * Math.cos(b.beat))); // 몇 번 파닥이고 미끄러지듯 난다
      fly.splice(i * 4, 4, x * dpr, y * dpr, R * 1.25 * dpr, 0); // 쉴 때는 날개를 몸 위로 모아 세운다
    });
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
  values: () => ({ tide, stir: stir1, gust: [blow[0], blow[1], 0] }),
  /** 풍경 위에 하나씩 얹을 것 [셰이더, 덮는 네모, 값, 벌 수]. 구름이나 오로라, 바람개비, 풀, 나비, 방울의 차례 */
  sprites: () => [
    night1 ? ['polar', [0, 0, 2 * innerWidth * devicePixelRatio, 2 * innerHeight * devicePixelRatio], {}] : ['cloud', [0, 0, 1, 1], { many: CLOUDS, span: Math.max(innerWidth < innerHeight ? 2 : 3.4, innerWidth / innerHeight + 1) }, [4, 2 * CLOUDS]],
    ['mill', [0, 0, 1, 1], {}, [4, MILLS]],
    ...Array.from({ length: ROWS }, (_, row) => { const { dense, cell } = rowOf(row), k = Math.max(wide1 / high1, innerWidth / innerHeight) / 2 + .12, blades = 2 * Math.ceil(k * dense) + 1; return ['grass', [0, 0, 1, 1], { row, dense, cell, blades, wideK: k, seg: SEG }, [2 * (SEG + 1), 1 + blades + (row < 1 || row > 5 ? 0 : 4 * Math.ceil(k / cell))]]; }),
    ...flock.map((_, i) => { const [x, y, r] = fly.slice(i * 4, i * 4 + 3), m = r * 1.3; return ['butterfly', [x - m, y - m, 2 * m, 2 * m], { fly: [x, y, r, 0], face: wing[i * 3], pitch: wing[i * 3 + 1], open: wing[i * 3 + 2], kind: i, pair: 2 }]; }),
    ...Array.from({ length: COUNT }, (_, i) => { const drop = dots.slice(i * 4, i * 4 + 4), [x, y, r] = drop, m = r * 1.45 + 2; return r < 1 ? null : ['bubble', [x - m, y - m, 2 * m, 2 * m], { drop, bend: bent.slice(i * 2, i * 2 + 2), seed: i * 1.7 }]; }).filter((s) => !!s),
  ],
  /** 물방울을 누르면 터지고, 빈 곳을 누르면 작은 물방울이 솟는다 */
  tap(x, y) { const b = float.find((o) => !o.pop && o.born === 1 && Math.hypot(x - o.at[0], y - o.at[1]) < Math.max(o.r, 16)); if (b) b.pop = .001; for (let i = 0; i < 4; i++) spray(x + 14 * (Math.random() - .5), y, 4 + (b ? 4 : 9) * Math.random(), 190 * (Math.random() - .5), -60 - 170 * Math.random()); return !!b; },
};

/** 아이콘 구슬의 색상 (oklch). 이웃한 카드가 서로 다르게 돌아간다 */
const ORBS = [232, 145, 62, 200, 300, 105, 20], orbOf = (i) => ORBS[(i + (i >> 1)) % ORBS.length];

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'aero', heavy: 7.2, panes, inside, field, air, frag, wall: true, layers: ['shore', 'town', 'hills'], live: (colors) => 'live' + colors.day, apart: () => ['cloud', 'polar', 'mill', 'grass', 'butterfly', 'bubble', matchMedia('(prefers-color-scheme: dark)').matches ? 'live1' : 'live0'], pop: .93, enter: 36, pace: { hot: 170, came: 220, left: 140, sheet: 190 },
  drops: [['#board.blank > .boardph, #board:not(.blank) > .board', { mine: true }]],
  colors: (rgb, { solid, sharp }) => {
    const night = rgb('var(--ink)')[0] > .5, L = night ? LIMITS.dark : LIMITS.light, plain = solid || sharp; night1 = night;
    return { main: rgb('var(--accent)'), high1: rgb('var(--sky)'), low1: rgb('var(--haze)'), far1: rgb('var(--hill)'), near2: rgb('var(--grass)'), tip: rgb('var(--tip)'), pane1: rgb('var(--glass)'), rim: rgb('var(--rim)'), warm: rgb('var(--warm)'), focus: rgb('var(--accent)'),
      day: night ? 0 : 1, night: night ? 1 : 0, airy: sharp ? 0 : 1, lo: L.lo, hi: L.hi, dusk: night ? [0, .02, .05] : [.01, .13, .25], clear: plain ? 1 : .16, haze1: plain ? 1 : 0, dusty: sharp ? 0 : 1 };
  },
  press: { size: .02, px: 2, lean: 0 },
  springs: { press: [620, 32], open: [300, 27], close: [900, 58], view: [300, 34] },
  dim: (night) => (night ? .45 : .22),
  edge: () => true, // 막대의 글도 유리 위에 있어야 하므로 맨 위에서도 바탕을 둔다
  read(rgb, p, el) {
    if (p.icon) { const all = [...document.querySelectorAll('.cardicon')], i = all.indexOf(el); p.tint = rgb('oklch(' + (rgb('var(--ink)')[0] > .5 ? '.58 .13 ' : '.76 .14 ') + orbOf(i) + ')'); return; }
    const s = getComputedStyle(el);
    if (el instanceof SVGGraphicsElement) { p.shine = 1; p.on = 1; p.quiet = el.closest('.tblock') ? QUIET : 1; p.round = (parseFloat(s.rx) || 0) * (el.getScreenCTM()?.a || 1); return; }
    if (el.classList.contains('card')) p.hue = rgb('oklch(' + (rgb('var(--ink)')[0] > .5 ? '.52 .13 ' : '.80 .13 ') + orbOf([...document.querySelectorAll('.card')].indexOf(el)) + ')');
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
      draw('pane', box(m), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, hot: card ? hot : 0, down: card ? down : 0, deep: sheet ? 1 : 0, solid1: colors.haze1 || (card ? .14 : still ? .16 : .62), tone1: p.hue || colors.card, toned: card && p.hue && !colors.haze1 ? (night ? .42 : .62) : 0, head: sheet ? y + p.head * (q.box[3] / Math.max(p.box[3], 1)) * dpr : 0 });
      return;
    }
    draw('gel', box(16 * dpr), { ...own, label: text, rect, r, on: see, body: p.ink || p.tint || colors.card, gloss: GLOSS[night ? 'dark' : 'light'], hot, down, off: p.off || 0, spot: [glow.x * dpr, glow.y * dpr] });
  },
};
export const ready = (work, idle) => prepare(skin, undefined, idle), shaders = () => shadersOf(skin);
export const start = (how) => run(skin, how);
 (how) => run(skin, how);
