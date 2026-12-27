/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/Glyph — the web's own thin line icons. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The chevrons, the way back, the marks of a card's buttons: one path each on
   the 24 grid, stroked as the app's icons are (ui/components/UiIcon.jsx, whose
   set these shapes are not in). Decorative: the control around it names it.
   ═══════════════════════════════════════════════════════════════════════ */

/** @param {{ d: string, size?: number, className?: string }} p */
export function Glyph({ d, size = 18, className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
