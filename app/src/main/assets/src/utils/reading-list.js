/* ═══════════════════════════════════════════════════════════════════════
   reading-list — what "next" and "previous" mean for the page being read
   ═══════════════════════════════════════════════════════════════════════
   Every page turn asks this file where to go, and nothing else decides it: a swipe, the Next card, an arrow, the
   autoscroll, the audio moving on. The answer is the reading order (utils/reading-order.js) unless the tab is reading
   in a list of its own: a plan day, for one. The turning engine does not know what a plan is.

   A LIST  { id, next(place), prev(place), position?(place), nameOf?(place), onNext?(place), onEnd?(place), Bar? }
     id        its name in the tab, 'plan:<runId>:<day>'. The tab keeps only this text, so after a restart the list is asked
               for again: registerReadingList('plan', (id) => list | null). Null: it is gone, and the page reads on in order.
               Undefined: what it is made from is still loading (a slow start), so the tab keeps its name.
     next/prev a place, or { place, list } when that page belongs to another list (the plan's next day), or null at an end.
               Asked for neighbours and while a finger drags: keep them quick and without effects.
     position  { at, of } for the bar.
     nameOf    { title, label? } what an end card calls one of its pages; without it, the reading order's words.
     onNext    Next was pressed at a page's foot, before the page turns.
     onEnd     once per visit, when the reader has come to the end of a page or turns forward from there (ui/pager/use-page-end.js).
     Bar       a component. While the tab reads in the list it stands where the reader's top bar stands, at its height, and
               does not move while the pages turn: { list (its id), place, home (where a side trip goes back to), at, of,
               sideTrip, onReturn, drawn (it stands in a tab's picture: it offers the app nothing) }.

   WHERE A TAB STANDS (readingOf). Two tab fields: listId, and listAt, the placeKey of the list's page the reader is on.
     in the list   the page on screen is listAt;
     side trip     it is another page, opened from the list's page by a link, and Back still leads there: the bar stays
                   (sideTrip) and onReturn goes back;
     neither       no way back to the list's page is left: the reader has gone on, and the list is over (listIsOver).
   A page read in a list has its own saved place (under the list's id) and writes no Continue reading and no history row, and
   neither does a page of a side trip (placesUnder).

   Bundled in bundle-d only (it reads the order, and it holds the registry).
   ═══════════════════════════════════════════════════════════════════════ */

import { nextPlace, prevPlace, placeKey, placeOfKey, placeOfNav, navOfPlace, MATTHEW_STUDY } from './reading-order.js';

/**
 * @typedef {import('./reading-order.js').Place} Place
 * @typedef {{ place: Place, list?: string | null }} Step  a page, and the list it is read in (left out: the same list)
 * @typedef {{ id: string, next: (place: Place) => Place | Step | null, prev: (place: Place) => Place | Step | null,
 *   position?: (place: Place) => { at: number, of: number } | null, nameOf?: (place: Place) => { title: string, label?: string } | null,
 *   onNext?: (place: Place) => void, onEnd?: (place: Place) => void, Bar?: any }} ReadingList
 * @typedef {{ place: Place, list: string | null }} Page  one page as it is read: the same chapter in a plan and out of one are two
 * @typedef {'next' | 'prev'} Way
 */

/** The order everything is read in when no list says otherwise. @type {ReadingList} */
export const defaultList = Object.freeze({ id: '', next: nextPlace, prev: prevPlace });

/** @type {Map<string, (id: string) => ReadingList | null | undefined>} */
const _kinds = new Map();

/**
 * Give the lists of one kind, once, at load. @param {string} kind the word before the first ':' of their ids
 * @param {(id: string) => ReadingList | null | undefined} resolve
 */
export function registerReadingList(kind, resolve) { _kinds.set(kind, resolve); }

/** The list an id names: the reading order for none, null for one that is gone. @param {string | null | undefined} id @returns {ReadingList | null} */
export function readingListOf(id) {
  return id ? _ask(id) || null : defaultList;
}

/** @param {string} id @returns {ReadingList | null | undefined} undefined: its kind cannot say yet */
function _ask(id) {
  const resolve = _kinds.get(String(id).split(':')[0]);
  try { return resolve ? resolve(String(id)) : null; } catch (e) { console.warn('reading list', id, e); return null; }
}

/** The page a tab's nav fields show, a list's own page included; null off the reading screens. @param {any} nav @returns {Place | null} */
export function placeOfTab(nav) {
  if (!nav) return null;
  const p = placeOfNav(nav);
  if (p) return p;
  const own = nav.letterId ? placeOfKey(nav.letterId) : null;
  return own && own.kind === nav.screen ? own : null;
}

/** The nav fields that open a page. A page of a registered kind has the kind for its screen and its placeKey for its letterId. @param {Place} place */
export function tabNavOf(place) {
  const nav = navOfPlace(place) || { screen: place.kind, bookId: null, chapterNum: null, letterId: placeKey(place), studyId: null, studyChapterId: null, gardenPage: null };
  const { gardenPage, ...rest } = nav;
  return gardenPage ? { ...rest, gardenPage } : rest;   // the Garden keeps its own page while the reader is elsewhere
}

/** A place in the shape the way-back records keep it. @param {any} o @param {string} [pre] '' for navOrigin and searchOrigin, 'source' for a from-letter entry */
const _placeIn = (o, pre = '') => {
  /** @param {string} k */
  const f = (k) => (pre ? o[pre + k[0].toUpperCase() + k.slice(1)] : o[k]);
  return placeKey(placeOfTab({ screen: f('screen'), bookId: f('bookId'), chapterNum: f('chapterNum'), letterId: f('letterId'), studyId: f('studyId'), studyChapterId: f('studyChapterId') }));
};

/** How far down the tab's tap-through stack the list's page is (0 = the top entry), or -1. @param {any} tab */
function _stackDepth(tab) {
  const s = Array.isArray(tab.fromLetterStack) ? tab.fromLetterStack : [];
  for (let i = s.length - 1; i >= 0; i--) if (s[i] && _placeIn(s[i], 'source') === tab.listAt) return s.length - 1 - i;
  return -1;
}

/** Is the reader on a detour (Search, the Scripture Web, a player screen) whose Back is the list's page? @param {any} tab */
function _onDetour(tab) {
  if (tab.searchOrigin && _placeIn(tab.searchOrigin) === tab.listAt) return true;
  for (let o = tab.navOrigin, n = 0; o && n < 8; o = o.returnOrigin, n++) if (_placeIn(o) === tab.listAt) return true;
  return false;
}

/**
 * Where a tab stands.
 * @param {any} tab
 * @returns {{ place: Place | null, list: ReadingList, page: Page | null, inList: boolean, sideTrip: boolean, far: boolean, bar: ReadingList | null }}
 *   list: what next and previous mean on this page; far: a side trip from a side trip, so one Back is not yet the list's page; bar: the list whose bar stands over it, or null for the reader's own
 */
export function readingOf(tab) {
  const place = placeOfTab(tab);
  const own = tab && tab.listId ? readingListOf(tab.listId) : null;
  const inList = !!own && !!place && placeKey(place) === tab.listAt;
  const depth = own && place && !inList ? _stackDepth(tab) : -1, sideTrip = depth >= 0;
  return {
    place, inList, sideTrip, far: depth > 0,
    list: inList && own ? own : defaultList,
    page: place ? { place, list: inList ? tab.listId : null } : null,
    bar: (inList || sideTrip) && own && own.Bar ? own : null,
  };
}

/** The name a page's saved place is kept under when it is not the reader's own reading: a list's page, a side trip from one; '' in ordinary reading. @param {any} tab */
export function placesUnder(tab) {
  const at = tab && tab.listId ? readingOf(tab) : null;
  return !at ? '' : at.inList ? tab.listId : at.sideTrip ? tab.listId + '/side' : '';
}

/** Has the reader left the list for good: not on its page, and no way back to it? @param {any} tab */
export function listIsOver(tab) {
  if (!tab || !tab.listId) return false;
  if (_ask(tab.listId) === null) return true;
  return placeKey(placeOfTab(tab)) !== tab.listAt && _stackDepth(tab) < 0 && !_onDetour(tab);
}

/** One page's name as it is read: its placeKey, under its list's id. @param {Page | null} page @returns {string} */
export function pageKey(page) { return page ? (page.list ? page.list + '/' : '') + placeKey(page.place) : ''; }

/** The page a turn leads to, or null at an end. @param {Page | null} page @param {Way} way @returns {Page | null} */
export function stepFrom(page, way) {
  const list = page ? readingListOf(page.list) : null;
  if (!page || !list) return null;
  const r = /** @type {any} */ (way === 'next' ? list.next(page.place) : list.prev(page.place));
  if (!r) return null;
  if (r.kind) return { place: r, list: page.list };
  return r.place ? { place: r.place, list: r.list === undefined ? page.list : r.list || null } : null;
}

/** How many pages past the one a link opened the way back comes along in ordinary reading. Further on the reader is reading
    here, and Back is this book's own again. */
export const WAY_KEPT = 20;

/**
 * The way back as a turn onto `page` hands it on: the top entry of the tap-through stack, moved to the new page, so Back still
 * goes where the reader came from. Null when there is none, or when it stays behind.
 *   landed  the page the link opened;  turned  how many turns from it (0: on it again). A turned page says its way back at its
 *   head and does not pin it (BackHintPill): "Back to My Notes" pinned over every chapter read after it was too much.
 * Leaving by any other door (an index, Home, another link's Back) still drops it: use-from-letter-stack.js prunes.
 * @param {any} tab @param {Page} page @param {boolean} [keepWay] carry it however far (the audio moved the page, not the reader)
 */
export function wayAfterTurn(tab, page, keepWay = false) {
  const stack = Array.isArray(tab.fromLetterStack) ? tab.fromLetterStack : [];
  const top = stack[stack.length - 1];
  const from = readingOf(tab), here = placeKey(from.place);
  if (!top || !top.destSnapshot || placeKey(placeOfTab(top.destSnapshot)) !== here) return null;
  const landed = top.landed || here;
  const turned = placeKey(page.place) === landed ? 0 : (top.turned || 0) + 1;
  if (turned > WAY_KEPT && !(keepWay || from.inList || from.sideTrip)) return null;
  const { screen, bookId, chapterNum, letterId, studyId, studyChapterId } = tabNavOf(page.place);
  return { ...top, landed, turned, searched: false, destSnapshot: { screen, bookId, chapterNum, letterId, studyId, studyChapterId } };
}

/**
 * What a turn onto `page` changes in the tab: one patch, so the app draws the new page once. The way back comes along (wayAfterTurn).
 * @param {any} tab @param {Page} page @param {boolean} [keepWay] see wayAfterTurn
 */
export function turnPatch(tab, page, keepWay = false) {
  const nav = tabNavOf(page.place);
  const way = wayAfterTurn(tab, page, keepWay);
  return {
    ...nav, surpriseAnchor: null, searchLanding: null,
    // The way up from the Matthew Study Bible is Studies when a page turn led into it, the Bible when its book did; a letter
    // reached by a turn goes up to its own volume. Out of the Garden past its last picture, the way back in is spent.
    ...(nav.screen !== tab.screen ? { fromStudies: page.place.kind === 'study' && page.place.studyId === MATTHEW_STUDY } : null),
    ...(tab.screen === 'garden-view' && tab.navOrigin && tab.navOrigin.garden ? { navOrigin: tab.navOrigin.returnOrigin || null } : null),
    ...(page.list ? { listId: page.list, listAt: placeKey(page.place) } : null),
    ...(way ? { fromLetterStack: [...tab.fromLetterStack.slice(0, -1), way] } : null),
  };
}

/** What opening `place` in a list changes in the tab, from whatever screen it is on; Back returns there. @param {any} tab @param {string} id @param {Place} place @param {string} [title] what the way back is called */
export function openPatch(tab, id, place, title) {
  const nav = tabNavOf(place);
  const entry = {
    sourceScreen: tab.screen, sourceBookId: tab.bookId, sourceChapterNum: tab.chapterNum, sourceLetterId: tab.letterId,
    sourceStudyId: tab.studyId, sourceStudyChapterId: tab.studyChapterId, sourceLetterTitle: title || 'Back', silent: true,
    destSnapshot: { screen: nav.screen, bookId: nav.bookId, chapterNum: nav.chapterNum, letterId: nav.letterId, studyId: nav.studyId, studyChapterId: nav.studyChapterId },
  };
  const stack = Array.isArray(tab.fromLetterStack) ? tab.fromLetterStack : [];
  return { ...nav, surpriseAnchor: null, searchLanding: null, genreId: null, listId: id, listAt: placeKey(place), fromLetterStack: [...stack, entry].slice(-50) };
}

/** What going back from a side trip to the list's page changes in the tab. @param {any} tab */
export function returnPatch(tab) {
  const at = placeOfKey(tab.listAt);
  const d = _stackDepth(tab);
  if (!at) return { listId: null, listAt: null };
  return { ...tabNavOf(at), surpriseAnchor: null, ...(d >= 0 ? { fromLetterStack: tab.fromLetterStack.slice(0, tab.fromLetterStack.length - 1 - d) } : null) };
}

/* ── the calls the app uses, on the tab on screen ── */

/** @typedef {{ tab: () => any, patch: (p: any) => void, reopen?: (entry: any) => void }} Host  reopen: the note or the verse's sheet a page was left from */
/** @type {Host | null} */
let _host = null;
/** App hands over the tab on screen (hooks/use-page-turns.js). @param {Host | null} host */
export function setReadingHost(host) { _host = host; }
/** @returns {Host | null} */
export function readingHost() { return _host; }
/** The tab on screen, or null before App has handed it over. @returns {any} */
export const tabNow = () => (_host && _host.tab()) || null;
/** Is it reading in a list of its own (a plan's day), or on a side trip from one? The way on is then that list's bar. */
export const inListNow = () => !!readingOf(tabNow()).bar;

/** Read `place` in the list `id`: it opens there, and Back returns to this screen. @param {string} id @param {Place} place @param {string} [title] */
export function openReadingList(id, place, title) { if (_host) _host.patch((/** @type {any} */ t) => openPatch(t, id, place, title)); }

/** Back from a side trip to the list's page, with what stood open over it. */
export function returnToReadingList() {
  if (!_host) return;
  const tab = _host.tab(), d = _stackDepth(tab);
  if (d >= 0 && _host.reopen) _host.reopen(tab.fromLetterStack[tab.fromLetterStack.length - 1 - d]);
  _host.patch(returnPatch);
}
