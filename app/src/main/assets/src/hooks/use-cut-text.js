/**
 * Does the clamp on a quote cut words off (its "Show more")? Measured, and again whenever it is laid out anew; the length stands in
 * where nothing is laid out. For a link's card (LinkCard) and My Web's passages (web-panel's Quote).
 * @param {string} text  @param {boolean} open  shown whole now: nothing to measure  @param {number} long  letters taken for cut
 * @returns {[{ current: any }, boolean]} the ref for the clamped element, and the answer
 */
export function useCutText(text, open, long) {
  const ref = React.useRef(/** @type {HTMLElement | null} */ (null));
  const [cut, setCut] = React.useState(text.length > long);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = () => { if (el.clientHeight > 0) setCut(el.scrollHeight > el.clientHeight + 1); };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  return [ref, cut];
}
