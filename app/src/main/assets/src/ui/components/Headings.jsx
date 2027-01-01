/* Headings: a chapter's headings in one line ("The Beatitudes · Adultery in the Heart · Love Your Enemies"), each one whole:
   the line ends between two, not inside one ("Love / Your Enemies" read as two). The dot is drawn on the space between them
   (.heading-dot): a space at a line's end takes no room and shows nothing, so no dot is left hanging there. A screen reader
   hears a comma. One longer than the line itself wraps inside, as any words do. */

import { apostrophes } from '../../utils/chapter-heading.js';
import { tapToggle } from '../../utils/tap-guard.js';
import { RefName } from './RefName.jsx';
import { WordLink } from './WrittenRefs.jsx';

/** @param {{ text: string }} props */
export function Headings({ text }) {
  const all = apostrophes(text).split(' · ');
  if (all.length < 2) return <>{all[0]}</>;
  return <>{all.map((t, i) => (
    <React.Fragment key={i}>{i ? <span className="heading-dot"> </span> : null}<span className="one-heading">{t}{i < all.length - 1 ? <span className="sr-only">,</span> : null}</span></React.Fragment>
  ))}</>;
}

/** The same told elsewhere, under a section's heading: "Matthew 14:13-21 · Mark 6:30-44". @param {{ refs?: string, onRef: (ref: string) => void }} props */
export const HeadingPassages = ({ refs, onRef }) => (refs ? (
  <div className="section-also">{refs.split('; ').map((ref, i) => (
    <React.Fragment key={ref}>{i ? <span className="heading-dot"> </span> : null}<span className="one-heading"><WordLink onGo={() => onRef(ref)}><RefName name={ref} /></WordLink></span></React.Fragment>
  ))}</div>
) : null);

/** What a tap put away, offered back. @param {{ what: string, show: () => void, className?: string }} props */
export const Restore = ({ what, show, className = '' }) => <button className={'hero-subtitle-restore' + className} onClick={tapToggle(show)} title={'Show ' + what} aria-label={'Show ' + what}>{'+ Show ' + what}</button>;

/**
 * A chapter's headings under its name (r-bible, W2h): a tap hides them, the book's own line stands in, a button brings them back.
 * text: the headings, falsy when there are none or Settings has them off; line: the book's own
 * @param {{ text: string | false | null | undefined, line?: string, hidden?: boolean, setHidden?: (to: boolean) => void, what: string }} props
 */
export function HeroHeadings({ text, line, hidden, setHidden, what }) {
  const put = (/** @type {boolean} */ to) => () => setHidden && setHidden(to);
  return (
    <>
      {text && !hidden ? <button type="button" className="hero-title-action rd-hero-sub" onClick={tapToggle(put(true))} title={'Hide ' + what}><Headings text={text} /></button>
        : line ? <p className="rd-hero-sub"><Headings text={line} /></p> : null}
      {text && hidden ? <Restore what={what} show={put(false)} /> : null}
    </>
  );
}
