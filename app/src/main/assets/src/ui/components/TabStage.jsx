/* Draws, out of sight, the page of a tab that has no picture (utils/page-picture.js), or one of another text size, font
   or stylesheet, so no card in the switcher is blank. At once when the switcher opens; before that one at a time in
   quiet moments.
   In a page of its own (page-picture.js openPage): a shadow root with the app's stylesheet and THAT page's body
   classes, so no query in the app finds it; a second Psalm 23 in the document would be marked read, or found by "find
   in page". It is the tab's own route with every action a no-op, under BgDrawContext (bg-draw.js), marked with his
   highlights, put at the tab's place and copied.
   Only reading and plain list screens: one that acts on the whole app as it mounts (Settings, Search, the journal's
   editor, the Garden…) keeps the picture taken when it was left. */

import { BgDrawContext } from './bg-draw.js';
import { TabBarView } from './TabBar.jsx';
import { ReadingDotContext } from './ResumeReadingNavBtn.jsx';
import { RouteSlot } from '../../components/RouteSlot.jsx';
import { COL_BY_KEY as COLS, READING_CHAIN as VOLUMES } from '../../data/scripture-resolution.js';
import { paintAnnotations } from '../../utils/paint-annotations.js';
import { ReaderStill, readsHere } from '../pager/reader-frame.jsx';
import { resolveActiveContent } from '../../utils/active-content.js';
import { barShown, litTab, sectionOf } from '../../utils/app-sections.js';
import { onIdle } from '../../utils/on-idle.js';
import { hearAll } from '../../utils/reader-hand.js';
import { openPage, readyPictures, stylesName, takePicture } from '../../utils/page-picture.js';
import { announcePlaced, placeTarget } from '../../utils/scroll-place.js';
import { fits, keepPicture, loadPictures, pictureOf, picturesVersion, savePictures, subscribePictures, sweepPictures } from '../../utils/tab-pictures.js';
import { useTabsOpen } from '../../utils/tab-switcher-state.js';
import { scrollKeyForTab, tabContentKey } from '../../utils/tabs.js';

/** Plain list screens drawn off screen (reading screens come from READING_SCREENS). */
export const BG_LIST_SCREENS = new Set([
  'home', 'library', 'volumes-home', 'scriptures-home', 'scripture-genre', 'studies-home',
  'bible-idx', 'matthew-idx', 'bible-study-index',
  ...VOLUMES.map((k) => COLS.get(k).indexScreen),
  'answers-group', 'answers-media', 'answers-saved',
  'history', 'my-progress', 'highlights-index', 'links-index', 'bookmarks-index', 'journal-home',
]);

/** True for a reading screen (drawn as one page of the reader, standing still). @param {string} screen */
export function bgReading(screen) {
  return typeof READING_SCREENS !== 'undefined' && READING_SCREENS.has(screen) && screen !== 'garden-view';
}

/** True when this tab's picture may be drawn off screen. @param {any} tab */
export function canDrawInBackground(tab) {
  const s = tab && (tab.screen || 'home');
  return !!s && (bgReading(s) ? readsHere(tab) : BG_LIST_SCREENS.has(s));
}

/** The tab fields the route deps carry under the same name (use-tabs Tab). */
const TAB_FIELDS = ['screen', 'bookId', 'chapterNum', 'letterId', 'studyId', 'studyChapterId', 'journalEntryId',
  'genreId', 'audioColKey', 'mode', 'showStudy', 'surpriseAnchor', 'titleFocusHidden',
  'headingsFocusHidden', 'fromWtlb', 'fromSearch', 'fromSurprise', 'fromSearchIndex', 'searchLanding', 'searchQuery',
  'searchScope', 'searchContext', 'navOrigin', 'gardenPage'];
/**
 * The functions a drawing keeps, as they only READ. Any other is a no-op, so one added to App's route deps draws inert
 * until it is named here
 * (TabStage.test.jsx holds this against app.jsx).
 */
export const BG_READERS = new Set(['isRead', 'getReadKey', 'getStudyById', 'getStudyChapter', 'studyReadKey']);
const NOOP = () => {};
/** No tap-through back pill on a drawn page (backAt reads the active tab's stack). */
const NO_BACK = () => ({ backHint: null, backActive: false });

/**
 * The app's route deps turned to another tab: its fields, its letter, book or chapter, its own end cards; every action
 * a no-op, and no
 * "Back to" pill.
 * @param {Record<string, any>} deps the deps App builds its own routes from
 * @param {any} tab
 * @param {(name: string) => (...args: any[]) => any} [act] what stands for an action (ui/pager/beside.js); nothing, where the drawing is only a picture
 * @returns {any}
 */
export function bgRouteDeps(deps, tab, act = () => NOOP) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const k of Object.keys(deps)) out[k] = typeof deps[k] === 'function' && !BG_READERS.has(k) ? act(k) : deps[k];
  for (const k of TAB_FIELDS) if (k in deps) out[k] = tab[k] === undefined ? null : tab[k];
  if (!out.screen) out.screen = 'home';
  if (typeof out.fromSearch !== 'boolean') out.fromSearch = !!out.fromSearch;
  const c = resolveActiveContent({ screen: out.screen, bookId: tab.bookId || null, chapterNum: tab.chapterNum ?? null, letterId: tab.letterId || null });
  out.book = c.book; out.chapter = c.chapter; out.activeLetter = c.activeLetter; out.activeVolKey = c.activeVolKey;
  out.backHint = null; out.backActive = false; out.backAt = NO_BACK;
  // screen-routes then tells the app nothing about the screen on show
  out.bgDraw = true;
  out.fromMatthewChRef = { current: tab.fromMatthewCh || null };
  return out;
}

/** The body classes of a page at rest: whether it has the tab bar. @param {string} screen */
export const pageClassesOf = (screen) => [sectionOf(screen).bar && 'nav-tabbed', barShown({ screen }) && 'tabbar-on'].filter(Boolean);

/** Longest wait for a drawn page to stand (a text file, a font) before it is given up for this opening. */
export const BG_DRAW_GIVE_UP_MS = 8000;
/** With the switcher closed: this long without a touch, a key or a scroll first. */
export const QUIET_MS = 5000;
/** With it open: after the page has shrunk into its card. */
const OPEN_MS = 340;
/** The rows of closed tabs go this long after the first look. */
const SWEEP_MS = 20000;

/**
 * All a drawing depends on: a tab given up on is tried again when this changes. @param {any} t @param {string} look
 */
const stampOf = (t, look) => [tabContentKey(t), look, stylesName(), window.innerWidth].join('|');

/**
 * @param {{ tabs: any[], activeTabIdx: number, look: string, deps: any, buildRoutes: (deps: any) => Record<string, () => any> }} props
 */
export function TabStage({ tabs, activeTabIdx, look, deps, buildRoutes }) {
  const open = useTabsOpen();
  React.useSyncExternalStore(subscribePictures, picturesVersion);
  const [cur, setCur] = React.useState(/** @type {null | { id: string, root: HTMLElement, body: HTMLElement, w: number, h: number, stamp: string }} */ (null));
  const [ready, setReady] = React.useState(false);
  const hostRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const tried = React.useRef(/** @type {Map<string, string>} */ (new Map()));
  const latest = React.useRef(/** @type {{ tabs: any[], look: string, saved: any }} */ ({ tabs, look, saved: null }));
  latest.current.tabs = tabs; latest.current.look = look;

  // The kept pictures and the stylesheet's text, read in a quiet moment after the first page; what is owed is written
  // before the app is put away.
  React.useEffect(() => {
    const stop = onIdle(() => { Promise.all([loadPictures(latest.current.tabs), readyPictures()]).then(() => setReady(true)); }, { timeout: 4000, fallbackDelay: 1200 });
    const t = setTimeout(() => {
      const real = typeof StateStore === 'undefined' || typeof StateStore.getState !== 'function' || StateStore.getState() === 'loaded';
      if (real) sweepPictures(latest.current.tabs);
    }, SWEEP_MS);
    const away = () => { if (document.visibilityState === 'hidden') savePictures(); };
    document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', savePictures);
    return () => { stop(); clearTimeout(t); document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', savePictures); };
  }, []);

  // The next tab to draw: the nearest to the one on screen first, since those cards are seen first.
  let want = null;
  if (!cur && (ready || open)) {
    for (let d = 1; d < tabs.length && !want; d++) for (const i of [activeTabIdx + d, activeTabIdx - d]) {
      const t = tabs[i];
      if (t && !want && canDrawInBackground(t) && !fits(pictureOf(t), look) && tried.current.get(t.id) !== stampOf(t, look)) want = t;
    }
  }
  const wantId = want ? want.id : null;

  React.useEffect(() => {
    if (!wantId) return undefined;
    let timer = /** @type {any} */ (null); let stop = /** @type {null | (() => void)} */ (null); let last = Date.now();
    const begin = () => {
      stop = null;
      const tab = latest.current.tabs.find((t) => t.id === wantId); const host = hostRef.current;
      if (!tab || !host) return;
      const w = document.documentElement.clientWidth; const h = window.innerHeight;
      const { body } = openPage(host, { w, h, page: /** @type {string[]} */ (pageClassesOf(tab.screen || 'home')) });
      const root = document.createElement('div'); root.id = 'root'; body.appendChild(root);
      const stamp = stampOf(tab, latest.current.look);   // of now: a phone turned meanwhile asks for another drawing
      React.startTransition(() => setCur({ id: wantId, root, body, w, h, stamp }));   // a tap or a scroll comes first
    };
    const look2 = () => {
      const quiet = open || (Date.now() - last >= QUIET_MS && document.visibilityState === 'visible' && !document.body.classList.contains('autoscroll-running'));
      if (quiet) stop = onIdle(begin, { timeout: open ? 200 : 5000, fallbackDelay: 0 }); else timer = setTimeout(look2, 1000);
    };
    const noSign = open ? null : hearAll(window, ['pointerdown', 'keydown', 'wheel', 'touchmove', 'scroll'], () => { last = Date.now(); });
    timer = setTimeout(look2, open ? OPEN_MS : QUIET_MS);
    return () => { clearTimeout(timer); if (stop) stop(); if (noSign) noSign(); };
  }, [wantId, open]);

  const tab = cur ? tabs.find((t) => t.id === cur.id) : null;

  // Wait until the page stands (no loading view, its height the same for two looks), then take it.
  React.useEffect(() => {
    if (!cur) return undefined;
    const { id, root, body, w, h, stamp } = cur;
    const drawn = () => latest.current.tabs.find((t) => t.id === id);
    const done = (/** @type {any} */ picture) => {
      const t = drawn();   // one with a picture that fits by now (the phone turned back) keeps that
      if (t && !fits(pictureOf(t), latest.current.look)) {
        if (picture) keepPicture(t, picture, latest.current.look);
        // Given up on until something changes, unless it has already: one the phone was turned under is drawn anew.
        if (fits(pictureOf(t), latest.current.look)) tried.current.delete(id); else if (!picture || stamp === stampOf(t, latest.current.look)) tried.current.set(id, stamp);
      }
      setCur(null);
    };
    const first = drawn();
    if (!first) { done(null); return undefined; }
    // A study screen needs the studies file, which App loads only for the screen on show (its own retry does it).
    if (/^(studies-home|bible-study-index|bible-study-chapter)$/.test(first.screen) && typeof BIBLE_STUDIES === 'undefined'
      && typeof deps.retryStudies === 'function') deps.retryStudies();
    const t0 = Date.now(); let last = -1; let timer = /** @type {any} */ (null); let stopped = false;
    const look3 = () => {
      if (stopped) return;
      const scroller = /** @type {HTMLElement | null} */ (root.querySelector('.screen-scroll'));
      const stands = !!(scroller && scroller.childElementCount && !root.querySelector('.route-fallback') && (!document.fonts || document.fonts.status === 'loaded'));
      if (stands && scroller && scroller.scrollHeight === last) {
        let picture = null;
        try {
          // The painters look in the document: the page stands there for this one moment and is back before anything is drawn.
          const host = /** @type {HTMLElement} */ (hostRef.current);
          host.appendChild(root); paintAnnotations(); body.appendChild(root);
          // The tab's saved place, by the live restore's rule, now that the page's real heights are in.
          scroller.scrollTop = placeTarget(scroller, latest.current.saved).y;
          announcePlaced(scroller);   // a long list draws the rows of that place (LongList.jsx)
          for (const e of root.querySelectorAll('.top-nav, .page-edge')) e.classList.toggle('is-scrolled', scroller.scrollTop > 2);
          picture = takePicture({ root, classes: body.classList, box: { x: 0, y: 0, w, h } });
        } catch (e) { try { console.warn('[tabs] a page could not be drawn', e); } catch (_e) { /* ignore */ } }
        done(picture);
        return;
      }
      last = stands && scroller ? scroller.scrollHeight : -1;
      if (Date.now() - t0 > BG_DRAW_GIVE_UP_MS) { done(null); return; }
      timer = setTimeout(() => requestAnimationFrame(look3), stands ? 90 : 220);
    };
    timer = setTimeout(() => requestAnimationFrame(look3), 40);
    return () => { stopped = true; clearTimeout(timer); };
    // Only for a new tab; the page it waits on draws itself again as its text comes.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- everything else is read through `latest` when it runs
  }, [cur]);

  let page = null;
  if (cur && tab) {
    const screen = tab.screen || 'home';
    const saved = tab.scrollPositions ? tab.scrollPositions[scrollKeyForTab(tab)] : null;
    latest.current.saved = saved == null ? null : saved;
    const routes = () => buildRoutes(bgRouteDeps(deps, tab));
    page = ReactDOM.createPortal(
      <BgDrawContext.Provider value={{ restore: latest.current.saved, views: tab.views }}>
        <ReadingDotContext.Consumer>{(dot) => (
          <ReadingDotContext.Provider value={dot ? { ...dot, screen } : dot}>
            <ErrorBoundary fallback={null} resetKey={cur.id} onCatch={() => { tried.current.set(cur.id, cur.stamp); setCur(null); }}>
              {bgReading(screen) ? <ReaderStill tab={tab} build={routes} /> : <RouteSlot route={routes()[screen] || null} />}
              {barShown({ screen }) ? <TabBarView lit={litTab(screen, null)} /> : null}
            </ErrorBoundary>
          </ReadingDotContext.Provider>
        )}</ReadingDotContext.Consumer>
      </BgDrawContext.Provider>, cur.root);
  }
  return <div className="tab-stage" ref={hostRef} aria-hidden="true" {...{ inert: '' }}>{page}</div>;
}
