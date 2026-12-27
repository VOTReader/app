/* ═══════════════════════════════════════════════════════════════════════
   scripture-web/Glyph — the web's own thin line icons. Cluster F (bundle-d)
   ═══════════════════════════════════════════════════════════════════════
   The chevrons, the way back, the marks of a card's buttons: one path each, in
   the frame every icon of one place stands in (ui/components/UiIcon.jsx).
   ═══════════════════════════════════════════════════════════════════════ */

import { IconFrame } from '../components/UiIcon.jsx';

/** @param {{ d: string, size?: number, className?: string }} p */
export const Glyph = ({ d, size = 18, className }) => <IconFrame className={className} w="1.6" round size={size}><path d={d} /></IconFrame>;
