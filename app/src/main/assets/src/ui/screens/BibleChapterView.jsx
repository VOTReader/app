/* ═══════════════════════════════════════════════════════════════════════
   BibleChapterView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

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
import { linesBeside, linesKept, linesOf, partedAt, startsOf, titleOf, useChapterLines, wantLines } from '../components/VerseLines.jsx';
import { keepReadersLine, holdReadersLine } from '../../utils/keep-line.js';
import { HeroHeadings, Restore } from '../components/Headings.jsx';
import { apostrophes, restoredBook } from '../../utils/chapter-heading.js';
import { chapterName } from '../../utils/chapter-name.js';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';

/** FIXC: the loaded recording (book:edition) over which the reader picked his own translation here; '' for none. */
let pickedOver = '';
/** The landings, by their verses (the same list when a chapter is drawn anew), whose found edition he left for his own. */
const ownAgain = new WeakSet();
/** He leaves the visit for his own edition. @param {{ from: number[] } | null} visit */
const leaveVisit = (visit) => { if (visit) ownAgain.add(visit.from); return null; };

export function BibleChapterView(props) {
  const { book, chapter, onIndex, indexLabel = '', onPickChapter = null, onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor, onMarkRead, readTrackKey, markAsReadEnabled, translation: picked = 'nkjv', restoredNames, showChapterTitle, showSectionHeadings, poemLines = false, paragraphs = false, verseNumbers = true, titleFocusHidden, setTitleFocusHidden, headingsFocusHidden, setHeadingsFocusHidden, onLinkOpen, backHint, onTapThroughBack, navBack = null, bibleAudio = null, readAlongOn = true, readAlongFollow = true, onStudyNotes = null, onNavigateToLink, onWriteInJournal } = props;
  const journal = { card: { type: 'chapter-card', bookId: book.id, chapter: chapter.num }, from: { sourceLetterTitle: chapterName(book.title, chapter.num) }, onNavigateToLink, onWriteInJournal };
  // The Septuagint has no New Testament: that is the Bible he read before, wholly, and one line says so.
  const readerTranslation = bibleFor(picked, book.id);
  // Beside the page being read (or drawn for a tab's picture) it shows everything and does nothing (ui/pager/page-context.js).
  const inert = !usePageActive();
  const ends = usePageEnds();
  const bodyRef = React.useRef(null);
  // The words on screen match the voice (critique 2026-10-05 #6): while this
  // book's recording is loaded, the chapter shows the recording's translation
  // (utils/audio-text-edition.js). The snapshot is a string, so the clock's
  // ticks do not re-render the chapter; only a change of recording does.
  const recording = React.useSyncExternalStore(React.useCallback((cb) => AudioPlayer.subscribe(cb), []), () => recordingTranslationFor(AudioPlayer, book.id));
  // FIXC: a translation the reader picks here (the ⋯ menu's "Bible translation", which says so with
  // vot:translation-pick) is shown at once, though this book's recording is loaded or a search showed the KJV: the
  // pick did nothing while either held the page. It holds while that recording stays loaded, from chapter to chapter.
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
  /* THE KJV FOR THIS VISIT. A verse its KJV wording found opens in the
     KJV (the search anchor's `edition`) under one row beneath "‹ Back to results": "Shown in KJV, as you searched"
     and "Read in <the reader's edition>". The visit is this chapter, this time: the row's button, another chapter or
     the next landing read the reader's own again, and the saved edition is never touched. A loaded recording wins
     (the words follow the voice), and a swipe peek never takes it. */
  const chapterKey = book.id + ':' + chapter.num;
  const chapterKeyRef = React.useRef(chapterKey);
  chapterKeyRef.current = chapterKey;
  const asked = !inert && !matchingRecording && visit && visit.key === chapterKey && (visit.over || picked) === picked ? visit.ed : picked;   // over: another Bible picked since, in Settings too, is shown
  const visitEdition = asked !== picked && bibleFor(asked, book.id) !== readerTranslation ? bibleFor(asked, book.id) : null;
  // (its words not here yet, or not to be had: his own Bible stands)
  const wanted = visitEdition || recordingEdition, visitShown = !!visitEdition && isTranslationLoaded(visitEdition);
  const translation = visitShown ? wanted : recordingEdition;
  const altShown = wanted !== picked;
  // An alt edition is a lazy script; translateVerse answers NKJV until it lands,
  // so its arrival is a render input here (App's own tick follows only Settings).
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
  // W25: name the recording's edition only once its text is on the page; a
  // download in flight (or one that failed) still reads NKJV.
  const recordingTextShown = matchingRecording && isTranslationLoaded(translation);
  // rs1: the edition whose words are on the page, which a copied reference names (utils/passage-copy.js).
  const shownTranslation = isTranslationLoaded(translation) ? translation : 'nkjv';
  const shownName = shownTranslation === 'orig' ? tongueAt({ bookId: book.id, chapter: chapter.num }) : translationLabel(shownTranslation), cited = citedLabel(shownName);
  // Another Bible's words on the page, picked, a recording's, or his own again once the player closed: the verse he is at stays.
  // The Hebrew is half as long as the English, older Safaris keep no line, and with the player the room at the page's foot goes too.
  const shownBefore = React.useRef(shownTranslation), putLine = React.useRef(/** @type {(() => void) | null} */ (null));
  if (shownBefore.current !== shownTranslation) { shownBefore.current = shownTranslation; if (!inert) putLine.current = holdReadersLine(); }
  React.useLayoutEffect(() => { const put = putLine.current; putLine.current = null; if (put) put(); }, [shownTranslation]);
  const [highlightedVerses, setHighlightedVerses] = React.useState([]);   // the landed verses, 4 s: where a read-along starts
  /** Lines that came late are laid: the verse a link led to stays in the middle till he moves, else the line at the top stays. */
  const layLines = (/** @type {() => void} */ change, /** @type {boolean} */ read) => {
    keepReadersLine(change);
    const el = !read && highlightedVerses.length && !inert && bodyRef.current ? bodyRef.current.querySelector('#v-' + highlightedVerses[0]) : null;
    if (el) scrollLandingIntoView(el, null, 'instant');
  };
  const chapterLines = useChapterLines(shownTranslation, book.id, chapter.num, !inert, layLines);
  // The Hebrew and Greek on the page: its words' meanings come with it, so a tap finds them there, offline too.
  React.useEffect(() => {
    if (inert || shownTranslation !== 'orig') return;
    OriginalText.load(book.id).catch(() => { /* the sheet asks again */ }).then(() => OfflineEditions.bringWords());
  }, [inert, shownTranslation, book.id]);
  // RC.12: the hero line is the only sign of the switch, and a Listen started mid-chapter has it off-screen, so each
  // switch says so once (KJV on, the reader's own edition back on Close). A chapter that opens already switched
  // leaves it to the hero line; a swipe peek never speaks. Nor does another Bible he has just picked himself: on its
  // way, the NKJV stands in for it, and he read "Back to the NKJV text." of the WEB he had asked for.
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
    // The voice went on to the next book, or a plan day's Listen ended: the page is turning away. Only one that stays says so.
    if (recordingTextShown || recording || (AudioPlayer.getState().status === 'idle' && !AudioPlayer.finished())) { say(); return undefined; }
    const t = setTimeout(say, 1500);
    return () => clearTimeout(t);
  }, [recordingTextShown, recording, inert, translation, shownTranslation, readerTranslation]);
  /** Where the landed verse stood when the reader asked for their own edition: it stays there (idea A). */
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
    // the reader's own tap, one instant write (the class of the landing's scroll): the verse holds its place
    if (Math.abs(drift) >= 1 && typeof sc.scrollTo === 'function') sc.scrollTo({ top: Math.max(0, sc.scrollTop + drift), behavior: /** @type {ScrollBehavior} */ ('instant') });
  }, [translation]);
  /* The visit's words can arrive after the landing centred its verse (a lazy KJV, search200 resume1 walk: "the way of
     the slothful" showed Proverbs 15:6-10, the KJV row and words having moved 15:19 off): when they show, the landed
     verse is centred again, once per visit. */
  const visitCentredRef = React.useRef(/** @type {any} */ (null));
  React.useLayoutEffect(() => {
    if (!visitShown || !visit || visitCentredRef.current === visit) return;
    visitCentredRef.current = visit;
    const el = bodyRef.current ? /** @type {HTMLElement | null} */ (bodyRef.current.querySelector('#v-' + visit.verse)) : null;
    if (el && typeof el.scrollIntoView === 'function') scrollLandingIntoView(el, spanOf(wordsRef.current()), 'instant');
  }, [visitShown, visit]);
  /* "Book · Chapter N" is what the narrator announces before verse 1: the
     read-along's lead-in sits there (ReadAlongHighlight, 2026-09-22). */
  // The verse-number key builder read-along paints through. useCallback is NOT
  // cosmetic here: hlKeyFn sits in the dependency array of the rAF loop, the
  // safety-net repaint and the tap-to-seek listener. LetterView and
  // WtlbEntryView pass module-level function identities, so those arrays are
  // stable; a fresh arrow per render would tear the frame loop down on every
  // whole-second clock tick.
  const bibleKeyFn = React.useCallback(
    (_bookId, verseNum) => bibleHlKey(book.id, chapter.num, verseNum),
    [book.id, chapter.num],
  );
  // The book as its recordings name it: they have one Matthew (utils/audio-track.js recordedBookId).
  const heard = bibleAudio && bibleAudio.bookId && bibleAudio.bookId !== book.id ? { ...book, id: bibleAudio.bookId } : book;
  const unmark = React.useRef(() => {});   // takes the landing's line down (markPlace)
  /** The words of a shared link (use-shared-passage-link.js), and where they stand on this page, in the Bible they are of. */
  const sent = (surpriseAnchor && surpriseAnchor.sent) || null, wordsRef = React.useRef(/** @type {() => Range[]} */ (() => []));
  wordsRef.current = () => {
    const at = (/** @type {string} */ key) => markedBlock(/** @type {HTMLElement} */ (bodyRef.current), key), first = sent && sent.ed === shownTranslation && at(sent.key);
    return first ? sentWords(blocksTo(first, sent.endKey && at(sent.endKey)), sent) : [];
  };
  // Restored-Name chrome lookup. When settings.restoredNames is on and
  // books-restored.js has an entry for this chapter, swap the chrome.
  // Fall back silently to the standard chrome otherwise.
  const restored = restoredBook(restoredNames, book.id);
  const restoredCh = restored && restored.chapters.find((c) => c.num === chapter.num) || null;
  const displayChapterTitle = restoredCh && restoredCh.title || chapter.title;
  /** Where its paragraphs begin, when the verses stand in them (Settings > Reading > Verses in paragraphs). */
  const starts = paragraphs ? startsOf(chapterLines) : null;
  const linesAt = (/** @type {any} */ v, vText = translateVerse(book.id, chapter.num, v, translation)) => linesOf(chapterLines, v.n, vText, !!poemLines, !!starts);
  const gaps = gapsIn(book.id, chapter.num, chapter.sections.flatMap((/** @type {any} */ s) => s.verses.map((/** @type {any} */ v) => v.n)), translation);
  /** Is a section's heading drawn? In eight Bibles the verses of Psalm 119 open with their letter: it stands once, theirs. Not over verses none of which is there. */
  const headed = (/** @type {any} */ sec) => !!sec.heading && !sec.verses.every((/** @type {any} */ v) => gaps[v.n]) && !(book.id === 'psalms' && chapter.num === 119 && (linesAt(sec.verses[0]) || {}).title);
  const getSectionHeading = (si, sec) => {
    const its = restoredCh && restoredCh.sections && restoredCh.sections[si];
    return apostrophes((its && its.heading) || sec.heading);
  };
  /** Its one heading is the line under its name (334 chapters, "I Will Lift Up My Eyes to the Hills"): not said again above verse 1 while that line stands. */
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
    unmark.current = markPlace(verseEls());
    const timer = setTimeout(() => {
      const el = verseEls()[0];
      if (el) scrollLandingIntoView(el, spanOf(wordsRef.current()), scrollBehavior());
    }, 150);
    const fadeTimer = setTimeout(() => setHighlightedVerses([]), 4000);
    // v01-02: the cleanup cancels the fade, so it must also clear the landing: the
    // anchor only changes with navigation, and this instance is reused (no key) for
    // the next chapter, where the same verse numbers would light up and the
    // read-along would seek to them.
    return () => { clearTimeout(timer); clearTimeout(fadeTimer); setHighlightedVerses([]); unmark.current(); };
  }, [surpriseAnchor]);
  // v01-02: a landing belongs to the chapter it landed in, even on a way of moving
  // that leaves the anchor set.
  React.useEffect(() => () => { setHighlightedVerses([]); setVisit(null); unmark.current(); }, [book.id, chapter.num]);
  // The words somebody sent are lit once the Bible they were picked in is on the page.
  const lit = !!sent && !surpriseAnchor.landed && !inert && sent.ed === shownTranslation;
  React.useEffect(() => (lit && bodyRef.current ? keepLanding(() => wordsRef.current(), bodyRef.current) : undefined), [lit, sent, chapterKey]);
  /* A tap on one heading hides every heading of the chapter, and the button that brings them back stands at its top,
     out of sight from the middle: the tap says what it did and offers it back where the reader is. */
  const hideHeadings = () => {
    if (!setHeadingsFocusHidden) return;
    setHeadingsFocusHidden(true);
    showUndoToast('vot-toast-headings', 'Section headings hidden', () => setHeadingsFocusHidden(false));
  };

  /* U04.7 / U07.3: a chapter landed on mid-way (a shared verse link, a search hit) named nothing once its hero had
     gone: the top bar shows only icons. It names itself in the band the letters have (MiniTitleBand), pinned under
     the top bar once the hero has scrolled away, in the hero's own words ("John 3": one line, without the headings of
     every part of the chapter that ran to two under it). */
  const heroRef = React.useRef(null);
  const pick = useChapterPicker({ name: chapterName(book.title, chapter.num), bookId: book.id, chapter: chapter.num, onPick: onPickChapter, onBook: onIndex });
  const miniTitle = (
    <MiniTitleBand heroRef={heroRef} pageKey={chapterKey} title={chapterName(book.title, chapter.num)} onOpen={pick.open} />
  );

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);

  return (
    <ScreenLayout
      /* placeKey is the VISIT identity: useReadTracker resets its whole
         measurement on a change, and AutoScrollControl re-measures
         words-per-line. Translation and restored-names both swap the verse
         text under identical data-hl-keys while the chapter stays mounted
         (Settings is reachable without leaving), so leaving them out left
         required dwell, coverage weights, frontier weights, and the displayed
         WPM describing the PREVIOUS translation. They are part of the
         identity of what is on screen. */
      placeKey={(book && book.id) + '-' + (chapter && chapter.num) + '-' + (translation || 'nkjv') + (restoredNames ? '-r' : '') + (starts ? '-p' : '')}
      navChildren={LibraryNav({
        // onIndex — NOT onBack. onBack is the in-content back-hint pill.
        // navBack (screen-routes _navBack): from a search hit the ‹ returns to the results in
        // one tap, from a link, a note or History to where that was; else up to the book.
        onBack: navBack ? navBack.onBack : onIndex, backLabel: navBack ? navBack.label : indexLabel || book.title,
        arrows: pageArrows(ends),
        reading: true,
        chapterBookmark: (book && chapter) ? { hlKey: 'bible:' + book.id + ':' + chapter.num, label: chapterName(book.title || book.id, chapter.num) } : null,
        onSettings, onHistory, onSearch, theme, onThemeChange,
      })}
    >
      {(() => {
        // idea A's row hangs in the "Back to" band, under the pill: the band's own hairline is the one below it
        const visitRow = visitShown ? (
          <div className="visit-ed-row">
            <span className="visit-ed-note">Shown in {translationLabel(visitEdition)}, {sent ? 'as it was shared' : 'as you searched'}</span>
            <button type="button" className="ui-link visit-ed-btn" onClick={readOwnEdition}>Read in {translationLabel(readerTranslation)}</button>
          </div>
        ) : null;
        // the mini title hangs from the "Back to" band's bottom edge, or from a zero-height anchor when there is none
        if (!backHint) {
          if (visitRow) return <div className="back-hint-row visit-ed-solo">{visitRow}{miniTitle}</div>;
          return miniTitle ? <div className="mini-title-anchor">{miniTitle}</div> : null;
        }
        return <BackHintPill backHint={backHint} onClick={onTapThroughBack}>{visitRow}{miniTitle}</BackHintPill>;
      })()}
      {/* Plain black, no amber banner (Corbin 2026-11-01), like every reading page. */}
      <header className="hero" ref={heroRef}>
        <div className="hero-content">
          {/* r-bible (W2h): "John 3" is the title; the chapter's headings are the italic line under it (tap it to
              hide it; the book's subtitle stands in). */}
          {/* Which Bible the words are in, only its letters. Paper names it as a copy does, without the R. */}
          <HeroPlace className="is-bible" col="The Bible" pos={<>{cited}{shownName !== cited && <span className="off-paper">{shownName.slice(cited.length)}</span>}</>} />
          {/* Corbin 11-16: no translation picker in a chapter's header. The recording's edition says itself here and
              offers the one tap back (as the search visit's row does); picking any other stays in the ⋯ menu. */}
          {recordingTextShown && (
            <div className="hero-audio-row">
              <div className="hero-audio-text" role="status">{translationLabel(translation)} text, to match the recording</div>
              <button type="button" className="ui-link hero-audio-own" onClick={inert ? undefined : pickOwn}>Read in {translationLabel(readerTranslation)}</button>
            </div>
          )}
          {!recordingTextShown && elseWhere(asked, book.id) && <div className="hero-audio-row"><div className="hero-audio-text">{elseWhere(asked, book.id, shownTranslation)}</div></div>}
          <h1 className="hero-title">{pick.title}</h1>
          <HeroHeadings text={showChapterTitle && displayChapterTitle} line={(restored && restored.subtitle) || book.subtitle} hidden={titleFocusHidden} setHidden={setTitleFocusHidden} what="the chapter title" />
          {/* Recorded Bible edition (comment corrected 2026-08-10): every
              shipped edition is one track per CHAPTER, so this pill starts
              the book's queue positioned at THIS chapter and auto-advance
              runs to the end of the book. (The retired whole-book shape
              reached the same chapter by SEEKING via BIBLE_AUDIO_CHAPTERS;
              playBibleBook still branches on shape for it.) Mirrors the
              letter hero pill; inert peeks keep it (same
              pointer-events:none contract). */}
          {/* Corbin 11-16: "just the listen button and music one" (a chapter has no song pill; a letter's has both). */}
          {bibleAudio && AudioPlayer.hasAudio(bibleAudio.volKey, heard.id) && (
            <div className="rd-hero-row">
              <HeroListen {...bibleHero(bibleAudio, heard, chapter.num)} />
            </div>
          )}
          {/* A02.2: plain Matthew and the Matthew Study Bible did not know about each other. The plain chapter
              opens the same chapter with its study notes (a peek keeps the line, inert, as it keeps Listen). */}
          {onStudyNotes && (
            <button type="button" className="hero-study-link" onClick={onStudyNotes}>Read with study notes<UiIcon name="chev" size="sm" className="ui-inline-chev" /></button>
          )}
        </div>
      </header>
      <div className="page-wrapper">
        {/* data-copy-key: words copied here outside a verse (a heading) still
            name the chapter and the reader's translation (utils/passage-copy.js). */}
        <div className="chapter-body" ref={bodyRef} data-copy-key={'bible:' + book.id + ':' + chapter.num} data-translation={shownTranslation}>
          {showSectionHeadings && headingsFocusHidden && !saidAbove && chapter.sections.some(headed) && (
            <Restore className=" headings-restore" what="the section headings" show={() => setHeadingsFocusHidden && setHeadingsFocusHidden(false)} />
          )}

          {(() => {
            const headingsVisible = showSectionHeadings && !headingsFocusHidden;
            const psalmTitle = titleOf(chapterLines);
            const renderVerse = (v, vi) => {
              // A verse the edition has not: its number and why, a run of them as one line. No words of Scripture, so nothing here can be marked or copied;
              // a place in it that a link led to is this line, and the reading record counts
              // it as a verse without words (use-read-tracker.js), so that a chapter has as many in every edition.
              const gap = gaps[v.n];
              if (gap) return gap.from < v.n ? null : (
                <span key={vi} className="verse is-gap">
                  <span className="verse-num">{gapSpan(gap)}{' '}</span>
                  {Array.from({ length: gap.to - v.n + 1 }, (_, i) => <span key={i} id={'v-' + (v.n + i)} data-read-seg={v.n + i} />)}
                  {gap.words}
                </span>
              );
              const vHlKey = bibleHlKey(book.id, chapter.num, v.n);
              const vText = translateVerse(book.id, chapter.num, v, translation);
              // A Spanish, Hebrew or Greek verse says so once its text is on the page (until then translateVerse
              // answers with the English NKJV).
              const lent = translation !== 'nkjv' && whoseWords(book.id, chapter.num, v.n, translation) === 'nkjv';
              const verseLang = translationLang(lent ? 'nkjv' : shownTranslation, vText);
              const own = linesAt(v, vText), inside = !lent && starts && starts.get(v.n), lines = inside ? partedAt(own, inside.inside, vText) : own;
              const verse = (
                <span key={vi} id={`v-${v.n}`} lang={verseLang} dir={verseLang === 'he' ? 'rtl' : undefined} tabIndex={verseLang === 'he' || verseLang === 'el' ? 0 : undefined} className={'verse' + (lent ? ' is-lent' : '') + (lines ? ' verse-lines' + (lines.gap ? ' is-stanza' : '') + (lines.run ? ' is-run' : '') + (lines.on ? ' runs-on' : '') + (lines.title ? ' has-title' : '') : '')}>
                  {/* The space ends the number's word (rs1): "16For" was one word, so a long-press on a verse's
                      first word took its number too. app.css keeps it from collapsing at the end of the gutter
                      box (white-space: pre), where it shows nothing. */}
                  <span className="verse-num">{v.n}{' '}</span>
                  <HighlightableText text={vText} hlKey={vHlKey} edition={shownTranslation} lines={linesKept(lines, vText)} />
                  <LinkIcon hlKey={vHlKey} onClick={onLinkOpen} />
                  {' '}
                </span>
              );
              // a title that comes late, with its Bible, stands over the same verse: a new one would be without its marks and its line
              return v.n === 1 ? [psalmTitle && <p key="title" className="psalm-title" lang={verseLang}>{psalmTitle}</p>, verse] : verse;
            };

            /** Verses one under the other, each by itself; or run together in the paragraphs their Bible has. */
            const block = (/** @type {any[]} */ verses) => {
              if (!starts) return <div className="verses-block">{verses.map(renderVerse)}</div>;
              const paras = /** @type {{ n: number, line: boolean, hebrew: boolean, verses: any[] }[]} */ ([]);
              verses.forEach((v, vi) => {
                const verse = renderVerse(v, vi), { begins } = starts.get(v.n) || { begins: null };
                if (!verse) return;
                if (!paras.length || begins !== null) paras.push({ n: v.n, line: begins === 'v', hebrew: translationLang(shownTranslation, translateVerse(book.id, chapter.num, v, translation)) === 'he', verses: [] });
                paras[paras.length - 1].verses.push(verse);
              });
              return (
                <div className={'verses-block in-paras' + (verseNumbers ? '' : ' no-nums')}>
                  {paras.map((p) => <div key={p.n} className={'verse-para' + (p.line ? ' is-line' : '')} dir={p.hebrew ? 'rtl' : undefined}>{p.verses}</div>)}
                </div>
              );
            };

            // Without the headings all the chapter's verses are one block.
            if (!headingsVisible) return block(chapter.sections.flatMap((s) => s.verses));
            return chapter.sections.map((sec, si) => (
              <div key={si} className="section-block">
                {headed(sec) && !saidAbove ? (
                  /* lw-check-6: a section title is a heading under the chapter's h1, not a button (TalkBack spoke
                     "Button, Tap to hide headings" and heading navigation skipped the chapter). A tap still hides
                     them; Settings > Reading > Section headings is the way that needs no tap. */
                  <div
                    className="section-heading section-heading-tappable"
                    onClick={tapToggle(hideHeadings)}
                    role="heading"
                    aria-level={2}
                  >
                    {getSectionHeading(si, sec)}
                  </div>
                ) : null}
                {block(sec.verses)}
              </div>
            ));
          })()}
          {/* Reading-end sentinel: end of verses, before the gap and nav. text-plain D05: no ✦ divider (Corbin 2026-11-26). */}
          <div className="reading-end" />
          <div className="reading-end-gap" aria-hidden="true" />
          <JournalHere {...journal} alone />
          <EndNav><ChapterLetters key={book.id + chapter.num} bookId={book.id} chapter={chapter.num} label={chapterName(book.title, chapter.num)} /></EndNav>
        </div>
      </div>
      {/* Find in this chapter (idea 160): the ⋯ menu's field and the find pill, over the chapter's verses only.
          Live pane only, like the read-along below. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={book.id + ':' + chapter.num} mainRef={bodyRef} noun="chapter" keyPrefix={'bible:' + book.id + ':' + chapter.num + ':'} />}
      <JournalHereMenu {...journal} />
      {/* Read-along, on the same !inert contract as LetterView: the swipe peek
          renders a REAL BibleChapterView clone, and two live mounts would fight
          over the single global ::highlight(vot-reading) registration. */}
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
    </ScreenLayout>
  );
}
