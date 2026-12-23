// 아이콘 그림들을 되풀이 없이 SVG 파일 하나로 묶는다 (tests/icons.js가 부른다). brotli와 zstd로 받는 크기를 가장 작게 하는 것이 목표다.
// - 아이콘은 아래로 PITCH씩 늘어선다. <g>를 겹겹이 넣어 한 겹마다 한 칸씩 내려가므로 아이콘마다 다른 숫자가 없다.
//   보일 자리는 주소의 #svgView(viewBox(…))로 고르므로(at) 파일 안에 이름이나 <view>가 없다.
// - 둥근 네모는 안쪽 네모에 같은 색 둥근 테를 두른 path로, 동그라미는 길이가 0인 굵은 선으로 적는다. 그래서 색과 굵기가 같은 것은 path 하나에 모인다.
// - 클래스를 쓰지 않는다. 같은 속성을 그대로 되풀이해 적는 편이 압축하면 더 작다.
// - 아이콘, 색, 칸을 적는 차례는 그림에 영향이 없다. 압축한 크기가 가장 작은 차례를 tests/pack.js가 찾아 tests/order.json에 적어 둔다.
// - 좌표는 48px에서 1화소가 2이고 첫 칸의 가운데가 0이다. 첫 점 말고는 모두 상대 좌표라, 같은 모양은 어디서나 같은 글이 된다.
const K = 4, ZERO = 15, PITCH = 100, ROUND = 6;
/** place번째 아이콘만 보이게 하는 주소 뒷부분 */
exports.at = (place) => `#svgView(viewBox(${-ZERO},${place * PITCH - ZERO},${24 * K},${24 * K}))`;

const LETTERS = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const num = (n) => String(+n.toFixed(2)).replace(/^(-?)0\./, '$1.');
/** 수들을 잇는다: 빼기표가 사이를 갈라 주면 빈칸을 뺀다 */
const join = (list) => list.map(num).reduce((s, t) => s + (s && t[0] !== '-' ? ' ' : '') + t, '');

/** 절대 좌표 path를 [명령, x, y] 목록으로 */
function steps(d) {
  let x = 0, y = 0, from = [0, 0];
  return [...d.matchAll(/([MLHVz])([^MLHVz]*)/g)].map(([, c, a]) => {
    const n = a.trim().split(/[ ,]+/).map((v) => +v * K - ZERO);
    if (c === 'H') x = n[0]; else if (c === 'V') y = n[0]; else if (c === 'z') [x, y] = from; else [x, y] = n;
    if (c === 'M') from = [x, y];
    return [c, x, y];
  });
}
/** 네모. r이 있으면 모서리를 비스듬히 자른다 (끝이 둥근 굵은 선이라 1~2화소에서는 둥근 모서리로 보인다) */
const box = (x, y, w, h, r = 0) => (r
  ? [['M', x + r, y], ['L', x + w - r, y], ['L', x + w, y + r], ['L', x + w, y + h - r], ['L', x + w - r, y + h], ['L', x + r, y + h], ['L', x, y + h - r], ['L', x, y + r], ['z']]
  : [['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['z']]);
/** 다시 적는다: 첫 점만 절대, 나머지는 상대 좌표. 'O'는 제자리에 찍는 점 */
function write(list) {
  let x = 0, y = 0, from = [0, 0], s = '', last = '';
  for (const [c, X, Y] of list) {
    if (c === 'z') { s += 'z'; last = 'z'; [x, y] = from; continue; }
    if (c === 'O') { s += 'h0'; last = 'h'; continue; }
    const dx = X - x, dy = Y - y, l = c === 'M' ? (s ? 'm' : 'M') : !dy ? 'h' : !dx ? 'v' : 'l';
    const t = l === 'h' ? num(dx) : l === 'v' ? num(dy) : join([dx, dy]);
    s += l === last || (l === 'l' && last === 'm') ? (t[0] === '-' ? '' : ' ') + t : l + t;
    last = l;
    if (c === 'M') from = [X, Y];
    [x, y] = [X, Y];
  }
  return s;
}

/** 속성을 적는 차례 */
const ATTRS = ['d', 'stroke-dasharray', 'stroke-linecap', 'fill', 'stroke', 'stroke-width', 'color'];
/**
 * 그림을 path 묶음으로 나눈다. 색과 그리는 법이 같은 것은 path 하나로 모은다: 사이에 놓인 것과 겹치지 않을 때만 앞으로 당기므로 그림은 같다
 * @param {{ icons: [string, string, string][], paint: Record<string, string>, light: Record<string, string>, dark: Record<string, string> }} from icons: [id, 그 퍼즐의 색(var(--f)), 그림]
 */
exports.parts = ({ icons, paint, light, dark }) => {
  const INK = 'var(--ink)';
  /** 칠하는 법 글에서 값 하나 */
  const get = (d, k) => (new RegExp('(?:^|; )' + k + ': ([^;]+)').exec(d) || [])[1];
  const width = (w) => (num(w) === num(ROUND) ? {} : { 'stroke-width': num(w) });
  // 색: 어두운 화면에서도 같은 값은 그 자리에 바로 적고, 달라지는 것만 변수로
  const fixed = (s) => s.replace(/var\((--[\w-]+)\)/g, (v, n) => { if (!light[n]) throw new Error('없는 값 ' + n); return dark[n] && dark[n] !== light[n] ? v : fixed(light[n]); }).replace(/, /g, ',');
  const vars = new Set(), need = (s) => { for (const [, n] of s.matchAll(/var\((--[\w-]+)\)/g)) if (!vars.has(n)) { vars.add(n); need(fixed(light[n])); need(fixed(dark[n])); } };
  const list = icons.map(([id, own, art]) => {
    /** @type {{ attrs: Record<string, string>, bits: any[][], boxes: number[][] }[]} */
    const runs = [];
    /** @param {number} half 선 굵기의 반 */
    const add = (how, color, steps, half) => {
      const attrs = { ...how, color: fixed(color) }, xs = steps.filter((p) => p.length > 2).map((p) => p[1]), ys = steps.filter((p) => p.length > 2).map((p) => p[2]);
      for (const v of Object.values(attrs)) need(v);
      const b = [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half];
      const same = (r) => r && JSON.stringify(r.attrs) === JSON.stringify(attrs);
      let i = runs.length - 1;
      while (i >= 0 && !same(runs[i]) && runs[i].boxes.every((o) => apart(o, b))) i--;
      if (!same(runs[i])) i = runs.push({ attrs, bits: [], boxes: [] }) - 1;
      for (const p of steps) if (p[0] === 'M') runs[i].bits.push([p]); else runs[i].bits.at(-1).push(p);
      runs[i].boxes.push(b);
    };
    for (const [, el, cls, rest] of art.matchAll(/<(rect|circle|path) class="(\w+)" ([^>]*)\/>/g)) {
      const a = Object.fromEntries([...rest.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])), n = (k) => +a[k] * K, p = (k) => n(k) - ZERO;
      const d = paint[cls].replace(/var\(--f\)/g, own), fill = get(d, 'fill'), stroke = get(d, 'stroke'), w = +(get(d, 'stroke-width') || 1) * K;
      if (el === 'circle') { // 테 두른 동그라미는 큰 점 위에 작은 점
        const dot = [['M', p('cx'), p('cy')], ['O']], r = n('r');
        if (stroke) add(width(2 * r + w), stroke, dot, r + w / 2);
        add(width(2 * r - (stroke ? w : 0)), fill, dot, r);
      } else if (el === 'rect' && !stroke && +a.rx >= 0.5) add({}, fill, box(p('x') + ROUND / 2, p('y') + ROUND / 2, n('width') - ROUND, n('height') - ROUND), ROUND / 2);
      else {
        const list = el === 'rect' ? box(p('x'), p('y'), n('width'), n('height'), n('rx') || 0) : steps(a.d), cap = get(d, 'stroke-linecap'), dash = get(d, 'stroke-dasharray');
        if (!stroke) add({ stroke: 'none' }, fill, list, 0);
        else if (fill === 'none') add({ fill, ...width(w), ...(cap && { 'stroke-linecap': cap }), ...(dash && { 'stroke-dasharray': dash.split(' ').map((v) => num(+v * K)).join(' ') }) }, stroke, list, w / 2);
        else if (stroke === INK) add({ stroke, ...width(w) }, fill, list, w / 2);
        else throw new Error(id + ': 적을 줄 모르는 칠 ' + d);
      }
    }
    return { id, runs };
  });
  // 변수 이름은 나온 차례로 한 글자씩
  const names = new Map([...vars].map((n, i) => [n, '--' + LETTERS[i]])), short = (s) => s.replace(/--[a-z][\w-]*/g, (m) => names.get(m));
  for (const { runs } of list) for (const { attrs } of runs) for (const k of Object.keys(attrs)) attrs[k] = short(attrs[k]);
  return { list, vars: [...vars].map((n) => ({ name: names.get(n), light: short(fixed(light[n])), dark: short(fixed(dark[n])) })), attrs: ATTRS };
};
const apart = (a, b) => a[0] >= b[2] || b[0] >= a[2] || a[1] >= b[3] || b[1] >= a[3];
/** 두 묶음의 차례를 바꿔도 그림이 같은가 */
exports.free = (a, b) => a.boxes.every((x) => b.boxes.every((y) => apart(x, y)));

/** 묶음 하나의 글. 한 번 만든 것은 그대로 쓴다: 차례를 찾을 때 수십만 번 부른다 */
const path = (r, attrs) => {
  if (!r.text) { r.text = write(r.bits.flat()); r.tag = ''; }
  const key = attrs.join();
  if (!r.tag || r.key !== key) { r.key = key; r.tag = '<path ' + attrs.filter((k) => k === 'd' || k in r.attrs).map((k) => `${k}="${k === 'd' ? r.text : r.attrs[k]}"`).join(' ') + '/>'; }
  return r.tag;
};
/** 묶음들을 SVG 글로 @param {ReturnType<typeof exports.parts>} from */
exports.render = ({ list, vars, attrs }) => {
  const body = list.map(({ runs }) => runs.map((r) => path(r, attrs)).join('')).join(`<g transform="translate(0 ${PITCH})">`) + '</g>'.repeat(list.length - 1);
  const put = (k) => vars.map((v) => `${v.name}:${v[k]}`).join(';');
  return `<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" stroke="currentColor" stroke-width="${ROUND}" stroke-linecap="round" stroke-linejoin="round"><style>:root{${put('light')}}@media (prefers-color-scheme:dark){:root{${put('dark')}}}</style>${body}</svg>\n`;
};
