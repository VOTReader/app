/* ═══════════════════════════════════════════════════════════════════════
   ConfirmStrip — Cluster D (esbuild bundle-d.js)
   ───────────────────────────────────────────────────────────────────────
   Standardized two-button delete/remove confirm strip. The "Q? [Cancel]
   [Yes, do it]" pattern used everywhere except the type-DELETE paths
   (journal entry, settings nuke) and the still-instant tab close.

   The kit's one confirm (.ui-confirm, app.css "one confirm"): the question,
   any lines under it, then Cancel (an outlined button) and the act (a danger
   button, or the primary one for a go). It wraps: at large text the two
   buttons drop under the words instead of squeezing them. `card` draws it
   as its own surface card (a strip that stands alone in a list).

   Props:
     question    Required. String or ReactNode rendered in the question
                 slot.
     yesLabel    Optional. Defaults to "Yes, delete". Use "Yes, remove"
                 for non-permanent removals (link, highlight).
     onCancel    Required. Fires when Cancel is tapped.
     onConfirm   Required. Fires when the Yes button is tapped.
     cancelLabel Optional. Defaults to "Cancel".
     lines       Optional. Lines under the question: strings, or { text, warn }.
     card        Optional. Its own surface card.
     label       Optional. Names the strip as a group for screen readers.
     asker       Optional. () => the button that asked, drawn again among others once it is answered.

   Back / Escape answers Cancel. Focus moves to Cancel when it opens, with the question said, and comes back when it
   is answered.
     className   Optional extra classes appended after "ui-confirm".

   Usage:
     const [confirming, setConfirming] = React.useState(false);
     return confirming
       ? <ConfirmStrip
           question="Delete this bookmark?"
           onCancel={() => setConfirming(false)}
           onConfirm={() => { doDelete(); setConfirming(false); }}
         />
       : <button onClick={() => setConfirming(true)}>Delete</button>;
   ═══════════════════════════════════════════════════════════════════════ */

import { spotOf, pageHeading, focusHeading } from '../../utils/focus-return.js';

/**
 * @param {{ question: any, yesLabel?: any, cancelLabel?: any,
 *   lines?: Array<any>, card?: boolean, label?: string,
 *   onCancel: any, onConfirm: any, className?: any, asker?: () => HTMLElement | null }} props
 */
export function ConfirmStrip({ question, yesLabel, cancelLabel = 'Cancel', lines = [],
  card = false, label, onCancel, onConfirm, className, asker: again }) {
  const cls = 'ui-confirm' + (card ? ' is-card' : '') + (className ? ' ' + className : '');
  // W1.5(a.2) — per-instance UNIQUE registry ID via React.useId(): two strips on screen at once (a list's row and its
  // sheet) must not share one Map entry, or unmounting the first drops the second's Back.
  const _id = React.useId();
  useModalRegistry({ id: 'confirm-strip:' + _id, dismiss: onCancel, active: true });
  // n185: the strip replaces the button that opened it, so focus would fall to <body>. It moves to
  // Cancel, the safe answer; preventScroll because the strip sits where the reader just tapped.
  // Answered, the strip goes, and the focus on its button with it. The button that asked takes it back where it still
  // stands (Cancel all, with the strip under it); else what stands in the strip's place now: that button drawn again, or
  // after a delete the row that moved up.
  const rootRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const cancelRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  const againRef = React.useRef(again); againRef.current = again;
  React.useLayoutEffect(() => {
    const root = rootRef.current;
    const asked = document.activeElement;
    const b = cancelRef.current;
    if (b) b.focus({ preventScroll: true });
    return () => {
      if (!root || !root.contains(document.activeElement)) return;
      const spot = spotOf(root), bar = root.closest('[role="toolbar"]');
      queueMicrotask(() => {
        // The chosen words' own sheet, gone with the answer, gives the focus to its verse.
        if ((document.activeElement && document.activeElement !== document.body) || (bar && !bar.isConnected)) return;
        const asker = asked instanceof HTMLElement && asked !== document.body && asked.isConnected ? asked : againRef.current && againRef.current();
        if (asker) { asker.focus({ preventScroll: true }); return; }
        if (!(spot && spot.focus())) focusHeading(pageHeading());
      });
    };
  }, []);
  return (
    <div ref={rootRef} className={cls} role={label ? 'group' : undefined} aria-label={label}>
      <div className="ui-confirm-text" id={_id + 'q'}>
        <p className="ui-confirm-q">{question}</p>
        {(lines || []).filter(Boolean).map((l, i) => (
          <p key={i} className={'ui-confirm-line' + (l && l.warn ? ' is-warn' : '')}>{l && l.text != null ? l.text : l}</p>
        ))}
      </div>
      <div className="ui-confirm-actions">
        {/* focus comes here first, past the question: the question is said with it */}
        <button ref={cancelRef} type="button" aria-describedby={_id + 'q'} className="ui-btn is-small is-outline ui-confirm-cancel" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" onClick={onConfirm} className="ui-btn is-small ui-confirm-yes is-danger">{yesLabel || 'Yes, delete'}</button>
      </div>
    </div>
  );
}
