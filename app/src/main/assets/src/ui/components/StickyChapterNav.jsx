/* StickyChapterNav — the floating Previous / Next pair over the reading column (Settings > Reading > Page arrows: left, right).
   It belongs to the reader, not to a page: it stands still while the pages turn under it. */
import { UiIcon } from './UiIcon.jsx';

/** @param {{ arrows: { onPrev: () => void, onNext: () => void, prevDisabled: boolean, nextDisabled: boolean, prevLabel: string, nextLabel: string } }} props */
export function StickyChapterNav({ arrows: a }) {
  return (
    <div className="chapter-nav-sticky">
      <button type="button" className="chapter-nav-sticky-arrow" disabled={a.prevDisabled} onClick={a.onPrev} title={a.prevLabel} aria-label={a.prevLabel}><UiIcon name="back" /></button>
      <button type="button" className="chapter-nav-sticky-arrow" disabled={a.nextDisabled} onClick={a.onNext} title={a.nextLabel} aria-label={a.nextLabel}><UiIcon name="chev" /></button>
    </div>
  );
}
