/* ═══════════════════════════════════════════════════════════════════════
   TabsNavBtn — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The tabs button in every top bar: a small outlined box holding a little
   square and the number of open tabs. It is the one Corbin asked back
   (2026-12-21: "I'm not sure if I like the new tab button. I think I might
   like the old one better"). The word pill ("1 tab", walk #4, 11-28) had
   replaced it because a bare number read as nothing: the little square says
   "tab", and a screen reader still hears the words.

   Every size is in px (app.css, TABS), so it is the same box in the same
   place on every screen and at every Text size, and no bar gives up room.
   The one-time "Tap to switch tabs" bubble went with the pill: it could only
   show once a second tab was open, and this button is the only way to open one.
   ═══════════════════════════════════════════════════════════════════════ */

/** @param {{ open?: boolean, onPress?: () => void }} [props] `open`: the switcher's own bar has the button in the same place, lit;
 *  pressed again it goes back to the page, as in a phone's browser. */
export function TabsNavBtn({ open = false, onPress } = {}) {
  const ctx = React.useContext(TabsContext);
  if (!ctx || !ctx.enabled) return null;
  const { count, onOpen } = ctx;
  const words = `${count} tab${count === 1 ? '' : 's'} open`;
  return (
    <button type="button" className={'tabs-nav-btn' + (open ? ' is-open' : '')} onClick={() => (onPress || onOpen)()} title={words}
      aria-label={open ? `Back to the page, ${words}` : `Open tabs, ${words}`} aria-haspopup={open ? undefined : 'dialog'}>
      <span className="tabs-nav-btn-box" aria-hidden="true">
        <svg className="tabs-nav-btn-sq" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.2"><rect x="1" y="1" width="9" height="9" rx="2" /></svg>
        <span className="tabs-nav-btn-count">{count > 99 ? '99+' : count}</span>
      </span>
    </button>
  );
}
