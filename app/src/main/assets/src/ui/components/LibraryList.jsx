/* ═══════════════════════════════════════════════════════════════════════
   LibraryList — the parts every Library list shares (W2, the UI pass,
   mock v2 library.html). Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Every list (Notes, a notebook, Highlights, Bookmarks, Links, History):
   title in the bar, a search pill, one quiet line "N things · Newest first",
   rows with a menu. These are the pill, the line and the sort sheet; the rows
   are the screens' own (or UiParts' ListRow). CSS: app.css "W2 LIBRARY FAMILY".
   ═══════════════════════════════════════════════════════════════════════ */

import { UiIcon } from './UiIcon.jsx';
import { ValueTool } from './UiParts.jsx';
import { SelectSheet } from './SelectField.jsx';
import { countOf } from '../../utils/download-tree.js';
import { navHandoff } from '../../utils/nav-handoff.js';

/** The two orders every Library list offers, by the words the bar line shows. */
export const SORT_OPTIONS = Object.freeze([
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
]);

/** @param {string} id @param {ReadonlyArray<{ id: string, label: string }>} [options] @returns {string} */
export const sortLabel = (id, options = SORT_OPTIONS) => (options.find((o) => o.id === id) || options[0]).label;

/**
 * The placeholder a field shows: the whole one while it fits, else its first word ("Search history" -> "Search").
 * history-headers (12-01): a one-line field cannot wrap its placeholder, so at 280-300 % on a 360 px phone Chrome cut it
 * to "Search hi…". The screen's title already says which list it is, and the field's accessible name keeps every word.
 * @param {string} full @param {number} need the whole placeholder's width @param {number} have the field's text width
 * @returns {string}
 */
export function fittingPlaceholder(full, need, have) {
  if (!full || !(have > 0) || !(need > have + 0.5)) return full;
  return full.trim().split(/\s+/)[0] || full;
}

/** @type {any} */ let measureCtx = null;
/** The width `text` takes in `el`'s font, or 0 where nothing is laid out (jsdom) or no canvas can measure it. */
function textWidth(/** @type {HTMLElement} */ el, /** @type {string} */ text) {
  try {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    if (!measureCtx) return 0;
    const cs = getComputedStyle(el);
    measureCtx.font = [cs.fontStyle, cs.fontWeight, cs.fontSize, cs.fontFamily].join(' ');
    return measureCtx.measureText(text).width + (parseFloat(cs.letterSpacing) || 0) * text.length;
  } catch (_e) { return 0; }
}

/**
 * The placeholder for the field `ref` holds, measured again when the field resizes, when the text size or the theme
 * changes (the root's class and style) and once the fonts have loaded.
 * @param {{ current: HTMLInputElement | null }} ref @param {string} full @returns {string}
 */
function useFittingPlaceholder(ref, full) {
  const [shown, setShown] = React.useState(full);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') { setShown(full); return undefined; }
    const measure = () => {
      const cs = getComputedStyle(el);
      const have = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      setShown(have > 0 ? fittingPlaceholder(full, textWidth(el, full), have) : full);
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el);
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(measure) : null;
    if (mo) mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    let live = true;
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (live) measure(); }, () => {});
    return () => { live = false; if (ro) ro.disconnect(); if (mo) mo.disconnect(); };
  }, [ref, full]);
  return shown;
}

/**
 * The search pill: a muted icon and a type=search field. Its placeholder shortens to its first word only where the
 * whole one would be cut (fittingPlaceholder); the field's accessible name is always the whole one.
 * @param {{ placeholder: string, label?: string, value: string, onChange: (v: string) => void, className?: string }} props
 */
export function ListSearch({ placeholder, label, value, onChange, className = '' }) {
  const ref = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  const shown = useFittingPlaceholder(ref, placeholder);
  return (
    <label className={'ui-field lib-search' + (className ? ' ' + className : '')}>
      <UiIcon name="search" />
      <input ref={ref} type="search" placeholder={shown} aria-label={label || placeholder} value={value}
        onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** The slot a list's view is kept in: one per tab, in memory (utils/nav-handoff.js). @param {any} tabId @param {string} list */
export const listViewSlot = (tabId, list) => 'listView:' + (tabId == null ? '' : tabId) + ':' + list;

/**
 * What a list shows (its search words, filters, order), kept while the app runs: a reader who opens one of his green
 * highlights comes back to the green ones, not to all four hundred. Opened anew, the list starts plain (useOpenList).
 * @template {Record<string, any>} T
 * @param {string} list the screen's name @param {T} plain
 * @param {boolean} [anew] sent here from elsewhere with a view of its own (a notebook's card in the journal): what the tab kept is let go
 * @returns {[T, (patch: Partial<T>) => void]}
 */
export function useListView(list, plain, anew = false) {
  const ctx = /** @type {any} */ (React.useContext(TabsContext));
  const slot = listViewSlot(ctx && ctx.tabId, list);
  const held = React.useRef(/** @type {{ slot: string, view: T } | null} */ (null));
  const [, redraw] = React.useReducer((/** @type {number} */ n) => n + 1, 0);
  if (anew && !held.current) navHandoff.clear(slot);
  // another tab's list in the same place on the page brings its own view
  if (!held.current || held.current.slot !== slot) held.current = { slot, view: { ...plain, ...(navHandoff.peek(slot) || {}) } };
  /** @param {Partial<T>} patch */
  const change = (patch) => {
    const next = { ...plain, ...(held.current && held.current.view), ...patch };
    held.current = { slot, view: next };
    navHandoff.set(slot, next);
    redraw();
  };
  return [held.current.view, change];
}

/** Opens one of the lists anew, from the Library or Progress: no words, filter or notebook left over from last time.
 * @returns {(list: string, go: any) => () => void} */
export function useOpenList() {
  const ctx = /** @type {any} */ (React.useContext(TabsContext));
  return (list, go) => () => {
    navHandoff.clear(listViewSlot(ctx && ctx.tabId, list));
    if (list === 'notes-index') navHandoff.clear('notesReturnCtx');
    if (go) go();
  };
}

/**
 * The quiet line over a list: how many ("1 note", "3 of 12 notes" while searching) and the sort, which says what it
 * is set to (rule 14) and opens a two-choice sheet.
 * `options` replaces the two orders for a list that has more (Bookmarks: by place, by name).
 * @param {{ count: number, noun: string, of?: number, sort?: string, onSort?: (id: string) => void,
 *   options?: ReadonlyArray<{ id: string, label: string }> }} props
 */
export function ListLine({ count, noun, of, sort, onSort, options = SORT_OPTIONS }) {
  const [picking, setPicking] = React.useState(false);
  const words = of != null && of !== count ? count.toLocaleString('en-US') + ' of ' + countOf(of, noun) : countOf(count, noun);
  return (
    <div className="lib-qline">
      <span className="lib-qline-count">{words}</span>
      {onSort && sort ? (
        <>
          <ValueTool variant="link" name="Sort" value={sortLabel(sort, options)} onClick={() => setPicking(true)} />
          <SelectSheet open={picking} onClose={() => setPicking(false)} title="Sort" value={sort}
            options={[...options]} onChange={onSort} portal />
        </>
      ) : null}
    </div>
  );
}
