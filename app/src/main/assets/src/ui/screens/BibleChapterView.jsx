import { AudioPlayer, AUDIO_TOAST_ID } from '../../utils/audio-player.js';
import { showToast, showUndoToast } from '../../utils/toast.js';
import { HeroListen, bibleHero } from '../components/AudioPlayButton.jsx';
import { ReadAlongHighlight } from '../components/ReadAlongHighlight.jsx';
import { FindInUnit } from '../components/FindInUnit.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { blocksTo, keepLanding, markPlace, scrollLandingIntoView, sentWords, spanOf } from '../../utils/landing-mark.js';
import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { ChapterLetters } from '../components/ChapterLetters.jsx';
import { tapToggle } from '../../utils/tap-guard.js';
import { bibleHlKey } from '../../utils/hl-keys.js';
import { bibleFor, elseWhere, gapSpan, gapsIn, translateVerse, loadTranslation, translationLabel, translationLang, holdTranslation, isTranslationLoaded, whoseWords } from '../../data/translations.js';
import { recordingTranslationFor, textForRecording } from '../../utils/audio-text-edition.js';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand } from '../components/MiniTitleBand.jsx';
import { OfflineEditions } from '../../utils/offline-editions.js';
import { markedBlock } from '../../renderer/mark-keys.js';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { UiIcon } from '../components/UiIcon.jsx';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { citedLabel } from '../../utils/passage-copy.js';
import { tongueAt } from '../../utils/book-category.js';
import { OriginalText } from '../../utils/original-words.js';
import { useChapterPicker } from '../components/ChapterPicker.jsx';
import { linesBeside, linesKept, linesOf, numHeld, partedAt, startsOf, titleOf, useChapterLines, wantLines } from '../components/VerseLines.jsx';
import { useVersePrint } from '../components/VersePrint.jsx';
import { BibleHead, pressedIn, useSecondBible } from '../components/TwoBibles.jsx';
import { rowsOf } from '../../utils/two-bibles.js';
import { keepReadersLine, holdReadersLine } from '../../utils/keep-line.js';
import { HeadingPassages, HeroHeadings, Restore } from '../components/Headings.jsx';
import { HEADING_PASSAGES } from '../../data/heading-passages.js';
import { NoteCard } from '../components/NoteCard.jsx';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { apostrophes, restoredBook } from '../../utils/chapter-heading.js';
import { chapterName } from '../../utils/chapter-name.js';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';

/** The recording (book:edition) over which he picked his own translation here; '' for none. */
let pickedOver = '';
/**
 * The landings, by their verses (the same list when a chapter is drawn anew), whose found edition he left for his own.
 */
const ownAgain = new WeakSet();
/** He leaves the visit for his own edition. @param {{ from: number[] } | null} visit */
const leaveVisit = (visit) => { if (visit) ownAgain.add(visit.from); return null; };

export function BibleChapterView(props) {
  const { book, chapter, onIndex, indexLabel = '', onPickChapter = null, onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor, onMarkRead, readTrackKey, markAsReadEnabled, translation: picked = 'nkjv', restoredNames, showChapterTitle, showSectionHeadings, poemLines = false, paragraphs = false, verseNumbers = true, redLetters = false, addedItalics = false, bibleNotes = false, twoBibles = false, secondBible = '', titleFocusHidden, setTitleFocusHidden, headingsFocusHidden, setHeadingsFocusHidden, onLinkOpen, backHint, onTapThroughBack, navBack = null, bibleAudio = null, readAlongOn = true, readAlongFollow = true, onStudyNotes = null, onNavigateToLink, onWriteInJournal } = props;
  const journal = { card: { type: 'chapter-card', bookId: book.id, chapter: chapter.num }, from: { sourceLetterTitle: chapterName(book.title, chapter.num) }, onNavigateToLink, onWriteInJournal };
  // The Septuagint has no New Testament: there it is the Bible he read before, and one line says so.
  const readerTranslation = bibleFor(picked, book.id);
  // Beside the page being read, or drawn for a tab's picture, it shows everything and does nothing.
  const inert = !usePageActive();
  const ends = usePageEnds();
  const bodyRef = React.useRef(null);
  /* The passage open from under a heading, or a translators' note (NoteCard.jsx). */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  useNoteReopen(book.id + '-' + chapter.num, inert, setNote);
  const openRef = React.useCallback((/** @type {string} */ ref) => setNote({ ref }), []);
  const openNote = React.useCallback((/** @type {import('../components/NoteCard.jsx').NoteItem} */ item) => setNote({ ...item, of: chapterName(book.title, chapter.num) + ':' + item.of }), [book.title, chapter.num]);
  const goToRef = onNavigateToLink ? (/** @type {any} */ endpoint) => { setNote(null); onNavigateToLink(endpoint, { ...journal.from, sourceNote: note }); } : null;
  // The words match the voice: while this book's recording is loaded, the chapter shows its translation
  // (utils/audio-text-edition.js). A string, so the clock's ticks don't render the chapter.
  const recording = React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), () => recordingTranslationFor(AudioPlayer, book.id));
  // A translation he picks here (vot:translation-pick) shows at once, over a recording's or a search's, and holds while
  // that recording is loaded.
  const [visit, setVisit] = React.useState(/** @type {{ key: string, ed: string, verse: number, from: number[], over?: string } | null} */ (null));
  const recId = recording ? book.id + ':' + recording : '';
  const [, setPicked] = React.useState(0);
  const ownPick = !!recId && pickedOver === recId;
  const pickOwn = React.useCallback(() => {
    pickedOver = recId;
    setVisit(leaveVisit);
    setPicked((n) => n + 1);
  }, [recId]);
  React.useEffect(() => {
    if (inert) return undefined;
    document.addEventListener('vot:translation-pick', pickOwn);
    return () => document.removeEventListener('vot:translation-pick', pickOwn);
  }, [inert, pickOwn]);
  const recordingEdition = ownPick ? readerTranslation : textForRecording(readerTranslation, recording);
  const matchingRecording = recordingEdition !== readerTranslation;
  /* THE KJV FOR THIS VISIT: a verse found by its KJV words opens in the KJV, under a row that says so and offers his
     own. Only this chapter, this time; what he has saved isn't touched. A loaded recording wins, and a page beside
     never takes it. */
  const chapterKey = book.id + ':' + chapter.num;
  const chapterKeyRef = React.useRef(chapterKey);
  chapterKeyRef.current = chapterKey;
  const asked = !inert && !matchingRecording && visit && visit.key === chapterKey && (visit.over || picked) === picked ? visit.ed : picked;   // over: another Bible picked since, in Settings too, is shown
  const visitEdition = asked !== picked && bibleFor(asked, book.id) !== readerTranslation ? bibleFor(asked, book.id) : null;
  // (its words not here yet, or not to be had: his own Bible stands)
  const wanted = visitEdition || recordingEdition, visitShown = !!visitEdition && isTranslationLoaded(visitEdition);
  const translation = visitShown ? wanted : recordingEdition;
  const altShown = wanted !== picked;
  // Another translation is a lazy file, and translateVerse answers in the NKJV until it lands: its arrival must render.
  const [textTick, setTextTick] = React.useState(0);
  React.useEffect(() => {
    if (!altShown) return undefined;
    let live = true;
    // W25: held while shown, or a translation switch's sweep frees it under the page.
    const letGo = holdTranslation(wanted);
    wantLines(wanted);
    loadTranslation(wanted).then(() => linesBeside(wanted)).then(() => { if (live) setTextTick((v) => v + 1); });
    return () => { live = false; letGo(); };
  }, [wanted, altShown]);
  // Named only once its text is on the page.
  const recordingTextShown = matchingRecording && isTranslationLoaded(translation);
  // The edition on the page, which a copied reference names.
  const shownTranslation = isTranslationLoaded(translation) ? translation : 'nkjv';
  const shownName = shownTranslation === 'orig' ? tongueAt({ bookId: book.id, chapter: chapter.num }) : translationLabel(shownTranslation), cited = citedLabel(shownName);
  // Another Bible's words on the page, by whatever way: the verse he is at stays. The lengths differ, older Safaris
  // keep no line, and with the player the room at the foot goes too.
  const shownBefore = React.useRef(shownTranslation), putLine = React.useRef(/** @type {(() => void) | null} */ (null));
  if (shownBefore.current !== shownTranslation) { shownBefore.current = shownTranslation; if (!inert) putLine.current = holdReadersLine(); }
  React.useLayoutEffect(() => { const put = putLine.current; putLine.current = null; if (put) put(); }, [shownTranslation]);
  const [highlightedVerses, setHighlightedVerses] = React.useState([]);   // the landed verses, 4 s: where a read-along starts
  /**
   * Lines that came late: the verse a link led to stays in the middle until he moves, else the line at the top stays.
   */
  const layLines = (/** @type {() => void} */ change, /** @type {boolean} */ read) => {
    keepReadersLine(change);
    const el = !read && highlightedVerses.length && !inert && bodyRef.current ? bodyRef.current.querySelector('#v-' + highlightedVerses[0]) : null;
    if (el) scrollLandingIntoView(el, null, 'instant');
  };
  const chapterLines = useChapterLines(shownTranslation, book.id, chapter.num, !inert, layLines);
  // The Hebrew and Greek words' meanings come with the page, so a tap finds them offline too.
  React.useEffect(() => {
    if (inert || shownTranslation !== 'orig') return;
    OriginalText.load(book.id).catch(() => { /* the sheet asks again */ }).then(() => OfflineEditions.bringWords());
  }, [inert, shownTranslation, book.id]);
  // A switch of the text by a recording is said once, as the line under the title may be off the screen. Not when the
  // chapter opens already switched, not by a page beside, and not for a Bible he has just picked himself.
  const textShownBefore = React.useRef(recordingTextShown), ownBefore = React.useRef(readerTranslation);
  React.useEffect(() => {
    const picked = ownBefore.current !== readerTranslation;
    ownBefore.current = readerTranslation;
    if (textShownBefore.current === recordingTextShown) return undefined;
    if (!picked && !recordingTextShown && shownTranslation !== translation) return undefined;   // his own Bible's words are still coming: it is said once they are here
    textShownBefore.current = recordingTextShown;
    if (inert || picked) return undefined;
    const say = () => showToast({
      id: AUDIO_TOAST_ID, className: 'vot-toast', ariaLive: 'polite',
      text: recordingTextShown
        ? 'Showing the ' + translationLabel(translation) + ' text, to match the recording.'
        : 'Back to the ' + translationLabel(shownTranslation) + ' text.',
    });
    // The voice went on to the next book, or a plan's day ended: the page is turning away. Only one that stays says so.
    if (recordingTextShown || recording || (AudioPlayer.getState().status === 'idle' && !AudioPlayer.finished())) { say(); return undefined; }
    const t = setTimeout(say, 1500);
    return () => clearTimeout(t);
  }, [recordingTextShown, recording, inert, translation, shownTranslation, readerTranslation]);
  /** Where the landed verse stood when he asked for his own edition: it stays there. */
  const keepRef = React.useRef(/** @type {{ n: number, top: number } | null} */ (null));
  const readOwnEdition = () => {
    const el = visit && bodyRef.current ? /** @type {HTMLElement | null} */ (bodyRef.current.querySelector('#v-' + visit.verse)) : null;
    keepRef.current = el && visit ? { n: visit.verse, top: el.getBoundingClientRect().top } : null;
    setVisit(leaveVisit);
  };
  React.useLayoutEffect(() => {
    const keep = keepRef.current;
    keepRef.current = null;
    const el = keep && bodyRef.current ? /** @type {HTMLElement | null} */ (bodyRef.current.querySelector('#v-' + keep.n)) : null;
    const sc = el && el.closest('.screen-scroll');
    if (!keep || !el || !sc) return;
    const drift = el.getBoundingClientRect().top - keep.top;
    // one write, at his own tap
    if (Math.abs(drift) >= 1 && typeof sc.scrollTo === 'function') sc.scrollTo({ top: Math.max(0, sc.scrollTop + drift), behavior: /** @type {ScrollBehavior} */ ('instant') });
  }, [translation]);
  /* The visit's words can come after the landing has centred its verse: it is centred again, once. */
  const visitCentredRef = React.useRef(/** @type {any} */ (null));
  React.useLayoutEffect(() => {
    if (!visitShown || !visit || visitCentredRef.current === visit) return;
    visitCentredRef.current = visit;
    const el = bodyRef.current ? /** @type {HTMLElement | null} */ (bodyRef.current.querySelector('#v-' + visit.verse)) : null;
    if (el && typeof el.scrollIntoView === 'function') scrollLandingIntoView(el, spanOf(wordsRef.current()), 'instant');
  }, [visitShown, visit]);
  // Memoised for a reason: it is in the dependencies of the read-along's frame loop, which a new function at each
  // render would restart every second.
  const bibleKeyFn = React.useCallback(
    (_bookId, verseNum) => bibleHlKey(book.id, chapter.num, verseNum),
    [book.id, chapter.num],
  );
  // The book as its recordings name it: they have one Matthew (utils/audio-track.js recordedBookId).
  const heard = bibleAudio && bibleAudio.bookId && bibleAudio.bookId !== book.id ? { ...book, id: bibleAudio.bookId } : book;
  const unmark = React.useRef(() => {});   // takes the landing's line down (markPlace)
  /**
   * The words of a shared link (use-shared-passage-link.js), and where they stand on this page, in the Bible they are
   * of.
   */
  const sent = (surpriseAnchor && surpriseAnchor.sent) || null, wordsRef = React.useRef(/** @type {() => Range[]} */ (() => []));
  wordsRef.current = () => {
    const at = (/** @type {string} */ key) => markedBlock(/** @type {HTMLElement} */ (bodyRef.current), key), first = sent && sent.ed === shownTranslation && at(sent.key);
    return first ? sentWords(blocksTo(first, sent.endKey && at(sent.endKey)), sent) : [];
  };
  // With settings.restoredNames on, the restored titles of this chapter, if it has any.
  const restored = restoredBook(restoredNames, book.id);
  const restoredCh = restored && restored.chapters.find((c) => c.num === chapter.num) || null;
  const displayChapterTitle = restoredCh && restoredCh.title || chapter.title;
  /** Where its paragraphs begin (Settings > Reading > Verses in paragraphs). */
  const starts = paragraphs ? startsOf(chapterLines) : null;
  const isLent = (/** @type {number} */ n, code = translation) => code !== 'nkjv' && whoseWords(book.id, chapter.num, n, code) === 'nkjv';
  /** The words of YahuShua, the added ones and the notes, as the publisher has them (Settings > Reading). */
  const kinds = /** @type {string[]} */ ([redLetters && 'jesus', addedItalics && 'added', bibleNotes && 'notes'].filter(Boolean)), numbers = chapter.sections.flatMap((/** @type {any} */ s) => s.verses.map((/** @type {any} */ v) => v.n));
  const dress = useVersePrint(shownTranslation, book.id, chapter.num, kinds, kinds.length > 0 && numbers.some((/** @type {number} */ n) => isLent(n)), openNote);
  const gaps = gapsIn(book.id, chapter.num, numbers, translation);
  /** The Bible on the page, and the one beside it if he has two (TwoBibles.jsx). */
  const first = { code: translation, shown: shownTranslation, lines: chapterLines, starts, dress, gaps, beside: false };
  const second = useSecondBible({ on: !!twoBibles, saved: secondBible, own: picked, first: shownTranslation, bookId: book.id, chapter: chapter.num, verses: numbers, paragraphs: !!paragraphs, kinds, onNote: openNote, body: bodyRef });
  const linesAt = (/** @type {any} */ v, of = first, vText = translateVerse(book.id, chapter.num, v, of.code)) => linesOf(of.lines, v.n, vText, !!poemLines, !!of.starts);
  /**
   * Is a section's heading drawn? Not where the verses of Psalm 119 open with their letter themselves, nor over verses
   * none of which is there.
   */
  const headed = (/** @type {any} */ sec) => !!sec.heading && !sec.verses.every((/** @type {any} */ v) => gaps[v.n]) && !(book.id === 'psalms' && chapter.num === 119 && (linesAt(sec.verses[0]) || {}).title);
  const getSectionHeading = (si, sec) => {
    const its = restoredCh && restoredCh.sections && restoredCh.sections[si];
    return apostrophes((its && its.heading) || sec.heading);
  };
  /** Its one heading is the line under the chapter's name: not said again above verse 1 while that line stands. */
  const saidAbove = showChapterTitle && !titleFocusHidden && chapter.sections.filter(headed).length === 1 && getSectionHeading(0, chapter.sections[0]) === apostrophes(displayChapterTitle);
  React.useEffect(() => {
    if (!surpriseAnchor || surpriseAnchor.type !== "verse") return;
    const vs = surpriseAnchor.verses;
    // idea A: the edition the search found the verse in, for this visit of this chapter
    const found = surpriseAnchor.edition && !ownAgain.has(vs) ? { key: chapterKeyRef.current, ed: surpriseAnchor.edition, verse: vs[0], from: vs, over: surpriseAnchor.over } : null;
    setVisit(found);
    if (surpriseAnchor.landed) { visitCentredRef.current = found; return; }   // made before: the page opens where it was left (utils/scroll-key.js)
    setHighlightedVerses(vs);
    const verseEls = () => vs.map((n) => bodyRef.current && bodyRef.current.querySelector('#v-' + n)).filter(Boolean);   // this page's own: its neighbours have a verse 1 too
    let live = true;
    queueMicrotask(() => { if (live) unmark.current = markPlace(verseEls()); });   // two Bibles side by side are drawn in the same breath (TwoBibles.jsx useRoom), with verses of their own
    const timer = setTimeout(() => {
      const el = verseEls()[0];
      if (el) scrollLandingIntoView(el, spanOf(wordsRef.current()), scrollBehavior());
    }, 150);
    const fadeTimer = setTimeout(() => setHighlightedVerses([]), 4000);
    // The cleanup cancels the fade, so it clears the landing too: this view stays mounted, and the next chapter has the
    // same numbers.
    return () => { live = false; clearTimeout(timer); clearTimeout(fadeTimer); setHighlightedVerses([]); unmark.current(); };
  }, [surpriseAnchor]);
  // A landing belongs to its chapter, even when the anchor stays set.
  React.useEffect(() => () => { setHighlightedVerses([]); setVisit(null); unmark.current(); }, [book.id, chapter.num]);
  // The words somebody sent are lit once the Bible they were picked in is on the page.
  const lit = !!sent && !surpriseAnchor.landed && !inert && sent.ed === shownTranslation;
  React.useEffect(() => (lit && bodyRef.current ? keepLanding(() => wordsRef.current(), bodyRef.current) : undefined), [lit, sent, chapterKey]);
  /* A tap on one heading hides them all, and the button that brings them back is at the top, out of sight: so the tap
     says what it did and offers it back. */
  const hideHeadings = () => {
    if (!setHeadingsFocusHidden) return;
    setHeadingsFocusHidden(true);
    showUndoToast('vot-toast-headings', 'Section headings hidden', () => setHeadingsFocusHidden(false));
  };

  /* The chapter's name in a band under the bar once its head has scrolled away (MiniTitleBand). */
  const heroRef = React.useRef(null);
  const pick = useChapterPicker({ name: chapterName(book.title, chapter.num), bookId: book.id, chapter: chapter.num, onPick: onPickChapter, onBook: onIndex });
  const miniTitle = (
    <MiniTitleBand heroRef={heroRef} pageKey={chapterKey} title={chapterName(book.title, chapter.num)} onOpen={pick.open} ends={second && [translationLabel(shownTranslation), translationLabel(second.code)]} />
  );

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);

  return (
    <ScreenLayout
      /* What is on the screen: a change makes useReadTracker and the auto-scroll measure anew. Translation and restored
         names change the words under the same keys, so they are in it. */
      placeKey={(book && book.id) + '-' + (chapter && chapter.num) + '-' + (translation || 'nkjv') + (restoredNames ? '-r' : '') + (starts ? '-p' : '') + (second ? '-' + second.shown : '')}
      navChildren={LibraryNav({
        // The ‹ leads to what opened this page (screen-routes _navBack), else up to the book. onIndex, not onBack: that
        // is the pill's.
        onBack: navBack ? navBack.onBack : onIndex, backLabel: navBack ? navBack.label : indexLabel || book.title,
        arrows: pageArrows(ends),
        reading: true,
        chapterBookmark: (book && chapter) ? { hlKey: 'bible:' + book.id + ':' + chapter.num, label: chapterName(book.title || book.id, chapter.num) } : null,
        onSettings, onHistory, onSearch, theme, onThemeChange,
      })}
    >
      {(() => {
        // in the "Back to" band, under the pill
        const visitRow = visitShown ? (
          <div className="visit-ed-row">
            <span className="visit-ed-note">Shown in {translationLabel(visitEdition)}, {sent ? 'as it was shared' : 'as you searched'}</span>
            <button type="button" className="ui-link visit-ed-btn" onClick={readOwnEdition}>Read in {translationLabel(readerTranslation)}</button>
          </div>
        ) : null;
        // the mini title hangs from the "Back to" band, or from an anchor without height when there is none
        if (!backHint) {
          if (visitRow) return <div className="back-hint-row visit-ed-solo">{visitRow}{miniTitle}</div>;
          return miniTitle ? <div className="mini-title-anchor">{miniTitle}</div> : null;
        }
        return <BackHintPill backHint={backHint} onClick={onTapThroughBack}>{visitRow}{miniTitle}</BackHintPill>;
      })()}
      {/* Plain black, no amber banner (Corbin 2026-11-01), like every reading page. */}
      <header className="hero" ref={heroRef}>
        <div className="hero-content">
          {/* The chapter's headings are the italic line under its name; a tap hides it, and the book's subtitle stands in. */}
          {/* Which Bible the words are in, only its letters. Paper names it as a copy does, without the R. */}
          <HeroPlace className="is-bible" col="The Bible" pos={<>{cited}{shownName !== cited && <span className="off-paper">{shownName.slice(cited.length)}</span>}</>} />
          {/* No translation picker up here (the owner's choice): the recording's edition says itself, with one tap back. The others are in the ⋯
menu. */}
          {recordingTextShown && (
            <div className="hero-audio-row">
              <div className="hero-audio-text" role="status">{translationLabel(translation)} text, to match the recording</div>
              <button type="button" className="ui-link hero-audio-own" onClick={inert ? undefined : pickOwn}>Read in {translationLabel(readerTranslation)}</button>
            </div>
          )}
          {!recordingTextShown && elseWhere(asked, book.id) && <div className="hero-audio-row"><div className="hero-audio-text">{elseWhere(asked, book.id, shownTranslation)}</div></div>}
          <h1 className="hero-title">{pick.title}</h1>
          <HeroHeadings text={showChapterTitle && displayChapterTitle} line={(restored && restored.subtitle) || book.subtitle} hidden={titleFocusHidden} setHidden={setTitleFocusHidden} what="the chapter title" />
          {/* Starts the book at THIS chapter and goes on to its end: one track a chapter. A page beside keeps it, to look the same. */}
          {/* a chapter has no song pill (the owner's choice) */}
          {bibleAudio && AudioPlayer.hasAudio(bibleAudio.volKey, heard.id) && (
            <div className="rd-hero-row">
              <HeroListen {...bibleHero(bibleAudio, heard, chapter.num)} />
            </div>
          )}
          {/* The same chapter with the Study Bible's notes. */}
          {onStudyNotes && (
            <button type="button" className="hero-study-link" onClick={onStudyNotes}>Read with study notes<UiIcon name="chev" size="sm" className="ui-inline-chev" /></button>
          )}
        </div>
      </header>
      <div className="page-wrapper">
        {/* data-copy-key: words copied outside a verse still name the chapter and the translation (utils/passage-copy.js) */}
        <div className="chapter-body" ref={bodyRef} data-copy-key={'bible:' + book.id + ':' + chapter.num} data-translation={shownTranslation}>
          {showSectionHeadings && headingsFocusHidden && !saidAbove && chapter.sections.some(headed) && (
            <Restore className=" headings-restore" what="the section headings" show={() => setHeadingsFocusHidden && setHeadingsFocusHidden(false)} />
          )}

          {(() => {
            const headingsVisible = showSectionHeadings && !headingsFocusHidden;
            /** The verses as one of the Bibles on the page has them. */
            const versesOf = (/** @type {typeof first} */ of) => (/** @type {any} */ v, /** @type {number} */ vi) => {
              // A verse the edition doesn't have: its number and why, a run of them in one line. Not Scripture, so
              // nothing to mark or copy. It counts as a verse without words (use-read-tracker.js), so a chapter has as
              // many in every edition.
              const gap = of.gaps[v.n];
              if (gap) return gap.from < v.n ? null : (
                <span key={vi} className="verse is-gap">
                  <span className="verse-num">{gapSpan(gap)}{' '}</span>
                  {of.beside ? null : Array.from({ length: gap.to - v.n + 1 }, (_, i) => <span key={i} id={'v-' + (v.n + i)} data-read-seg={v.n + i} />)}
                  {gap.words}
                </span>
              );
              const vHlKey = bibleHlKey(book.id, chapter.num, v.n);
              const vText = translateVerse(book.id, chapter.num, v, of.code);
              // The language of the verse, once its text is here; until then it is the English NKJV.
              const lent = isLent(v.n, of.code);
              const verseLang = translationLang(lent ? 'nkjv' : of.shown, vText);
              const own = linesAt(v, of, vText), inside = !lent && of.starts && of.starts.get(v.n), lines = inside ? partedAt(own, inside.inside, vText) : own;
              const verse = (
                <span key={vi} id={of.beside ? undefined : `v-${v.n}`} lang={verseLang} dir={verseLang === 'he' ? 'rtl' : undefined} tabIndex={verseLang === 'he' || verseLang === 'el' ? 0 : undefined} className={'verse' + (lent ? ' is-lent' : '') + (lines ? ' verse-lines' + (lines.gap ? ' is-stanza' : '') + (lines.run ? ' is-run' : '') + (lines.on ? ' runs-on' : '') + (lines.title ? ' has-title' : '') : '')}>
                  {/* The space ends the number's word, or a long-press on the first word would take the number too; white-space: pre (app.css) keeps it at
the end of its box. */}
                  <span className={'verse-num' + numHeld(vText)}>{v.n}{' '}</span>
                  <HighlightableText text={vText} hlKey={vHlKey} edition={of.shown} beside={of.beside} lines={of.dress(linesKept(lines, vText), v.n, vText, lent)} />
                  {of.beside ? null : <LinkIcon hlKey={vHlKey} onClick={onLinkOpen} />}
                  {' '}
                </span>
              );
              // A title that comes late, with its Bible, stands over the same verse: a new one would be without its
              // marks and its line.
              const psalmTitle = v.n === 1 && titleOf(of.lines);
              return v.n === 1 ? [psalmTitle && <p key="title" className="psalm-title" lang={verseLang}>{psalmTitle}</p>, verse] : verse;
            };

            /** Verses one under the other, or run together in their Bible's paragraphs. */
            const block = (/** @type {any[]} */ verses, of = first) => {
              const renderVerse = versesOf(of), starts = of.starts;
              if (!starts) return <div className="verses-block">{verses.map(renderVerse)}</div>;
              const paras = /** @type {{ n: number, line: boolean, hebrew: boolean, verses: any[] }[]} */ ([]);
              verses.forEach((v, vi) => {
                const verse = renderVerse(v, vi), { begins } = starts.get(v.n) || { begins: null };
                if (!verse) return;
                if (!paras.length || begins !== null) paras.push({ n: v.n, line: begins === 'v', hebrew: translationLang(of.shown, translateVerse(book.id, chapter.num, v, of.code)) === 'he', verses: [] });
                paras[paras.length - 1].verses.push(verse);
              });
              return (
                <div className={'verses-block in-paras' + (verseNumbers ? '' : ' no-nums')}>
                  {paras.map((p) => <div key={p.n} className={'verse-para' + (p.line ? ' is-line' : '')} dir={p.hebrew ? 'rtl' : undefined}>{p.verses}</div>)}
                </div>
              );
            };

            const also = HEADING_PASSAGES[book.id] || {};
            const heading = (/** @type {any} */ sec, /** @type {number} */ si) => (
              <>
                {headed(sec) && !saidAbove ? (
                  /* A heading, not a button, so a screen reader can go by it. A tap hides them; Settings has the way
                     without one. */
                  <div
                    className="section-heading section-heading-tappable"
                    onClick={tapToggle(hideHeadings)}
                    role="heading"
                    aria-level={2}
                  >
                    {getSectionHeading(si, sec)}
                  </div>
                ) : null}
                {headed(sec) ? <HeadingPassages refs={also[chapter.num + ':' + sec.verses[0].n]} onRef={openRef} /> : null}
              </>
            );
            // Without the headings all the chapter's verses are one block.
            const parts = headingsVisible ? chapter.sections : [{ verses: chapter.sections.flatMap((s) => s.verses) }];
            if (second) {
              /** Every row of the page, a heading's or some verses'. */
              const rows = parts.flatMap((/** @type {any} */ sec, /** @type {number} */ si) => [
                ...(headingsVisible && headed(sec) ? [{ key: 'h' + si, sec, si, verses: [], near: '' }] : []),
                ...rowsOf(sec.verses, first.starts, second.starts).map((verses, vi) => {
                  const both = [first, second], line = both.every((of) => of.starts && (of.starts.get(verses[0].n) || {}).begins === 'v'), gap = both.some((of) => (linesAt(verses[0], of) || {}).gap);
                  return { key: String(verses[0].n), sec: null, si, verses, near: (gap ? ' is-stanza' : line ? ' is-line' : '') + (!vi && headingsVisible && headed(sec) ? ' is-under' : '') };   // under a heading, which only the first column has
                }),
              ]);
              const cell = (/** @type {number} */ i) => ({ gridRow: i + 2 });
              return (
                <div className="two-bibles" onPointerDownCapture={pressedIn}>
                  <div className="two-col">
                    <BibleHead code={shownTranslation} value={picked} other={second.code} />
                    {rows.map((r, i) => (r.sec ? <div key={r.key} className="two-cell is-heading" style={cell(i)}>{heading(r.sec, r.si)}</div>
                      : <div key={r.key} className={'two-cell' + r.near} style={cell(i)}>{block(r.verses)}</div>))}
                  </div>
                  <div className="two-col is-beside" data-copy-key={'bible:' + book.id + ':' + chapter.num} data-translation={second.shown || undefined}>
                    <BibleHead code={second.code} value={second.code} other={shownTranslation} second />
                    {second.shown ? rows.map((r, i) => (r.sec ? null : <div key={r.key} className={'two-cell' + r.near} style={cell(i)}>{block(r.verses, second)}</div>))
                      : <p className="two-wait" role="status" style={cell(0)}>{second.wait}</p>}
                  </div>
                </div>
              );
            }
            if (!headingsVisible) return block(parts[0].verses);
            return chapter.sections.map((sec, si) => (
              <div key={si} className="section-block">
                {heading(sec, si)}
                {block(sec.verses)}
              </div>
            ));
          })()}
          {/* The end of the verses, before the gap and the nav. */}
          <div className="reading-end" />
          <div className="reading-end-gap" aria-hidden="true" />
          <JournalHere {...journal} alone />
          <EndNav><ChapterLetters key={book.id + chapter.num} bookId={book.id} chapter={chapter.num} label={chapterName(book.title, chapter.num)} /></EndNav>
        </div>
      </div>
      {/* Find in this chapter, over its verses only, on the page being read. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={book.id + ':' + chapter.num} mainRef={bodyRef} noun="chapter" keyPrefix={'bible:' + book.id + ':' + chapter.num + ':'} />}
      <JournalHereMenu {...journal} />
      {/* Only on the page being read: there is ONE ::highlight(vot-reading). */}
      {!inert && bibleAudio && (
        <ReadAlongHighlight
          volKey={bibleAudio.volKey}
          letterId={heard.id}
          chapter={chapter.num}
          mainRef={bodyRef}
          onListen={AudioPlayer.hasAudio(bibleAudio.volKey, heard.id) ? () => AudioPlayer.playBibleBook({ volKey: bibleAudio.volKey, bookId: heard.id, label: bibleAudio.label, chapterNum: chapter.num }) : null}
          hlKeyFn={bibleKeyFn}
          readAlongOn={readAlongOn}
          readAlongFollow={readAlongFollow}
          seekTo={highlightedVerses.length && highlightedVerses.length < chapter.sections.flatMap((s) => s.verses).length ? bibleKeyFn(book.id, highlightedVerses[0]) : null /* a whole chapter names no place in it */}
          textKey={shownTranslation + ':' + textTick}
        />
      )}
      {pick.sheet}
      {!inert && <NoteCard id="bible-note" item={note} lookup={lookupVersesFromBooks} onClose={() => setNote(null)} onGoToRef={goToRef} />}
    </ScreenLayout>
  );
}
