/* Tiles: a sheet's row of buttons, an icon over a name each. All of them stand in one row where every name has room in
   it, in two rows where not, then two to a row, then one: the names are measured, whatever they are and however large the
   reader has the text (12-24: "Compare" ran over its tile from 140 % text on). A last row with fewer fills its width. */

/** @param {HTMLElement | null} el */
export function fitTiles(el) {
  if (!el) return;
  const names = [...el.children].map((t) => /** @type {HTMLElement} */ (t.lastElementChild)), n = names.length;
  for (const per of [n, Math.ceil(n / 2), 2, 1]) {
    el.style.setProperty('--per', String(per));
    if (names.every((s) => s.offsetWidth <= /** @type {HTMLElement} */ (s.parentElement).clientWidth - 8)) return;   // 4 px either side
  }
}

/** @param {{ className?: string, children: any }} props */
export function Tiles({ className = '', children }) {
  const ref = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  React.useLayoutEffect(() => fitTiles(ref.current));   // at every render: a name may be another
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => fitTiles(el));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} className={'rd-tiles ' + className}>{children}</div>;
}
