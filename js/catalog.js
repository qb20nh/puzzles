// 메뉴에 보일 퍼즐 목록. 퍼즐 스크립트는 고를 때 받는다 (느린 네트워크에서 첫 화면을 빨리 띄우려고)
// title·sub는 각 퍼즐의 title과 rules 첫 문장과 같아야 한다 (tests/check.js가 확인)
// entry: 숫자 입력(js/entry.js)을 쓰는 퍼즐
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  G.PZ.catalog = [
    { id: 'skyscraper', file: 'skyscraper.js', entry: true, title: '빌딩 세우기', sub: '가로줄·세로줄마다 1층부터 N층까지 빌딩이 한 번씩 섭니다.' },
    { id: 'numberlink', file: 'numberlink.js', title: '같은 숫자 잇기', sub: '같은 숫자끼리 가로·세로 선으로 이으십시오.' },
    { id: 'shikaku', file: 'shikaku.js', title: '칸 나누기', sub: '선을 그어 판 전체를 네모(직사각형) 조각으로 나누십시오.' },
    { id: 'hashi', file: 'hashi.js', title: '섬 잇기', sub: '동그라미(섬)끼리 가로·세로 곧은 다리를 놓으십시오.' },
    { id: 'futoshiki', file: 'futoshiki.js', entry: true, title: '부등호 퍼즐', sub: '가로줄·세로줄마다 1부터 N까지 한 번씩 들어갑니다.' },
    { id: 'numbrix', file: 'numbrix.js', entry: true, title: '1부터 차례로 잇기', sub: '빈칸에 수를 써서 1부터 끝 수(칸 수)까지 차례로 이어지게 하십시오.' },
    { id: 'binairo', file: 'binairo.js', title: '두 색 채우기', sub: '모든 칸을 노랑이나 남색으로 칠하십시오.' },
    { id: 'seen', file: 'seen.js', title: '보이는 칸 세기', sub: '모든 칸을 파랑이나 벽(회색)으로 정하십시오.' },
    { id: 'queens', file: 'queens.js', title: '왕관 놓기', sub: '가로줄·세로줄·색 구역마다 왕관을 꼭 하나씩 놓으십시오.' },
    { id: 'jigsaw', file: 'jigsaw.js', entry: true, title: '조각 스도쿠', sub: '가로줄·세로줄·굵은 선으로 나뉜 조각마다 1부터 N까지 한 번씩 들어갑니다.' },
    { id: 'nonogram', file: 'nonogram.js', title: '네모 로직', sub: '줄 옆과 위의 숫자는 그 줄에서 칠해진 칸이 이어진 길이를 차례대로 적은 것입니다.' },
    { id: 'kakuro', file: 'kakuro.js', entry: true, title: '가쿠로', sub: '흰 칸에 1~9를 넣으십시오.' },
    { id: 'hitori', file: 'hitori.js', title: '겹친 숫자 지우기', sub: '칸을 지워서 가로줄·세로줄마다 같은 숫자가 두 번 남지 않게 하십시오.' },
    { id: 'masyu', file: 'masyu.js', title: '진주 고리', sub: '칸 가운데를 가로·세로로 지나는 고리 하나를 그려 모든 진주를 지나게 하십시오.' },
    { id: 'klotski', file: 'klotski.js', title: '블록 밀기', sub: '블록을 밀어 빨간 큰 블록을 아래쪽 출구(점선 자리)로 옮기십시오.' },
    { id: 'tilt', file: 'tilt.js', title: '블록 기울이기', sub: '판을 기울이면 모든 블록이 한꺼번에 그쪽으로 벽이나 다른 블록에 막힐 때까지 미끄러집니다.' },
    { id: 'pipes', file: 'pipes.js', title: '배관 돌리기', sub: '칸을 돌려 가운데 수도꼭지에서 나온 물이 모든 칸에 닿게 하십시오.' },
    { id: 'tapa', file: 'tapa.js', title: '둘레 덩어리 세기', sub: '칸을 칠해 하나로 이어진 벽을 만드십시오.' },
    { id: 'lits', file: 'lits.js', title: '네 칸 조각 칠하기', sub: '굵은 선으로 나뉜 구역마다 네 칸을 칠해 L·I·T·S 모양 조각을 하나씩 만드십시오 (돌리거나 뒤집어도 같은 모양).' },
    { id: 'chess', file: 'chess.js', title: '체스 말로 밝히기', sub: '주어진 체스 말을 모두 판에 놓아 벽이 아닌 모든 칸을 밝히십시오.' },
    { id: 'sumpath', file: 'sumpath.js', title: '셈 길 나누기', sub: '판 전체를 숫자와 기호가 번갈아 이어지는 길로 남김없이 나누어, 길마다 계산한 값이 아래 목표 수와 하나씩 맞게 하십시오.' },
  ];
})();
