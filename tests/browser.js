// 설치된 크롬을 화면 없이 띄워 다루는 도구 (tests/monkey.js가 쓴다). 다른 꾸러미 없이 크롬의 개발자 도구 통로(CDP)로 바로 이야기한다
// 크롬 자리는 환경 변수 CHROME으로 바꿀 수 있다
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PLACES = {
  win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 크롬을 하나 띄운다. 다 쓰면 close()로 닫는다 (프로필도 지운다) */
async function open({ hang = 0 } = {}) { // hang: 이만큼(ms) 대답이 없으면 화면이 끝나지 않는 반복에 빠진 것으로 보고, 멈춘 줄을 적고 그만둔다
  const chrome = process.env.CHROME || (PLACES[process.platform] || []).find((f) => fs.existsSync(f));
  if (!chrome) throw new Error('크롬을 찾지 못했습니다. 환경 변수 CHROME에 자리를 적으십시오.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-chrome-'));
  // 윈도에서 빈 프로필로 띄우면 크롬이 빈 비밀번호로 로그온을 한 번 해 봐서 실패가 쌓이고, 여러 번이면 계정이 잠긴다.
  // 비밀번호가 비어 있지 않다고 미리 적어 두면 해 보지 않는다 (시각은 1601년부터의 마이크로초)
  fs.writeFileSync(path.join(dir, 'Local State'), JSON.stringify({ password_manager: { os_password_blank: false, os_password_last_changed: String((Date.now() + 11644473600000) * 1000) } }));
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((r, no) => {
    let out = '';
    proc.on('exit', () => no(new Error('크롬이 바로 닫혔습니다.\n' + out)));
    proc.stderr.on('data', (d) => { out += d; const m = out.match(/ws:\/\/\S+/); if (m) r(m[0]); });
  });
  const list = await (await fetch(`http://${new URL(url).host}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let n = 0, said = '';
  const waiting = new Map(), on = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method) on.get(m.method)?.(m.params);
    if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r, no) => {
    const id = ++n, stuck = hang ? setTimeout(async () => {
      const at = new Promise((got) => { on.set('Debugger.paused', (p) => got(p.callFrames.slice(0, 8).map((f) => `  ${f.functionName || '(이름 없음)'} ${f.url.split('/').pop()}:${f.location.lineNumber + 1}:${f.location.columnNumber}`).join('\n'))); });
      ws.send('{"id":0,"method":"Debugger.pause"}');
      no(new Error(`${method}: ${hang / 1000}초 동안 대답이 없음. 멈춘 곳:\n` + await Promise.race([at, wait(5000).then(() => '  JS 바깥')]) + '\n마지막 경고: ' + (said || '없음')));
    }, hang) : 0;
    waiting.set(id, (m) => (clearTimeout(stuck), m.error ? no(new Error(`${method}: ${m.error.message}`)) : r(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  /** 화면에서 식을 셈해 값을 받는다 */
  const run = async (expression) => {
    let r;
    for (let i = 0; !r; i++) { // 그사이 다른 페이지로 옮겨 갔으면 옮긴 곳에서 다시 묻는다
      try { r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); } catch (e) { if (i > 5 || !/navigated|context/.test(e.message)) throw e; await wait(50); }
    }
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  process.on('exit', () => proc.kill()); // 검사가 중간에 죽어도 크롬이 남지 않게
  const close = async () => {
    const all = new WebSocket(url);
    await new Promise((r) => { all.onopen = r; });
    const gone = new Promise((r) => { proc.on('exit', r); });
    all.send('{"id":1,"method":"Browser.close"}');
    await gone;
    for (let i = 0; i < 10; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch (e) { await wait(300); } } // 윈도는 파일을 조금 늦게 놓는다
  };
  await send('Page.enable');
  if (hang) { on.set('Log.entryAdded', (p) => { said = `${p.entry.text} ${p.entry.url || ''}:${p.entry.lineNumber ?? ''}`.slice(0, 400); }); await send('Log.enable'); await send('Debugger.enable'); }
  return { send, run, on, close };
}

module.exports = { open, wait };
