// 배포할 사이트를 만든다: bun tests/site.js [폴더, 보통 _site]
// 저장소의 파일을 그대로 복사하되, js/, icons/, style.css는 버전 폴더(v/<버전>/)에도 넣고 index.html이 그쪽을 가리키게 한다.
// 버전 폴더의 파일은 주석과 들여쓰기를 빼고 안쪽 이름을 줄이며, js/app/과 js/draw/의 모듈은 저마다 all.js 하나로 묶는다 (느린 네트워크에서 받는 양과 요청 수를 줄인다).
// 주소가 버전마다 다르므로 브라우저나 Cloudflare가 옛 파일을 갖고 있어도 새 화면에 섞이지 않는다.
// 앞선 버전의 폴더도 남겨, 옛 화면을 띄워 둔 사람이 퍼즐을 열어도 그 버전의 파일을 받는다.
// 만든 것은 커밋하지 않는다. 저장소는 이 과정 없이도 그대로 돈다
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const KEEP = 20; // 남길 버전 수
const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, '_site'));
const run = (args, input) => execFileSync('git', args, { cwd: root, maxBuffer: 1 << 29, input });
const git = (...args) => run(args);
const PARTS = ['js', 'icons', 'style.css', 'index.html', 'draw/index.html'];

/** 커밋의 파일 목록: 이름 → 내용 해시. 버전 폴더에 넣을 것(parts)에서는 작업 지침(.md)을 뺀다: 지침만 고쳐도 새 버전이 되지 않게 */
const files = (commit, parts) => Object.fromEntries(git('ls-tree', '-r', '-z', commit, '--', ...parts).toString().split('\0').filter(Boolean).map((line) => {
  const [, hash, name] = /^\S+ blob (\S+)\t(.+)$/.exec(line);
  return [name, hash];
}).filter(([name]) => parts[0] === '.' || !name.endsWith('.md')));
/** 내용 해시 → 파일 내용. 없는 것은 git을 한 번만 불러 모두 읽는다 (버전끼리 같은 파일이 많다) */
const blobs = new Map(), tiny = new Map();
const load = (hashes) => {
  const need = [...new Set(hashes)].filter((h) => !blobs.has(h));
  if (!need.length) return;
  const buf = run(['cat-file', '--batch'], need.join('\n') + '\n');
  for (let at = 0; at < buf.length;) {
    const end = buf.indexOf(10, at), [hash, , size] = buf.toString('latin1', at, end).split(' ');
    blobs.set(hash, buf.subarray(end + 1, end + 1 + +size));
    at = end + 2 + +size;
  }
};
const js = new Bun.Transpiler({ loader: 'js', minify: { whitespace: true, identifiers: true, syntax: true }, deadCodeElimination: false, trimUnusedImports: false });
const small = (name, hash) => {
  if (!tiny.has(hash)) tiny.set(hash, shrink(name, blobs.get(hash)));
  return tiny.get(hash);
};
const shrink = (name, buf) => {
  if (name.endsWith('.js')) return js.transformSync(buf.toString());
  if (name.endsWith('.css')) return buf.toString().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '\n');
  return buf;
};
const write = (dir, list, read = (name, hash) => blobs.get(hash)) => {
  load(Object.values(list));
  for (const [name, hash] of Object.entries(list)) {
    const to = path.join(dir, name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, read(name, hash));
  }
};
/** 버전 이름: 화면에 쓰는 파일들의 내용으로 정한다 (문서만 고친 배포는 같은 버전) */
const versionOf = (commit) => new Bun.CryptoHasher('sha1').update(JSON.stringify(files(commit, PARTS))).digest('hex').slice(0, 10);

/** js/app/과 js/draw/의 모듈을 저마다 all.js 하나로 묶는다. 묶기 전의 모듈도 남기되(옛 index.html을 캐시에 가진 화면이 부른다) 파일 목록에서는 뺀다 */
const bundle = async (dir, list) => {
  for (const part of ['js/app/', 'js/draw/']) {
    if (!list[part + 'main.js']) continue; // 그 화면이 없던 옛 버전
    const made = await Bun.build({ entrypoints: [path.join(dir, part, 'main.js')], format: 'esm', minify: true }), text = await made.outputs[0].text();
    fs.writeFileSync(path.join(dir, part, 'all.js'), text);
    list = Object.fromEntries([...Object.entries(list).filter(([name]) => !name.startsWith(part) || !name.endsWith('.js')), [part + 'all.js', new Bun.CryptoHasher('sha1').update(text).digest('hex')]]);
  }
  return list;
};

(async () => {
if (fs.existsSync(out)) throw new Error('이미 있는 폴더: ' + out);
write(out, files('HEAD', ['.']));
const commits = git('log', '-n', String(KEEP), '--format=%H', 'HEAD', '--', ...PARTS).toString().trim().split('\n');
const seen = new Set();
for (const c of commits) {
  const v = versionOf(c), dir = path.join(out, 'v', v);
  if (seen.has(v) || !git('show', c + ':js/app/dom.js').includes('import.meta.url')) continue; // 버전 폴더에서 돌 줄 모르는 옛 코드는 뺀다
  seen.add(v);
  const parts = files(c, ['js', 'icons', 'style.css']);
  write(dir, parts, small);
  const list = await bundle(dir, parts);
  fs.writeFileSync(path.join(dir, 'files.json'), JSON.stringify(Object.fromEntries(Object.entries(list).map(([k, h]) => [k, h.slice(0, 12)]))));
}
const version = versionOf('HEAD'), page = path.join(out, 'index.html');
if (!seen.has(version)) throw new Error('지금 버전의 폴더가 없다');
let n = 0;
// 지금 버전의 사본을 다른 주소에도 둔다: 중간 서버가 파일 하나를 붙들고 있으면 화면이 이쪽에서 받는다 (js/boot.js의 spare, js/app/loader.js)
fs.cpSync(path.join(out, 'v', version), path.join(out, 'v', version + 'b'), { recursive: true });
const html = fs.readFileSync(page, 'utf8').replace(/^\s*<!--[\s\S]*?-->\n/gm, '').replace('"js/app/main.js"', '"js/app/all.js"').replace(/^\s*<link rel="modulepreload".*\n/gm, '').replace(/(\s(?:src|href)=")((?:js\/|icons\/|style\.css)[^"]*")/g, (_, a, b) => { n++; return `${a}v/${version}/${b}`; });
fs.writeFileSync(page, html);
// 가리키는 파일이 모두 있는지
for (const [, f] of html.matchAll(/\s(?:src|href)="(v\/[^"#]+)/g)) if (!fs.existsSync(path.join(out, f))) throw new Error('없는 파일: ' + f);
if (!n) throw new Error('index.html에서 바꾼 주소가 없다');
// 그리고 찢는 화면도 같은 버전의 파일을 가리키게 한다
const drawing = path.join(out, 'draw/index.html'), sheet = fs.readFileSync(drawing, 'utf8').replace('js/draw/main.js"', 'js/draw/all.js"').replace(/(\s(?:src|href)="\.\.\/)((?:js\/|style\.css)[^"]*")/g, (_, a, b) => { n++; return `${a}v/${version}/${b}`; });
fs.writeFileSync(drawing, sheet);
for (const [, f] of sheet.matchAll(/\s(?:src|href)="(\.\.\/[^"#]+)/g)) if (!fs.existsSync(path.join(out, 'draw', f))) throw new Error('없는 파일: ' + f);
if (!sheet.includes(`../v/${version}/js/draw/all.js"`)) throw new Error('draw/index.html에서 바꾼 주소가 없다');
console.log(`버전 ${version}: 주소 ${n}개를 바꿈, 버전 폴더 ${seen.size}개`);
})();
