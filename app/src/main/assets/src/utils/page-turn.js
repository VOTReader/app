/* ═══════════════════════════════════════════════════════════════════════
   page-turn — the one way a page turns
   ═══════════════════════════════════════════════════════════════════════
   turnPage('next' | 'prev') is what the Next and Previous cards, the arrows, the keyboard, the autoscroll and the audio
   moving on all call, and a swipe ends in the same place. The engine (ui/pager/) slides the page in; with no reading
   page on screen, or before the engine is up, the tab just moves there.

   registerPageKind(kind, render) adds a page of its own to the flow: a plan's "day done", the door of the Garden. Its place
   is { kind, ... } with a placeKey, its screen is the kind, and render(place, { active }) draws it like any reading page.

   Bundled in bundle-d only; the hooks of bundle-b reach it as window.__turnPage (BRIDGES.md).
   ═══════════════════════════════════════════════════════════════════════ */

import { readingHost, readingOf, stepFrom, turnPatch } from './reading-list.js';

/** @typedef {import('./reading-list.js').Way} Way */
/** @typedef {{ turn: (way: Way) => boolean }} Engine */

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

/** @type {Map<string, (place: any, o: { active: boolean }) => any>} */
const _pages = new Map();
/** @param {string} kind @param {(place: any, o: { active: boolean }) => any} render */
export function registerPageKind(kind, render) { _pages.set(kind, render); }
/** The drawer of a registered kind, or null. @param {string} kind */
export function pageKind(kind) { return _pages.get(kind) || null; }

if (typeof window !== 'undefined') /** @type {any} */ (window).__turnPage = turnPage;
