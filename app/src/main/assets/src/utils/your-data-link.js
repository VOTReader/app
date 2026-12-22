/* ═══════════════════════════════════════════════════════════════════════
   your-data-link — one tap from anywhere to Settings → Your data
   ═══════════════════════════════════════════════════════════════════════
   id-datasafe2 171: the write-failure toast (storage-health.js) opens Your
   Data in one tap. The ask rides a window flag plus an event, not module
   state, because the toast (bundle-b) and the screens that answer it
   (bundle-d) each carry their own copy of this module.
     AppShellOverlays  hears the event and goes to Settings;
     SettingsScreen    opens its Your Data group: on mount when the flag is
                       up, or at the event when it is already on screen. */

export const OPEN_YOUR_DATA_EVENT = 'vot-open-your-data';

/** Ask the app to show Settings with Your Data open. @param {'move' | null} [sheet] 'move': with "Move to a new phone" open too */
export function openYourData(sheet = null) {
  if (typeof window === 'undefined') return;
  /** @type {any} */ (window).__votOpenYourData = sheet || true;
  try { window.dispatchEvent(new Event(OPEN_YOUR_DATA_EVENT)); } catch (_e) { /* an old engine without Event(): Settings still reads the flag on mount */ }
}

/** Settings' side: true (or the sheet asked for) once per ask, and the ask is spent. @returns {boolean | 'move'} */
export function takeYourDataAsk() {
  if (typeof window === 'undefined') return false;
  const w = /** @type {any} */ (window);
  const ask = w.__votOpenYourData;
  if (!ask) return false;
  w.__votOpenYourData = false;
  return ask === 'move' ? 'move' : true;
}
