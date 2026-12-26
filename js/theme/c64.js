// 코모도어 64 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js).
// 다른 테마처럼 막대와 단추를 캔버스 위에 띄우지 않는다. 화면 전체(막대, 판, 창, 알림)를 이 컴퓨터의 진짜 화면 크기인
// 384×272 한 장에 배치하고(세로로 긴 화면은 모니터를 세운 것처럼 폭이 272~416), 열여섯 색으로 줄인 다음, 그 신호를 브라운관에 비춘다:
//   요소 → src → quant(16색) → scan(화면 바꾸기) → signal(가로 번짐) → blur(유리 속에 번지는 빛) → glow(전자빔이 형광체에 그린 빛과 그 잔상) → tube(휜 유리와 안쪽 턱)
// 유리 밖은 크기나 방의 불이 바뀔 때만 그려 둔다: office(벽과 책상) → props(물건) → relief(케이스의 높낮이) → hull(케이스의 빛). 밝은 화면은 해가 드는 낮, 어두운 화면은 불 꺼진 방이고 화면의 빛만 비친다
// 진짜 요소는 그대로 있고 누르는 자리만 그림에 맞춘다(updateElementGeometry). 그래서 키보드와 화면 읽기 프로그램은 기본 화면과 같다.
// 가만히 있으면 전원 간섭 띠(hum)만 1초에 다섯 번, 마지막 단계만 다시 그린다. 화면 전체가 깜박이는 것은 없다: 빛에 민감한 사람에게도 안전하다.
// 움직임을 줄이는 설정에서는 띠, 잔상, 떨림, 화면 바꾸기가 모두 없고, 대비를 높이는 설정에서는 휨과 번짐 없이 또렷한 점만 그린다
import { PALM, breath, clamp, compile, fingers, lerp, paper, rehearse, smooth, undoable } from './theme.js';

/** 열여섯 색 두 벌. 어두운 화면은 이 컴퓨터의 것 그대로고, 밝은 화면은 흰 바탕에서 읽히고 구역의 옅은 칠이 서로 구별되게 다시 고른 것이다 (까만색, 흰색, 틀, 바탕의 자리는 같다) */
const hexes = (list) => list.split(' ').map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
const NIGHT = hexes('000000 ffffff 813338 75cec8 8e3c97 56ac4d 2e2c9b edf171 8e5029 553800 c46c71 4a4a4a 7b7b7b a9ff9f 706deb b2b2b2');
const DAY = hexes('000000 ffffff 6a0818 5bbccb 7d2189 0a4a1c 14115a fbf08a cc6e18 1d3f9c f28fa6 7e7f95 a8aac2 277a1c 5a55d6 eceefc');
/** 밝기가 비슷한 두 색은 한 점씩 엇갈려 놓으면 텔레비전에서 섞여 새 색으로 보인다 (그 시절 화가들이 쓰던 방법) */
const NIGHT_PAIRS = [[6, 9], [11, 2], [8, 4], [12, 14], [5, 10], [3, 15], [7, 13], [10, 15], [14, 15], [14, 3], [10, 7], [3, 1]], DAY_PAIRS = [[3, 1], [8, 1], [13, 1], [10, 1], [14, 1], [12, 1], [12, 11], [7, 8], [7, 13], [3, 13], [14, 10], [7, 1]];
const lab = (c) => {
  const [r, g, b] = c.map((v) => v ** 2.2), l = Math.cbrt(.4122 * r + .5363 * g + .0514 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
};
const kit = (palette, pairs) => { const all = [...palette, ...pairs.map(([a, b]) => palette[a].map((v, i) => ((v ** 2.2 + palette[b][i] ** 2.2) / 2) ** (1 / 2.2)))]; return { all, labs: all.map(lab), colors: palette.flat(), pairs: pairs.flat() }; };
const KITS = [kit(DAY, DAY_PAIRS), kit(NIGHT, NIGHT_PAIRS)]; // 밝은 화면, 어두운 화면
/** 이 색이 화면에서 무슨 색이 되는지. 셰이더의 quant와 같다 (tests/contrast.js가 쓴다) @param {number[]} rgb 0~255 @param {boolean} dark 어두운 화면인지 */
export const shown = (rgb, dark) => {
  const { all, labs } = KITS[+dark], c = lab(rgb.slice(0, 3).map((v) => v / 255)), far = labs.map((l, i) => (l[0] - c[0]) ** 2 + 1.69 * ((l[1] - c[1]) ** 2 + (l[2] - c[2]) ** 2) + (i > 15 ? .0008 : 0));
  return all[far.indexOf(Math.min(...far))].map((v) => v * 255);
};

/** 마우스 커서: 그 컴퓨터의 여러 색 스프라이트처럼 가로가 두 배인 굵은 점과 세 가지 색으로 그린다. #은 검은 테, o는 속, s는 그늘. 한 줄은 여섯 칸까지다 (넘으면 그 줄이 왼쪽으로 밀려 꼬리가 꺾인다) */
const MOUSE = (() => { const lines = '# ## #o# #o# #oo# #oo# #oos# #oos# #ooos# #ooos# #oos## #o#o# ###oo# #..#o# ...#s# ....#'.split(' '); return ['#', 'o', 's'].flatMap((c) => lines.map((l) => [...l.padEnd(6, '.')].reduce((n, x) => n * 2 + +(x === c), 0))); })();

const VERT = `#version 300 es
uniform float up; out vec2 u; // u: 왼쪽 위가 0, 오른쪽 아래가 1. 텍스처의 첫 줄이 화면의 맨 위다
void main() { u = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(u.x * 2. - 1., (u.y * 2. - 1.) * up, 0, 1); }`;
const HEAD = '#version 300 es\nprecision highp float; in vec2 u; out vec4 o; uniform vec2 dots;\n';
// 켜고 끌 때는 그림을 줄이고 늘리는 것이 아니라 빔이 훑는 넓이가 변한다(power). 줄 사이와 폭이 좁아지며 줄이 겹치고, 고르게 좁아지지 않아 옆이 휘고 가운데로 몰린다. scan: 이 자리에서 폭과 높이가 몇 배로 좁아졌는지
// 휜 유리 위의 화소가 그림의 어디인지. p: 가운데에서 -1~1, at1: 그림의 자리, band: 전원 간섭 띠. 돌려주는 값은 빔의 세기 (그림 바깥은 0).
// 화면이 밝으면 고압이 처져 그림이 조금 커지고(load: 화면의 평균 밝기를 천천히 따라간 값), 밝은 것이 많은 줄은 그 줄만 옆으로 더 늘어난다. 누르는 자리(pointAt)와 어긋나지 않게 한 점 안에서만 움직인다
const BENT = `uniform sampler2D far, load; uniform vec4 scr; uniform vec3 power; uniform vec2 shake; uniform float hum, curve; vec2 scan;
    float bent(vec2 at, out vec2 p, out vec2 at1, out float band) {
      p = (at - scr.xy - scr.zw * .5) / (scr.zw * .5); vec2 uv = p * (1. + curve * p.yx * p.yx * vec2(1, 1.25)) * .5 + .5;
      vec2 k = max(power.yx, vec2(.004)), lost = clamp(1. - k, 0., 1.), v = (uv - .5) * 2.; // 주사 회로가 힘을 잃은 만큼
      k.x *= 1. + lost.y * (1. - lost.x) * (.1 * min(v.y * v.y / (k.y * k.y), 1.) - .05); v /= k; // 줄마다 폭이 다르다: 아래위 끝이 더 벌어진다
      v += vec2(.06 * lost.y * sin(v.y * 2.6 + power.y * 5.), .3 * lost.y * v.y * (1. - min(v.y * v.y, 1.))); scan = k / vec2(1, max(1. + .3 * lost.y * (1. - 3. * min(v.y * v.y, 1.)), .4));
      at1 = .5 + v * .5 / (1. + shake.x * vec2(.02, .035) * sin(shake.y * vec2(.8, 1.1) + vec2(1, 0)));
      at1.x += shake.x * (.011 * sin(at1.y * 7. - shake.y * 1.3) + .0035 * sin(at1.y * 31. + shake.y * 2.1)); at1.y += shake.x * .008 * sin(shake.y * 1.6);
      float all = texelFetch(load, ivec2(0), 0).r, row = 0.; for (int i = 0; i < 4; i++) row += dot(texture(far, vec2((float(i) + .5) * .25, at1.y)).rgb, vec3(.075, .1475, .0275));
      at1 = .5 + (at1 - .5) * (1. - vec2(1, .8) * min(all, .5) * .008); at1.x = .5 + (at1.x - .5) * (1. - clamp(row - all, -.3, .3) * .008);
      band = 0.; if (hum >= 0.) { float a = fract(uv.y + hum); band = smoothstep(0., .07, a) * exp(-a * 5.) * 1.3; at1.x += band * .0009; } // 앞은 또렷하고 뒤는 길게 옅어진다
      return (min(power.x, power.y) < .985 ? 1. : step(abs(at1.x - .5), .5) * step(abs(at1.y - .5), .5)) * power.z * (1. + .08 * band - .02 * step(0., hum));
    }
`;
// 모니터의 겉모양. edge: 유리에서 케이스 앞면까지 비탈져 나오는 안쪽 면의 폭 (케이스와 같은 베이지색), skin: 그 바깥 플라스틱의 폭 [옆, 위, 아래] (아래에는 조작부가 있어 가장 넓다)
const CASE = `uniform float wide, night; uniform vec3 skin; // night: 방의 불이 꺼진 정도
    float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float edge() { return min(scr.w * .055, wide); }
`;
// 그려 두는 방과 케이스가 함께 쓰는 것. many: 되풀이하는 횟수 [넷, 다섯, 둘]. 상수로 적으면 번역기가 모두 펼쳐 켜기가 늦어진다. S: 화면의 폭, m: 케이스의 네모
const STILL = 'uniform vec4 scr; uniform vec2 view; uniform vec3 many;' + CASE + `
    const float e = .0014; float S; vec4 m; vec3 sky, sun;
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
    float soft(float d, float w) { return smoothstep(w, -w, d); }
    vec2 spin(vec2 a, float t) { return vec2(a.x * cos(t) + a.y * sin(t), a.y * cos(t) - a.x * sin(t)); }
    vec3 col = vec3(0); float back1 = 0.;
    void put(vec3 dye, vec3 light, float reply, float a) { col = mix(col, dye * light, a); back1 = mix(back1, dot(dye, vec3(.33)) * reply, a); }
    void shade(float k) { col *= 1. - k * (1. - .7 * night); back1 *= 1. - k * .4; } // 그림자. 불이 꺼지면 닿은 자리의 어둠만 남는다
    vec2 place() { S = scr.z; float b = edge(); m = vec4(scr.xy - b - skin.xy, scr.xy + scr.zw + b + vec2(skin.x, skin.z)); sun = vec3(1.05, .9, .68) * .55 * (1. - night); sky = mix(vec3(.47, .49, .5), vec3(.5, .62, 1.) * .0035, night); return u * view; }
    float shellAt(vec2 at) { return box(at - (m.xy + m.zw) * .5, (m.zw - m.xy) * .5, S * .02) / S; }
    vec3 beige(float old) { return mix(vec3(.75, .69, .565), vec3(.7, .6, .43), .75 * old); }
    vec4 kept(vec3 col, float back1, vec2 at) { col = sqrt(clamp(col, 0., 1.)); return vec4(col + (hash(at + 3.) + hash(at + 19.) - 1.) / 255., sqrt(clamp(back1, 0., 1.)) + (hash(at + 57.) + hash(at + 83.) - 1.) / 255.); }
    vec2 key(vec2 b) { return b - vec2(.09 + clamp(floor((b.x - .09) / .06 + .5), 0., 3.) * .06, 0); } // 가장 가까운 둥근 단추에서 잰 자리
    float holes(vec2 b) { vec2 k = b - vec2(-.4, 0), one = clamp(floor(k / .0088 + .5), vec2(-7, -3), vec2(7, 3)) * .0088; return length(k - one); }
`;
/** 방과 케이스. 화면이 켜진 다음에 번역하고, 다 되면 어둠에서 밝아진다: 켤 때 기다리지 않는다 */
const stills = {
  // 사무실과 케이스. 움직이지 않으므로 크기나 방의 불이 바뀔 때만 그려 둔다. 색에는 방의 빛을 받은 모습을, 투명도 자리에는 화면의 빛을 얼마나 되비추는지를 적는다: 화면의 빛은 tube가 그때그때 더한다
  office: HEAD + STILL + `
    void main() {
      vec2 at = place();
      float desk = m.w - S * .125; vec2 q = (at - vec2(m.x, desk)) / S; // 케이스 왼쪽 끝과 책상 뒤 끝이 원점
      float shell = shellAt(at);
      // 낮: 왼쪽 창의 블라인드 사이로 해가 든다. 밤: 해도 달도 없다. 그림자를 만들 빛이 없으므로 줄무늬도 모니터의 그림자도 없다
      vec2 b = vec2(q.x + q.y * .32, q.y + q.x * .2); float slat = fract(b.y / .052), blur1 = .1 + .1 * smoothstep(-.5, 1.6, b.x), beam = smoothstep(.2 - blur1, .2 + blur1, slat) * smoothstep(.88 + blur1, .88 - blur1, slat);
      float open = smoothstep(-.6, -.42, b.x) * smoothstep(2.05, 1.7, b.x) * smoothstep(-1.12, -.98, b.y) * smoothstep(0., -.16, b.y) * (1. - .75 * smoothstep(.014, .004, abs(b.x - .62)));
      float dim1 = 1. - .4 * smoothstep(0., 1.9, q.x + .5), cast1 = smoothstep(-.05, .1, box(at - (m.xy + m.zw) * .5 - vec2(.06, .04) * S, (m.zw - m.xy) * .5, S * .03) / S);
      vec3 lamp = sky * dim1 * mix(.7 + .3 * cast1, 1., night) + sun * beam * open * cast1;
      // 벽: 롤러로 칠한 페인트
      vec2 g = at / S * 210.; float bump = vn(g) + .5 * vn(g * 2.1) - vn(g + .7) - .5 * vn(g * 2.1 + .7), away = exp(-max(shell, 0.) / .5);
      put(vec3(.64, .61, .53) * (1. + bump * .045) * (.95 + .1 * vn(at / S * 4.)), lamp, .1 + .1 * away, 1.);
      shade(.42 * exp(-max(-q.y, 0.) / .03) * step(q.y, 0.)); // 책상과 만나는 구석
      for (int i = 0; i < int(many.z); i++) { // 벽에 붙인 메모
        vec2 a = spin(q - (i == 0 ? vec2(-.16, -.6) : vec2(-.235, -.47)), i == 0 ? .05 : -.07); shade(.3 * soft(box(a - vec2(.005, .008), vec2(.04), .003), .012));
        float ink = soft(abs(fract((a.y + .03) / .017) - .5) * .017 - .0012, .001) * step(abs(a.x), .028) * step(-.026, a.y) * step(a.y, .02) * step(.25, vn(vec2(a.x * 150., floor((a.y + .03) / .017) * 7.)));
        put((i == 0 ? vec3(.86, .72, .24) : vec3(.84, .48, .44)) * mix(1., .35, ink * .8) * (.88 + 2. * (a.y + .04)), lamp, .15, soft(box(a, vec2(.04), .002), e));
      }
      if (q.y > 0.) { // 책상: 나뭇결 무늬 합판
        float deep = .16 / (q.y + .16), grain = vn(vec2(q.x * deep * 5., deep * 150.)) * .6 + vn(vec2(q.x * deep * 14., deep * 420.)) * .4;
        put(mix(vec3(.28, .17, .095), vec3(.42, .28, .165), grain), sky * dim1 * 1.05 + sun * .34 * smoothstep(1.5, -.3, q.x), .12 + 1.5 * smoothstep(.06, .19, q.y) * exp(-abs(at.x - scr.x - scr.z * .5) / S * 1.6), 1.);
        col += (sky * .08 + sun * .08 * beam * open) * smoothstep(.12, 0., q.y); shade(.4 * smoothstep(.012, 0., q.y));
        shade(.78 * smoothstep(.05, -.012, box(at - vec2((m.x + m.z) * .5 + S * .012, m.w - S * .03), vec2((m.z - m.x) * .5 - S * .012, S * .035), S * .03) / S)); // 모니터 밑
      }
      o = kept(col * (1. - .44 * dot(u - .5, u - .5)), back1, at);
    }`,  // 책상 위의 물건들. 셰이더 하나가 크면 번역이 길어져 따로 둔다
  props: HEAD + STILL + `uniform sampler2D room1;
    void main() {
      vec2 at = place(); float desk = m.w - S * .125; vec2 q = (at - vec2(m.x, desk)) / S; vec4 far1 = texelFetch(room1, ivec2(at), 0); o = far1;
      if (q.y < -.4 || at.x > m.x && at.x < m.z + S * .02 || at.x < m.x - S * .3) return; // 물건이 없는 곳
      col = far1.rgb * far1.rgb; back1 = far1.a * far1.a; float dim1 = 1. - .4 * smoothstep(0., 1.9, q.x + .5);
      { // 왼쪽: 연필꽂이
        vec2 a = q - vec2(-.15, .055); float d = box(a - vec2(0, -.06), vec2(.037, .06), .006), n = clamp(a.x / .037, -1., 1.), turn = .32 + .85 * max(dot(vec2(n, sqrt(1. - n * n)), normalize(vec2(-.75, .65))), 0.);
        shade(.6 * soft(length((a - vec2(.026, 0)) * vec2(1, 3.4)) - .044, .022));
        for (int i = 0; i < int(many.x); i++) {
          float k = float(i), len = .105 + .022 * hash(vec2(k, 4)); vec2 z = spin(a - vec2((k - 1.5) * .012, -.11), (k - 1.5) * .13 + .03);
          float up = -z.y / len, thin = .0052 * (1. - smoothstep(.84, 1., up)), p1 = max(abs(z.x) - thin, abs(z.y + len * .5) - len * .5); vec3 paint = i == 1 ? vec3(.5, .06, .05) : i == 2 ? vec3(.05, .13, .34) : vec3(.72, .47, .07);
          paint = mix(paint, vec3(.68, .5, .32), step(.84, up)); paint = mix(paint, vec3(.04), step(.955, up)); put(paint * (.55 + .5 * smoothstep(.004, -.004, z.x)), sky * 1.1 + sun * .7, .14, soft(p1, e));
        }
        put(vec3(.085, .14, .16), sky * 1.3 * mix(turn, .8, night) + sun * 1.1 * turn, .1 + .25 * smoothstep(.2, 1., n), soft(d, e)); col += (sky + sun) * .07 * smoothstep(.16, 0., abs(n + .52)) * soft(d, e);
        put(vec3(.02), sky + sun, .1, soft(length((a - vec2(0, -.1175)) * vec2(1, 6.5)) - .034, .003) * step(-.1235, a.y) * .8);
      }
      { // 오른쪽: 세워 둔 서류철
        vec2 a = (at - vec2(m.z, desk)) / S - vec2(.075, .035); float all = box(a - vec2(.135, -.16), vec2(.135, .16), .004); shade(.5 * soft(box(a - vec2(.16, -.15), vec2(.135, .16), .01), .05) * step(a.y, .02));
        if (all < .02) for (int i = 0; i < int(many.y); i++) {
          float k = float(i), tall = .3 + .022 * hash(vec2(k, 9)) - (i == 3 ? .06 : 0.), x0 = k * .054, n = (a.x - x0 - .027) / .0262; float d = box(a - vec2(x0 + .027, -tall * .5), vec2(.0262, tall * .5), .004);
          vec3 dye = i == 0 ? vec3(.05, .085, .18) : i == 1 ? vec3(.055, .09, .19) : i == 2 ? vec3(.24, .05, .05) : i == 3 ? vec3(.3, .29, .26) : vec3(.05, .13, .095);
          float tag = soft(box(a - vec2(x0 + .027, -tall * .68), vec2(.0165, .042), .002), e), line = soft(abs(fract((a.y + tall * .68) / .016) - .5) * .016 - .001, .001) * step(abs(n), .42) * step(abs(a.y + tall * .68), .03); dye = mix(dye, vec3(.68, .65, .57) * (1. - .55 * line), tag);
          vec2 hole = a - vec2(x0 + .027, -.05); dye = mix(dye, vec3(.01), soft(length(hole) - .009, e)); dye = mix(dye, vec3(.5), soft(abs(length(hole) - .0098) - .0016, e * .7));
          put(dye * (.96 + .08 * vn(a * 700.)), (sky * .95 + sun * .16) * (.62 + .45 * sqrt(max(1. - n * n * .9, 0.)) - .16 * n * (1. - night)) * (.72 + .28 * smoothstep(0., .1, -a.y)), .13 + .12 * smoothstep(-.2, -1., n), soft(d, e));
        }
      }
      o = kept(col, back1, at);
    }`,
  // 케이스의 높낮이를 두 바이트에 나눠 적는다. frame이 옆 점과 견줘 면의 기울기를 셈한다
  relief: HEAD + STILL + `
    // 케이스 앞면의 높낮이. a: 화면 한가운데가 원점, 화면의 폭이 1
    float relief(vec2 a, vec2 half1, float panel, float mid) {
      vec2 at = a * S + scr.xy + scr.zw * .5; float d = shellAt(at), t = box(a, half1, .026), x = clamp(-d / .014, 0., 1.);
      float z = .014 * sqrt(1. - (1. - x) * (1. - x)) - .01 * smoothstep(.007, 0., t); // 둥근 모서리, 안쪽 면으로 꺾이는 자리
      vec2 b = a - vec2(0, mid); if (skin.z > S * .1 && abs(b.y) < .05) {
        float l = length(key(b)); z += -.006 * smoothstep(.0172, .0155, l) + .01 * smoothstep(.0146, .0095, l); // 둥근 단추
        float w = length(b - vec2(.44, 0)) - .0215; z += -.006 * smoothstep(.0032, .0015, w) + .01 * smoothstep(.0005, -.005, w); // 전원 단추
        z -= .004 * smoothstep(.0028, .0018, holes(b)); // 소리가 나오는 구멍
      }
      return z;
    }
    void main() {
      vec2 at = place(), half1 = (scr.zw * .5 + edge()) / S; float panel = half1.y + .026, z = 0.;
      if (shellAt(at) < .008) z = relief((at - scr.xy - scr.zw * .5) / S, half1, panel, panel + (skin.z / S - .026) * .5 - .016);
      z = clamp(z * 14. + .5, 0., 1.) * 255.; vec2 a = (at - scr.xy - scr.zw * .5) / S; float smear = vn(spin(a, .7) * 11. + 3.) * .5 + vn(spin(a, 1.9) * 23.) * .3 + vn(spin(a, .3) * 51.) * .2;
      o = vec4(floor(z) / 255., fract(z), smear, vn(a * 2.3 + 7.)); // 손때와 누렇게 바랜 정도도 함께
    }`,
  // 방은 초점이 나가 흐리다: 가까운 모니터에 눈을 맞췄다. 책상은 앞으로 올수록 또렷하다. 가로와 세로로 한 번씩 한다. lens: [한쪽으로 읽는 수, 가로, 세로]
  haze: HEAD + STILL + `uniform sampler2D room1; uniform vec3 lens;
    void main() {
      vec2 at = place(), way = lens.yz * S * .021 / lens.x; float desk = m.w - S * .125, near1 = smoothstep(desk, m.w, at.y); way *= 1. - .6 * near1; vec4 sum = vec4(0); float all = 0.; ivec2 last = ivec2(view) - 1;
      for (float i = -lens.x; i <= lens.x; i++) { float k = exp(-i * i * 3. / (lens.x * lens.x)); vec4 c = texelFetch(room1, clamp(ivec2(at + way * i), ivec2(0), last), 0); sum += c * c * k; all += k; }
      sum = sqrt(sum / all) * mix(1., .885, night); // 밤에는 케이스가 방에서 떠 보이게 방만 더 어둡다 (두 번 지나므로 빛으로는 0.61배)
      o = sum + (hash(at + lens.yz * 9.) + hash(at + 19. + lens.yz * 9.) - 1.) / 255.;
    }`,
  // 볼록한 유리에 비친 방: 왼쪽 위의 창, 밝은 천장, 어두운 바닥, 앞에 앉은 사람. 불이 꺼지면 비칠 것이 거의 없다
  glare: HEAD + STILL + `uniform sampler2D room1;
    void main() {
      vec2 at = place(), p = (at - scr.xy - scr.zw * .5) / (scr.zw * .5); o = texelFetch(room1, ivec2(at), 0); if (box(at - scr.xy - scr.zw * .5, scr.zw * .5 + 1., S * .02) > 0.) return; // 유리 밖의 케이스는 그대로 둔다
      vec2 q = p * (1. + .3 * dot(p, p)); float up = smoothstep(.9, -1.3, q.y);
      vec3 room = vec3(.0045, .0052, .005) * (.4 + 1.5 * up); // 벽과 천장
      // 초점이 맞지 않아 번진 등불: 왼쪽 위의 창, 오른쪽 위의 긴 형광등, 그 둘레의 옅은 빛무리
      vec2 w = q - vec2(-.52, -.56); w.x -= w.y * .18; float pane = soft(box(w, vec2(.2, .17), .15) - .02, .2), tube1 = soft(box(q - vec2(.5, -.7) - vec2(0, q.x * .05), vec2(.26, .025), .025) - .02, .12);
      room += vec3(.35, .4, .38) * pane * pane + vec3(.32, .36, .34) * tube1 * tube1 + vec3(.04, .046, .043) * exp(-dot(w, w) * 1.6);
      float me = min(length((q - vec2(.2, .35)) * vec2(1., .8)) - .24, box(q - vec2(.2, 1.15), vec2(.62, .5), .4)); room *= 1. - .6 * soft(me, .16); // 앞에 앉은 사람의 그림자
      room *= 1. - .5 * soft(1.35 - q.y, .3);
      vec2 rim2 = abs(p); float bend = smoothstep(.945, .965, max(rim2.x, rim2.y)) * smoothstep(1.005, .985, max(rim2.x, rim2.y)); // 유리가 가장 많이 휘는 테두리에는 등과 창이 눌려 밝게 맺힌다. 글자가 없는 자리라 밝아도 된다
      room += vec3(.3, .33, .32) * bend * (step(rim2.x, rim2.y) * step(p.y, 0.) * (soft(abs(p.x - .5) - .24, .03) + .55 * soft(abs(p.x + .55) - .2, .05)) + step(rim2.y, rim2.x) * step(p.x, 0.) * soft(abs(p.y + .42) - .3, .05) * .7);
      o = kept(room * mix(1., .012, night), 0., at);
    }`,
  // 케이스에 빛을 주어 방 위에 얹는다
  hull: HEAD + STILL + `uniform sampler2D room1, high;
    float lift(vec2 at) { vec2 v = texelFetch(high, ivec2(at), 0).rg; return (v.x + v.y / 255. - .5) / 14.; }
    void main() {
      vec2 at = place(); float b0 = edge(), shell = shellAt(at); vec4 far1 = texelFetch(room1, ivec2(at), 0); if (shell > .004) { o = far1; return; }
      col = far1.rgb * far1.rgb; back1 = far1.a * far1.a; float cover = soft(shell, 1. / S);
      { // 케이스: 두꺼운 사출 플라스틱. 높낮이에서 면의 기울기를 셈해 빛을 준다
        vec2 a = (at - scr.xy - scr.zw * .5) / S, half1 = (scr.zw * .5 + b0) / S; float panel = half1.y + .026, mid = panel + (skin.z / S - .026) * .5 - .016; float s = 1. / S;
        vec2 worn = texelFetch(high, ivec2(at), 0).ba; float z = lift(at), zx = lift(at + vec2(1, 0)), zy = lift(at + vec2(0, 1)), t = box(a, half1, .026); vec2 b1 = a - vec2(0, mid); bool full = skin.z > S * .1;
        float grit = vn(at * .55) - .5; vec3 N = normalize(vec3((z - zx) / s + grit * .035, (z - zy) / s + (vn(at * .55 + 40.) - .5) * .035, 1)), room = normalize(vec3(-.42, -.62, .66));
        vec3 dye = beige(worn.y) * (.97 + .06 * grit); // 오래되어 누렇게 바랜 베이지색
        dye *= 1. - .22 * smoothstep(.42, .8, worn.x) * (.35 + .65 * smoothstep(-.05, 0., shell)); // 손때는 자주 쥐는 가장자리에 옅게 앉는다
        float ao = 1.;
        if (full) {
          vec2 k = key(b1); float l = length(k), w = length(b1 - vec2(.44, 0)) - .0215; ao *= (1. - .7 * smoothstep(.0016, .0002, abs(l - .0154))) * (1. - .75 * smoothstep(.002, .0003, abs(w - .0014))) * (1. - .9 * smoothstep(.0028, .0016, holes(b1)));
          k = b1 - vec2(.44, 0); dye *= 1. - .6 * soft(min(max(abs(length(k) - .0068) - .0008, -k.y - .0035), box(k + vec2(0, .0055), vec2(.0008, .0042), .0006)), .0006); // 단추에 새긴 표시
        }
        float fall = max(dot(N, room), 0.), gloss = pow(max(dot(N, normalize(room + vec3(-a * .4, 1))), 0.), 30.); vec2 out1 = normalize(max(abs(a) - half1 + .05, 1e-3)) * sign(a);
        vec3 lit1 = (sky * mix(vec3(1.22, 1.12, 1.02), vec3(1.05), night) + sun * .1) * (.42 + .85 * fall) * (1.06 - .3 * (a.x + .5) * .6) * mix(1., 1. / (.42 + .85 * fall) * (.75 + .25 * fall), night);
        col = mix(col, dye * ao * lit1, cover); back1 = mix(back1, dot(dye * ao, vec3(.33)) * (.16 + .34 * exp(-max(t, 0.) / .045) + .8 * max(dot(N.xy, -out1), 0.) * exp(-max(t, 0.) / .12)), cover); col += (sky + sun * .3) * gloss * .07 * ao * soft(shell, 1. / S);
        if (full) { // 전원 표시등
          vec2 k = b1 - vec2(.385, 0); float l = length(k), w = box(k, vec2(.0042, .0042), .0015); col = mix(col, vec3(.02), soft(w - .0012, .0006)); col = mix(col, vec3(.16, .85, .24) * (1. - 50. * l), soft(w, .0006)); back1 *= soft(-w + .001, .001);
          col += vec3(.006, .06, .012) * (exp(-l / .01) + night * .5 * exp(-l / .035)) * step(0., w);
        }
      }
      o = kept(col, back1, at);
    }`,};
const frags = {



  // 한 점마다 열여섯 색(과 섞어 만드는 열두 색) 가운데 가장 가까운 것으로. src는 가로세로 4배다: 한 점에 든 열여섯 조각에서 가장 많은 색 하나만 골라, 글자와 선의 가장자리에 중간색(안티앨리어싱)이 끼지 않게 한다
  quant: HEAD + `uniform sampler2D src; uniform vec3 colors[16], labs[28]; uniform vec2 pairs[12];
    void main() {
      ivec2 q = ivec2(u * dots); vec3 part[16]; int most = 0, pick = 0;
      for (int i = 0; i < 16; i++) part[i] = texelFetch(src, q * 4 + ivec2(i & 3, i >> 2), 0).rgb;
      for (int i = 0; i < 16 && most < 9; i++) { int n = 0; for (int j = 0; j < 16; j++) { vec3 e = abs(part[i] - part[j]); n += int(max(e.r, max(e.g, e.b)) < .02); } if (n > most) { most = n; pick = i; } }
      vec3 c = pow(part[pick], vec3(2.2));
      c = pow(mat3(.4122, .2119, .0883, .5363, .6807, .2817, .0514, .1074, .63) * c, vec3(1. / 3.)); c = mat3(.2105, 1.978, .0259, .7936, -2.4286, .7828, -.0041, .4506, -.8087) * c;
      float best = 9.; int k = 0;
      for (int i = 0; i < 28; i++) { vec3 e = (labs[i] - c) * vec3(1, 1.3, 1.3); float d = dot(e, e) + (i > 15 ? .0008 : 0.); if (d < best) { best = d; k = i; } }
      if (k > 15) { vec2 p = pairs[k - 16]; k = int(((q.x + q.y) & 1) == 0 ? p.x : p.y); }
      o = vec4(colors[k], 1);
    }`,
  // 화면 바꾸기: 주사선이 한 줄씩 새 화면을 그려 가고, 그 자리에 색 띠(래스터 바)가 함께 지나간다. area: 바뀌는 줄의 처음과 끝, band: 띠의 굵기(줄), way: 1 아래로, -1 위로
  scan: HEAD + `uniform sampler2D now, was; uniform vec3 colors[16]; uniform vec2 area; uniform float t, band, way;
    void main() {
      ivec2 q = ivec2(u * dots); float y = float(q.y), all = area.y - area.x + band, d = way > 0. ? area.x + floor(t * all) - y : y - (area.y - 1. - floor(t * all)); // d: 빔이 지나간 줄 수
      vec3 c = d > 0. || y < area.x || y >= area.y ? texelFetch(now, q, 0).rgb : texelFetch(was, q, 0).rgb;
      if (t < 1. && y >= area.x && y < area.y && d > 0. && d <= band) {
        const int ramp[8] = int[8](6, 4, 14, 3, 1, 3, 14, 6); const int thin[4] = int[4](14, 3, 1, 14);
        c = colors[band > 8. ? ramp[int((d - 1.) / band * 8.)] : thin[int((d - 1.) / band * 4.)]];
      }
      o = vec4(c, 1);
    }`,
  // 마우스 커서는 스프라이트처럼 맨 위에 얹는다. 빔이 함께 그리므로 주사선과 잔상도 걸린다. scan의 그림은 화면을 바꿀 때 앞 화면으로 떠 두므로, 거기에 바로 그리지 않는다 (그리면 옛 자리의 커서가 앞 화면에 남아 둘로 보인다)
  sprite: HEAD + `uniform sampler2D src; uniform vec3 colors[16]; uniform vec2 mouse, ink; uniform float shape[48];
    void main() {
      ivec2 q = ivec2(u * dots), m = q - ivec2(mouse); vec3 c = texelFetch(src, q, 0).rgb;
      if (m.x >= 0 && m.y >= 0 && m.x < 12 && m.y < 16) { int bit = 5 - m.x / 2; if (((int(shape[m.y]) >> bit) & 1) == 1) c = colors[0]; else if (((int(shape[m.y + 16]) >> bit) & 1) == 1) c = colors[int(ink.x)]; else if (((int(shape[m.y + 32]) >> bit) & 1) == 1) c = colors[int(ink.y)]; }
      o = vec4(c, 1);
    }`,
  // 안테나선을 지나온 신호: 밝기는 조금, 색은 더 많이 옆으로 번지고, 밝은 곳은 늦게 도착한 전파가 오른쪽으로 이어지는 옅은 꼬리를 남긴다 (꼬리만큼 본래 빛에서 덜어 밝기는 그대로다)
  // 이 컴퓨터의 버릇도 넣는다: 여덟 점마다 서는 옅은 세로줄, 한 줄씩 번갈아 조금 다른 색의 짙기, 밝기가 갑자기 바뀌는 곳의 물든 무늬(점 크롤)와 울림
  signal: HEAD + `uniform sampler2D src; uniform float fx, seed;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      // 아날로그 케이블: 동기가 줄마다 조금씩 어긋나 좌우로 떨리고(가끔 한 줄은 더), 밝기에 옅은 잡음이 낀다
      float row = floor(u.y * dots.y), late = (hash(vec2(row, seed)) - .5) * .26 + step(.985, hash(vec2(row + 300., seed))) * .45;
      float x = u.x * dots.x + late * fx, w1 = 0., w2 = 0., l = 0., mean = 0.; vec2 k = vec2(0); int y = int(u.y * dots.y);
      for (int i = -4; i <= 4; i++) {
        int q = int(floor(x)) + i; float d = float(q) + .5 - x; vec3 c = texelFetch(src, ivec2(clamp(q, 0, int(dots.x) - 1), y), 0).rgb;
        float v = dot(c, vec3(.299, .587, .114)), a = exp(-d * d / .34), b = exp(-d * d / 2.2); l += v * a; w1 += a; k += vec2(c.r - v, c.b - v) * b; mean += v * b; w2 += b;
      }
      l = l / w1 + ((hash(gl_FragCoord.xy + seed * 17.) - .5) * .034 + (hash(vec2(row + 700., seed)) - .5) * .012) * fx; k /= w2;
      float edge = l - mean / w2; l += (edge * .13 + (step(6.5, mod(x, 8.)) - .19) * .011) * fx; // 울림: 가장자리 바로 옆이 반대로 조금 패인다
      k = (k * (1. + (mod(row, 2.) - .5) * .09) + vec2(1, -.8) * edge * .1 * sin(x * 1.77 + row * 3.14159 + seed * 1.57));
      if (fx > .5) { float at2 = hash(vec2(row, seed + 40.)); l += step(.9994, hash(vec2(row + 90., seed))) * smoothstep(9., 0., abs(x - at2 * dots.x)) * .3; } // 아주 가끔 튀는 전파 잡음
      vec3 c = pow(clamp(vec3(l + k.x, l - (.299 * k.x + .114 * k.y) / .587, l + k.y), 0., 1.), vec3(2.2));
      if (fx < .5) c = pow(texelFetch(src, ivec2(u * dots), 0).rgb, vec3(2.2));
      else {
        vec3 tail = vec3(0); float all = 0.;
        for (int i = 0; i < 18; i++) { int q = int(floor(x)) - i; float d = x - float(q) - .5, w = smoothstep(-.5, 1.5, d) * exp(-d / 5.) * smoothstep(17.5, 12., d); vec3 g = texelFetch(src, ivec2(max(q, 0), y), 0).rgb; tail += g * g * w; all += w; }
        c = mix(c, tail / all, .065);
      }
      o = vec4(c, 1);
    }`,
  blur: HEAD + 'uniform sampler2D src; uniform vec2 dir; void main() { vec3 s = vec3(0); float w = 0.; for (int i = -5; i <= 5; i++) { float a = exp(-float(i * i) / 11.); s += texture(src, u + dir * float(i)).rgb * a; w += a; } o = vec4(s / w, 1); }',
  // 화면의 평균 밝기를 천천히 따라간다 (전원부의 콘덴서). ease: 이번에 따라갈 만큼
  weigh: HEAD + 'uniform sampler2D src, old; uniform float ease; void main() { vec3 s = vec3(0); for (int i = 0; i < 64; i++) s += texture(src, (vec2(i & 7, i >> 3) + .5) / 8.).rgb; o = vec4(vec3(mix(texelFetch(old, ivec2(0), 0).r, dot(s / 64., vec3(.3, .59, .11)), ease)), 1); }',
  // 브라운관. view: 창의 크기(화소), scr: 화면이 놓인 네모, curve: 유리가 휜 정도, fx: 0이면 번짐도 휨도 없는 또렷한 점, power: 전원을 켜고 끌 때 세로로 펴진 정도, 가로로 펴진 정도, 밝기. shake: 켠 직후 자리를 잡느라 그림이 출렁이는 세기와 때.
  // hum: 전원 간섭 띠의 자리. 화면(59.94Hz)과 전기(60Hz)의 주파수가 조금 달라 넓고 옅은 띠가 17초에 한 번 천천히 올라간다. 0 아래면 없다
  // 전자빔이 형광체에 그린 빛. 앞 장면의 빛이 아주 잠깐 남는다(old, stay: 지난 장면 수). 잔상은 형광체에서 생기므로 신호가 아니라 빔과 무늬까지 그린 여기에 넣는다. 밝을수록 조금 더 남고, 붉은 형광이 가장 늦게 꺼진다.
  // 둘 가운데 밝은 쪽을 고르지 않고 섞는다: 고르면 글이 움직일 때 옛 글과 새 글이 함께 켜져 화면 전체가 밝아진다. 남는 정도도 둘 중 밝은 쪽으로 정해, 켜질 때와 꺼질 때가 같게 한다 (그래야 빛의 양이 그대로다).
  // org: 이 그림의 왼쪽 위가 놓인 화소. 밝은 빛도 8비트에 담기게 제곱근의 절반으로 적는다
  glow: HEAD + BENT + `uniform sampler2D sig, old; uniform vec2 org; uniform float stay, warm, off;
    float soft; // 가운데에서 멀수록 빔이 비스듬히 닿아 초점이 흐려진다
    // 한 줄마다 전자빔이 지나간 자취. 밝을수록 빔이 굵다. px: 화소 하나가 몇 줄인지 (화소가 성기면 그만큼 뭉개 무늬가 지지 않게)
    vec3 beam(vec2 q, float px) {
      float y = q.y * dots.y - .5, b = floor(y); vec3 s = vec3(0);
      for (float i = -1.; i <= 2.; i++) { float yy = (b + i + .5) / dots.y, e = soft * .55 / dots.x; vec3 c = (texture(sig, vec2(q.x - e, yy)).rgb + texture(sig, vec2(q.x + e, yy)).rgb) * .5; float d = y - b - i; vec3 w = mix(vec3(.3), vec3(.42), sqrt(c)); w = sqrt(w * w + px * px * .14 + soft * soft * .035); s += c * exp(-d * d / (2. * w * w)) / (w * 2.5066); }
      return s;
    }
    // 훑는 넓이가 좁아졌을 때. 빔의 점은 작아지지 않으므로 좁아진 만큼 여러 줄과 여러 점이 한자리에 겹치고, 겹친 만큼 밝다. 전압이 떨어지면 점은 오히려 퍼진다
    vec3 crowd(vec2 q) {
      float fat = 1. + 1.6 * (1. - min(scan.x, 1.)), sy = .38 * fat / scan.y, y = q.y * dots.y - .5, b = floor(y), leap = max(1., sy * .55), sx = .5 * fat / scan.x / dots.x; vec3 s = vec3(0);
      for (int i = -4; i <= 4; i++) {
        float n = b + float(i) * leap, d = y - n, yy = (n + .5) / dots.y, w = exp(-d * d / (2. * sy * sy)) * leap * step(abs(yy - .5), .5);
        for (int j = -2; j <= 2; j++) { float t = float(j) * .8, xx = q.x + t * sx; s += texture(sig, vec2(xx, yy)).rgb * w * exp(-t * t * .5) * step(abs(xx - .5), .5) * .3205; }
      }
      s /= .38 * fat * 2.5066 * scan.x; return s;
    }
    void main() {
      vec2 at = org + gl_FragCoord.xy, p, at1; float band, gain = bent(at, p, at1, band), line = scr.w / dots.y; vec3 s = vec3(0);
      if (gain > 0.) {
        // 세 색의 빔이 구석으로 갈수록 서로 조금 어긋난다(컨버전스). 구석마다 어긋나는 쪽이 다르다
        soft = min(dot(p, p) * .6, 1.2); float px = 1. / line; vec2 miss = vec2(.55 * p.x * dot(p, p) + .16 * p.y, .24 * p.y * p.x * p.x * sign(p.x + .2) + .1 * p.x * p.y) / dots * .55 + vec2(shake.x * .0022 * sin(at1.y * 4. + shake.y), 0);
        s = min(power.x, power.y) < .985 ? crowd(at1) : vec3(beam(at1 + miss, px).r, beam(at1, px).g, beam(at1 - miss, px).b);
        // 자기장에 물든 얼룩: 구석의 색이 아주 조금 치우친다. 켤 때는 자기를 지우는 코일(디가우스)이 돌아 무지개처럼 일렁이다 멎는다
        s *= 1. + .035 * vec3(p.x * p.y, -p.x * p.x * p.y, p.y * p.y * p.x) + .3 * shake.x * shake.x * dot(p, p) * cos(vec3(0, 2.1, 4.2) + p.x * 4. + shake.y * .5 + p.y * 3.);
        s *= vec3(1, 1. - .1 * warm, 1. - .22 * warm); // 덜 데워진 화면은 조금 붉다
        // 되돌아가는 빔: 켠 직후 밝기가 자리 잡기 전에만 비스듬한 줄로 옅게 비친다
        s += vec3(.5, .55, .7) * .035 * warm * step(abs(at1.x - .5), .5) * step(abs(at1.y - .5), .5) * smoothstep(.06, 0., abs(fract((at1.y - at1.x * .055) * 9.) - .5));
        // 형광체: 빨강, 초록, 파랑 띠가 번갈아 서고 한 칸씩 어긋난 틈이 있다. 한 벌의 폭은 늘 화소 셋의 배수라 띠 하나가 화면의 화소에 꼭 맞는다
        float pitch = 3. * max(1., floor(scr.z / 1700.)); vec2 m = at; m.y += mod(floor(m.x / pitch), 2.) * pitch;
        vec3 mask = mix(vec3(1), 1. + cos(6.28318 * (at.x / pitch - vec3(0, 1, 2) / 3. - .17)), .4); s *= mask * (1. - .15 * smoothstep(.7, 1., abs(fract(m.y / (pitch * 2.)) * 2. - 1.))) * gain;
        if (min(power.x, power.y) < .985) s /= 1. + max(s - 1., 0.) * .3; // 형광체가 낼 수 있는 밝기에는 끝이 있다: 아무리 모여도 하얗게 차오를 뿐이다
      }
      if (stay > 0.) { vec3 was = texelFetch(old, ivec2(gl_FragCoord.xy), 0).rgb * 2.; was *= was; float bright = clamp(dot(max(was, s), vec3(.3, .59, .11)), 0., 1.); s = mix(s, was, pow(mix(vec3(.16, .13, .12), vec3(.56, .52, .49), sqrt(bright)), vec3(stay * (1. - .8 * off)))); } // 전원을 끄면 잔광이 오래 남는다
      o = vec4(sqrt(s) * .5, 1);
    }`,
  tube: HEAD + BENT + CASE + `uniform sampler2D sig, lamp, near, back; uniform vec2 view, org; uniform float fx, seen; // back: 그려 둔 방과 케이스(stills), seen: 그것이 드러난 정도
    // 화면의 이 자리가 내는 빛. 전원을 켜고 끌 때 그림이 펴지고 접히는 것까지 따른다
    vec3 shine(sampler2D from, vec2 q) {
      vec2 k = max(power.yx, vec2(.004)), out1 = max(abs(q - .5) - k * .5, 0.); q = clamp(.5 + (q - .5) / k, 0., 1.);
      return texture(from, q).rgb * exp(-dot(out1, out1) * 30.) * power.z; // 빛의 양은 빔의 세기를 따른다: 한 줄로 모여도 방에 닿는 빛은 같다
    }
    void main() {
      vec2 at = u * view, c = scr.xy + scr.zw * .5, h = scr.zw * .5, p, at1; float band, gain = bent(at, p, at1, band);
      vec2 q = p * (1. + curve * p.yx * p.yx * vec2(1, 1.25)), g = (at - c) / scr.w, uv = q * .5 + .5;
      float line = scr.w / dots.y, r = fx * line * 11., d = box(q * h, h, r), lit = clamp(.5 - d, 0., 1.); vec3 col = vec3(0);
      if (lit > 0.) {
        vec3 s;
        if (fx > .5) {
          s = texelFetch(lamp, ivec2(floor(at) - org), 0).rgb * 2.; s = s * s * mix(.7, .93, night) + (shine(near, uv) * .1 + shine(far, uv) * .06) * mix(.1, 1., night) * gain / max(power.z, .001);
          s = s * (1. - .3 * pow(dot(p * p, p * p) * .5, 1.3)) + mix(vec3(.0115, .0137, .0124), vec3(.0011, .0013, .0015), night); vec3 pane = texelFetch(back, ivec2(at), 0).rgb; if (seen > 0.) s += pane * pane * seen * mix(1., mix(.26, 1., max(smoothstep(.12, .6, dot(s, vec3(.21, .72, .07))), smoothstep(.94, .96, max(abs(p.x), abs(p.y))))), clamp(power.z, 0., 1.)); // 가장자리는 조금 어둡다. 꺼진 유리는 초록빛이 도는 진회색이고, 그 위에 방이 비친다 (glare). 켜져 있을 때 글자처럼 어두운 점에는 덜 얹는다: 그래야 반사가 눈에 띄면서도 글자가 읽힌다
          vec3 inner1 = shine(near, .5 + (uv - .5) * .982); s += inner1 * inner1 * mix(.012, .035, night); // 두꺼운 유리의 안팎 면 사이에서 한 번 더 비친 빛
          s *= 1. - .035 * smoothstep(.0035, .001, abs(max(abs(at1.x - .5), abs(at1.y - .5)) - .4785)); // 오래 켜 둔 테두리가 눌어붙은 자국
          vec2 cell = floor(at / 9.), speck1 = vec2(hash(cell), hash(cell + 51.)); float dust = step(.985, hash(cell + 17.)) * smoothstep(1.3, .3, length(at - (cell + .2 + speck1 * .6) * 9.)); // 유리에 앉은 먼지: 화면의 빛을 받아 보인다
          s = mix(s, texture(far, at1).rgb * .7 + .006 * (1. - night), dust * .45);
          s *= mix(1., smoothstep(0., -r * .3, d), .7);
        } else s = texture(sig, (floor(at1 * dots) + .5) / dots).rgb * min(gain, 1.);
        col = s * lit;
      }
      float bw = edge(), t = box(at - c, h + bw, scr.z * .026); vec3 rim1 = vec3(0); if (lit < 1. && t < 1.5) { // 안쪽 면: 케이스와 같은 플라스틱이 유리까지 비탈져 내려간다. 위아래와 양옆의 네 면이 모서리에서 비스듬히 맞물린다. z가 보는 사람 쪽이다
        float k = clamp(d / max(d - t, 1.), 0., 1.), grain = hash(floor(at / 1.5)), z = bw * (.15 + .9 * k); vec2 e = abs(at - c) - h, s0 = sign(at - c), n = normalize(mix(vec2(0, s0.y), vec2(s0.x, 0), smoothstep(-.5, .5, (e.x - e.y) / bw))), side = vec2(-n.y, n.x); // n: 화면에서 바깥으로
        vec3 N = normalize(vec3(-n * .95 + (grain - .5) * .03, 1)), eye = normalize(vec3(-g * .5, 1)), room = normalize(vec3(-.42, -.62, .66)), dye = vec3(.735, .66, .52) * (.98 + .04 * hash(floor(at)));
        float fall = max(dot(N, room), 0.), gloss = pow(max(dot(N, normalize(room + eye)), 0.), 26.);
        // 화면의 빛: 가까운 화면 열두 곳을 하나하나 빛으로 보고 거리와 면의 각도대로 더한다
        vec3 light = vec3(0); vec2 foot = clamp(uv, .004, .996);
        for (int a = 0; a < 4; a++) for (int b = -1; b <= 1; b++) {
          float s1 = scr.w * vec4(.012, .04, .1, .21)[a], t1 = float(b) * s1 * .9; vec3 way = vec3(-n * (d + s1) + side * t1, -z); float far2 = dot(way, way); way /= sqrt(far2);
          light += shine(far, foot + (-n * s1 + side * t1) / scr.zw) * max(dot(N, way), 0.) * (.25 - way.z) * s1 * s1 / far2;
        }
        vec3 mirror = shine(near, foot - n * d * 1.15 / scr.zw) * pow(max(1. - k, 0.), 2.) * .05; // 매끈한 플라스틱에 비친 화면
        vec3 air = mix(vec3(.63, .6, .555), vec3(.0018, .0023, .0037), night) * seen; float gap = smoothstep(bw * .035, bw * .085, d); // 유리 둘레의 가는 틈은 검다
        rim1 = (dye * air * (.42 + .85 * fall) * mix(.6, 1., smoothstep(0., .5, k)) + air * gloss * .07 + fx * (light * dye * mix(.3, .95, night) + mirror)) * mix(.03, 1., gap);
      }
      if (lit < 1. && t > -1.5) { vec4 b = seen > 0. ? texelFetch(back, ivec2(at), 0) : vec4(0); b *= b * seen; vec2 foot = clamp(uv, .03, .97); rim1 = mix(rim1, b.rgb + fx * mix(.35, 1., night) * b.a * (shine(far, foot) * .3 + shine(far, .5 + (foot - .5) * .5) * .3), clamp(t + .5, 0., 1.)); } // 케이스와 방: 가까운 화면과 화면 전체의 빛이 함께 닿는다
      col += rim1 * (1. - lit);
      o = vec4(pow(max(col, 0.), vec3(1. / 2.2)) + (hash(at + 7.) + hash(at + 31.) - 1.) / 255., 1);
    }`,
};

/** 일꾼(js/warm.js)이 먼저 번역해 둘 셰이더들 */
export const shaders = () => ({ vertex: VERT, frags });
/** 켜기 전에 뒤에서 다 마쳐 둘 것 (js/app/theme.js가 부른다) */
export async function ready(work, idle) {
  const read = rehearse('c64'); await idle; const { canvas, gl } = paper(), linking = compile(gl, VERT, frags); linking.catch(() => {}); const stage = linking.then((prog) => compile(gl, VERT, stills).then((p) => { Object.assign(prog, p); })); stage.catch(() => {});
  const deep = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); // 빛을 16비트로 더할 수 있는지
  const prog = await linking; await read;
  return { canvas, gl, prog, deep, stage };
}

const FINE = 4; // 화면의 점 하나를 가로세로 몇 조각으로 받는지 (quant의 4와 같게)
const BORDER = 8, TOP = 24; // 테두리와 맨 위 줄 (c64.css의 --edge, --bar)

/** @param {{ made: any, options: any, lost: () => void, keep?: () => void }} how */
export const start = undoable(async ({ stop, undo }, { made: { canvas, gl, prog, deep, stage }, lost, keep }) => {
  const doc = document, root = doc.documentElement, $ = (id) => /** @type {any} */ (doc.getElementById(id)), PZ = /** @type {any} */ (window).PZ;
  const make = (cls) => { const e = doc.createElement('div'); e.className = cls; return e; };
  const at0 = scrollY, toast = $('toast');
  const on = (to, type, f, more = {}) => to.addEventListener(type, f, { signal: stop.signal, ...more });

  // ---------- 요소 옮기기 ----------
  // 문서 안의 차례는 그대로라 Tab 순서도 같다
  const tv = make('c64tv'), port = make('c64port'), roll = make('c64roll'), track = make('c64track'), thumb = make('c64thumb'), tall = make('c64tall'), low = make('c64low');
  tv.setAttribute('drawable', ''); track.setAttribute('aria-hidden', 'true'); track.append(thumb);
  const main = $('main'), foot = doc.querySelector('.foot'), all = [...doc.querySelectorAll('body > :is(.skip, .top, main, .foot, dialog, .shade, .toasts, #announce, #boardsay)')];
  const homes = all.map((el) => { const mark = doc.createComment(''); el.before(mark); return /** @type {[Element, Comment]} */ ([el, mark]); });
  const move = (to, el, before = null) => (to.moveBefore ? to.moveBefore(el, before) : to.insertBefore(el, before));
  // 내용은 접어 두었다가 옮긴 다음에 몇 개씩 펼친다: 한꺼번에 배치하면 멈칫한다
  const folds = /** @type {HTMLElement[]} */ ([...main.querySelectorAll('.cards > li, #menu > :not(.cards), #pad'), doc.querySelector('.top'), foot]).filter((el) => el.checkVisibility() && !el.contains(doc.activeElement));
  for (const el of folds) { el.style.containIntrinsicHeight = '64px'; el.style.contentVisibility = 'hidden'; }
  const unfold = (n) => { for (const el of folds.splice(0, n)) { el.style.contentVisibility = ''; el.style.containIntrinsicHeight = ''; } };
  undo.push(() => {
    const y = scrollY, up = toast.classList.contains('up'); PZ.lens = null; unfold(99); roll.style.transform = '';
    for (const [el, mark] of homes) { move(/** @type {any} */ (mark.parentNode), el, mark); mark.remove(); }
    toast.classList.remove('up'); toast.setAttribute('popover', 'manual'); if (up) toast.showPopover();
    for (const svg of /** @type {NodeListOf<SVGElement>} */ (doc.querySelectorAll('.board'))) svg.style?.removeProperty('--u');
    canvas.remove(); tall.remove(); low.remove(); root.classList.remove('c64', 'c64wide', 'c64mouse', 'c64steady'); root.style.removeProperty('--cols'); root.style.removeProperty('--rows');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); scrollTo(0, y); doc.dispatchEvent(new Event('pz-look'));
  });
  const wasOpen = toast.matches(':popover-open'); toast.removeAttribute('popover'); toast.classList.toggle('up', wasOpen);
  doc.body.prepend(canvas); canvas.append(tv); canvas.after(tall, low); port.append(roll);
  for (const el of all) { if (el === main) { tv.append(port); move(roll, el); move(roll, foot); } else if (el !== foot) move(tv, el); }
  await breath(); // 옮긴 것의 배치와 테마 모양 입히기를 다른 장면으로 나눈다 (theme.js처럼)
  tv.append(track); root.classList.add('c64');
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (tv.querySelectorAll('img[loading=lazy]'))) img.loading = 'eager'; // 캔버스 안의 그림은 화면에 들어와도 브라우저가 알지 못한다
  await breath();

  // ---------- 그래픽 ----------
  const SET = { [gl.FLOAT]: 'uniform1fv', [gl.FLOAT_VEC2]: 'uniform2fv', [gl.FLOAT_VEC3]: 'uniform3fv', [gl.FLOAT_VEC4]: 'uniform4fv' };
  const target = (near) => { // near: 점을 번지지 않게 읽는다
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, near ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { t, f: gl.createFramebuffer(), w: 0, h: 0, fine: !near && deep };
  };
  const room = (s, w, h) => {
    if (s.w === w && s.h === h) return;
    s.w = w; s.h = h; gl.bindTexture(gl.TEXTURE_2D, s.t); gl.texImage2D(gl.TEXTURE_2D, 0, s.fine ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, s.fine ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, s.t, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  };
  const pass = (name, to, values) => {
    const { p, at } = prog[name]; let unit = 0;
    gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : canvas.width, to ? to.h : canvas.height);
    for (const [k, v] of Object.entries({ dots: [cols, rows], up: to ? 1 : -1, ...values })) {
      const u = at[k]; if (!u) continue;
      if (u[1] === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.t); gl.uniform1i(u[0], unit++); } else gl[SET[u[1]]](u[0], [].concat(v));
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  let back = target(true), wall = target(true); // 그릴 때마다 맞바꾼다
  const src = target(true), lump = target(true), near1 = [target(), target()], far1 = [target(), target()];
  let now = target(true), was = target(true), frame = target(true), shown = target(true), lamp = target(true), old = target(true); const sig = target(); let load = target(true), load0 = target(true); lamp.fine = old.fine = load.fine = load0.fine = deep; room(load, 1, 1); room(load0, 1, 1);
  const night = matchMedia('(prefers-color-scheme: dark)'); let dusk = +night.matches, colors = [], labs = [], pairs = []; // dusk: 방의 불이 얼마나 꺼졌는지
  const dye = () => { const k = KITS[+night.matches]; colors = k.colors; labs = k.labs.flat(); pairs = k.pairs; }; dye();

  // ---------- 크기와 자리 ----------
  const media = (q) => matchMedia(q), calm = media('(prefers-reduced-motion: reduce)'), sharp = media('(prefers-contrast: more)'), palm = media(PALM); // palm: 휴대폰과 태블릿
  let cols = 384, rows = 272, dpr = 1, wide = 0, high = 0, full = 0, z = 1, home = [0, 0], shift = [0, 0], curve = 0, frameWide = 0, bulk = [0, 0, 0], rolled = 0, end = 0, steady = false, stale = true, filled = false;
  /** 창의 자리가 비추는 화면의 점. 셰이더의 tube가 유리를 휜 것과 같은 식 */
  const pointAt = (x, y) => {
    const hx = cols * z / 2, hy = rows * z / 2, px = (x - home[0] - hx) / hx, py = (y - home[1] - hy) / hy;
    return [(px * (1 + curve * py * py) * .5 + .5) * cols, (py * (1 + curve * px * px * 1.25) * .5 + .5) * rows];
  };
  /** 마우스가 가리키는 점. 틀 위에 있으면 가장 가까운 가장자리에 멈춘다 */
  const spot = (x, y) => { const [a, b] = pointAt(x, y); return [clamp(a, 0, cols - 2), clamp(b, 0, rows - 2)]; };
  /** 누르는 자리를 그림에 맞춘다. 유리가 휘어 한 번에 다 맞출 수 없으므로 마우스가 있는 곳을 맞춘다 */
  const aim = (x, y, force = false) => {
    const [a, b] = spot(x, y), to = x < 0 ? home : [x - a * z, y - b * z];
    if (!force && Math.abs(to[0] - shift[0]) + Math.abs(to[1] - shift[1]) < .25) return;
    shift = to; canvas.updateElementGeometry(tv, { canvasTransform: new DOMMatrix([z, 0, 0, z, shift[0], shift[1]]) });
  };
  const barNow = () => (root.classList.contains('playing') ? 0 : TOP);
  const place = () => { // 굴리기: 한 점씩 움직인다
    const seen = rows - 2 * BORDER - barNow(), all1 = roll.offsetHeight, most = Math.max(0, all1 - seen), y = clamp(Math.round(scrollY / z), 0, most), h = (most ? most * z + (steady ? high : full) : high) + 'px'; // 주소창이 접힌 채면 끝까지 굴러가게 접혔을 때의 높이를 더한다. 굴릴 것이 없으면 주소창이 움직이지 않게 꼭 맞춘다
    if (tall.style.height !== h) tall.style.height = h;
    const t = y ? `translateY(${-y}px)` : ''; if (roll.style.transform !== t) roll.style.transform = t;
    rolled = y; end = most * z; track.hidden = !most;
    if (most) { const len = Math.max(16, Math.round(seen * seen / all1)); thumb.style.height = len + 'px'; thumb.style.transform = `translateY(${Math.round((seen - len) * y / most)}px)`; }
  };
  let real = /** @type {null | number[]} */ (null); // 브라우저가 알려 준, 캔버스가 놓인 화면의 진짜 화소 수
  // 휴대폰은 굴릴 때 주소창이 접히고 펴지며 창의 높이가 바뀐다. 그때마다 점의 수를 다시 정하면 화면이 통째로 바뀌므로, 화면은 주소창이 있을 때의 높이(low: 100svh)로 정하고 캔버스는 접혔을 때의 높이(100lvh)로 둔다. 접히면 케이스의 아래쪽이 더 보일 뿐이다
  // 켜진 뒤로는 손가락으로 굴리는 것을 직접 셈하므로 막대가 접히지 않는다(theme.js의 fingers). steady: 휴대폰이나 태블릿이고, 막대가 다 나와 있고 확대하지 않아 직접 굴려도 되는지. 접힌 채 켰으면 브라우저가 굴리게 두어, 내리면 막대가 다시 나온다
  const size = () => {
    // 캔버스의 화소를 화면의 화소와 꼭 맞춘다: 1화소라도 다르면 브라우저가 그림을 늘여 형광체의 무늬가 어긋난다. 배율이 3을 넘으면 꼭 반으로 줄여 그린다
    const D = devicePixelRatio || 1, part = D > 3 ? 2 : 1, d = D / part, w = root.clientWidth, h = low.offsetHeight, tallest = Math.max(h, canvas.offsetHeight), [W, H] = [w, tallest].map((v, i) => Math.ceil((real && Math.abs(real[i] - v * D) <= D + 1 ? real[i] : Math.round(v * D)) / part));
    if (d !== dpr || w !== wide || h !== high || W !== canvas.width || H !== canvas.height) {
      dpr = d; wide = w; high = h; full = tallest; const land = w > h * .78, short = Math.min(w, h) < 520;
      // 눕힌 화면은 진짜 크기 그대로, 세운 화면은 같은 크기의 점으로 아래까지 채운다. 가장 긴 퍼즐(목표 수가 다섯인 셈 길 찾기)이 굴리지 않고 들어가는 528점보다 낮아지면 옆으로 점을 늘린다. 둘레에는 케이스가 보일 만큼 남긴다
      frameWide = land ? (short ? 8 : h * .075) : Math.max(7, w * .022); const whole = land && !short; // whole: 모니터가 통째로 보인다
      if (land) { cols = 384; rows = 272; z = Math.min((w - 2 * frameWide) / cols, (h - 2 * frameWide) / rows); } else { cols = clamp(Math.ceil(528 * (w - 2 * frameWide) / (h - 2 * frameWide) / 8) * 8, 272, 416); z = (w - 2 * frameWide) / cols; rows = clamp(Math.floor((h - 2 * frameWide) / z / 8) * 8, 304, 640); z = Math.min(z, (h - 2 * frameWide) / rows); }
      if (whole) z = Math.min(h * 1.04, w / 1.29) / cols; const wide1 = cols * z, spare = h - wide1 * 1.01; // 케이스는 화면 폭의 1.28배 × 1.01배
      home = [(w - wide1) / 2, whole ? spare * (spare > 0 ? .4 : .6) + wide1 * .119 : (h - rows * z) / 2]; bulk = whole ? [.1, .08, .144] : [.055, land ? .02 : .055, .085]; canvas.width = W; canvas.height = H;
      root.classList.toggle('c64wide', land); root.style.setProperty('--cols', cols + 'px'); root.style.setProperty('--rows', rows + 'px');
      room(src, cols * FINE, rows * FINE);
      for (const s of [now, was, frame, shown]) room(s, cols, rows);
      room(sig, cols * 4, rows);
      for (const s of [lamp, old]) room(s, Math.ceil(cols * z * d) + 1, Math.ceil(rows * z * d) + 1);
      for (const s of near1) room(s, cols >> 1, rows >> 1);
      for (const s of far1) room(s, cols >> 3, rows >> 3);
      trans = null; filled = false; stale = true; look(); aim(-1, -1, true);
      painted = -1; due = 0; turn = true; canvas.requestPaint(); // 크기를 적으면 캔버스가 비워진다. 차례를 기다리지 않고 이 장면에 바로 그린다
    }
    steady = palm.matches && innerHeight <= h + 2 && (visualViewport?.scale || 1) < 1.01; root.classList.toggle('c64steady', steady);
    place(); wake();
  };
  const look = () => { curve = sharp.matches ? 0 : cols > rows ? .03 : .014; };

  // ---------- 바뀜 ----------
  let trans = /** @type {null | { t: number, ms: number, way: number, band: number, area: number[], begun: boolean }} */ (null), used = 0, gap = 1, seed = 1, raf = 0, clock = 0, draws = 0, last = 0, due = 0, turn = false, painted = -1, roomed = false, dawn = 0; // roomed: 방과 케이스의 셰이더가 준비됐다, dawn: 그것이 드러난 정도
  // 전원. [높이, 폭, 빔의 세기]. 켤 때는 가운데 한 줄에 모인 빔이 위아래로 벌어지고, 끌 때는 줄로 모였다가 점이 되어 사그라든다. 밝기는 따로 정하지 않는다: 빔의 세기는 그대로인데 훑는 넓이가 달라져 밝아지고 어두워진다. 켜라고 할 때까지는 꺼진 화면이다
  let lit = 0, pull = /** @type {null | { t: number, ms: number, on: boolean, done: () => void }} */ (null);
  const powerNow = () => {
    if (!pull) return [lit, lit, lit]; const t = pull.t;
    return pull.on ? [smooth(.2, .8, t) ** 1.6 + .06 * Math.sin(Math.PI * smooth(.62, 1, t)), smooth(0, .34, t), smooth(0, .3, t) * lerp(.55, 1, smooth(.3, 1, t))] // 넓어지며 조금 넘쳤다가 제자리로
      : [(1 - smooth(.04, .46, t)) ** 1.5 + .05 * Math.sin(Math.PI * smooth(0, .16, t)), 1 - smooth(.3, .72, t), 1 - smooth(.58, 1, t)]; // 고압이 먼저 떨어져 살짝 부풀었다가 줄로, 점으로
  };
  // 켠 직후의 떨림: 편향 전류가 자리를 잡을 때까지 그림이 출렁이다 멎는다. 밝기는 깜박이지 않는다
  let settle = 0;
  const flip = (up) => new Promise((r) => { const done = () => { lit = +up; pull = null; r(undefined); wake(); }; if (calm.matches || doc.hidden) { done(); return; } pull = { t: 0, ms: up ? 760 : 680, on: up, done }; settle = up ? 1 : 0; clock = performance.now(); wake(); setTimeout(() => { if (pull && pull.done === done) done(); }, 1500); });
  /** 지금 화면을 떠 두고 새 화면을 한 줄씩 그려 간다. area를 주면 그 줄들만 */
  const begin = (ms, way, band, area = [0, rows]) => {
    if (!filled || trans || calm.matches) return;
    [was, frame] = [frame, was]; trans = { t: 0, ms, way, band, area, begun: false }; wake();
  };
  const wake = () => { stale = true; next(); };
  const next = () => { if (!raf && !stop.signal.aborted) raf = requestAnimationFrame(tick); };
  // 진짜 화면처럼 1초에 예순 번쯤만 그린다. 주사율이 높은 화면에서는 늘 같은 수의 장면마다 한 번이라(240Hz면 네 장면, 144Hz면 두 장면) 간격이 고르다. 시간만 보고 그리면 화면과 박자가 어긋나 움직임이 떨려 보인다
  const beats = [16.7];
  const onBeat = (t) => { // t: 이 장면의 때. beats: 지난 장면들의 간격 (놓친 장면에 끌려가지 않게 짧은 쪽을 본다)
    if (t - last < 40 && t > last) { beats.push(t - last); if (beats.length > 24) beats.shift(); } last = t;
    const one = [...beats].sort((a, b) => a - b)[beats.length >> 2]; if (t < due - one / 2) return false;
    due = t + one * Math.max(1, Math.floor(16.7 / one + .3)); return true;
  };
  const tick = (/** @type {number} */ t) => {
    raf = 0; if (stop.signal.aborted) return;
    if (!onBeat(t)) { next(); return; }
    const since = Math.max(0, t - clock), dt = Math.min(34, since); clock = t; gap = Math.min(250, since) / 16.7; turn = true; clearTimeout(resting); sliding = slide(t); place();
    if (trans && trans.begun) { trans.t += dt / trans.ms; if (trans.t >= 1) trans = null; }
    if (pull) { pull.t += dt / pull.ms; if (pull.t >= 1) pull.done(); }
    settle = Math.max(0, settle - dt / 1150);
    const goal = +night.matches; dusk = calm.matches ? goal : dusk < goal ? Math.min(goal, dusk + dt / 700) : Math.max(goal, dusk - dt / 700); if (roomed) dawn = calm.matches ? 1 : Math.min(1, dawn + dt / 900); // 방의 불이 켜지고 꺼진다
    if (alive()) { seed = seed % 97 + 1; moved = true; } // 잡음과 떨림은 그릴 때마다 바뀐다
    canvas.requestPaint();
    if (trans || pull || sliding || settle > 0 || dusk !== goal || roomed && dawn < 1) next(); else idle();
  };
  /** 화면이 저절로 살아 움직여도 되는지 */
  const alive = () => !calm.matches && !sharp.matches && !doc.hidden;

  let slide = /** @type {(t: number) => boolean} */ (() => false), sliding = false; // 손을 뗀 뒤의 미끄러짐 (theme.js의 fingers)

  // 멈춘 뒤에도 화면은 살아 있다: 잡음, 떨림, 전원 간섭 띠가 4초 동안은 그대로 움직이고, 그다음 2초에 걸쳐 1초에 다섯 번으로 느려진다 (PZ.calm과 같다)
  let resting = 0;
  const idle = () => { clearTimeout(resting); const still = performance.now() - used; if (stop.signal.aborted || !alive()) return; if (still < 4000) next(); else resting = window.setTimeout(next, lerp(10, 200, smooth(4000, 6000, still))); }; // 조작하는 동안에는 타이머가 아니라 화면의 장면을 센다: 타이머는 화면과 박자가 어긋나 움직임이 떨려 보인다
  on(doc, 'visibilitychange', idle);

  // ---------- 그리기 ----------
  let moved = false, mouse = [-99, -99], ink = [1, 15], drawn = () => {};
  const first = new Promise((r) => { drawn = () => r(0); });
  /** 브라우저가 그린 화면을 그림(src)으로 옮긴다 */
  const pour = () => {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tv, { sx: 0, sy: 0, swidth: cols, sheight: rows, width: cols * FINE, height: rows * FINE });
  };
  let last1 = false; // 방금 마지막 것을 펼쳤는지
  const draw = (e) => {
    if (!wide) return;
    if (folds.length) { const t = performance.now(); pour(); let n = 4; do { unfold(1); void roll.offsetHeight; } while (--n && folds.length && performance.now() - t < 16); last1 = true; wake(); return; }
    if (last1) { last1 = false; pour(); wake(); return; } // 마지막으로 펼친 것을 옮기는 일과 처음 그리는 일도 다른 장면에 // 다 펼칠 때까지는 덮개에 가려 보이지 않으므로 옮기기만 한다 (까닭은 theme.js의 draw에)
    const changed = !!(e.changedElements && e.changedElements.length), fx = sharp.matches ? 0 : 1;
    if (!turn) { stale = stale || changed; next(); return; } turn = false; // 판이 스스로 움직여 불렸으면 다음 차례에 함께 그린다
    const full = changed || stale || !filled || trans || moved; moved = false;
    if (changed || stale || !filled) {
      stale = false; pour();
      pass('quant', now, { src, colors, labs, pairs }); filled = true;
    }
    if (trans) trans.begun = true;
    if (full) {
    const ease = trans ? smooth(0, 1, trans.t) : 1;
    pass('scan', frame, { now, was, colors, t: ease, band: trans ? trans.band : 0, way: trans ? trans.way : 1, area: trans ? trans.area : [0, rows] });
    pass('sprite', shown, { src: frame, colors, mouse, ink, shape: MOUSE });
    pass('signal', sig, { src: shown, seed, fx });
    if (fx) {
      const both = (s, from, k) => { pass('blur', s[1], { src: from, dir: [k / s[0].w, 0] }); pass('blur', s[0], { src: s[1], dir: [0, k / s[0].h] }); };
      both(near1, sig, .7); both(far1, near1[0], 1);
    }
    }
    if (fx) { [load, load0] = [load0, load]; pass('weigh', load, { src: far1[0], old: load0, ease: calm.matches ? 1 : 1 - Math.exp(-gap * 16.7 / 110) }); }
    const scr = [...home, cols * z, rows * z].map((v) => v * dpr), glass = { sig, far: far1[0], load, scr, org: [Math.floor(scr[0]), Math.floor(scr[1])], curve, power: powerNow(), hum: fx && !calm.matches ? performance.now() / 16683 % 1 : -1, shake: [settle ** 2.2 * smooth(1, .8, settle), (1 - settle) * 52] };
    if (fx) { [lamp, old] = [old, lamp]; pass('glow', lamp, { ...glass, old, stay: alive() ? gap : 0, warm: smooth(0, 1, settle), off: +!!(pull && !pull.on) }); }
    const land = cols > rows, shape = { night: smooth(0, 1, dusk), wide: bulk[0] > .06 ? 1e4 : frameWide * dpr * (land ? .58 : 2), skin: bulk.map((v) => v * scr[2]) };
    if (roomed && painted !== dusk) {
      painted = dusk; const still = { ...shape, scr, many: [4, 5, 2], view: [canvas.width, canvas.height] }; for (const one of [back, wall, lump]) room(one, canvas.width, canvas.height);
      pass('office', back, still); pass('props', wall, { ...still, room1: back }); for (const [from, to, x, y] of [[wall, back, 1, 0], [back, wall, 0, 1]]) pass('haze', to, { ...still, room1: from, lens: [14, x, y] });
      pass('relief', lump, still); pass('hull', back, { ...still, room1: wall, high: lump }); pass('glare', wall, { ...still, room1: back }); [back, wall] = [wall, back];
      if (dusk === +night.matches) for (const one of [wall, lump]) room(one, 1, 1); // 다 그렸으면 놓아준다
    }
    pass('tube', null, { ...glass, lamp, near: near1[0], back, seen: smooth(0, 1, dawn), ...shape, view: [canvas.width, canvas.height], fx });
    draws++; drawn();
  };

  // ---------- 듣기 ----------
  const viewOf = () => (root.classList.contains('playing') ? 'play' : root.classList.contains('crediting') ? 'credits' : 'list');
  let view = viewOf(), hash = location.hash.slice(1);
  /** 이 요소가 놓인 줄 */
  const linesOf = (el) => { const q = el.getBoundingClientRect(); return [clamp(Math.floor((q.top - shift[1]) / z), 0, rows), clamp(Math.ceil((q.bottom - shift[1]) / z), 0, rows)]; };
  on(canvas, 'paint', draw);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'scroll']) on(window, type, () => { used = performance.now(); if (alive()) next(); }, { capture: true, passive: true });
  on(window, 'scroll', wake, { passive: true });
  on(window, 'resize', size); if (visualViewport) on(visualViewport, 'resize', size);
  // 화면을 바꾼 바로 뒤 (js/app/main.js). 들어갈 때는 위에서 아래로, 목록으로 돌아올 때는 아래에서 위로. 다음 스테이지는 가는 띠로 짧게
  on(doc, 'pz-view', () => {
    const to = viewOf(), at = location.hash.slice(1), [id, , n] = at.split('/'), [id0, , n0] = hash.split('/');
    if (to !== view) { trans = null; begin(480, to === 'list' ? -1 : 1, 24); } else if (to === 'play' && at !== hash) begin(300, id === id0 && +n < +n0 ? -1 : 1, 8);
    view = to; hash = at; place(); wake();
  });
  const seen = new MutationObserver((list) => {
    for (const m of list) {
      if (m.target === toast) { if (toast.classList.contains('up')) begin(140, 1, 4, linesOf(toast)); } else if (m.attributeName === 'open') begin(260, /** @type {any} */ (m.target).open ? 1 : -1, 8);
    }
    wake();
  });
  for (const el of tv.querySelectorAll('dialog')) seen.observe(el, { attributeFilter: ['open'] });
  seen.observe(toast, { attributeFilter: ['class'] });
  // 새 판이 다 놓여 빈 판을 걷을 때는 판이 놓인 줄만
  const board = $('board'), placed = new MutationObserver((list) => { if (!board.classList.contains('blank') && list.some((m) => /\bblank\b/.test(m.oldValue || ''))) begin(260, 1, 8, linesOf(board)); });
  placed.observe(board, { attributeFilter: ['class'], attributeOldValue: true });
  // 커서는 언제나 화면 안에 그린다. 손가락과 펜으로 만질 때와 마우스가 창을 떠났을 때만 그리지 않는다. 누를 수 있는 것 위에서는 색이 노랗게 바뀐다
  const point = (e) => {
    const on1 = !!e && e.pointerType === 'mouse', to = on1 ? spot(e.clientX, e.clientY).map(Math.floor) : [-99, -99];
    const over = on1 && e.target instanceof Element ? e.target.closest('a, button, summary, .c64track') : null, hot = !!over && !over.matches(':disabled');
    if (e) root.classList.toggle('c64mouse', on1);
    if (to[0] === mouse[0] && to[1] === mouse[1] && hot === (ink[0] === 7)) return;
    mouse = to; ink = hot ? [7, 8] : [1, 15]; moved = true; next();
  };
  for (const type of ['pointerdown', 'pointermove']) on(window, type, (e) => { aim(e.clientX, e.clientY); point(e); }, { capture: true, passive: true });
  on(root, 'pointerleave', () => { aim(-1, -1); point(null); });
  on(palm, 'change', size);
  stage.then(() => { if (!stop.signal.aborted) { roomed = true; wake(); } }, (e) => console.error(e)); // 번역하지 못하면 불 꺼진 채로 둔다
  on(night, 'change', () => { begin(480, 1, 24); dye(); wake(); }); // 새 색도 주사선이 한 줄씩 그려 간다
  for (const m of [calm, sharp]) on(m, 'change', () => { look(); aim(-1, -1, true); wake(); });
  // 굴림 막대 끌기
  let held = /** @type {any} */ (null);
  on(track, 'pointerdown', (e) => { const k = roll.offsetHeight / port.offsetHeight, q = thumb.getBoundingClientRect(); if (e.clientY < q.top || e.clientY > q.bottom) scrollBy(0, (e.clientY - q.top - q.height / 2) * k); held = { y: scrollY, at: e.clientY, k }; e.preventDefault(); });
  on(window, 'pointermove', (e) => { if (held) scrollTo(0, held.y + (e.clientY - held.at) * held.k); }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { held = null; }, { capture: true });
  // 손가락으로 굴리기. 판과 창은 저마다의 끌기와 굴리기를 쓴다
  slide = fingers({ on, end: () => end, next, free: (e) => steady && canvas.contains(/** @type {Element} */ (e.target)) && !/** @type {Element} */ (e.target).closest('.board, .c64track, dialog, .shade') && !tv.querySelector('dialog[open]') });
  // 캔버스 안의 요소로 초점이 가도 브라우저가 화면을 굴려 주지 않는다
  on(roll, 'focusin', (e) => {
    if (!e.target.matches(':focus-visible')) return;
    const q = e.target.getBoundingClientRect(), r = port.getBoundingClientRect(), gap = 8 * z;
    if (q.top < r.top + gap || q.height > r.height - 2 * gap) scrollBy(0, q.top - r.top - gap); else if (q.bottom > r.bottom - gap) scrollBy(0, q.bottom - r.bottom + gap);
  });
  on(canvas, 'webglcontextlost', () => lost());
  let later = 0;
  const sized = new ResizeObserver(() => { later = later || requestAnimationFrame(() => { later = 0; if (!stop.signal.aborted) size(); }); });
  for (const el of [roll, root]) sized.observe(el);
  const fitted = new ResizeObserver(([e]) => { const q = e.devicePixelContentBoxSize[0]; real = [q.inlineSize, q.blockSize]; size(); }); fitted.observe(canvas, { box: 'device-pixel-content-box' });
  undo.push(() => { seen.disconnect(); placed.disconnect(); sized.disconnect(); fitted.disconnect(); cancelAnimationFrame(raf); clearTimeout(resting); cancelAnimationFrame(later); });

  // ---------- 켜기 ----------
  PZ.lens = {
    box: (el) => { const q = el.getBoundingClientRect(); return { left: (q.left - shift[0]) / z, top: (q.top - shift[1]) / z + rolled, width: q.width / z }; },
    half: (el) => { const n = [...(el.textContent || '')], tiny = el.matches('.nclue, .kclue, .tpclue.small, .sval') && n.every((c) => c >= '0' && c <= '9'); return tiny ? [n.length % 2 / 2, .5] : [0, 0]; }, // 작은 숫자는 폭 5점(틈까지), 높이 7점
    fit: (svg, s) => svg.style.setProperty('--u', (1 / s).toFixed(5) + 'px'),
  };
  size(); await breath();
  doc.dispatchEvent(new Event('pz-look')); clock = performance.now(); wake();
  doc.fonts.ready.then(() => { if (!stop.signal.aborted) wake(); });
  await Promise.race([first, new Promise((r) => setTimeout(r, doc.hidden ? 0 : 1200))]);
  unfold(99); place(); if (keep) keep(); else if (Math.abs(scrollY - at0) > 1) scrollTo(0, at0);
  size();

  return { set: () => {}, draws: () => draws, open: () => flip(true), close: () => flip(false) };
});
