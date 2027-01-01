/* The small line under a name: "Volume Two · Letter 6 · 2 days ago".
   ───────────────────────────────────────────────────────────────────────
   Where it breaks at the edge of a phone, the dot stays with the word before it, a number with its name ("Acts 18:10",
   "Letter 6") and a time in one piece, so no line begins with a loose dot and none holds only "ago". */
const NB = '\u00a0';

/** Two words that say one thing stay on one line: "4 min", "27 chapters", "Letter 2", "Volume One", "3 min ago",
 *  "5:54 PM", "just now". @param {string} text @returns {string} */
export const unbroken = (text) => text
  .replace(/(^|[\s\u00a0(~])(\d[\d,.]*) (?=\p{L})(?!of\b|and\b|to\b|in\b)/gu, '$1$2' + NB)
  .replace(/\b(just|Letter|Entry|Part|Chapter|Section|Volume|Day|Psalm) (?=\d|now\b|(?:One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve)\b)/g, '$1' + NB)
  .replace(/(\d) (?=(?:AM|PM)\b)/g, '$1' + NB)
  .replace(/ (?=(?:ago|left)\b)/g, NB);

/**
 * @param {Array<string | null | undefined | false>} places in order; the empty ones are left out
 * @param {string | null} [when] "2 days ago", never broken
 * @returns {string}
 */
export function dotLine(places, when) {
  const said = places.filter(Boolean).map((p) => String(p).replace(/ (?=\d)/g, NB));
  if (when) said.push(String(when).replace(/ /g, NB));
  return said.join(NB + '· ');
}
