// 머티리얼 테마. 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 모양만 있다.
// 구글 머티리얼 3 익스프레시브(https://m3.material.io)의 수치를 따른다: 색 하나에서 모든 색을 만들고, 누르면 모서리가 바뀌고, 누른 자리에서 물결이 번지고, 카드가 커져 화면이 된다.
// 바탕색은 CSS의 --fill에 적는다 (단추의 글자는 캔버스보다 위에 있으므로 background에 칠하면 물결이 가려진다). tests/contrast.js도 --fill로 잰다
import { ROLE, pieces, bounce } from './pieces.js';
import { GLSL, rounds, clamp, lerp, smooth, ready as prepare, shadersOf, start as run } from './theme.js';

/** 퍼즐마다의 색상: 그 퍼즐 아이콘의 주된 색 */
const HUES = { skyscraper: 225, numberlink: 15, shikaku: 135, hashi: 195, futoshiki: 285, numbrix: 165, binairo: 75, seen: 225, queens: 75, jigsaw: 345, nonogram: 255, kakuro: 45, hitori: 315, masyu: 135, klotski: 15, tilt: 15, pipes: 225, tapa: 285, lits: 105, chess: 45, sumpath: 165 };

/** 이 밝기와 색상에서 화면(sRGB)이 낼 수 있는 가장 큰 채도. 넘으면 브라우저가 잘라 내며 색상이 틀어진다 */
const most = (l, h) => {
  const a = Math.cos(h * Math.PI / 180), b = Math.sin(h * Math.PI / 180);
  const fits = (c) => {
    const L = (l + .3963377774 * a * c + .2158037573 * b * c) ** 3, M = (l - .1055613458 * a * c - .0638541728 * b * c) ** 3, S = (l - .0894841775 * a * c - 1.291485548 * b * c) ** 3;
    return [4.0767416621 * L - 3.3077115913 * M + .2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - .3413193965 * S, -.0041960863 * L - .7034186147 * M + 1.707614701 * S].every((v) => v > -.001 && v < 1.001);
  };
  let c = 0; while (c < .4 && fits(c + .005)) c += .005;
  return c;
};
/** 고른 색(tone: 색상, 0보다 작으면 퍼즐마다)에서 만드는 변수. 나머지 색은 material.css가 이것으로 만든다. tests/contrast.js도 부른다 */
export const vars = ({ tone }, puzzle = '') => {
  const h = tone >= 0 ? tone : /** @type {any} */ (HUES)[puzzle] ?? 258, c = (l, want) => Math.min(want, most(l, h)).toFixed(3);
  return { '--h': String(h), '--c-day': c(.44, .15), '--c-night': c(.885, .09), '--c-soft': c(.93, .05), '--c-deep': c(.33, .075) };
};
/** '퍼즐마다 다르게'면 목록의 카드도 저마다 그 퍼즐의 색이다 */
const cardVars = (options, puzzle) => (options.tone < 0 ? vars(options, puzzle) : null);
export const TONES = [...new Set(Object.values(HUES))];

const panes = [
  { css: ['.playhead .back'], soft: 1 }, { css: ['.creditbar .back'], soft: 1 }, { css: ['#brules'], soft: 1 },
  { css: ['#bprev'] }, { css: ['#bstage'] }, { css: ['#bnext'] },
  { css: ['#bundo'] }, { css: ['#breset'] }, { css: ['#bnew'] }, { css: ['#bcheck'], main: true, lift: 1 },
  { css: ['#rulesdlg'], deep: 1, slide: 1 }, { css: ['#stagedlg'], deep: 1, slide: 1 }, { css: ['#themedlg'], deep: 1, slide: 1 }, { css: ['#done'], deep: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg', main: true },
  ...[1, 2, 3].map((i) => ({ css: [`#choose .chip:nth-child(${i})`], over: '#stagedlg', pick: '.on' })), { css: ['#stagedlg .sheetactions .btn'], over: '#stagedlg' },
  { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' },
  { css: ['#donenext'], over: '#done', main: true }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  { css: ['#toast'], deep: .4 },
];
const inside = '.card, .key, .retry, .foot button, .cardicon';

const field = 'vec3 field(vec2 p) { return paper; }';
const frag = (SCENE) => ({
  page: SCENE + 'void main() { o = vec4(scene(at), 1); }',
  // 제자리에 있는 위아래 바탕. 굴리면 위 막대가 바탕보다 한 단계 짙은 색으로 떠오르고, 아래 단추 쪽은 바탕색으로 옅어진다. 내용이 늘어나도 이것은 늘어나지 않는다
  over: SCENE + `uniform vec2 edge, fade; uniform float sill; uniform vec3 band;
    void main() {
      float low = edge.y > 0. ? smoothstep(edge.y * 1.25, edge.y * .75, sill - at.y) * fade.y : 0., up = edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0.;
      o = vec4(paper * low * (1. - up) + band * up, 1. - (1. - low) * (1. - up));
    }`,
  // 모서리마다 둥글기가 다른 판 한 장. 위에 얇은 색(state)과 물결(wave: 자리, 반지름, 세기)을 얹고, 캔버스 안의 단추면 글자를 다시 얹는다
  sheet: SCENE + `uniform vec4 rect, rr, wave; uniform vec3 body, mark, label; uniform float on, lift, state, spark, shift;
    float sd(vec2 p) { p -= rect.xy + rect.zw * .5; float r = p.x > 0. ? (p.y > 0. ? rr.z : rr.y) : (p.y > 0. ? rr.w : rr.x); vec2 q = abs(p) - rect.zw * .5 + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      float d = sd(at), cover = clamp(.5 - d, 0., 1.);
      float shade = lift > 0. ? .16 * exp(-max(sd(at - vec2(0, 1.5 * px * lift)), 0.) / (px * 3.)) + .12 * exp(-max(sd(at - vec2(0, 4. * px * lift)), 0.) / (px * 9. * lift)) : 0.;
      if (cover <= 0.) { o = vec4(0, 0, 0, shade * on); return; }
      vec3 c = mix(body, mark, state);
      if (wave.w > 0.) {
        float far = distance(at, wave.xy), soft = 18. * px, ring = 1. - smoothstep(wave.z - soft, wave.z + soft, far);
        float rim = ring * smoothstep(wave.z - 5. * soft, wave.z, far); // 안드로이드처럼 물결 앞머리에서 잔 알갱이가 반짝인다
        float grit = step(.93, hash(floor(at / px) + floor(spark * 14.) * 7.)) * (.4 + .6 * hash(floor(at / px) * 1.7));
        c = mix(c, mark, ring * .10 * wave.w); c = mix(c, mark, rim * grit * .2 * wave.w);
      }
      if (label.z > 0.) { vec4 t = texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, 0)) / view); c = c * (1. - t.a) + t.rgb; }
      float a = cover * on; o = vec4(c * a, a + shade * on * (1. - a));
    }`,
  // 아이콘 뒤의 모양: 물결진 동그라미. lobe: 골의 수와 깊이 (x, y에서 z, w로 morph만큼 바뀐다)
  cookie: SCENE + `uniform vec4 rect, lobe; uniform vec3 body, label; uniform float on, morph, turn, shift;
    void main() {
      vec2 p = at - rect.xy - rect.zw * .5; float R = rect.z * .5, len = length(p), a = atan(p.y, p.x) + turn;
      vec2 k = mix(vec2(lobe.y, 0), vec2(0, lobe.w), morph);
      float r = R * (1. - k.x - k.y + k.x * cos(a * lobe.x) + k.y * cos(a * lobe.z)), slope = (k.x * lobe.x * sin(a * lobe.x) + k.y * lobe.z * sin(a * lobe.z)) * R / max(len, 1.);
      float c = clamp(.5 - (len - r) / sqrt(1. + slope * slope), 0., 1.); if (c <= 0.) discard;
      vec4 t = texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, 0)) / view);
      o = vec4(body * (1. - t.a) + t.rgb, 1) * c * on;
    }`,
});
/** 아이콘마다 다른 모양 [골의 수, 깊이, 바뀐 뒤 골의 수, 깊이] */
const COOKIES = [[8, .05, 5, .06], [4, .07, 8, .045], [12, .03, 4, .08], [6, .055, 9, .04], [5, .06, 12, .03], [9, .04, 6, .06], [3, .06, 7, .05], [7, .05, 4, .07]];

/** 판의 재질: 그림자 없는 색면. 칸은 짙은 바탕에 놓인 둥근 타일, 칠한 칸은 서로 이어 붙어 한 덩이가 되고, 조각은 저마다 다른 모양을 가진다 */
const board = pieces({
  ring: 10, round: 28, puck: 4.1, pop: bounce(.3, 19, 8.5),
  r: { [ROLE.WELL]: 2.4, [ROLE.BLOCK]: 3.2, [ROLE.REGION]: 1, [ROLE.TILE]: 4.7, [ROLE.SHEET]: 3.4, [ROLE.MOVER]: 3.6, boxed: 3.4, 'bin v0': 2.4, 'seen v0': 2.4, 'seen v2': 2.4 },
  gap: { [ROLE.WELL]: .32, [ROLE.BLOCK]: .32, [ROLE.REGION]: .32, [ROLE.TILE]: .3, [ROLE.MOVER]: .4, boxed: 0, kgrid: 1 },
  forms: { 'bin v1': [8, .055], tblock: [6, .06], island: [9, .05], psrc: [8, .07], puck: [8, .05] },
  look: `uniform vec3 slab;
vec2 fall() { return vec2(0, 3. * px); }
vec4 outer(float d) { float line = halo * clamp(2. - abs(d - 3.5 * px) / px, 0., 1.); return vec4(focus * line, line); }
vec4 shadow() { if (K.y != MOVER) return vec4(0); float a = .20 * smoothstep(4. * px, -px, D2) + .10 * smoothstep(12. * px, -px, D2); return vec4(drop * a, a) * C.a; }
vec4 paint(float d) {
  float r = K.y, a = C.a; vec3 c = C.rgb;
  if (r == SLAB) return vec4(slab, 1);
  if (r == WELL || r == REGION) { bool here = hotOn > 0. && all(lessThan(abs(mouse - R.xy), R.zw)); c = mix(c, r == REGION ? ink : slab, r == REGION ? .20 * seam(.6 * px) : 0.); if (r == WELL) c = fence(c, d); if (here) c = mix(c, focus, .12 * hotOn); return vec4(c, 1); }
  if (r == PICK) return vec4(mix(c, focus, clamp(d + 3. * px + .5, 0., 1.)), 1);
  if (r == BLOCK) c = joint(c);
  float e = rim(d); c = mix(c, E.rgb, e); a = mix(a, 1., e); return vec4(c * a, a);
}`,
});

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'material', heavy: 2, panes, inside, field, frag, vars, cardVars, board, drops: [['#board.blank > .boardph', { ring: 8, body: 'band' }]], grow: true, rise: true, wave: true, bend: true, still: true,
  colors: (rgb) => ({ slab: rgb('var(--slab)'), band: rgb('var(--band)'), low: rgb('var(--low)') }),
  press: { size: 0, px: 0, lean: 0 },
  springs: { press: [800, 34], open: [380, 31], close: [380, 39], view: [200, 22.6] }, // 공간 용수철 fast(잦아듦 .6)·default(.8)·slow(.8). 닫을 때는 튀지 않는다
  dim: () => .32,
  edge: (scrolled) => scrolled > 0,
  flip: () => false,
  read(rgb, p, el) {
    const s = getComputedStyle(el), h = p.box[3], round = (v) => Math.min(v, h / 2);
    p.rr = rounds(s).map(round);
    if (p.icon) { p.kind = p.kind ?? [...document.querySelectorAll('.cardicon')].indexOf(el) % COOKIES.length; p.tint = rgb(s.getPropertyValue('--cookie')); return; }
    p.tint = rgb(s.getPropertyValue('--fill') || 'var(--tonal)'); p.text = rgb(s.color);
  },
  lay(draw, p, { q, on, inside: within, rect, r, own, label, dpr, calm, wave, paneOf }) {
    const [x, y, w, h] = rect, zoom = r / dpr / Math.max(q.r, 1) || 1;
    if (p.icon) {
      const card = paneOf(p.els[0].closest('.card')), k = card && !calm ? clamp(Math.max(card.hot, card.grow.x)) : 0, [n, a, n2, a2] = COOKIES[p.kind || 0];
      draw('cookie', [x - 2, y - 2, w + 4, h + 4], { ...own, rect, label, body: p.ink || p.tint, on, lobe: [n, a, n2, a2], morph: smooth(0, 1, k), turn: k * .7 });
      return;
    }
    const sheet = p.deep === 1, g = sheet || p.deep || calm ? 0 : p.grow.x, scale = q.box[3] / Math.max(p.box[3], 1);
    // 누르면 모서리가 바뀐다: 단추는 어떤 모양이었든 각지고(작은 단추 8, 큰 단추 12), 목록의 줄은 모두 둥글어진다
    const pushed = within && p.els[0].matches('.card') ? 16 : p.box[3] < 50 ? 8 : 12, rr = (p.rr || [0, 0, 0, 0]).map((v) => lerp(v, pushed, clamp(g, -.2, 1.15)));
    const from = sheet && p.src && p.morph.x < 1 ? p.src.r : null, m = clamp(p.morph.x), corners = rr.map((v) => Math.max(0, Math.min(from === null ? v * (within ? scale : 1) : lerp(from, v, m), q.box[2] / 2, q.box[3] / 2)) * dpr);
    let ring = [0, 0, 0, 0], spark = 0;
    if (wave && !calm) {
      const far = Math.hypot(Math.max(wave.x, p.box[2] - wave.x), Math.max(wave.y, p.box[3] - wave.y)), t = clamp(wave.t / 420);
      ring = [x + wave.x * dpr, y + wave.y * dpr, lerp(far * .2, far + 24, 1 - (1 - t) ** 2.2) * dpr, wave.up ? 1 - smooth(120, 420, wave.up) : 1]; spark = wave.t / 1000;
    }
    const lift = sheet ? 2.4 : p.lift || p.deep ? 1.3 : 0, wide = (4 + 34 * lift) * dpr;
    // 창은 누른 단추의 색에서 창의 색으로 이어진다
    const body = from !== null && p.src.ink ? p.src.ink.map((v, i) => lerp(v, p.ink[i], smooth(0, .6, m))) : p.ink || p.tint;
    draw('sheet', [x - wide, y - wide, w + 2 * wide, h + 2 * wide], { ...own, rect, rr: corners, label, body, mark: p.text, on: smooth(0, 1, on), lift, state: p.hot * .08, wave: ring, spark, zoom });
  },
};
export const ready = (work, idle) => prepare(skin, undefined, idle), shaders = () => shadersOf(skin);
export const start = (how) => run(skin, how);
