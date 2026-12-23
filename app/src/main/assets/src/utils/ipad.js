// @ts-check
/* ipad — is this an iPad? Its Safari has said "Macintosh" since iPadOS 13; no Mac has a touch screen, so that gives it
   away. No state: bundle b (metered-link) and bundle d each have a copy. */

/** @param {any} [nav] @returns {boolean} */
export function isIpad(nav = typeof navigator === 'undefined' ? null : navigator) {
  const ua = String((nav && nav.userAgent) || '');
  return /iPad/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
}
