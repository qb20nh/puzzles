# 심심풀이 퍼즐: 작업 지침

빌드 과정이 없는 정적 웹 퍼즐 21종입니다. 사용자에게 보이는 글, 커밋 메시지, 코드 주석은 한국어로 씁니다.

## 명령 (JS는 모두 bun)

- `node`, `npm`, `npx`는 쓰지 않고 `bun`과 `bunx`를 씁니다. CI도 bun을 씁니다.
- `bun run dev`: 개발 서버를 `http://localhost:8093`에서 띄웁니다. `.claude/launch.json`의 `puzzles`와 같습니다.
- `bun run check`: 커밋 전에 꼭 돌립니다. README 표와 `index.html` 퍼즐 카드·첫 화면 CSS·첫 화면 스크립트 만들기(`tests/readme.js`), 타입 검사(`tsc`), 퍼즐 검사(`tests/check.js`), 명도 대비 검사(`tests/contrast.js`)를 차례로 돌립니다.
- README는 늘 지금 상태에 맞게 고쳐 둡니다. 퍼즐 표와 퍼즐 수는 `tests/readme.js`가 `js/catalog.js`와 각 퍼즐의 `diffs`에서 만들므로 손으로 고치지 않습니다(CI가 `--check`로 확인). 그 밖의 설명(기능, 구조, 명령)은 바꿀 때마다 같은 커밋에서 같이 고칩니다.
- 화면 쪽(`js/app/`, `js/common.js`, 퍼즐의 `mount`)을 고치면 `bun run monkey <퍼즐,…> 60`을 돌립니다. 진짜 크롬에서 마구 조작하며 오류·되돌리기·창·앞뒤로 가기·누수·망가진 저장값을 봅니다(`tests/monkey.js`). 크롬은 `tests/browser.js`로만 띄웁니다(빈 프로필로 띄우면 Windows 계정이 잠길 수 있음).
- 퍼즐 하나만 볼 때는 `bun tests/check.js <퍼즐> <횟수>`, 난이도를 잴 때는 `bun tests/difficulty.js`를 씁니다.
- 스테이지 1~999는 `js/seeds/<퍼즐>.js`의 미리 고른 씨앗으로 만듭니다. 생성기를 고쳐 판이 바뀌면 그 퍼즐을 `bun tests/seeds.js grade`로 다시 재고 `pick`으로 다시 고른 뒤 `time`으로 모든 스테이지가 0.1초 안인지 봅니다. 시간은 Windows 절전 모드에 터보를 끈 채 잽니다 (몇 시간 걸릴 수 있음).
- 생성기의 "답이 하나뿐인가" 확인은 `PZ.counter`/`PZ.uniq`로 감쌉니다 (앱은 표의 씨앗을 어림으로 빨리 만들고, 고를 때 어림이 끝까지 센 답과 다른 씨앗을 뺍니다). 만드는 데 오래 걸리는 값 하나는 퍼즐의 `hint`로 표에 적을 수 있습니다 (`PZ.hint`).
- 시간이 오래 걸리는 측정은 한 번에 2개까지만 돌립니다.

## 구조

- `index.html`: CSP가 엄격합니다. `script-src 'self'`와 첫 화면 `<script>`(`js/boot.js`) 하나의 해시, `style-src 'self'`와 첫 화면 `<style>` 하나의 해시, Trusted Types `pz`를 씁니다. 해시를 더 늘리지 않습니다.
  - 인라인 스크립트, `style=""` 속성, `innerHTML`은 쓰지 않습니다.
  - 요소마다 다른 값은 JS에서 CSSOM(`el.style.setProperty('--c', …)`)으로 넘깁니다.
  - 첫 화면 `<script>`는 `js/boot.js`에서 주석과 들여쓰기만 뺀 것입니다. `tests/readme.js`가 해시와 함께 적으므로 손으로 고치지 않습니다. `js/boot.js`의 주석은 `// `로만 씁니다.
  - 첫 화면 `<style>`과 CSP의 해시는 `tests/critical.js`가 `style.css`에서 뽑은 것을 `tests/readme.js`가 적습니다. 손으로 고치지 않습니다. `style.css`나 첫 화면 마크업을 고치면 `bun run readme`를 돌립니다(CI가 `--check`로 확인).
  - 좁은 화면의 첫 장면은 카드 앞 세 장만 그리고 나머지 글자는 `later` 애니메이션(`style.css`)으로 조금 뒤에 나눠 그립니다. 처음 보는 한글 글자마다 배치 시간이 들기 때문입니다. `content-visibility`를 카드 상자에 걸면 크롬이 레이아웃 이동으로 잘못 세므로 카드 안의 글에만 겁니다.
  - 전체 `style.css`는 바닥글 뒤에 둡니다. 목록이 이 파일을 기다리지 않게 하기 위해서입니다.
  - 퍼즐 카드는 `tests/readme.js`가 `js/catalog.js`에서 만들어 적습니다. 손으로 고치지 않습니다.
  - `<head>`에 막는 스크립트(`async`·`defer`·`module`이 아닌 것)를 두지 않습니다. CSP가 `<meta>`에 있어 크롬이 뒤의 파일을 미리 찾지 못해 첫 화면이 한 번 더 오가는 만큼 늦어집니다.
  - `js/app/`에 모듈을 더하거나 빼면 `modulepreload` 목록도 맞춥니다.
- `js/common.js`: 공통 `PZ` 도우미입니다(색 팔레트, `PZ.crisp` 등).
- `js/boot.js`: 퍼즐 주소로 바로 열 때 목록 대신 빈 판과 "불러오는 중" 표지를 보이고 퍼즐 파일을 미리 받는 작은 스크립트입니다. 처음 여는 퍼즐이면 규칙 창도 목표 한 줄만 넣어 바로 열고, 나머지는 `js/app/rules.js`의 `fillEarly`가 채웁니다. 첫 장면에는 그림자·그러데이션·도는 그림을 두지 않습니다(처음 그릴 때 0.4초쯤 더 듭니다). 목표 한 줄이 창에서 가장 큰 글이어야 합니다(LCP가 늦은 글로 옮겨 가지 않게). 목록에서 들어갈 때도 같은 빈 판을 씁니다(`pzBlank`). 모든 화면이 이것을 함께 받으므로 작게 둡니다. 숫자 입력 퍼즐 목록은 `js/catalog.js`의 `entry`와, 칸 수 표(`CELLS`)는 각 퍼즐의 실제 판과 같아야 합니다(`tests/check.js`가 확인).
- 그리기와 배터리: 판은 `board.clear()`로 시작해 처음부터 다 그리듯 적습니다. 지난번과 똑같은 요소는 `PZ.redraw`가 그대로 두고 달라진 것만 바꿉니다.
  - 그래서 `clear`를 쓰는 퍼즐은 그린 요소를 변수에 쥐고 있다가 고치지 않습니다. 그린 직후 판에서 요소를 찾을 때는 먼저 `board.flush()`를 부릅니다.
  - 새 판은 빈 판 뒤에서 조각조각 놓습니다(`js/app/session.js`의 `behind`). 한 번에 놓는 양은 걸린 시간을 보고 정합니다. `mount`는 나눌 수 없으므로 칸마다 요소를 만들지 말고 바탕 하나와 `PZ.cellLines`로 그려 짧게 둡니다.
  - 창(`dialog`)은 `showModal()` 대신 `show()`와 가림막(`.shade`)으로 엽니다. `showModal()`과 판에 거는 `inert`는 판의 모든 요소를 다시 계산하게 해 느린 휴대폰이 멈춥니다. 초점 가두기·Esc·바깥 누르기는 `js/app/dom.js`의 `dialogs`가 맡습니다. 누르는 동안에는 창을 열지 않습니다(손을 뗄 때 브라우저가 닫습니다).
  - 판을 통째로 바꾸기 전에는(되돌리기 등) `js/app/session.js`의 `settle`로 하던 끌기를 끝맺습니다.
  - `:has()`는 쓰지 않습니다. 판에서 무엇이 바뀔 때마다 브라우저가 화면 전체의 모양을 다시 계산합니다. 지금 보이는 화면은 `<html>`의 `.playing`·`.crediting`, 빈 판은 `#board.blank`로 압니다.
  - 끝없이 도는 애니메이션은 "불러오는 중" 표지와 판(`PZ.board`) 안에만 씁니다. 판 안의 것은 CSS에 `infinite`로 적기만 하면 `PZ.calm`이 저절로 맡아, 조작이 4초 없으면 멈춰 둔 채 1초에 다섯 번만 넘깁니다. `steps()`는 덜 바뀌어 보여도 일을 줄이지 못합니다. 매초 바뀌는 글자는 글자 마디의 내용(`data`)만 고칩니다.
- `js/catalog.js`: 퍼즐 목록입니다.
- `icons/all.svg`: 목록 카드의 아이콘을 모두 담은 한 파일입니다(카드는 `all.svg#svgView(viewBox(…))`, 주소는 `tests/icons.js`의 `iconOf`가 만듭니다). 따로 두면 느린 3G에서 앱 파일이 0.7초 늦어지고, 서비스 워커가 못 받은 것은 오프라인에서 비므로 나누지 않습니다. `tests/sheet.js`가 되풀이를 줄여 적고, 적는 차례는 `tests/pack.js`가 찾아 `tests/order.json`에 적습니다. 배포 서버가 보내는 크기(brotli, zstd)를 2,048바이트 안으로 지키되, 줄이려고 색이나 테두리를 바꾸지 않습니다. 서버의 압축은 bun의 기본값과 달라서 `tests/pack.js`의 설정으로 재고, 배포한 뒤 `curl -H "Accept-Encoding: zstd"`(와 `br`)로 확인합니다. `tests/icons.js`(모양 `ICONS`, 색 `PAINT`)를 고치고 `bun run readme`로 만듭니다. 기본 색은 `style.css`에서 읽습니다. 숫자 없이 도형만 쓰고 색상은 실제 판과 맞춥니다.
- `js/app/*.js`: 화면을 담당하는 ES 모듈입니다.
- `js/theme/`: 사용자가 테마 창에서 골라야만 받는 테마들입니다(HTML-in-Canvas, 크롬 157부터). 고르기, 받기, 켜고 끄기는 `js/app/theme.js`가 맡습니다. 기본 화면은 이 폴더를 받지 않아야 하고, 테마를 껐을 때 화면이 기본과 똑같아야 합니다.
  - 같이 쓰는 것은 `theme.js`(요소 옮기기, 그리기, 움직임, 화면 바꾸기), `theme.css`(배치와 준비용 조각), `noise.bin`에 둡니다. 글꼴은 테마마다 `<이름>*.woff2`로 따로 둡니다. 테마마다 다른 것만 `<이름>.js`(`Skin` 하나: 띄울 것, 셰이더, 색, 용수철)와 `<이름>.css`에 둡니다. 지금은 `glass`(유리)와 `material`(머티리얼)이 있습니다.
  - 새 테마는 두 파일을 만들고 `js/app/theme.js`의 `THEMES`에 한 줄을 더합니다. 다른 테마에도 쓸 기능은 `theme.js`에 넣고 `Skin`의 값으로 켭니다.
  - `theme.js`는 앱 모듈을 부르지 않습니다(배포 때 앱이 `all.js`로 묶이므로). 필요한 것은 `start`의 인자나 이벤트(`pz-view`, `pz-look`)로 받습니다.
  - 받기와 셰이더 번역은 `ready()`에서 다 끝낸 다음 화면을 넘겨받습니다. `startViewTransition`은 바뀌는 동안 누른 것을 버리므로 쓰지 않습니다.
  - 움직임과 자리는 `tick`(rAF), 그림은 `draw`(`paint` 이벤트)가 맡습니다. 바뀐 것이 있을 때만 그리고, 가만히 있으면 0번 그립니다.
  - 화면을 바꾸는 동안에는 모든 것이 바뀌는 상자 안에 있어야 합니다(`grow`: 카드가 커져 판이 됨). 머리와 아래 단추는 `ride`가 상자와 함께 움직이고, 끝나면 옅어지게 두지 말고 바로 거둡니다. 화면 아래에 닿는 창은 아래에서 올라옵니다(`rise`).
  - 제자리에 있어야 하는 막대 바탕은 `page`가 아니라 `over`에 그립니다. `page`에 그리면 끝에서 늘어날 때(`bend`) 함께 늘어나고 카드가 그 위에 보입니다.
  - 창이 자라는 동안 글과 단추는 마지막 자리에 두고 바탕만 움직입니다. 가릴 때는 `clip-path` 대신 마스크를 씁니다(오린 곳을 누르면 창 바깥을 누른 것이 됩니다).
  - 캔버스가 모양을 그리는 단추(`skin.inside`)는 CSS의 바탕, 그림자, 변형을 `:hover`와 `:active`에서도 없앱니다. 남기면 모양이 둘로 보입니다.
  - 마지막에 블루 노이즈(`noise.bin`, `tests/noise.js`)로 디더링합니다. 중간 그림을 8비트로 줄이지 않습니다.
  - 크롬은 처음 그리는 모양마다 그래픽 쪽이 0.1~1초 멈춥니다(`longtask`에는 잡히지 않음). 특히 둥근 요소의 `box-shadow`, 둥글게 오려 낸 내용, 돌아가는 그러데이션, 필터, 그러데이션 마스크, 줄어드는 동안 넘침을 자른 글이 느립니다. 미리 데우지 말고 쓰지 않습니다: 그림자와 받침은 `Skin`의 `drops`에 적어 캔버스가 그리고, 판과 창의 둥글기는 CSS의 `--round`로 적습니다. 대신할 수 없는 둘(`themedrill`·`themeveil`)만 켤 때 데웁니다.
  - 켜기는 받기부터 다 드러날 때까지 2.5초 안에, 한 번에 0.1초쯤 넘게 멈추지 않게 합니다. 새 글꼴의 글자는 `rehearse`가 켜기 전에 조금씩 배치해 보고, `start`는 일을 여러 장면(`breath`)에 나누고 카드를 몇 장씩 펼칩니다(`folds`). 그동안 `js/app/theme.js`의 `blend`가 바탕색 막으로 덮습니다. 그래픽 쪽의 대답을 기다리는 것(`getContext`, `getExtension`, 캔버스 크기)은 `ready()`에서 셰이더를 번역하는 동안 마칩니다.
  - 테마를 켠 동안에는 새 버전이 와도 화면을 옮길 때 다시 읽지 않습니다(기본 모양이 비칩니다). 목록을 띄운 채 탭이 가려졌을 때만 읽습니다(`js/app/main.js`의 `renew`).
  - 머티리얼의 수치(모서리, 간격, 용수철, 상태 색)는 https://m3.material.io 의 것을 따릅니다. 색은 색상 하나(`HUES`)에서 `oklch`로 만듭니다.
  - 사이트의 글이 바뀌어 없는 글자가 생기면 `tests/check.js`가 알립니다. `tests/font.js`로 글꼴을 다시 만듭니다. 받는 크기가 바뀌면 테마 창의 숫자(`js/app/theme.js`의 `SHARED`와 `kb`)도 고칩니다. 이것도 `tests/check.js`가 확인합니다.
  - 고치면 `THEME=<이름> bun run monkey <퍼즐,…> 60`도 돌립니다. `theme.js`나 `theme.css`를 고쳤으면 모든 테마로 돌립니다.
- `js/<퍼즐>.js`: 퍼즐마다 생성기, 풀이기, 규칙 검사, 그리기를 담습니다.
- `js/worker.js`: 문제를 화면과 따로 만드는 일꾼입니다.
- `sw.js`: 서비스 워커입니다. 저장할 첫 화면 파일은 `index.html`에서 읽으므로 따로 적는 목록이 없습니다.
- `tests/site.js`: 배포할 사이트(`_site`)를 만듭니다. `js/`와 `style.css`를 버전 폴더 `v/<버전>/`에 넣고(주석·들여쓰기를 빼고 이름을 줄이며, `js/app/`은 `all.js` 하나로 묶음) `index.html`이 그쪽을 가리키게 합니다. 옛 파일과 새 파일의 주소가 달라 캐시가 섞이지 않습니다. 앞선 20개 버전도 남깁니다.
  - 저장소는 이 과정 없이도 그대로 돌아야 합니다. 그래서 js 파일 주소는 `js/…`로 바로 쓰지 않고 `js/app/dom.js`의 `HOME`(`urlOf`, `scriptURL`)에서 만듭니다.
- `docs/접근성-점검표.md`: KWCAG 2.2 점검 기록입니다. 접근성에 영향이 있는 변경을 하면 같이 고칩니다.
- 새 퍼즐은 **답이 하나뿐인지** 풀이기로 확인한 문제만 냅니다. 블록을 미는 퍼즐은 예외로, 풀 수 있는지와 최소 수를 봅니다. 정답은 미리 정한 답과 비교하지 않고 규칙으로 판정합니다.
- 마우스, 터치, 키보드로 모두 조작할 수 있어야 합니다.
- 이미 있는 게임을 그대로 베끼지 않습니다.

## 색 (style.css)

- 글자로 적는 색은 `:root`의 기본 색 10가지뿐입니다: `--paper --ink --muted --line --accent --good --bad --sel --card --on-ink`.
  - 어두운 화면(`prefers-color-scheme: dark`)에서는 이 10가지와 아래 값들만 바꿉니다.
- 나머지 판 색은 모두 `color-mix(in srgb, …)`로 기본 색을 섞어 만듭니다. 섞는 비율은 `--mix-*` 토큰으로 정합니다.
- 서로 구별해야 하는 색(선, 구역, 조각, 블록)은 색상환 `PZ.HUES`(12가지)에서 고르고 `oklch(var(--pal-l) var(--pal-c) <색상>)`으로 씁니다.
  - JS에서는 `PZ.COLORS[i]`를 `--c`로 넘기고, CSS 규칙에서 섞습니다.
- 새 hex나 rgba 색을 더하지 않습니다.
- 테마(`js/theme/<이름>.css`)는 기본 색 10가지를 제 값으로 다시 정합니다. 그 밖의 규칙은 같습니다. 캔버스가 칠하는 단추의 바탕색은 `--fill`로 적습니다. `bun run contrast`가 테마마다, 머티리얼은 색상마다 그 위의 글자까지 함께 봅니다.
- 색을 바꾼 뒤에는 `bun run contrast`가 밝은 화면과 어두운 화면 둘 다 통과해야 합니다. 새 색 쌍이 생기면 `tests/contrast.js`에도 더합니다.

## 저장소와 배포

- `qb20nh/puzzles`의 `main`에 푸시하면 GitHub Actions(`.github/workflows/static.yml`)가 GitHub Pages로 배포합니다. 주소는 https://apps.qb20nh.dev/puzzles/ 이고 Cloudflare를 거칩니다.
- 작업 사본의 줄바꿈은 CRLF입니다(autocrlf). 문자열을 통째로 바꿔 고칠 때는 이 점을 감안합니다.
