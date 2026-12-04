/**
 * legend-fit.js — where the Scripture Web's key goes (lw-ui-18).
 *
 * The bottom bar holds the pills (Go to, Filters, List), the key and the zoom (with Whole web while zoomed or
 * a card is open). The key's cue line is one unwrapped line of px-frozen chrome, about 590 px on the canon, so
 * any bar narrower than pills + key + zoom ran it over the buttons (lw-ui-17b's tablet and side ledgers).
 * Measured, not keyed on a width: an upright phone shows the web rotated into landscape (.sw-rotated), and
 * My Web's key, the Go to button and Whole web all change what fits.
 *
 *   'bar'       it fits, or nothing was measured: the key stays where it was (nothing moves on a guess)
 *   'row'       a tablet: the key takes its own row above the bar (app.css .sw-legend-row)
 *   'cues-off'  a phone on its side (compact, no height for a row): the cues give way, the count and the
 *               credit stay, as they already do on a zoomed-in phone; Filters holds the same toggles
 *               (app.css .sw-cues-off)
 */

/**
 * @param {{ bar: number, pills: number, end: number, line: number, gap?: number, compact: boolean }} m  CSS px
 * @returns {'bar' | 'row' | 'cues-off'}
 */
export function legendPlace({ bar, pills, end, line, gap = 8, compact }) {
  if (!(bar > 0) || !(line > 0)) return 'bar';
  if (pills + gap + line + gap + end <= bar + 0.5) return 'bar';
  return compact ? 'cues-off' : 'row';
}

/**
 * The cue line's width with its items side by side, whether or not they wrap now (each item is nowrap).
 * @param {number[]} widths  each item's offsetWidth
 * @param {number} gap       the margin between items
 */
export function lineNatural(widths, gap) {
  if (!widths.length) return 0;
  return widths.reduce((s, w) => s + w, 0) + gap * (widths.length - 1);
}

/**
 * Read the bar as laid out now. The cue line stays laid out in every place (.sw-cues-off hides it with
 * visibility, not display), so its items' widths read the same wherever the key sits; a key display:none'd by
 * another rule (a card open, the filter sheet, a zoomed phone) reads 0 and the answer is 'bar'.
 * @param {HTMLElement | null} barEl  .sw-wbot
 * @param {boolean} compact
 * @returns {'bar' | 'row' | 'cues-off'}
 */
export function measureLegend(barEl, compact) {
  if (!barEl) return 'bar';
  const pills = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-wpills'));
  const end = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-wbot-end'));
  const line = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-legend-line'));
  if (!pills || !end || !line) return 'bar';
  const kids = /** @type {HTMLElement[]} */ ([...line.children]);
  const gap = kids.length > 1 ? parseFloat(getComputedStyle(kids[1]).marginLeft) || 0 : 0;
  const cs = getComputedStyle(barEl);
  return legendPlace({
    bar: barEl.clientWidth, pills: pills.offsetWidth, end: end.offsetWidth,
    line: lineNatural(kids.map((k) => k.offsetWidth), gap), gap: parseFloat(cs.columnGap) || 8, compact,
  });
}
