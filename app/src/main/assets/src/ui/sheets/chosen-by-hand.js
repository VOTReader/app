/* ═══════════════════════════════════════════════════════════════════════
   chosen-by-hand — the words a reader selects himself on a page to choose
   from. Cluster D (bundle-d), one for LetterExcerptPickerScreen.jsx and
   VersePickerScreen.jsx.
   ═══════════════════════════════════════════════════════════════════════ */

const held = () => { const sel = window.getSelection(); return !!sel && !sel.isCollapsed; };

/**
 * The reader's own selection, kept as what is chosen; and let go with it.
 *
 * It is read 150 ms after the last sign of it: Android has not always finished it as the finger lifts. A lift is not
 * sign enough: a long press there ends without a touchend that bubbles, and the selection's handles move without any
 * touch the page sees, so 'selectionchange' counts too, for every way there is.
 *
 * A selection he clears (a tap in the text) takes his choice with it. Not while the foot is pressed: some WebViews end
 * the selection on that very tap, before its click lands. Nor one that went because the focus did, into Find or, in
 * Safari, to any button Tab comes to. What was chosen for him, or by a tap, has no `byHand` and is not touched.
 *
 * @param {{ current: any }} pageRef the text he chooses from
 * @param {() => any} read the selection as a choice, `byHand`, or null
 * @param {(next: any) => void} setChosen
 */
export function useChosenByHand(pageRef, read, setChosen) {
  const readRef = React.useRef(read);
  readRef.current = read;
  /** `focus`: what had the focus as the words were read. */
  const hand = React.useRef(/** @type {{ look?: any, lift?: any, foot?: boolean, held?: boolean, focus?: Element | null }} */ ({})).current;

  const [on] = React.useState(() => {
    const letGo = () => {
      const sel = window.getSelection(), page = pageRef.current, at = document.activeElement;
      if (hand.foot || !sel || !page) return;
      if (sel.rangeCount ? sel.isCollapsed && page.contains(sel.anchorNode) : at === document.body || at === hand.focus) setChosen((/** @type {any} */ c) => (c && c.byHand ? null : c));
    };
    const look = () => {
      clearTimeout(hand.look);
      hand.look = setTimeout(() => {
        const own = readRef.current();
        if (own) { hand.focus = document.activeElement; setChosen(own); } else letGo();
      }, 150);
    };
    const press = () => { clearTimeout(hand.lift); hand.foot = true; };
    // Released without a click (a drag off it): looked at once more, when the selection has had its turn.
    const lift = () => { clearTimeout(hand.lift); hand.lift = setTimeout(() => { hand.foot = false; letGo(); }, 200); };
    return {
      look,
      page: { onMouseUp: look, onTouchEnd: look, onPointerDown: () => { hand.held = held(); } },
      foot: { onPointerDown: press, onPointerUp: lift, onPointerCancel: lift, onPointerLeave: lift },
      /** Is this click the end of a selection, or the tap that lets one go? */
      selecting: () => hand.held || held(),
    };
  });
  React.useEffect(() => {
    document.addEventListener('selectionchange', on.look);
    return () => { document.removeEventListener('selectionchange', on.look); clearTimeout(hand.look); clearTimeout(hand.lift); };
  }, [on, hand]);
  return on;
}
