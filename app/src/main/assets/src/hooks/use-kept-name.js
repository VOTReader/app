/* useKeptName: a name typed into a small sheet (a bookmark's) is kept when the sheet goes any way but its Cancel: a tap
   beside it, Back, a friend's link over it, the app put away or closed. The words used to live in the open sheet alone. */

/** How long after the last letter the name is saved: a page torn down by a link has no time left for it. */
const KEEP_MS = 700;

/**
 * @param {string | null | undefined} id what is being named; none while the sheet is closed
 * @param {string} typed what stands in the field
 * @param {(id: string, name: string) => (() => void)} keep  what it returns puts back what was there: what the field
 *   showed may be the name of several records at once, or none of theirs (stores/bookmark-store.js)
 * @returns {(cancel?: boolean) => boolean} call it when the sheet is answered: Save sees to the name itself, unless this
 *   says that it is the one it had; Cancel and Delete (true) put that one back, so Delete's Undo brings it
 */
export function useKeptName(id, typed, keep) {
  const live = React.useRef({ typed, keep, was: '', now: '', back: () => {}, done: false });
  live.current.typed = typed;
  live.current.keep = keep;
  const write = React.useCallback((/** @type {boolean} */ cancel) => {
    const n = live.current, name = cancel ? n.was : n.typed.trim() || n.was;   // an emptied field: the name it had, not a scrap typed on the way
    if (!id || n.done || name === n.now) return;
    if (name === n.was) n.back();
    else { const back = n.keep(id, name); if (n.now === n.was) n.back = back; }
    n.now = name;
  }, [id]);
  React.useEffect(() => {
    if (!id) return undefined;
    const n = live.current;
    n.was = n.now = n.typed.trim(); n.done = false;
    const away = () => { if (document.visibilityState === 'hidden') write(false); };
    // In the capture phase: before the stores' own listeners, which put on disk what they hold at that moment.
    window.addEventListener('visibilitychange', away, true);
    return () => { window.removeEventListener('visibilitychange', away, true); write(false); };
  }, [id, write]);
  React.useEffect(() => {
    const t = setTimeout(write, KEEP_MS, false);
    return () => clearTimeout(t);
  }, [typed, write]);
  return (cancel) => {
    const n = live.current, same = !!cancel || n.typed.trim() === n.was;
    if (same) write(true);
    n.done = true;
    return same;
  };
}
