/* TranslationSheet: the "Bible translation" sheet, one for the pill of the Bible's first page, a chapter's ⋯ menu and Settings.
   The rows are the translations in the reader's list; a tap reads that one. Over them stands which they are: the recommended
   ones, all there are, or his own, which "Edit" makes: the same rows, every one of them, with a check instead of the ring.
   Each tap is saved at once and changes every list that asks shownTranslations(); closing says what changed, with Undo, and
   once that offer is over the copies of what he put away leave the phone. The one he reads stays in the list whatever he taps. */

import { listed, saveShown, shownTranslations, translationLabel, translationOptions, translationSheetOptions, baseOf } from '../../data/translations.js';
import { OfflineEditions } from '../../utils/offline-editions.js';
import { recommendedTranslations } from '../../utils/recommended-translations.js';
import { showUndoToast } from '../../utils/toast.js';
import { Chip } from './UiParts.jsx';
import { SelectSheet } from './SelectField.jsx';

/** @param {{ id?: string, open: boolean, onClose: () => void, value: string, onChange: (v: string) => void, portal?: boolean, children?: any }} props
 *  children: a foot about the two Restored Name editions, drawn while one of them is */
export const TranslationSheet = (props) => (props.open ? <Choosing {...props} /> : null);   // opened, it begins anew

/** @param {Parameters<typeof TranslationSheet>[0]} props */
function Choosing({ value, onChange, onClose, children, ...rest }) {
  const all = translationOptions().map((o) => o.id);
  const shown = shownTranslations();
  const [edit, setEdit] = React.useState(false);
  // The list as this visit found it, as it left it last, and his own, which a second tap on a chip gives back. An Undo that still
  // stands over the sheet may change it meanwhile: then the visit begins from there.
  const visit = React.useRef({ was: shown, last: shown, own: shown }).current;
  if (visit.last.join() !== shown.join()) visit.was = visit.last = visit.own = shown;
  const door = React.useRef(/** @type {any} */ (null));
  /** @param {string[]} ids */
  const show = (ids) => saveShown(visit.last = listed(ids));
  const best = listed(recommendedTranslations());
  const sets = /** @type {[string, string[]][]} */ ([['Recommended', best], ['All ' + all.length, all]]).slice(+(best.length === all.length));   // no more than those in the app: one word for it
  const on = (/** @type {string[]} */ ids) => ids.join() === shown.join();

  const close = () => {
    const { was } = visit, [off, more] = [[was, shown], [shown, was]].map(([a, b]) => a.filter((id) => !b.includes(id)));
    const n = off.length + more.length, now = shown.join();
    if (n) showUndoToast('vot-toast-translations', off.length && more.length ? 'Translations changed'
      : (n > 1 ? n + ' translations' : translationLabel(off[0] || more[0])) + (more.length ? ' added' : ' removed'), () => {
      const now = shownTranslations();
      saveShown(all.filter((id) => off.includes(id) || (now.includes(id) && !more.includes(id))));
    }, {
      // Undone, or changed again since: that one's own end sees to it.
      onHide: () => setTimeout(() => { if (shownTranslations().join() === now) void OfflineEditions.tidy(); }),
    });
    onClose();
  };
  const rows = translationSheetOptions().filter((o) => edit || shown.includes(o.id))
    .map((o) => (edit && o.id === value ? { ...o, desc: 'Reading now' } : o));
  const stays = shown.filter((id) => listed(shown.filter((x) => x !== id)).includes(id));   // the one he reads, or the only whole Bible
  return (
    <SelectSheet {...rest} near={false} title="Bible translation" value={value} options={rows} many={edit ? shown : undefined} stays={stays}
      onClose={close} back={edit ? () => { door.current.focus(); setEdit(false); } : undefined}
      onChange={edit ? (id) => show(shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]) : onChange}
      top={(
        <div className="ui-chips trans-lists">
          {sets.map(([name, ids]) => (
            <Chip key={name} on={on(ids)} onClick={() => {
              if (!sets.some(([, s]) => on(s))) visit.own = shown;
              show(on(ids) ? visit.own : ids);
            }}>{name}</Chip>
          ))}
          <button ref={door} type="button" className="ui-link" onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button>
        </div>
      )}>
      {rows.some((o) => baseOf(o.id)) ? children : null}
    </SelectSheet>
  );
}
