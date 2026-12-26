// 첫 화면(목록, 또는 퍼즐 주소로 바로 열었을 때의 빈 판)에 쓰는 규칙만 style.css에서 뽑는다. tests/readme.js가 index.html의 <style>과 CSP 해시에 적는다.
// CSS를 따로 받으면 느린 네트워크에서 한 번 더 오가야 첫 화면이 그려지므로, 첫 화면 것만 HTML에 함께 보낸다.
// 고르는 법: 목록 화면과 빈 퍼즐 화면(#play)에서 보이는 태그·클래스·id만으로 된 선택자를 남긴다. 넉넉히 남기고(모르는 꼴은 남김), 다음만 뺀다.
// @layer는 차례와 덩어리를 그대로 옮긴다: 나중에 오는 style.css와 테마가 같은 레이어에 이어진다.
//  - 거기에 없는 것을 가리키는 선택자, :has(…), :hover·:active(그 전에 style.css가 온다)
//  - 남은 규칙이 쓰지 않는 변수와 @keyframes, @starting-style
const crypto = require('crypto');

// { … } 덩어리로 나눈다: [{ head, body }], body는 글자 그대로
function blocks(css) {
  const out = [];
  let depth = 0, start = 0, open = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '"' || ch === "'") { i = css.indexOf(ch, i + 1); if (i < 0) throw new Error('닫히지 않은 따옴표'); }
    else if (ch === '{') { if (!depth++) open = i; }
    else if (ch === '}' && !--depth) { out.push({ head: css.slice(start, open).trim(), body: css.slice(open + 1, i).trim() }); start = i + 1; }
    else if (ch === ';' && !depth) {
      const head = css.slice(start, i).trim();
      if (!/^@layer\b/.test(head)) throw new Error('블록이 없는 @규칙은 다루지 않습니다: ' + head);
      out.push({ head, body: null }); start = i + 1; // 레이어의 차례
    }
  }
  if (depth || css.slice(start).trim()) throw new Error('style.css의 괄호가 맞지 않습니다');
  return out;
}
// 괄호·따옴표 밖의 sep에서만 나눈다
function split(s, sep) {
  const out = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"' || ch === "'") i = s.indexOf(ch, i + 1);
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === sep && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  out.push(s.slice(from));
  return out.map((x) => x.trim()).filter(Boolean);
}

// 첫 화면에 보이는 태그·클래스·id. 퍼즐 화면 말고 hidden인 화면과, 규칙 창 말고 닫힌 창(dialog)은 뺀다
function present(html) {
  const seen = new Set(['html', '.deep', '.playing', '.crediting', '.blank', '.board', '.boardph', '.tall', '.wide', '.loading', '.go', '.lines', 'i', '.v', '.h', '.padph', '.two', '.sum', '.sum3', '.early', '.wait', '.rwait', '.veil']); // js/boot.js가 붙이는 것
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '');
  const VOID = /^(br|hr|img|input|link|meta)$/, stack = [];
  let hidden = 0;
  for (const [, close, tag, attrs] of body.matchAll(/<(\/?)([a-z][\w-]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>/g)) {
    if (close) { const t = stack.pop(); if (t.tag !== tag) throw new Error(`index.html의 태그가 맞지 않습니다: ${t.tag} / ${tag}`); hidden -= t.off; if (tag === 'body') break; continue; }
    const off = (tag === 'dialog' && !/\sid="rulesdlg"/.test(attrs)) || (/\s(hidden|popover)(\s|=|$)/.test(attrs) && !/\sid="(play|credits)"/.test(attrs)) ? 1 : 0;
    hidden += off;
    if (!hidden) {
      seen.add(tag);
      for (const c of (/\sclass="([^"]*)"/.exec(attrs) || [, ''])[1].split(/\s+/)) if (c) seen.add('.' + c);
      const id = /\sid="([^"]*)"/.exec(attrs);
      if (id) seen.add('#' + id[1]);
    }
    if (VOID.test(tag)) hidden -= off; else stack.push({ tag, off });
  }
  return seen;
}

/** @param {string} css style.css  @param {string} html index.html  @returns {{ css: string, hash: string }} */
function critical(css, html) {
  const seen = present(html);
  const wanted = (sel) => {
    if (/:has\(|:hover|:active/.test(sel)) return false;
    const plain = sel.replace(/\[[^\]]*\]/g, '').replace(/::?[\w-]+(\([^)]*\))?/g, '');
    return (plain.match(/[.#]?[a-zA-Z][\w-]*/g) || []).every((t) => seen.has(t));
  };
  // 규칙을 고른다: { head, decls } 또는 { head, rules }
  const pick = (text) => blocks(text).map(({ head, body }) => {
    if (body === null) return { head, order: true };
    if (/^@(media|supports|layer)\b/.test(head)) { const rules = pick(body); return rules.length ? { head, rules } : null; }
    if (/^@keyframes\b/.test(head)) return { head, frames: body.replace(/\s+/g, ' ') };
    if (head[0] === '@') return null;
    const sels = split(head, ',').filter(wanted);
    return sels.length ? { head: sels.join(','), decls: split(body, ';') } : null;
  }).filter(Boolean);
  const tree = pick(css.replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, ''));
  // 쓰는 변수만 (변수가 부르는 변수까지)
  const all = [], walk = (rs) => rs.forEach((r) => { if (r.rules) walk(r.rules); else if (r.decls) all.push(...r.decls); });
  walk(tree);
  const used = new Set(), names = (d) => [...d.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]);
  let todo = all.filter((d) => !d.startsWith('--')).flatMap(names);
  while (todo.length) {
    const v = todo.pop();
    if (used.has(v)) continue;
    used.add(v);
    todo.push(...all.filter((d) => d.startsWith(v + ':')).flatMap(names));
  }
  const keep = (d) => !d.startsWith('--') || used.has(d.slice(0, d.indexOf(':')));
  const animated = (name) => all.some((d) => /^animation(-name)?:/.test(d) && new RegExp(`(^|[\\s,:])${name}($|[\\s,])`).test(d));
  const print = (rs) => rs.map((r) => {
    if (r.order) return r.head.replace(/,\s+/g, ',') + ';';
    if (r.frames) return animated(r.head.split(/\s+/)[1]) && `${r.head}{${r.frames}}`;
    const inner = r.rules ? print(r.rules) : r.decls.filter(keep).map((d) => d.replace(/\s+/g, ' ').replace(/^([\w-]+): /, '$1:')).join(';');
    return inner && `${r.head.replace(/\s+/g, ' ')}{${inner}}`;
  }).filter(Boolean).join('');
  const out = print(tree);
  if (/<\//.test(out)) throw new Error('<style> 안에 넣을 수 없는 글자가 있습니다');
  return { css: out, hash: 'sha256-' + crypto.createHash('sha256').update(out).digest('base64') };
}
module.exports = { critical, blocks, split };
