// WinUI 테마(윈도우 11). 사용자가 받겠다고 할 때만 받는다 (js/app/theme.js). 화면을 옮기고 움직이는 일은 공통 엔진(theme.js)이 맡고, 여기에는 모양만 있다.
// 수치는 마이크로소프트가 공개한 원본(github.com/microsoft/microsoft-ui-xaml의 controls/dev)을 따른다: 색과 테두리는 CommonStyles/Common_themeresources_any.xaml,
// 창은 ContentDialog_themeresources.xaml, 비치는 판은 Materials/Acrylic. 바탕은 미카(은은하게 물든 창 바탕), 잠깐 뜨는 것은 아크릴(뒤가 흐리게 비침), 창은 불투명하고 뒤를 어둡게 한다.
// 단추는 커지거나 움직이지 않고 바탕색만 0.083초에 바뀐다. 바탕색은 CSS의 --fill(올리면 --over, 누르면 --down)에 적는다. tests/contrast.js도 --fill로 잰다
import { SHAPE, smooth, clamp, ready as prepare, start as run } from './theme.js';

const panes = [
  { css: ['.playhead .back'] }, { css: ['.creditbar .back'] }, { css: ['#brules'] },
  { css: ['#bprev'] }, { css: ['#bstage'] }, { css: ['#bnext'] }, { css: ['.statusinfo'], bare: 1 },
  { css: ['#bundo'] }, { css: ['#breset'] }, { css: ['#bnew'] }, { css: ['#bcheck'] },
  { css: ['#rulesdlg'], deep: 1 }, { css: ['#themedlg'], deep: 1 }, { css: ['#done'], deep: 1 }, { css: ['#stagedlg'], deep: 1, hang: 1, clear: 1 },
  { css: ['#rulesdlg .btn'], over: '#rulesdlg' }, { css: ['#themedlg .sheetactions .btn'], over: '#themedlg' },
  { css: ['#donenext'], over: '#done' }, { css: ['#done .btn:not(.primary)'], over: '#done' },
  ...[1, 2, 3].map((i) => ({ css: [`#choose .chip:nth-child(${i})`], over: '#stagedlg', pick: '.on' })), { css: ['#choose .chip.on'], over: '#stagedlg', slide: 1, thumb: true },
  { css: ['#stagedlg .sheetactions .btn'], over: '#stagedlg' },
  { css: ['#toast'], deep: .4 },
];
const inside = '.card, .key, .retry, .foot button';

// 미카: 바탕화면 그림의 색이 아주 옅게 밴 창 바탕. 웹에서는 바탕화면을 알 수 없으므로 윈도우 11 기본 바탕화면의 푸른빛을 쓴다
const field = `uniform vec3 mica; uniform float soaked;
vec3 field(vec2 p) { vec2 q = p / view; float a = smoothstep(1.1, 0., distance(q, vec2(.18, .05))), b = smoothstep(1.2, 0., distance(q, vec2(.95, .9))); return mix(paper, mica, soaked * (.35 + .65 * max(a, b * .8))); }`;
const frag = (SCENE) => ({
  page: SCENE + 'void main() { o = vec4(scene(at), 1); }',
  // 제목 표시줄과 아래 명령 모음: 내용은 그 밑으로 비치지 않고 잘린다. 굴렸을 때만 가는 선이 생긴다
  over: SCENE + `uniform vec2 edge, fade; uniform vec4 rule;
    void main() {
      float up = edge.x > 0. ? clamp(edge.x + .5 - at.y, 0., 1.) * fade.x : 0., low = edge.y > 0. ? clamp(at.y - view.y + edge.y + .5, 0., 1.) * fade.y : 0., a = max(up, low); if (a <= 0.) discard;
      float line = max(up * step(edge.x - px, at.y), low * step(at.y, view.y - edge.y + px));
      o = vec4(mix(field(at), rule.rgb, rule.a * line), 1) * a;
    }`,
  // 단추, 카드, 창, 비치는 판 한 장. rim: 테두리(색, 옅은 쪽 세기, 짙은 쪽 세기), lit: 짙은 쪽이 아래(1)인지 위(0)인지, foot: 창의 아래 단추 줄이 시작하는 높이, glass: 아크릴 [색 세기, 명도 세기]
  sheet: SCENE + SHAPE + `uniform vec4 rect, rule, near, far; uniform vec3 body, base, label; uniform vec2 rim, glass; uniform vec3 tone, shadow; uniform float r, on, veil, lit, foot, shift, fall; uniform sampler2D soft;
    float drop1(vec4 s) { return s.w > 0. ? s.w * smoothstep(s.y, -s.y, box1(at - vec2(0, s.x), rect, r, 0.) - s.z) : 0.; }
    float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    void main() {
      float d = box1(at, rect, r, 0.), cover = clamp(.5 - d, 0., 1.), dark = 1. - (1. - drop1(near)) * (1. - drop1(far));
      if (cover <= 0.) { o = vec4(shadow * dark, dark) * on; return; }
      vec3 c = body; float a = veil;
      if (glass.y > 0.) { vec3 b = texture(soft, at / view).rgb; b = mix(b, clamp(b + dot(body - b, Y), 0., 1.), glass.y); c = mix(b, body, glass.x) + (grain(floor(at)) - .5) * .02; }
      if (foot > 0. && at.y > foot) { c = base; if (at.y < foot + px) c = mix(c, rule.rgb, rule.a); }
      float y = lit > .5 ? rect.y + rect.w - at.y : at.y - rect.y, k = smoothstep(-1., 0., d + px - .5) * mix(rim.y, rim.x, clamp((y / px - 1.) * .5, 0., 1.));
      vec4 t = label.z > 0. ? texture(page, (label.xy + (at - label.xy) / label.z - vec2(shift, fall)) / view) : vec4(0);
      vec4 s = vec4(c * a, a); s = vec4(tone * k, k) + s * (1. - k); s = t + s * (1. - t.a);
      s *= cover * on; o = s + vec4(shadow, 1) * dark * on * (1. - cover);
    }`,
});

/** 그림자 [아래로, 번짐, 넓힘, 세기]: 창(128)과 펼쳐지는 판(32)의 높이 */
const CAST = { dialog: [[0, 21, 0, .1], [32, 64, -4, .16]], flyout: [[0, 3, 0, .08], [8, 18, -2, .13]], none: [[0, 0, 0, 0], [0, 0, 0, 0]] };

/** @type {import('./theme.js').Skin} */
const skin = {
  name: 'winui', panes, inside, field, frag, pop: 1.05, enter: 40, pace: { hot: 83, came: 167, left: 83, sheet: 83 },
  drops: [['#board.blank > .boardph, #board:not(.blank) > .board', { ring: 8, body: 'card', near: [0, .5, 9, .06] }]],
  still: (all) => !all.some((p) => (p.hang || (p.deep && p.deep !== 1)) && (p.on > 0 || p.want)), // 비치는 판이 떠 있을 때만 뒤를 흐린다
  colors: (rgb, { solid, sharp }) => ({ mica: rgb('var(--mica)'), main: rgb('var(--main)'), soaked: solid || sharp ? 0 : .045, rule: [...rgb('var(--tone)'), .09] }),
  press: { size: 0, px: 0, lean: 0 },
  springs: { press: [5200, 144], open: [900, 60], close: [1900, 87], view: [420, 41] }, // 모두 튀지 않는다. 열기 0.25초, 닫기 0.167초
  dim: () => .3, // SmokeFillColorDefault
  edge: (scrolled) => scrolled > 0,
  read(rgb, p, el) {
    const s = getComputedStyle(el), v = (k, other) => rgb(s.getPropertyValue(k) || other);
    p.tone = v('--tone', '#000'); p.rims = (s.getPropertyValue('--rim') || '0 0 1').trim().split(/\s+/).map(Number);
    p.tint = v('--fill', 'var(--card)'); p.veil = parseFloat(s.getPropertyValue('--veil') || '1'); p.over1 = v('--over', 'var(--fill)'); p.down1 = v('--down', 'var(--fill)'); p.glass = !!p.deep && !!s.getPropertyValue('--glass').trim();
    if (p.deep === 1 && !p.hang) { // 창의 아래 단추 줄은 한 단계 짙은 띠 위에 있다
      const row = /** @type {HTMLElement | null} */ (el.querySelector('.sheetactions, .actions, form')); p.base = v('--base', 'var(--paper)');
      p.foot = row ? row.offsetTop - el.scrollTop : 0;
    }
  },
  lay(draw, p, { q, on, inside: within, rect, r, own, label, dpr, calm, colors, night }) {
    const [x, y, w, h] = rect, see = smooth(0, 1, on), none = [0, 0, 0, 0];
    const plain = { ...own, label: [0, 0, 0], tone: p.tone || [0, 0, 0], shadow: colors.drop, rim: [0, 0], lit: 1, veil: 1, glass: [0, 0], foot: 0, base: colors.paper, near: none, far: none, on: see };
    if (p.thumb) { // 고른 것 표지: 16×3 막대. 옮겨 갈 때는 가는 쪽으로 늘어났다가 줄어든다
      const wide = (16 + (calm ? 0 : Math.min(48, Math.abs(p.at[0].v) * .05))) * dpr, tall = 3 * dpr, bar = [x + w / 2 - wide / 2, y + h - tall, wide, tall];
      draw('sheet', [bar[0] - 1, bar[1] - 1, wide + 2, tall + 2], { ...plain, rect: bar, r: tall / 2, body: colors.main });
      return;
    }
    const sheet = p.deep === 1, hot = p.hot, down = clamp(p.grow.x), mixed = (p.ink || p.tint).map((v, i) => { const o = v + (p.over1[i] - v) * hot; return o + (p.down1[i] - o) * down; });
    const [thin, thick, lit] = p.rims || [0, 0, 1], [near, far] = (p.hang || (p.deep && !sheet) ? CAST.flyout : sheet ? CAST.dialog : CAST.none).map((s) => s.map((v, i) => (i < 3 ? v * dpr : v * (night ? 2 : 1)))), m = p.deep ? 100 * dpr : 1;
    const glass = p.glass && colors.soaked ? (night ? [.15, .96] : [0, .85]) : [0, 0];
    draw('sheet', [x - m, y - m, w + 2 * m, h + 2 * m], { ...plain, label: within ? label : plain.label, rect, r, body: mixed, veil: p.veil < 1 ? Math.max(hot, down) : 1,
      rim: [thin, thick + (thin - thick) * down], lit, glass, foot: p.foot ? (q.box[1] + p.foot * (q.box[3] / Math.max(p.box[3], 1))) * dpr : 0, base: p.base || colors.paper, near, far });
  },
};
export const ready = () => prepare(skin);
export const start = (how) => run(skin, how);
