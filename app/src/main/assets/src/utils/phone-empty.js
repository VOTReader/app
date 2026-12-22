/* ═══════════════════════════════════════════════════════════════════════
   phone-empty — does this phone hold anything the reader made?
   ═══════════════════════════════════════════════════════════════════════
   A phone that holds nothing is a new one, or a new reader's. Settings, Your data leads with the restore there and
   not with "Back up now"; a restore has nothing to weigh, so it asks one question less; and the Home Screen app on
   an iPhone asks whether to bring things over from Safari.
   What was only passed by (reading history, the place in a letter, the session's tabs and settings) is not something
   made: a new phone has some of it after the first letter. */

/** The stores that hold what a reader makes, by the name a backup gives them. */
export const MADE_STORES = Object.freeze(['vot-annotations', 'vot-notes', 'vot-bookmarks', 'vot-links', 'vot-reading-plans', 'vot-notebooks',
  'vot-journal', 'vot-journal-notebooks', 'vot-audio-library']);

/**
 * Does a store's snapshot hold anything? Each shape the data stores use: an array (bookmarks), `{ list: [] }`
 * (journal), or a map whose values are arrays (annotations per verse key) or records (notes).
 * @param {any} v
 * @returns {boolean}
 */
export function hasEntries(v) {
  if (!v || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.length > 0;
  if (Array.isArray(v.list)) return v.list.length > 0;
  return Object.keys(v).some((k) => {
    const x = v[k];
    return Array.isArray(x) ? x.length > 0 : x != null;
  });
}

/**
 * The stores as a backup reads them from the disk: nothing made, and nothing marked read. Without the app's own state
 * among them (it is written at the first start) the disk was not really read, so nothing is known.
 * @param {Record<string, any>} stores
 * @returns {boolean}
 */
export function storesHoldNothing(stores) {
  const state = stores && stores['vot-state'];
  if (!state || typeof state !== 'object') return false;
  return !MADE_STORES.some((k) => hasEntries(stores[k])) && !hasEntries(state.readItems);
}

/**
 * The same, of the app as it runs. True only when the four main stores have really loaded: one that is pending or
 * degraded reads as its empty default, which says nothing about the reader's data (HydrationGate remounts the app
 * when a late store loads, and this runs again). A missing one is unknown, not empty.
 * @returns {boolean}
 */
export function phoneIsEmpty() {
  const main = [
    typeof AnnotationStore !== 'undefined' ? AnnotationStore : null,
    typeof BookmarkStore !== 'undefined' ? BookmarkStore : null,
    typeof JournalStore !== 'undefined' ? JournalStore : null,
    typeof NoteStore !== 'undefined' ? NoteStore : null,
  ];
  const g = /** @type {any} */ (globalThis);
  const more = [g.LinkStore, g.ReadingPlanStore, g.NotebookStore, g.JournalNotebookStore, g.AudioLibraryStore].filter(Boolean);
  const state = g.StateStore;
  if (main.some((s) => !s || typeof s.raw !== 'function')) return false;
  for (const s of [...main, ...more]) {
    if (typeof s.raw !== 'function') continue;
    if (typeof s.isReady === 'function' && !s.isReady()) return false;
    if (hasEntries(s.raw())) return false;
  }
  if (state && typeof state.isReady === 'function' && !state.isReady()) return false;
  const now = state && typeof state.get === 'function' ? state.get() : null;
  return !hasEntries(now && now.readItems);
}
