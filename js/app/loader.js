// 퍼즐 스크립트 받기. 첫 화면에는 목록만 필요하므로 퍼즐 스크립트는 고를 때 받는다 (느린 네트워크)
import { HOME, scriptURL, useSpare } from './dom.js';

/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Puzzle} Puzzle */

/** @param {CatalogEntry} c */
export const scriptsOf = (c) => (c.entry ? ['entry.js', c.file] : [c.file]);
export const urlOf = (f) => HOME + 'js/' + f;
/** @returns {Puzzle | undefined} 이미 받은 퍼즐 (씨앗 표가 없으면 스테이지를 만들 수 없으므로 아직 없는 것으로 친다) */
export const findPuzzle = (id) => (PZ.SEEDS?.[id] ? PZ.puzzles.find((x) => x.id === id) : undefined);

const loading = new Map();
const loadScript = (f) => {
  if (!loading.has(f))
    loading.set(f, new Promise((resolve, reject) => {
      let left = 1;
      const add = () => {
        const el = document.createElement('script');
        el.src = scriptURL('js/' + f);
        el.onload = () => { clearTimeout(late); resolve(undefined); };
        el.onerror = () => { el.remove(); if (--left) return; clearTimeout(late); loading.delete(f); reject(new Error(f)); }; // 다음에 다시 시도할 수 있게
        document.head.appendChild(el);
      };
      // 오래 매달리면 사본도 불러 먼저 오는 것을 쓴다. 둘 다 와도 같은 파일이라 먼저 온 것이 쓰인다
      const from = HOME, late = setTimeout(() => { if (HOME !== from || useSpare()) { left++; add(); } }, 5000);
      add();
    }));
  return loading.get(f);
};
/** 스테이지 번호 → 씨앗 표 (퍼즐마다 4KB) @param {CatalogEntry} c */
export const seedsOf = (c) => `seeds/${c.id}.js`;
/** @param {CatalogEntry} c  @returns {Promise<Puzzle>} */
export const loadPuzzle = (c) => Promise.all([...scriptsOf(c), seedsOf(c)].map(loadScript)).then(() => findPuzzle(c.id));
