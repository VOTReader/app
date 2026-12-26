/* ═══════════════════════════════════════════════════════════════════════
   GardenPages — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The Garden's pages, as the book lies open: a photograph and the words
   beside it, two pages to a picture, each under the name of the letter its
   words are from. The small pictures come with the app, so the sheet is
   whole with no signal. A page can be typed for as well.
   ═══════════════════════════════════════════════════════════════════════ */

import { ActionSheet } from './SelectField.jsx';
import { UiButton, ValueTool } from './UiParts.jsx';
import { LetterWebLinks } from './LetterSongs.jsx';
import { GARDEN_LINKS, gardenLetterAt, gardenSmall } from '../../utils/garden.js';

/** The left page of each opening: 1, 3, 5 ... 209. */
const lefts = (/** @type {number} */ total) => Array.from({ length: Math.ceil(total / 2) }, (_, i) => 2 * i + 1);

/** @param {{ open: boolean, page: number, letters: import('../../utils/garden.js').GardenLetter[], onPick: (page: number) => void,
 *   onClose: () => void, size?: string, onSize?: (() => void) | null }} props
 *   size, onSize  the image size it is set to, and the way to change it */
export function GardenPages({ open, page, letters, onPick, onClose, size, onSize = null }) {
  const [typed, setTyped] = React.useState('');
  const hereRef = React.useRef(/** @type {HTMLButtonElement | null} */ (null));
  React.useLayoutEffect(() => {
    if (!open) return;
    setTyped('');
    if (hereRef.current && hereRef.current.scrollIntoView) hereRef.current.scrollIntoView({ block: 'center' });
  }, [open]);
  if (!open) return null;
  const go = (/** @type {any} */ e) => {
    e.preventDefault();
    const n = parseInt(typed, 10);
    if (n >= 1 && n <= GARDEN_TOTAL) onPick(n);
  };
  return (
    <ActionSheet open onClose={onClose} title="Pages" className="garden-pages-sheet">
      <div className="garden-pairs">
        {lefts(GARDEN_TOTAL).map((left) => {
          const letter = gardenLetterAt(letters, left);
          const right = Math.min(left + 1, GARDEN_TOTAL);
          const here = page === left || page === right;
          const nums = right > left ? left + '-' + right : String(left);
          return (
            <button key={left} type="button" ref={here ? hereRef : null} className={'garden-pair' + (here ? ' is-here' : '')}
              aria-current={here ? 'page' : undefined} data-autofocus={here ? '' : undefined}
              aria-label={(letter ? letter.title + ', ' : '') + (right > left ? 'pages ' + left + ' and ' + right : 'page ' + left)}
              /* the name asks for the words; a pair with no words opens at its first picture */
              onClick={() => onPick(letter ? letter.page : left)}>
              <span className="garden-pair-pic" style={gardenSmall(left, 2)} />
              <span className="garden-pair-words">
                {letter ? <span className="garden-pair-name">{letter.title}</span> : null}
                <span className="garden-pair-nums">{nums}</span>
              </span>
            </button>
          );
        })}
        <div className="garden-web"><LetterWebLinks letter={GARDEN_LINKS} /></div>
      </div>
      <div className="garden-pages-foot">
        <form className="garden-jump-form" onSubmit={go}>
          <label className="ui-field is-square garden-jump-field">
            <input type="number" inputMode="numeric" min="1" max={GARDEN_TOTAL} className="garden-jump-input" value={typed}
              onChange={(e) => setTyped(e.target.value)} placeholder="Page" aria-label={'Go to page, 1 to ' + GARDEN_TOTAL} />
          </label>
          <UiButton kind="primary" type="submit" className="garden-jump-go" disabled={!typed}>Go</UiButton>
        </form>
        {onSize ? <div className="garden-size"><span>Image size</span><ValueTool name="Image size" value={size} onClick={onSize} /></div> : null}
      </div>
    </ActionSheet>
  );
}
