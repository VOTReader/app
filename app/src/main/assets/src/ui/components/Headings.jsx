/* Headings: a chapter's headings in one line ("The Beatitudes · Adultery in the Heart · Love Your Enemies"). Where the line
   is too long it ends after a dot, so a heading stands whole ("Love / Your Enemies" read as two) and no line begins with a dot.
   One longer than the line itself wraps inside, as any words do. */

/** The headings are kept with a typewriter's apostrophe; they show the one the verses under them have. @param {string} t */
export const apostrophes = (t) => t.replace(/'/g, '’');

/** @param {{ text: string }} props */
export function Headings({ text }) {
  const all = apostrophes(text).split(' · ');
  if (all.length < 2) return <>{all[0]}</>;
  return <>{all.map((t, i) => (
    <React.Fragment key={i}>{i ? ' ' : null}<span className="one-heading">{t}{i < all.length - 1 ? '\u00a0·' : null}</span></React.Fragment>
  ))}</>;
}
