// 코모도어 64 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js).
// 다른 테마처럼 막대와 단추를 캔버스 위에 띄우지 않는다. 화면 전체(막대, 판, 창, 알림)를 이 컴퓨터의 진짜 화면 크기인
// 384×272 한 장에 배치하고(세로로 긴 화면은 모니터를 세운 것처럼 폭이 272), 열여섯 색으로 줄인 다음, 그 신호를 브라운관에 비춘다:
//   요소 → src → quant(16색) → scan(화면 바꾸기) → signal(가로 번짐, 형광의 잔상) → blur(유리 속에 번지는 빛) → tube(전자빔, 형광체, 휜 유리, 케이스)
// 진짜 요소는 그대로 있고 누르는 자리만 그림에 맞춘다(updateElementGeometry). 그래서 키보드와 화면 읽기 프로그램은 기본 화면과 같다.
// 가만히 있으면 전원 간섭 띠(hum)만 1초에 다섯 번, 마지막 단계만 다시 그린다. 화면 전체가 깜박이는 것은 없다: 빛에 민감한 사람에게도 안전하다.
// 움직임을 줄이는 설정에서는 띠, 잔상, 떨림, 화면 바꾸기가 모두 없고, 대비를 높이는 설정에서는 휨과 번짐 없이 또렷한 점만 그린다
import { breath, clamp, compile, lerp, paper, rehearse, smooth } from './theme.js';

/** 이 컴퓨터의 열여섯 색 */
const PALETTE = ['000000', 'ffffff', '813338', '75cec8', '8e3c97', '56ac4d', '2e2c9b', 'edf171', '8e5029', '553800', 'c46c71', '4a4a4a', '7b7b7b', 'a9ff9f', '706deb', 'b2b2b2'].map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
/** 밝기가 비슷한 두 색은 한 점씩 엇갈려 놓으면 텔레비전에서 섞여 새 색으로 보인다 (그 시절 화가들이 쓰던 방법) */
const PAIRS = [[6, 9], [11, 2], [8, 4], [12, 14], [5, 10], [3, 15], [7, 13], [10, 15], [14, 15], [14, 3], [10, 7], [3, 1]];
const lab = (c) => {
  const [r, g, b] = c.map((v) => v ** 2.2), l = Math.cbrt(.4122 * r + .5363 * g + .0514 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
};
const SHOWN = [...PALETTE, ...PAIRS.map(([a, b]) => PALETTE[a].map((v, i) => ((v ** 2.2 + PALETTE[b][i] ** 2.2) / 2) ** (1 / 2.2)))], LABS = SHOWN.map(lab);
/** 이 색이 화면에서 무슨 색이 되는지. 셰이더의 quant와 같다 (tests/contrast.js가 쓴다) @param {number[]} rgb 0~255 */
export const shown = (rgb) => {
  const c = lab(rgb.slice(0, 3).map((v) => v / 255)), far = LABS.map((l, i) => (l[0] - c[0]) ** 2 + 1.69 * ((l[1] - c[1]) ** 2 + (l[2] - c[2]) ** 2) + (i > 15 ? .0008 : 0));
  return SHOWN[far.indexOf(Math.min(...far))].map((v) => v * 255);
};

/** 마우스 커서: 그 컴퓨터의 여러 색 스프라이트처럼 가로가 두 배인 굵은 점과 세 가지 색으로 그린다. #은 검은 테, o는 속, s는 그늘 */
const MOUSE = (() => { const lines = '# ## #o# #o# #oo# #oo# #oos# #oos# #ooos# #ooos# #oos## #o#o# ##.oo# #..#o# ...#os# ....##'.split(' '); return ['#', 'o', 's'].flatMap((c) => lines.map((l) => [...l.padEnd(6, '.')].reduce((n, x) => n * 2 + +(x === c), 0))); })();

const VERT = `#version 300 es
uniform float up; out vec2 u; // u: 왼쪽 위가 0, 오른쪽 아래가 1. 텍스처의 첫 줄이 화면의 맨 위다
void main() { u = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(u.x * 2. - 1., (u.y * 2. - 1.) * up, 0, 1); }`;
const HEAD = '#version 300 es\nprecision highp float; in vec2 u; out vec4 o; uniform vec2 dots;\n';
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
  scan: HEAD + `uniform sampler2D now, was; uniform vec3 colors[16]; uniform vec2 area, mouse, ink; uniform float t, band, way, shape[48];
    void main() {
      ivec2 q = ivec2(u * dots); float y = float(q.y), all = area.y - area.x + band, d = way > 0. ? area.x + floor(t * all) - y : y - (area.y - 1. - floor(t * all)); // d: 빔이 지나간 줄 수
      vec3 c = d > 0. || y < area.x || y >= area.y ? texelFetch(now, q, 0).rgb : texelFetch(was, q, 0).rgb;
      if (t < 1. && y >= area.x && y < area.y && d > 0. && d <= band) {
        const int ramp[8] = int[8](6, 4, 14, 3, 1, 3, 14, 6); const int thin[4] = int[4](14, 3, 1, 14);
        c = colors[band > 8. ? ramp[int((d - 1.) / band * 8.)] : thin[int((d - 1.) / band * 4.)]];
      }
      ivec2 m = q - ivec2(mouse); // 마우스 커서는 스프라이트처럼 맨 위에 얹는다. 신호에 섞이므로 주사선과 잔상도 함께 걸린다
      if (m.x >= 0 && m.y >= 0 && m.x < 12 && m.y < 16) { int bit = 5 - m.x / 2; if (((int(shape[m.y]) >> bit) & 1) == 1) c = colors[0]; else if (((int(shape[m.y + 16]) >> bit) & 1) == 1) c = colors[int(ink.x)]; else if (((int(shape[m.y + 32]) >> bit) & 1) == 1) c = colors[int(ink.y)]; }
      o = vec4(c, 1);
    }`,
  // 안테나선을 지나온 신호: 밝기는 조금, 색은 더 많이 옆으로 번지고, 밝은 곳은 반사된 전파가 몇 점 오른쪽에 옅게 한 번 더 비친다.
  // 앞 장면의 형광이 잠깐 남는다(last, stay: 지난 장면 수). 밝을수록 오래 남고, 어두워지면서 점점 빨리 사라진다. 붉은 형광이 가장 늦게 꺼진다
  signal: HEAD + `uniform sampler2D src, last; uniform float stay, fx, seed;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      // 아날로그 케이블: 동기가 줄마다 조금씩 어긋나 좌우로 떨리고(가끔 한 줄은 더), 밝기에 옅은 잡음이 낀다
      float row = floor(u.y * dots.y), late = (hash(vec2(row, seed)) - .5) * .26 + step(.985, hash(vec2(row + 300., seed))) * .45;
      float x = u.x * dots.x + late * fx, w1 = 0., w2 = 0., l = 0.; vec2 k = vec2(0); int y = int(u.y * dots.y);
      for (int i = -4; i <= 4; i++) {
        int q = int(floor(x)) + i; float d = float(q) + .5 - x; vec3 c = texelFetch(src, ivec2(clamp(q, 0, int(dots.x) - 1), y), 0).rgb;
        float v = dot(c, vec3(.299, .587, .114)), a = exp(-d * d / .34), b = exp(-d * d / 2.2); l += v * a; w1 += a; k += vec2(c.r - v, c.b - v) * b; w2 += b;
      }
      l = l / w1 + ((hash(gl_FragCoord.xy + seed * 17.) - .5) * .034 + (hash(vec2(row + 700., seed)) - .5) * .012) * fx; k /= w2; vec3 c = pow(clamp(vec3(l + k.x, l - (.299 * k.x + .114 * k.y) / .587, l + k.y), 0., 1.), vec3(2.2));
      if (fx < .5) c = pow(texelFetch(src, ivec2(u * dots), 0).rgb, vec3(2.2));
      else { vec3 g = pow(texelFetch(src, ivec2(max(int(x) - 5, 0), y), 0).rgb, vec3(2.2)); c += g * dot(g, vec3(.3, .59, .11)) * .016; }
      vec3 old = texture(last, u).rgb; float bright = clamp(dot(old, vec3(.3, .59, .11)), 0., 1.);
      o = vec4(max(c, stay > 0. ? old * pow(mix(vec3(.42, .38, .36), vec3(.9, .885, .87), sqrt(bright)), vec3(stay)) : vec3(0)), 1);
    }`,
  blur: HEAD + 'uniform sampler2D src; uniform vec2 dir; void main() { vec3 s = vec3(0); float w = 0.; for (int i = -5; i <= 5; i++) { float a = exp(-float(i * i) / 11.); s += texture(src, u + dir * float(i)).rgb * a; w += a; } o = vec4(s / w, 1); }',
  // 브라운관. view: 창의 크기(화소), scr: 화면이 놓인 네모, curve: 유리가 휜 정도, fx: 0이면 번짐도 휨도 없는 또렷한 점, power: 전원을 켜고 끌 때 세로로 펴진 정도, 가로로 펴진 정도, 밝기. shake: 켠 직후 자리를 잡느라 그림이 출렁이는 세기와 때.
  // hum: 전원 간섭 띠의 자리. 화면(59.94Hz)과 전기(60Hz)의 주파수가 조금 달라 넓고 옅은 띠가 17초에 한 번 천천히 올라간다. 0 아래면 없다
  tube: HEAD + `uniform sampler2D sig, near, far; uniform vec2 view; uniform vec4 scr; uniform vec3 power; uniform vec2 shake; uniform float hum; uniform float curve, fx, wide;
    float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    // 한 줄마다 전자빔이 지나간 자취. 밝을수록 빔이 굵다. px: 화소 하나가 몇 줄인지 (화소가 성기면 그만큼 뭉개 무늬가 지지 않게)
    vec3 beam(vec2 q, float px) {
      float y = q.y * dots.y - .5, b = floor(y); vec3 s = vec3(0);
      for (float i = -1.; i <= 2.; i++) { vec3 c = texture(sig, vec2(q.x, (b + i + .5) / dots.y)).rgb; float d = y - b - i; vec3 w = mix(vec3(.3), vec3(.42), sqrt(c)); w = sqrt(w * w + px * px * .14); s += c * exp(-d * d / (2. * w * w)) / (w * 2.5066); }
      return s;
    }
    // 화면의 이 자리가 내는 빛. 전원을 켜고 끌 때 그림이 펴지고 접히는 것까지 따른다
    vec3 shine(sampler2D from, vec2 q) { q = .5 + (q - .5) / max(power.yx, vec2(.012, .008)); return texture(from, q).rgb * step(abs(q.x - .5), .5) * step(abs(q.y - .5), .5) * min(power.z, 2.); }
    void main() {
      vec2 at = u * view, c = scr.xy + scr.zw * .5, h = scr.zw * .5, p = (at - c) / h, q = p * (1. + curve * p.yx * p.yx * vec2(1, 1.25)), g = (at - c) / scr.w;
      float line = scr.w / dots.y, r = fx * line * 11., d = box(q * h, h, r), lit = clamp(.5 - d, 0., 1.); vec2 uv = q * .5 + .5; vec3 col = vec3(0);
      vec2 at1 = .5 + (uv - .5) / max(power.yx * (1. + shake.x * vec2(.02, .035) * sin(shake.y * vec2(.8, 1.1) + vec2(1, 0))), vec2(.012, .008));
      at1.x += shake.x * (.011 * sin(at1.y * 7. - shake.y * 1.3) + .0035 * sin(at1.y * 31. + shake.y * 2.1)); at1.y += shake.x * .008 * sin(shake.y * 1.6);
      float band = 0.; if (hum >= 0.) { float a = fract(uv.y + hum) - .5; band = exp(-a * a * 42.); at1.x += band * .0009; } float on1 = step(abs(at1.x - .5), .5) * step(abs(at1.y - .5), .5);
      if (lit > 0.) {
        vec3 s;
        if (fx > .5) {
          float off = .0005 * dot(p, p) * p.x + shake.x * .0022 * sin(at1.y * 4. + shake.y), px = 1. / line; s = vec3(beam(at1 + vec2(off, 0), px).r, beam(at1, px).g, beam(at1 - vec2(off, 0), px).b);
          // 형광체: 빨강, 초록, 파랑 띠가 번갈아 서고 한 칸씩 어긋난 틈이 있다. 한 벌의 폭은 화소 셋 아래로 줄이지 않는다
          float pitch = max(3., floor(scr.z / 560.)); vec2 m = at; m.y += mod(floor(m.x / pitch), 2.) * pitch;
          vec3 mask = mix(vec3(1), 1. + cos(6.28318 * (at.x / pitch - vec3(0, 1, 2) / 3. - .17)), .4); s *= mask * (1. - .15 * smoothstep(.7, 1., abs(fract(m.y / (pitch * 2.)) * 2. - 1.)));
          s = s * .93 + texture(near, at1).rgb * .1 + texture(far, at1).rgb * .06;
          s *= (1. - .3 * pow(dot(p * p, p * p) * .5, 1.3)) * power.z * (1. + .075 * band - .02 * step(0., hum)); // 가장자리는 조금 어둡다
          s = s * on1 + vec3(.003, .0033, .004) + smoothstep(.62, .05, length((g - vec2(-.42, -.36)) * vec2(1, 1.5))) * .014 * vec3(.85, .92, 1); // 꺼진 유리의 빛깔과, 왼쪽 위에 비친 창밖
          s *= mix(1., smoothstep(0., -r * .3, d), .7);
        } else s = texture(sig, (floor(at1 * dots) + .5) / dots).rgb * on1 * min(power.z, 1.);
        col = s * lit;
      }
      if (lit < 1.) { // 케이스: 유리로 비탈져 내려가는 검은 틀, 둥근 턱, 베이지색 몸통. z가 보는 사람 쪽이다
        float bw = min(scr.w * .06, wide), k = clamp(d / bw, 0., 1.5), grain = hash(floor(at / 1.5)); vec2 e = abs(q * h) - h + r, n = sign(q) * normalize(max(e, 1e-3)), side = vec2(-n.y, n.x); // n: 화면에서 바깥으로
        float slope = 1.35 * (1. - smoothstep(.62, .98, k)) - .9 * smoothstep(.98, 1.08, k) * (1. - smoothstep(1.12, 1.3, k)), z = bw * (.22 + 1.35 * min(k, .8)); vec3 N = normalize(vec3(-n * slope + (grain - .5) * .05, 1)), eye = normalize(vec3(-g * .5, 1));
        // 방의 빛: 왼쪽 위에서 온다. 위쪽 틀은 그늘지고 아래쪽 틀은 빛을 받는다
        vec3 room = normalize(vec3(-.4, -.72, .55)); float fall = max(dot(N, room), 0.), gloss = pow(max(dot(N, normalize(room + eye)), 0.), 26.);
        // 화면의 빛: 가까운 화면 열두 곳을 하나하나 빛으로 보고 거리와 면의 각도대로 더한다
        vec3 light = vec3(0); vec2 foot = clamp(uv, .004, .996);
        for (int a = 0; a < 4; a++) for (int b = -1; b <= 1; b++) {
          float s1 = scr.w * vec4(.012, .04, .1, .21)[a], t1 = float(b) * s1 * .9; vec3 way = vec3(-n * (d + s1) + side * t1, -z); float far2 = dot(way, way); way /= sqrt(far2);
          light += shine(far, foot + (-n * s1 + side * t1) / scr.zw) * max(dot(N, way), 0.) * (.25 - way.z) * s1 * s1 / far2;
        }
        vec3 mirror = shine(near, foot - n * d * 1.15 / scr.zw) * pow(max(1. - k, 0.), 2.) * .16; // 매끈한 플라스틱에 비친 화면
        float gap = smoothstep(0., bw * .1, d); // 유리와 틀 사이의 틈
        vec3 inner = (vec3(.03, .029, .028) * (.25 + 1.1 * fall) * (.92 + .16 * grain) + vec3(.05) * gloss + fx * (light * .27 + mirror)) * mix(.25, 1., gap);
        vec3 body = vec3(.33, .3, .25) * (.3 + .95 * fall) * (.8 + .35 * (1. - u.y)) * (.975 + .05 * hash(floor(at))) + vec3(.16) * gloss + fx * light * .05;
        vec2 lamp = c + vec2(h.x - scr.w * .02, h.y + bw * .62); float l = length(at - lamp) / (scr.w * .0045); // 전원 표시등
        inner = mix(inner, vec3(.8, .04, .02) * (1.1 - .3 * l), smoothstep(1.2, .8, l)) + vec3(.09, .003, .002) * exp(-l * .8);
        col += mix(inner, max(body, 0.), smoothstep(.96, .99, k)) * (1. - lit);
      }
      o = vec4(pow(max(col, 0.), vec3(1. / 2.2)) + (hash(at + 7.) + hash(at + 31.) - 1.) / 255., 1);
    }`,
};

/** 켜기 전에 뒤에서 다 마쳐 둘 것 (js/app/theme.js가 부른다) */
export async function ready() {
  const read = rehearse('c64'), { canvas, gl } = paper(), linking = compile(gl, VERT, frags); linking.catch(() => {});
  const deep = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); // 빛을 16비트로 더할 수 있는지
  const prog = await linking; await read;
  return { canvas, gl, prog, deep };
}

const FINE = 4; // 화면의 점 하나를 가로세로 몇 조각으로 받는지 (quant의 4와 같게)
const BORDER = 8, TOP = 24; // 테두리와 맨 위 줄 (c64.css의 --edge, --bar)

/** @param {{ made: any, options: any, lost: () => void, keep?: () => void }} how */
export async function start({ made: { canvas, gl, prog, deep }, lost, keep }) {
  const doc = document, root = doc.documentElement, $ = (id) => /** @type {any} */ (doc.getElementById(id)), PZ = /** @type {any} */ (window).PZ;
  const make = (cls) => { const e = doc.createElement('div'); e.className = cls; return e; };
  const stop = new AbortController(), at0 = scrollY, toast = $('toast');
  const on = (to, type, f, more = {}) => to.addEventListener(type, f, { signal: stop.signal, ...more });

  // ---------- 요소 옮기기 ----------
  // 문서 안의 차례는 그대로라 Tab 순서도 같다
  const tv = make('c64tv'), port = make('c64port'), roll = make('c64roll'), track = make('c64track'), thumb = make('c64thumb'), tall = make('c64tall');
  tv.setAttribute('drawable', ''); track.setAttribute('aria-hidden', 'true'); track.append(thumb);
  const main = $('main'), foot = doc.querySelector('.foot'), all = [...doc.querySelectorAll('body > :is(.skip, .top, main, .foot, dialog, .shade, .toasts, #announce, #boardsay)')];
  const homes = all.map((el) => { const mark = doc.createComment(''); el.before(mark); return /** @type {[Element, Comment]} */ ([el, mark]); });
  const move = (to, el, before = null) => (to.moveBefore ? to.moveBefore(el, before) : to.insertBefore(el, before));
  // 내용은 접어 두었다가 옮긴 다음에 몇 개씩 펼친다: 한꺼번에 배치하면 멈칫한다
  const folds = /** @type {HTMLElement[]} */ ([...main.querySelectorAll('.cards > li')]).filter((el) => el.checkVisibility() && !el.contains(doc.activeElement));
  for (const el of folds) { el.style.containIntrinsicHeight = '64px'; el.style.contentVisibility = 'hidden'; }
  const unfold = (n) => { for (const el of folds.splice(0, n)) { el.style.contentVisibility = ''; el.style.containIntrinsicHeight = ''; } };
  const wasOpen = toast.matches(':popover-open'); toast.removeAttribute('popover'); toast.classList.toggle('up', wasOpen);
  doc.body.prepend(canvas); canvas.append(tv); canvas.after(tall); port.append(roll);
  for (const el of all) { if (el === main) { tv.append(port); move(roll, el); move(roll, foot); } else if (el !== foot) move(tv, el); }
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
  const src = target(true), near1 = [target(), target()], far1 = [target(), target()];
  let now = target(true), was = target(true), frame = target(true), sig = target(), last = target();
  const colors = PALETTE.flat(), labs = LABS.flat(), pairs = PAIRS.flat();

  // ---------- 크기와 자리 ----------
  const media = (q) => matchMedia(q), calm = media('(prefers-reduced-motion: reduce)'), sharp = media('(prefers-contrast: more)');
  let cols = 384, rows = 272, dpr = 1, wide = 0, high = 0, z = 1, home = [0, 0], shift = [0, 0], curve = 0, frameWide = 0, rolled = 0, stale = true, filled = false;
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
    const seen = rows - 2 * BORDER - barNow(), all1 = roll.offsetHeight, most = Math.max(0, all1 - seen), y = clamp(Math.round(scrollY / z), 0, most), h = most * z + high + 'px';
    if (tall.style.height !== h) tall.style.height = h;
    const t = y ? `translateY(${-y}px)` : ''; if (roll.style.transform !== t) roll.style.transform = t;
    rolled = y; track.hidden = !most;
    if (most) { const len = Math.max(16, Math.round(seen * seen / all1)); thumb.style.height = len + 'px'; thumb.style.transform = `translateY(${Math.round((seen - len) * y / most)}px)`; }
  };
  const size = () => {
    const d = Math.min(devicePixelRatio || 1, 2.5), w = root.clientWidth, h = innerHeight;
    if (d !== dpr || w !== wide || h !== high) {
      dpr = d; wide = w; high = h; const land = w > h * .9, short = Math.min(w, h) < 520;
      // 눕힌 화면은 진짜 크기 그대로, 세운 화면은 같은 크기의 점으로 아래까지 채운다. 둘레에는 케이스가 보일 만큼 남긴다
      frameWide = land ? (short ? 8 : h * .075) : Math.max(7, w * .022);
      if (land) { cols = 384; rows = 272; z = Math.min((w - 2 * frameWide) / cols, (h - 2 * frameWide) / rows); } else { cols = 272; z = (w - 2 * frameWide) / cols; rows = clamp(Math.floor((h - 2 * frameWide) / z / 8) * 8, 304, 640); z = Math.min(z, (h - 2 * frameWide) / rows); }
      home = [(w - cols * z) / 2, (h - rows * z) / 2]; canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
      root.classList.toggle('c64wide', land); root.style.setProperty('--cols', cols + 'px'); root.style.setProperty('--rows', rows + 'px');
      room(src, cols * FINE, rows * FINE);
      for (const s of [now, was, frame]) room(s, cols, rows);
      for (const s of [sig, last]) room(s, cols * 4, rows);
      for (const s of near1) room(s, cols >> 1, rows >> 1);
      for (const s of far1) room(s, cols >> 3, rows >> 3);
      trans = null; filled = false; stale = true; look(); aim(-1, -1, true);
    }
    place(); wake();
  };
  const look = () => { curve = sharp.matches ? 0 : cols > rows ? .03 : .014; };

  // ---------- 바뀜 ----------
  let trans = /** @type {null | { t: number, ms: number, way: number, band: number, area: number[], begun: boolean }} */ (null), stay = 0, used = 0, gap = 1, seed = 1, raf = 0, clock = 0, draws = 0;
  // 전원. 켤 때는 가운데에 밝은 줄이 그어진 다음 위아래로 펴지고, 끌 때는 줄로 접혔다가 점이 되어 사그라든다. 켜라고 할 때까지는 꺼진 화면이다
  let lit = 0, pull = /** @type {null | { t: number, ms: number, on: boolean, done: () => void }} */ (null);
  const powerNow = () => {
    if (!pull) return [lit, lit, lit]; const t = pull.t;
    return pull.on ? [smooth(.22, .8, t), smooth(0, .3, t), smooth(0, .08, t) * lerp(5, 1, smooth(.2, 1, t))] : [1 - smooth(0, .36, t), 1 - smooth(.26, .62, t), lerp(1, 7, smooth(.05, .45, t)) * (1 - smooth(.55, 1, t))];
  };
  // 켠 직후의 떨림: 편향 전류가 자리를 잡을 때까지 그림이 출렁이다 멎는다. 밝기는 깜박이지 않는다
  let settle = 0;
  const flip = (up) => new Promise((r) => { const done = () => { lit = +up; pull = null; r(undefined); wake(); }; if (calm.matches || doc.hidden) { done(); return; } pull = { t: 0, ms: up ? 620 : 560, on: up, done }; settle = up ? 1 : 0; clock = performance.now(); wake(); setTimeout(() => { if (pull && pull.done === done) done(); }, 1500); });
  /** 지금 화면을 떠 두고 새 화면을 한 줄씩 그려 간다. area를 주면 그 줄들만 */
  const begin = (ms, way, band, area = [0, rows]) => {
    if (!filled || trans || calm.matches) return;
    [was, frame] = [frame, was]; trans = { t: 0, ms, way, band, area, begun: false }; wake();
  };
  const wake = () => { stale = true; next(); };
  const next = () => { if (!raf && !stop.signal.aborted) raf = requestAnimationFrame(tick); };
  const tick = () => {
    raf = 0; if (stop.signal.aborted) return;
    const t = performance.now(), dt = Math.min(34, t - clock); clock = t; gap = dt / 16.7; place();
    if (trans && trans.begun) { trans.t += dt / trans.ms; if (trans.t >= 1) trans = null; }
    if (pull) { pull.t += dt / pull.ms; if (pull.t >= 1) pull.done(); }
    settle = Math.max(0, settle - dt / 1150);
    stay = Math.max(0, stay - dt / 260);
    if (!calm.matches && (trans || pull || settle > 0 || stay > 0)) seed = seed % 97 + 1; // 잡음은 움직이는 동안에만 바뀐다. 시계만 바뀔 때는 그대로라 매초 움찔하지 않는다
    canvas.requestPaint(); if (trans || pull || settle > 0 || stay > 0) next(); else idle();
  };

  // 전원 간섭 띠: 만지는 동안은 1초에 스무 번, 4초 넘게 가만히 있으면 다섯 번 (PZ.calm과 같다)
  let resting = 0;
  const idle = () => {
    clearTimeout(resting); if (stop.signal.aborted || calm.matches || sharp.matches || doc.hidden) return;
    resting = window.setTimeout(() => { if (!raf) canvas.requestPaint(); idle(); }, performance.now() - used < 4000 ? 50 : 200);
  };
  on(doc, 'visibilitychange', idle);

  // ---------- 그리기 ----------
  let moved = false, mouse = [-99, -99], ink = [1, 15], trailing = false, drawn = () => {}; // trailing: 지난번 신호에 잔상이 섞여 있어 한 번 더 그려 지워야 하는지
  const first = new Promise((r) => { drawn = () => r(0); });
  const draw = (e) => {
    if (!wide) return;
    const changed = !!(e.changedElements && e.changedElements.length), fx = sharp.matches ? 0 : 1;
    const full = changed || stale || !filled || trans || stay > 0 || trailing || moved; moved = false;
    if (changed || stale || !filled) {
      stale = false; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tv, { sx: 0, sy: 0, swidth: cols, sheight: rows, width: cols * FINE, height: rows * FINE });
      pass('quant', now, { src, colors, labs, pairs }); filled = true;
      // 잔상은 사람이 만지고 있거나 화면이 바뀔 때만 남긴다: 1초마다 바뀌는 시계 때문에 매초 수십 장을 그리지 않게
      if (!calm.matches && fx && (trans || pull || performance.now() - used < 700)) { stay = 1; if (!raf) clock = performance.now(); next(); }
    }
    if (trans) trans.begun = true;
    if (full) {
    const ease = trans ? smooth(0, 1, trans.t) : 1;
    pass('scan', frame, { now, was, colors, t: ease, band: trans ? trans.band : 0, way: trans ? trans.way : 1, area: trans ? trans.area : [0, rows], mouse, ink, shape: MOUSE });
    [sig, last] = [last, sig]; pass('signal', sig, { src: frame, last, stay: stay > 0 ? gap : 0, seed, fx });
    if (fx) {
      const both = (s, from, k) => { pass('blur', s[1], { src: from, dir: [k / s[0].w, 0] }); pass('blur', s[0], { src: s[1], dir: [0, k / s[0].h] }); };
      both(near1, sig, .7); both(far1, near1[0], 1);
    }
    trailing = stay > 0;
    }
    pass('tube', null, { sig, near: near1[0], far: far1[0], view: [canvas.width, canvas.height], scr: [...home, cols * z, rows * z].map((v) => v * dpr), curve, fx, power: powerNow(), hum: fx && !calm.matches ? performance.now() / 16683 % 1 : -1, shake: [settle ** 2.2 * smooth(1, .8, settle), (1 - settle) * 52], wide: frameWide * dpr * (cols > rows ? .8 : 2) });
    draws++; if (folds.length) { unfold(4); wake(); } else drawn();
  };

  // ---------- 듣기 ----------
  const viewOf = () => (root.classList.contains('playing') ? 'play' : root.classList.contains('crediting') ? 'credits' : 'list');
  let view = viewOf(), hash = location.hash.slice(1);
  /** 이 요소가 놓인 줄 */
  const linesOf = (el) => { const q = el.getBoundingClientRect(); return [clamp(Math.floor((q.top - shift[1]) / z), 0, rows), clamp(Math.ceil((q.bottom - shift[1]) / z), 0, rows)]; };
  on(canvas, 'paint', draw);
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keydown', 'wheel', 'scroll']) on(window, type, () => { used = performance.now(); }, { capture: true, passive: true });
  on(window, 'scroll', wake, { passive: true });
  on(window, 'resize', size);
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
    mouse = to; ink = hot ? [7, 8] : [1, 15]; moved = true; if (!calm.matches && !sharp.matches) { if (stay <= 0 && !raf) clock = performance.now(); stay = 1; } next();
  };
  for (const type of ['pointerdown', 'pointermove']) on(window, type, (e) => { aim(e.clientX, e.clientY); point(e); }, { capture: true, passive: true });
  on(root, 'pointerleave', () => { aim(-1, -1); point(null); });
  for (const m of [calm, sharp]) on(m, 'change', () => { look(); aim(-1, -1, true); wake(); });
  // 굴림 막대 끌기
  let held = /** @type {any} */ (null);
  on(track, 'pointerdown', (e) => { const k = roll.offsetHeight / port.offsetHeight, q = thumb.getBoundingClientRect(); if (e.clientY < q.top || e.clientY > q.bottom) scrollBy(0, (e.clientY - q.top - q.height / 2) * k); held = { y: scrollY, at: e.clientY, k }; e.preventDefault(); });
  on(window, 'pointermove', (e) => { if (held) scrollTo(0, held.y + (e.clientY - held.at) * held.k); }, { passive: true });
  for (const type of ['pointerup', 'pointercancel']) on(window, type, () => { held = null; }, { capture: true });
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

  const off = () => {
    stop.abort(); seen.disconnect(); placed.disconnect(); sized.disconnect(); cancelAnimationFrame(raf); clearTimeout(resting); cancelAnimationFrame(later);
    const y = scrollY, up = toast.classList.contains('up'); PZ.lens = null; unfold(99); roll.style.transform = '';
    for (const [el, mark] of homes) { move(/** @type {any} */ (mark.parentNode), el, mark); mark.remove(); }
    toast.classList.remove('up'); toast.setAttribute('popover', 'manual'); if (up) toast.showPopover();
    for (const svg of /** @type {NodeListOf<SVGElement>} */ (doc.querySelectorAll('.board'))) svg.style?.removeProperty('--u');
    canvas.remove(); tall.remove(); root.classList.remove('c64', 'c64wide', 'c64mouse'); root.style.removeProperty('--cols'); root.style.removeProperty('--rows');
    gl.getExtension('WEBGL_lose_context')?.loseContext(); scrollTo(0, y); doc.dispatchEvent(new Event('pz-look'));
  };
  return { off, set: () => {}, draws: () => draws, open: () => flip(true), close: () => flip(false) };
}
