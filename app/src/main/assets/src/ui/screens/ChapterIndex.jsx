/* ═══════════════════════════════════════════════════════════════════════
   ChapterIndex — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   A Bible book's chapters (bible-idx) and the Matthew study's (matthew-idx).

   Built from the UI pass's parts as a volume's contents page is (vot-ui,
   2026-11-15): the contents hero with the book's Listen, the card that says
   where the reader is, then the chapters. A row is the chapter's number in gold
   down the left edge, its heading, and one line of facts ("5 min"). One way to a
   chapter, its row (Corbin 12-22, on the grid of numbers that stood above them:
   "I'm not sure I like doubling up on the chapter selector, I think we should just
   leave it to the cards themselves"), and nothing says what has been read. The
   Psalms alone, 150 rows, have a button that opens their numbers in a sheet. */

import { BarAction } from '../components/RootNav.jsx';
import { countOf } from '../../utils/download-tree.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { HeroListen, bibleHero } from '../components/AudioPlayButton.jsx';
import { readingChipWpm, readingMinChip } from '../components/ReadingMinChip.jsx';
import { ContentsHero, ListGroup, ListRow, NextCard } from '../components/UiParts.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { showReadersRow } from '../../utils/reader-row.js';
import { studyNextStep } from '../../utils/study-titles.js';
import { Headings } from '../components/Headings.jsx';
import { restoredBook } from '../../utils/chapter-heading.js';
import { ChapterSheet } from '../components/ChapterPicker.jsx';
import { StudyIntroduction } from '../components/StudyIntroduction.jsx';
import { LetterWebLinks } from '../components/LetterSongs.jsx';

export function ChapterIndex({ book, eyebrow, onSelect, onBack, backLabel, onSearch, currentChapter, isRead, progressKeyFor, markAsReadEnabled, restoredNames, showChapterTitle, bookmarkKeyFor, bibleAudio = null, study = false, onInAppLink = null }) {
  const pageRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  // A chapter holding a bookmark (the whole chapter or any verse in it) says so in its facts (owner report
  // 2026-08-09). Indicator only; the reading view's header button manages the bookmark.
  React.useSyncExternalStore(
    React.useCallback((cb) => (bookmarkKeyFor && typeof BookmarkStore !== 'undefined') ? BookmarkStore.subscribe(cb) : () => {}, [bookmarkKeyFor]),
    () => (bookmarkKeyFor && typeof BookmarkStore !== 'undefined') ? BookmarkStore.getVersion() : 0
  );
  const hasBookmark = (num) => {
    if (!bookmarkKeyFor || typeof BookmarkStore === 'undefined') return false;
    try { return BookmarkStore.getForKeyPrefix(bookmarkKeyFor(num)).length > 0; }
    catch (_e) { return false; }
  };
  // The chapter the reader is in is on the screen on the way in.
  React.useEffect(() => {
    const timer = setTimeout(() => showReadersRow(pageRef.current), 120);
    return () => clearTimeout(timer);
  }, []);
  // The chapter's heading and the book's own line: the restored ones when Restored Names is on; no heading when Chapter Titles is off.
  const restored = restoredBook(restoredNames, book.id);
  const titleOf = (ch) => (showChapterTitle === false ? null : (restored && (restored.chapters.find((c) => c.num === ch.num) || {}).title) || ch.title || null);
  const subtitle = (restored && restored.subtitle) || book.subtitle;
  // Wave 0: Back names its real destination ("Gospels", "Studies", ...); "Books" is the legacy fallback.
  const backDest = backLabel || 'Books';
  // "N min", or "N% read · M min left" for a chapter part read (the one shared chip, keyed as the tracker records).
  const _wpm = readingChipWpm();
  const minChip = (ch) => readingMinChip(ch, progressKeyFor ? progressKeyFor(ch.num) : null, _wpm);
  // Half-baked 8 (main aac60f2b9): on the study Bible (`study`) the fact is a plain count ("12 notes"), of all the notes
  // the chapter shows: the verses of other books and the letters. The minute chip counts verses only, by design.
  const noteChip = (ch) => {
    const n = study ? (ch.scriptures || []).length + (ch.votNotes || []).length : 0;
    if (!(n > 0)) return null;
    return <span className="idx-note-chip ui-nowrap">{n} {n === 1 ? 'note' : 'notes'}</span>;
  };
  /** One line of facts, joined by middots; parts that are null drop out. Each dot follows a no-break space, so a line
      that wraps never starts with one (lw-ui-8). */
  const facts = (parts) => {
    const on = parts.filter(Boolean);
    return on.length ? on.map((p, i) => <React.Fragment key={i}>{i ? '\u00a0· ' : null}{p}</React.Fragment>) : null;
  };
  const piece = book.id === 'psalms' ? 'Psalm' : 'Chapter';
  /** The next card's "Chapter 5" when a heading is its name; an untitled chapter is named "Chapter 5" itself. */
  const where = (ch) => (titleOf(ch) ? piece + ' ' + ch.num : null);
  const bookmark = (ch) => (hasBookmark(ch.num)
    ? <span className="sty-bm"><UiIcon name="mark" size="sm" filled /><span className="sr-only">Bookmarked</span></span>
    : null);

  /** A row's facts: the bookmark mark, then "5 min · 12 notes" (null when there are none). Its number is in the gutter. */
  const rowFacts = (ch) => {
    const bm = bookmark(ch), f = facts([minChip(ch), noteChip(ch)]);
    return bm || f ? <>{bm}{f}</> : null;
  };
  const chapters = book.chapters;
  // The Psalms are sixteen screens of rows: Psalm 119 by its number. No other book is that long, and theirs has the rows alone.
  const [picking, setPicking] = React.useState(false);
  const named = chapters.some((ch) => !!titleOf(ch));
  const read = (ch) => !!(markAsReadEnabled && ch && isRead && isRead(ch.num));
  const byId = chapters.map((ch) => ({ id: ch.num, ch }));
  const step = studyNextStep(byId, currentChapter, (x) => read(x.ch));
  // The card shows only once there is progress (Continue / Up next): at zero it repeated row 1 word for word and, at
  // text 2.0, pushed every chapter row off the first screen; all read ('Read again') leaves the list to speak.
  const next = step && (step.k === 'Continue' || step.k === 'Up next') ? step.ch.ch : null;

  return (
    <ScreenLayout
      utility={{ title: '', heroTitle: book.title, onBack, backLabel: 'Back to ' + backDest,
        actions: [onSearch ? <BarAction key="s" icon="search" label="Search" onClick={onSearch} /> : null] }}
    >
      <div className="sty" ref={pageRef}>
        <ContentsHero label={eyebrow || 'The Holy Bible'} title={book.title} line={(subtitle ? subtitle + ' · ' : '') + countOf(chapters.length, piece.toLowerCase())}>
          {/* The recorded edition (null = Settings 'Off'): the book from its first chapter, auto-advance carrying
              on; a book the edition's manifest does not carry hides it. */}
          {bibleAudio && AudioPlayer.hasAudio(bibleAudio.volKey, bibleAudio.bookId || book.id) ? <HeroListen {...bibleHero(bibleAudio, { ...book, id: bibleAudio.bookId || book.id })} /> : null}
        </ContentsHero>
        {study && book.preface ? <StudyIntroduction preface={book.preface} onInAppLink={onInAppLink} /> : null}
        {next ? (
          <NextCard step={step.k} title={<Headings text={titleOf(next) || piece + ' ' + next.num} />}
            meta={facts([where(next), minChip(next)])} onClick={() => onSelect(next.num)} />
        ) : null}
        <ListGroup label={piece + 's'} numbers={chapters.length} aside={chapters.length > 99 ? 'Go to a psalm' : undefined} onAside={() => setPicking(true)}>
          {chapters.map((ch) => (
            <ListRow key={ch.num} noLead className="sty-row" title={<Headings text={titleOf(ch) || piece + ' ' + ch.num} />} place={'ch|' + ch.num}
              num={titleOf(ch) ? ch.num : named ? '' : undefined} numLabel={piece} meta={rowFacts(ch)}
              current={ch.num === currentChapter} onClick={() => onSelect(ch.num)} />
          ))}
        </ListGroup>
        {study ? <LetterWebLinks letter={book} /> : null}
        {picking ? <ChapterSheet only bookId={book.id} chapter={currentChapter} onPick={(_id, n) => onSelect(n)} onClose={() => setPicking(false)} /> : null}
      </div>
    </ScreenLayout>
  );
}
