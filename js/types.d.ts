// 퍼즐 한 개가 지켜야 하는 모양. 화면(js/app)과 퍼즐 파일(js/*.js)은 이 약속으로만 이어진다.
// 형식 검사: bun run typecheck (tsconfig.json). 이 파일은 내려받지 않는다 (검사용)

export type Mode = 'easy' | 'normal' | 'hard';

/** 지금 판의 상태. 규칙으로 검사한 결과 (미리 정한 답과 비교하지 않는다) */
export interface CheckResult {
  done: boolean;
  /** 규칙에 어긋난 곳의 수 */
  errors: number;
  /** 아직 채우지 않은 것의 수 (unit으로 센다) */
  empty: number;
  /** 남은 것의 이름 (없으면 '칸') */
  unit?: string;
  /** 상태 줄에 함께 보일 짧은 말 */
  note?: string;
}

/** 화면이 mount에 넘기는 것 */
export interface MountApi {
  /** 숫자판 등 판 아래 단추를 넣을 자리 */
  pad: HTMLElement;
  /** 사용자가 판을 바꿀 때마다 부른다 (되돌리기·저장·완료 확인) */
  changed(): void;
  toast(text: string): void;
}

/** mount가 돌려주는 판 조작 손잡이 */
export interface Controller {
  reset(): void;
  /** 판에 초점이 있을 때 누른 키 */
  key(e: KeyboardEvent): boolean | void;
  check(): CheckResult;
  /** 지금 상태를 JSON으로 꺼낸다. 있으면 화면이 되돌리기와 이어 풀기를 맡는다 */
  save?(): unknown;
  /** save로 꺼낸 상태를 되살린다. 다시 그리기만 하고 changed는 부르지 않는다 */
  load?(state: any): void;
  /** 수를 세는 퍼즐은 한 수 무르기를 스스로 한다. 화면의 되돌리기 단추가 이것을 부른다 */
  ownUndo?: { can(): boolean; undo(): void };
}

export interface Puzzle<Q = any> {
  /** 주소에 쓰는 이름 (#id/난이도/번호) */
  id: string;
  title: string;
  /** 목표 한 줄 (catalog.js의 sub와 같아야 한다) */
  goal: string;
  /** 규칙. <b>와 <br>만 쓸 수 있다 */
  rules: string[];
  howto: string[];
  /** 키보드 안내 */
  keys?: string;
  /** 난이도별 크기 설명 */
  diffs: Record<Mode, string>;
  /** false면 답이 하나일 필요가 없다 (블록 밀기 등): solveCount는 풀 수 있으면 1 이상 */
  unique?: boolean;
  /** 답이 하나뿐인 문제를 만든다. 일꾼(worker)에서도 돌므로 DOM을 쓰지 않는다 */
  generate(mode: Mode, rng: () => number): Q;
  /** 답의 수 (limit에서 멈춤, budget을 넘으면 -1) */
  solveCount(q: Q, limit?: number, budget?: number): number;
  /** 답이 하나뿐인 것 말고도 낼 문제가 지켜야 할 조건 (왕관 놓기: 구역 모양이 모두 다름). tests가 확인한다 */
  valid?(q: Q): boolean;
  /** 규칙으로 검사한다 (미리 정한 답과 비교하지 않는다) */
  evaluate(q: Q, state: any): unknown;
  mount(root: HTMLElement, q: Q, api: MountApi): Controller;
  /** 만드는 데 오래 걸리는 값을 표에 적어 둘 때: 그 값(0~63). 생성기는 PZ.guess일 때 PZ.hint로 받는다 */
  hint?(q: Q, mode: Mode): number | undefined;
  /** 판 크기 계산 (tests/contrast.js가 가장 작은 글자 크기를 잴 때 쓴다) */
  layout?(q: Q): { px: number } & Record<string, any>;
}

export interface Stage { seed: number; hint: number | undefined; table: boolean }

export interface CatalogEntry {
  id: string;
  file: string;
  /** 숫자 입력(js/entry.js)을 쓴다 */
  entry?: boolean;
  title: string;
  sub: string;
  credit?: string;
}

/** 공통 도구 (js/common.js). 약속을 지키는지 볼 것만 형식을 적고 나머지 도구는 열어 둔다 */
export interface PZNamespace {
  puzzles: Puzzle[];
  catalog: CatalogEntry[];
  register(p: Puzzle): void;
  rng(seed: number): () => number;
  /** 판 번호는 1~BOARDS */
  BOARDS: number;
  /** 판 번호 → 생성기 씨앗 (js/seeds/<id>.js의 표) */
  /** 표의 글자열(64진, 같은 비트 수씩 이은 수 BOARDS개)을 수 목록으로 */
  unpack(t: string): number[];
  seedOf(id: string, mode: Mode, n: number): number;
  /** 표에 적어 둔 판마다의 작은 값 (0~63) */
  hintOf(id: string, mode: Mode, n: number): number | undefined;
  stage(id: string, mode: Mode, n: number): Stage;
  /** 앱이 스테이지를 만든다 (표의 씨앗이면 어림과 표의 값을 켜고) */
  build(p: Puzzle, mode: Mode, st: Stage): any;
  hint: number | undefined;
  /** 켜면 생성기가 답 수를 PZ.GUESS 마디까지만 세고 넘으면 하나로 어림한다 (표의 씨앗으로 만들 때만) */
  guess: boolean;
  /** 켜면 끝까지 센 값과 어림을 함께 구해 다르면 misses를 늘린다 (tests/seeds.js) */
  record: boolean;
  misses: number;
  GUESS: number;
  /** 생성기용 답 수 세기: solveCount를 감싸 guess/record를 따른다. guess는 어림 마디 수, fallback은 못 끝냈을 때 어림하는 값 */
  counter(solve: (p: any, limit?: number, budget?: number, ...out: any[]) => number, opts?: { guess?: number; fallback?: number; view?: (c: number) => unknown }): (p: any, limit?: number, budget?: number, ...out: any[]) => number;
  /** 답이 하나뿐인지만 묻는 생성기용 (fallback: 못 끝냈을 때 하나라고 어림할지) */
  uniq(solve: (p: any, limit?: number, budget?: number) => number, opts?: { guess?: number; fallback?: boolean }): (p: any, limit?: number, budget?: number) => boolean;
  el(tag: string, attrs?: Record<string, any> | null, parent?: Element | null, text?: string): any;
  [helper: string]: any;
}

declare global {
  var PZ: PZNamespace;
  interface Window {
    PZ: PZNamespace;
    /** 빈 판과 불러오는 중 표지를 그린다 (js/boot.js). 이미 그려 두었으면 null */
    pzBlank?(id: string, mode: string): HTMLElement | null;
  }
  // 아직 lib.dom에 없는 것 (있을 때만 쓴다)
  interface Document { ariaNotify?(text: string, options?: { priority?: 'normal' | 'high' }): void }
}
