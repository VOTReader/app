/* The app's one confirm: the question, any lines under it, then Cancel and the act. Not for the journal entry and the
   wipe (Settings), which ask more, nor for closing a tab.
   question string or node
   yesLabel default "Yes, delete"; "Yes, remove" where nothing is lost for good
   onCancel, onConfirm; cancelLabel, default "Cancel"
   lines under the question: strings, or { text, warn }
   card a surface card of its own, for a strip that stands alone in a list
   label names the strip as a group for a screen reader
   asker () => the button that asked, drawn again among others once it is answered
   className extra classes
   Back and Escape are Cancel. The focus goes to Cancel, with the question said, and comes back when it is answered. */

import { spotOf, pageHeading, focusHeading } from '../../utils/focus-return.js';

/**
 * @param {{ question: any, yesLabel?: any, cancelLabel?: any,
 *   lines?: Array<any>, card?: boolean, label?: string,
 *   onCancel: any, onConfirm: any, className?: any, asker?: () => HTMLElement | null }} props
 */
export function ConfirmStrip({ question, yesLabel, cancelLabel = 'Cancel', lines = [],
  card = false, label, onCancel, onConfirm, className, asker: again }) {
  const cls = 'ui-confirm' + (card ? ' is-card' : '') + (className ? ' ' + className : '');
  // A registry id of its own, or two strips at once would share one, and the first to go would take the second's Back.
  const _id = React.useId();
  useModalRegistry({ id: 'confirm-strip:' + _id, dismiss: onCancel, active: true });
  // The strip takes the place of the button that opened it, so the focus goes to Cancel, the safe answer, without a
  // scroll. Answered, it goes to the button that asked, or to what stands there now: that button drawn again, or the
  // row that moved up.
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
