/* keep-storage - ask the browser not to clear this app's saved audio when space runs low.
   The first saved recording (offline-audio-web.js) and the first kept song (song-keep.js) ask, with no prompt shown:
   - Firefox asks the reader in a prompt of its own, and a download starts from a timer: Settings has the button for it.
   - Safari in a tab clears a site's storage after 7 days away whatever this says, so a yes there would make Settings
     call the data safe when it is not (storage-health.js _persistIsSilent).
   Everywhere else it asks. That includes the app on an iPhone's Home Screen: the 7 days do not apply there, and
   WebKit grants it to Home Screen apps, whose storage it then leaves alone under pressure.
   inIosTab: where neither keeps anything. */

/** @returns {Promise<boolean | null>} granted, refused, or null when it did not ask */
export async function askToKeepStorage() {
  try {
    const sh = /** @type {any} */ (globalThis).StorageHealth;
    const platform = sh && typeof sh.getPlatform === 'function' ? sh.getPlatform() : '';
    if (platform === 'firefox' || platform === 'safari-tab') return null;
    const st = navigator.storage;
    if (!st || typeof st.persist !== 'function') return null;
    return (await st.persist()) === true;
  } catch (_e) { return null; }
}

/**
 * An iPhone or iPad in a Safari tab, not the app on its Home Screen: what a site keeps there is cleared after about a
 * week unused. navigator.standalone exists only on iOS.
 * @returns {boolean}
 */
export function inIosTab() {
  const { standalone } = /** @type {any} */ (navigator);
  if (typeof standalone !== 'boolean' || standalone) return false;
  try {
    return !(typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
  } catch (_e) { return true; }
}
