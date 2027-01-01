/* Whether the window answers a media query, asked again when it changes; false where there is no matchMedia (jsdom).
   For what the page's own parts are drawn by; what only looks different is a media query in app.css. */

/** @param {string} query @returns {boolean} */
export function useMedia(query) {
  const again = React.useReducer((/** @type {number} */ n) => n + 1, 0)[1];
  const can = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  React.useEffect(() => {
    if (!can) return undefined;
    const m = window.matchMedia(query);
    m.addEventListener('change', again);
    return () => m.removeEventListener('change', again);
  }, [can, query, again]);
  return can && window.matchMedia(query).matches;
}
