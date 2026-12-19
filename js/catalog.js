// 메뉴에 보일 퍼즐 목록. 퍼즐 스크립트는 고를 때 받는다 (느린 네트워크에서 첫 화면을 빨리 띄우려고)
// title·sub는 각 퍼즐의 title·goal과 같아야 한다 (tests/check.js가 확인)
// entry: 숫자 입력(js/entry.js)을 쓰는 퍼즐
// credit: 장르를 처음 만든 사람 (#credits 화면). 확실하지 않으면 그렇다고 적는다
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  G.PZ.catalog = [
    { id: 'skyscraper', file: 'skyscraper.js', entry: true, title: '빌딩 세우기', sub: '1층부터 N층까지 빌딩으로 판을 채우십시오.', credit: '일본 퍼즐 잡지에서 나온 장르. 처음 만든 사람은 알려져 있지 않습니다.' },
    { id: 'numberlink', file: 'numberlink.js', title: '같은 숫자 잇기', sub: '같은 숫자끼리 선으로 이으십시오.', credit: 'Sam Loyd의 1897년 퍼즐에서 비롯되어, 니콜리(Nikoli)가 넘버링크로 널리 알렸습니다.' },
    { id: 'shikaku', file: 'shikaku.js', title: '칸 나누기', sub: '판 전체를 네모 조각으로 나누십시오.', credit: 'Yoshinao Anpuku가 1989년에 만들고 니콜리가 펴냈습니다.' },
    { id: 'hashi', file: 'hashi.js', title: '섬 잇기', sub: '섬(동그라미)끼리 다리를 놓아 모두 하나로 이으십시오.', credit: '니콜리 독자 ‘Lenin’(필명)이 만들어 1990년 니콜리에 실렸습니다.' },
    { id: 'futoshiki', file: 'futoshiki.js', entry: true, title: '부등호 퍼즐', sub: '1부터 N까지의 수로 판을 채우십시오.', credit: 'Tamaki Seto가 2001년에 만든 것으로 알려져 있습니다.' },
    { id: 'numbrix', file: 'numbrix.js', entry: true, title: '1부터 차례로 잇기', sub: '1부터 끝 수까지 차례로 이어지게 빈칸을 채우십시오.', credit: 'Marilyn vos Savant가 2008년 Parade 잡지에 처음 냈습니다.' },
    { id: 'binairo', file: 'binairo.js', title: '두 색 채우기', sub: '모든 칸을 노랑이나 남색으로 칠하십시오.', credit: 'Peter De Schepper·Frank Coussement(Binairo, 2009)와 Adolfo Zanellati(Tohu wa Vohu).' },
    { id: 'seen', file: 'seen.js', title: '보이는 칸 세기', sub: '모든 칸을 파랑이나 벽(회색)으로 정하십시오.', credit: '니콜리 오리지널 퍼즐(구로마스, 1991).' },
    { id: 'queens', file: 'queens.js', title: '왕관 놓기', sub: '가로줄·세로줄·색 구역마다 왕관을 하나씩 놓으십시오.', credit: 'Hans Eendebak이 2003년 세계 퍼즐 선수권을 위해 만든 Star Battle의 한 칸짜리 판.' },
    { id: 'jigsaw', file: 'jigsaw.js', entry: true, title: '조각 스도쿠', sub: '1부터 N까지의 수로 판을 채우십시오.', credit: '스도쿠는 Howard Garns(Dell, 1979). 구역이 제각각인 변형은 만든 사람이 알려져 있지 않습니다.' },
    { id: 'nonogram', file: 'nonogram.js', title: '네모 로직', sub: '숫자에 맞게 칸을 칠해 그림을 완성하십시오.', credit: 'Non Ishida와 Tetsuya Nishio가 1987년 무렵 따로따로 만들었습니다.' },
    { id: 'kakuro', file: 'kakuro.js', entry: true, title: '가쿠로', sub: '흰 칸에 1~9를 넣어 합계를 맞추십시오.', credit: 'Jacob E. Funk가 Dell 잡지에 낸 ‘Cross Sums’. 니콜리가 가쿠로라는 이름을 붙였습니다.' },
    { id: 'hitori', file: 'hitori.js', title: '겹친 숫자 지우기', sub: '칸을 지워 줄마다 같은 숫자가 두 번 남지 않게 하십시오.', credit: '니콜리 오리지널 퍼즐(1990).' },
    { id: 'masyu', file: 'masyu.js', title: '진주 고리', sub: '모든 진주를 지나는 고리 하나를 그리십시오.', credit: '니콜리 오리지널 퍼즐(2000년 무렵).' },
    { id: 'klotski', file: 'klotski.js', title: '블록 밀기', sub: '빨간 큰 블록을 아래쪽 출구(점선)로 옮기십시오.', credit: '오래된 미닫이 블록 퍼즐. Lewis W. Hardy의 특허(1907년 출원) 등이 있으나 처음은 알 수 없습니다.' },
    { id: 'tilt', file: 'tilt.js', title: '블록 기울이기', sub: '블록마다 같은 색·번호의 테두리 칸에 동시에 올려놓으십시오.', credit: '이 사이트의 변형. 창고지기(소코반, Hiroyuki Imabayashi, 1981) 계열입니다.' },
    { id: 'pipes', file: 'pipes.js', title: '배관 돌리기', sub: '관을 돌려 수도꼭지의 물이 모든 집에 닿게 하십시오.', credit: 'Net·NetWalk 계열(Pavils Jurjans의 FreeNet 등). 처음 만든 사람은 알려져 있지 않습니다.' },
    { id: 'tapa', file: 'tapa.js', title: '둘레 덩어리 세기', sub: '칸을 칠해 하나로 이어진 벽을 만드십시오.', credit: 'Serkan Yürekli가 2007년에 만들었습니다.' },
    { id: 'lits', file: 'lits.js', title: '네 칸 조각 칠하기', sub: '구역마다 네 칸을 칠해 L·I·T·S 조각을 하나씩 만드십시오.', credit: '니콜리 오리지널 퍼즐(2004, 처음 이름은 ‘Nuruomino’).' },
    { id: 'chess', file: 'chess.js', title: '체스 말로 밝히기', sub: '주어진 말을 모두 놓아 벽이 아닌 모든 칸을 밝히십시오.', credit: 'Pyrosphere의 게임 Chess Light(2014)에서 따온 퍼즐. 말이 놓인 칸도 밝아지는 점이 다릅니다.' },
    { id: 'sumpath', file: 'sumpath.js', title: '셈 길 찾기', sub: '숫자와 기호를 이은 길로 아래 목표 수를 모두 만드십시오.', credit: 'Q42의 게임 Quento(2013)에서 따온 퍼즐입니다.' },
  ];
})();
