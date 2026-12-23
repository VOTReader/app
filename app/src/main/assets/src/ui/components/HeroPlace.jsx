/* HeroPlace: the small line over a reading page's title says what the page is part of ("Volume Two · Letter 2"). Tapped, it
   opens that: the volume's letters, the book's chapters, the study's parts. The top bar's arrow leads back to wherever a
   link was, so from a chapter opened by a link nothing led to the chapter's own book; this leads up, always.
   While the tab reads in a list of its own (a plan's day) the line is only words: the way on is the list's (its bar). */
import { UiIcon } from './UiIcon.jsx';
import { readingHost, readingOf } from '../../utils/reading-list.js';

/**
 * @param {{ onOpen?: (() => void) | null, opens?: string, holds?: string, className?: string, children: any }} props
 *   opens: what a tap brings, said to a screen reader and a mouse ("All chapters of John")
 *   holds: what is in there ("21 chapters"), after the name where the line can be tapped
 */
export function HeroPlace({ onOpen = null, opens = '', holds = '', className = '', children }) {
  const host = readingHost(), inPlan = !!host && !!readingOf(host.tab()).bar;
  const cls = 'hero-eyebrow' + (className ? ' ' + className : '');
  if (!onOpen || inPlan) return <div className={cls}>{children}</div>;
  return (
    <button type="button" className={cls} title={opens || undefined} onClick={() => onOpen()}>
      {children}{holds ? ' · ' + holds : null}<UiIcon name="chev" size="sm" className="ui-inline-chev" />
    </button>
  );
}
