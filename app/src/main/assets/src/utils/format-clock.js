/**
 * m:ss — floored, zero-padded seconds. Minutes are uncapped on purpose: a
 * 90-minute letter reads "90:00", not "1:30:00".
 *
 * @param {number} seconds
 * @returns {string}
 */
export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const rest = total % 60;
  return Math.floor(total / 60) + ':' + (rest < 10 ? '0' : '') + rest;
}
