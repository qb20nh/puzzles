// 퍼즐 스크립트 받기. 첫 화면에는 목록만 필요하므로 퍼즐 스크립트는 고를 때 받는다 (느린 네트워크)
import { scriptURL } from './dom.js';

/** @typedef {import('../types').CatalogEntry} CatalogEntry */
/** @typedef {import('../types').Puzzle} Puzzle */

/** @param {CatalogEntry} c */
export const scriptsOf = (c) => (c.entry ? ['entry.js', c.file] : [c.file]);
export const urlOf = (f) => new URL('js/' + f, location.href).href;
/** @returns {Puzzle | undefined} 이미 받은 퍼즐 */
export const findPuzzle = (id) => PZ.puzzles.find((x) => x.id === id);

const loading = new Map();
const loadScript = (f) => {
  if (!loading.has(f))
    loading.set(f, new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = scriptURL('js/' + f);
      el.onload = resolve;
      el.onerror = () => { loading.delete(f); el.remove(); reject(new Error(f)); }; // 다음에 다시 시도할 수 있게
      document.head.appendChild(el);
    }));
  return loading.get(f);
};
/** @param {CatalogEntry} c  @returns {Promise<Puzzle>} */
export const loadPuzzle = (c) => Promise.all(scriptsOf(c).map(loadScript)).then(() => findPuzzle(c.id));
