/* HeroPlace: the small line over a reading page's title says what the page is part of ("Volume Two · Letter 2"). Tapped, it
   opens that: the volume's letters, the study's parts. The top bar's arrow leads back to wherever a link was, so from a
   letter opened by a link nothing led to its own volume; this leads up, always. Over a chapter of the Bible it is only
   words: the chapter's name is the way to every other chapter and to the book's page (ChapterPicker).
   While the tab reads in a list of its own (a plan's day) the line is only words: the way on is the list's (its bar). */
import { UiIcon } from './UiIcon.jsx';
import { readingHost, readingOf } from '../../utils/reading-list.js';

/** Does the tab read a plan's day, or stand beside one on a side trip? A way up would leave the plan with no way back. */
export function readsInPlan() { const host = readingHost(); return !!host && !!readingOf(host.tab()).bar; }

/**
 * @param {{ onOpen?: (() => void) | null, opens?: string, className?: string, col?: string | null, pos?: string | null, children?: any }} props
 *   col, pos: the collection and the page's place in it ("Volume One", "Letter 7"). A long name is cut before its place is;
 *            where the line breaks (large text) it breaks after the dot, so neither the dot nor the 7 begins a line
 *   opens: what a tap brings, said to a screen reader and a mouse
 */
export function HeroPlace({ onOpen = null, opens = '', className = '', col = '', pos = '', children = null }) {
  const cls = 'hero-eyebrow' + (col ? ' has-col' : '') + (className ? ' ' + className : '');
  const words = !col ? pos || children : <>
    <span className="hero-eyebrow-col">{col}</span>
    {pos ? <><span className="hero-eyebrow-dot">{'\u00a0\u00a0\u00b7\u00a0 '}</span><span className="hero-eyebrow-pos">{pos}</span></> : null}
  </>;
  if (!onOpen || readsInPlan()) return <div className={cls}>{words}</div>;
  return (
    <button type="button" className={cls} title={opens || undefined} onClick={() => onOpen()}>
      {words}<UiIcon name="chev" size="sm" className="ui-inline-chev" />
    </button>
  );
}
