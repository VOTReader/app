/* ═══════════════════════════════════════════════════════════════════════
   tab-view — what a screen was showing, kept with its tab
   ═══════════════════════════════════════════════════════════════════════
   A list's words, filter and order, the notebook that is open, the page of
   Settings, the open group in Answers: which screen it is and how far down it
   stood were kept with the tab, what it showed was not. So an update's reload,
   or Chrome dropping the page while the phone was locked, turned a reader's
   green highlights back into all four hundred, and the Back of the page he had
   been on inside a screen left the screen (12-22).

   Each screen has one small record under its own name in the tab's `views`.
   The page reads and writes it here; the tab gets it a moment later, once the
   typing or tapping rests, because a write to the tab draws the whole app.
   Nothing here outlives its use: a list opened anew starts plain
   (useOpenList, resetAnswersLanding), and viewsOver names the rest.

   Bundle-d only. With no tab (a test of one screen) nothing is kept.
   ═══════════════════════════════════════════════════════════════════════ */

import { readingHost, tabNow } from './reading-list.js';

/** What the screens of each tab show, by the tab's id. @type {Map<string, Record<string, any>>} */
const live = new Map();
/** Tabs whose record is behind. @type {Set<string>} */
const behind = new Set();
/** @type {ReturnType<typeof setTimeout> | 0} */
let soon = 0;

const REST_MS = 300;
const isRecord = (/** @type {any} */ v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** The tab on screen, by its id; '' with none. @returns {string} */
export const tabOnScreen = () => { const t = tabNow(); return (t && t.id) || ''; };

function save() {
  soon = 0;
  const h = readingHost(), id = tabOnScreen();
  if (!h || !behind.delete(id)) return;
  const views = live.get(id) || {};
  h.patch((/** @type {any} */ t) => ((t.id || '') === id ? { views } : {}));
}
/** @param {string} id */
function saveSoon(id) {
  behind.add(id);
  if (soon) clearTimeout(soon);
  soon = setTimeout(save, REST_MS);
}

/** The records of the tab on screen: this page's, or the ones it was stored with. @returns {Record<string, any>} */
function mine() {
  const tab = tabNow(), id = (tab && tab.id) || '';
  let views = live.get(id);
  if (!views) { views = isRecord(tab && tab.views) ? { ...tab.views } : {}; live.set(id, views); }
  if (behind.has(id) && !soon) saveSoon(id);   // it left the screen before its last change was written
  return views;
}

/** What the screen was showing in the tab on screen, or null. On a page drawn for another tab's card, what it was showing in that one.
 * @param {string} screen @param {{ views?: any } | null} [drawn] BgDrawContext's value (ui/components/bg-draw.js) @returns {Record<string, any> | null} */
export function viewOf(screen, drawn = null) {
  const v = drawn ? (drawn.views || {})[screen] : tabNow() ? mine()[screen] : null;
  return isRecord(v) ? v : null;
}

/** The record of the places of the pages under the one on show (hooks/use-inner-place.js). @param {string} screen */
export const underOf = (screen) => screen + '/under';

/** Keep what the screen shows now; null: it starts plain next time, its pages at their tops. @param {string} screen @param {Record<string, any> | null} view */
export function keepView(screen, view) {
  if (!tabNow()) return;
  const views = mine();
  if (!view && views[underOf(screen)]) keepView(underOf(screen), null);
  if (JSON.stringify(views[screen] || null) === JSON.stringify(view)) return;
  const { [screen]: _was, ...rest } = mine();
  live.set(tabOnScreen(), view ? { ...rest, [screen]: view } : rest);
  saveSoon(tabOnScreen());
}

/** Does a Back of this tab lead to that screen? @param {any} tab @param {string} screen */
export function leadsBackTo(tab, screen) {
  const here = (/** @type {any} */ o) => !!o && (o.screen === screen || o.sourceScreen === screen);
  if ((tab.fromLetterStack || []).some(here) || ((tab.screen === 'search' || tab.fromSearch) && here(tab.searchOrigin))) return true;
  for (let o = tab.navOrigin, n = 0; o && n < 8; o = o.returnOrigin, n++) if (here(o)) return true;
  return false;
}

/** Screens a visit starts from. */
export const FRESH = new Set(['home', 'library']);
/** And those a contents list is opened from, the first pages: volumes-home, scriptures-home, studies-home. */
const ABOVE = /home$|^library$|^scripture-genre$/;
/**
 * The records the reader is done with, by name: Settings and About open on their first page unless he comes back to them;
 * the Bible on the testament of his last chapter and Answers on its first page once he has been Home, a contents list on the row he is in
 * once he has gone up from it: tapped again among the books, Psalms opened at its top, his 96th nine thousand px below (12-27).
 * @param {any} tab @returns {string}
 */
export function viewsOver(tab) {
  const v = tab && tab.views;
  if (!isRecord(v)) return '';
  const over = [];
  for (const s of ['settings', 'about']) if (v[s] && tab.screen !== s && (FRESH.has(tab.screen) || !leadsBackTo(tab, s))) over.push(s);
  if (FRESH.has(tab.screen)) for (const s of ['scriptures-home', 'answers-home']) if (v[s]) over.push(s);
  if (v.contents && ABOVE.test(tab.screen)) over.push('contents');
  return over.join(' ');
}

/**
 * A screen's record as its state: what it showed last in this tab over `plain`, and the way to change it.
 * @template {Record<string, any>} T
 * @param {string} screen @param {T} plain
 * @param {{ anew?: boolean, drawn?: Record<string, any> | null }} [how] anew: sent here with a view of its own, what the tab kept is let
 *   go; drawn: the records of the tab this page is drawn for off screen (ui/components/bg-draw.js), which it only reads
 * @returns {[T, (patch: Partial<T>) => void]}
 */
export function useTabView(screen, plain, { anew = false, drawn = null } = {}) {
  const held = React.useRef(/** @type {{ tab: string, view: T } | null} */ (null));
  const [, redraw] = React.useReducer((/** @type {number} */ n) => n + 1, 0);
  const tab = drawn ? '' : tabOnScreen();
  if (anew && !drawn && !held.current) keepView(screen, null);
  // another tab's screen in the same place on the page brings its own view
  if (!held.current || held.current.tab !== tab) {
    const kept = drawn ? drawn[screen] : viewOf(screen);
    held.current = { tab, view: { ...plain, ...(isRecord(kept) ? kept : {}) } };
  }
  /** @param {Partial<T>} patch */
  const change = (patch) => {
    const view = { ...plain, ...(held.current && held.current.view), ...patch };
    held.current = { tab, view };
    if (!drawn) keepView(screen, view);
    redraw();
  };
  return [held.current.view, change];
}

/** What every tab shows now; the answer puts it back, whatever was opened meanwhile (the tour, hooks/use-tour.js). @returns {() => void} */
export function holdViews() {
  const was = new Map(live), late = [...behind];
  return () => {
    live.clear(); behind.clear();
    for (const [id, views] of was) live.set(id, views);
    for (const id of late) saveSoon(id);
  };
}

/** Tests: the page is gone, what the tabs were given stays. */
export function _forgetViewsForTests() { live.clear(); behind.clear(); if (soon) clearTimeout(soon); soon = 0; }
