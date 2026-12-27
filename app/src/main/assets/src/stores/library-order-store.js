/* ══════════════════════════════════════════════════════════════════════
   LibraryOrderStore — library-screen tile-order persistence
   ══════════════════════════════════════════════════════════════════════
   IDB key 'vot-library-order': the ids of the rows of Yours in the order they
   stand. What get() does with a save from another version: order-store.js. A
   row the save is missing comes at the end.
   ═══════════════════════════════════════════════════════════════════════ */

import { orderStore } from './order-store.js';

export const DEFAULT_LIBRARY_ORDER = Object.freeze([
  'notes', 'links', 'journal', 'bookmarks', 'highlights', 'progress',
  'plans', 'scripture-web',
]);
// 'audio' retired 2026-08-09 — the Listening Library became a HOME card;
// 'milestones' retired 2026-10-05 — the Milestones screen was removed.
// Saved orders still carrying either simply drop the id in place.

export const LibraryOrderStore = orderStore('vot-library-order', DEFAULT_LIBRARY_ORDER,
  (clean) => clean.concat(DEFAULT_LIBRARY_ORDER.filter((id) => !clean.includes(id))));
