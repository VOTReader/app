/* Headings: a chapter's headings in one line ("The Beatitudes · Adultery in the Heart · Love Your Enemies"), each one whole:
   the line ends between two, not inside one ("Love / Your Enemies" read as two). The dot is drawn on the space between them
   (.heading-dot): a space at a line's end takes no room and shows nothing, so no dot is left hanging there. A screen reader
   hears a comma. One longer than the line itself wraps inside, as any words do. */

/** The headings are kept with a typewriter's apostrophe; they show the one the verses under them have. @param {string} t */
export const apostrophes = (t) => t.replace(/'/g, '’');

/** @param {{ text: string }} props */
export function Headings({ text }) {
  const all = apostrophes(text).split(' · ');
  if (all.length < 2) return <>{all[0]}</>;
  return <>{all.map((t, i) => (
    <React.Fragment key={i}>{i ? <span className="heading-dot"> </span> : null}<span className="one-heading">{t}{i < all.length - 1 ? <span className="sr-only">,</span> : null}</span></React.Fragment>
  ))}</>;
}
