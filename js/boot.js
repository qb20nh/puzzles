// 첫 화면이 그려지기 전에 도는 작은 스크립트 (style.css보다 작아 보통 먼저 온다). 퍼즐 주소로 바로 열었을 때만 일한다
// - 목록이 잠깐 비치지 않게 숨긴다 (목록은 스크립트를 기다리지 않고 보이도록 index.html에 적혀 있다).
//   js/app/main.js가 화면을 고르면 표시를 지운다
// - 그 퍼즐에 쓸 파일을 미리 받기 시작한다 (main.js가 돌 때까지 기다리면 느린 네트워크에서 한 번 더 오간다)
(function () {
  if (location.hash.length < 2) return;
  const root = document.documentElement;
  if (root.classList.contains('routed')) return; // main.js가 먼저 화면을 골랐으면 할 일이 없다
  root.classList.add('deep');
  const m = /^#([a-z]+)\//.exec(location.hash); // 퍼즐 파일 이름은 js/<id>.js (tests/check.js가 확인)
  if (!m) return;
  const files = [m[1], 'seeds/' + m[1]];
  if (/^(skyscraper|futoshiki|numbrix|jigsaw|kakuro)$/.test(m[1])) files.push('entry'); // 숫자 입력 퍼즐 (js/catalog.js의 entry, tests/check.js가 확인)
  for (const f of files) {
    const l = document.createElement('link');
    l.rel = 'preload';
    l.as = 'script';
    l.href = 'js/' + f + '.js';
    document.head.appendChild(l);
  }
  fetch('js/worker.js').catch(() => {}); // 일꾼 파일은 preload가 이어지지 않으므로 브라우저 캐시에만 넣어 둔다
})();
