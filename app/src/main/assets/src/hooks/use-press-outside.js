/* ═══════════════════════════════════════════════════════════════════════
   use-press-outside: a press beside a thing that is open closes it
   ═══════════════════════════════════════════════════════════════════════
   The top bar's menus, the Scripture Web's own menu and its "Go to" box, and the question under a paragraph of the
   journal. The press is heard on its way down (capture), so it closes even where what lies under it keeps it to itself,
   and the press that opened the thing is over before anyone listens.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * @param {boolean} open
 * @param {(string | { current: Element | null })[]} inside  what may be pressed without closing: refs, or a selector
 * @param {(e: Event) => void} onOutside
 */
export function usePressOutside(open, inside, onOutside) {
  const now = React.useRef({ inside, onOutside });
  now.current = { inside, onOutside };
  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (/** @type {Event} */ e) => {
      const t = /** @type {Element} */ (e.target);
      if (!now.current.inside.some((own) => (typeof own === 'string' ? t.closest && t.closest(own) : own.current && own.current.contains(t)))) now.current.onOutside(e);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);
}
