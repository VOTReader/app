/* useKeptName: a name typed into a small sheet (a bookmark's) is kept when the sheet goes any way but its Cancel: a tap
   beside it, Back, a friend's link over it, the app put away or closed. The words used to live in the open sheet alone. */

/** How long after the last letter the name is saved: a page torn down by a link has no time left for it. */
const KEEP_MS = 700;

/**
 * @param {string | null | undefined} id what is being named; none while the sheet is closed
 * @param {string} typed what stands in the field
 * @param {(id: string, name: string) => void} keep
 * @returns {(cancel?: boolean) => void} call it when the sheet is answered: Save sees to the name itself; Cancel and
 *   Delete (true) put back the name it had, so Delete's Undo brings that one
 */
export function useKeptName(id, typed, keep) {
  const live = React.useRef({ typed, keep, was: typed, now: typed, done: false });
  live.current.typed = typed;
  live.current.keep = keep;
  const write = React.useCallback(() => {
    const n = live.current, name = n.typed.trim() || n.was.trim();   // an emptied field: the name it had, not a scrap typed on the way
    if (!id || n.done || !name || name === n.now.trim()) return;
    n.now = name;
    n.keep(id, name);
  }, [id]);
  React.useEffect(() => {
    if (!id) return undefined;
    const n = live.current;
    n.was = n.now = n.typed; n.done = false;
    const away = () => { if (document.visibilityState === 'hidden') write(); };
    // In the capture phase: before the stores' own listeners, which put on disk what they hold at that moment.
    window.addEventListener('visibilitychange', away, true);
    return () => { window.removeEventListener('visibilitychange', away, true); write(); };
  }, [id, write]);
  React.useEffect(() => {
    const t = setTimeout(write, KEEP_MS);
    return () => clearTimeout(t);
  }, [typed, write]);
  return (cancel) => {
    const n = live.current;
    if (cancel && id && n.now !== n.was) n.keep(id, n.was);
    n.done = true;
  };
}
