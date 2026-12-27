/* ═══════════════════════════════════════════════════════════════════════
   page-turn — the one way a page turns
   ═══════════════════════════════════════════════════════════════════════
   turnPage('next' | 'prev') is what the Next and Previous cards, the arrows, the keyboard, the autoscroll and the audio
   moving on all call, and a swipe ends in the same place. The engine (ui/pager/) slides the page in; with no reading
   page on screen, or before the engine is up, the tab just moves there.

   registerPageKind(kind, render) adds a page of its own to the flow: a plan's "day done". Its place
   is { kind, ... } with a placeKey, its screen is the kind, and render(place, { active }) draws it like any reading page.

   Bundled in bundle-d only; the hooks of bundle-b reach it as window.__turnPage and window.__openInPlace (BRIDGES.md).
   ═══════════════════════════════════════════════════════════════════════ */

import { placeKey } from './reading-order.js';
import { placeOfTab, readingHost, readingOf, stepFrom, turnPatch } from './reading-list.js';
import { scrollKeyForTab } from './tabs.js';
import { tabItOpensIn } from '../hooks/use-new-tab-click.js';

/** @typedef {import('./reading-list.js').Way} Way */
/** @typedef {{ turn: (way: Way, o?: { carry?: boolean }) => boolean }} Engine */

/** @type {Engine | null} */
let _engine = null;
/** The engine says it is up (and null when it goes). @param {Engine | null} engine */
export function setPageEngine(engine) { _engine = engine; }

/** The page a turn opens stands at its top: that is its place now, whatever was kept from another day.
 *  @param {any} tab @param {any} patch what the turn writes on it */
export function atItsTop(tab, patch) {
  const key = scrollKeyForTab({ ...tab, ...patch }), { [key]: _old, ...rest } = tab.scrollPositions || {};
  return { ...patch, scrollPositions: { ...rest, [key]: { y: 0, pct: 0, anchorKey: null, anchorOff: 0 } } };
}

/** Turn one page. False: there is no page that way, or nothing to turn. One that opens in a new tab (Ctrl, the wheel's
 *  button) does not slide in here. @param {Way} way @returns {boolean} */
export function turnPage(way) {
  const aside = tabItOpensIn('');
  if (_engine && !aside) return _engine.turn(way);
  const host = readingHost();
  const to = host ? stepFrom(readingOf(host.tab()).page, way) : null;
  if (!host || !to) return false;
  host.patch((/** @type {any} */ t) => { const p = turnPatch(t, to); return aside ? atItsTop(t, p) : p; });
  return true;
}

/** @type {Map<string, (place: any, o: { active: boolean }) => any>} */
const _pages = new Map();
/** @param {string} kind @param {(place: any, o: { active: boolean }) => any} render */
export function registerPageKind(kind, render) { _pages.set(kind, render); }
/** The drawer of a registered kind, or null. @param {string} kind */
export function pageKind(kind) { return _pages.get(kind) || null; }

/** The page of the same list with this placeKey, further along it either way, or null. @param {import('./reading-list.js').Page} page @param {string} key */
function alongList(page, key) {
  for (const way of /** @type {Way[]} */ (['next', 'prev'])) {
    for (let to = stepFrom(page, way); to && to.list === page.list; to = stepFrom(to, way)) if (placeKey(to.place) === key) return to;
  }
  return null;
}

/**
 * Bring the reader to the page these nav fields show, in place: by a turn when it is the page beside this one, else at once.
 * The way back comes along (the audio moving on under the reader is not the reader going somewhere). In a list (a plan day) the
 * audio may pass over a reading that has no recording, so the page may be further along it; what is not in it opens nothing:
 * the reader stays in the plan. @param {any} nav @returns {boolean}
 */
export function openInPlace(nav) {
  const host = readingHost(); const place = placeOfTab(nav);
  if (!host || !place) return false;
  const page = readingOf(host.tab()).page; const key = placeKey(place);
  for (const way of /** @type {Way[]} */ (['next', 'prev'])) {
    const to = stepFrom(page, way);
    if (to && placeKey(to.place) === key) return _engine ? _engine.turn(way, { carry: true }) : (host.patch((/** @type {any} */ t) => turnPatch(t, to, true)), true);
  }
  const to = page && page.list ? alongList(page, key) : { place, list: null };
  if (!to) return false;
  host.patch((/** @type {any} */ t) => turnPatch(t, to, true));
  return true;
}

if (typeof window !== 'undefined') { /** @type {any} */ (window).__turnPage = turnPage; /** @type {any} */ (window).__openInPlace = openInPlace; }
