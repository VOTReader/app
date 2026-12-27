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
import { LongList } from './LongList.jsx';
import { UiButton, ValueTool } from './UiParts.jsx';
import { quotesKept } from './VerseLines.jsx';
import { SelectSheet } from './SelectField.jsx';
import { countOf } from '../../utils/download-tree.js';
import { findInList, foundSpans } from '../../utils/list-find.js';
import { MONTHS } from '../../utils/day-words.js';
import { navHandoff } from '../../utils/nav-handoff.js';
import { keepView, useTabView } from '../../utils/tab-view.js';
import { madePlace, onShelf, placeNamed, readOrder, shelfChoices } from '../../utils/made-place.js';
import { BgDrawContext } from './bg-draw.js';

/** The two orders every Library list offers, by the words the bar line shows. */
export const SORT_OPTIONS = Object.freeze([
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
]);

/** The orders of what he marked: when, or where. */
export const MADE_SORTS = Object.freeze([...SORT_OPTIONS, { id: 'place', label: 'By place', desc: 'The Bible, then the Volumes' }]);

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
  return full.trim().split(/[\s,]+/)[0] || full;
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
 * The search pill: a muted icon, a type=search field, and an x while it holds words, which leaves the keyboard as it was.
 * Enter puts the keyboard away: the list under it has answered already. Its placeholder shortens to its first word only where the
 * whole one would be cut (fittingPlaceholder); the field's accessible name is always the whole one.
 * @param {{ placeholder: string, label?: string, value: string, onChange: (v: string) => void, className?: string }} props
 */
export function ListSearch({ placeholder, label, value, onChange, className = '' }) {
  const ref = React.useRef(/** @type {HTMLInputElement | null} */ (null));
  const shown = useFittingPlaceholder(ref, placeholder);
  return (
    <label className={'ui-field lib-search' + (className ? ' ' + className : '')}>
      <UiIcon name="search" />
      <input ref={ref} type="search" enterKeyHint="search" placeholder={shown} aria-label={label || placeholder} value={value}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
      {value ? <button type="button" className="lib-search-clear" aria-label="Clear search" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange('')}><UiIcon name="x" size="sm" /></button> : null}
    </label>
  );
}

/**
 * What a list shows (its search words, filters, order), kept with the tab (utils/tab-view.js): a reader who opens one of
 * his green highlights comes back to the green ones, not to all four hundred. Opened anew, the list starts plain (useOpenList).
 * @template {Record<string, any>} T
 * @param {string} list the screen's name @param {T} plain
 * @param {boolean} [anew] sent here from elsewhere with a view of its own (a notebook's card in the journal): what the tab kept is let go
 * @returns {[T, (patch: Partial<T>) => void]}
 */
export function useListView(list, plain, anew = false) {
  const bg = /** @type {any} */ (React.useContext(BgDrawContext));
  return useTabView(list, plain, { anew, drawn: bg ? bg.views || {} : null });
}

/** Opens one of the lists anew, from the Library or Progress: no words, filter or notebook left over from last time.
 * @returns {(list: string, go: any) => () => void} */
export function useOpenList() {
  return (list, go) => () => {
    keepView(list, null);
    if (list === 'notes-index') navHandoff.clear('notesReturnCtx');
    if (go) go();
  };
}

/** localStorage: the order the reader last gave each list, by the list's name. */
const ORDERS_KEY = 'vot-list-orders';
/** @returns {Record<string, string>} */
const orders = () => { try { return JSON.parse(localStorage.getItem(ORDERS_KEY) || '{}') || {}; } catch (_e) { return {}; } };
/** The order a list opens in: the one he last chose for it. @param {string} list @param {ReadonlyArray<{ id: string }>} [options] */
export const keptOrder = (list, options = MADE_SORTS) => { const o = orders()[list]; return options.some((x) => x.id === o) ? o : 'newest'; };
/** @param {string} list @param {string} id */
export function keepOrder(list, id) { try { localStorage.setItem(ORDERS_KEY, JSON.stringify({ ...orders(), [list]: id })); } catch (_e) { /* newest first the next time */ } }

/** A list longer than this has headings and says where to look: a shorter one is seen whole. */
const MANY = 12;
/** "October", "October 2025" in another year. @param {number} ts */
export const monthOf = (ts) => { const d = new Date(ts); return ts ? MONTHS[d.getMonth()] + (d.getFullYear() === new Date().getFullYear() ? '' : ' ' + d.getFullYear()) : 'No date'; };

/**
 * A list of what the reader made (Highlights, Notes, a notebook, Bookmarks, Links, the Journal) as it stands on the page: the rows his words
 * find, on the shelf he picked, in his order, a long one under headings (the months, or the books and volumes).
 * `rows` is the same array until the store changes. `textOf` answers in foldLower's letters.
 * @template T
 * @param {{ rows: T[], keysOf: (r: T) => string[], timeOf: (r: T) => number, textOf: (r: T) => string, typed: string, sort: string,
 *   shelf?: string, by?: ((a: T, b: T) => number) | null, only?: ((r: T) => boolean) | null, ends?: number, deps?: any[] }} o by: an
 *   order of the list's own; only: its own filter; ends: how many of its keys say where it is (a link stands at both its ends;
 *   the others are found by a typed reference only); deps: what those and textOf go by
 * @returns {{ shown: T[], items: any[], shelves: ReturnType<typeof shelfChoices>, on: string, marks: string | string[] }} on: the picked shelf, ''
 *   once it holds nothing; marks: what Found marks in a row: the words typed, or a place as he typed it and as it is written
 */
export function useMadeList({ rows, keysOf, timeOf, textOf, typed, sort, shelf = '', by = null, only = null, ends = 1, deps = [] }) {
  const placeOf = React.useMemo(() => new Map(rows.map((r) => [r, keysOf(r).slice(0, ends).map(madePlace)])), [rows]);   // eslint-disable-line react-hooks/exhaustive-deps -- keysOf reads the row only
  const shelves = React.useMemo(() => (rows.length > MANY || shelf ? shelfChoices([...placeOf.values()]) : []), [placeOf]);   // eslint-disable-line react-hooks/exhaustive-deps -- of the rows
  const on = shelves.some((s) => s.id === shelf) ? shelf : '';
  const [shown, items, marks] = React.useMemo(() => {
    const named = placeNamed(typed);
    /** @type {(r: T) => any[]} */
    const at = (r) => placeOf.get(r) || [];
    const key = (/** @type {T} */ r) => keysOf(r)[0] || '';
    const place = (/** @type {T} */ a, /** @type {T} */ b) => readOrder(key(a), key(b)) || timeOf(a) - timeOf(b);
    const rowsNow = findInList(rows, typed, textOf, { words: (r) => at(r).map((p) => p.words).join('\n'), is: named && ((r) => keysOf(r).some(named.is)), said: named ? named.said : '' })
      .filter((r) => onShelf(at(r), on) && (!only || only(r)))
      .sort(by || (sort === 'place' ? place : sort === 'oldest' ? (a, b) => timeOf(a) - timeOf(b) || place(b, a) : (a, b) => timeOf(b) - timeOf(a) || place(a, b)));
    /** @type {any[]} */
    const drawn = [];
    let heads = 0;
    if (rowsNow.length > MANY && !by) {
      let head = /** @type {any} */ (null);
      for (const r of rowsNow) {
        const label = sort === 'place' ? at(r)[0].shelf.label : monthOf(timeOf(r));
        if (!head || head.head !== label) { drawn.push(head = { head: label, count: 0 }); heads++; }
        head.count++;
        drawn.push(r);
      }
    }
    return [rowsNow, heads > 1 ? drawn : rowsNow, named ? [typed, named.said] : typed];
  }, [placeOf, typed, sort, on, ...deps]);   // eslint-disable-line react-hooks/exhaustive-deps -- the closures go by deps
  return { shown, items, shelves, on, marks };
}

/** A made list drawn: LongList, with the headings useMadeList put between the rows.
 * @param {{ name: string, items: any[], keyOf: (r: any) => string, row: (r: any) => any, list: (rows: any[]) => any }} props */
export function MadeList({ keyOf, row, ...rest }) {
  const [at, setAt] = React.useState(/** @type {{ head: string, column: Element | null } | null} */ (null));   // the heading that was tapped
  const reach = React.useRef(/** @type {((key: string) => void) | null} */ (null)), to = React.useRef(/** @type {{ head: string, column: Element | null } | null} */ (null));
  const heads = at ? rest.items.filter((x) => x.head) : [];
  // Once the sheet is gone, and has given the focus back: a year up the list, the heading picked stands at the top.
  React.useEffect(() => {
    const go = to.current;
    if (at || !go || !go.column) return;
    to.current = null;
    const find = () => [.../** @type {Element} */ (go.column).querySelectorAll('.lib-head')].find((h) => h.getAttribute('data-place') === 'in ' + go.head);
    queueMicrotask(() => {   // rows are drawn on the spot, which React does not do inside an effect
      if (!find() && reach.current) reach.current('in ' + go.head);
      const head = find(), button = head && head.querySelector('button');
      if (head && head.scrollIntoView) head.scrollIntoView({ block: 'start' });
      if (button) button.focus({ preventScroll: true });
    });
  }, [at]);
  return (
    <>
      <LongList {...rest} reach={reach} keyOf={(x) => (x.head ? 'in ' + x.head : keyOf(x))}
        row={(x) => (x.head ? (
          <h2 key={'in ' + x.head} data-place={'in ' + x.head} className="ui-label-row lib-head">
            <button type="button" className="lib-head-go" aria-haspopup="dialog" onClick={(e) => setAt({ head: x.head, column: e.currentTarget.closest('.screen-scroll') })}>
              <span className="ui-label">{x.head}</span><UiIcon name="down" size="sm" />
            </button> <span className="ui-label-aside">{x.count}</span>
          </h2>
        ) : row(x))} />
      <SelectSheet open={!!at} onClose={() => setAt(null)} title="Go to" value={at ? at.head : ''} portal
        options={heads.map((x) => ({ id: x.head, label: x.head, meta: String(x.count) }))} onChange={(id) => { to.current = at && { ...at, head: id }; }} />
    </>
  );
}

/** Nothing found, said one way on every list: the words typed, the shelf looked on and the way to look on all of them, or what
 * the list itself offers (children).
 * @param {{ noun: string, typed: string, made?: { shelves: any[], on: string }, onEverywhere?: () => void, children?: any }} props */
export function ListNone({ noun, typed, made = { shelves: [], on: '' }, onEverywhere, children = null }) {
  const words = typed.trim();
  return (
    <div className="lib-none" role="status">
      <p>No {noun}{made.on ? ' in ' + sortLabel(made.on, made.shelves) : ''}{words ? ' match “' + words + '”' : ''}.</p>
      {made.on && onEverywhere ? <UiButton kind="text" small onClick={onEverywhere}>Look everywhere</UiButton> : children}
    </div>
  );
}

/** Words of a row with what the search found marked in them. @param {{ text: string, typed: string | string[] }} props typed: useMadeList's marks */
export function Found({ text, typed }) {
  const spans = typed ? foundSpans(text, typed) : [];
  let at = 0;
  return <>{spans.map(([from, to]) => { const before = text.slice(at, from); at = to; return <React.Fragment key={from}>{quotesKept(before)}<mark className="lib-found">{text.slice(from, to)}</mark></React.Fragment>; })}{quotesKept(text.slice(at))}</>;
}

/**
 * The quiet line over a list: how many ("1 note", "3 of 12 notes" while searching) and the sort, which says what it
 * is set to (rule 14) and opens a two-choice sheet.
 * `options` replaces the two orders for a list that has more (Bookmarks: by place, by name). `shelves`: where to look, once the
 * list is long and on more than one shelf (useMadeList).
 * @param {{ count: number, noun: string, of?: number, sort?: string, onSort?: (id: string) => void,
 *   options?: ReadonlyArray<{ id: string, label: string }>, shelves?: any[], shelf?: string, onShelf?: (id: string) => void }} props
 */
export function ListLine({ count, noun, of, sort, onSort, options = SORT_OPTIONS, shelves = [], shelf = '', onShelf: pickShelf }) {
  const [picking, setPicking] = React.useState('');
  const stop = () => setPicking('');
  const where = !!pickShelf && shelves.length > 0;
  const all = of == null || of === count;
  const words = countOf(all ? count : /** @type {number} */ (of), noun), cut = words.lastIndexOf(' ');
  return (
    <div className="lib-qline">
      <span className="lib-qline-count"><span>{(all ? '' : count.toLocaleString('en-US') + ' of ') + words.slice(0, cut)}</span>{words.slice(cut)}</span>
      <span className="lib-qline-tools">
        {where ? (
          <>
            <ValueTool name="Where" value={sortLabel(shelf, shelves)} onClick={() => setPicking('shelf')} />
            <SelectSheet open={picking === 'shelf'} onClose={stop} title="Where" value={shelf} options={shelves} onChange={pickShelf} portal className="lib-where" />
          </>
        ) : null}
        {onSort && sort ? (
          <>
            <ValueTool name="Sort" value={sortLabel(sort, options)} onClick={() => setPicking('sort')} />
            <SelectSheet open={picking === 'sort'} onClose={stop} title="Sort" value={sort}
              options={[...options]} onChange={onSort} portal />
          </>
        ) : null}
      </span>
    </div>
  );
}
