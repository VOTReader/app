/* disk-full: was a write refused because the disk, or the site's share of it, is full? One answer for the stores, the
   journal's photos, the backups and the downloads. */

/** Named by the standard, by its old number on older WebViews, or only in its words. @param {any} e @returns {boolean} */
export const isQuotaError = (e) => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message || e)));

/**
 * The browser's count of the space, null when it gives none in `ms`: a Chrome that cleared the site under the open page may never answer
 * until it is started again, and what waits on the count (a restore, the list of downloads, a backup) has to go on without it.
 * @param {number} [ms] @param {any} [storage] @returns {Promise<StorageEstimate | null>}
 */
export async function spaceCount(ms = 2000, storage = navigator.storage) {
  try { return await Promise.race([storage.estimate(), new Promise((r) => { setTimeout(r, ms, null); })]); } catch (_e) { return null; }
}
