/* ═══════════════════════════════════════════════════════════════════════
   web-doors: the Scripture Web's doors for a reference (ideas audit s14.5)
   ═══════════════════════════════════════════════════════════════════════
   Each passage a reference cites, with the place the web opens on. A cite
   of several has a door for each (Corbin, 2026-10-24: "Romans 6:23, Ezekiel
   18:4, Ezekiel 18:20" opened only the first; "should be an option for each
   one? Too much bloat?"): the note card keeps them behind one button. */

import { webStartOfRef } from './scripture-web/ref-parse.js';

/** The start the web opens on for one reference (its verses, or its chapter), or null when the routes have no door
 * (window.__openScriptureWeb, screen-routes.jsx) or it names no Bible place. @param {string} ref */
function startOf(ref) {
  const open = typeof window !== 'undefined' ? /** @type {any} */ (window).__openScriptureWeb : null;
  if (typeof open !== 'function') return null;
  const start = webStartOfRef(ref);
  return start && open(start, { check: true }) ? start : null;
}

/** @param {string} ref @returns {{ ref: string, start: any }[]} */
export function webDoorsOf(ref) {
  const parts = typeof splitCompoundRef === 'function' ? splitCompoundRef(ref) : [];
  const refs = parts.length ? parts.map((/** @type {any} */ p) => p.ref) : [ref];
  return refs.map((r) => ({ ref: r, start: startOf(r) })).filter((d) => d.start);
}
