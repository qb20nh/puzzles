// 크레용 테마의 한글을 섞을 재료를 만든다. tests/strokes.js(획)와 tests/font.js(폭)가 부른다
// 손글씨 글꼴 넷에서 뽑은 가운데 획을 글자마다 점끼리 짝짓는다. 섞는 일은 화면이 한다: crayon-draw.js가 글자를 쓸 때마다 네 글꼴의 비율을 정한다.
// 기준이 되는 글꼴은 없다. 모든 규칙은 네 글꼴에 똑같이 쓰고, FONTS의 차례를 바꿔도 짝은 같다.
//   1. match: 짝짓기. 획의 짜임은 나머지 셋에 가장 잘 맞는 글꼴의 것을 쓰고, 네 글꼴의 평균에 다시 맞추기를 되풀이한다
//   2. sharpen: 모서리끼리 짝짓는다. 점끼리만 맞추면 섞는 동안 ㅁ이 둥글어져 '섬'이 '성'으로 보인다
//   3. part: 두 ㅂ이 가운데 세로획을 나눠 쓰는 ㅃ을 떼어 쓴 ㅃ과 섞을 수 있게 벌린다
//   4. tie: 닿는 획은 닿게, 떨어진 획은 떨어지게 한다
const fs = require('fs'), path = require('path'), { Worker, isMainThread, parentPort, workerData } = require('worker_threads');

/** 원본 (모두 SIL OFL 1.1). ㅊ과 ㅎ의 꼭지를 세로로 긋는 글꼴끼리만 섞는다: 가로로 긋는 글꼴과 섞으면 꼭지가 뭉친다 */
const FONTS = ['HakgyoansimDoldam.ttf', 'KCCDodamdodam.ttf', 'HakgyoansimNadeuri.ttf', 'GamjaFlower.ttf'];
const TALL = 80; // 셈하는 단위: 받침 있는 글자의 획 높이가 80이고 글자의 가운데가 (0, 0)이다
const EM = .00987, MIDDLE = .652; // 그 단위 하나의 크기와 글자 가운데의 높이 (글자 크기를 1로 볼 때). 줄의 길이가 Gaegu로 쓸 때와 비슷하고 숫자와 가운데가 맞는 값
const isHangul = (c) => c >= '가' && c <= '힣';

const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length, middle = (v) => [...v].sort((a, b) => a - b)[v.length >> 1], gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const box = (P) => P.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
const center = (P) => [0, 1].map((d) => mean(P.map((p) => p[d])));

/** 갈림길을 다시 잇는다: 획이 꺾이는 자리에 다른 획의 끝이 닿아 있으면, 가장 곧게 이어지는 둘을 한 획으로 하고 나머지는 거기에 닿게만 둔다. 뽑은 그대로 두면 '출'에서 ㅜ의 세로획이 ㄹ로 꺾여 들어간다 */
const relink = (S) => {
  const L = S.map((l) => l.flatMap((b, i) => { if (!i) return [b]; const a = l[i - 1], n = Math.max(1, Math.round(gap(a, b))); return Array.from({ length: n }, (_, k) => [0, 1].map((d) => a[d] + (b[d] - a[d]) * (k + 1) / n)); }));
  const way = (l, i, dir) => { const a = l[i], b = l[Math.max(0, Math.min(l.length - 1, i + dir * 7))], n = gap(a, b) || 1; return [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; }, straight = (u, v) => -(u[0] * v[0] + u[1] * v[1]);
  for (let again = true, rounds = 0; again && rounds < 6; rounds++) { again = false;
    search: for (let b = 0; b < L.length; b++) for (const e of [0, 1]) for (let a = 0; a < L.length; a++) {
      const A = L[a], B = L[b]; if (a === b || B.length < 5 || A.length < 14 || gap(A[0], A[A.length - 1]) < 5) continue;
      const q = B[e ? B.length - 1 : 0], far = A.map((p) => gap(p, q)), near = far.indexOf(Math.min(...far)); if (far[near] > 4) continue;
      let at = near, bent = 2; for (let i = Math.max(5, near - 4); i <= Math.min(A.length - 6, near + 4); i++) { const k = straight(way(A, i, -1), way(A, i, 1)); if (k < bent) { bent = k; at = i; } } // 꺾인 자리는 닿은 점에서 조금 떨어져 있을 수 있다
      if (bent > .6) continue; const v = way(B, e ? B.length - 1 : 0, e ? -1 : 1), back = straight(v, way(A, at, -1)), on = straight(v, way(A, at, 1)); if (Math.max(back, on) < Math.max(.8, bent + .3)) continue;
      const tail = e ? B : [...B].reverse(), first = A.slice(0, at + 1), last = A.slice(at); // tail: 갈림길에서 끝나는 획
      if (on > back) { L[b] = [...tail, ...last]; L[a] = first; } else { L[b] = [...first, ...[...tail].reverse()]; L[a] = last; } again = true; break search;
    }
  }
  return L;
};

/** 글꼴 하나를 읽는다: 글자 → { wide: 폭, strokes: 획들 }. 크기와 높이는 글꼴마다 같은 글자들로 맞춘다 */
const read = (file) => {
  const { open, strokesOf } = require('./strokes.js'), b = fs.readFileSync(file), font = open(b), tab = {}; for (let k = 0, n = b.readUInt16BE(4); k < n; k++) tab[b.toString('latin1', 12 + 16 * k, 16 + 16 * k)] = b.readUInt32BE(20 + 16 * k);
  const wides = b.readUInt16BE(tab.hhea + 34), wide = (c) => b.readUInt16BE(tab.hmtx + 4 * Math.min(font.glyphOf(c.charCodeAt(0)), wides - 1)) / font.em * 160;
  const same = [...'를층판을깨숫된힌집칠'].map((c) => box(strokesOf(font, c).flat())), k = TALL / mean(same.map((q) => q[3] - q[1])), mid = mean(same.map((q) => (q[1] + q[3]) / 2));
  return { wide: (c) => wide(c) * k, strokes: (c) => relink(strokesOf(font, c).map((l) => l.map(([x, y]) => [(x - wide(c) / 2) * k, (y - mid) * k]))) };
};

/** 획에 고르게 점을 놓고 떨림을 고른다 */
const dense = (l, step) => {
  const cum = [0]; for (let i = 1; i < l.length; i++) cum.push(cum[i - 1] + gap(l[i], l[i - 1])); const len = cum[l.length - 1], n = Math.max(2, Math.round(len / step) + 1), out = [];
  for (let k = 0, i = 1; k < n; k++) { const t = len * k / (n - 1); while (i < l.length - 1 && cum[i] < t) i++; const u = (t - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); out.push([0, 1].map((d) => l[i - 1][d] + (l[i][d] - l[i - 1][d]) * u)); }
  for (let r = 0; r < 2; r++) { const o = out.map((p) => [...p]); for (let i = 1; i < n - 1; i++) out[i] = [0, 1].map((d) => (o[i - 1][d] + 2 * o[i][d] + o[i + 1][d]) / 4); }
  return out;
};
/** 획들 → 점 [x, y, 방향, 획 번호] */
const cloud = (S, step) => S.flatMap((l, k) => { const d = dense(l, step); return d.map((p, i) => { const a = d[Math.max(0, i - 2)], b = d[Math.min(d.length - 1, i + 2)]; return [p[0], p[1], Math.atan2(b[1] - a[1], b[0] - a[0]), k]; }); });
const turn = (X) => { for (let i = 0; i < X.length; i++) { const at = (d) => (X[i + 2 * d]?.[3] === X[i][3] ? X[i + 2 * d] : X[i + d]?.[3] === X[i][3] ? X[i + d] : X[i]), a = at(-1), b = at(1); X[i][2] = Math.atan2(b[1] - a[1], b[0] - a[0]); } };

/** 점 P를 점 Q의 자리로 부드럽게 휜다. 처음에는 멀리, 함께 움직이고 차차 가까운 것끼리, 획마다 움직인다. 자리와 방향이 함께 맞아야 짝이다 (Coherent Point Drift를 고친 것) */
const bend = (P, Q, rounds = 46) => {
  const a = box(P), b = box(Q), size = (d) => (a[d + 2] - a[d] > 12 && b[d + 2] - b[d] > 5 ? (b[d + 2] - b[d]) / (a[d + 2] - a[d]) : 1), sx = size(0), sy = size(1);
  const B = P.map((p) => [(p[0] - (a[0] + a[2]) / 2) * sx + (b[0] + b[2]) / 2, (p[1] - (a[1] + a[3]) / 2) * sy + (b[1] + b[3]) / 2, p[2], p[3]]), X = B.map((p) => [...p]), n = X.length;
  for (let it = 0; it < rounds; it++) {
    const u = it / (rounds - 1), reach = 13 * Math.pow(1.3 / 13, u), stiff = 34 * Math.pow(3.2 / 34, u), other = u < .35 ? 1 : u < .7 ? .12 : 0, D = 1 / (2 * reach * reach); turn(X);
    const rx = new Float64Array(n), ry = new Float64Array(n), c = new Float64Array(n), row = new Float64Array(n);
    for (const q of Q) {
      let s = .06; for (let i = 0; i < n; i++) { const x = X[i], d = (x[0] - q[0]) ** 2 + (x[1] - q[1]) ** 2; if (d * D > 12) { row[i] = 0; continue; } const k = Math.cos(x[2] - q[2]); row[i] = Math.exp(-d * D) * (.04 + k * k * k * k); s += row[i]; }
      for (let i = 0; i < n; i++) if (row[i]) { const w = row[i] / s; rx[i] += w * q[0]; ry[i] += w * q[1]; c[i] += w; }
    }
    for (let i = 0; i < n; i++) if (c[i] > 1e-4) { rx[i] -= c[i] * X[i][0]; ry[i] -= c[i] * X[i][1]; } else rx[i] = ry[i] = 0;
    const move = X.map((_, i) => { let x = 0, y = 0, w = .02; for (let k = 0; k < n; k++) { const same = B[k][3] === B[i][3]; if (!same && !other) continue; const d = ((B[k][0] - B[i][0]) ** 2 + (B[k][1] - B[i][1]) ** 2) / (2 * stiff * stiff); if (d > 9) continue; const g = Math.exp(-d) * (same ? 1 : other); x += g * rx[k]; y += g * ry[k]; w += g * c[k]; } return [x / w, y / w]; });
    move.forEach((m, i) => { X[i][0] += m[0] * .8; X[i][1] += m[1] * .8; });
  }
  const near = (p, S) => Math.min(...S.map((q) => gap(p, q))), to = X.map((p) => near(p, Q)), from = Q.map((p) => near(p, X)).sort((x, y) => x - y); let most = 0;
  for (let k = 0; k <= X[n - 1][3]; k++) { const long = (S) => { let s = 0; for (let i = 1; i < n; i++) if (S[i][3] === k && S[i - 1][3] === k) s += gap(S[i], S[i - 1]); return s; }, r = (long(X) + 4) / (long(B) + 4); most = Math.max(most, r, 1 / r); }
  return { x: X.map((p) => [p[0], p[1]]), off: mean(to) + mean(from) + .3 * from[Math.floor(from.length * .95)] + 2 * (most - 1) };
};

/** 서로 닿은 획끼리 묶는다 → 획마다 묶음 번호 */
const groups = (L, near = 4) => { const g = L.map((_, i) => i), top = (i) => (g[i] === i ? i : top(g[i])); L.forEach((A, a) => L.forEach((B, b) => { if (b > a && top(a) !== top(b) && A.some((p) => B.some((q) => gap(p, q) < near))) g[top(b)] = top(a); })); return L.map((_, i) => top(i)); };
const isTwin = (c) => Math.floor((c.charCodeAt(0) - 0xac00) / 588) === 8; // 첫소리가 ㅃ
/** 1. 네 글꼴의 획을 짝짓는다 → { k: 점마다 획 번호, x: 글꼴마다 점들, from: 획의 짜임을 가져온 글꼴 } */
const match = (all, c) => {
  const rough = all.map((s) => cloud(s, 3.6)), fine = all.map((s) => cloud(s, 1.8)), score = all.map((_, a) => mean(rough.filter((_, b) => b !== a).map((Q) => Math.min(6, bend(rough[a], Q, 20).off))));
  const lumps = all.map((l) => (isTwin(c) ? new Set(groups(l.map((q) => dense(q, 2)))).size : 0)), able = score.map((v, i) => (lumps[i] === Math.max(...lumps) ? v : Infinity)), from = able.indexOf(Math.min(...able)); // ㅃ은 두 ㅂ을 떼어 쓴 글꼴의 짜임으로
  let P = cloud(all[from], 2.6), fits = [];
  for (let pass = 0; pass < 3; pass++) { fits = fine.map((Q) => bend(P, Q, pass < 2 ? 30 : 46)); const good = fits.filter((q) => q.off < 8), use = good.length > 1 ? good : fits; P = P.map((p, i) => [mean(use.map((q) => q.x[i][0])), mean(use.map((q) => q.x[i][1])), 0, p[3]]); if (pass < 2) turn(P); }
  return { k: P.map((p) => p[3]), x: fits.map((q) => q.x), from };
};
const strokesIn = (k) => { const S = []; k.forEach((v, i) => { if (i && v === k[i - 1]) S[S.length - 1].push(i); else S.push([i]); }); return S; };
/** 점을 골라 남기고 획의 번호를 다시 매긴다 */
const sift = (o, keep, least) => { const size = {}; o.k.forEach((v, i) => { if (keep[i]) size[v] = (size[v] || 0) + 1; }); const on = o.k.flatMap((v, i) => (keep[i] && size[v] >= least ? [i] : [])); return { k: on.map((i) => o.k[i]), x: o.x.map((X) => on.map((i) => X[i])), from: o.from, mark: on.map((i) => o.mark?.[i]) }; };

/** 점들에 맞는 곧은 줄: [지나는 점, 방향, 벗어난 정도] */
const line = (P) => {
  const c = center(P); let a = 0, b = 0, e = 0; for (const p of P) { a += (p[0] - c[0]) ** 2; b += (p[0] - c[0]) * (p[1] - c[1]); e += (p[1] - c[1]) ** 2; } const t = .5 * Math.atan2(2 * b, a - e), z = P[P.length - 1], s = Math.cos(t) * (z[0] - P[0][0]) + Math.sin(t) * (z[1] - P[0][1]) < 0 ? -1 : 1, u = [s * Math.cos(t), s * Math.sin(t)];
  return /** @type {[number[], number[], number]} */ ([c, u, Math.sqrt(mean(P.map((p) => ((p[0] - c[0]) * u[1] - (p[1] - c[1]) * u[0]) ** 2)))]);
};
/** ㅇ과 ㅎ의 동그라미인가: 닫힌 획이 글자의 어디에 있는지로 안다 */
const isRing = (c, P, all) => { const s = c.charCodeAt(0) - 0xac00, end = s % 28, q = box(P), w = box(all); return end && (q[1] + q[3]) / 2 > w[1] + (w[3] - w[1]) * .6 ? [6, 21, 27].includes(end) : [11, 18].includes(Math.floor(s / 588)); };

/** 2. 없는 선을 끊고 모서리를 맞춘다 */
const sharpen = (c, o, all) => {
  const ink = all.map((S) => S.flatMap((l) => l.flatMap((b, i) => { if (!i) return [b]; const a = l[i - 1], n = Math.max(1, Math.ceil(gap(a, b))); return Array.from({ length: n }, (_, k) => [0, 1].map((d) => a[d] + (b[d] - a[d]) * (k + 1) / n)); })));
  const near = (p, Q) => { let least = Infinity, at = Q[0]; for (const q of Q) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d < least) { least = d; at = q; } } return /** @type {[number, number[]]} */ ([Math.sqrt(least), at]); };
  const most = o.x.length / 2, ghost = o.k.map((_, i) => o.x.filter((X, f) => near(X[i], ink[f])[0] > 2.6).length > most); // 절반 넘는 글꼴에서 잉크가 없는 곳을 지나면 가짜로 이은 선이다
  let id = 0; o = sift({ ...o, k: o.k.map((v, i) => (i && (v !== o.k[i - 1] || ghost[i - 1] && !ghost[i]) ? ++id : id)) }, ghost.map((g) => !g), 3);
  // 닫힌 획(ㅁ)은 ㅇ과 갈리도록 조금 굴린 것도 모서리로 본다. 열린 획은 정말 꺾인 곳만, 짧게 재서 본다: ㄹ은 꺾이는 곳 사이가 짧아 길게 재면 다음 꺾임까지 섞인다
  for (const I of strokesIn(o.k)) {
    const m = I.length; if (m < 6) continue; const P = I.map((i) => center(o.x.map((X) => X[i]))), shut = m > 9 && middle(o.x.map((X) => gap(X[I[0]], X[I[m - 1]]))) < 7, at = (e) => I[shut ? (e % (m - 1) + m - 1) % (m - 1) : e]; if (shut && isRing(c, P, o.x.flat())) continue; const [skip, reach, least, off, wide] = shut ? [3.8, 15, 8.5, 2.9, 8] : [1.5, 7.5, 5, 1.1, 3];
    /** e번째 점 둘레의 모서리: 양쪽 팔에 곧은 줄을 맞춰 만나는 점 */
    const corner = (f, e) => {
      const X = o.x[f], arm = (dir) => { const arms = []; let len = 0, p = X[at(e)]; for (let k = 1; k < 9; k++) { const j = e + dir * k; if (!shut && (j < 0 || j >= m)) break; const q = X[at(j)]; len += gap(p, q); p = q; if (len > skip && len < reach + .5) arms.push(near(q, ink[f])[1]); if (len >= reach) break; } return len < least ? [] : arms; }, A = arm(-1), B = arm(1); if (A.length < 2 || B.length < 2) return null; // 획 끝의 짧은 삐침은 모서리가 아니다
      const [a, u, ea] = line(A), [b, v, eb] = line(B), cross = u[0] * v[1] - u[1] * v[0]; if (Math.abs(cross) < .5) return null; const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / cross, p = [a[0] + u[0] * t, a[1] + u[1] * t];
      return { p, turn: Math.acos(Math.max(-1, Math.min(1, -(u[0] * v[0] + u[1] * v[1])))), off: near(p, ink[f])[0], far: gap(p, X[at(e)]), wavy: Math.max(ea, eb) };
    };
    const sharp = (q) => q && q.turn > .82 && q.off < off && q.far < wide && q.wavy < 1.4, soft = (q) => (shut ? q && q.turn > .6 && q.off < 5 && q.far < 9 : sharp(q)), round = (a, b) => { const d = Math.abs(a - b); return shut ? Math.min(d, m - 1 - d) : d; };
    const found = I.map((_, e) => (shut && e === m - 1 ? [] : o.x.map((_, f) => corner(f, e)).filter(sharp))), far = found.map((v) => mean(v.map((q) => q.far))), marks = [];
    for (const e of found.map((_, e) => e).filter((e) => found[e].length >= Math.ceil(o.x.length * .4)).sort((a, b) => (shut ? found[b].length - found[a].length : 0) || far[a] - far[b])) if (marks.length < (shut ? 4 : 9) && marks.every((g) => round(g, e) > (shut ? Math.max(3, (m - 1) / 7) : 3))) marks.push(e);
    if (!marks.length) continue; marks.sort((a, b) => a - b); for (const e of marks) o.mark[at(e)] = true;
    const spots = o.x.map((_, f) => marks.map((e) => corner(f, e))), dull = spots.map((s) => s.filter((q) => !sharp(q)).length > Math.max(1, marks.length / 2 - .1) || !s.every(soft));
    o.x.forEach((X, f) => { const Y = X.map((p) => p); marks.forEach((e, j) => { if (!soft(spots[f][j])) return; const { p } = /** @type {{ p: number[] }} */ (spots[f][j]);
      for (const dir of [-1, 1]) { let room = shut ? Infinity : (dir > 0 ? m - 1 - e : e) * 2; for (const g of marks) if (g !== e) { let d = (g - e) * dir; if (shut) d = (d + m - 1) % (m - 1); if (d > 0) room = Math.min(room, d); } const n = Math.max(1, Math.min(shut ? 4 : 2, Math.floor(room / 2))), q = X[at(e + dir * n)]; if (q) for (let k = 0; k < n; k++) Y[at(e + dir * k)] = [0, 1].map((d) => p[d] + (q[d] - p[d]) * k / n); } });
      if (shut) Y[I[m - 1]] = [...Y[I[0]]]; o.x[f] = Y; });
    // 이 획을 둥글게 굴리는 글꼴은 크기와 자리만 섞고, 모양은 모서리가 있는 글꼴들의 평균을 따른다
    if (!shut) continue; if (marks.length === 4) for (const X of o.x) marks.forEach((e, j) => { const n = (marks[(j + 1) % 4] - e + m - 1) % (m - 1), a = X[at(e)], b = X[at(e + n)]; for (let k = 1; k < n; k++) { const p = X[at(e + k)]; X[at(e + k)] = [0, 1].map((d) => p[d] * .3 + (a[d] + (b[d] - a[d]) * k / n) * .7); } if (j === 3) X[I[m - 1]] = [...X[I[0]]]; }); // ㅁ의 변은 곧게: 글꼴에 따라 있는 삐침이 섞여 울퉁불퉁해진다
    const keen = o.x.filter((_, f) => !dull[f]); if (keen.length > 1 && keen.length < o.x.length) { const form = I.map((i) => center(keen.map((X) => X[i]))), a = box(form); o.x.forEach((X, f) => { if (!dull[f]) return; const b = box(I.map((i) => X[i])); I.forEach((i, e) => { X[i] = [0, 1].map((d) => (a[d + 2] - a[d] > 4 ? b[d] + (form[e][d] - a[d]) * (b[d + 2] - b[d]) / (a[d + 2] - a[d]) : form[e][d] + (b[d] + b[d + 2] - a[d] - a[d + 2]) / 2)); }); }); }
  }
  return o;
};

/** 3. ㅃ: 가운데 세로획을 나눠 쓰는 글꼴의 두 ㅂ을, 떼어 쓰는 글꼴들만큼 벌린다. 그대로 섞으면 세로획 둘이 겹쳐 뭉친다 */
const part = (c, o) => {
  if (!isTwin(c)) return o; const S = strokesIn(o.k), g = groups(S.map((I) => I.map((i) => o.x[o.from][i]))), edge = (X, n) => box(S.flatMap((I, s) => (g[s] === n ? I.map((i) => X[i]) : []))), all = box(o.x[o.from]), [a, b] = [...new Set(g)].filter((n) => edge(o.x[o.from], n)[1] < (all[1] + all[3]) / 2).sort((m, n) => edge(o.x[o.from], m)[0] - edge(o.x[o.from], n)[0]);
  const wide = o.x.map((X) => edge(X, b)[0] - edge(X, a)[2]), want = mean(wide.filter((v) => v > 4));
  o.x.forEach((X, f) => { const move = (want - wide[f]) / 2, A = edge(X, a), B = edge(X, b); if (wide[f] > 4) return; S.forEach((I, s) => { if (g[s] === a || g[s] === b) I.forEach((i) => { const p = X[i]; X[i] = [g[s] === a ? p[0] - (p[0] - A[0]) / (A[2] - A[0]) * move : p[0] + (B[2] - p[0]) / (B[2] - B[0]) * move, p[1]]; }); }); });
  return o;
};
/** 4. 절반 넘는 글꼴에서 떨어진 곳은 끊고, 닿은 곳은 모든 글꼴에서 닿게 옮긴다. 어떤 비율로 섞어도 그대로 닿는다 */
const tie = (o) => {
  let id = 0; const gaps = o.k.map((_, i) => (i ? o.x.map((X) => gap(X[i], X[i - 1])) : [0])); o = sift({ ...o, k: o.k.map((v, i) => (i && (v !== o.k[i - 1] || gaps[i].filter((d) => d > 6).length >= o.x.length / 2 || mean(gaps[i]) > 8) ? ++id : id)) }, o.k.map(() => true), 2);
  const S = strokesIn(o.k), Z = o.x.map((X) => S.map((I) => I.map((i) => [...X[i]]))), half = Z.length / 2, touch = [], shut = S.map((I, s) => I.length > 6 && Z.filter((L) => gap(L[s][0], L[s][I.length - 1]) < 5.2).length > half);
  S.forEach((I, a) => { if (!shut[a]) for (const e of [0, 1]) { let best = null; S.forEach((B, b) => { if (a === b) return; const d = Z.map((L) => { const q = L[a][e ? I.length - 1 : 0], far = L[b].map((p) => gap(p, q)), least = Math.min(...far); return [least, far.indexOf(least) / (B.length - 1)]; }), hit = d.filter((z) => z[0] < 5.2), off = middle(d.map((z) => z[0])); if (hit.length > half && (!best || off < best.off)) best = { a, e, b, t: Math.round(middle(hit.map((z) => z[1])) * (B.length - 1)) / (B.length - 1), off }; }); if (best) touch.push(best); } });
  const pull = (l, e, to) => { const n = l.length, h = Math.min(n - 1, Math.max(1, Math.round(n * .45))), from = l[e ? n - 1 : 0], d = [to[0] - from[0], to[1] - from[1]]; if (Math.hypot(d[0], d[1]) > 14) return; for (let k = 0; k < h; k++) { const p = l[e ? n - 1 - k : k], w = 1 - k / h; p[0] += d[0] * w; p[1] += d[1] * w; } };
  for (const L of Z) { shut.forEach((yes, s) => { if (yes) { const l = L[s], mid = center([l[0], l[l.length - 1]]); pull(l, 0, mid); pull(l, 1, mid); } });
    // 닿는 높이는 글꼴마다 다르다. 붙는 획을 휘지 않고, 받는 획의 점들을 제 획을 따라 밀어 몇 번째 점에 닿는지를 맞춘다. 끝과 모서리는 움직이지 않는다
    S.forEach((I, b) => { const l = L[b], n = l.length, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + gap(l[i], l[i - 1])); const pins = new Map([[0, 0], [n - 1, cum[n - 1]]]); I.forEach((i, e) => { if (o.mark[i]) pins.set(e, cum[e]); });
      for (const q of touch) if (q.b === b && q.t > .04 && q.t < .96) { const at = Math.round(q.t * (n - 1)); if (pins.has(at)) continue; const p = L[q.a][q.e ? L[q.a].length - 1 : 0], low = Math.max(...[...pins.keys()].filter((k) => k < at)), high = Math.min(...[...pins.keys()].filter((k) => k > at)); let least = Infinity, s = cum[at];
        for (let i = 1; i < n; i++) { const d = [l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]], w = Math.max(0, Math.min(1, ((p[0] - l[i - 1][0]) * d[0] + (p[1] - l[i - 1][1]) * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1))), far = Math.hypot(l[i - 1][0] + d[0] * w - p[0], l[i - 1][1] + d[1] * w - p[1]); if (far < least) { least = far; s = cum[i - 1] + (cum[i] - cum[i - 1]) * w; } }
        const from = /** @type {number} */ (pins.get(low)), to = /** @type {number} */ (pins.get(high)); pins.set(at, Math.max(from + (to - from) * .1, Math.min(to - (to - from) * .1, s))); }
      const keys = [...pins.keys()].sort((x, y) => x - y); L[b] = l.map((_, i) => { const h = Math.max(1, keys.findIndex((k) => k >= i)), low = keys[h - 1], high = keys[h], from = /** @type {number} */ (pins.get(low)), to = /** @type {number} */ (pins.get(high)), s = from + (cum[i] - cum[low]) / ((cum[high] - cum[low]) || 1) * (to - from); let j = 1; while (j < n - 1 && cum[j] < s) j++; const w = (s - cum[j - 1]) / ((cum[j] - cum[j - 1]) || 1); return [0, 1].map((d) => l[j - 1][d] + (l[j][d] - l[j - 1][d]) * w); }); });
    for (let round = 0; round < 3; round++) for (const { a, e, b, t } of touch) { const A = L[a], B = L[b], u = t * (B.length - 1), i = Math.min(B.length - 2, Math.floor(u)), to = [0, 1].map((d) => B[i][d] + (B[i + 1][d] - B[i][d]) * (u - i)); if ((t < .04 || t > .96) && !shut[b]) { const mid = center([A[e ? A.length - 1 : 0], to]); pull(A, e, mid); pull(B, t > .5 ? 1 : 0, mid); } else pull(A, e, to); } }
  return Z;
};
/** 네 글꼴에서 함께 점을 줄인다 (Douglas-Peucker): 어느 글꼴에서도 far보다 벗어나지 않는 점만 뺀다 */
const less = (L, from, to, far) => { let k = 0, most = 0; for (let i = from + 1; i < to; i++) for (const l of L) { const a = l[from], b = l[to], n = gap(a, b), d = n < 1 ? gap(l[i], a) : Math.abs((b[0] - a[0]) * (a[1] - l[i][1]) - (a[0] - l[i][0]) * (b[1] - a[1])) / n; if (d > most) { most = d; k = i; } } return most > far ? [...less(L, from, k, far).slice(0, -1), ...less(L, k, to, far)] : [from, to]; };

const readAll = (dir) => FONTS.map((f) => read(path.join(dir, f)));
/** 글자의 폭 (글자 크기를 1로 볼 때): 네 글꼴의 평균 @returns {Record<string, number>} */
exports.widths = (dir, letters) => { const fonts = readAll(dir); return Object.fromEntries(letters.filter(isHangul).map((c) => [c, mean(fonts.map((f) => f.wide(c))) * EM])); };
/** 글자마다 획들. 획은 글꼴마다의 점들이고 점은 글자 크기를 1로 볼 때의 자리다 @returns {Promise<Record<string, number[][][][]>>} */
exports.blend = async (dir, letters) => {
  const list = letters.filter(isHangul), n = Math.max(1, require('os').availableParallelism() >> 1);
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((done, fail) => { const w = new Worker(__filename, { workerData: { dir, list: list.filter((_, k) => k % n === i) } }); w.once('message', done); w.once('error', fail); })));
  const all = Object.assign({}, ...parts); return Object.fromEntries(list.map((c) => [c, all[c]]));
};
if (!isMainThread && workerData?.list) {
  const fonts = readAll(workerData.dir), out = {};
  for (const c of workerData.list) {
    const all = fonts.map((f) => f.strokes(c)), lost = all.findIndex((s) => !s.length); if (lost >= 0) throw Error(`${FONTS[lost]}에 '${c}'가 없습니다`);
    const half = mean(fonts.map((f) => f.wide(c))) / 2, Z = tie(part(c, sharpen(c, match(all, c), all)));
    out[c] = Z[0].map((l, s) => { const L = Z.map((X) => X[s]), on = less(L, 0, l.length - 1, .9); return L.map((q) => on.map((i) => [(q[i][0] + half) * EM, MIDDLE + q[i][1] * EM])); });
  }
  /** @type {import('worker_threads').MessagePort} */ (parentPort).postMessage(out);
}
Object.assign(exports, { FONTS, isHangul });
