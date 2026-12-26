// 그래픽 장치를 깨우는 일꾼. 브라우저가 WebGL을 처음 쓸 때는 장치를 준비하느라 0.3~1초 걸리고, 화면에서 바로 열면 그동안 아무것도 누를 수 없다.
// 테마 창을 열 때(js/app/theme.js) 여기서 먼저 열어 두면 화면에서는 곧바로 열린다. 화면이 제 것을 연 다음에 이 일꾼을 거둔다
const gl = new OffscreenCanvas(4, 4).getContext('webgl2', { alpha: false, antialias: false, depth: false });
gl?.getExtension('EXT_color_buffer_float');
const answer = () => {
  const from = performance.now();
  if (gl) { gl.clear(gl.COLOR_BUFFER_BIT); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); } // 읽어 와야 그린 것이 끝날 때까지 기다린다
  postMessage({ took: performance.now() - from }); // 그래픽 쪽이 대답하기까지의 시간. 화면 쪽에서 재면 화면이 바쁜 것까지 들어간다
};
// 셰이더도 여기서 먼저 번역한다. 크롬은 번역한 것을 그래픽 연결끼리 나눠 쓰므로, 화면이 같은 글을 다시 맡기면 1초 걸릴 것이 0.1초에 끝난다.
// 브라우저가 화면을 처음 그리느라 바쁜 동안에도 번역은 다른 줄에서 돌아, 그동안 기다리기만 하던 시간(1초쯤)이 없어진다. 잘못된 셰이더는 화면이 다시 번역하며 알린다
// 한꺼번에 맡기면 번역이 코어를 모두 차지해 화면이 0.1~0.2초씩 차례를 받지 못하므로, 코어의 절반만큼만 맡기고 끝나는 대로 다음 것을 맡긴다
const MOST = Math.max(2, (navigator.hardwareConcurrency || 4) >> 1);
const compile = async (gl, vertex, frags, tell) => {
  const aside = gl.getExtension('KHR_parallel_shader_compile'), kept = [], all = Object.values(frags).sort((a, b) => String(b).length - String(a).length); // 긴 것부터 (js/theme/theme.js의 compile과 같게)
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  for (let doing = [], next = 0, was = 0; next < all.length || doing.length;) {
    while (next < all.length && (!aside || doing.length < MOST)) {
      const text = all[next++], p = gl.createProgram(), [v, f] = Array.isArray(text) ? text : [vertex, text];
      gl.attachShader(p, shader(gl.VERTEX_SHADER, v)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
      kept.push(p); doing.push(p);
    }
    if (!aside) break;
    await new Promise((r) => setTimeout(r, 8));
    doing = doing.filter((p) => !gl.getProgramParameter(p, aside.COMPLETION_STATUS_KHR));
    const done = next - doing.length; if (done > was && done < all.length) tell((was = done) / all.length);
  }
  for (const p of kept) gl.getProgramParameter(p, gl.LINK_STATUS); // 물어봐야 크롬이 번역한 것을 기억해 둔다
  tell(1);
};
/** 그래픽 장치의 빠르기(GFLOPS, 어림). 느린 휴대폰에서 해상도를 낮출지 정한다 (js/theme/scale.js). 곱하고 더하기를 1억 번 하는 네모를 그려, 다 됐다는 대답이 올 때까지를 재고, 한 점만 그렸을 때의 시간(대답이 오가는 시간)을 뺀다.
    세 번 가운데 가장 빠른 것을 쓴다: 쉬던 장치는 처음에 느리고, 다른 일과 겹치기도 한다 */
const speedOf = () => {
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;' + text); gl.compileShader(s); return s; }, p = gl.createProgram(), t = gl.createTexture(), f = gl.createFramebuffer(), N = 128, LOOPS = 384;
  gl.attachShader(p, shader(gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1., 0, 1); }'));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, `uniform float k; out vec4 o; void main() { vec4 a = gl_FragCoord * .001 + k, b = a.yzwx; for (int i = 0; i < ${LOOPS}; i++) { a = a * b + k; b = b * a + k; } o = a + b; }`));
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return 0;
  gl.useProgram(p); gl.uniform1f(gl.getUniformLocation(p, 'k'), .3); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, N, N); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const draw = (size) => { const from = performance.now(); gl.viewport(0, 0, size, size); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - from; };
  draw(1); const least = (size) => Math.min(draw(size), draw(size), draw(size)), best = least(N) - least(1); // 한 점을 먼저 그려 셰이더를 준비시킨다
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); gl.deleteTexture(t); gl.deleteProgram(p);
  return 16 * N * N * LOOPS / 1e6 / Math.max(best, .02);
};
let later = () => {};
onmessage = ({ data }) => { // 그래픽 쪽이 한가한지 다시 묻거나(js/app/theme.js의 quiet), 셰이더를 맡기거나, 미뤄 둔 것(later)을 시작하라고 한다
  if (!data) { answer(); return; }
  if (data === 'later') { later(); return; }
  const { vertex, frags, later: after = {} } = data;
  later = () => (gl ? compile(gl, vertex, after, (part) => { if (part === 1) postMessage({ rest: true }); }) : postMessage({ rest: true }));
  if (!gl) { postMessage({ part: 1 }); return; }
  compile(gl, vertex, frags, (part) => { if (part === 1) { const speed = speedOf(); postMessage({ part, speed }); } else postMessage({ part }); });
};
answer();
