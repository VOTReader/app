/* disk-full: was a write refused because the disk, or the site's share of it, is full? One answer for the stores, the
   journal's photos, the backups and the downloads. */

/** Named by the standard, by its old number on older WebViews, or only in its words. @param {any} e @returns {boolean} */
export const isQuotaError = (e) => !!e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(String(e.message || e)));
