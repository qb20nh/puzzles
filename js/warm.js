// 그래픽 장치를 깨우는 일꾼. 브라우저가 WebGL을 처음 쓸 때는 장치를 준비하느라 0.3~1초 걸리고, 화면에서 바로 열면 그동안 아무것도 누를 수 없다.
// 테마 창을 열 때(js/app/theme.js) 여기서 먼저 열어 두면 화면에서는 곧바로 열린다. 화면이 제 것을 연 다음에 이 일꾼을 거둔다
const gl = new OffscreenCanvas(4, 4).getContext('webgl2', { alpha: false, antialias: false, depth: false });
gl?.getExtension('EXT_color_buffer_float');
const answer = () => {
  if (gl) { gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } // 읽어 와야 그린 것이 끝날 때까지 기다린다
  postMessage(!!gl);
};
onmessage = answer; // 그래픽 쪽이 한가한지 다시 묻는다 (js/app/theme.js의 quiet)
answer();
