/* ═══════════════════════════════════════════════════════════════════════
   format-bytes — human-readable byte size formatter
   ═══════════════════════════════════════════════════════════════════════
   Pure helper. Used by W2.5's storage display in Settings → Your data
   and by the W2.5 export payload's storageQuota / storageUsed diagnostic
   fields (which are kept as raw bytes — formatting is a presentation
   concern, not a wire-format one).

   Rules:
     bytes < 1 KB         → "X B"
     bytes < 1 MB         → "X KB" (one decimal place)
     bytes < 1 GB         → "X MB" (one decimal place)
     bytes < 1 TB         → "X GB" (one decimal place)
     bytes >= 1 TB        → "X TB" (one decimal place)
     null / undefined / negative / NaN → "?"

   Uses 1000, as phoneSize does and as the phones' own storage screens do.
   It used 1024: Your data said "29.0 MB of 10.0 GB" over a Downloads row
   with "10.7 GB free", more free than there was.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * "18 MB", "6.4 MB", "1.5 GB": decimal units, as a phone's storage screen shows them, for everything about downloads.
 * '' for nothing.
 * @param {number} n bytes
 * @returns {string}
 */
export function phoneSize(n) {
  if (!(n > 0)) return '';
  if (n >= 1e9) return (n >= 1e12 ? n / 1e12 : n / 1e9).toFixed(1).replace(/\.0$/, '') + (n >= 1e12 ? ' TB' : ' GB');
  const mb = n / 1e6;
  return (mb < 10 ? mb.toFixed(1).replace(/\.0$/, '') : String(Math.round(mb))) + ' MB';
}

/**
 * Format a byte count as a human-readable string with one decimal
 * place for KB and above. Always one space between the number and
 * the unit (e.g. "45.3 MB", not "45.3MB"). Returns "?" for null /
 * undefined / negative / NaN inputs so the caller doesn't have to
 * special-case missing values.
 *
 * @param {number | null | undefined} bytes
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (bytes == null || typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '?';
  if (bytes < 1000) return bytes + ' B';
  // A unit is chosen by its ROUNDED figure: 999.97 KB shows as "1.0 MB", never "1000.0 KB".
  let v = bytes / 1000;
  for (const unit of ['KB', 'MB', 'GB']) {
    const shown = v.toFixed(1);
    if (Number(shown) < 1000) return shown + ' ' + unit;
    v /= 1000;
  }
  return v.toFixed(1) + ' TB';
}
