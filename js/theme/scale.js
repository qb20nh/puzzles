// 동적 해상도: 기기의 그래픽 속도와 장면이 나오는 간격을 보고, 테마를 몇 배의 해상도로 그릴지 정한다. 화면이나 WebGL은 건드리지 않는 셈이라 tests/governor.js가 여러 기기를 흉내 내어 본다.
// 테마는 무게(heavy)와 뒤에 풍경이 있는지(scenery)만 알리고, 엔진(theme.js)은 정해진 배율(page, sky)로 그린다.
// 읽기 쉬운 것이 먼저다: 풍경의 배율(LEAST까지)부터 낮추고, 그래도 안 되면 풍경을 멈춰 STILL로 한 번만 그린다. 글이 있는 화면은 그다음에야, 풍경이 없는 테마는 처음부터, TEXT까지만 낮춘다.
const LEAST = .2, STILL = .5, TEXT = .75, GOALS = [60, 48, 30]; // GOALS: 노리는 초당 장면 수 (앞의 것부터)
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.min(b, Math.max(a, v));
const FIRST = 3000, MOST = 120000, TRIAL = 30000; // 올려 보기까지 기다리는 시간(ms)의 처음과 끝, 올린 뒤 이 안에 느려지면 올린 탓으로 본다
/** 움직이는 동안의 장면 간격을 보며 해상도의 배율(scale)을 맞춘다. 60장을 먼저 노리고, 배율을 다 낮춰도 안 되면 48장, 30장을 노린다. 30장도 안 되면 풍경을 멈추고(still), 그때부터 배율은 글이 있는 화면의 것이다.
    부하에는 바로 따라 내리지만 저 혼자 오르내리지는 않게 한다:
    - 좋음과 나쁨 사이에 아무것도 하지 않는 틈을 둔다. 바꾼 직후의 장면은 바꾸느라 느린 것이므로 보지 않는다
    - 여유가 있는지는 올려 보아야 안다. 올린 것이 실패하면 기다리는 시간을 네 배로 늘리고, 실패한 배율(bar)과의 사이만 좁혀 간다
    - 여느 때보다 훌쩍 느려졌을 때만 부하가 바뀐 것으로 보고 처음부터 다시 맞춘다. 한계선에 걸쳐 흔들리는 것은 실패로 친다
    - 낮춰도 빨라지지 않으면 해상도와 상관없는 느림(화면의 주사율, 다른 프로그램)이므로 되돌리고 그 간격(floor)을 이 기기의 바탕으로 삼는다
    @param {number} scale 처음 배율 @param {number} least @param {boolean} [fixed] 움직이는 풍경이 없거나, 처음부터 멈춰 두고 다시 움직이지 않을지 */
export const governor = (scale, least, fixed = false) => {
  let gaps = /** @type {number[]} */ ([]), since = -1, bad = 0, stuck = 0, wait = FIRST, bar = 0, floor = 0, floorEnd = 0, span = 60000, usual = 0, from = 0, raised = -Infinity, low = fixed ? TEXT : least;
  let was = /** @type {{ ms: number, state: any[] } | null} */ (null), back = /** @type {any[] | null} */ (null); // 낮추기 전, 올리기 전의 모습
  const g = { scale, goal: GOALS[0], still: fixed,
    /** 이어지는 두 장면의 간격(ms)과 그동안 스크립트가 일한 시간(ms), 지금 시각. 배율이 바뀌었으면 참 */
    frame(gap, work, now) {
      if (now < from || work > gap * .7) { gaps = []; return false; } // 스크립트가 붙잡은 것이면 해상도와 상관없다
      gaps.push(gap); if (gaps.length < (was ? 20 : 8)) return false; // 낮춘 보람이 있는지는 더 오래 본다
      const ms = gaps.sort((a, b) => a - b)[gaps.length >> 1], old = state(); gaps = [];
      if (floor && ms < floor * .8) { floor = 0; span = 60000; } else if (floor && now > floorEnd) floor = 0;
      if (was && g.scale < was.state[0] * .85) { // 처음 느려졌을 때와 견준다. 화소를 줄인 만큼의 셋에 하나도 빨라지지 않았으면 헛일이다
        const { ms: ms0, state: state0 } = was;
        if (ms > ms0 * (1 - .35 * (1 - (g.scale / state0[0]) ** 2)) && ms > 1250 / g.goal) {
          was = null; put(state0); floor = ms; floorEnd = now + span; span = Math.min(span * 4, 3600000); back = null; since = -1; return changed(old, now);
        }
      }
      if (floor && ms < floor * 1.35 || ms <= 1150 / g.goal) { was = null; usual = usual ? usual * .8 + ms * .2 : ms; return rise(now, old); }
      if (ms <= 1250 / g.goal) return false;
      since = -1;
      const jump = !usual || ms > usual * 1.4; // 여느 때보다 훌쩍 느려졌으면 부하가 바뀐 것이고, 조금이면 한계선에 걸친 것이다
      if (++bad < (jump ? 2 : 5) && ms < 2000 / g.goal) return false;
      bad = 0; usual = 0;
      if (now - raised < TRIAL && back) { // 올린 탓이다: 올리기 전으로
        wait = Math.min(MOST, wait * 4); if (g.goal === back[1] && g.still === back[2]) bar = g.scale; put(back); back = null; raised = -Infinity; was = null; return changed(old, now);
      }
      if (jump) { wait = now - raised < TRIAL ? Math.min(MOST, wait * 4) : FIRST; bar = 0; } else { wait = Math.min(MOST, wait * 4); bar = g.scale; }
      if (g.scale === low && g.goal === GOALS[2]) {
        if (!g.still && ++stuck > 1) { stuck = 0; low = TEXT; was = null; put([1, GOALS[0], true]); return changed(old, now); }
        return false;
      }
      stuck = 0;
      for (const goal of GOALS) { // 드는 시간은 화소 수(배율의 제곱)를 따른다고 보고, 되는 것 가운데 가장 빠른 것을 노린다
        const to = g.scale * Math.sqrt(950 / goal / ms); if (goal > g.goal || to < low && goal !== GOALS[2]) continue;
        put([clamp(to, low, 1), goal, g.still]); break;
      }
      was ||= { ms, state: old };
      return changed(old, now);
    } };
  const state = () => /** @type {any[]} */ ([g.scale, g.goal, g.still]), put = (/** @type {any[]} */ to) => { [g.scale, g.goal, g.still] = to; low = g.still ? TEXT : least; };
  const changed = (/** @type {any[]} */ old, /** @type {number} */ now) => { from = now + 150; return g.scale !== old[0] || g.still !== old[2]; };
  /** 넉넉하다: 충분히 기다렸으면 한 걸음 올려 본다 */
  const rise = (/** @type {number} */ now, /** @type {any[]} */ old) => {
    bad = stuck = 0; if (since < 0) since = now;
    if (back && now - raised >= TRIAL) { back = null; const free = g.scale >= bar * .98; wait = Math.max(FIRST, wait / (free ? 8 : 2)); if (free) bar = 0; } // 올린 것이 자리를 잡았다
    if (floor || now - since < wait || g.scale === 1 && g.goal === GOALS[0] && (!g.still || fixed)) return false;
    back = old; since = now; raised = now;
    if (g.goal !== GOALS[0]) g.goal = GOALS[GOALS.indexOf(g.goal) - 1];
    else if (g.scale === 1) put([Math.max(least, STILL), GOALS[0], false]); // 부하가 사라졌을 수 있다: 풍경을 다시 움직여 본다
    else g.scale = Math.min(1, bar > g.scale * 1.12 ? Math.sqrt(g.scale * bar) : g.scale * (bar ? 1.12 : 1.25));
    return changed(old, now);
  };
  return g;
};
/** 한 테마의 해상도 조절. 한 장면이 0.15초를 넘길 것 같은 느린 그래픽 장치에서만 낮춰서 시작하고, 0.4초도 넘길 것 같으면 풍경을 멈춘 채 시작한다. 속도를 모르면 원래 해상도로 시작한다
    @param {{ speed?: number, dots: number, heavy: number, scenery: boolean }} from speed: 그래픽 장치의 빠르기(GFLOPS, js/warm.js), dots: 화면의 화소 수, heavy: 한 장면을 화소 백만 개로 그리는 데 드는 셈(GFLOP) */
export const scaler = ({ speed, dots, heavy, scenery }) => {
  const cost = speed ? dots / 1e6 * heavy / speed : 0, still = scenery && cost > .4, slow = cost > .15;
  const g = governor(still || slow && !scenery ? TEXT : slow ? clamp(Math.sqrt(.033 / cost), LEAST, 1) : 1, scenery ? LEAST : TEXT, still || !scenery);
  return {
    /** 풍경을 멈춰 둘지 */
    get still() { return scenery && g.still; },
    /** 글이 있는 화면의 배율 */
    get page() { return g.still ? g.scale : 1; },
    /** 풍경의 배율 */
    get sky() { return g.still ? STILL : g.scale; },
    /** 이번 장면은 건너뛸지: 30장이면 한 장면씩 걸러 고르게 그린다 @param {number} gap */
    skip: (gap) => g.goal === GOALS[2] && gap < 25,
    frame: g.frame,
  };
};
