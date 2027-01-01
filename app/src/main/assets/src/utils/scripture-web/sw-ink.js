/* THE ink table of the Scripture Web: every color outside the threads' own ramp (palette.js DISTANCE_RAMP), for the
   shader (rgba01) and for canvas and style (css) alike. In bundle-d.

   The chrome, labels and ruler use the app's dark tokens (app.css): black, warm greys and the one gold; nothing is
   filled brown (Corbin). app.css's `.sw` block repeats these hexes, and a test holds the two together.

   `alpha` is straight, 0..1. `width` is CSS px on a PC, `widthCompact` on a phone (inkWidth). Times the DPR at the
   draw. */


/** @typedef {{ hex: string, alpha: number, width?: number, widthCompact?: number }} Ink */

/** @type {Record<string, Ink>} */
const TABLE = {
  // ── the canvas and the ruler (§4.2) ─────────────────────────────────────
  canvas: { hex: '#000000', alpha: 1 },                          // Q4: always night
  baseline: { hex: '#7A7264', alpha: 1, width: 1 },
  chapterBar: { hex: '#7A7264', alpha: 0.8 },                    // chapter-length bars, +12..+42 / +9..+25
  bookLabel: { hex: '#B9B1A1', alpha: 1 },                       // 13 / 11.5 px caps, tracked .10em
  bookLabelMajor: { hex: '#E4DDD0', alpha: 1 },                  // GEN, PSALMS, ISAIAH, MATT, JOHN, REV, the bigger books

  // ── the Volumes in the flagship view (Q1 a: always on) ──────────────────
  cited: { hex: '#D6B35F', alpha: 0.70 },                        // cited-in-the-Volumes ticks: 1 DEVICE px wide (min), 5 / 4 px tall, baseline +4..+9
  // The prophecy pairs: one pale gold, a core of 1 DEVICE px without a glow, for they crowd on a few feet: brighter
  // they veil Psalms to Revelation, and at .35 nobody can pick one out.
  prophecy: { hex: '#EFD18A', alpha: 0.45 },                     // core: 1 DEVICE px (no CSS width, as cited), no glow; top pass, every density
  prophecyKey: { hex: '#EFD18A', alpha: 0.90 },                  // the legend's arc (app.css --sw-prophecy): the canvas's gold at legend size

  // ── The chosen, hovered and lit lines ──
  // A light gold core under a deeper amber halo; the lit ones a step warmer. My Web uses the alphas and widths too
  // (rail-renderer).
  chosen: { hex: '#F2D38A', alpha: 1, width: 3, widthCompact: 2.5 },   // adaptive tessellation, no facets
  chosenHalo: { hex: '#E0A84E', alpha: 0.22, width: 10 },
  // A dark line under the chosen core, so that it reads first in the field; stronger, it looks like a tube.
  chosenKey: { hex: '#000000', alpha: 0.50, width: 5, widthCompact: 3.5 },
  chosenFoot: { hex: '#F2D38A', alpha: 1, width: 8 },            // the foot dot's diameter
  chosenFootRing: { hex: '#000000', alpha: 1, width: 2 },
  chosenLabel: { hex: '#F2D38A', alpha: 1 },                     // 16 / 14 px, 10 px below the baseline
  // The chosen gold, lighter, on the same dark line: without that it sank into the mass from Psalms to John.
  hover: { hex: '#FFE7A8', alpha: 1, width: 2 },
  hoverKey: { hex: '#000000', alpha: 0.50, width: 4, widthCompact: 3 },   // 1 CSS px each side, half of one on the phone
  hoverHalo: { hex: '#E0A84E', alpha: 0.22, width: 10 },
  // Go-to, verse mode, a row under hover or focus. Thinner they lost against the arcs around them that glow.
  lit: { hex: '#E8BE6E', alpha: 0.85, width: 2.5, widthCompact: 2 },
  // the rest of a verse's lines where it has many (focus-state.brightOf): thin and faint, so the strongest
  // stand out of them. All 73 of James 5:16's in full gold were one gold wall
  litFaint: { hex: '#E8BE6E', alpha: 0.30, width: 1.1, widthCompact: 1 },
  // The reader's path, a step thinner than the chosen line, with a dark line of its own: over the lit fan and under the
  // hover and the chosen line.
  path: { hex: '#F2D38A', alpha: 0.95, width: 2, widthCompact: 1.75 },
  pathHalo: { hex: '#E0A84E', alpha: 0.16, width: 8 },           // a softer glow than the chosen's: the chain reads lit
  pathKey: { hex: '#000000', alpha: 0.50, width: 4, widthCompact: 3 },
  // the ways the reader took and came back from, and the way on past where they are: there, and quiet
  side: { hex: '#A8A08F', alpha: 0.60, width: 1.25, widthCompact: 1.1 },
  // the path's stops under the baseline: each one's number in a thin gold ring, the one the reader is
  // at filled; a stop off the way to here in the side paths' gray
  stopFill: { hex: '#000000', alpha: 1 },
  stopRing: { hex: '#D6B35F', alpha: 0.85, width: 1 },
  stopText: { hex: '#F2D38A', alpha: 1 },
  stopHere: { hex: '#D6B35F', alpha: 1 },
  stopHereText: { hex: '#000000', alpha: 1 },
  stopSide: { hex: '#A8A08F', alpha: 0.60, width: 1 },
  stopSideText: { hex: '#B9B1A1', alpha: 1 },

  // ── deep zoom wayfinding (§4.3) ─────────────────────────────────────────
  chapterNumeral: { hex: '#B9B1A1', alpha: 1 },                  // 28 / 20 px
  chapterTick: { hex: '#6A6255', alpha: 1, width: 1 },           // 40 / 24 px tall
  verseTick: { hex: '#7A7264', alpha: 1, width: 1 },             // 6 px tall, every 5th 12 px
  verseNumeral: { hex: '#A29A8A', alpha: 1 },                    // 13 / 11 px
  stickyBook: { hex: '#B9B1A1', alpha: 1 },                      // "‹ ISAIAH", 16 / 13 px caps, tracked .12em
  chipText: { hex: '#E4DDD0', alpha: 1 },                        // label chips at thread feet, 14 / 12.5 px
  chipFill: { hex: '#000000', alpha: 0.92 },
  chipBorder: { hex: '#3A301A', alpha: 1, width: 1 },

  // ── the centre chapter (§4.4, Q2: emphasis, nothing dims) ───────────────
  centreWash: { hex: '#FFFFFF', alpha: 0.08 },                   // baseline to ruler bottom, no hard sides
  centreEdge: { hex: '#D6B35F', alpha: 0.60, width: 1 },         // the wash's top edge
  centreNumeral: { hex: '#D6B35F', alpha: 1 },

  // ── roots (Q1 b, opt-in, waits on Corbin's look) and the Volumes rail ───
  roots: { hex: '#D6B35F', alpha: 0.25 },                        // additive S-curves, vertical tangents both ends
  volumesRail: { hex: '#6A6255', alpha: 1, width: 1 },
  volumesTick: { hex: '#7A7264', alpha: 1 },                     // letter ticks, 4 px
  volumesLabel: { hex: '#B9B1A1', alpha: 1 },                    // 13 / 11 px caps
  volumesOverline: { hex: '#A9A188', alpha: 1 },                 // "THE VOLUMES OF TRUTH", 14 / 12 px tracked .15em

  // ── My Web (Q8; C13 two families, C14 the .30 plateau) ──────────────────
  myWebFootnote: { hex: '#7FB3B0', alpha: 0.30 },                // Timothy's notes: one teal-silver family
  myWebStudyNote: { hex: '#5E9C9A', alpha: 0.30 },
  myWebWtlb: { hex: '#A3C4C1', alpha: 0.30 },
  myWebStudy: { hex: '#55949E', alpha: 0.30 },                  // w4 review: lifted from #6C8FA8 (hue 205) into the teal
  myWebReader: { hex: '#E0B25A', alpha: 0.95, width: 1.5 },      // the reader's links: warm gold, >= 4.5:1 on the canvas

  // ── chrome (§4.1), go-to (§4.5), the panel (§4.6) ───────────────────────
  gold: { hex: '#D6B35F', alpha: 1 },                            // the one gold: active text, verse refs, text links, Open
  title: { hex: '#F6F1E7', alpha: 1 },                           // titles, the go-to input, excerpt letter titles
  text: { hex: '#ECE6DB', alpha: 1 },                            // control text and icons, group headers, Follow
  textBody: { hex: '#E4DDD0', alpha: 1 },                        // verse text, row refs, quotes
  textMeta: { hex: '#B9B1A1', alpha: 1 },                        // meta lines, previews in the go-to rows
  textMuted: { hex: '#A29A8A', alpha: 1 },                       // counts, legend, credit, row previews, sources
  overline: { hex: '#A9A188', alpha: 1 },                        // tracked caps overlines
  controlFill: { hex: '#000000', alpha: 0.88 },                  // controls, round buttons, Back
  controlBorder: { hex: '#3A301A', alpha: 1, width: 1 },
  controlBorderHover: { hex: '#6B5A30', alpha: 1, width: 1 },
  activeFill: { hex: '#242424', alpha: 1 },                      // the active segment
  activeBorder: { hex: '#D6B35F', alpha: 0.70, width: 1 },       // the active segment; the go-to result chip
  scrim: { hex: '#000000', alpha: 0.65 },                        // the top scrim's dark end (#000000A6), to transparent
  panel: { hex: '#000000', alpha: 1 },                           // opaque, pinned under .sw-root: never cream (#18); WEB3: the app's sheet fill (--surface-1 dark), as the other families' sheets
  panelEdge: { hex: '#3A301A', alpha: 1, width: 1 },
  hairline: { hex: '#241E10', alpha: 1, width: 1 },              // section rules in the panel
  citeRule: { hex: '#D6B35F', alpha: 0.60, width: 2 },           // CITED IN THE VOLUMES left rule
};

for (const k of Object.keys(TABLE)) Object.freeze(TABLE[k]);
/** The table itself, frozen. Read it through ink() so a misspelt name throws. */
export const INK = Object.freeze(TABLE);

/**
 * What the rest of the web keeps of its alpha while a line is tapped: it recedes, and never to black (Corbin); hover
 * dims nothing. Below .60 the field became a brown haze. The labels recede less (overlay-renderer LABEL_RECEDE).
 */
export const TAP_CONTEXT = 0.60;
/**
 * While the reader stands on a verse: the whole Bible is in view, and its few lines must read among sixty thousand.
 */
export const VERSE_REST = 0.30;
/** What the rest keeps while the reader looks at their path (focus.scene 'path'): the path is the
 * picture, the web only says where on it the path runs. */
export const PATH_REST = 0.14;
/** What a verse's other lines keep while one of them is open: that one is the one being read. */
export const LIT_BACK = 0.42;
/** My Web's own: its links share the chosen one's gold, and its field is sparse. */
export const MYWEB_TAP_CONTEXT = 0.45;
/** The centre chapter's own arcs (a foot inside it), in their own ramp colours (§4.4). */
export const CENTRE_BRIGHT = 1.35;
export const CENTRE_WIDTH = 1.25;
/** Q3 (ii): a thread with neither foot on screen draws at this share of its width, alpha unchanged. */
export const FLYOVER_LEG_WIDTH = 0.7;
/**
 * A short span has a soft halo this far past its ribbon, CSS px (geometry.spanShortness), so that the near arches stand
 * in front of the long legs. It only adds beside the ribbon (web-renderer FRAG: a max, not a sum).
 */
export const NEAR_GLOW_CSS = 5;
/** The halo's alpha at the ribbon's edge, as a share of the ribbon's, falling softly to none at its reach. */
export const NEAR_GLOW_ALPHA = 0.65;
/** Shorter on a phone, where the PC's became one neon mass. */
export const NEAR_GLOW_COMPACT_CSS = 2;
export const NEAR_GLOW_COMPACT_ALPHA = 0.5;
/** The web's one face, canvas text included: the interface's (app.css --font-ui, the same list). */
export const FONT = "'Source Serif 4', Georgia, 'Noto Serif', serif";

/**
 * One ink by name.
 * @param {string} name
 * @returns {Ink}
 */
export function ink(name) {
  const entry = Object.prototype.hasOwnProperty.call(TABLE, name) ? TABLE[name] : null;
  if (!entry) throw new Error('sw-ink: no ink named ' + String(name));
  return entry;
}

/** '#rrggbb' -> [r, g, b] 0..255. */
function rgb255(hex) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

const clamp01 = (n) => (n < 0 ? 0 : n > 1 ? 1 : n);

/**
 * [r, g, b, a] for the GPU, each 0..1, straight alpha.
 * @param {string} name
 * @param {number} [alphaScale]  multiplies the table's alpha (a fade, TAP_CONTEXT), clamped
 * @returns {[number, number, number, number]}
 */
export function rgba01(name, alphaScale) {
  const e = ink(name);
  const [r, g, b] = rgb255(e.hex);
  return [r / 255, g / 255, b / 255, clamp01(e.alpha * (alphaScale == null ? 1 : alphaScale))];
}

/**
 * The ink as a CSS colour for Canvas2D (fillStyle, strokeStyle) or an inline style.
 * @param {string} name
 * @param {number} [alphaScale]
 * @returns {string}  'rgba(r,g,b,a)'
 */
export function css(name, alphaScale) {
  const e = ink(name);
  const a = clamp01(e.alpha * (alphaScale == null ? 1 : alphaScale));
  return 'rgba(' + rgb255(e.hex).join(',') + ',' + String(Math.round(a * 1000) / 1000) + ')';
}

/**
 * 0 for an ink without a width.
 * @param {string} name
 * @param {boolean} [compact]
 */
export function inkWidth(name, compact) {
  const e = ink(name);
  if (compact && e.widthCompact != null) return e.widthCompact;
  return e.width != null ? e.width : 0;
}

