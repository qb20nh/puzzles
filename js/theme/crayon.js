// 크레용 테마: 도화지에 크레용으로 그린 모양. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡는다.
// 브라우저가 그린 화면을 거르는 것이 아니다. 상자, 도형, 글자를 하나하나 크레용 획으로 바꾸어 도화지에 긋는다 (crayon-draw.js). 도화지는 일꾼이 만든다 (crayon-paper.js).
// 여기에는 띄울 것, 도화지의 바탕, 창의 종이와 그림자, 빈 곳에 그린 그림을 둔다. 화면을 바꿀 때는 지우개로 지우고 다시 그린다 (turn)
import { PRINT, SHAPE, breath, smooth, ready as prepare, shadersOf, start as run } from './theme.js';
import { artist, strokes, unpack } from './crayon-draw.js';

const panes = [
  { css: ['.playhead .back'] }, { css: ['#brules'] },
  { css: ['#bprev'] }, { css: ['#bstage'] }, { css: ['#bnext'] },
  { css: ['#bundo'] }, { css: ['#breset'] }, { css: ['#bnew'] }, { css: ['#bcheck'] },
  { css: ['#rulesdlg'], deep: 1 }, { css: ['#themedlg'], deep: 1 }, { css: ['#done'], deep: 1 }, { css: ['#stagedlg'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg' }, { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' },
  { css: ['#donenext'], over: '#done' }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  ...[1, 2, 3].map((i) => ({ css: [`#choose .chip:nth-child(${i})`], over: '#stagedlg' })),
  { css: ['#stagedlg .sheetactions .btn'], over: '#stagedlg' },
  { css: ['#toast'], deep: .4 },
];

export const NOISE = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }`;

// 화면 바꾸기: 앞 그림을 지우개로 여기저기 문질러 지우고(순서 없이), 새 그림의 획은 그 자리에 정말로 하나씩 긋는다 (crayon-draw.js의 anew). 덜 지워진 자국이 잠깐 남는다
const turn = {
  ms: 420,
  glsl: `${NOISE}
vec4 turn(vec4 b, vec4 a, vec2 p, float t) {
  vec2 q = p / px, r = vec2(q.x * .82 + q.y * .57, q.y * .82 - q.x * .57); // 비스듬히 문지른다
  float when = clamp((noise(q / 64.) * .65 + noise(vec2(r.x / 46., r.y / 9.)) * .35 - .18) / .64, 0., 1.), rub = smoothstep(when - .05, when + .05, t * 1.5 - .05);
  float left = .16 * (1. - smoothstep(.55, 1., t)) * (.5 + noise(vec2(r.x / 30., r.y / 3.))); // 번진 자국
  return mix(b, a, rub * (1. - left));
}`,
};

// 도화지: 솟은 결이 조금 밝고 파인 결이 조금 어둡다. 내용과 함께 굴러간다
export const field = `uniform sampler2D land, worn; uniform float roll;
vec3 sheetOf(vec2 q) { vec2 g = (texture(land, q / 512.).rg - .5) * 8., e = (texture(land, (q + vec2(1.1, 1.1)) / 512.).rg - .5) * 8.; vec2 m = q / 2048.; vec4 w = texture(worn, m); // 비탈은 빛과 그늘로, 얼룩은 누렇게, 터진 섬유는 거친 그림자와 보풀로, 손때는 잿빛으로
  float base = dot(paper, vec3(.3, .59, .11)), day = step(.5, base), up = g.x * .5 + .5; vec3 c = paper * (1. + clamp((g.x - e.x) * .012 + g.y * .007, -.065, .065) * mix(2., 1., day) + (w.r - .5) * 2. * mix(.3, .085, day)); c *= mix(vec3(1), mix(vec3(1.5, 1.42, 1.3), vec3(.85, .75, .57), day), w.g);
  c *= mix(vec3(1), mix(vec3(1.42), vec3(.77, .76, .75), day), w.a * clamp(.75 + g.x * .3, .2, 1.3)); return c + w.b * mix(.075 * clamp(up, 0., 1.4), -.055 * clamp(.9 - g.x * .8, -.35, 1.6), day); }
vec3 field(vec2 p) { return sheetOf((p + vec2(0, roll)) / px); }`;
// 찢긴 가장자리의 셈. 종이를 찢는 화면(js/draw/)도 쓴다
export const TORN = `
    uniform sampler2D grit; float grain(vec2 p) { vec2 i = floor(p), f = p - i; return textureLod(grit, (i + f * f * (3. - 2. * f) + .5) / 128., 0.).r; } // noise와 같은 것을 그림에서 읽는다: 여러 번 겹쳐 셈하면 셰이더를 준비하는 데 0.5초가 더 든다
    float bundle(vec2 p) { float h = grain(p); return mix(h, smoothstep(.36, .64, h), .5) - .5; } // 섬유는 다발로 끊겨 계단이 진다
    float front(vec2 q) { q.y *= .86; return 5.6 * (grain(q / 150.) - .5) + 4.2 * bundle(q / 71. + 9.) + 3. * bundle(q / 33. + 21.) + 2.1 * bundle(q / 15.3 + 40.) + 1.6 * bundle(q / 7.1 + 63.) + 1.3 * bundle(q / 3.3 + 80.); }
    float bareOf(vec2 q) { float w = smoothstep(.12, .9, grain(q / 47. + 60.)); return max(.7, 1.9 + 8.5 * w * w + (1.6 + 5. * w) * bundle(q / 11. + 90.) + (1. + 1.6 * w) * bundle(q / 4.1 + 12.) + .9 * bundle(q / 1.9 + 33.)); } // 겉이 벗겨진 폭
    float pulp(vec2 q) { float s = 0.; for (int i = 0; i < 3; i++) { s += grain(q * vec2(.16, 1.15)) * 1.2 - .6; q = mat2(.75, .66, -.66, .75) * q + 7.3; } return s; } // 엇갈린 섬유 결
    float bristle(vec2 q, vec2 n) { vec2 p = q - n * dot(q, n) * .86 + grain(q / 6.) * 1.2; float a = grain(p / .85), b = grain(p / 1.9 + 31.); return 2.3 * a * a * b + .7 * b; } // 바깥으로 선 짧은 섬유`;
const frag = (SCENE) => ({
  page: SCENE + 'void main() { o = vec4(scene(at), 1); }',
  // 위아래 막대: 도화지를 한 장 덧댄 자리. 가장자리의 선은 크레용으로 긋는다
  over: SCENE + `uniform vec2 edge, fade; uniform float sill;
    void main() { float a = max(edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0., edge.y > 0. ? clamp(at.y - sill + edge.y + .5, 0., 1.) * fade.y : 0.); if (a <= 0.) discard; o = vec4(sheetOf(at / px), 1) * a; }`,
  // 창과 알림의 종이. 손으로 찢은 도화지라 가장자리가 들쭉날쭉하고, 겉이 벗겨진 자리로 밝은 속살과 보풀이 보인다. tape: 창을 붙인 종이테이프. 글은 크레용으로 긋는다
  // 찢긴 끝의 거칠기와 섬유는 실제 종이 사진을 재서 맞췄다: 굽이는 클수록 크고, 짧은 섬유가 바깥으로 빽빽이 서며, 끝은 0.2~0.3mm쯤 흐려진다 (docs/테마.md)
  sheet: SCENE + SHAPE + NOISE + `uniform vec4 rect; uniform vec3 body, wash; uniform float r, on, lift, tape;${TORN}
    float far(vec2 by) { return box1(at - by * px, rect, r, 0.) / px; }
    void main() {
      vec2 q = (at - rect.xy) / px; float b = far(vec2(0)), much = mix(.5, 1., tape), f = b > -28. ? front(q) * much + 1.9 : 0.; vec4 s = vec4(0); // much: 알림은 작아서 덜 찢는다
      vec3 top = sheetOf(q) / max(paper, .01) * body; if (b < 10.) s = vec4(top, 1);
      if (b > -28. && b < 10.) { // 가운데는 셈할 것이 없다
        vec2 h = rect.zw * .5, m = at - rect.xy - h, c = abs(m) - h + r, n = (min(c.x, c.y) > 0. ? normalize(c) : c.x > c.y ? vec2(1, 0) : vec2(0, 1)) * sign(m);
        float d0 = b + f, d = d0 - bristle(q, n) + .7, w = bareOf(q) * much, k = d0 + w, ply = d + w * .45 + 1.6 * bundle(q / 5. + 71.), day = step(.5, dot(body, vec3(.3, .59, .11))); // d: 찢긴 끝, k: 겉이 벗겨진 데까지, ply: 속살이 한 겹 더 갈라진 턱
        vec3 core = mix(mix(body, vec3(.93, .91, .87), .46), vec3(.955, .952, .941), day) * (1. + mix(.2, .07, day) * pulp(q)) * mix(1., mix(1.14, 1.04, day), smoothstep(-.4, .4, ply)) * (1. - .1 * smoothstep(1.2, 0., abs(ply)));
        core *= 1. - .2 * smoothstep(2.6, 0., k) * step(0., k) * min(1., w / 4.); // 들린 겉이 드리운 그늘
        s.rgb = mix(s.rgb * (1. + mix(.16, .02, day) * smoothstep(-1.6, -.2, k) * smoothstep(.4, -.2, k)), core, smoothstep(-.35, .35, k)); s *= smoothstep(.55, -.75, d) * mix(1., .9, smoothstep(-1.6, 0., d) * min(1., w / 3.)); // 끝은 얇아 조금 비친다
      }
      if (s.a < 1.) { float dark = lift * smoothstep(26., -14., far(vec2(0, 7)) + f + 1.) + lift * .8 * smoothstep(2.6, -.4, far(vec2(.8, 1.8)) + f); s.a += min(dark, .8) * (1. - s.a); }
      if (tape > 0.) { // 비스듬히 붙인 종이테이프. 끝은 손으로 찢어 들쭉날쭉하다
        vec2 m = at - rect.xy - vec2(rect.z * .5, 1. * px), g = vec2(m.x + m.y * .05, m.y - m.x * .05) / px; float e = max(abs(g.x) - 46. - (hash(vec2(floor(g.y / 2.5), sign(g.x))) - .5) * 4., abs(g.y) - 11.), k = clamp(.5 - e, 0., 1.);
        s = mix(s, vec4(wash * .55 + .42, 1), k * .86);
      }
      o = s * on;
    }`,
  print: PRINT,
  ...strokes,
});

// ---------- 도화지의 빈 곳에 그린 그림 ---------- [경로, 선, 칠, 선의 굵기]
const round = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0z`;
const HOUSE = [['M140 52V16H158V68', '#8a4b22', '#c98a55'], ['M160 10q8 -10 18 -4t18 -2', '#9aa3b0', ''], ['M34 92L38 180L160 178L156 90z', '#d9730d', '#ffd98a'], ['M12 98L94 28L182 92z', '#c22720', '#ff5a4d'], ['M80 180L82 126Q96 110 112 126L112 178z', '#8a4b22', '#c98a55'], ['M124 108h24v26h-24zM136 108v26M124 121h24', '#1f5fd0', '#a8dcff'], ['M46 110h22v24h-22zM57 110v24M46 122h22', '#1f5fd0', '#a8dcff'], [round(104, 152, 2), '#8a4b22', ''], ['M196 132q4 25 -2 50m1 -16.6q14 -2 16 -14', '#2f9e44', ''], [round(196, 121, 8), '', '#ff6fa8'], [round(206, 129, 8), '', '#ff6fa8'], [round(202, 141, 8), '', '#ff6fa8'], [round(190, 141, 8), '', '#ff6fa8'], [round(186, 129, 8), '', '#ff6fa8'], [round(196, 132, 6), '', '#ffd21f'], ['M228 146q4 18 -2 36m1 -12q14 -2 16 -14', '#2f9e44', ''], [round(228, 135, 8), '', '#a05cf0'], [round(238, 143, 8), '', '#a05cf0'], [round(234, 155, 8), '', '#a05cf0'], [round(222, 155, 8), '', '#a05cf0'], [round(218, 143, 8), '', '#a05cf0'], [round(228, 146, 6), '', '#ffd21f']];
const TREE = [['M46 180L52 108h20L80 182z', '#7a4318', '#b9763c'], ['M22 100q-22 -24 8 -42q0 -32 34 -30q34 -14 42 18q28 10 14 38q-6 24 -36 18q-18 16 -36 2q-20 6 -26 -4z', '#1f7a34', '#6fd05f'], [round(46, 66, 6), '#c22720', '#ff5a4d'], [round(78, 50, 6), '#c22720', '#ff5a4d'], [round(92, 82, 6), '#c22720', '#ff5a4d'], [round(60, 92, 6), '#c22720', '#ff5a4d'], ['M160 104L140 146h40z', '#d6317a', '#ff8fbf'], ['M150 116L128 100M170 116L193 98M152 148V178h-8M169 148V178h8', '#8a4b22', ''], [round(160, 82, 22), '#8a4b22', '#ffe0bd'], ['M138 82q-2 -28 22 -26q26 -2 22 26q-10 -14 -22 -14q-14 0 -22 14z', '#6b3a16', '#6b3a16'], [round(152, 84, 1), '#33261f', ''], [round(168, 84, 1), '#33261f', ''], ['M153 92q7 8 14 0', '#e0312a', ''], ['M226 104L206 146h40z', '#1f5fd0', '#6cb8ff'], ['M216 116L194 100M236 116L259 98M218 148V178h-8M235 148V178h8', '#8a4b22', ''], [round(226, 82, 22), '#8a4b22', '#ffe0bd'], ['M204 82q-2 -28 22 -26q26 -2 22 26q-10 -14 -22 -14q-14 0 -22 14z', '#3b2a21', '#3b2a21'], [round(218, 84, 1), '#33261f', ''], [round(234, 84, 1), '#33261f', ''], ['M219 92q7 8 14 0', '#e0312a', '']];
/** 목록 양옆의 낙서: [가운데 x, y, 반지름, 그림]. 한 화면에 같은 그림이 두 번 나오지 않는다 */
/** @type {[number, number, number, (string | number)[][]][]} */
const DOODLES = [
  [66, 112, 78, [['M64 98q-14 30 4 52q14 18 -6 40', '#c22720', ''], ['M64 96q-34 -34 -22 -62q22 -30 46 0q12 28 -24 62z', '#c22720', '#ff5a4d']]],
  [0, 4, 58, [['M-50 36q46 -10 84 -4q8 -20 6 -36q20 -2 18 16q-4 26 -20 26q-44 4 -88 -2z', '#8a4b22', '#ffd98a'], ['M46 -4l-4 -20M54 -2l8 -18', '#8a4b22', ''], [round(0, 2, 30), '#d9730d', '#ffb98a'], ['M18 8q-2 14 -17 14q-18 -2 -18 -18q2 -16 18 -16q13 2 12 13q-2 9 -11 7', '#d9730d', '']]],
  [70, 307, 56, [['M70 300q-40 -44 -52 -12q-2 26 52 20q-44 16 -28 34q20 10 28 -34q14 44 32 30q12 -20 -32 -34q56 4 50 -22q-14 -28 -50 18z', '#7a3fc0', '#c59bff'], ['M70 292v40M70 292l-10 -14M70 292l10 -14', '#33261f', '']]],
  [0, 4, 62, [['M-58 22V-2q2 -8 26 -8l14 -24h38l18 24q22 0 22 12v20z', '#1f5fd0', '#6cb8ff'], ['M-24 -12l10 -14h13v14zM8 -26h9l11 14h-20z', '#1f5fd0', '#fff3c4'], [round(-30, 24, 12), '#33261f', '#9aa3b0'], [round(34, 24, 12), '#33261f', '#9aa3b0']]],
  [72, 478, 50, [['M72 440l13 30l33 3l-25 21l9 33l-30 -18l-29 19l8 -34l-26 -20l34 -4z', '#e08a00', '#ffd21f']]],
  [0, 4, 62, [['M-24 0L0 60L24 0z', '#8a4b22', '#e8b878'], ['M-14 4L8 40M14 4L-8 40', '#8a4b22', ''], ['M-28 0q-4 -42 28 -42q32 0 28 42q-14 10 -28 0q-14 10 -28 0z', '#d6317a', '#ff8fbf'], [round(2, -49, 7), '#c22720', '#ff5a4d']]],
  [75, 640, 60, [['M20 662a54 54 0 0 1 110 0', '#ff5a4d', '', 9], ['M32 662a42 42 0 0 1 86 0', '#ffb01f', '', 9], ['M44 662a30 30 0 0 1 62 0', '#57b84a', '', 9], ['M56 662a18 18 0 0 1 38 0', '#3a8bff', '', 9]]],
  [0, 0, 56, [['M-38 -8L-34 -46L-12 -32h24L34 -46L38 -8q2 44 -38 44q-42 0 -38 -44z', '#d9730d', '#ffc27a'], [round(-14, -4, 2), '#33261f', ''], [round(14, -4, 2), '#33261f', ''], ['M-10 12q5 8 10 0q5 8 10 0', '#33261f', ''], ['M-22 8L-50 2M-22 15L-50 19M22 8L50 2M22 15L50 19', '#8a4b22', '', 2.6]]],
  [78, 820, 58, [['M28 820q34 -34 74 0l28 -20l-4 42l-24 -20q-40 34 -74 -2z', '#0f7f8c', '#5fd6d6'], [round(50, 818, 2), '#33261f', ''], ['M72 806q10 14 0 28', '#0f7f8c', '']]],
  [0, 0, 64, [['M0 -58q26 26 20 72h-40q-6 -46 20 -72z', '#5b6b8c', '#c9d6ee'], ['M-20 -6L-38 22L-20 16zM20 -6L38 22L20 16z', '#c22720', '#ff5a4d'], [round(0, -16, 9), '#1f5fd0', '#a8dcff'], ['M-12 18q0 22 12 40q12 -18 12 -40z', '#d9730d', '#ffd21f']]],
  [0, 6, 50, [['M0 -18q-20 -16 -38 2q-14 26 8 54q14 12 30 2q16 10 30 -2q22 -28 8 -54q-18 -18 -38 -2z', '#1f7a34', '#a6dd5c'], ['M0 -18q0 -14 8 -24', '#8a4b22', ''], ['M6 -30q16 -14 30 -4q-14 14 -30 4z', '#1f7a34', '#6fd05f']]],
  [0, 0, 64, [['M0 14V-50', '#8a4b22', ''], ['M4 -46L44 4H4z', '#c22720', '#ff9d92'], ['M-6 -34L-34 4H-6z', '#e08a00', '#ffe27a'], ['M-52 14h104l-18 28h-68z', '#8a4b22', '#c98a55'], ['M-60 52q10 -10 20 0t20 0t20 0t20 0t20 0t20 0', '#1f5fd0', '']]],
  [0, 4, 48, [[round(0, 8, 34), '#c22720', '#ff5a4d'], ['M-20 -22q20 -30 40 0z', '#33261f', '#33261f'], ['M0 -22V42', '#33261f', ''], [round(-15, 2, 4), '#33261f', '#33261f'], [round(15, 0, 4), '#33261f', '#33261f'], [round(-13, 24, 4), '#33261f', '#33261f'], [round(14, 23, 4), '#33261f', '#33261f']]],
  [0, 8, 62, [['M0 66V6', '#2f9e44', ''], ['M0 54q-32 -8 -32 -38q28 4 32 38z', '#2f9e44', '#8fdc7f'], ['M-26 -34l14 14l12 -22l12 22l14 -14q6 42 -26 42q-32 0 -26 -42z', '#d6317a', '#ff8fbf']]],
  [0, 0, 58, [['M0 0V44q0 12 12 12q10 0 10 -10', '#8a4b22', ''], ['M-52 0q4 -50 52 -50q48 0 52 50q-14 -12 -26 0q-12 -12 -26 0q-12 -12 -26 0q-12 -12 -26 0z', '#7a3fc0', '#c59bff']]],
  [0, 0, 56, [['M-44 8q20 10 34 0q-10 -36 16 -40q28 0 24 28q26 34 -20 42q-50 2 -54 -30z', '#e08a00', '#ffe04d'], ['M30 -20l20 7l-20 8z', '#d9730d', '#ff9a3d'], [round(13, -16, 2), '#33261f', '']]],
  [0, 0, 50, [['M0 40q-62 -40 -44 -72q22 -30 44 4q24 -34 46 -2q14 34 -46 70z', '#d6317a', '#ff6f9f']]],
  [0, 0, 62, [['M-40 24q-26 -4 -18 -26q6 -16 22 -12q6 -26 32 -22q20 2 22 20q26 -4 26 18q0 20 -20 22z', '#1f5fd0', '#bfe2ff'], ['M-24 36l-6 16M0 36l-6 16M24 36l-6 16', '#1f5fd0', '', 3]]],
];
/** 낙서를 흩어 놓는다: 아이처럼 빈 데를 찾아 하나씩. 아무 데나 여러 곳을 짚어 보고 먼저 그린 것과 가장 덜 붙는 곳에, 크기와 기울기도 제각각으로 그린다.
 * 자리는 카드 가장자리에서 재고 여백과 높이를 어림해 쓰므로 창 크기가 조금 바뀌어도 그대로다 */
const scatter = (room, tall) => {
  const rnd = (n) => { const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); }, put = [], most = Math.min(DOODLES.length, Math.round(tall * Math.min(room, 420) * 2 / 62000));
  for (let i = 0; i < most; i++) {
    const [, , r0] = DOODLES[i], k = Math.min(.68 + .62 * rnd(i * 3 + 1), (room - 24) / 2 / r0), r = r0 * k; let best = null, far = -1e9;
    for (let t = 0; t < 40; t++) {
      const n = i * 97 + t * 7, right = rnd(n) < .5, x = r + 12 + rnd(n + 1) * Math.max(0, room - 2 * r - 24), from = (right ? 150 : 70) + r, y = from + rnd(n + 2) * Math.max(0, tall - from - r);
      let gap = 90; for (const p of put) if (p.right === right) gap = Math.min(gap, Math.hypot(p.x - x, p.y - y) - p.r - r); if (gap > far) { far = gap; best = { i, right, x, y, r, k, tilt: (rnd(n + 3) - .5) * .8 }; }
    }
    if (best && far > 14) put.push(best);
  }
  return put;
};
/** 어두운 도화지에서는 짙은 선을 밝은 크레용으로 */
const shown = (list, night) => (night ? list.map(([d, a, b, w]) => [d, a.replace('#33261f', '#fbf6e9').replace('#3b2a21', '#7d6857').replace('#8a4b22', '#d79a63').replace('#6b3a16', '#b9763c').replace('#7a4318', '#d79a63').replace('#c22720', '#ff9d92').replace('#1f7a34', '#a6e59b').replace('#1f5fd0', '#a5d0ff'), b.replace('#33261f', '#6b5a48').replace('#3b2a21', '#7d6857'), w]) : list);
/** 언덕과 풀, 해, 집과 나무. 글과 판이 없는 자리에만 */
const scenery = ({ pad, kit, rgb, w, h, world, night, of }) => {
  const root = document.documentElement, low = world.offsetHeight, playing = root.classList.contains('playing'), wide = w >= 960 && h >= 740, list = !playing && !root.classList.contains('crediting'), hill = (x, k) => (k ? 22 + 20 * Math.sin(x / 239 + 3.4) + 6 * Math.sin(x / 83 + 1) : 46 + 26 * Math.sin(x / 171 + .6) + 9 * Math.sin(x / 67)); void rgb;
  if (playing && !wide) return; const grass = of('--grass');
  const at = (x, i) => { let p = 'M-8 ' + (low - hill(-8, i)); for (let q = 20; q <= x + 28; q += 28) p += 'L' + q + ' ' + (low - hill(q, i)).toFixed(1); return p; };
  kit.picture(pad, [[at(w, 0), grass, '', 4], [at(w, 1), grass, '', 4]], 0, 0, 1);
  for (let x = 30, i = 0; x < w; x += 58, i++) { const q = x + (i * 37 % 29), y = low - hill(q, 1); kit.picture(pad, [['M' + q + ' ' + y + 'l0 -14M' + (q - 1) + ' ' + y + 'l-6 -10M' + (q + 1) + ' ' + y + 'l6 -11', grass, '', 2.4]], 0, 0, 1); }
  if (list) { kit.picture(pad, shown(HOUSE, night), w > 560 ? Math.max(8, w / 2 - 330) : w / 2 - 125, low - 208, 1); if (w > 560) kit.picture(pad, shown(TREE, night), Math.min(w - 278, w / 2 + 60), low - 208, 1); }
  else if (wide) { kit.picture(pad, shown(HOUSE, night), 6, low - 206, 1); kit.picture(pad, shown(TREE, night), w - 276, low - 206, 1); }
  const room = Math.floor((w / 2 - 430) / 40) * 40; // 카드 줄(폭 860) 바깥의 여백
  if (room >= 160 && list) for (const { i, right, x, y, k, tilt } of scatter(room, Math.floor((low - 260) / 200) * 200)) {
    const [cx, cy, , art] = DOODLES[i], X = w / 2 + (430 + x) * (right ? 1 : -1), c = Math.cos(tilt) * k, s = Math.sin(tilt) * k; kit.picture(pad, shown(art, night), X - cx * c + cy * s, y - cx * s - cy * c, k, tilt);
  }
  if (w >= 1000) { // 구석의 해
    const sun = of('--sun'), ray = of('--ray'); let rays = ''; for (let i = 0; i < 7; i++) { const a = Math.PI / 2 + (i + .5) / 7 * Math.PI / 2, r = i & 1 ? 80 : 96; rays += 'M' + (w + Math.cos(a) * 60).toFixed(1) + ' ' + (Math.sin(a) * 60).toFixed(1) + 'L' + (w + Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r).toFixed(1); }
    kit.picture(pad, [['M' + (w - 47) + ' -4a47 47 0 0 0 47 51l8 0l0 -51z', ray, sun], [rays, ray, '']], 0, 0, 1);
  }
};
/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'crayon', heavy: 4.2, panes, loose: true, inside: '.themenone', field, frag, turn, still: true, pop: .93, pace: { hot: 190, came: 220, left: 140, sheet: 130 },
  colors: (rgb) => ({ wash: rgb('var(--wash)'), dusty: 0 }),
  press: { size: -.05, px: -4, lean: 0 },
  springs: { press: [900, 30], open: [420, 24], close: [900, 60], view: [420, 41] }, // 창은 종이를 탁 붙이듯 조금 튄다
  dim: (night) => (night ? .5 : .34),
  edge: (scrolled) => scrolled > 0,
  read(rgb, p, el) { if (p.deep) { const s = getComputedStyle(el); p.tint = rgb(s.getPropertyValue('--fill').trim() || 'var(--card)'); p.wash = rgb('var(--wash)'); } },
  lay(draw, p, { on, rect, r, dpr, night }) { // 단추는 종이가 따로 없다: 크레용 획뿐이다
    if (!p.deep) return; const [x, y, w, h] = rect, sheet = p.deep === 1, m = 34 * dpr;
    draw('sheet', [x - m, y - m, w + 2 * m, h + 2 * m], { rect, r, on: smooth(0, 1, on), body: p.ink || p.tint, wash: p.wash || [1, 1, 1], lift: night ? .5 : .22, tape: sheet ? 1 : 0 });
  },
  hand({ gl, made, world, others, wake }) {
    const root = document.documentElement, icons = art, of = (k) => getComputedStyle(root).getPropertyValue(k).trim(), dark = matchMedia('(prefers-color-scheme: dark)'); document.body.append(icons);
    const own = artist({ gl, prog: made.prog.stroke, wax: made.prog.wax, deep: made.deepColor, land: made.tiles.land, worn: made.tiles.worn, letters, icons, world, others, wake, scenery: (tools) => scenery({ ...tools, night: dark.matches, of }) }), { forget, line } = own;
    own.forget = () => { for (const [k, v] of Object.entries(dark.matches ? { ...shades[0], ...shades[1] } : shades[0])) icons.style.setProperty(k, v); own.paper(of('--paper')); forget(); };
    own.line = (y, on, now) => line(y, on, of('--line'), now); own.forget();
    const { off } = own, hush = hidden(); own.off = () => { hush(); off(); }; return own;
  },
};
/** 숨은 화면: 사이트 아이콘이나 퍼즐 아이콘을 5초 누르고 있으면 그리고 찢는 화면(draw/)이 열린다. 글쇠로는 그 링크에서 스페이스를 누르고 있는다. 돌려주는 것은 그만두기 */
const hidden = () => {
  const stop = new AbortController(), on = (/** @type {string} */ type, /** @type {(e: any) => void} */ f) => addEventListener(type, f, { signal: stop.signal, capture: true });
  let timer = 0, held = /** @type {number[] | null} */ (null), opened = false; const free = () => { clearTimeout(timer); held = null; };
  const hold = (/** @type {number} */ x, /** @type {number} */ y) => { free(); held = [x, y]; timer = setTimeout(() => { opened = true; location.assign(new URL('draw/', location.href.split('#')[0])); }, 5000); };
  on('pointerdown', (e) => { opened = false; if (e.isPrimary && !e.button && e.target.closest?.('.mark, .cardicon')) hold(e.clientX, e.clientY); else free(); });
  on('pointermove', (e) => { if (held && Math.hypot(e.clientX - held[0], e.clientY - held[1]) > 12) free(); });
  for (const type of ['pointerup', 'pointercancel', 'keyup', 'blur', 'scroll']) on(type, free);
  for (const type of ['contextmenu', 'dragstart']) on(type, (e) => { if (held) e.preventDefault(); }); // 길게 누를 때 나오는 메뉴와 끌기가 누르기를 끊지 않게
  on('click', (e) => { if (opened) { e.preventDefault(); e.stopImmediatePropagation(); } }); // 여는 중에 손을 떼어 퍼즐이 열리지 않게
  on('keydown', (e) => { if (e.key !== ' ' || !e.target.closest?.('.brand, .card')) return; e.preventDefault(); if (!e.repeat) { opened = false; hold(0, 0); } });
  return () => { free(); stop.abort(); };
};
let letters = /** @type {ReturnType<typeof unpack>} */ (/** @type {any} */ (null)), art = /** @type {any} */ (null), shades = /** @type {Record<string, string>[]} */ ([]);
/** SVG 글을 요소로 만든다. 문서로 읽으면(XMLHttpRequest, DOMParser) 파일 안의 <style>이 보안 정책에 걸려 불러올 때마다 위반이 남는다 */
const shapes = (text) => {
  let at = /** @type {any} */ (null), top = at;
  for (const [, end, tag, attrs, shut] of text.matchAll(/<(\/?)([a-zA-Z]+)((?:[^>"]|"[^"]*")*?)(\/?)>/g)) {
    if (end) { at = at.parentNode; continue; }
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [, k, v] of attrs.matchAll(/([\w:-]+)="([^"]*)"/g)) if (k !== 'xmlns') el.setAttribute(k, v);
    if (at) at.append(el); else top = el; if (!shut) at = el;
  }
  return top;
};
/** 글자의 획(tests/strokes.js)과 아이콘의 도형을 받는다. 아이콘 파일 안의 <style>에서는 색(변수)만 읽어 둔다 */
const gather = async () => {
  if (!letters) { const r = await fetch(new URL('crayon.bin', import.meta.url)); if (!r.ok) throw new Error('crayon.bin'); letters = unpack(new Uint8Array(await new Response(/** @type {ReadableStream} */ (r.body).pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())); }
  if (!art) {
    const src = /** @type {HTMLImageElement} */ (document.querySelector('.cardicon img, img.cardicon, .card img')).src.split('#')[0];
    const r = await fetch(src); if (!r.ok) throw new Error('all.svg'); const text = await r.text(), css = /<style>([^<]*)<\/style>/.exec(text)?.[1] || '';
    shades = [...css.matchAll(/:root\{([^}]*)\}/g)].map(([, t]) => Object.fromEntries(t.split(';').map((v) => v.split(/:(.*)/s).slice(0, 2))));
    art = shapes(text.replace(/<style>[^<]*<\/style>/, '')); art.setAttribute('class', 'crayonart'); art.setAttribute('aria-hidden', 'true');
  }
};
/** 도화지는 일꾼이 고른 순간부터 만들고 있다 (js/app/theme.js의 jobs) @param {(file: string, what: any) => Promise<any>} work */
/** 찢긴 종이의 잡음이 읽는 그림. 늘 같은 모양이 나오게 씨앗을 정해 둔다 */
export const grit = () => { let s = 9; return Uint8Array.from({ length: 65536 }, () => (s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0) >>> 24); };
export const shaders = () => shadersOf(skin);
export const ready = async (work, idle) => { const sheets = Promise.all([0, 1].map((which) => work('crayon-paper.js', which))).then(([land, worn]) => ({ land, worn, grit: { size: 128, data: grit() } })); sheets.catch(() => {}); await breath(); const [made] = await Promise.all([prepare(skin, sheets, idle), gather()]); return made; };
export const start = (how) => run(skin, how);
