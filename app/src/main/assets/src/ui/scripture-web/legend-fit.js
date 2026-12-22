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
 *   'cues-2', 'cues-1'  a phone on its side (compact, no height for a row): as many cues as fit stay, from the
 *               first, so a 780 px phone still says which color is near and which is far; the rest give way,
 *               and Filters holds them as toggles (app.css .sw-cues-1, .sw-cues-2)
 *   'cues-off'  no cue fits: the count and the credit stay, as they do on a zoomed-in phone (.sw-cues-off)
 *   'legend-up' a phone too short even for the credit's longest word (an iPhone in Safari, 664 px, with a verse open):
 *               the credit ran under Whole web; it stands in one line just above the bar (.sw-legend-up)
 */

/** @typedef {'bar' | 'row' | 'cues-2' | 'cues-1' | 'cues-off' | 'legend-up'} LegendPlace */

/** The least room the wrapped credit needs: "OpenBible.info" at its 11 px, less what its own margins forgive. */
const CREDIT_MIN = 70;

/**
 * @param {{ bar: number, pills: number, end: number, cues: number[], between?: number, gap?: number, compact: boolean }} m
 *   CSS px; `cues` is each cue's own width, `between` the margin from one to the next
 * @returns {LegendPlace}
 */
export function legendPlace({ bar, pills, end, cues, between = 14, gap = 8, compact }) {
  if (compact && bar > 0 && pills + gap + CREDIT_MIN + gap + end > bar + 0.5) return 'legend-up';
  if (!(bar > 0) || !(lineNatural(cues, between) > 0)) return 'bar';
  const fits = (/** @type {number} */ n) => pills + gap + lineNatural(cues.slice(0, n), between) + gap + end <= bar + 0.5;
  if (fits(cues.length)) return 'bar';
  if (!compact) return 'row';
  return cues.length > 2 && fits(2) ? 'cues-2' : fits(1) ? 'cues-1' : 'cues-off';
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
 * Read the bar as laid out now. The cue line stays laid out in every place (a cue that gives way is hidden with
 * visibility, not display), so its items' widths read the same wherever the key sits; a key display:none'd by
 * another rule (a card open, the filter sheet, a zoomed phone) reads 0 and the answer is 'bar'.
 * @param {HTMLElement | null} barEl  .sw-wbot
 * @param {boolean} compact
 * @returns {LegendPlace}
 */
export function measureLegend(barEl, compact) {
  if (!barEl) return 'bar';
  const pills = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-wpills'));
  const end = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-wbot-end'));
  const line = /** @type {HTMLElement | null} */ (barEl.querySelector('.sw-legend-line'));
  if (!pills || !end || !line) return 'bar';
  const kids = /** @type {HTMLElement[]} */ ([...line.children]);
  const between = kids.length > 1 ? parseFloat(getComputedStyle(kids[1]).marginLeft) || 0 : 0;
  const cs = getComputedStyle(barEl);
  return legendPlace({
    bar: barEl.clientWidth, pills: pills.offsetWidth, end: end.offsetWidth,
    cues: kids.map((k) => k.offsetWidth), between, gap: parseFloat(cs.columnGap) || 8, compact,
  });
}
