// @ts-check
/* plan-link — a ready-made plan to read together (share, 12-23): …/app/plan-psalms?plan=psalms:30

   The plan by its id in data/plan-catalog.js, then how fast: 30 (over as many days) or 10m (minutes a day). The link
   opens a new plan's page with that plan and that pace chosen; the one it was sent to starts it himself. A plan somebody put
   together of his own has no link: what is in it would not fit in one. The name before the "?" is for the messenger's
   card (utils/passage-link.js). */

import { planKind } from '../data/plan-catalog.js';
import { againPace } from '../data/plan-engine.js';
import { PUBLIC_APP_URL } from './passage-link.js';

/** @param {any} run @returns {string} '' for a plan that has none */
export function planLink(run) {
  if (!planKind(run.plan)) return '';
  const { mode = '', n = 0 } = againPace(/** @type {any} */ (run)) || {};   // a plan to finish by a date: over as many days
  return PUBLIC_APP_URL + 'plan-' + run.plan + '?plan=' + run.plan + (n && mode === 'days' ? ':' + n : n && mode === 'minutes' ? ':' + n + 'm' : '');
}

/** What ?plan= names, or null. @param {string} value @returns {{ kind: string, pace: { mode: 'days' | 'minutes', n: number } | null } | null} */
export function planOfLink(value) {
  const m = /^([a-z-]+)(?::([1-9]\d{0,3})(m?))?$/.exec(value);
  return m && planKind(m[1]) ? { kind: m[1], pace: m[2] ? { mode: m[3] ? 'minutes' : 'days', n: +m[2] } : null } : null;
}
