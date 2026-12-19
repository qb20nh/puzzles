// 문제 만들기를 화면과 따로 돌리는 일꾼. 화면이 멈추지 않게 한다 (느린 휴대폰에서 특히)
// 받는 것: { job, id, mode, seed, scripts } / 보내는 것: { job, puzzle } 또는 { job, error }
// scripts는 처음 보는 것만 받는다. 화면이 이미 받은 파일이라 보통 캐시에서 바로 나온다
const loaded = new Set();
self.onmessage = ({ data }) => {
  const { job, id, mode, seed, scripts } = data;
  try {
    const todo = scripts.filter((s) => !loaded.has(s));
    if (todo.length) { importScripts(...todo); todo.forEach((s) => loaded.add(s)); }
    const p = self.PZ.puzzles.find((x) => x.id === id);
    self.postMessage({ job, puzzle: p.generate(mode, self.PZ.rng(seed)) });
  } catch (e) {
    self.postMessage({ job, error: String((e && e.message) || e) });
  }
};
