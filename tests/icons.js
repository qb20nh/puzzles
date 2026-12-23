// 목록 카드의 퍼즐 아이콘을 한 파일(icons/all.svg)로 만든다. 카드는 all.svg#<퍼즐>로 자기 자리만 보인다: 요청 한 번에 모두 오고, 겹치는 색과 칠하는 법은 한 번만 적힌다. tests/readme.js가 부른다. 아이콘을 고칠 때는 여기의 ICONS와 PAINT를 고치고 bun run readme를 돌린다.
// 따로 받는 그림이라 화면의 CSS가 닿지 않으므로, 쓰는 색만 파일에 적어 넣는다. 기본 색은 style.css에서 읽는다.
// 색상은 실제 판과 같고, 작게 보이므로 판보다 진하게 칠한다.
// 48px에서 한 단위가 화소 둘이다. 가로·세로 가장자리(선은 두께까지 쳐서)는 모두 0.5의 배수에 두어 흐려지지 않게 한다 (어긋나면 아래 aligned가 멈춘다).
// 24×24. 칸 4×4: 칸 4.5, 사이 1 (48px에서 화소에 맞는다). R 네모, O 동그라미, P 선, c(i) 칸 가운데, x0(i) 칸 왼쪽 끝
const R=(c,x,y,w,h,r=.75)=>`<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`,O=(c,x,y,r)=>`<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`,P=(c,d)=>`<path class="${c}" d="${d}"/>`;
const c=(i)=>3.75+5.5*i,x0=(i)=>1.5+5.5*i;
const T=(rows,k)=>rows.map((r,y)=>[...r].map((ch,x)=>k[ch]?R(k[ch],x0(x),x0(y),4.5,4.5):'').join('')).join('');
const base=T(['qqqq','qqqq','qqqq','qqqq'],{q:'q'});
const way=(cls,pts)=>P(cls,'M'+pts.map(([x,y])=>c(x)+' '+c(y)).join('L'));
// 구역 경계: 이웃 칸의 구역이 다른 곳과 바깥 둘레
const edges=(rows,n=4,at=(i)=>1+5.5*i)=>{let d='M1 1H23V23H1z';for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(x&&rows[y][x]!==rows[y][x-1])d+=`M${at(x)} ${at(y)}V${at(y+1)}`;if(y&&rows[y][x]!==rows[y-1][x])d+=`M${at(x)} ${at(y)}H${at(x+1)}`}return P('n',d)};
const crownAt=(x,y)=>`M${x-1.75} ${y+1.75}V${y-1}L${x-.8} ${y}L${x} ${y-1.6}L${x+.8} ${y}L${x+1.75} ${y-1}V${y+1.75}z`,crown=(i,j)=>P('i',crownAt(c(i),c(j)));
const shape={c:(x,y,k)=>O(k,x,y,1.25),s:(x,y,k)=>R(k,x-1.25,y-1.25,2.5,2.5,.2),t:(x,y,k)=>P(k,`M${x} ${y-1.35}L${x+1.4} ${y+1.25}H${x-1.4}z`),d:(x,y,k)=>P(k,`M${x} ${y-1.5}L${x+1.5} ${y}L${x} ${y+1.5}L${x-1.5} ${y}z`)};
const op={p:(x,y,k)=>P(k,`M${x-1.75} ${y}H${x+1.75}M${x} ${y-1.75}V${y+1.75}`),m:(x,y,k)=>P(k,`M${x-1.75} ${y}H${x+1.75}`),x:(x,y,k)=>P(k,`M${x-1.4} ${y-1.4}L${x+1.4} ${y+1.4}M${x+1.4} ${y-1.4}L${x-1.4} ${y+1.4}`)};
const T3=(rows,k)=>rows.map((r,y)=>[...r].map((ch,x)=>R(k[ch],1.5+7.5*x,1.5+7.5*y,6.5,6.5,1)).join('')).join(''),c3=(i)=>4.75+7.5*i;
const houseAt=(x,y)=>`M${x-2.25} ${y}L${x} ${y-2.5}L${x+2.25} ${y}V${y+2.25}H${x-2.25}z`,house=(x,y,k='hs')=>P(k,houseAt(x,y));
/** 퍼즐: [--f의 색상, 그림] */
const ICONS = {
  skyscraper: [225, [2,4,1,3].map((n,x)=>Array.from({length:n},(_,k)=>R(x<2?'f':'f2',x0(x),x0(3-k),4.5,4.5,.5)).join('')).join('')+P('n','M1 23H23')],
  numberlink: [15, base+way('wf',[[0,0],[0,3],[2,3]])+way('wa',[[1,2],[1,0],[3,0],[3,2]])+[[0,0],[2,3]].map(p=>O('rf',c(p[0]),c(p[1]),1.9)).join('')+[[1,2],[3,2]].map(p=>O('ra',c(p[0]),c(p[1]),1.9)).join('')],
  shikaku: [135, (()=>{const u=(i)=>[1,5.5,10,14,18.5,23][i];return [[0,2,1,3,'pu'],[3,0,2,3,'pu'],[0,0,3,2,'pg2'],[1,2,2,2,'pg2'],[3,3,2,2,'pg2'],[1,4,2,1,'pg2']].map(([x,y,w,h,k])=>`<rect class="${k}" x="${u(x)}" y="${u(y)}" width="${u(x+w)-u(x)}" height="${u(y+h)-u(y)}"/>`).join('')})()],
  hashi: [195, P('s',`M3.75 2.25H14.75M3.75 5.25H14.75M3.75 3.75V20.25M3.75 18.75H20.25M3.75 21.75H20.25M20.25 20.25V9.25`)+[[0,0],[2,0],[0,3],[3,3],[3,1]].map(p=>O('pf',c(p[0]),c(p[1]),2.6)).join('')],
  futoshiki: [285, R('v1',1.5,1.5,7.5,7.5,1)+R('v3',15,1.5,7.5,7.5,1)+R('v4',1.5,15,7.5,7.5,1)+R('v2',15,15,7.5,7.5,1)+P('s2','M13 3.5L11 5.25L13 7M11 17L13 18.75L11 20.5M3.5 13L5.25 11L7 13M17 11L18.75 13L20.5 11')],
  numbrix: [165, base+way('lk',[[0,3],[0,0],[2,0],[2,1],[1,1],[1,3],[3,3],[3,1]])+O('p',c(0),c(3),1.9)+O('i',c(3),c(1),2.3)],
  binairo: [75, T(['ynny','nyyn','nnyy','yynn'],{y:'by',n:'bn'})],
  seen: [225, T(['qfqd','dfff','qfqq','qdqd'],{q:'q',f:'ac',d:'qw'})+O('dotc',c(1),c(1),.9)],
  queens: [75, T(['aaab','aabb','ccdb','cddd'],{a:'r0',b:'r1',c:'r2',d:'r3'})+crown(1,0)+crown(3,1)+crown(0,2)+crown(2,3)],
  jigsaw: [345, T(['aaab','acbb','ccdb','cddd'],{a:'j0',b:'j1',c:'j2',d:'j3'})+edges(['aaab','acbb','ccdb','cddd'])],
  nonogram: [255, (()=>{const g=['.2121','3#.##','2.##.','3###.','1..#.'];let o='';g.forEach((r,y)=>[...r].forEach((ch,x)=>{if(ch==='.'&&!x&&!y)return;const X=1+4.5*x,Y=1+4.5*y;o+=R(!x||!y?'f2':ch==='#'?'f':'q',X,Y,3.5,3.5,.5)}));return o})()],
  kakuro: [45, T(['bccb','cwwc','cwww','bcww'],{b:'d',c:'d',w:'q'})+P('kk',[[1,0],[2,0],[0,1],[3,1],[0,2],[1,3]].map(([x,y])=>`M${x0(x)+.6} ${x0(y)+.6}L${x0(x)+3.9} ${x0(y)+3.9}`).join(''))],
  hitori: [315, T(['wbww','wwwb','bwww','wwbw'],{w:'q',b:'wl'})+[[0,0],[2,1],[1,2],[3,3]].map(p=>O('rg',c(p[0]),c(p[1]),1.95)).join('')+['cdtd','tdct','scdc','dtts'].map((r,y)=>[...r].map((ch,x)=>shape[ch](c(x),c(y),['wbww','wwwb','bwww','wwbw'][y][x]==='b'?'fw':'ac')).join('')).join('')],
  masyu: [135, base+way('wf',[[0,0],[2,0],[2,1],[3,1],[3,3],[0,3],[0,0],[1,0]])+O('mw',c(1),c(0),1.9)+O('mw',c(3),c(2),1.9)+O('mb',c(0),c(3),1.9)],
  klotski: [15, P('n','M7 23H1V1H23V23H17')+P('ex','M9 23H10M11.5 23H12.5M14 23H15')+R('k2',2.5,2.5,4,8.5,1)+R('k1',7.5,2.5,9,8.5,1)+R('k2',17.5,2.5,4,8.5,1)+R('k3',2.5,12,4,4,1)+R('k2',7.5,12,9,4,1)+R('k3',2.5,17,4,4,1)+R('k3',17.5,12,4,4,1)],
  tilt: [15, T(['wwbw','wwww','bwww','wwwb'],{w:'q',b:'sh'})+R('f',x0(1),x0(0),4.5,4.5,1)+R('vio',x0(3),x0(2),4.5,4.5,1)+R('df',x0(0)+.5,x0(3)+.5,3.5,3.5,.75)+R('dv',x0(2)+.5,x0(1)+.5,3.5,3.5,.75)],
  pipes: [225, P('pg',`M${c(0)} ${c(3)}V${c(2)}H${c(2)}V${c(3)}`)+P('wp',`M${c(1)} ${c(0)}V${c(1)}H${c(3)}V${c(0)}`)+P('wp',`M${c(3)} ${c(1)}V${c(3)}`)+O('wt',c(1),c(0),2.5)+house(c(3),c(0),'hl')+house(c(0),c(3))+house(c(2),c(3))+house(c(3),c(3),'hl')],
  tapa: [285, T(['dddw','dfdw','wwdd','fwwd'],{w:'q',d:'d',f:'q'})+[[1,1],[0,3]].map(([x,y])=>O('f',c(x)-1,c(y),.8)+O('f',c(x)+1,c(y),.8)).join('')],
  lits: [105, T(['fwww','fwwa','ffaa','wwwa'],{f:'sL',a:'sT',w:'q'})+edges(['AAAB','AABB','AABB','ABBB'])],
  chess: [45, R('cl',1,1,22,22,0)+T3(['lub','luu','lll'],{l:'lit',u:'un',b:'wl'})+P('n','M1 1H23V23H1z')+P('i',`M2.5 21.5V20.5H3V18.5H2.5V17H3.5V17.5H4V17H5V17.5H5.5V17H6.5V18.5H6V20.5H6.5V21.5z`)],
  sumpath: [165, T3(['ffq','qff','qqf'],{f:'st',q:'q'})+op.p(c3(1),c3(0),'oc')+op.x(c3(2),c3(1),'oc')+op.m(c3(0),c3(1),'om')+op.p(c3(1),c3(2),'om')+[[0,0],[1,1],[2,2]].map(([x,y])=>O('dotc',c3(x),c3(y),1.25)).join('')+[[2,0],[0,2]].map(([x,y])=>O('dotm',c3(x),c3(y),1.25)).join('')],
};

const mix = (a, n, b = 'var(--card)') => `color-mix(in srgb, ${a} ${n}, ${b})`, hue = (h) => `oklch(var(--l) var(--c) ${h})`;
const fill = (a, line) => `fill: ${a}` + (line ? `; stroke: ${line}` : ''), line = (a, w, more = '') => `fill: none; stroke: ${a}; stroke-width: ${w}${more}`;
const dash = '; stroke-dasharray: 1.4 1.6', INK = 'var(--ink)', CARD = 'var(--card)', DARK = mix(INK, '62%');
/** 클래스마다 칠하는 법 */
const PAINT = {
  f: fill('var(--f)'), f2: fill(mix('var(--f)', '32%')), st: fill('var(--f)'), d: fill(DARK), q: fill(mix('var(--line)', '38%')), i: fill(INK), dotc: fill(CARD), dotm: fill(DARK),
  n: line(INK, 1, '; stroke-linecap: square'), s: line(INK, 1.5), s2: line(INK, 1.5), ex: line(INK, 1, '; stroke-linecap: butt'), kk: line(CARD, .9), oc: line(CARD, 1.5), om: line(DARK, 1.5),
  wf: line('var(--f)', 2.5), wa: line(hue(165), 2.5), lk: line('var(--blue)', 2.5), wp: line('var(--water)', 2.5), pg: line(mix(INK, 'var(--mix-pipe)', mix('var(--line)', '25%')), 2.5),
  p: fill(CARD, INK) + '; stroke-width: 1.1', rf: fill(CARD, 'var(--f)') + '; stroke-width: 1.8', ra: fill(CARD, hue(165)) + '; stroke-width: 1.8', rg: line('var(--blue)', .7),
  v1: fill(mix('var(--f)', '22%')), v2: fill(mix('var(--f)', '45%')), v3: fill(mix('var(--f)', '72%')), v4: fill('var(--f)'),
  by: fill('oklch(calc(var(--l) + var(--bin-up)) var(--c) 80)'), bn: fill('oklch(calc(var(--l) - var(--bin-down)) var(--c) 262)'),
  ac: fill('var(--blue)'), qw: fill(mix(INK, 'var(--mix-quiet)')), wl: fill('var(--wall)'), fw: fill(mix('var(--on-ink)', '85%', 'var(--wall)')), sh: fill(mix(INK, 'var(--mix-shade)')),
  pu: fill('var(--blue)', INK), pg2: fill('var(--green)', INK), pf: fill('var(--green)', INK) + '; stroke-width: 1.1',
  r0: fill(hue(75)), r1: fill(hue(225)), r2: fill(hue(135)), r3: fill(hue(345)), j0: fill(hue(75)), j1: fill(hue(225)), j2: fill(hue(285)), j3: fill(hue(15)),
  mw: fill('var(--white-pearl)', INK), mb: fill('var(--black-pearl)', INK), k1: fill(hue(15)), k2: fill(hue(75)), k3: fill(hue(105)),
  df: line('var(--f)', 1, dash), dv: line(hue(225), 1, dash), vio: fill(hue(225)), wt: fill('var(--water)'), hl: fill('var(--water)'), hs: fill(hue(45)), sL: fill(hue(75)), sT: fill(hue(285)),
  lit: fill('var(--gold)'), un: fill(mix('var(--line)', 'var(--mix-unlit)')), cl: fill('var(--cline)'),
};
/** 아이콘에만 쓰는 색 [밝은 화면, 어두운 화면]: 판의 색상을 더 진하게 */
const OWN = {
  '--l': ['.67', '.76'], '--c': ['.145', '.14'], '--blue': ['oklch(.56 .15 255)', 'oklch(.72 .13 255)'], '--green': ['oklch(.66 .14 150)', 'oklch(.74 .14 150)'],
  '--gold': ['oklch(.87 .13 92)', 'oklch(.8 .13 92)'], '--water': ['oklch(.6 .125 230)', 'oklch(.78 .125 225)'], '--white-pearl': [CARD, INK], '--black-pearl': [INK, 'var(--paper)'],
};

/** style.css의 :root 값 [밝은 화면, 어두운 화면에서 바뀌는 것] */
function tokens(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const read = (from) => { const a = css.indexOf('{', css.indexOf(':root', from)); return Object.fromEntries([...css.slice(a, css.indexOf('}', a)).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])); };
  return [read(0), read(css.search(/@media\s*\(prefers-color-scheme:\s*dark\)/))];
}

/** 가로·세로 가장자리가 48px의 화소 격자(0.5의 배수)에 맞는지. 어긋나면 흐려지므로 멈춘다 */
function aligned(id, art) {
  const wide = (cls) => (/stroke: /.test(PAINT[cls]) ? +(/stroke-width: ([\d.]+)/.exec(PAINT[cls]) || [0, 1])[1] : 0);
  const at = (cls, v) => { const w = wide(cls) / 2; for (const e of [v - w, v + w]) if (Math.abs(e * 2 - Math.round(e * 2)) > 0.01) throw new Error(`tests/icons.js ${id}: .${cls}의 가장자리 ${e}가 화소 격자(0.5)에 안 맞습니다`); };
  for (const [, cls, ...n] of art.matchAll(/<rect class="(\w+)" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)) { const [x, y, w, h] = n.map(Number); for (const v of [x, x + w, y, y + h]) at(cls, v); }
  for (const [, cls, d] of art.matchAll(/<path class="(\w+)" d="([^"]+)"/g)) {
    let X = 0, Y = 0, from = [0, 0];
    for (const [, k, a] of d.matchAll(/([MLHVz])([^MLHVz]*)/g)) {
      const n = a.trim().split(' ').map(Number), [x, y] = k === 'H' ? [n[0], Y] : k === 'V' ? [X, n[0]] : k === 'z' ? from : n;
      if (k === 'M') from = [x, y];
      else if (x === X && y !== Y) at(cls, x);
      else if (y === Y && x !== X) at(cls, y);
      [X, Y] = [x, y];
    }
  }
}

// 되풀이되는 모양은 <defs>에 한 번만 두고 <use>로 부른다: e 칸, b 칸 16개, w 왕관, h 집
const four = [0, 1, 2, 3], uses = (list) => list.map(([x, y]) => `<use href="#e" x="${x}" y="${y}"/>`).join('');
const DEFS = `<defs><rect id="e" width="4.5" height="4.5" rx=".75"/><g id="b">${uses(four.flatMap((y) => four.map((x) => [x0(x), x0(y)])))}</g><path id="w" d="${crownAt(0, 0)}"/><path id="h" d="${houseAt(0, 0)}"/></defs>`;
/** 그림을 줄인다: 잇따른 칸은 색마다 묶어 <use>로 (서로 겹치지 않으므로 차례를 바꿔도 된다), 왕관과 집도 <use>로 */
function pack(art) {
  art = art.replace(/(?:<rect class="\w+" x="[\d.]+" y="[\d.]+" width="4\.5" height="4\.5" rx="0\.75"\/>)+/g, (run) => {
    const by = new Map();
    for (const [, cls, x, y] of run.matchAll(/class="(\w+)" x="([\d.]+)" y="([\d.]+)"/g)) by.set(cls, [...(by.get(cls) || []), [x, y]]);
    return [...by].map(([cls, list]) => (list.length === 16 ? `<use href="#b" class="${cls}"/>` : `<g class="${cls}">${uses(list)}</g>`)).join('');
  });
  for (const [id, draw] of [['w', crownAt], ['h', houseAt]]) for (const x of four) for (const y of four) art = art.replaceAll(`d="${draw(c(x), c(y))}"/>`, `d="@${id} ${c(x)} ${c(y)}"/>`);
  return art.replace(/<path class="(\w+)" d="@(\w) ([\d.]+) ([\d.]+)"\/>/g, '<use href="#$2" class="$1" x="$3" y="$4"/>').replace(/(["\s])0\./g, '$1.');
}

const GAP = 32; // 아이콘 사이: 24보다 넉넉히 떼어, 옆 아이콘의 선이 비치지 않게
/** 퍼즐 id 차례대로 세로로 놓은 SVG 파일 하나의 내용 */
exports.icons = (css, ids) => {
  const [light, dark] = tokens(css);
  for (const [k, [a, b]] of Object.entries(OWN)) { light[k] = a; dark[k] = b; }
  const by = new Map(), hues = new Map(); // 칠하는 법 → 클래스들, --f의 색상 → 아이콘들
  const used = new Set(), need = (s) => { for (const [, k] of s.matchAll(/var\((--[\w-]+)\)/g)) if (k !== '--f' && !used.has(k)) { if (!light[k]) throw new Error('없는 값 ' + k); used.add(k); need(light[k]); need(dark[k] || ''); } }; // 쓰는 값만 (값이 부르는 값까지)
  const body = ids.map((id, i) => {
    if (!ICONS[id]) throw new Error('tests/icons.js에 아이콘이 없습니다: ' + id);
    const [h, art] = ICONS[id], names = new Set([...art.matchAll(/class="([^"]+)"/g)].map((m) => m[1]));
    for (const n of names) { if (!PAINT[n]) throw new Error(id + ': 칠하는 법이 없는 클래스 ' + n); by.set(PAINT[n], (by.get(PAINT[n]) || new Set()).add('.' + n)); }
    aligned(id, art);
    const own = [...names].some((n) => PAINT[n].includes('var(--f)'));
    if (own) { hues.set(h, [...(hues.get(h) || []), '.h' + h]); need(hue(h)); }
    return `<view id="${id}" viewBox="0 ${i * GAP} 24 24"/><g${own ? ` class="h${h}"` : ''} transform="translate(0 ${i * GAP})">${pack(art)}</g>`;
  }).join('\n');
  const rules = [...by].map(([d, list]) => `${[...list]}{${d}}`).join('') + [...hues.keys()].map((h) => `.h${h}{--f:${hue(h)}}`).join('');
  need(rules);
  const put = (from) => [...used].filter((k) => from[k]).map((k) => `${k}:${from[k]}`).join(';');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 ${ids.length * GAP}"><style>:root{${put(light)}}@media (prefers-color-scheme:dark){:root{${put(dark)}}}*{stroke-linecap:round;stroke-linejoin:round}${rules.replace(/([:;]) /g, '$1')}</style>\n${DEFS}\n${body}\n</svg>\n`;
};
