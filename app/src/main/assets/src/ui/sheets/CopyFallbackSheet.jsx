/* The words a refused Copy or Share couldn't deliver (utils/copy-share.js 'failed'), kept on the screen in a box to
   select from, with "Try again". That runs copyFromSelection() inside the tap with the text selected, so
   execCommand('copy') can work where the Clipboard API was refused. Refused again, it says how to do it by hand. */

import { copyFromSelection } from '../../utils/copy-share.js';
import { SheetHandle } from '../components/SheetHandle.jsx';
import { byHand } from '../../utils/device-word.js';

/**
 * @param {{ text: string, verb?: 'copy' | 'share', what?: string, onClose: () => void, onCopied: () => void }} props
 *   what: what the text is, in the instructions ("passage"; the ⋯ menu's
 *   Copy website link says "link", cp2)
 */
export function CopyFallbackSheet({ text, verb, what = 'passage', onClose, onCopied }) {
  const fieldRef = React.useRef(/** @type {HTMLTextAreaElement | null} */ (null));
  const [stillBlocked, setStillBlocked] = React.useState(false);
  const trapRef = useFocusTrap(true);
  useModalRegistry({ id: 'copy-fallback', dismiss: () => onClose() });

  // Select the passage on open, so the platform's own Copy is one gesture away.
  React.useEffect(() => {
    const f = fieldRef.current;
    if (!f) return;
    try { f.focus(); f.select(); } catch (_e) { /* focus can throw in exotic hosts */ }
  }, []);

  const retry = () => {
    copyFromSelection(fieldRef.current, text).then((r) => {
      if (r === 'copied') onCopied();
      else setStillBlocked(true);
    });
  };

  const rows = Math.min(7, Math.max(2, Math.ceil(text.length / 38)));

  // Out of the bar it may be asked for in: there it lay under the tabs, with "Try again" behind them.
  return ReactDOM.createPortal(
    <div className="copy-fallback-overlay" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div
        className="copy-fallback"
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-fallback-title"
        aria-describedby="copy-fallback-help"
        onClick={(e) => e.stopPropagation()}
      >
        {/* #11: the app's grabber and x (a look sheet), in place of a drawn bar and a worded Close at the foot */}
        <SheetHandle onClose={() => onClose()} />
        <h2 id="copy-fallback-title" className="ui-sheet-title copy-fallback-title">
          {verb === 'share' ? 'Couldn’t share' : 'Couldn’t copy'}
        </h2>
        <p id="copy-fallback-help" className="ui-sheet-body copy-fallback-help">
          {stillBlocked
            ? 'Still blocked. ' + byHand('Press and hold', 'Right-click') + ' the ' + what + ', choose Select all, then Copy.'
            : 'Copy the selected ' + what + ' below, or try again.'}
        </p>
        <textarea
          ref={fieldRef}
          className="copy-fallback-text"
          readOnly
          value={text}
          rows={rows}
          aria-label={'The ' + what}
        />
        <div className="copy-fallback-actions">
          <button type="button" className="ui-btn is-primary copy-fallback-btn primary" onClick={retry}>Try again</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
