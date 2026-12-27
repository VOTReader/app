// @ts-check
/* ═══════════════════════════════════════════════════════════════════════
   useFullscreenExit: a page that opens in full screen is left by the way out of full screen
   ═══════════════════════════════════════════════════════════════════════
   Bundled into dist/bundle-d.js. The Scripture Web and the Garden go full screen as they open.
   Chrome on a phone spends the first Back on leaving full screen, and the page never sees it: the
   web stayed up in a cramped strip under the browser's bars and two more presses got out (the hub's
   seam walk F4, 2026-10-22), and in the Garden a press did nothing a voice could tell (TalkBack on
   the S22, 2026-12-23). Full screen comes in only with such a page and nothing in it leaves full
   screen, so its end while the page is up means the reader asked out. Leaving the app ends full
   screen too, so the exit counts only if the page is still shown a moment later.
   ═══════════════════════════════════════════════════════════════════════ */

/** How long a fullscreen exit waits to see the page still shown before it counts as leaving (ms). */
export const EXIT_SETTLE_MS = 250;

/** A page that went took its full screen with it, and the browser has not ended it yet. Safari does that a moment later, under
 *  the page that came: the web in the next tab read it as his Back, and was left for the Library. */
let going = false;

/** @param {(() => void) | undefined} onLeave what Back means on the page now */
export function useFullscreenExit(onLeave) {
  const onLeaveRef = React.useRef(onLeave);
  onLeaveRef.current = onLeave;
  React.useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    let held = !!document.fullscreenElement && !going;
    /** @type {any} */
    let timer = 0;
    const onChange = () => {
      const now = !!document.fullscreenElement;
      if (held && !now) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (document.visibilityState === 'visible' && !document.fullscreenElement && onLeaveRef.current) onLeaveRef.current();
        }, EXIT_SETTLE_MS);
      }
      held = now;
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('fullscreenchange', onChange);
      going = !!document.fullscreenElement;
      if (going) document.addEventListener('fullscreenchange', () => { going = false; }, { once: true });
    };
  }, []);
}
