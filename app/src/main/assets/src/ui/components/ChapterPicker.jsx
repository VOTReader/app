/* The way from a chapter to any other: its own name. "John 3 ⌄" at the head of the page, and the same name in the band that
   stands there once the head has gone (MiniTitleBand), open one sheet: this book's chapters by number, and under "Another
   book" the books, as the Bible's own page has them. "Chapter headings" opens the book's own page, where each chapter says what it
   holds; the line over the name led there too until 12-23, and two things side by side led to chapters. Before 12-23 Isaiah 53 was four taps and two pages from John 3. In a
   list of its own (a plan's day) the name is only a name, as the line over it is (HeroPlace). */
import { ActionSheet } from './SelectField.jsx';
import { Segmented } from './UiParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { bookTitle, chapterCount } from '../../data/plan-catalog.js';
import { editionBookId } from '../../data/translations.js';
import { chapterName } from '../../utils/chapter-name.js';
import { readingHost, readingOf } from '../../utils/reading-list.js';
import { tapToggle } from '../../utils/tap-guard.js';

/** @typedef {'ot' | 'nt'} Half */

/** The groups as they are shown: a group of one book (Acts, Revelation) stands with the one before it, under both names,
 * so no book hangs alone with a gap over it. @param {any[]} groups */
const shownGroups = (groups) => groups.reduce((out, g) => {
  const before = out[out.length - 1];
  if (g.books.length === 1 && before) out[out.length - 1] = { ...before, label: before.label + ' & ' + g.label, books: [...before.books, ...g.books] };
  else out.push(g);
  return out;
}, /** @type {any[]} */ ([]));

/** The testament a book is in; the Matthew Study Bible's is Matthew's. @param {any} bookId @returns {Half} */
export const testamentOf = (bookId) => (SCRIPTURE_GENRES.nt.some((g) => g.books.some((b) => b.id === editionBookId(bookId))) ? 'nt' : 'ot');

/** One testament's books under their groups' names, each a card. @param {{ half: Half, onPick: (bookId: string) => void, at?: string }} props at: the book he is in */
export function BookGroups({ half, onPick, at = '' }) {
  return (
    <div className="book-groups">
      {shownGroups(SCRIPTURE_GENRES[half]).map((g) => (
        <section key={g.id} aria-label={g.label}>
          <h2 className="ui-eyebrow">{g.label}</h2>
          <div className="book-grid">
            {g.books.map((b) => <button key={b.id} type="button" className="book-cell" aria-current={b.id === at || undefined} onClick={() => onPick(b.id)}>{b.title}</button>)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** @param {{ bookId: string, chapter?: number | null, onPick: (bookId: string, chapter: number) => void, onClose: () => void, onBook?: (() => void) | null, only?: boolean }} props
 *   bookId: 'matthew' for the Matthew Study Bible, which stays in the study for its own chapters; only: from the book's own
 *   page, so there is no other book to choose, and the chapter he is in opens like the rest;
 *   onBook: opens the page of the book he is in */
export function ChapterSheet({ bookId, chapter, onPick, onClose, onBook = null, only = false }) {
  const own = bookId === 'matthew' ? 'matthew-plain' : bookId;
  const [book, setBook] = React.useState(chapterCount(own) > 1 ? own : '');
  const [half, setHalf] = React.useState(() => testamentOf(own));
  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /** @param {string} id @param {number} n */
  const go = (id, n) => { onClose(); if (only || id !== own || n !== chapter) onPick(id === own ? bookId : id, n); };
  const open = (/** @type {string} */ id) => { if (chapterCount(id) > 1) setBook(id); else go(id, 1); };
  // A list starts at its top; the numbers, where the chapter he is in is on the screen (Psalm 119).
  React.useLayoutEffect(() => {
    const list = listRef.current, here = /** @type {HTMLElement | null} */ (list && list.querySelector('.is-num [aria-current]'));
    if (list) list.scrollTop = here ? here.offsetTop - list.offsetTop - list.clientHeight / 2 : 0;
  }, [book, half]);
  return (
    <ActionSheet open portal className="chap-pick" title={book ? bookTitle(book) : 'The Bible'} onClose={onClose}>
      {only ? null : book ? <div className="chap-pick-ways">
          <button type="button" className="ui-link" onClick={() => { setHalf(testamentOf(book)); setBook(''); }}>Another book</button>
          {onBook && book === own ? <button type="button" className="ui-link" onClick={() => { onClose(); onBook(); }}>Chapter headings</button> : null}
        </div>
        : <Segmented label="Testament" options={[{ id: 'ot', label: 'Old Testament' }, { id: 'nt', label: 'New Testament' }]} value={half} onChange={(/** @type {any} */ h) => setHalf(h)} />}
      <div className="chap-pick-list" ref={listRef}>
        {book ? (
          <div className="book-grid is-num">
            {Array.from({ length: chapterCount(book) }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" className="book-cell" aria-label={chapterName(bookTitle(book), n)}
                aria-current={(book === own && n === chapter) || undefined} onClick={() => go(book, n)}>{n}</button>
            ))}
          </div>
        ) : <BookGroups half={half} onPick={open} at={own} />}
      </div>
    </ActionSheet>
  );
}

/**
 * A chapter's name as the page's title, and what opens from it.
 * @param {{ name: string, bookId: string, chapter: number, onPick?: ((bookId: string, chapter: number) => void) | null, onBook?: (() => void) | null }} at
 * @returns {{ title: any, open: (() => void) | null, sheet: any }} title: inside the h1; open: for the band; sheet: null while closed
 */
export function useChapterPicker({ name, bookId, chapter, onPick = null, onBook = null }) {
  const [on, setOn] = React.useState(false);
  const host = readingHost(), inPlan = !!host && !!readingOf(host.tab()).bar;
  if (!onPick || inPlan) return { title: name, open: null, sheet: null };
  const open = () => setOn(true), last = name.lastIndexOf(' ') + 1;   // the mark never stands on a line of its own
  return {
    title: <button type="button" className="hero-title-pick" aria-haspopup="dialog" title="Go to another chapter" onClick={tapToggle(open)}>{name.slice(0, last)}<span>{name.slice(last)}<UiIcon name="down" size="sm" /></span></button>,
    open,
    sheet: on ? <ChapterSheet bookId={bookId} chapter={chapter} onPick={onPick} onBook={onBook} onClose={() => setOn(false)} /> : null,
  };
}
