// 테마 공통 엔진. 테마 파일(glass.js 따위)이 부른다. 사용자가 테마를 받겠다고 할 때만 함께 받는다 (js/app/theme.js).
// 크롬 157부터 되는 HTML-in-Canvas로 화면의 내용(목록, 판)을 캔버스에 그리고, 떠 있는 막대·단추·창 자리마다 테마가 정한 모양을 그 위에 그린다.
// 여기서 맡는 것: 요소를 캔버스로 옮기고 되돌리기, 굴리기, 화면과 창의 전환, 누름과 용수철, 색 띠 없애기, 미리 데우기.
// 테마가 맡는 것(Skin): 무엇을 띄울지, 어떤 모양과 색으로 그릴지.
// 무엇도 갑자기 나타나거나 사라지지 않는다: 화면은 밀려 오가고, 창은 누른 단추에서 자라나고, 판은 앞 모습에서 녹아들며 바뀐다.
// 그동안에도 조작은 바로 듣는다 (진짜 요소는 이미 새 자리에 있고, 그림만 따라간다).
// 배포한 사이트에서는 js/app/이 한 파일로 묶이므로 여기서 그쪽 모듈을 부르지 않는다
import { scaler } from './scale.js';

/** 테마 하나가 정하는 것
 * @typedef {object} Skin
 * @property {string} name  <html>에 붙는 클래스
 * @property {number} heavy  무게: 한 장면을 화소 백만 개로 그리는 데 드는 셈(GFLOP). 느린 기기에서 처음 해상도를 정한다 (scale.js)
 * @property {any[]} panes  띄울 곳. css가 둘 이상이면 모두를 감싸는 한 장. deep: 1은 창, 그보다 작으면 알림. over: 어느 창 위에 있는지. main: 주된 단추, slide: 자리가 바뀌면 미끄러져 간다, twin: 화면을 바꿀 때 서로 이어지는 막대, thumb: 고른 것 표지, plate: 누를 수 없는 바탕 판
 * @property {{ step: (dt: number, now: any) => boolean, values: () => any, sprites?: () => any[], tap?: (x: number, y: number) => boolean }} [air]  풍경 속에서 떠다니는 것. step은 장면마다 움직이고 아직 움직이는지 돌려준다(조작이 멈추면 잦아들어야 한다). values는 셰이더에 넘길 값, sprites는 live 위에 하나씩 얹을 것 [셰이더, 네모, 값, [꼭짓점 수, 벌 수]] (제 꼭짓점 셰이더로 풀잎처럼 여럿을 한 번에 그릴 때만 넷째를 적는다), tap은 빈 곳을 눌렀을 때
 * @property {string} inside  캔버스 안에 있는 단추와 아이콘. 글자는 그려진 내용에서 가져와 얹는다
 * @property {string[]} [layers]  wall 위에 차례로 겹칠 셰이더의 이름. 복잡한 풍경은 겹으로 나눠야 번역이 동시에 되어 빨리 켜진다
 * @property {boolean} [wall]  셰이더 wall로 그린 풍경을 크기나 색이 바뀔 때 한 번만 그려 두고, field에서 wall로 읽는다 (그리기 무거운 바탕)
 * @property {(colors: any) => string} [live]  wall을 읽어 움직이는 풍경을 그리는 셰이더의 이름 (색에 따라 다른 것을 쓸 수 있다). air가 움직일 때만 한 번 그려 두고, field는 그것을 wall로 읽는다 (여러 셰이더에 넣으면 번역이 그만큼 길어진다)
 * @property {() => string[]} [apart] 뒤로 미뤄 번역할 셰이더의 이름들: 풍경 위에 얹는 것(air.sprites)과 지금은 쓰지 않는 것(낮에는 밤의 하늘)
 * @property {string} field  바탕을 칠하는 GLSL: vec3 field(vec2 p)
 * @property {(scene: string) => Record<string, string | string[]>} frag  셰이더 ([꼭짓점 셰이더, 셰이더]로 적으면 제 꼭짓점 셰이더를 쓴다). page(내용을 화면에 까는 것)는 꼭 있어야 한다. over가 있으면 내용과 카드 위, 떠 있는 단추 아래에 덧그린다 (제자리에 있는 막대 바탕). last가 있으면 다 그린 화면(from)을 마지막에 한 번 거른다 (last2, last3이 있으면 앞의 결과를 이어서)
 * @property {(rgb: (css: string) => number[], state: { solid: boolean, sharp: boolean, options: any }) => any} colors  셰이더에 넘길 색
 * @property {{ size: number, px: number, lean: number }} press  누르면 커지는 비율과 그 한계(px), 끄는 쪽으로 늘어나는 정도
 * @property {{ press: number[], open: number[], close: number[], view: number[] }} springs  움직임의 용수철 [세기, 잦아듦]: 누름, 창 열기, 창 닫기, 화면 바꾸기
 * @property {(night: boolean) => number} dim  창 뒤가 어두워지는 정도
 * @property {(scrolled: number, view: string) => boolean} edge  위 막대 밑으로 내용이 지나갈 때의 처리를 켤지
 * @property {(luma: number, old: boolean, night: boolean) => boolean} [flip]  뒤가 이 밝기면 글자색을 뒤집을지
 * @property {(rgb: (css: string) => number[], pane: any, el: HTMLElement) => void} [read]  자리를 잴 때 CSS에서 색과 모서리를 읽어 둔다 (pane.tint에 적으면 바뀔 때 스며든다)
 * @property {(options: any, puzzle: string) => Record<string, string>} [vars]  고른 것과 지금 퍼즐에 따라 <html>에 적는 CSS 변수
 * @property {(options: any, puzzle: string) => Record<string, string> | null} [cardVars]  목록의 카드마다 따로 줄 변수. 있으면 카드에 .hued가 붙는다
 * @property {boolean} [grow]  화면을 바꿀 때 누른 카드가 커져 판이 된다 (없으면 옆으로 밀려 들어온다)
 * @property {boolean} [rise]  화면 아래에 붙는 창은 단추에서 자라지 않고 아래에서 밀려 올라온다
 * @property {boolean} [wave]  누른 자리에서 물결이 번진다 (pane.wave)
 * @property {boolean} [bend]  끝까지 굴리면 내용이 늘어났다 돌아온다
 * @property {boolean} [loose]  '퍼즐 만든 분들'의 목록 단추를 막대에 띄우지 않고 글과 함께 굴린다 (바탕이 없는 단추라 글 위에 겹쳐 보인다)
 * @property {boolean | ((panes: any[]) => boolean)} [still]  빛과 흐림을 쓰지 않는다: 마우스를 따라 그리거나 뒤를 흐리게 할 일이 없다. 함수면 흐림만 그때그때 정한다 (뒤가 비치는 것이 떠 있을 때만 흐린다)
 * @property {number} [pop]  창이 단추에서 자라나는 대신 제자리에서 이 배율로부터 제 크기로 내려앉는다. pane의 hang: 1이면 위에서 아래로 펼쳐진다
 * @property {number} [enter]  화면을 바꿀 때 새 화면이 이만큼(px) 아래에서 올라오며 나타나고, 돌아갈 때는 아래로 내려가며 사라진다
 * @property {{ glsl: string, ms: number }} [turn]  화면을 바꿀 때 새 화면이 드러나는 모양: vec4 turn(vec4 앞, vec4 새, vec2 자리, float 0~1)과 걸리는 시간
 * @property {{ hot: number, came: number, left: number, sheet: number }} [pace]  마우스를 올림, 막대가 나타남·사라짐, 창이 나타남·사라짐에 걸리는 시간(ms)
 * @property {[string, any][]} [drops]  캔버스 안의 둥근 것의 그림자와 받침 [고르개, { near, far: 그림자 [아래로, 번짐, 넓힘, 세기], hot: 마우스를 올렸을 때, ring: 받침의 너비, body: 받침의 색, mine: true면 테마의 lay가 그린다 }]
 * @property {(brand: HTMLElement, now: { dpr: number, colors: any, turn: number }) => void} [glint]  제목 옆 아이콘에 빛을 그린다 (turn: 빛이 오는 쪽)
 * @property {(from: { gl: any, made: any, world: HTMLElement, others: HTMLElement[], wake: () => void }) => any} [hand]  브라우저가 그린 내용을 쓰지 않고 테마가 모두 손수 그린다 (크레용). 돌려주는 것: world(내용), over(막대·창·알림), line(막대의 가장자리), anew(화면이 바뀜), start(켜는 막이 걷힘), forget(색이 바뀜), begin, busy, off
 * @property {ReturnType<typeof import('./pieces.js').pieces>} [board]  판의 칸과 조각을 테마의 재질로 그린다 (pieces.js). 브라우저는 숫자와 표시만 그린다
 * @property {() => void} [off]  끌 때 치울 것
 * @property {(draw: (name: string, box: number[], values: any) => void, pane: any, now: any) => void} lay  떠 있는 것 하나를 그린다
 */

// 그림은 기울기 없이 읽는다: 줄인 그림(mipmap)이 없어 모양은 같고, 반복문 안에서 읽을 때 번역기가 기울기를 셈하려고 모두 펼치지 않아 번역이 몇 배 빠르다
export const GLSL = '#version 300 es\nprecision highp float;\n#define texture(s, p) textureLod(s, p, 0.)\n';
const VERT = GLSL + `
uniform vec4 box; uniform vec2 view; uniform float up; out vec2 at; // box: 그릴 자리(화소, 위에서부터)
void main() { at = box.xy + box.zw * vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(at.x / view.x * 2. - 1., (1. - at.y / view.y * 2.) * up, 0, 1); }`;
/** Skin의 frag에 print로 넣으면 창과 알림을 제 크기로 한 장에 그려 두고(from), 커지고 옮겨지는 동안에는 그 그림을 늘려 얹는다. 크기마다 다시 그리면 종이 결과 찢긴 가장자리, 획이 장면마다 달라진다. rest: 제 크기의 네모, rect: 지금의 네모 */
export const PRINT = GLSL + `in vec2 at; out vec4 o; uniform vec2 view; uniform vec4 rest, rect; uniform float on; uniform sampler2D from;
void main() { vec2 q = rest.xy + (at - rect.xy) * rest.zw / rect.zw; if (q.x < 0. || q.y < 0. || q.x > view.x || q.y > view.y) discard; q.y = view.y - q.y;
  vec2 c = floor(q - .5) + .5, f = q - c, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (1.5 * f - 2.5), w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (.5 * f - .5), m = w1 + w2, a = (c - 1.) / view, b = (c + w2 / m) / view, d = (c + 2.) / view; // 두 점만 섞으면 움직이는 동안 흐려지므로 둘레 열여섯 점을 아홉 번에 읽는다 (캣멀롬)
  o = max((texture(from, a) * w0.x + texture(from, vec2(b.x, a.y)) * m.x + texture(from, vec2(d.x, a.y)) * w3.x) * w0.y + (texture(from, vec2(a.x, b.y)) * w0.x + texture(from, b) * m.x + texture(from, vec2(d.x, b.y)) * w3.x) * m.y + (texture(from, vec2(a.x, d.y)) * w0.x + texture(from, vec2(b.x, d.y)) * m.x + texture(from, d) * w3.x) * w3.y, 0.); o.rgb = min(o.rgb, vec3(o.a)); o = min(o, 1.) * on; }`;
/** 화면이 바뀌는 동안의 내용: 앞 화면(prev)과 새 화면(page)이 함께 있다. 셰이더마다 이것을 셈하면 번역이 갑절로 걸리므로(유리는 0.8초), 'flat'만 이것을 한 번 그리고 나머지는 그 그림(seen)을 읽는다 */
const change = (turn) => GLSL + `
in vec2 at; out vec4 o;
uniform vec2 view; uniform sampler2D page, prev; uniform vec4 go; uniform vec2 sink; uniform float px;
vec4 one(sampler2D s, vec2 p) { return p.x < 0. || p.x > view.x || p.y < 0. || p.y > view.y ? vec4(0) : texture(s, p / view); }
vec4 shaded(vec4 c, float d) { float s = .16 * exp(-d / (px * 26.)) * min(1., 4. * (1. - go.z)) * min(1., 6. * go.z); return c * (1. - s) + vec4(0, 0, 0, s); } // 위에 있는 화면이 아래 화면에 드리우는 그림자
${turn ? turn.glsl : ''}
vec4 content(vec2 p) { // sink: 새 화면과 앞 화면이 아래로 내려간 만큼. go: 새 화면이 밀린 만큼, 앞 화면이 밀린 만큼, 새 화면이 나타난 정도, 0 녹아듦·1 새 화면이 덮음·2 앞 화면이 걷힘
  if (go.z >= 1.) return texture(page, p / view);
  vec4 a = one(page, p - vec2(go.x, sink.x)), b = one(prev, p - vec2(go.y, sink.y));
  if (go.w < .2) return mix(b, a, go.z);
  if (go.w < .5) return ${turn ? 'turn(b, a, p, 1. - pow(1. - go.z, 1. / 3.)); // ' : ''}b * (1. - smoothstep(0., .42, go.z)) + a * smoothstep(.22, 1., go.z); // 화면을 통째로 바꿀 때는 둘이 겹쳐 비치지 않게, 앞 화면이 먼저 물러난다
  float d = p.x - (go.w < 1.5 ? go.x : go.y), k = smoothstep(-px, px, d);
  return go.w < 1.5 ? mix(shaded(b, max(-d, 0.)), a, k) : mix(shaded(a, max(-d, 0.)), b, k);
}
void main() { o = content(at); }`;
// 유리 뒤의 장면: 은은한 색 바탕 위에 내용
const sceneOf = (field) => GLSL + `
in vec2 at; out vec4 o;
uniform vec2 view; uniform sampler2D page, seen; uniform vec3 paper; uniform float px, dusty, beat0; uniform sampler2D dust;
vec4 content(vec2 p) { return texture(seen, p / view); }
${field}
float speck(int c) { ivec2 q = ivec2(gl_FragCoord.xy) + ivec2(7, 23) + ivec2(13, 5) * c; return texelFetch(dust, ivec2(q.x & 31, (q.y & 31) + 32 * ((int(beat0) + 8) & 15)), 0).r * 255. / 256. - .498; }
// 물든 바탕(dusty)에는 여기서 잡음을 한 겹 넣고 내보낼 때(show) 또 한 겹 넣는다. 한 겹만 넣으면 8비트에 딱 맞는 자리만 잡음이 없어 고리처럼 보인다: 두 겹이면 어디서나 세기가 같다. 카드처럼 덮인 곳에는 들어가지 않는다
vec3 ground(vec2 p) { return field(p) + dusty * vec3(speck(0), speck(1), speck(2)) / 255.; }
vec3 scene(vec2 p) { vec4 t = content(p); return t.rgb + ground(p) * (1. - t.a); }`;
export const SHAPE = `
const vec3 Y = vec3(.2126, .7152, .0722);
// 둥근 네모까지의 거리. 큰 판과 아이콘은 모서리가 이어지듯 휜다 (원보다 조금 더 네모난 곡선)
float box1(vec2 p, vec4 b, float r, float soft) { vec2 q = abs(p - b.xy - b.zw * .5) - b.zw * .5 + r, m = max(q, 0.); float n = mix(2., 2.6, soft); return pow(pow(m.x, n) + pow(m.y, n), 1. / n) + min(max(q.x, q.y), 0.) - r; }`;
const shared = (SCENE, turn) => ({
  flat: change(turn), // 지금 보이는 내용을 그대로 떠 둔다 (바뀌는 동안의 장면, 다음 바뀜의 앞 모습)
  // 화면에 내보내기. 16비트로 섞은 색을 8비트로 줄일 때 띠가 지지 않게 시공간 블루 노이즈로 반 단계 안쪽만 흔든다 (이미 8비트에 딱 맞는 색은 그대로다)
  show: GLSL + `in vec2 at; out vec4 o; uniform vec2 view; uniform sampler2D from, noise; uniform float beat;
    float n(ivec2 p, int c) { p += ivec2(11, 19) * c; return texelFetch(noise, ivec2(p.x & 31, (p.y & 31) + 32 * (int(beat) & 15)), 0).r * 255. / 256.; }
    void main() { ivec2 p = ivec2(at); o = vec4(texelFetch(from, ivec2(gl_FragCoord.xy), 0).rgb + (vec3(n(p, 0), n(p, 1), n(p, 2)) - .498) / 255., 1); }`,
  // 카드가 커져 판이 되는(또는 판이 카드로 줄어드는) 상자. 안의 화면은 상자 폭에 맞춰 함께 커진다. see: 안의 화면이 드러난 정도, dim: 상자 바깥이 어두워지는 정도. left: 카드에 있던 내용(list의 card 자리)이 남은 정도. 상자와 함께 움직이고 커진다
  grow: GLSL + SHAPE + `in vec2 at; out vec4 o; uniform vec2 view; uniform sampler2D from, list; uniform vec4 rect, card; uniform vec3 body; uniform float r, see, dim, px, on, left;
    void main() {
      float d = box1(at, rect, r, 0.), in1 = clamp(.5 - d, 0., 1.), s = dim + .2 * exp(-max(d, 0.) / (px * 14.)) * step(.001, dim);
      vec4 t = texture(from, (at - rect.xy) * view.x / rect.z / view) * see; vec3 c = body * (1. - t.a) + t.rgb; vec2 q = (at - rect.xy) * card.z / rect.z; vec4 u = texture(list, (q + card.xy) / view) * left * clamp(card.w - q.y, 0., 1.); c = c * (1. - u.a) + u.rgb;
      o = vec4(c * in1, in1 + s * (1. - in1)) * on;
    }`,
  // 끝까지 굴렸을 때 내용이 늘어난다. pull: 늘어난 비율 (+는 위 끝, -는 아래 끝)
  bend: GLSL + 'in vec2 at; out vec4 o; uniform vec2 view; uniform sampler2D from; uniform float pull; void main() { float y = pull > 0. ? at.y / (1. + pull) : view.y - (view.y - at.y) / (1. - pull); o = vec4(texture(from, vec2(at.x / view.x, 1. - y / view.y)).rgb, 1); }',
  // 그림자와 받침. 크롬이 그리게 하면 처음에 0.2~0.7초 멈춘다 (theme.css의 '둥근 것'). 안쪽 네모(rect)는 비워 두고 모서리만 덮어 둥글게 보이게 한다. halo: 초점 테두리
  drop: GLSL + SHAPE + `in vec2 at; out vec4 o; uniform vec2 view, edge, fade; uniform float sill; uniform vec4 rect, near, far; uniform vec3 body, tone, focus; uniform float r, ring, px, on, halo;
    float soft(vec4 s) { return s.w > 0. ? s.w * smoothstep(s.y, -s.y, box1(at - vec2(0, s.x), rect, r, 0.) - s.z) : 0.; }
    void main() {
      float d = box1(at, rect, r, 0.), band = ring > 0. ? clamp(.5 - d + ring, 0., 1.) : 0., a = 1. - (1. - soft(near)) * (1. - soft(far));
      vec4 c = vec4(tone * a, a) * (1. - band) + vec4(body * band, band);
      float line = halo * clamp(2. - abs(d - ring - 3.5 * px) / px, 0., 1.); c = c * (1. - line) + vec4(focus * line, line);
      float up = edge.x > 0. ? smoothstep(edge.x * 1.25, edge.x * .55, at.y) * fade.x : 0., low = edge.y > 0. ? smoothstep(edge.y * 1.25, edge.y * .4, sill - at.y) * .7 * fade.y : 0.;
      // 받침은 판의 가장자리에 1픽셀 겹친다: 맞대기만 하면 화면 배율에 따라 둘 사이로 바탕이 비친다
      o = c * clamp(d + (ring > 0. ? 1.5 : .5), 0., 1.) * (1. - max(up, low)) * on;
    }`,
  copy: GLSL + 'in vec2 at; out vec4 o; uniform vec2 view; uniform sampler2D from; void main() { o = texture(from, at / view); }',
  dark: GLSL + 'in vec2 at; out vec4 o; uniform float dim; uniform vec3 dusk; void main() { o = vec4(dusk * dim, dim + at.x * 0.); }',
  // 작게 줄이기 (네 곳을 이웃과 함께 읽어 고르게)
  small: SCENE + `uniform float step1; void main() { vec4 s = vec4(0); for (int i = 0; i < 4; i++) s += content(at + (vec2(i & 1, i >> 1) - .5) * step1 * .5); s /= 4.; o = vec4(s.rgb + field(at) * (1. - s.a), 1); }`,
  blur: GLSL + `in vec2 at; out vec4 o; uniform vec2 view, dir; uniform sampler2D from;
    void main() { vec2 q = at / view; vec3 s = texture(from, q).rgb * .227; s += (texture(from, q + dir * 1.385).rgb + texture(from, q - dir * 1.385).rgb) * .316; s += (texture(from, q + dir * 3.231).rgb + texture(from, q - dir * 3.231).rgb) * .0703; o = vec4(s, 1); }`,
});
/** 스스로 움직이는 조각이 있는 퍼즐: 판이 바뀔 때 앞 모습을 겹치면 조각이 둘로 보인다 */
const MOVING = ['klotski', 'tilt', 'pipes'];

/** 다음 장면까지 쉰다: 그 사이에 화면이 그려지고 누른 것도 받는다. 탭이 가려져 장면이 오지 않으면 기다리지 않는다 */
let shown0 = -1; // 마지막으로 장면을 내보낸 때
/** 잠깐 쉰다. 앞 장면에서 40ms가 지났으면 다음 장면이 나갈 때까지, 아니면 차례만 넘긴다. 쉴 때마다 장면을 기다리면 장면 하나가 0.1초인 느린 휴대폰에서는 일보다 기다림이 길다 @param {boolean} [frame] 늘 다음 장면까지 */
export const breath = (frame = false) => new Promise((r) => { if (!frame && performance.now() - shown0 < 40) { setTimeout(r); return; } const go = () => { shown0 = performance.now(); setTimeout(r); }; requestAnimationFrame(go); setTimeout(go, 80); });
/** 지금 화면의 글을 새 글꼴로 보이지 않게 한 조각씩 배치해 본다. 처음 쓰는 글자는 배치가 느려서, 한꺼번에 바꾸면 0.2초쯤 멈춘다 @param {string} name */
export const rehearse = async (name) => {
  const host = document.createElement('div'); host.className = 'themeread ' + name; host.inert = true; host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  for (const text of ['', 'a', '가']) { host.textContent = text; void host.offsetHeight; await breath(); } // 새 글꼴을 담은 스타일이 붙으면 화면 전체를 한 번 다시 배치한다('' 때). 그것과 영문·한글 글꼴의 첫 글자를 다른 장면으로 나눈다
  await document.fonts.ready; // 위에서 글꼴을 받기 시작했다
  let from = performance.now(), share = 8; // 한 장면에 일할 시간(ms)
  for (const el of document.querySelectorAll('.brand, main p, main h1, .card, .cards ~ *, .playhead, .actions, #pad, .foot, dialog[open] > *')) { // 열려 있는 창은 테마 창이다: 빠뜨리면 켜는 순간에 그 글을 처음 배치한다
    if (!el.checkVisibility()) continue;
    const copy = /** @type {HTMLElement} */ (el.cloneNode(true));
    for (const e of [copy, ...copy.querySelectorAll('[id]')]) e.removeAttribute('id');
    for (const e of copy.querySelectorAll('img, svg')) e.remove();
    // 글 한 마디씩 넣는다: 글꼴을 처음 쓰는 글은 한 마디로도 느린 휴대폰에서 0.1초 가까이 걸린다
    const words = /** @type {[Text, string][]} */ ([]), walk = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const t = /** @type {Text} */ (walk.currentNode); if (t.data.trim()) { words.push([t, t.data]); t.data = ''; } }
    host.replaceChildren(copy);
    for (const [t, said] of words) {
      t.data = said; void host.offsetHeight;
      const now = performance.now();
      if (now - from > share) { await breath(); from = performance.now(); share = Math.min(Math.max(8, (from - now) / 2), 24); } // 장면이 느린 기기에서는 쉰 시간의 절반까지 일한다: 8ms로 묶으면 일보다 쉬는 시간이 길어 몇 초가 걸린다 (js/app/dom.js의 breathe처럼)
    }
  }
  host.remove();
};

/** 셰이더를 번역한다. 다 됐는지는 기다리지 않고 묻는다: 바로 결과를 물으면 번역이 끝날 때까지 화면이 멈춘다 @param {any} gl @param {string} vertex @param {Record<string, any>} frags [꼭짓점 셰이더, 셰이더]로 적으면 제 꼭짓점 셰이더를 쓴다 @returns {Promise<Record<string, { p: any, at: any, own?: boolean }>>} */
export const compile = async (gl, vertex, frags) => {
  const aside = gl.getExtension('KHR_parallel_shader_compile'), most = Math.max(2, (navigator.hardwareConcurrency || 4) >> 1);
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const vert = shader(gl.VERTEX_SHADER, vertex), prog = /** @type {Record<string, { p: any, at: any, own?: boolean }>} */ ({});
  for (const [name, text] of Object.entries(frags).sort((a, b) => String(b[1]).length - String(a[1]).length)) { // 긴 것부터: 번역하는 줄은 몇 개뿐이라 오래 걸리는 것이 뒤에 서면 그만큼 늦어진다
    const p = gl.createProgram(), at = {};
    const [v, f] = Array.isArray(text) ? [shader(gl.VERTEX_SHADER, text[0]), text[1]] : [vert, text];
    gl.attachShader(p, v); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
    prog[name] = { p, at, own: Array.isArray(text) };
    if (aside) { const doing = () => Object.values(prog).filter(({ p }) => !gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR)).length; while (Object.keys(prog).length >= most && doing() >= most) await new Promise((r) => setTimeout(r, 8)); } // 코어의 절반만큼만 맡긴다 (js/warm.js와 같은 까닭)
    if (Object.keys(prog).length % 6 === 0) await breath(); // 한꺼번에 맡기면 그래픽 쪽이 앞부분을 읽느라 0.1~0.2초 화면을 못 내보낸다
  }
  const all = Object.values(prog);
  for (let i = 0, was = -1; aside && i < 400; i++) {
    const done = all.filter(({ p }) => gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR)).length;
    if (done !== was) document.dispatchEvent(new CustomEvent('pz-step', { detail: (was = done) / all.length })); // 기다리는 표지의 막대 (js/app/theme.js)
    if (done === all.length) break;
    await new Promise((r) => setTimeout(r, 16));
  }
  let from = performance.now();
  for (const [name, { p, at }] of Object.entries(prog)) { // 다 맡긴 뒤에 묻는다: 하나씩 물으면 번역을 차례로 기다리게 된다
    if (performance.now() - from > 12) { await breath(); from = performance.now(); } // 물을 때마다 그래픽 쪽의 대답을 기다린다: 모두 이으면 느린 휴대폰에서 0.1초가 넘는다
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p) + gl.getShaderInfoLog(gl.getAttachedShaders(p)[1]));
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p, i); at[u.name.replace('[0]', '')] = [gl.getUniformLocation(p, u.name), u.type]; }
  }
  return prog;
};
/** 화면의 요소를 담아 그릴 캔버스. size: 처음 크기. 그래픽을 연 다음에 크기를 바꾸면 그래픽 쪽의 대답을 기다리므로 먼저 정한다 @param {number[]} [size] @returns {{ canvas: any, gl: any }} */
export const paper = (size) => {
  const canvas = /** @type {any} */ (document.createElement('canvas'));
  canvas.setAttribute('content', 'drawable'); canvas.className = 'themepage'; if (size) [canvas.width, canvas.height] = size;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  if (!gl) throw new Error('WebGL2 없음');
  return { canvas, gl };
};

let noise = /** @type {Uint8Array | null} */ (null);
/** 테마의 셰이더 전부 (공통 + 테마 것) */
const fragsOf = (skin) => { const SCENE = sceneOf(skin.field), all = { ...shared(SCENE, skin.turn), ...skin.frag(SCENE) }; for (const name of skin.apart?.() || []) delete all[name]; return all; };
/** 켠 다음에 번역해도 되는 것: 판의 조각과 skin.apart */
const laterOf = (skin) => { const SCENE = sceneOf(skin.field), all = skin.frag(SCENE); return { ...Object.fromEntries((skin.apart?.() || []).map((name) => [name, all[name]])), ...skin.board?.frag(SCENE) }; };
/** 일꾼(js/warm.js)이 먼저 번역해 둘 셰이더들. ready가 맡기는 것과 글자까지 같아야 다시 번역하지 않는다. later: 켠 다음에 와도 되는 것 */
export const shadersOf = (skin) => ({ vertex: VERT, frags: fragsOf(skin), later: laterOf(skin) });
/** 켜기 전에 뒤에서 다 마쳐 둘 것: 노이즈(tests/noise.js)를 받고 셰이더를 번역한다. 다 된 다음에 화면을 넘겨받으므로 빈 화면이 비치지 않는다. 돌려주는 것을 start에 넘긴다. idle: 그래픽 쪽이 한가해졌을 때. 그 값은 [일꾼에게 later를 맡기고 다 됐을 때 끝나는 약속을 주는 함수, 그래픽 장치의 빠르기], maps: 테마가 만든 되풀이되는 그림들 { 셰이더에서 쓸 이름: { size, data } } */
export async function ready(skin, maps = Promise.resolve({}), idle = Promise.resolve(/** @type {any[]} */ ([]))) {
  const read = rehearse(skin.name);
  if (!noise) {
    const r = await fetch(new URL('noise.bin', import.meta.url)); if (!r.ok) throw new Error('noise.bin');
    noise = new Uint8Array(await r.arrayBuffer());
  }
  const [rest, speed] = await idle;
  // 그래픽 쪽의 대답을 기다려야 하는 것은 셰이더를 맡기기 전에 여기서 묻는다: 맡긴 뒤에 물으면 번역이 끝날 때까지 0.1초쯤 멈춘다
  const rule = ruler(); document.body.append(rule); const tallest = Math.max(innerHeight, rule.offsetHeight); rule.remove();
  const full = devicePixelRatio || 1, pilot = scaler({ speed, dots: innerWidth * tallest * full * full, heavy: skin.heavy, scenery: !!skin.wall }), fit = full * pilot.page, { canvas, gl } = paper([innerWidth, tallest].map((v) => Math.round(v * fit))); await breath(); // 켜면 굴림 막대가 자리를 차지하지 않으므로 창의 폭 그대로다
  const deepColor = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); await breath(); // 색을 16비트로 섞을 수 있는지
  const later = laterOf(skin), linking = compile(gl, VERT, fragsOf(skin)); linking.catch(() => {}); // 잘못되면 아래의 await가 알린다
  // 판을 그리는 것과 skin.apart는 나머지가 끝난 뒤에 번역한다. 무거워서(유리는 1.8초) 이것을 기다리지 않고 켠다: 그사이 조각은 브라우저가 그린 대로 보이다가 서서히 바뀐다
  const pieced = linking.then(async (prog) => (Object.keys(later).length && await rest?.(), Object.keys(later).length ? compile(gl, VERT, later).then((p) => { Object.assign(prog, p); }) : undefined)); pieced.catch(() => {});
  await breath();
  const [glass, lid] = ['themeglass', 'themelid'].map((name) => { const c = document.createElement('canvas'); c.className = name; c.setAttribute('aria-hidden', 'true'); c.width = canvas.width; c.height = canvas.height; return c; });
  const show = /** @type {CanvasRenderingContext2D} */ (glass.getContext('2d', { alpha: false })), cover = /** @type {CanvasRenderingContext2D} */ (lid.getContext('2d')); show.drawImage(canvas, 0, 0); show.globalAlpha = .01; show.beginPath(); show.roundRect(0, 0, 14, 80, 8); show.fill(); show.globalAlpha = 1; // 굴림 막대(drawBar)의 모양도 여기서 한 번 그려 준비해 둔다
  cover.beginPath(); cover.roundRect(0, 0, 40, 40, 8); cover.clip(); cover.drawImage(canvas, 0, 0); // 둥글게 오려 그리기도 처음에는 준비가 든다: 여기서 한 번 해 둔다
  await breath();
  const dot = /** @type {any} */ (new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })); dot.fillRect(0, 0, 1, 1); dot.getImageData(0, 0, 1, 1);
  await breath();
  // 위는 다 보이고 맨 끝만 옅어지는 그림. 그러데이션으로 두면 처음 쓸 때 크롬이 0.5~1초 멈추므로 작은 그림으로 만들어 둔다
  const c = document.createElement('canvas'); c.width = 1; c.height = 256; const x = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })), d = x.createImageData(1, 256);
  for (let i = 0; i < 256; i++) d.data[i * 4 + 3] = 255 * (1 - smooth(243, 255, i));
  x.putImageData(d, 0, 0); const veil0 = 'url("' + c.toDataURL() + '")';
  const prog = await linking;
  if ((skin.apart?.() || []).some((name) => !(name in later))) await pieced; // 그사이 밤낮이 바뀌어 미룬 것이 필요해졌다
  if (skin.board && document.documentElement.classList.contains('playing')) await Promise.race([pieced, new Promise((r) => setTimeout(r, 120))]); // 거의 다 됐으면 처음부터 함께 보인다
  await read;
  const tiles = {};
  for (const [name, { size, data }] of Object.entries(await maps)) {
    const t = tiles[name] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  }
  return { tiles, pilot, canvas, glass, show, lid, cover, gl, prog, pieced, deepColor, dot, veil0 };
}

/** 용수철: 놓으면 살짝 지나쳤다가 돌아온다 */
export const spring = (x = 0, to = 0, near = .002) => ({ x, to, v: 0, step(dt, stiff, damp) {
  for (let left = dt / 1000; left > 0; left -= .004) { const h = Math.min(.004, left); this.v += (stiff * (this.to - this.x) - damp * this.v) * h; this.x += this.v * h; }
  if (Math.abs(this.v) < near * 8 && Math.abs(this.to - this.x) < near) { this.x = this.to; this.v = 0; return false; }
  return true;
} });
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, k) => a + (b - a) * k;
/** color-mix(in oklab, …)의 계산된 값 'oklab(L a b / 투명도)' → 0–1의 [r, g, b, a]. 다른 꼴이면 null. 캔버스에 칠해 되읽으면 그래픽 쪽을 기다리느라 멈춘다 @param {string} css @returns {number[] | null} */
export const oklab = (css) => {
  const m = /^oklab\(([^ ]+) ([^ ]+) ([^ )]+)(?: \/ ([^)]+))?\)$/.exec(css); if (!m) return null;
  const L = +m[1], a = +m[2], b = +m[3], l = (L + .3963377774 * a + .2158037573 * b) ** 3, n = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * n + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * n - .3413193965 * s, -.0041960863 * l - .7034186147 * n + 1.707614701 * s]
    .map((v) => clamp(v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).concat(m[4] === undefined ? 1 : +m[4]);
};
/** 네 모서리의 둥글기(px). 판과 창은 CSS로 둥글게 하지 않고 --round에 적는다 (theme.css) @param {CSSStyleDeclaration} s */
export const rounds = (s) => {
  const own = s.getPropertyValue('--round').trim(), [a, b = a, c = a, d = b] = own ? own.split(/\s+/) : [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
  return [a, b, c, d].map((v) => parseFloat(v) || 0);
};

/** 휴대폰과 태블릿: 손가락이 있고 마우스가 없는 기기 */
export const PALM = '(hover: none) and (pointer: coarse)';
/** 손가락으로 굴리기. 브라우저에 맡기면 주소창과 아래 막대가 접히고 펴지며 화면의 높이가 바뀌므로, 끌기와 미끄러짐을 직접 셈해 scrollTo로 옮긴다 (이렇게 옮기면 막대는 움직이지 않는다).
 * 굴린 자리는 그대로 페이지의 것이라 앱, 굴림 막대, 화면 읽기 프로그램은 다른 때와 같다. CSS의 touch-action에서 pan-y를 뺀 곳에서만 쓴다
 * @param {{ on: (to: any, type: string, f: (e: any) => void, more?: any) => void, free: (e: PointerEvent) => boolean, end: () => number, next: () => void }} how free: 이 손가락이 굴려도 되는지, end: 끝까지 굴린 자리, next: 다음 장면을 부른다 */
export const fingers = ({ on, free, end, next }) => {
  // 손을 뗀 뒤의 미끄러짐은 빠르기가 FADE마다 1/e로 준다. 지난 시간으로 자리를 바로 셈하므로 장면이 빠져도 같은 곳에 선다
  const FADE = 400, SLOP = 8;
  let coast = /** @type {null | { v: number, from: number, at: number, t: number }} */ (null), drag = /** @type {any} */ (null), caught = /** @type {null | number} */ (null);
  const speedNow = (t) => (coast ? coast.v * Math.exp((coast.t - t) / FADE) : 0);
  on(window, 'pointerdown', (e) => {
    const speed = coast ? speedNow(performance.now()) : 0; coast = null; caught = Math.abs(speed) > .05 ? e.pointerId : null; // 미끄러지는 것을 짚어 세운 손가락은 단추를 누르지 않는다
    drag = e.isPrimary && e.pointerType !== 'mouse' && e.target instanceof Element && end() > 0 && free(e) ? { id: e.pointerId, x: e.clientX, y: e.clientY, from: 0, going: false, speed, seen: [] } : null;
  }, { capture: true, passive: true });
  on(window, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.going) {
      const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y); if (Math.max(dx, dy) < SLOP) return;
      if (dx > dy) { drag = null; return; }
      drag.going = true; drag.y = e.clientY; drag.from = scrollY; // 여기서부터 따라가 처음에 튀지 않는다
    }
    const y = drag.from + drag.y - e.clientY, to = clamp(y, 0, end()); if (y !== to) { drag.from = to; drag.y = e.clientY; } // 끝을 지나친 만큼은 버려, 되돌리면 바로 따라온다
    scrollTo(0, to); drag.seen.push([e.timeStamp, e.clientY]); while (e.timeStamp - drag.seen[0][0] > 100) drag.seen.shift();
  }, { capture: true, passive: true });
  on(window, 'pointerup', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { going: went, seen: path, speed } = drag, a = path[0], b = path[path.length - 1]; drag = null;
    if (!went || path.length < 2 || e.timeStamp - b[0] > 60 || b[0] - a[0] < 8) return; // 멈추었다가 뗐으면 미끄러지지 않는다
    let v = (a[1] - b[1]) / (b[0] - a[0]); if (v * speed > 0) v += speed; // 미끄러지는 중에 같은 쪽으로 또 튕기면 더 빨라진다
    if (Math.abs(v) > .1) { coast = { v: clamp(v, -7, 7), from: scrollY, at: scrollY, t: performance.now() }; next(); }
  }, { capture: true, passive: true });
  on(window, 'pointercancel', () => { drag = null; }, { capture: true });
  on(window, 'click', (e) => { if (caught !== null && e.pointerId === caught) { e.preventDefault(); e.stopImmediatePropagation(); } caught = null; }, { capture: true });
  /** 장면마다 부른다. 아직 미끄러지는 중이면 참 */
  return (t) => {
    if (!coast) return false;
    if (Math.abs(scrollY - coast.at) > 2) { coast = null; return false; } // 그사이 다른 까닭으로 자리가 바뀌었다 (화면 바꾸기, 초점, 바퀴)
    const v = speedNow(t), y = coast.from + (coast.v - v) * FADE, to = clamp(y, 0, end()); scrollTo(0, to); coast.at = scrollY;
    if (y !== to || Math.abs(v) < .015) coast = null;
    return !!coast;
  };
};
/** 휴대폰의 막대가 접히고 펴져도 바뀌지 않는 두 높이를 재는 자: 막대가 다 나왔을 때(폭에 100svh)와 다 접혔을 때(높이에 100lvh) */
export const ruler = () => { const e = document.createElement('i'); e.style.cssText = 'position:fixed;top:0;left:0;width:100svh;height:100lvh;visibility:hidden;pointer-events:none;contain:strict'; return e; };

/** 테마를 켜는 함수를 만든다. build는 바꿀 때마다 되돌리는 일을 undo에 넣는다. 끌 때는 그것을 거꾸로 한다. 켜는 도중 어디서 잘못돼도 그때까지 한 것이 모두 되돌려져 기본 화면이 그대로 남는다
 * @param {(tools: { stop: AbortController, undo: (() => void)[] }, ...how: any[]) => Promise<any>} build */
export const undoable = (build) => async (/** @type {any[]} */ ...how) => {
  const stop = new AbortController(), undo = /** @type {(() => void)[]} */ ([]);
  const off = () => { stop.abort(); for (const f of undo.splice(0).reverse()) f(); };
  try { return { ...await build({ stop, undo }, ...how), off }; } catch (e) { off(); throw e; }
};

/** 켠다. 한 장면에 다 하면 0.5초 멈추므로 옮기기, 재기, 카드를 몇 장씩 드러내기를 여러 장면에 나눈다 (그동안은 js/app/theme.js가 화면을 덮는다). made: ready가 준비한 것, options: 테마마다 고를 수 있는 것 (skin.colors가 읽는다), lost: 그래픽 연결이 끊기면 부른다, keep: 다 펼친 다음 보던 자리로 굴린다 (없으면 픽셀 그대로), from: 지금 열려 있는 창을 연 단추 @param {Skin} skin @param {{ made: any, options: any, lost: () => void, keep?: () => void, from?: HTMLElement }} how */
export const start = undoable(async ({ stop, undo }, skin, { made, options, lost, keep, from }) => {
  const doc = document, root = doc.documentElement, $ = (id) => /** @type {any} */ (doc.getElementById(id));
  const make = (tag, name) => { const e = doc.createElement(tag); e.className = name; return e; };
  const { canvas, glass, show, lid, cover, gl, prog, pieced, deepColor, dot, veil0 } = made, world = make('div', 'themeworld'), tall = make('div', 'themetall'), foot = make('div', 'playfoot themefoot'), cbar = make('div', 'creditbar'), probe = make('i', ''), thumb = make('div', 'themebar'), rule = ruler(), floor = make('div', 'themefloor');
  world.setAttribute('drawable', ''); probe.hidden = true; thumb.setAttribute('aria-hidden', 'true');

  // ---------- 요소 옮기기 ----------
  // 내용은 캔버스 안으로, 떠 있는 단추들은 밖으로. 문서 안의 차례는 그대로라 Tab 순서도 같다
  const main = $('main'), head = doc.querySelector('.playhead'), acts = $('bcheck').parentNode, foots = doc.querySelector('.foot'), cback = doc.querySelector('.credits .back'), brand = /** @type {HTMLElement} */ (doc.querySelector('.brand'));
  const homes = [main, foots, head, acts, cback].map((el) => { const mark = doc.createComment(''); el.before(mark); return [el, mark]; });
  const move = (to, el, before = null) => (to.moveBefore ? to.moveBefore(el, before) : to.insertBefore(el, before));
  // 내용은 접어 두었다가 다 옮긴 다음에 몇 개씩 펼친다: 배치와 처음 그리는 글자가 많아 한꺼번에 하면 0.3초 멈춘다. 초점이 있는 것은 접으면 초점을 잃으므로 그대로 둔다.
  // 높이는 옮기기 전에 잰다: 옮긴 뒤에 재면 배치를 한 번 더 한다. 화면 가운데에서 가까운 것부터 펼친다
  const at0 = scrollY, wide0 = root.clientWidth, high0 = innerHeight, folds = /** @type {HTMLElement[]} */ ([...[...main.querySelectorAll('.cards > li, #menu > :not(.cards), #pad'), doc.querySelector('.top'), foots, ...doc.querySelectorAll('.themeopt')].filter((el) => el.checkVisibility()), ...head.querySelectorAll('.titlebar > *, .stagenav > *, .statusinfo'), acts, cback]).filter((el) => !el.contains(doc.activeElement)) // 떠 있는 단추들은 지금 보이지 않아도 옮기는 순간 한꺼번에 배치된다
    .map((el) => { const q = el.getBoundingClientRect(); return { el, h: q.height, far: Math.abs(q.top + q.height / 2 - innerHeight / 2) }; }).sort((a, b) => a.far - b.far);
  for (const { el, h } of folds) { el.style.containIntrinsicHeight = h + 'px'; el.style.contentVisibility = 'hidden'; }
  main.before(canvas); canvas.append(world); canvas.before(cbar); canvas.after(glass, floor, tall, probe, thumb, lid, rule); floor.append(foot);
  move(world, main); move(world, foots); move(doc.body, head, canvas); move(foot, acts); if (!skin.loose) move(cbar, cback);
  const unfold = (n) => { for (const { el } of folds.splice(0, n)) { el.style.contentVisibility = ''; el.style.containIntrinsicHeight = ''; } };
  // 색도 함께 적는다: 나중에 적으면 모든 요소의 모양을 한 번 더 계산한다
  let ownVars = /** @type {string[]} */ ([]);
  const clearCard = (el) => { if (el.classList.contains('hued')) { el.classList.remove('hued'); for (const k of ownVars) el.style.removeProperty(k); } };
  const writeVars = () => {
    const vars = skin.vars ? skin.vars(options, root.classList.contains('playing') ? location.hash.slice(1).split('/')[0] : '') : {};
    for (const [k, v] of Object.entries(vars)) if (root.style.getPropertyValue(k) !== v) root.style.setProperty(k, v);
    ownVars = Object.keys(vars);
    if (skin.cardVars) for (const el of /** @type {NodeListOf<HTMLElement>} */ (main.querySelectorAll('.cards .card'))) {
      const own = skin.cardVars(options, (el.getAttribute('href') || '').slice(1).split('/')[0]);
      if (!own) clearCard(el); else { for (const [k, v] of Object.entries(own)) if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); el.classList.add('hued'); }
    }
  };
  undo.push(() => {
    const y = scrollY;
    unfold(99);
    for (const [el, mark] of homes) { move(mark.parentNode, el, mark); mark.remove(); }
    for (const el of [canvas, glass, lid, floor, cbar, tall, probe, thumb, rule]) el.remove(); canvas.style.height = ''; for (const k of ['top', 'bottom']) $('toast').style[k] = '';
    $('pinfo').style.overflow = '';
    root.classList.remove('themebits', 'themed', 'themegrow', skin.name, 'themeopen'); for (const el of [world, head, foot, cbar]) for (const k of ['--theme-top', '--theme-bottom']) el.style.removeProperty(k); for (const k of ownVars) root.style.removeProperty(k);
    for (const el of main.querySelectorAll('.hued')) clearCard(el);
    skin.off?.(); gl.getExtension('WEBGL_lose_context')?.loseContext();
    scrollTo(0, y); doc.dispatchEvent(new Event('pz-look'));
  });
  await breath(); // 옮긴 것의 배치와 테마 모양 입히기를 다른 장면으로 나눈다: 붙이면 느린 휴대폰이 0.2초 멈춘다
  writeVars(); root.classList.add('themed', skin.name); if (skin.grow) root.classList.add('themegrow'); // js/app/main.js: 규칙 창을 화면과 함께 연다
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (world.querySelectorAll('img[loading=lazy]'))) img.loading = 'eager'; // 캔버스 안의 그림은 화면에 들어와도 브라우저가 알지 못해 늦게 받기(lazy)가 끝나지 않는다
  const bars = [doc.querySelector('.top'), head, foot, cbar];
  await breath();

  // ---------- 그래픽 ----------
  const SET = { [gl.INT]: 'uniform1iv', [gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' };
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const target = () => ({ t: tex(), f: gl.createFramebuffer(), w: 0, h: 0 });
  const room = (s, w, h, fine = false) => { // 그림을 담을 자리. 크기가 같으면 그대로 쓴다
    if (s.w === w && s.h === h) return;
    s.w = w; s.h = h;
    gl.bindTexture(gl.TEXTURE_2D, s.t); gl.texImage2D(gl.TEXTURE_2D, 0, fine && deepColor ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, fine && deepColor ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0);
  };
  let whole = target(), bent = target(), wall = target(), wall2 = target(), lively = target(), windy = true, walled = '', strip = 0; const page = target(), rich = target(), small = [target(), target(), target(), target()]; // 둘은 1/4, 둘은 1/8 크기
  let face = page; // 지금 화면의 내용: 브라우저가 그린 그대로(page)거나, 판을 테마의 재질로 그려 넣은 것(rich)
  let prev = target(), spare = target(), sight = page; const mixed = target(); // sight: 지금 보이는 내용. 바뀌는 동안에는 앞 화면과 새 화면을 섞어 그려 둔 것(mixed)
  const { pilot } = made, sky = (v) => Math.max(1, Math.round(v / pilot.page * pilot.sky)); // 배율은 scale.js가 정한다
  const pull = spring(0, 0, .0004);
  const grain = tex(); // 노이즈 열여섯 장을 세로로 이어 둔 그림
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 32, 512, 0, gl.RED, gl.UNSIGNED_BYTE, noise); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  let go = [0, 0, 1, 0], sink = [0, 0];
  // 작은 그림에 그릴 때는 위아래가 뒤집히지 않게 좌표를 바꾼다: 텍스처의 첫 줄이 화면의 맨 위다
  /** 한 번 그리기 @param {any} to 그릴 곳 (없으면 화면) */
  const pass = (name, to, box, values, [points, copies] = [4, 1]) => {
    const { p, at } = prog[name]; let unit = 0;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : W, to ? to.h : H);
    for (const [k, v] of Object.entries({ ...colors, ...made.tiles, box, up: to && to !== whole && to !== bent ? -1 : 1, view: [W, H], sill: high * dpr, px: dpr, page: face.t, prev: prev.t, seen: sight.t, dust: grain, beat0: draws, roll: scrolled * dpr, go, sink, soft: small[0].t, softer: small[2].t, aspect: wall.h ? wall.w / wall.h : 1, wall: skin.live ? lively.t : wall.t, ...skin.air?.values(), ...values })) {
      const u = at[k]; if (!u) continue;
      if (u[1] === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(u[0], unit++); } else gl[SET[u[1]]](u[0], [].concat(v));
    }
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, points, copies);
  };

  /** 풍경(skin.wall)을 가로띠로 나눠 조금씩 그린다: 한 번에 그리면 느린 기기가 멈춘다. 다 그릴 때까지는 앞의 풍경을 쓴다. 다 되었으면 참 */
  const STRIPS = 12; let cuts = STRIPS, job = /** @type {any} */ (null); // 그리고 있는 풍경: 크기와 색
  for (const s of [wall, wall2]) { gl.bindTexture(gl.TEXTURE_2D, s.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); } // 창이 넓어지는 동안 앞의 풍경 바깥은 뒤집어 잇는다
  const scenery = () => {
    const paint = JSON.stringify(colors), key = [sky(W), sky(H), paint].join(); if (strip >= cuts && walled === key) return true;
    if (!job || strip >= cuts || job.paint !== paint) { job = { w: W, h: H, paint, tw: sky(W), th: sky(H) }; cuts = Math.ceil(STRIPS * sky(W) * sky(H) / W / H); /* 화소가 적으면 그만큼 적게 나눈다 */ walled = key; strip = 0; } // 크기만 바뀌었으면 그리던 것을 마저 그린다: 창을 끄는 내내 처음부터 다시 하면 끝나지 않는다
    const { w, h, tw, th } = job, y = Math.floor(th * strip / cuts), values = { wall: grain, view: [w, h] }; room(wall2, tw, th, true); gl.disable(gl.BLEND); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, tw, Math.ceil(th * (strip + 1) / cuts) - y);
    pass('wall', wall2, [0, 0, w, h], values);
    if (skin.layers) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const name of skin.layers) pass(name, wall2, [0, 0, w, h], values); }
    gl.disable(gl.SCISSOR_TEST);
    if (++strip < cuts) return false;
    [wall, wall2] = [wall2, wall]; return walled === key;
  };

  // ---------- 색 ----------
  const media = (q) => matchMedia(q), dark = media('(prefers-color-scheme: dark)'), calm = media('(prefers-reduced-motion: reduce)');
  const palm = media(PALM), solid = media('(prefers-reduced-transparency: reduce)'), sharp = media('(prefers-contrast: more)');
  /** CSS 색 → 0–1 셋. 한 번 읽은 색은 적어 둔다 @param {string} v @returns {number[]} */
  const rgb = (v) => {
    let c = cached.get(v); if (c) return c;
    probe.style.color = v; const got = getComputedStyle(probe).color; c = oklab(got)?.slice(0, 3); if (c) { cached.set(v, c); return c; }
    dot.fillStyle = got; dot.fillRect(0, 0, 1, 1);
    c = [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x / 255); cached.set(v, c); return c;
  };
  const bits = skin.board?.start({ gl, rgb: (v) => rgb(v), calm: () => calm.matches }), sheetOf = () => (prog.bit && root.classList.contains('playing') ? doc.querySelector('#board:not(.blank) > .board') : null);
  undo.push(() => bits?.off());
  if (bits) pieced.then(() => { if (!stop.signal.aborted) { if (sheetOf() && !trans) begin(0, 0, 260); root.classList.add('themebits'); bits.changed(); next(); } }, () => {}); // 번역하지 못하면 브라우저가 그린 판을 그대로 쓴다
  else if (skin.apart) pieced.then(() => { if (!stop.signal.aborted) { windy = true; wake(0); } }, () => {}); // 번역이 끝나기 전에 밤낮이 바뀌었으면 그동안 앞의 하늘을 두었다가 이제 바꾼다
  let hand = /** @type {any} */ (null); // 화면을 손수 그리는 테마 (skin.hand)
  let colors = /** @type {any} */ ({}), soak = /** @type {any} */ (null), version = 0;
  const cached = /** @type {Map<string, number[]>} */ (new Map());
  const readColors = (soft = false) => {
    const old = colors; cached.clear(); version++; bits?.forget();
    writeVars(); hand?.forget();
    colors = { drop: rgb('var(--drop)'), paper: rgb('var(--paper)'), card: rgb('var(--card)'), ink: rgb('var(--ink)'), main: rgb('var(--accent)'), fill: 0, ...skin.colors(rgb, { solid: solid.matches, sharp: sharp.matches, options }) };
    if (soft && old.paper && !calm.matches) { soak = { from: old, to: colors, t: 0 }; colors = old; wake(0); }
  };

  // ---------- 크기와 굴리기 ----------
  // wide, high는 처음부터 진짜 값이다: 켜지는 동안(여러 장면)에도 마우스와 굴리기가 이것으로 나눈다. 0이면 빛의 방향이 NaN이 되어 아이콘이 검게 남는다. W가 0이면 아직 그릴 자리를 만들기 전이다
  // high는 지금 보이는 높이, full은 휴대폰의 막대가 다 접혔을 때의 높이다. 캔버스는 늘 full만큼 그린다: 막대가 접히고 펴질 때마다 캔버스의 크기를 다시 적으면 그때마다 비워져 화면이 깜박인다
  // 막대가 움직이는 동안 innerHeight는 그대로다가 다 움직인 뒤에야 한 번에 바뀐다. 장면마다의 높이는 visualViewport가 알려 준다: 아래에 붙은 것(단추 줄, 알림)과 가운데에 놓이는 판은 이것(sill1)을 따라간다.
  // 브라우저의 bottom에 맡기면 글자만 먼저 옮겨져 캔버스가 그린 바탕과 어긋나므로, 단추 줄은 높이가 high인 상자(floor)의 바닥에 둔다. 굴리는 동안에는 어차피 장면마다 그리므로 더 드는 일이 거의 없다
  let W = 0, H = 0, dpr = 1, wide = wide0, high = high0, full = high0, sill1 = high0, glide = false, scrolled = -1, stale = true, filled = false, top = 0, bottom = 0;
  const insets = [world, head, foot, cbar]; // 막대가 가린 높이를 쓰는 요소들 (theme.css의 --theme-top, --theme-bottom)
  const fitTall = () => { const h = world.offsetHeight; tall.style.height = (h <= Math.ceil(high) ? Math.min(h, innerHeight) : h) + 'px'; }; // 화면에 꼭 맞춘 것이면 막대가 움직이는 동안 굴릴 자리가 생기지 않게
  /** 지금 보이는 높이 */
  const seenNow = () => { const v = visualViewport; return v && palm.matches ? Math.round(clamp(v.height * v.scale, Math.min(innerHeight, rule.offsetWidth), full) * dpr) / dpr : innerHeight; };
  /** 막대를 따라간다. 브라우저가 움직임을 알려 주지 않고 한 번에 바꾸었으면 스르르 옮긴다. 아직 옮기는 중이면 참 */
  const follow = (dt) => {
    if (high === sill1) return glide = false;
    glide = !calm.matches && (glide || Math.abs(sill1 - high) > 24); const to = glide ? high + (sill1 - high) * Math.min(1, dt / 60) : sill1;
    high = Math.abs(sill1 - to) < .5 ? sill1 : to; snap = remeasure = stale = true; floor.style.height = high + 'px'; return high !== sill1;
  };
  const place = () => { // 누르는 자리와 잰 자리(getBoundingClientRect)가 그림과 늘 같게
    const y = Math.round(scrollY * dpr) / dpr;
    if (y === scrolled) return;
    if (scrolled >= 0 && performance.now() > quiet) showThumb();
    scrolled = y; stale = true; canvas.updateElementGeometry(world, { canvasTransform: new DOMMatrix([1, 0, 0, 1, 0, -y]) });
  };
  const size = () => {
    const d = (devicePixelRatio || 1) * pilot.page, w = root.clientWidth, h = innerHeight, tallest = Math.max(h, rule.offsetHeight);
    if (!W || d !== dpr || w !== wide || tallest !== full) {
      dpr = d; wide = w; full = tallest; W = Math.round(w * d); H = Math.round(full * d); for (const c of [canvas, glass, lid]) c.style.height = H / d + 'px'; high = sill1 = seenNow(); glide = false; floor.style.height = high + 'px'; if (canvas.width !== W) canvas.width = W; if (canvas.height !== H) canvas.height = H; for (const c of [glass, lid]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } // 같은 크기라도 다시 적으면 그래픽 쪽의 대답을 기다린다
     
      room(page, W, H); room(whole, W, H, true); trans = null; small.forEach((s, i) => room(s, Math.ceil(w / (i < 2 ? 4 : 8)), Math.ceil(full / (i < 2 ? 4 : 8)), true));
      scrolled = -1; stale = true; filled = false; trans = null; go = [0, 0, 1, 0]; snap = true; version++; // 폭에 따라 모서리와 색이 달라질 수 있다: 다시 읽는다
    }
    sill1 = seenNow(); fitTall(); place(); wake(0);
  };
  // 굴림 막대: 맥과 아이폰처럼 자리를 차지하지 않고 굴릴 때만 떴다가 사라진다. 자리를 차지하면 내용이 긴 화면과 짧은 화면을 오갈 때 모든 것이 옆으로 밀린다
  // 보이는 막대는 캔버스가 그리고(bar) 요소(thumb)는 누르는 자리만 맡는다: 캔버스 위에 반투명 요소가 처음 나타나면 크롬이 0.2초 멈춘다
  const bar = { on: 0, wide: 7, y: 0, h: 0 };
  let thumbTimer = 0, held = null, quiet = 0; // quiet: 화면을 바꾸며 우리가 굴린 것에는 띄우지 않는다
  const showThumb = () => {
    const all = Math.max(root.scrollHeight, 1), track = high - 8, len = Math.max(36, track * high / all), room1 = all - high;
    if (room1 < 1) return;
    bar.h = len; bar.y = 4 + (track - len) * clamp(scrollY / room1);
    thumb.style.height = len + 'px'; thumb.style.translate = '0 ' + bar.y + 'px';
    if (!thumb.classList.contains('show')) { thumb.classList.add('show'); next(); } clearTimeout(thumbTimer); thumbTimer = setTimeout(() => { if (!held && !thumb.matches(':hover')) { thumb.classList.remove('show'); next(); } else showThumb(); }, 900);
  };

  // ---------- 바뀜: 앞 모습에서 이어지게 ----------
  let trans = /** @type {any} */ (null), ghosts = /** @type {any[]} */ ([]), armed = 0;
  /** 지금 보이는 내용을 떠 두고 새 내용으로 옮겨 간다. kind: 0 녹아듦, 1 새 화면이 밀려 들어와 덮음, 2 앞 화면이 걷힘. far: 녹아들며 밀리는 거리, ms: 정해 두면 그 시간에 */
  const begin = (kind, far, ms = 0) => {
    if (!filled || colors.fill === 1) return;
    room(spare, W, H); room(prev, W, H); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    pass('flat', spare, [0, 0, W, H], {});
    [prev, spare] = [spare, prev];
    trans = { kind: calm.matches ? 0 : kind, card: null, r: 0, far: calm.matches ? 0 : far, ms: calm.matches ? 160 : ms, s: spring(0, 1, .001), t: 0 };
    steer(); wake(0);
  };
  const steer = () => {
    sink = [0, 0]; if (!trans) { go = [0, 0, 1, 0]; return; }
    const k = trans.ms ? 1 - (1 - trans.t) ** 3 : clamp(trans.s.x, 0, .9999);
    if (trans.kind > 2) { go = [0, 0, trans.kind === 3 ? 0 : .9999, 0]; return; } // 바깥은 목록 그대로 두고 상자만 자란다
    const far = trans.kind ? W : trans.far * dpr;
    go = trans.kind === 1 ? [(1 - k) * far, -k * far * .3, k, 1] : trans.kind === 2 ? [-(1 - k) * far * .3, k * far, k, 2] : [(1 - k) * far, -k * far * .5, Math.min(k, .9999), trans.view && !(skin.turn && calm.matches) ? .3 : 0];
    if (trans.sinks) sink = (trans.sinks > 0 ? [1 - k, 0] : [0, k]).map((v) => Math.round(v * skin.enter * dpr));
    go[0] = Math.round(go[0]); go[1] = Math.round(go[1]); // 화소에 맞춰 글자가 흐려지지 않게
  };

  // ---------- 유리 자리 ----------
  const pane = (p, els) => ({ ...p, els, on: 0, want: 0, box: [0, 0, 0, 0], r: 0, at: [0, 0, 0, 0].map((v) => spring(v, v, .1)), put: /** @type {any} */ (null), flip: 0, flipTo: 0, hot: 0, hotTo: 0,
    grow: spring(), lean: [0, 0], morph: spring(1, 1), from: /** @type {any} */ (null) });
  const panes = skin.panes.map((p) => pane(p, p.css.map((c) => /** @type {HTMLElement} */ (doc.querySelector(c)))));
  const sheets = panes.filter((p) => p.deep === 1);
  for (const p of sheets) p.inner = p.els[0].querySelector('.sheetbody'); // 창에서 굴러가는 가운데 (theme.css)
  undo.push(() => {
    for (const el of doc.querySelectorAll('.themeflip')) el.classList.remove('themeflip');
    for (const el of [...bars, brand, ...panes.flatMap((p) => p.els)]) if (el) for (const k of ['transform', 'translate', 'willChange', 'transformOrigin', 'clipPath', 'maskImage', 'maskRepeat', 'maskSize', 'opacity', 'filter', 'visibility', 'transition', 'pointerEvents', 'bottom', 'height', 'maxHeight']) el.style[k] = '';
  });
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
  /** 떠 있는 막대도 제 화면과 함께 오르내린다 (skin.enter) */
  const sunk = () => (sink[0] || sink[1]) / dpr;
  let lowered = 0;
  const corner = (el, h) => Math.min(rounds(getComputedStyle(el))[0], h / 2);
  const drops = skin.drops || [], insides = [skin.inside, ...drops.map(([css]) => css)].join(', ');
  const measureKeys = () => {
    const seen = new Set();
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (world.querySelectorAll(insides))) {
      if (folds.length && folds.some((f) => f.el.contains(el))) continue; // 접힌 것을 재면 브라우저가 그 안을 배치해 접은 보람이 없다
      const q = el.getBoundingClientRect();
      if (!q.width || !q.height || q.bottom < -60 || q.top > full + 60) continue;
      let p = keys.get(el);
      if (!p) { p = pane({ icon: el.classList.contains('cardicon') }, [el]); p.r = corner(el, q.height); p.drop = drops.find(([css]) => el.matches(css))?.[1]; if (p.icon || p.drop || trans) p.on = 1; keys.set(el, p); }
      p.box = [q.left, q.top, q.width, q.height]; p.want = 1; seen.add(el);
      if (p.drop) { p.halo = el.matches('.board:focus-visible') ? 1 : 0; continue; }
      if (!p.icon) p.main = el.getAttribute('aria-pressed') === 'true';
      if (skin.read && (p.seen !== version || p.was !== p.main)) { p.seen = version; p.was = p.main; skin.read(rgb, p, el); }
    }
    for (const [el, p] of keys) if (!seen.has(el)) { if (p.icon || p.drop) keys.delete(el); else p.want = 0; }
  };
  const measure = () => {
    if (palm.matches) { // 화면의 높이를 따르는 것들: 판은 보이는 화면의 가운데에, 알림은 단추 줄 위에
      css(world, 'minHeight', viewOf() === 'list' ? '' : high + 'px'); if (world.offsetHeight + 'px' !== tall.style.height) fitTall();
      const t = $('toast'), up = t.matches(':popover-open'); css(t, 'bottom', up ? 'auto' : ''); css(t, 'top', up ? high - (was === 'play' && parseFloat(t.style.getPropertyValue('--toast-above')) || 24) - t.offsetHeight + 'px' : '');
    }
    root.classList.toggle('themeopen', !!doc.querySelector('dialog[open]'));
    if (riding) for (const b of [head, foot]) css(b, 'transform', ''); // 제자리를 잰다. 이어서 dress가 다시 건다
    if (viewOf() === 'play') topOff = getComputedStyle(bars[0]).getPropertyValue('--off') === '1';
    bars.forEach((b, i) => { const s = shown[i]; s.want = getComputedStyle(b).getPropertyValue('--off') === '1' ? 0 : 1; if (s.on < 0) s.on = s.want; });
    // 창이 놓이는 높이도 우리가 정한다. 브라우저에 맡기면 휴대폰의 막대가 움직일 때 글만 새 가운데로 옮겨져, 캔버스가 그린 창과 어긋난다
    for (const p of sheets) if (!p.hang) { css(p.els[0], 'bottom', palm.matches ? 'calc(100% - ' + high + 'px)' : ''); if (p.tall) css(p.els[0], 'maxHeight', high - 8 + 'px'); }
    const gone = /** @type {any} */ ({ came: null, left: null });
    for (const p of panes) {
      const sheet = p.deep === 1, over = p.over && panes.find((s) => s.css[0] === p.over);
      if (p.thumb || !p.els[0]) p.els = [doc.querySelector(p.css[0])]; // 고른 것은 바뀌고, 테마 고르기 창의 단추는 처음 열 때 만들어진다
      const el = p.els[0]; if (!el && !p.thumb) continue;
      const open = sheet ? el.open : p.over ? over.els[0].open : p.deep ? el.matches(':popover-open') : getComputedStyle(p.els[p.els.length - 1]).getPropertyValue('--off') !== '1';
      const fresh = sheet && open && !p.want && !!trans && trans.kind === 3 && trans.s.x < .1 && !calm.matches; // 화면과 함께 열린 창: 커지는 상자 안에 처음부터 다 열려 있다
      let b = open || !p.on ? around(p.els, [lowered && !p.deep && !p.over ? { x: 0, y: 0, dx: 0, dy: lowered, s: 1 } : null, over && over.put, p.put]) : null;
      if (sheet && open && p.put && b) b = [p.box[0], p.hang ? p.box[1] : p.box[1] + (p.box[3] - el.offsetHeight + high - p.seat) / (getComputedStyle(el).marginBottom === '0px' ? 1 : 2), p.box[2], el.offsetHeight]; // 자라는 동안에는 크기만 다시 잰다
      const want = b && open ? 1 : 0;
      if (want !== p.want) {
        if (sheet) { // 창은 누른 단추가 커지며 나타나고, 닫으면 그 단추로 되돌아간다. 저절로 열린 창은 제자리에서 떠오른다
          if (want) { p.kept = undefined; p.rise = !!skin.rise && !calm.matches && b[1] + b[3] > high - 2; p.src = !p.rise && !skin.pop && opener && opener.want ? opener : null; if (!p.on) { p.morph.x = 0; p.morph.v = 0; }
            p.boxed = fresh; if (fresh) { p.rise = false; p.morph.x = 1; p.morph.v = 0; p.src = skin.pop ? null : panes.find((q) => q.css[0] === '#brules' && q.want) || null; } }
          else if (p.boxed) { p.boxed = false; p.rise = !!skin.rise && p.box[1] + p.box[3] > high - 2; if (p.rise) p.src = null; }
          p.morph.to = want;
          if (calm.matches) { p.morph.x = 1; p.morph.to = 1; }
        } else if (p.twin) gone[want ? 'came' : 'left'] = p;
        p.want = want;
      }
      if (b && open) {
        p.box = b; p.seat = high; if (sheet) p.clip = p.inner && around([p.inner], [p.put]); p.r = corner(el, b[3]); if (p.pick) p.main = el.matches(p.pick); skin.read?.(rgb, p, el);
        p.at.forEach((s, i) => { s.to = b[i]; if (!p.slide || snap || !p.on || calm.matches) { s.x = s.to; s.v = 0; } });
      }
    }
    // 윗막대는 다음 화면의 '목록' 단추로 줄어들고, 돌아오면 다시 펴진다
    if (gone.came && gone.left && gone.left.on && !calm.matches) { gone.came.from = { box: gone.left.box, r: gone.left.r }; gone.came.morph.x = 0; gone.came.morph.v = 0; gone.came.morph.to = 1; gone.came.on = 1; gone.left.on = 0; }
    snap = false;
    // 위아래 막대가 화면 폭을 다 차지할 때만 그 높이만큼 내용을 띄우고 흐린다 (옆 칸 배치에서는 아니다)
    const v = viewOf(), side = getComputedStyle(foot).getPropertyValue('--side-by-side') === '1', upper = v === 'play' && !side ? head : v === 'credits' && !side && !skin.loose ? cbar : bars[0];
    top = getComputedStyle(upper).getPropertyValue('--off') === '1' ? 0 : upper.offsetTop + upper.offsetHeight; // 감춘 막대 쪽은 흐릴 까닭이 없다
    bottom = v === 'play' && !side && foot.offsetHeight ? high - foot.offsetTop : 0;
    let fits = true; for (const [k, n] of /** @type {[string, number][]} */ ([['--theme-top', top], ['--theme-bottom', bottom]])) { const s = Math.ceil(n) + 'px'; if (world.style.getPropertyValue(k) !== s) { fits = false; for (const el of insets) el.style.setProperty(k, s); } }
    if (!fits) fitTall();
    measureKeys();
  };

  // ---------- 한 박자 ----------
  // 바뀐 것이 있을 때만 움직인다: 내용이 바뀜(paint), 굴림, 유리가 나타나거나 사라짐, 누름. 자리와 글자는 여기서, 그림은 draw에서
  let blurry = false, touched = performance.now(), mouse = /** @type {number[] | null} */ (null); // touched: 마지막으로 조작한 때, mouse: 마우스나 손가락의 자리
  let until = 0, last = 0, frame = 0, remeasure = true, draws = 0, hold = [0, 0];
  /** ms 동안 이어서 그린다 (0이면 한 번) */
  const wake = (ms) => { until = Math.max(until, performance.now() + ms); remeasure = true; next(); };
  let flowing = false, spent = 0; // 움직임이 이어지는 중인지, 앞 장면부터 스크립트가 일한 시간
  const next = () => { if (!frame && !stop.signal.aborted) frame = requestAnimationFrame(tick); };
  const pace = skin.pace || { hot: 160, came: 220, left: skin.grow ? 100 : 220, sheet: 200 };
  /** 떠 있는 것이 나타나고 사라지는 정도. 화면이 녹아들며 바뀌는 동안에는 내용(셰이더의 content)과 같은 정도로 */
  const flow = (on, want, dt, left) => (trans && trans.view && trans.kind === 0 ? (want ? Math.max(on, smooth(.22, 1, go[2])) : Math.min(on, 1 - smooth(0, .42, go[2]))) : near(on, want, dt / (want ? pace.came : left)));
  const near = (from, to, by) => (from < to ? Math.min(to, from + by) : Math.max(to, from - by));
  const tick = () => {
    frame = 0; if (stop.signal.aborted) return;
    // 처음 그리기까지의 일을 장면마다 하나씩 한다: 붙이면 느린 휴대폰이 0.2초 멈춘다. 다 펼치기 전에 자리를 재면 접어 둔 것까지 한꺼번에 배치된다 (draw가 펼친다)
    if (folds.length) { canvas.requestPaint(); return; }
    if (laid < 3) {
      if (laid === 2) canvas.requestPaint(); else if (!laid++) { measure(); for (const p of [...panes, ...keys.values()]) if (p.want) { p.on = 1; if (p.deep === 1) p.morph.x = 1; } breath().then(() => { laid = 2; wake(0); }); } // 처음부터 다 나타난 모습으로
      return;
    }
    if (laid === 4) { again = true; return; } // 앞 장면이 나간 다음에 잇는다
    const now = performance.now(), gap = now - last;
    if (flowing && pilot.skip(gap)) { next(); return; }
    const tuned = flowing && gap < 3000 && !doc.hidden && pilot.frame(gap, spent, now); spent = 0;
    if (tuned || (pilot.page * (devicePixelRatio || 1) !== dpr && W)) { if (!trans && !held && !pressed) size(); stale = windy = true; } // 하늘은 바로, 글이 있는 화면은 바뀜과 끌기가 끝난 다음에 바꾼다
    const dt = gap < 100 ? Math.min(34, gap) : 16; last = now;
    let moving = now < until; const go1 = (v) => { moving = v || moving; };
    go1(follow(dt)); place();
    const barUp = thumb.classList.contains('show') ? 1 : 0, barWide = held || thumb.matches(':hover') ? 10 : 7;
    bar.on = near(bar.on, barUp, dt / (barUp ? 100 : 350)); bar.wide = near(bar.wide, barWide, dt / 50); go1(bar.on !== barUp || (bar.on > 0 && bar.wide !== barWide));
    if (remeasure || moving) { remeasure = false; if (palm.matches) { sill1 = seenNow(); go1(sill1 !== high); } measure(); } // 막대가 움직인 것을 알려 주지 않는 브라우저도 있다
    if (trans) {
      if (trans.ms) { trans.t = Math.min(1, trans.t + dt / trans.ms); if (trans.t >= 1) trans = null; } else if (!trans.s.step(dt, ...skin.springs.view)) trans = null;
      if (!trans) { ghosts = []; if (skin.grow) snapBar = true; }
      steer(); moving = true;
    }
    if (soak) {
      soak.t = Math.min(1, soak.t + dt / 320); const k = smooth(0, 1, soak.t);
      colors = k === 1 ? soak.to : Object.fromEntries(Object.entries(soak.to).map(([n, v]) => [n, Array.isArray(v) ? v.map((x, i) => lerp(soak.from[n][i], x, k)) : v]));
      if (k === 1) soak = null; moving = true;
    }
    for (const p of [...panes, ...keys.values()]) {
      const sheet = p.deep === 1, want = sheet && !calm.matches ? (p.want || (p.src && p.morph.x > .03) || (p.rise && p.morph.x > .002) ? 1 : 0) : p.want;
      if (p.tint) { p.ink = p.ink || p.tint; let far = 0; p.ink = p.ink.map((v, i) => { const d = p.tint[i] - v; far = Math.max(far, Math.abs(d)); return v + d * Math.min(1, dt / 70); }); if (far > .004 && p.on > 0) moving = true; else p.ink = p.tint; }
      if (p.wave) { p.wave.t += dt; if (p.wave.up) p.wave.up += dt; if (p.wave.up > 420 && p.wave.t > 420) p.wave = null; moving = true; }
      if (p.want && p.over && panes.some((q) => q.rise && q.css[0] === p.over && q.morph.x < 1)) p.on = 1; // 밀려 올라오는 창의 단추는 창과 한 몸이다
      if (p.boxed && p.want) p.on = 1; // 상자가 드러낸다
      if (rides(p)) { p.rode = true; p.on = trans.kind === 3 ? want : trans.rode.has(p) ? 1 : 0; } // 상자와 함께 움직이는 것은 상자가 드러내고 가린다
      else if (p.rode) { p.rode = false; if (!p.want) p.on = 0; } // 상자가 이미 가렸으므로 다시 옅어지며 비치지 않게 바로 거둔다
      p.on = rides(p) ? p.on : sheet ? near(p.on, want, dt / (p.rise ? 1 : p.src ? 60 : pace.sheet)) : p.deep || p.over || !p.css ? near(p.on, want, dt / (want ? pace.came : pace.left)) : flow(p.on, want, dt, pace.left); go1(p.on !== want);
      p.flip = near(p.flip, p.flipTo, dt / 200); go1(p.flip !== p.flipTo);
      p.hot = near(p.hot, p.hotTo, dt / pace.hot); go1(p.hot !== p.hotTo);
      if (p.size) sizing(p, dt, go1);
      go1(p.grow.step(dt, ...skin.springs.press)); if (!p.held) go1(sheet && !p.want ? p.morph.step(dt, ...skin.springs.close) : p.morph.step(dt, ...skin.springs.open));
      if (p.kept && !p.held && (p.want ? p.morph.x === 1 && !p.morph.v : p.on <= 0)) { [p.rise, p.src] = p.kept; p.kept = undefined; } // 끌던 것이 제자리로 돌아왔다
      if (p.slide) for (const s of p.at) go1(s.step(dt, 420, 34));
    }
    for (const s of shown) { s.on = trans && trans.kind > 2 ? s.want : flow(s.on, s.want, dt, Math.min(100, pace.left)); go1(s.on !== s.want); }
    for (const [el, p] of keys) if (!p.want && p.on <= 0) keys.delete(el);
    near1 = near(near1, lamp, dt / 260); go1(near1 !== lamp); // 목록 위의 마우스가 아이콘을 비춘다
    glow.on = near(glow.on, glow.want, dt / (glow.want ? 90 : 420)); go1(glow.on !== glow.want);
    dim = Math.max(...sheets.map((p) => (p.clear ? 0 : p.on) * (boxed(p) ? smooth(0, .8, boxNow().k) : 1) * smooth(0, p.rise ? 1 : .8, p.src || p.rise ? p.morph.x : 1)));
    { const a = [top && (skin.edge(scrolled, viewOf())) ? 1 : 0, bottom && !(trans && trans.kind > 2) ? 1 : 0], b = [top, bottom || hold[1]]; if (snapBar) { snapBar = false; fade[0] = a[0]; hold[0] = b[0]; } fade.forEach((f, i) => { fade[i] = near(f, a[i], dt / 220); go1(fade[i] !== a[i]); if (!hold[i]) hold[i] = b[i]; if (!i && trans && trans.kind > 2) { if (trans.kind === 3) { fade[0] = trans.bar[0]; hold[0] = trans.bar[1]; } else { fade[0] = a[0]; hold[0] = b[0]; } return; } hold[i] += (b[i] - hold[i]) * Math.min(1, dt / 70); if (Math.abs(b[i] - hold[i]) < .5) hold[i] = b[i]; else moving = true; }); }
    { const dx = light.tx - light.x, dy = light.ty - light.y; if (Math.abs(dx) + Math.abs(dy) > .01) { light.x += dx * Math.min(1, dt / 110); light.y += dy * Math.min(1, dt / 110); moving = true; } }
    if (trans && trans.kind === 4 && !trans.card) { // 돌아갈 카드의 자리는 굴린 자리를 되돌린 다음에야 안다. 화면 밖이면 그 자리에서 옅어진다
      const q = trans.link.getBoundingClientRect(); trans.r = corner(trans.link, q.height);
      trans.far1 = q.bottom <= 0 || q.top >= high; trans.card = !trans.far1 ? [q.left, q.top, q.width, q.height] : [wide * .06, high * .06, wide * .88, high * .88];
    }
    if (pull.x || pull.to) { pull.to = 0; go1(pull.step(dt, 300, 30)); }
    if (skin.air && skin.air.step(dt, { wide, high: full, dpr, scrolled, view: viewOf(), mouse, idle: now - touched, calm: calm.matches || pilot.still, cheer: !!doc.querySelector('#done[open]') })) moving = blurry = windy = true;
    if (bits && bits.step(dt)) moving = stale = true;
    dress();
    canvas.requestPaint(); flowing = moving; spent += performance.now() - now;
    if (moving) next();
  };
  /** 커지는 상자 안에 있는 창 */
  const boxed = (p) => p.boxed && !!trans && trans.kind === 3 && !!trans.card;
  /** 지금 그릴 네모와 배율 */
  const shape = (p) => {
    if (boxed(p)) { const { b, zoom } = boxNow(), [x, y, w, h] = p.slide ? p.at.map((s) => s.x) : p.box; return { box: [b[0] + x * zoom, b[1] + y * zoom, w * zoom, h * zoom], r: p.r * zoom, s: zoom, dx: 0, dy: 0, cx: b[0] + (x + w / 2) * zoom, cy: b[1] + (y + h / 2) * zoom }; }
    let [x, y, w, h] = p.slide ? p.at.map((s) => s.x) : p.box, r = p.r; const m = p.morph.x;
    if (p.rise && m !== 1) { y += (1 - m) * h; h += Math.max(0, m - 1) * h; } // 살짝 지나쳐 올라가도 아래에 틈이 보이지 않게 그만큼 길게 그린다
    else if (p.hang) h *= lerp(.5, 1, m);
    else if (p.deep === 1 && skin.pop) { const k = lerp(skin.pop, 1, m); x += w * (1 - k) / 2; y += h * (1 - k) / 2; w *= k; h *= k; r *= k; }
    else if (p.deep === 1 && m !== 1) { // 창: 누른 단추에서, 저절로 열렸으면 조금 작고 낮은 자리에서
      const f = p.src ? p.src.box : [x + w * .04, y + h * .04 + 26, w * .92, h * .92], fr = p.src ? p.src.r : r;
      const wideFirst = m < 1 ? 1 - (1 - m) ** 2 : m; // 옆으로 먼저 벌어지고 아래로 뒤따라 내려온다
      [x, y, w, h] = [x, y, w, h].map((v, i) => lerp(f[i], v, i & 1 ? m : wideFirst)); r = lerp(fr, r, clamp(m));
    } else if (p.from && m !== 1) { [x, y, w, h] = [x, y, w, h].map((v, i) => lerp(p.from.box[i], v, m)); r = lerp(p.from.r, r, clamp(m)); }
    if (!p.deep && !p.over && p.css) y += sunk();
    const g = p.grow.x, k = 1 + g * Math.min(skin.press.size, skin.press.px / Math.max(w, h, 1)), dx = p.lean[0] * g, dy = p.lean[1] * g;
    const s = p.deep === 1 || p.icon || skin.pop ? k : k * lerp(.84, 1, smooth(0, 1, p.on)); // 나타날 때는 조금 작은 데서 커진다
    return { box: [x + w / 2 - w * s / 2 + dx, y + h / 2 - h * s / 2 + dy, Math.max(1, w * s), Math.max(1, h * s)], r: Math.max(1, Math.min(r * s, h * s / 2, w * s / 2)), s: k, dx, dy, cx: x + w / 2, cy: y + h / 2 };
  };
  // 카드가 커져 판이 되는(또는 되돌아가는) 동안 판 화면은 머리와 아래 단추까지 통째로 상자 안에 있다: 상자와 함께 커지고 상자 밖에는 보이지 않는다
  const shown = bars.map(() => ({ on: -1, want: 0 }));
  let riding = false, topOff = false;
  const inBar = new Set(panes.filter((p) => !p.deep && !p.over && p.els[0] && (head.contains(p.els[0]) || foot.contains(p.els[0]))));
  const rides = (p) => !!trans && trans.kind > 2 && inBar.has(p);
  /** 지금 상자: 자리, 안의 화면의 배율, 안이 드러난 정도, 바깥이 어두워진 정도 */
  const boxNow = () => {
    const into = trans.kind === 3, k = into ? clamp(trans.s.x) : 1 - clamp(trans.s.x), all = [0, 0, wide, full], b = trans.card.map((v, i) => lerp(v, all[i], k));
    return { into, k, b, zoom: b[2] / wide, r: lerp(trans.r, 0, smooth(.5, 1, k)), see: into ? smooth(.06, .45, k) : smooth(.25, .7, k), dim: .3 * smooth(0, .4, k) * (1 - smooth(.85, 1, k)) };
  };
  const RIDE = ['transform', 'transformOrigin', 'clipPath', 'opacity', 'visibility', 'transition', 'pointerEvents'];
  const ride = () => {
    const now = !!trans && trans.kind > 2 && !!trans.card;
    if (!now) {
      if (riding) { riding = false; css($('pinfo'), 'overflow', ''); for (const b of [bars[0], head, foot]) for (const k of RIDE) css(b, k, ''); wake(0); next(); }
      return;
    }
    if (!riding) css($('pinfo'), 'overflow', 'visible'); // 줄어드는 동안 넘침을 자르면(말줄임) 크롬이 처음에 0.1초 멈춘다
    riding = true;
    const { into, b: [x, y, w, h], zoom, r, see, dim: shade } = boxNow();
    for (const el of [head, foot]) {
      css(el, 'transition', 'none'); css(el, 'visibility', 'visible'); css(el, 'pointerEvents', into ? '' : 'none'); css(el, 'opacity', (see * (1 - dim * skin.dim(dark.matches))).toFixed(3));
      css(el, 'transformOrigin', '0 0'); css(el, 'transform', 'translate(' + (x + (zoom - 1) * el.offsetLeft) + 'px,' + (y + (zoom - 1) * el.offsetTop) + 'px) scale(' + zoom + ')');
      css(el, 'clipPath', 'inset(-99px -999px ' + Math.max(-99, el.offsetTop + el.offsetHeight - h / zoom) + 'px -999px)');
    }
    if (!topOff) return; // 윗막대가 두 화면에 다 있으면 그대로 떠 있다
    const top0 = bars[0], X = x - top0.offsetLeft, Y1 = y - top0.offsetTop, a = 'a' + r + ' ' + r + ' 0 0 1 ';
    css(top0, 'transition', 'none'); css(top0, 'visibility', 'visible'); css(top0, 'opacity', ((1 - shade) * (1 - dim * skin.dim(dark.matches))).toFixed(3)); css(top0, 'pointerEvents', into ? 'none' : '');
    css(top0, 'clipPath', 'path(evenodd, "M-999 -999h9999v9999h-9999zM' + (X + r) + ' ' + Y1 + 'h' + (w - 2 * r) + a + r + ' ' + r + 'v' + (h - 2 * r) + a + -r + ' ' + r + 'h' + -(w - 2 * r) + a + -r + ' ' + -r + 'v' + -(h - 2 * r) + a + r + ' ' + -r + 'z")');
  };
  /** 위에서 end까지만 보인다 (0보다 작으면 다 보인다) */
  const veiled = (el, end) => { css(el, 'maskImage', end < 0 ? '' : veil0); css(el, 'maskRepeat', end < 0 ? '' : 'no-repeat'); css(el, 'maskSize', end < 0 ? '' : '100% ' + Math.round(end) + 'px'); };
  /** 창 안의 글이 드러난 정도: 창이 거의 다 자란 뒤에 */
  const reveal = (p) => smooth(.74, .99, p.morph.x);
  const css = (el, name, v) => { if (el && el.style[name] !== v) el.style[name] = v; };
  /** 막대의 글자가 보이는 정도. 바탕과 같은 박자로 나타나고 사라지며, 창 뒤가 어두워지면 그만큼 옅어진다 (밝기 필터는 처음 쓸 때 크롬이 0.3초 멈춘다). CSS의 옅어짐에 맡기면 바쁜 동안 캔버스만 늦어 글자가 먼저 나타난다 */
  const seeBars = () => bars.forEach((b, i) => {
    if (riding && i < 3) return;
    const { on, want } = shown[i], leaving = !want && on > 0, v = smooth(0, 1, on) * (dim > 0 ? 1 - dim * skin.dim(dark.matches) : 1);
    css(b, 'opacity', leaving || (want && v < 1) ? v.toFixed(3) : ''); css(b, 'visibility', leaving ? 'visible' : ''); css(b, 'pointerEvents', leaving ? 'none' : '');
  });
  /** 유리 위의 진짜 글자를 유리와 함께 움직인다 */
  const dress = () => {
    ride(); seeBars();
    if (skin.enter) { lowered = sunk(); for (const b of bars.slice(1)) css(b, 'translate', lowered ? '0 ' + lowered + 'px' : ''); }
    for (const p of panes) {
      if (p.deep === 1) { // 창 안의 글은 창과 함께 커지며, 창이 제 모습을 갖출 때쯤 드러난다
        const el = p.els[0], q = shape(p), [x, y, w, h] = p.box, still = p.morph.x === 1 && p.grow.x === 0 && !p.at.some((s) => s.x !== s.to);
        if (boxed(p)) { // 상자와 함께 커진다
          const { b, zoom, see } = boxNow(); css(el, 'opacity', see.toFixed(3)); css(el, 'willChange', 'transform, opacity'); css(el, 'transformOrigin', '0 0'); const end = b[3] / zoom - y; veiled(el, end < h ? Math.max(0, end) : -1); // 상자 밖으로 나간 아래쪽은 보이지 않는다
          p.put = { x, y, dx: b[0] + x * zoom - x, dy: b[1] + y * zoom - y, s: zoom }; css(el, 'transform', 'translate(' + p.put.dx + 'px,' + p.put.dy + 'px) scale(' + zoom + ')'); continue;
        }
        css(el, 'opacity', p.rise ? (p.on ? '1' : '0') : p.want || p.on ? (p.src && !calm.matches ? reveal(p) * p.on : p.on).toFixed(3) : '0');
        css(el, 'willChange', still && p.want ? '' : 'transform, opacity');
        if (still || !w) { css(el, 'transform', ''); css(el, 'transformOrigin', ''); veiled(el, -1); p.put = null; continue; }
        // 글의 크기는 바꾸지 않는다: 배율이 달라질 때마다 브라우저가 글자를 새로 그려 창이 멈칫한다. 단추에서 자라는 창은 유리만 자라고 글은 처음부터 마지막 자리에 있다:
        // 움직이는 동안 눌러도 보고 누른 바로 그것이 눌린다. 아직 유리가 닿지 않은 아래쪽은 마스크로 부드럽게 감춘다.
        // clip-path로 오리면 그곳을 누른 것이 창 바깥을 누른 것이 되어, 열자마자 누르면 창이 닫힌다
        if (skin.pop && !p.hang && !p.rise) { const s = q.box[2] / w; css(el, 'transformOrigin', '50% 50%'); css(el, 'transform', 'scale(' + s + ')'); veiled(el, -1); p.put = { x: x + w / 2, y: y + h / 2, dx: 0, dy: 0, s }; continue; }
        const dx = p.src || p.hang ? 0 : q.box[0] + q.box[2] / 2 - x - w / 2, dy = p.src || p.hang ? 0 : q.box[1] - y, end = p.rise ? h : p.hang ? q.box[3] : q.box[1] + q.box[3] - y - dy - Math.max(0, 1 - p.morph.x) * h * .3;
        css(el, 'transform', dx || dy ? 'translate(' + dx + 'px,' + dy + 'px)' : '');
        veiled(el, end < h && (!p.src || reveal(p) > 0) ? Math.max(0, end) : -1); // 글이 아직 다 숨어 있으면(단추에서 자라는 처음) 가릴 것도 없다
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
    skin.glint?.(brand, { dpr, colors, turn: Math.round(Math.atan2(light.y, light.x) * 90 / Math.PI) * 2 + 90 });
  };
  let snapBar = false;

  // ---------- 그리기 ----------
  const lumas = watchLuma(), others = [...bars, ...panes.filter((p) => p.deep).map((p) => p.els[0])];
  if (skin.hand) await breath();
  hand = skin.hand?.({ gl, made, world, others, wake: () => wake(0) }) || null; undo.push(() => hand?.off());
  let drawn = () => {}; const first = new Promise((r) => { drawn = () => r(0); });
  const drawBar = () => {
    if (bar.on <= 0) return;
    show.globalAlpha = .42 * bar.on; show.fillStyle = 'rgb(' + colors.ink.map((v) => Math.round(v * 255)).join() + ')';
    show.beginPath(); show.roundRect((wide - 3 - bar.wide) * dpr, bar.y * dpr, bar.wide * dpr, bar.h * dpr, 4 * dpr); show.fill(); show.globalAlpha = 1;
  };
  /** 창의 바탕을 막대 글자 위로 옮겨 그린다. 캔버스는 막대의 글자보다 아래에 있으므로, 여기에 옮기지 않으면 글자가 창 위로 비친다 */
  const lower = () => {
    const open = sheets.filter((p) => p.on > 0); css(lid, 'display', open.length ? 'block' : '');
    if (!open.length) return;
    cover.reset();
    for (const p of open) {
      const q = shape(p), [x, y, w, h] = q.box.map((v) => v * dpr);
      cover.save(); cover.globalAlpha = smooth(0, 1, p.on); cover.beginPath(); cover.roundRect(x, y, w, h, q.r * dpr); cover.clip(); cover.drawImage(canvas, 0, 0); cover.restore();
    }
  };
  /** 판을 테마의 재질로 그리고 그 위에 브라우저가 그린 글을 얹는다 */
  const bake = () => {
    const board = bits && sheetOf(); if (!board) { bits?.draw(null, () => {}, {}); return false; }
    room(rich, W, H, true); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, rich.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!bits.draw(board, (name, values, many) => pass(name, rich, [0, 0, W, H], { ...values, night: dark.matches ? 1 : 0, focus: colors.main }, /** @type {any} */ (many)), { dpr, card: [...colors.card, 1], main: colors.main, grid: rgb('var(--line)') })) return false;
    pass('copy', rich, [0, 0, W, H], { from: page.t }); return true;
  };
  /** 브라우저가 그린 화면을 그림(page)으로 옮긴다 */
  const pour = () => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, page.t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // 반투명한 점은 알파를 곱하지 않은 채로 온다: 곱해 두지 않으면 그림자와 글자 둘레가 하얗게 뜬다
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, world, { sx: 0, sy: scrolled, swidth: W / dpr, sheight: H / dpr, width: W, height: H });
  };
  /** 창이나 알림을 그려 둔 한 장(PRINT)을 지금 자리에 얹는다. 내용이 달라졌을 때만 다시 그린다. 그려 둘 수 없으면 거짓 */
  const prints = /** @type {any[]} */ ([]); // 쓰지 않는 장: 다음 창이 이어 쓴다
  const print = (p, lay) => {
    if (!prog.print || !hand || p.slide || boxed(p)) return false; // 크기가 정말로 바뀌는 중이면(slide) 종이도 새로 찢는다
    const el = p.els[0], rest = p.box, r = Math.max(1, Math.min(p.r, rest[3] / 2, rest[2] / 2)), key = () => { const m = hand.mark(el); return m && [m, rest.map((v) => Math.round(v * 2)), r, W, H, dpr, dark.matches, p.ink, p.tint, p.wash, colors.paper].join(); };
    let s = p.print; if (!s) s = p.print = prints.pop() || { to: target(), key: '' };
    if (!s.key || (p.want ? s.key !== key() : s.to.w !== W || s.to.h !== H)) { // 닫히는 창은 있던 그대로 물러난다
      room(s.to, W, H, true); const back = whole; whole = s.to; gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, s.to.f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      lay(p, { on: 1 / p.on, shape: { ...shape(p), box: rest, r } });
      gl.enable(gl.SCISSOR_TEST); gl.scissor(rest[0] * dpr, H - (rest[1] + rest[3]) * dpr, rest[2] * dpr, rest[3] * dpr); hand.over(el, { W, H, dpr, box: rest, on: 1 }); gl.disable(gl.SCISSOR_TEST); // 창 안에서 굴러 나간 것은 창 밖에 그리지 않는다
      whole = back; s.key = key();
    }
    let [x, y, w, h] = shape(p).box; if (p.rise) { y = Math.max(y, rest[1]); h = rest[3]; } // 아래에서 올라오는 창은 옮기기만 한다
    const box = (k, m) => [(x - m * k) * dpr, (y - m * k) * dpr, (w + 2 * m * k) * dpr, (h + 2 * m * k) * dpr];
    pass('print', whole, box(w / rest[2], 40), { from: s.to.t, rest: rest.map((v) => v * dpr), rect: box(1, 0), on: smooth(0, 1, p.on) }); return true;
  };
  /** 그래픽 쪽에 맡긴 일이 끝나면 끝난다. 끝나기 전에 화면으로 옮기면(show.drawImage) 그동안 멈춘다: 첫 장면은 느린 휴대폰에서 0.3초였다 */
  const settled = async () => {
    const began = performance.now(), sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    for (; sync && !stop.signal.aborted && performance.now() - began < 1000 && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED;) await new Promise((r) => setTimeout(r, 8));
    gl.deleteSync(sync); return performance.now() - began;
  };
  let slowed = 0, again = false, missed = false; // 느린 장면이 남은 수, 기다리는 동안 그릴 일이 생겼는지, 그것이 내용이 바뀐 것인지
  let unfolded = 0, laid = 0; // 자리를 처음 재었는지 (1: 재었다, 2: 마지막으로 펼친 것을 옮길 차례, 3: 그려도 된다, 4: 첫 장면을 맡기고 그래픽 쪽이 끝내기를 기다린다, 5: 화면에 나갔다)
  const draw = (e) => {
    if (!W) return; // 아직 크기를 정하기 전
    // 접어 둔 카드를 다 펼칠 때까지는 덮개에 가려 보이지 않으므로 그리지 않고 옮기기만 한다. 처음 나오는 글자와 그림이 많을수록 옮기기가 오래 멈춘다(한꺼번에 하면 느린 휴대폰에서 0.3초): 걸린 시간을 보며 몇 개씩 펼친다
    if (folds.length) { const t = performance.now(); if (!hand) pour(); const share = clamp((t - unfolded) / 3, 16, 40); let n = 8; do { unfold(1); void world.offsetHeight; } while (--n && folds.length && performance.now() - t < share); unfolded = performance.now(); wake(0); return; } // 장면이 느린 기기에서는 한 장면에 더 펼친다
    if (laid === 4) { missed ||= !!e.changedElements?.length; again = true; return; }
    if (laid < 3) { if (laid === 2) { if (!hand) pour(); laid = 3; wake(0); } return; }
    const began = performance.now(), changed = missed || e.changedElements && e.changedElements.length; missed = false;
    place(); hand?.begin();
    if (stale || changed || (hand && hand.again)) {
      // 누른 뒤에 판이 바뀌었으면 앞 모습에서 짧게 녹아든다
      if (changed && armed > performance.now() && !trans) { armed = 0; begin(0, 0, 150); }
      if (hand) { gl.bindFramebuffer(gl.FRAMEBUFFER, page.f); gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); hand.world({ W, H, dpr, scrolled }); }
      else {
      pour();
      }
      if (changed) { measureKeys(); bits?.changed(); } // 카드가 떠오르거나 눌려 작아지는 동안 아이콘도 함께
      face = bake() ? rich : page; filled = true;
    }
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); sight = face;
    if (go[2] < 1) { room(mixed, W, H, face === rich); pass('flat', mixed, [0, 0, W, H], {}); sight = mixed; }
    if (skin.wall) { const old = wall; if (!scenery()) next(); if (wall !== old) stale = windy = true; }
    if (skin.live && prog[skin.live(colors)] && (windy || soak || lively.w !== sky(W) || lively.h !== sky(H))) {
      windy = false; stale = true; room(lively, sky(W), sky(H), true); pass(skin.live(colors), lively, [0, 0, W, H], { wall: wall.t });
      if (colors.airy > 0 && skin.air?.sprites) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const [name, box, values, many] of skin.air.sprites()) if (prog[name]) pass(name, lively, box, values, many); gl.disable(gl.BLEND); }
    }
    if (typeof skin.still === 'function' ? skin.still(panes) : skin.still) { stale = false; blurry = true; }
    else if (stale || changed || go[2] < 1 || blurry) {
      stale = false; blurry = go[2] < 1; // 바뀜이 끝난 다음 한 번 더 흐린다
      const all = (s) => [0, 0, s.w, s.h], both = (i, dirs) => { for (const k of dirs) { const [a, b] = [small[i], small[i + 1]], v = [a.w, a.h]; pass('blur', b, all(a), { view: v, from: a.t, dir: [k / a.w, 0] }); pass('blur', a, all(a), { view: v, from: b.t, dir: [0, k / a.h] }); } };
      pass('small', small[0], [0, 0, W, H], { step1: 4 * dpr }); both(0, [1]);
      pass('blur', small[2], all(small[2]), { view: [small[2].w, small[2].h], from: small[0].t, dir: [0, 0] }); both(2, [1, 1.6, 2.6, 4]);
      if (skin.flip) lumas.ask();
    }
    pass('page', whole, [0, 0, W, H], { edge: hold.map((v) => v * dpr), fade });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const len = Math.hypot(light.x, light.y);
    const now = { dpr, colors, light, glow, near1, beam: [light.x / len, light.y / len], night: dark.matches, calm: calm.matches };
    const lay = (p, more = {}) => { // 떠 있는 것 하나. 모양은 테마가 그린다
      const on = p.on * (more.on ?? 1); if (on <= .003) return;
      const q = more.shape || shape(p), [x, y, w, h] = q.box.map((v) => v * dpr), ox = more.dx || 0, oy = more.dy || 0, inside = !!more.inside;
      if (p.drop && !p.drop.mine) {
        const D = p.drop, k = q.box[2] / Math.max(p.box[2], 1) * dpr, [hn, hf] = D.hot || [], part = (a, b) => (a ? a.map((v, i) => lerp(v, b ? b[i] : v, p.hot) * (i < 3 ? k : 1)) : [0, 0, 0, 0]), m = 44 * dpr;
        pass('drop', whole, [x + ox - m, y + oy - m, w + 2 * m, h + 2 * m], { on, rect: [x + ox, y + oy, w, h], r: q.r * dpr, ring: (D.ring || 0) * k, body: colors[D.body || 'card'], tone: colors.drop, focus: colors.main, near: part(D.near, hn), far: part(D.far, hf), halo: p.halo, edge: hold.map((v) => v * dpr), fade: prog.over ? [0, 0] : fade });
        return;
      }
      skin.lay((name, box, values) => pass(name, whole, box, values), p, { ...now, q, on, inside, rect: [x + ox, y + oy, w, h], r: q.r * dpr, plate: p.over ? 1 : 0, pressed: pressed === p,
        own: { page: more.old ? prev.t : face.t, shift: ox, fall: oy }, label: !inside ? [0, 0, 0] : more.zoom ? [more.off[0] * dpr / (1 - more.zoom || 1), more.off[1] * dpr / (1 - more.zoom || 1), more.zoom] : [q.cx * dpr + ox + q.dx * dpr, q.cy * dpr + oy + q.dy * dpr, q.s],
        wave: p.wave, paneOf: (el) => keys.get(el) });
    };
    // 캔버스 안의 단추와 아이콘은 제 화면과 함께 밀려 다닌다
    const clip = (x0, x1) => { gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, x0), 0, Math.max(0, x1 - Math.max(0, x0)), H); };
    const over = () => { if (prog.over) pass('over', whole, [0, 0, W, H], { edge: hold.map((v) => v * dpr), fade }); if (hand) { if (hold[0]) hand.line(hold[0], fade[0], { W, H, dpr }); if (hold[1]) hand.line(high - hold[1], fade[1], { W, H, dpr }); } };
    const under = (p) => { if (prog.over || p.drop) return 1; // 막대 바탕이 덮어 준다
      const y = p.box[1] + p.box[3] / 2; return 1 - Math.max(hold[0] ? smooth(hold[0] * 1.15, hold[0] * .5, y) * fade[0] : 0, hold[1] ? smooth(hold[1] * 1.1, hold[1] * .4, high - y) * fade[1] : 0); };
    if (trans && trans.kind > 2 && trans.card) {
      const { into, k, b, zoom, r, see, dim: shade } = boxNow(), gone = trans.far1 ? 0 : 1 - smooth(.03, .36, k), put = (p) => { const q = shape(p), [x, y, w, h] = q.box; return { zoom, off: [b[0], b[1]], shape: { ...q, box: [b[0] + x * zoom, b[1] + y * zoom, w * zoom, h * zoom], r: q.r * zoom } }; };
      for (const p of into ? ghosts : keys.values()) lay(p, { inside: true, old: into, on: under(p) });
      over(); // 상자는 카드의 자리에 닿을 때까지 밑의 카드를 덮는다: 먼저 옅어지면 글이 두 겹으로 보인다
      pass('grow', whole, [0, 0, W, H], { from: into ? face.t : prev.t, rect: b.map((v) => v * dpr), r: r * dpr, body: colors.card.map((v, i) => lerp((colors.low || colors.card)[i], colors.paper[i], smooth(0, .5, k))), see, dim: shade, on: smooth(0, trans.far1 ? .22 : .02, k), list: into ? prev.t : face.t, card: trans.card.map((v) => v * dpr), left: gone });
      gl.enable(gl.SCISSOR_TEST); gl.scissor(b[0] * dpr, H - (b[1] + b[3]) * dpr, b[2] * dpr, b[3] * dpr);
      if (gone) for (const p of into ? ghosts : keys.values()) if (p.icon && trans.link.contains(p.els[0])) { // 카드의 아이콘도 글과 함께
        const c = trans.card, z = b[2] / c[2], q = shape(p), [x, y, w, h] = q.box, X = b[0] - c[0] * z, Y = b[1] - c[1] * z; lay(p, { inside: true, old: into, on: gone, zoom: z, off: [X, Y], shape: { ...q, box: [X + x * z, Y + y * z, w * z, h * z], r: q.r * z } });
      }
      for (const p of into ? keys.values() : ghosts) lay(p, { inside: true, old: !into, on: see * under(p), ...put(p) });
      for (const p of inBar) lay(p, { on: see, ...put(p) });
      gl.disable(gl.SCISSOR_TEST);
    } else if (trans && trans.view && trans.kind < 3) {
      if (go[3] === 1) clip(0, go[0]); else if (go[3] === 2) clip(go[1], W);
      for (const p of ghosts) lay(p, { inside: true, old: true, dx: go[1], dy: sink[1], on: (go[3] >= 1 ? 1 : 1 - smooth(0, .42, go[2])) * under(p) });
      if (go[3] === 1) clip(go[0], W); else if (go[3] === 2) clip(0, go[1]);
      for (const p of keys.values()) lay(p, { inside: true, dx: go[0], dy: sink[0], on: (go[3] >= 1 ? 1 : smooth(.22, 1, go[2])) * under(p) });
      gl.disable(gl.SCISSOR_TEST);
    } else for (const p of keys.values()) lay(p, { inside: true, on: under(p) });
    if (pull.x) { room(bent, W, H, true); gl.disable(gl.BLEND); pass('bend', bent, [0, 0, W, H], { from: whole.t, pull: pull.x, up: 1 }); gl.enable(gl.BLEND); [whole, bent] = [bent, whole]; }
    if (!(trans && trans.kind > 2 && trans.card)) over();
    for (const p of panes) if (!p.deep && !p.over && !rides(p)) lay(p);
    if (hand) bars.forEach((b, i) => { const on = smooth(0, 1, shown[i].on); if (on > 0) hand.over(b, { W, H, dpr, on }); });
    if (dim > 0) pass('dark', whole, [0, 0, W, H], { dim: dim * skin.dim(dark.matches) });
    for (const p of panes) if (p.print && p.on <= 0) { p.print.key = ''; room(p.print.to, 1, 1); prints.push(p.print); p.print = null; } // 닫혀 있는 동안 큰 그림을 쥐고 있지 않는다
    for (const p of sheets) {
      if (p.on <= 0) continue;
      if (print(p, lay)) continue;
      const bx0 = boxed(p) ? boxNow() : null, seen1 = bx0 ? bx0.see : 1, low1 = bx0 ? bx0.b[1] + bx0.b[3] : full;
      if (bx0) { gl.enable(gl.SCISSOR_TEST); gl.scissor(bx0.b[0] * dpr, H - low1 * dpr, bx0.b[2] * dpr, bx0.b[3] * dpr); } lay(p, { on: seen1 });
      const q = shape(p), s = p.put ? p.put.s : 1, [bx, by] = p.put ? [p.put.x, p.put.y] : [0, 0], [tx, ty] = p.put ? [p.put.x + p.put.dx, p.put.y + p.put.dy] : [0, 0], text = p.src && !calm.matches ? reveal(p) : 1;
      gl.enable(gl.SCISSOR_TEST); { const e = Math.min(low1, q.box[1] + q.box[3]); gl.scissor(q.box[0] * dpr, H - e * dpr, q.box[2] * dpr, Math.max(0, e - q.box[1]) * dpr); } if (hand) hand.over(p.els[0], { W, H, dpr, box: q.box, on: smooth(0, 1, p.on) * seen1 }); // 창 안에서 굴러 나간 단추는 창 밖에 그리지 않는다
      const end = Math.min(low1, q.box[1] + q.box[3]), all = [q.box[0] * dpr, H - end * dpr, q.box[2] * dpr, Math.max(0, end - q.box[1]) * dpr], [cx, cy, cw, ch] = p.clip || [0, 0, 0, 0], low2 = Math.max(all[1], H - (ty + (cy + ch - by) * s) * dpr), mid = [(tx + (cx - bx) * s) * dpr, low2, cw * s * dpr, Math.max(0, Math.min(all[1] + all[3], H - (ty + (cy - by) * s) * dpr) - low2)];
      for (const b of panes) if (b.over === p.css[0]) { const z = shape(b); if (p.clip && p.inner.contains(b.els[0])) gl.scissor(...mid); else gl.scissor(...all); lay(b, { on: text * p.on * seen1, shape: { ...z, box: [tx + (z.box[0] - bx) * s, ty + (z.box[1] - by) * s, z.box[2] * s, z.box[3] * s], r: z.r * s } }); }
      gl.disable(gl.SCISSOR_TEST);
    }
    for (const p of panes) if (p.deep && p.deep !== 1 && !(p.on > .003 && print(p, lay))) { lay(p); if (hand && p.on > 0) hand.over(p.els[0], { W, H, dpr, box: shape(p).box, on: smooth(0, 1, p.on) }); }
    if (hand) { hand.again = hand.busy(); if (hand.again) wake(0); }
    for (const name of ['last', 'last2']) if (prog[name]) { room(bent, W, H, true); gl.disable(gl.BLEND); pass(name, bent, [0, 0, W, H], { from: whole.t, dim: dim * skin.dim(dark.matches), edge: hold.map((v) => v * dpr), fade }); [whole, bent] = [bent, whole]; }
    const out = () => { gl.disable(gl.BLEND); pass('show', null, [0, 0, W, H], { from: whole.t, noise: grain, beat: draws }); const t = performance.now(); show.drawImage(canvas, 0, 0); if (performance.now() - t > 40) slowed = 30; drawBar(); lower(); drawn(); };
    if (laid === 5 && !slowed) out(); else { again = laid !== 5; slowed = Math.max(0, slowed - 1); laid = 4; const size1 = whole.w + 'x' + whole.h, sheet = whole; settled().then((ms) => { if (stop.signal.aborted) return; if (ms > 40) slowed = 30; laid = 5; if (whole === sheet && size1 === W + 'x' + H) out(); else { stale = true; again = true; } if (again) wake(0); }); } // 화면으로 옮기다 0.04초 넘게 멈춘 기기에서는 다 그려진 다음에 옮긴다: 그동안에도 누른 것을 받는다
    // 노이즈는 그릴 때마다 다음 장으로. 멈춘 화면은 다시 그리지 않으므로 마지막 장 그대로다
    draws++; spent += performance.now() - began;
  };
  let near1 = 0;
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
        p.flipTo = +/** @type {any} */ (skin.flip)(l, !!old, dark.matches);
        if (old !== p.flipTo) { changed = true; for (const el of p.els) el.classList.toggle('themeflip', !!p.flipTo); }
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
  if (skin.bend) {
    // 끝에서 더 굴린 만큼 늘어난다. 바퀴는 놓는 순간이 없으므로 용수철이 늘 되돌린다
    const stretch = (by) => { const end = root.scrollHeight - high; if (end < 2 || calm.matches || doc.querySelector('dialog[open]')) return; if ((by < 0 && scrollY <= 0) || (by > 0 && scrollY >= end - 1)) { pull.x = clamp(pull.x - by / high * .05 * (1 - Math.abs(pull.x) / .07), -.06, .06); pull.v = 0; next(); } };
    let touch = 0;
    on(window, 'wheel', (e) => { if (!e.ctrlKey) stretch(clamp(e.deltaY, -120, 120)); }, { passive: true });
    on(window, 'touchstart', (e) => { touch = e.touches[0].clientY; }, { passive: true });
    on(window, 'touchmove', (e) => { const y = e.touches[0].clientY; stretch((touch - y) * 3); touch = y; }, { passive: true });
  }
  on(window, 'resize', size); on(palm, 'change', size);
  if (window.visualViewport) on(visualViewport, 'resize', () => { const y = seenNow(); if (y !== sill1) { sill1 = y; next(); } });
  // 화면을 바꾼 바로 뒤 (js/app/main.js): 아직 새 화면을 그리기 전이라 앞 화면의 그림이 남아 있다
  on(doc, 'pz-view', () => {
    const now = viewOf(), hash = location.hash.slice(1), [id, , n] = hash.split('/'), [id0, , n0] = wasHash.split('/'), far = wide >= 700;
    if (now !== was) { // 들어갈 때는 오른쪽에서 덮고, 돌아올 때는 오른쪽으로 걷힌다. 넓은 화면을 통째로 밀면 눈이 피곤하므로 조금만 밀며 녹인다
      const back = now === 'list'; ghosts = [...keys.values()].filter((p) => p.want); keys.clear();
      const link = skin.grow && !calm.matches && /** @type {HTMLElement | null} */ (world.querySelector('.card[href^="#' + (back ? id0 : id) + '"]')), from = link && (back ? null : ghosts.find((p) => p.els[0] === link));
      const grows = link && was !== 'credits' && now !== 'credits' && (back || from);
      begin(grows ? (back ? 4 : 3) : far || skin.grow || skin.enter || skin.turn ? 0 : back ? 2 : 1, skin.enter || skin.turn ? 0 : back ? -56 : 56, skin.turn ? skin.turn.ms : skin.enter ? 300 : 0); if (trans) { trans.view = true; if (skin.enter && !calm.matches) trans.sinks = back ? -1 : 1; if (grows) { trans.link = link; trans.bar = [fade[0], hold[0]]; // 목록의 막대 바탕은 상자가 다 덮을 때까지 그대로 둔다
        trans.rode = new Set([...inBar].filter((p) => p.on > .5)); if (from) { trans.card = from.box; trans.r = from.r; } } steer(); }
    } else if (now === 'play' && hash !== wasHash) begin(0, id === id0 && +n < +n0 ? -28 : 28); // 다음 스테이지는 앞에서, 이전 스테이지는 뒤에서
    if (skin.vars) readColors(true); hand?.anew();
    was = now; wasHash = hash; armed = 0; quiet = performance.now() + 250; thumb.classList.remove('show');
    measure(); seeBars(); fitTall(); wake(300); // 굴린 자리를 되돌리기 전에 높이부터 맞춘다
  });
  for (const m of [dark, solid, sharp, calm]) on(m, 'change', () => { soak = null; readColors(); stale = true; snap = true; wake(0); });
  on($('toast'), 'toggle', () => wake(350));
  /** 이 단추가 놓인 유리 */
  const ownerOf = (t, any = false) => {
    const b = t instanceof Element && t.closest('button:enabled, a'); if (!b) return null;
    const k = keys.get(/** @type {any} */ (b)); if (k) return k.drop && !any ? null : k;
    return panes.find((p) => !p.deep && !p.plate && p.els.some((el) => el && el.contains(b))) || null;
  };
  // 누른 뒤의 바뀜은 앞 모습에서 이어지게 한다
  const arm = (e) => { const t = e.target; if (was === 'play' && t instanceof Element && !MOVING.includes(wasHash.split('/')[0]) && t.closest('#board, #pad, .actions')) armed = performance.now() + 160; };
  for (const type of ['pointerdown', 'pointerup', 'keydown', 'click']) on(window, type, arm, { capture: true });
  if (skin.air) {
    const stir = (e) => { touched = performance.now(); if (e.clientX !== undefined) mouse = [e.clientX, e.clientY]; next(); };
    for (const type of ['pointermove', 'pointerdown', 'scroll', 'keydown']) on(window, type, stir, { passive: true });
    on(doc, 'pz-view', stir); on(root, 'pointerleave', () => { mouse = null; next(); }); on(window, 'pointerup', (e) => { if (e.pointerType !== 'mouse') mouse = null; });
    on(window, 'pointerdown', (e) => { if (!calm.matches && e.target instanceof Element && !e.target.closest('a, button, dialog, .toast, .board, #pad, .themebar')) skin.air?.tap?.(e.clientX, e.clientY); }, { passive: true });
  }
  if (bits) {
    const near2 = (e) => { const b = e.pointerType === 'mouse' && was === 'play' && !(e.target instanceof Element && e.target.closest('dialog')) && sheetOf(), q = b && b.getBoundingClientRect(); if (bits.hover(e.clientX, e.clientY, !!q && e.clientX > q.left && e.clientX < q.right && e.clientY > q.top && e.clientY < q.bottom)) { stale = true; next(); } };
    on(window, 'pointermove', near2, { passive: true }); on(root, 'pointerleave', near2);
  }
  on(window, 'pointerdown', (e) => {
    const p = ownerOf(e.target); if (!p) return;
    pressed = p; start0 = [e.clientX, e.clientY]; p.lean = [0, 0]; p.grow.to = calm.matches ? 0 : 1;
    glow.x = e.clientX; glow.y = e.clientY; glow.want = 1; if (skin.wave) p.wave = { x: e.clientX - p.box[0], y: e.clientY - p.box[1], t: 0, up: 0 }; next();
  }, { capture: true });
  on(window, 'click', (e) => {
    const p = ownerOf(e.target); if (!p) return;
    if (!e.detail && !calm.matches) { p.grow.v += 11; if (skin.wave) p.wave = { x: p.box[2] / 2, y: p.box[3] / 2, t: 0, up: 1 }; next(); } // 키보드로 눌러도 유리가 튄다
    if (!p.over) { opener = p; setTimeout(() => { if (opener === p) opener = null; }, 400); }
  }, { capture: true });
  let hot = /** @type {any} */ (null), lamp = 0;
  const warm = (p) => { if (p !== hot) { if (hot) hot.hotTo = 0; hot = p; if (p) p.hotTo = 1; next(); } };
  on(window, 'pointermove', (e) => {
    if (held) { scrollTo(0, held.y + (e.clientY - held.at) * held.k); return; }
    if (pressed) { // 누른 채 끌면 유리가 손가락 쪽으로 늘어난다
      const pull = (v) => skin.press.lean * Math.tanh(v / 60);
      pressed.lean = calm.matches ? [0, 0] : [pull(e.clientX - start0[0]), pull(e.clientY - start0[1])];
      glow.x = e.clientX; glow.y = e.clientY; next();
    } else if (e.pointerType === 'mouse' && !e.buttons) {
      const p = ownerOf(e.target, true); warm(p); // 마우스를 올리면 빛이 마우스를 따라 유리 안을 지나간다
      if (skin.still) return;
      lamp = +(was === 'list'); if (p || lamp) { glow.x = e.clientX; glow.y = e.clientY; next(); }
      if (!calm.matches && (was === 'list' || e.clientY < top + 90 || e.clientY > high - bottom - 90 || root.classList.contains('themeopen'))) aim(-.5 + (e.clientX / wide - .5) * 1.5, -.86 + (e.clientY / high - .5) * .7); // 유리 가까이에서는 빛이 마우스를 따라 돈다
    }
  }, { passive: true });
  on(root, 'pointerleave', () => { warm(null); lamp = 0; next(); });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { held = null; if (pressed) { pressed.grow.to = 0; if (pressed.wave) pressed.wave.up = 1; pressed = null; glow.want = 0; next(); } }, { capture: true });
  const aim = (x, y) => { if (Math.hypot(x - light.tx, y - light.ty) > .06) { light.tx = x; light.ty = y; next(); } };
  // 휴대폰을 기울이면 빛도 돈다. 손떨림으로는 그리지 않게 몇 도 넘게 기울 때만
  on(window, 'deviceorientation', (e) => { if (!skin.still && e.gamma !== null && !calm.matches) aim(-.5 + clamp(e.gamma / 35, -1, 1) * 1.1, -.86 + clamp((e.beta - 45) / 90, -.6, .6)); });
  for (const type of ['pointerenter', 'pointerleave']) on(thumb, type, () => next());
  on(thumb, 'pointerdown', (e) => { held = { y: scrollY, at: e.clientY, k: (root.scrollHeight - high) / Math.max(1, high - 8 - thumb.offsetHeight) }; e.preventDefault(); });
  on(window, 'pointermove', (e) => { if (e.pointerType === 'mouse' && e.clientX > wide - 14 && !e.buttons) showThumb(); }, { passive: true }); // 오른쪽 끝에 마우스를 대면 굴림 막대가 나온다
  // 캔버스 안의 요소로 초점이 가도 브라우저가 화면을 굴려 주지 않는다: 막대에 가리지 않는 자리까지 직접 굴린다
  const ringed = (e) => { if (bits && e.target.matches('.board')) stale = true; wake(0); }; // 판의 초점 테두리는 판의 그림(rich)에 들어 있다: 초점만 오가면 브라우저가 다시 그리지 않으므로 여기서 다시 만들게 한다
  on(world, 'focusout', ringed);
  on(world, 'focusin', (e) => {
    ringed(e);
    if (!e.target.matches(':focus-visible')) return;
    const r = e.target.getBoundingClientRect(), t = top + 12, b = high - bottom - 12;
    if (r.top < t || r.height > b - t) scrollBy(0, r.top - t); else if (r.bottom > b) scrollBy(0, r.bottom - b);
  });
  on(canvas, 'webglcontextlost', () => lost());
  // ---------- 아래에 붙은 창을 끌기 ---------- 내리면 닫히고, 제목을 잡아 올리면 커진다. 가운데는 맨 위까지 굴러가 있을 때만 끌려 내려온다
  let grip = /** @type {any} */ (null);
  const settle = (p) => { p.held = false; next(); }, natural = (p) => Math.min(high - 8, p.els[0].offsetHeight + p.inner.scrollHeight - p.inner.clientHeight);
  const fit = (p, h) => { const el = p.els[0]; p.tall = true; css(el, 'height', h + 'px'); css(el, 'maxHeight', high - 8 + 'px'); };
  const unfit = (p) => { p.tall = false; p.size = null; css(p.els[0], 'height', ''); css(p.els[0], 'maxHeight', ''); };
  /** 손을 뗀 뒤 창의 높이가 정한 데까지 간다 */
  const sizing = (p, dt, go1) => {
    if (!p.want && p.on <= 0) return unfit(p); if (p.held || !p.want) return;
    const x = p.size.x; p.size.step(dt, ...skin.springs.close); go1(p.size.x !== x); if (p.size.x === p.base && p.size.to === p.base) unfit(p); else fit(p, p.size.x); remeasure = true;
  };
  const grab = (e, x, y, t) => {
    const p = sheets.find((s) => s.want && s.els[0].contains(e.target)); grip = null; if (!p || p.hang || !p.inner || boxed(p) || p.morph.x < .5) return;
    if (getComputedStyle(p.els[0]).marginBottom !== '0px' || p.box[1] + p.box[3] < high - 2) return;
    grip = { p, x, y, body: p.inner.contains(e.target), on: false, seen: [[t, y]] };
  };
  /** 끌었으면 참: 브라우저가 굴리지 않게 */
  const drag = (x, y, t) => {
    if (!grip) return false; const { p } = grip, el = p.els[0], dx = x - grip.x, dy = y - grip.y;
    if (!p.want) { drop(); return false; }
    if (!grip.on) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return false;
      if (Math.abs(dx) > Math.abs(dy) || (grip.body && (dy < 0 || p.inner.scrollTop > 0))) { grip = null; return false; }
      if (p.kept === undefined) p.kept = [p.rise, p.src]; p.rise = true; p.src = null; p.held = true; grip.on = true; grip.x = x; grip.y = y; grip.h = el.offsetHeight; grip.top = (1 - p.morph.x) * grip.h; if (!p.tall) p.base = grip.h; grip.most = Math.max(p.base, natural(p)); return true;
    }
    const down = dy + grip.top, h = clamp(grip.h - down, Math.min(p.base, high - 8), grip.most), low1 = Math.max(0, down - (grip.h - h));
    if (p.tall || h !== p.base) { fit(p, h); p.size = p.size || spring(h, h, .4); p.size.x = p.size.to = h; p.size.v = 0; }
    p.morph.x = 1 - Math.min(1, low1 / h); p.morph.v = 0; grip.seen.push([t, y]); while (t - grip.seen[0][0] > 100) grip.seen.shift(); wake(0); return true;
  };
  const drop = (t = 0) => {
    const g = grip; grip = null; if (!g || !g.on) return; const { p } = g, [t0, y0] = g.seen[0], [t1, y1] = g.seen[g.seen.length - 1], v = t - t1 > 80 ? 0 : (y1 - y0) / Math.max(16, t1 - t0), h = p.els[0].offsetHeight, down = (1 - p.morph.x) * h; // v: 화소/ms
    if (p.want && down > 4 && v > -.2 && (v > .5 || down > h * .3)) { p.morph.v = -v * 1000 / h; p.els[0].close(); }
    else { p.morph.to = 1; if (calm.matches) p.morph.x = 1; if (p.size) { p.size.to = v < -.3 || (v < .3 && p.size.x > (p.base + g.most) / 2) ? g.most : p.base; if (calm.matches) p.size.x = p.size.to; } }
    settle(p); wake(0);
  };
  for (const { els: [el] } of sheets) {
    on(el, 'touchstart', (e) => { if (e.touches.length > 1) drop(e.timeStamp); else grab(e, e.touches[0].clientX, e.touches[0].clientY, e.timeStamp); }, { passive: true });
    on(el, 'touchmove', (e) => { if (e.cancelable && drag(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp)) e.preventDefault(); }, { passive: false });
    for (const type of ['touchend', 'touchcancel']) on(el, type, (e) => drop(e.timeStamp));
    on(el, 'pointerdown', (e) => { if (e.pointerType === 'mouse' && !e.button && !e.target.closest('button, .sheetbody')) { grab(e, e.clientX, e.clientY, e.timeStamp); if (grip) e.preventDefault(); } }); // 마우스로는 제목을 잡는다
    // 초점은 아래 단추에 있으므로, 굴리는 글쇠는 가운데로 보낸다
    on(el, 'keydown', (e) => { const b = el.querySelector('.sheetbody'), by = b && !b.contains(e.target) && { ArrowDown: 60, ArrowUp: -60, PageDown: b.clientHeight * .9, PageUp: -b.clientHeight * .9, Home: -1e6, End: 1e6 }[e.key]; if (by) { b.scrollTop += by; e.preventDefault(); } });
  }
  on(window, 'pointermove', (e) => { if (grip && e.pointerType === 'mouse') drag(e.clientX, e.clientY, e.timeStamp); }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, (e) => { if (e.pointerType === 'mouse') drop(e.timeStamp); });
  on(window, 'blur', () => drop());
  const seen = new MutationObserver(() => wake(60));
  for (const p of sheets) { seen.observe(p.els[0], { attributeFilter: ['open'] }); for (const el of [p.els[0], p.inner]) if (el) on(el, 'scroll', () => wake(0), { passive: true }); }
  seen.observe(root, { attributeFilter: ['class'] }); seen.observe($('choose'), { attributeFilter: ['class'], subtree: true }); seen.observe($('themes'), { attributeFilter: ['aria-pressed'], childList: true, subtree: true });
  // 새 판이 다 놓여 빈 판을 걷을 때도 녹아들며 바뀐다
  const board = $('board'), ready = new MutationObserver((list) => { if (!board.classList.contains('blank') && list.some((m) => /\bblank\b/.test(m.oldValue || '')) && !trans) begin(0, 0, 260); });
  ready.observe(board, { attributeFilter: ['class'], attributeOldValue: true });
  // 여기서 바로 높이를 고치면 잰 것이 또 달라져 브라우저가 경고한다: 다음 장면에서 한 번에 고친다
  let later = 0;
  const sized = new ResizeObserver(() => { later = later || requestAnimationFrame(() => { later = 0; if (stop.signal.aborted) return; if (root.clientWidth !== wide) size(); else { fitTall(); wake(0); } }); });
  for (const el of [world, head, foot, ...panes.flatMap((p) => p.els)]) if (el) sized.observe(el);
  undo.push(() => { seen.disconnect(); ready.disconnect(); sized.disconnect(); cancelAnimationFrame(frame); clearTimeout(thumbTimer); });
  was = viewOf(); wasHash = location.hash.slice(1);
  await breath(); readColors(); await breath(); size(); await breath();
  let used = 0; for (const name of Object.keys(prog)) if (!prog[name].own) { if (used++ % 4 === 3) await breath(); for (const to of name === 'show' ? [null] : name === 'flat' ? [page] : [whole]) { gl.enable(gl.BLEND); pass(name, to, [0, 0, 1, 1], { from: small[0].t, body: colors.card, see: 1, dim: 0, pull: .01, noise: grain, step1: 1, beat: 0, rect: [0, 0, 1, 1], card: colors.card, light: [0, 1], label: [0, 0, 1], accent: [0, 0, 0, 0], glow: [0, 0, 1, 0] }); } } // 셰이더는 처음 쓸 때 준비하느라 멈칫한다: 켤 때 몇 개씩 여러 장면에 나눠 써 둔다
  // 풍경은 장면마다 한 띠씩 그리되, 장면이 제때 나오면(그래픽 쪽이 한가하면) 한 띠씩 늘린다: 늘 한 띠면 빠른 기기도 0.2초를 기다린다
  if (skin.wall) for (let many = 1, done = false, from = performance.now(); ;) {
    for (let i = 0; i < many && !done; i++) done = scenery();
    if (done) break;
    await breath(true); const now = performance.now(); many = now - from < 24 ? many + 1 : 1; from = now;
  }
  doc.dispatchEvent(new Event('pz-look')); // 판을 새 자리와 새 굵기에 맞춘다 (PZ.crisp)
  // 크롬도 오려 내기와 마스크를 처음 쓸 때 그래픽을 준비하느라 0.1초쯤 멈춘다. 창을 여는 순간이 아니라 켜는 순간에 하도록, 보이지 않게 한 번 써 둔다
  const drill = make('div', 'themedrill'), part = make('p', ''), veil = make('div', 'themeveil'), warmers = [drill, veil];
  part.textContent = '가 1'; veil.textContent = '라'; drill.append(part); veiled(veil, 28); undo.push(() => { for (const el of warmers) el.remove(); });
  // 한꺼번에 넣으면 준비가 이어져 몇 초를 멈춘다: 하나를 그린 다음에 다음 것을 넣어, 그 사이에 화면이 움직이고 누른 것도 받는다
  (async () => {
    for (const el of warmers) {
      if (stop.signal.aborted) return;
      doc.body.append(el);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50))));
    }
    setTimeout(() => { for (const el of warmers) el.remove(); }, 1000); // 테마가 떠오르는 동안(js/app/theme.js)에는 다른 길로 그려지므로 그 뒤까지 둔다
  })();
  doc.fonts.ready.then(() => { if (!stop.signal.aborted) { hand?.forget(); stale = true; wake(100); } });

  await Promise.race([first, new Promise((r) => setTimeout(r, doc.hidden ? 0 : 1200))]);
  if (skin.apart) await Promise.race([pieced.catch(() => {}), new Promise((r) => setTimeout(r, 300))]); // 풍경 위에 얹는 것은 켜는 동안 뒤에서 번역해, 대개 여기서는 이미 와 있다
  unfold(99); fitTall(); place();
  if (keep) keep(); else if (Math.abs(scrollY - at0) > 1) scrollTo(0, at0);
  size(); measure();
  // 이미 열려 있던 창도 닫을 때는 연 단추로 줄어든다
  const source = from && (keys.get(from) || panes.find((p) => !p.deep && p.els.includes(from)));
  if (source && source.want && !calm.matches && !skin.pop) for (const p of sheets) if (p.want && !p.rise && !p.src) p.src = source;

  /** 고른 것이 바뀌었다 */
  const set = (v) => { options = v; readColors(true); stale = true; wake(0); };
  return { set, draws: () => draws, open: () => hand?.start?.() };
});
