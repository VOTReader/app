/* ═══════════════════════════════════════════════════════════════════════
   reduced-motion: the system's "reduce motion" setting, for the JS side
   ═══════════════════════════════════════════════════════════════════════
   Read at each call: the setting can change while the app is open.

   app.css turns off smooth scrolling under `prefers-reduced-motion`, but an
   explicit `behavior: 'smooth'` in a call wins over any CSS, so a call that
   names a behavior asks here:

     el.scrollIntoView({ behavior: scrollBehavior(), block: 'center' });

   It answers 'instant', not 'auto': 'auto' reads the page's own
   `scroll-behavior`, which is smooth unless that CSS block holds. A call that
   names no behavior is the CSS block's; leave it alone.

   Where matchMedia is missing or throws the answer is motion, as everywhere
   else in the app.
   ═══════════════════════════════════════════════════════════════════════ */

import { openingUp } from './opening.js';

/**
 * Is the OS asking for reduced motion right now?
 *
 * @returns {boolean} false when the query is unavailable or throws.
 */
export function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (_e) { return false; }   // matchMedia absent in some embedded webviews
}

/**
 * The `behavior` to hand scrollIntoView / scrollTo / scrollBy.
 *
 * 'instant', not 'auto' — see the header. 'auto' would defer to the computed
 * `scroll-behavior`, which app.css sets to `smooth` at the root.
 *
 * @returns {'instant' | 'smooth'}
 */
export function scrollBehavior() {
  return prefersReducedMotion() || openingUp() ? 'instant' : 'smooth';   // under the opening page nobody sees the way there
}
