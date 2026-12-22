/* The small line under a name: "Volume Two · Letter 6 · 2 days ago".
   ───────────────────────────────────────────────────────────────────────
   Where it breaks at the edge of a phone, the dot stays with the word before it, a number with its name ("Acts 18:10",
   "Letter 6") and a time in one piece, so no line begins with a loose dot and none holds only "ago". */
const NB = '\u00a0';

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
