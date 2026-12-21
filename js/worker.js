// 문제 만들기를 화면과 따로 돌리는 일꾼. 화면이 멈추지 않게 한다 (느린 휴대폰에서 특히)
// 받는 것: { preload: [주소] } (미리 받기) 또는 { job, id, mode, stage: PZ.stage(…), scripts } / 보내는 것: { job, puzzle } 또는 { job, error }
// scripts는 처음 보는 것만 받는다. 화면이 이미 받은 파일이라 보통 캐시에서 바로 나온다
const loaded = new Set();
// 이 사이트의 js/ 폴더 파일만 받는다 (메시지로 온 주소를 그대로 믿지 않는다)
const base = new URL('./', self.location.href).href;
const allowed = (s) => typeof s === 'string' && s.startsWith(base) && /^[\w-]+\.js$/.test(s.slice(base.length));
const need = (scripts) => {
  if (!Array.isArray(scripts) || !scripts.every(allowed)) throw new Error('허락하지 않은 스크립트 주소');
  const todo = scripts.filter((s) => !loaded.has(s));
  if (todo.length) { importScripts(...todo); todo.forEach((s) => loaded.add(s)); }
};
self.onmessage = ({ data }) => {
  if (data.preload) { try { need(data.preload); } catch (e) { /* 일을 받을 때 다시 해 본다 */ } return; }
  const { job, id, mode, stage, scripts } = data;
  try {
    need(scripts);
    const p = self.PZ.puzzles.find((x) => x.id === id);
    self.postMessage({ job, puzzle: self.PZ.build(p, mode, stage) });
  } catch (e) {
    self.postMessage({ job, error: String((e && e.message) || e) });
  }
};
