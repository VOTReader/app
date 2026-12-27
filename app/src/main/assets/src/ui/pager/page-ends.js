/* page-ends — what stands before and after a page, in words: the two cards that end it and the arrows' names, from the list the
   page is read in (utils/reading-list.js) and in the reading order's words (endName). Pure, but for the turn a card asks for. */
import { stepFrom, readingListOf } from '../../utils/reading-list.js';
import { endName, unitOf } from '../../utils/reading-order.js';
import { turnPage, pageKindName } from '../../utils/page-turn.js';
import { swallowFollowUpClicks } from '../../utils/tap-guard.js';

/** @typedef {{ label: string, title: string, place: any, onClick: (e?: any) => void }} End */
/** @typedef {{ unit: string, prev: End | null, next: End | null }} Ends */

/** @param {import('../../utils/reading-list.js').Page | null} page @returns {Ends} */
export function pageEnds(page) {
  /** @param {'next' | 'prev'} way @returns {End | null} */
  const end = (way) => {
    const to = page ? stepFrom(page, way) : null;
    if (!page || !to) return null;
    const word = way === 'next' ? 'Next' : 'Previous';
    // In a list the next page is the list's, under the list's own name for it: not "Next book".
    const list = to.list ? readingListOf(to.list) : null;
    const named = (list && list.nameOf && list.nameOf(to.place)) || pageKindName(to.place);
    const said = named ? { label: named.label || word, title: named.title } : endName(way, page.place, to.place);
    // Tapped twice, a card means one page: the second tap would fall on the page now there, on a verse or on its own card.
    return { label: page.list && said.label.endsWith(' book') ? word : said.label, title: said.title, place: to.place, onClick: (e) => { swallowFollowUpClicks(undefined, undefined, e); turnPage(way); } };
  };
  return { unit: page ? unitOf(page.place) : 'page', prev: end('prev'), next: end('next') };
}

/** The bar's two arrows (Settings > Reading > Page arrows), for LibraryNav. @param {Ends} ends */
export function pageArrows(ends) {
  return {
    onPrev: () => { turnPage('prev'); }, onNext: () => { turnPage('next'); },
    prevDisabled: !ends.prev, nextDisabled: !ends.next,
    prevLabel: 'Previous ' + ends.unit, nextLabel: 'Next ' + ends.unit,
    // what a mouse resting on one reads: where it goes, and the key that does the same
    prevTitle: ends.prev ? ends.prev.title + ' (←)' : '', nextTitle: ends.next ? ends.next.title + ' (→)' : '',
  };
}
