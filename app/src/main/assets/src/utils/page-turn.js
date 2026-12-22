/* ═══════════════════════════════════════════════════════════════════════
   page-turn — the one way a page turns
   ═══════════════════════════════════════════════════════════════════════
   turnPage('next' | 'prev') is what the Next and Previous cards, the arrows, the keyboard, the autoscroll and the audio
   moving on all call, and a swipe ends in the same place. The engine (ui/pager/) slides the page in; with no reading
   page on screen, or before the engine is up, the tab just moves there.

   registerPageKind(kind, render) adds a page of its own to the flow: a plan's "day done", the door of the Garden. Its place
   is { kind, ... } with a placeKey, its screen is the kind, and render(place, { active }) draws it like any reading page.

   Bundled in bundle-d only; the hooks of bundle-b reach it as window.__turnPage and window.__openInPlace (BRIDGES.md).
   ═══════════════════════════════════════════════════════════════════════ */

import { placeKey } from './reading-order.js';
import { placeOfTab, readingHost, readingOf, stepFrom, turnPatch } from './reading-list.js';

/** @typedef {import('./reading-list.js').Way} Way */
/** @typedef {{ turn: (way: Way, o?: { carry?: boolean }) => boolean }} Engine */

/** @type {Engine | null} */
let _engine = null;
/** The engine says it is up (and null when it goes). @param {Engine | null} engine */
export function setPageEngine(engine) { _engine = engine; }

/** Turn one page. False: there is no page that way, or nothing to turn. @param {Way} way @returns {boolean} */
export function turnPage(way) {
  if (_engine) return _engine.turn(way);
  const host = readingHost();
  const to = host ? stepFrom(readingOf(host.tab()).page, way) : null;
  if (!host || !to) return false;
  host.patch((/** @type {any} */ t) => turnPatch(t, to));
  return true;
}

/** @type {Map<string, { render: (place: any, o: { active: boolean }) => any, name?: (place: any) => { title: string, label?: string } }>} */
const _pages = new Map();
/**
 * @param {string} kind @param {(place: any, o: { active: boolean }) => any} render
 * @param {(place: any) => { title: string, label?: string }} [name] what the card that leads to it says (label: its small line, else "Next")
 */
export function registerPageKind(kind, render, name) { _pages.set(kind, { render, name }); }
/** The drawer of a registered kind, or null. @param {string} kind */
export function pageKind(kind) { const k = _pages.get(kind); return k ? k.render : null; }
/** The name a registered kind gives its page, or null. @param {any} place */
export function pageKindName(place) { const k = place ? _pages.get(place.kind) : null; return k && k.name ? k.name(place) : null; }

/**
 * Bring the reader to the page these nav fields show, in place: by a turn when it is the page beside this one, else at once.
 * The way back comes along (the audio moving on under the reader is not the reader going somewhere). @param {any} nav @returns {boolean}
 */
export function openInPlace(nav) {
  const host = readingHost(); const place = placeOfTab(nav);
  if (!host || !place) return false;
  const page = readingOf(host.tab()).page; const key = placeKey(place);
  for (const way of /** @type {Way[]} */ (['next', 'prev'])) {
    const to = stepFrom(page, way);
    if (to && placeKey(to.place) === key) return _engine ? _engine.turn(way, { carry: true }) : (host.patch((/** @type {any} */ t) => turnPatch(t, to, true)), true);
  }
  host.patch((/** @type {any} */ t) => turnPatch(t, { place, list: null }, true));
  return true;
}

if (typeof window !== 'undefined') { /** @type {any} */ (window).__turnPage = turnPage; /** @type {any} */ (window).__openInPlace = openInPlace; }
