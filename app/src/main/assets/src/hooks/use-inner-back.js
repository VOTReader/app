// @ts-check
/* use-inner-back: what Back does inside a page, before it leaves it
   The phone's Back, the browser's and Escape ask window.__screenBack first (hooks/use-android-back.js; a sheet on top is the
   modal registry's and closes before that): an inner page goes back to its own list, the Garden's bars come back. */

/** @param {null | (() => void)} up what Back does here now, or null: it leaves the screen */
export function useInnerBack(up) {
  React.useEffect(() => {
    if (!up) return undefined;
    const fn = () => { up(); return true; };
    window.__screenBack = fn;
    return () => { if (window.__screenBack === fn) window.__screenBack = null; };
  });
}
