// @ts-check
/* use-inner-back: what Back does inside a page, before it leaves it
   The phone's Back, the browser's and Escape ask window.__screenBack first (hooks/use-android-back.js; a sheet on top is the
   modal registry's and closes before that): an inner page goes back to its own list, the Garden's bars come back. */

import { noteInner } from './use-history-sync.js';

/**
 * @param {null | (() => void)} up  what Back does here now, or null: it leaves the screen
 * @param {number} [depth]  how many pages deep he is: each has a step of the browser's Back. 0 for what is no page of its own
 */
export function useInnerBack(up, depth = up ? 1 : 0) {
  const was = React.useRef(depth);   // a screen that comes up inside is one step, its own
  React.useEffect(() => {
    const opened = depth > was.current;
    was.current = depth;
    if (!depth) return undefined;
    noteInner(depth, opened);
    return () => noteInner(0, false);
  }, [depth]);
  React.useEffect(() => {
    if (!up) return undefined;
    const fn = () => { up(); return true; };
    window.__screenBack = fn;
    return () => { if (window.__screenBack === fn) window.__screenBack = null; };
  });
}
