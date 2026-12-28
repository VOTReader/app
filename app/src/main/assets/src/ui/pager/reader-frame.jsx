/* ═══════════════════════════════════════════════════════════════════════
   reader-frame — what stands around the pages of the reader, and one page of it standing still
   ═══════════════════════════════════════════════════════════════════════
   The frame is the bar over the pages, the box they turn in and the two floating arrows. It stands still while they turn
   (ReaderPager.jsx). In a list with a bar of its own (a plan day) that bar takes the reader's place, and the frame says so in
   its attributes: data-list = the list's kind, data-side on a side trip from it. The list's owner styles it (app.css).

   ReaderStill is the same frame round one page that nothing moves: what a tab was left on, drawn out of sight for its card
   (TabStage.jsx). Its page stands as a page beside does (page-context.js): all of it drawn, none of it acting.
   ═══════════════════════════════════════════════════════════════════════ */

import { RouteSlot } from '../../components/RouteSlot.jsx';
import { placeKey, placeOfKey } from '../../utils/reading-order.js';
import { readingOf, tabNavOf, returnToReadingList } from '../../utils/reading-list.js';
import { pageKind } from '../../utils/page-turn.js';
import { StickyChapterNav } from '../components/StickyChapterNav.jsx';
import { TopBar } from '../components/TopBar.jsx';
import { PassageDoor } from '../components/PassageDoor.jsx';
import { PageContext } from './page-context.js';
import { pageEnds, pageArrows } from './page-ends.js';

/** @typedef {import('../../utils/reading-list.js').Page} Page */
/** @typedef {ReturnType<typeof readingOf>} Reading */

/** Is there a page to read on this tab? (The Garden is a viewer of its own.) @param {any} tab */
export function readsHere(tab) {
  const { place } = readingOf(tab);
  return !!place && place.kind !== 'garden' && (!place.kind.startsWith('plan-') || !!pageKind(place.kind));
}

/** What draws a page: a registered kind draws itself, the rest are the app's routes. @param {Page} p @param {boolean} active @param {() => Record<string, () => any>} table */
export function routeOf(p, active, table) {
  const own = pageKind(p.place.kind);
  if (own) return () => own(p.place, { active });
  const r = table();
  return r[tabNavOf(p.place).screen] || r.home;
}

/** The bars the pages hand over, by page. The one on show reads its page's. */
export function createBars() {
  const parts = new Map(); const subs = new Set();
  return {
    set(/** @type {string} */ id, /** @type {any} */ p) { parts.set(id, p); subs.forEach((f) => f()); },
    drop(/** @type {string} */ id) { parts.delete(id); },
    get: (/** @type {string} */ id) => parts.get(id) || null,
    subscribe: (/** @type {() => void} */ f) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}
/** @typedef {ReturnType<typeof createBars>} Bars */

/** A page's bar parts, live. @template T @param {Bars} bars @param {() => T} read @returns {T} */
export function useBars(bars, read) { return React.useSyncExternalStore(React.useCallback((cb) => bars.subscribe(cb), [bars]), read); }

/** The places whose page is words to mark. */
const READS = new Set(['bible', 'letter', 'study']);

/** The bar over the pages: the list's own (a plan day), else the bar of the page being read. */
function ReaderBar(/** @type {{ bars: Bars, id: string, at: Reading, tab: any, navRef?: any, drawn: boolean }} */ { bars, id, at, tab, navRef, drawn }) {
  const parts = useBars(bars, () => bars.get(id));
  if (!at.bar) return <TopBar {...(parts || {})} navRef={navRef} />;
  const Bar = at.bar.Bar; const home = placeOfKey(tab.listAt) || at.place;
  const n = (home && at.bar.position && at.bar.position(home)) || { at: 0, of: 0 };
  return <Bar list={at.bar.id} place={at.place} home={home} at={n.at} of={n.of} sideTrip={at.sideTrip} onReturn={returnToReadingList} drawn={drawn} />;
}

/**
 * @param {{ bars: Bars, id: string, at: Reading, tab: any, ends: import('./page-ends.js').Ends, navRef?: any, drawn?: boolean, children?: any }} props
 *   id: the page whose bar is on show; drawn: for a picture, so nothing in the bar may act on the app
 */
export function ReaderFrame({ bars, id, at, tab, ends, navRef = null, drawn = false, children }) {
  const cls = useBars(bars, () => (bars.get(id) || {}).className || '');
  const kind = at.bar ? String(at.bar.id).split(':')[0] : undefined;
  return (
    <div className={'screen-layout reader' + (cls ? ' ' + cls : '')} data-list={kind} data-side={at.bar && at.sideTrip ? (at.far ? 'far' : '1') : undefined}>
      <ReaderBar bars={bars} id={id} at={at} tab={tab} navRef={navRef} drawn={drawn} />
      {drawn || !READS.has(at.place.kind) ? null : <PassageDoor kind={at.place.kind} />}
      {children}
      <StickyChapterNav arrows={pageArrows(ends)} />
    </div>
  );
}

/** @param {{ tab: any, build: () => Record<string, () => any> }} props build: the routes, from deps turned to this tab */
export function ReaderStill({ tab, build }) {
  const [bars] = React.useState(createBars);
  const at = readingOf(tab); const page = /** @type {Page} */ (at.page);
  const id = placeKey(page.place), ends = pageEnds(page);
  const ctx = { active: false, id, ends, frame: (/** @type {any} */ p) => bars.set(id, p), bar: () => null };
  return (
    <ReaderFrame bars={bars} id={id} at={at} tab={tab} ends={ends} drawn>
      <div className="pager-viewport"><div className="pager-strip"><div className="pager-page is-active">
        <PageContext.Provider value={ctx}><RouteSlot route={routeOf(page, false, build)} /></PageContext.Provider>
      </div></div></div>
    </ReaderFrame>
  );
}
