# 심심풀이 퍼즐: 작업 지침

빌드 과정이 없는 정적 웹 퍼즐 21종입니다. 사용자에게 보이는 글, 커밋 메시지, 코드 주석은 한국어로 씁니다.

폴더의 지침은 [js/CLAUDE.md](js/CLAUDE.md)와 [tests/CLAUDE.md](tests/CLAUDE.md)에 있습니다. 다음 파일은 고치기 전에 해당 문서를 읽습니다.

- `index.html`, `style.css`, 색, 아이콘: [docs/화면.md](docs/화면.md)
- `js/theme/`, `js/app/theme.js`: [docs/테마.md](docs/테마.md)

## 명령

JS는 모두 `bun`과 `bunx`로 돌립니다(`node`, `npm`, `npx` 대신). CI도 같습니다.

- `bun run dev`: 개발 서버(`http://localhost:8093`)
- `bun run check`: 커밋 전에 늘 돌립니다. 만들어 적는 파일, 타입, 스테이지 진행, 퍼즐, 대비를 차례로 봅니다.
- `bun tests/stages.js`: 스테이지 고르기와 진행의 논리만 브라우저 없이 봅니다(1초쯤).
- `bun tests/check.js <퍼즐> <횟수>`: 퍼즐 하나만 봅니다.
- `bun run readme`: `style.css`, `index.html`, `js/boot.js`, `js/catalog.js`, `tests/icons.js`를 고친 뒤 돌립니다.

화면 쪽(`js/app/`, `js/common.js`, 퍼즐의 `mount`, `js/theme/`)을 고치면 다음도 돌립니다. CI는 돌리지 않습니다.

- `bun run monkey <퍼즐,…> 60`: 마구 조작하며 오류와 누수를 찾습니다. 테마를 고쳤으면 `THEME=<이름>`을 붙이고, `theme.js`나 `theme.css`를 고쳤으면 모든 테마로 돌립니다.
- `bun run race`: 두 탭, 끊긴 연결처럼 드물게만 겹치는 일을 만듭니다(1분쯤).
- `bun run stall [테마]`: 느린 휴대폰에서 0.1초 넘게 멈추는 곳을 찾습니다. 다른 검사와 함께 돌리면 값이 부풀려지므로 혼자 돌립니다.
- `bun run glow [테마]`: 색을 고쳤을 때, 어두운 화면이 내는 빛의 양을 봅니다.

오래 걸리는 측정은 한 번에 2개까지만 돌립니다.

## 늘 지킬 것

- 만들어 적는 부분은 원본을 고치고 `bun run readme`로 다시 만듭니다: README의 퍼즐 표와 퍼즐 수, `index.html`의 퍼즐 카드·첫 화면 `<style>`·첫 화면 `<script>`·CSP 해시, `icons/all.svg`.
- README의 나머지 설명(기능, 구조, 명령)은 그것을 바꾸는 커밋에서 같이 고칩니다. 접근성에 영향이 있으면 [docs/접근성-점검표.md](docs/접근성-점검표.md)도 고칩니다.
- CSP가 엄격합니다. 인라인 스크립트, `style=""`, `innerHTML` 대신 파일로 둔 스크립트와 DOM·CSSOM(`el.style.setProperty('--c', …)`)을 쓰고, 해시는 지금의 둘(`<script>` 하나, `<style>` 하나)로 둡니다.
- 색은 `:root`의 기본 색 10가지를 섞어 만듭니다. 새 hex나 rgba를 더하지 않습니다.
- 저장소는 빌드 없이 그대로 돌아야 합니다. `js/` 파일의 주소는 `js/app/dom.js`의 `urlOf`와 `scriptURL`로 만듭니다(배포하면 버전 폴더로 바뀝니다).
- 마우스, 터치, 키보드로 모두 조작할 수 있어야 합니다.
- 퍼즐은 답이 하나뿐인지 풀이기로 확인한 문제만 냅니다. 블록을 미는 퍼즐은 풀 수 있는지와 최소 수를 봅니다. 정답은 미리 정한 답과 비교하지 않고 규칙으로 판정합니다.
- 이미 있는 게임을 그대로 베끼지 않습니다.

## 저장소와 배포

- `main`에 푸시하면 GitHub Actions가 GitHub Pages로 배포합니다. 주소는 https://apps.qb20nh.dev/puzzles/ 이고 Cloudflare를 거칩니다.
- 작업 사본의 줄바꿈은 CRLF입니다(autocrlf). 여러 줄을 문자열로 찾아 바꿀 때 감안합니다.
