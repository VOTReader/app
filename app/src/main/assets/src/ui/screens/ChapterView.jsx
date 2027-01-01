import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { ListLink } from '../components/UiParts.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { HeroListen, bibleHero } from '../components/AudioPlayButton.jsx';
import { ReadAlongHighlight } from '../components/ReadAlongHighlight.jsx';
import { FindInUnit } from '../components/FindInUnit.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { scrollLandingIntoView, markPlace, landingRange } from '../../utils/landing-mark.js';
import { getEchoesForVerse, getNotesForVerse } from '../../utils/scripture-parse.js';
import { studyHlKey } from '../../utils/hl-keys.js';
import { markedBlock, markedWordsDrawn } from '../../renderer/mark-keys.js';
import { studyLinkEndpoint } from '../../utils/study-links.js';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand } from '../components/MiniTitleBand.jsx';
import { NoteCard } from '../components/NoteCard.jsx';
import { STUDY_TEXT } from '../../utils/note-view.js';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { VerseNotesMark, noteKeys, notesOnVerse, useOpenVerseNotes } from '../components/VerseNotes.jsx';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { useChapterPicker } from '../components/ChapterPicker.jsx';
import { HeroHeadings } from '../components/Headings.jsx';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';

export function ChapterView(props) {
  const { book, chapter, mode, showStudy, showEchoes, showChapterTitle, titleFocusHidden, setTitleFocusHidden, onIndex, onPickChapter = null, onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor, onMarkRead, readTrackKey, markAsReadEnabled, onVotLetterClick, onLinkOpen, backHint, onTapThroughBack, heroExtra = null, navBack = null, onNavigateToLink, onWriteInJournal, bibleAudio = null, readAlongOn = true, readAlongFollow = true } = props;
  // Beside the page being read (or drawn for a tab's picture) it shows everything and does nothing (ui/pager/page-context.js).
  const inert = !usePageActive();
  const ends = usePageEnds();
  const bodyRef = React.useRef(null);
  /* "Book · Chapter N" is what the narrator says before verse 1: the read-along's lead-in. */
  /* The passage open from the study's notes (NoteCard.jsx). */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  /* A passage of Matthew itself stands in the words of this book, and says so. */
  const openCite = (/** @type {{ cite: string }} */ { cite }) => setNote({ ref: MATTHEW_NKJV[cite] && /^Matthew [^;]*$/.test(cite) ? cite + ' ' + STUDY_TEXT : cite });
  useNoteReopen(book.id + '-' + chapter.num, inert, setNote);
  /* A reference opened from a note's commentary ("(Matthew 11:14)") need not be among the study's own passages. */
  const lookupVerse = (/** @type {string} */ ref) => MATTHEW_NKJV[ref.replace(' ' + STUDY_TEXT, '')] || (typeof lookupVersesFromBooks === 'function' ? lookupVersesFromBooks(ref) : null) || null;
  const [highlightedVerses, setHighlightedVerses] = React.useState([]);   // the landed verses, 4 s: where a read-along starts
  const unmark = React.useRef(() => {});   // takes the landing's line down (markPlace)
  /* "At the end": the verses whose notes are open under them (VerseNotes.jsx). */
  const [openNotes, toggleNotes] = useOpenVerseNotes(book.id + '-' + chapter.num, !inert && surpriseAnchor && surpriseAnchor.note && !surpriseAnchor.landed ? surpriseAnchor.verses[0] : 0);
  /* The other view of the notes, or a verse's notes just opened, are words drawn after the page was. */
  const notesDrawn = [mode, showStudy, openNotes].join();
  const notesWere = React.useRef(notesDrawn);
  React.useEffect(() => {
    if (!inert && notesWere.current !== notesDrawn) markedWordsDrawn();
    notesWere.current = notesDrawn;
  }, [inert, notesDrawn]);
  /* From the book it is given, never a literal "Matthew". Without a title the book's half is left out. */
  const bookLabel = (book && book.title) || '';
  const chapterRef = (n) => bookLabel ? `${bookLabel} ${n}` : `Chapter ${n}`;
  const journal = { card: { type: 'chapter-card', bookId: book.id, chapter: chapter.num, isStudy: true }, from: { sourceLetterTitle: chapterRef(chapter.num), sourceVolumeLabel: 'Study Bible' }, onNavigateToLink, onWriteInJournal };
  // A passage opened from its card: navigateToLink owns the verse's flash, the "Back to …" pill and Android Back.
  const goToScriptureRef = onNavigateToLink ? (endpoint) => {
    setNote(null);
    // a passage of Matthew was read in this book's words: it opens here, not in the Bible's
    onNavigateToLink(endpoint.bookId === 'matthew-plain' ? { ...endpoint, bookId: 'matthew' } : endpoint, {
      sourceLetterTitle: chapterRef(chapter.num),
      sourceVolumeLabel: 'Study Bible',
      sourceNote: note,
    });
  } : null;
  // A study a note names opens the same way. The note's words are drawn once (StaticSubtree), so they hold this one function.
  const goRef = React.useRef(goToScriptureRef);
  goRef.current = goToScriptureRef;
  const openStudy = React.useCallback((/** @type {any} */ at) => { if (goRef.current) goRef.current(at); }, []);

  React.useEffect(() => {
    if (!surpriseAnchor || surpriseAnchor.landed || surpriseAnchor.type !== "verse") return;
    const vs = surpriseAnchor.verses;
    setHighlightedVerses(vs);
    const verseEls = () => vs.map((n) => bodyRef.current && bodyRef.current.querySelector('#v-' + n)).filter(Boolean);   // this page's own: its neighbours have a verse 1 too
    unmark.current = markPlace(verseEls());
    // A mark on a verse's note, opened from Yours: the note is the place (use-dom-annotation-sync goes there).
    const mark = window.navHandoff && window.navHandoff.peek('pendingScrollHlKey');
    const toNote = !!mark && /-[sv]\d+$/.test(mark) && !!bodyRef.current && !!markedBlock(bodyRef.current, mark);
    const timer = setTimeout(() => {
      // A note that search found (use-search.js): its own words, under the verse or where they stand "In the text".
      const words = landingRange(bodyRef.current, surpriseAnchor.note);
      const el = words ? words.startContainer.parentElement : !toNote && verseEls()[0];
      if (words) { unmark.current(); unmark.current = markPlace([el]); }
      if (el) scrollLandingIntoView(el, words, scrollBehavior());
    }, 150);
    const fadeTimer = setTimeout(() => setHighlightedVerses([]), 4000);
    // It cancels the fade, so it clears the landing too: this instance is used again for the next chapter, where the
    // same numbers would light up and the read-along go to them. (BibleChapterView has the same pair.)
    return () => { clearTimeout(timer); clearTimeout(fadeTimer); setHighlightedVerses([]); unmark.current(); };
  }, [surpriseAnchor]);
  // v01-02: a landing belongs to the chapter it landed in, even on a way of moving
  // that leaves the anchor set.
  React.useEffect(() => () => { setHighlightedVerses([]); unmark.current(); }, [book.id, chapter.num]);
  const verses = chapter.verses || [];
  const atEnd = mode === 'pdf';

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);
  const hasLinks = chapter.links && chapter.links.length > 0;
  const keysOf = (/** @type {any} */ note) => noteKeys(chapter, studyHlKey(book.id + '-' + chapter.num, ''), note);
  // The read-along's effects depend on this function: a new one at each render would run all four again.
  const studyKeyFn = React.useCallback(
    (bookId, n) => studyHlKey(bookId + '-' + chapter.num, n),
    [chapter.num],
  );

  /* The chapter names itself in the bar once its hero has scrolled away (MiniTitleBand). */
  const heroRef = React.useRef(null);
  const heroPlace = bookLabel ? bookLabel + ' Study Bible' : 'Study Bible';
  const heroName = (bookLabel || book.title || '') + ' ' + chapter.num;
  const pick = useChapterPicker({ name: heroName, bookId: book.id, chapter: chapter.num, onPick: onPickChapter, onBook: onIndex });
  const miniTitle = (
    <MiniTitleBand heroRef={heroRef} pageKey={(book && book.id) + ':' + chapter.num} eyebrow={heroPlace} title={heroName} onOpen={pick.open} />
  );

  return (
    <ScreenLayout
      placeKey={(book && book.id) + '-' + (chapter && chapter.num)}
      navChildren={LibraryNav({
        // onIndex, not onBack: that one is the pill in the page. navBack: back to the results or the page that opened
        // this one, else the book.
        onBack: navBack ? navBack.onBack : onIndex, backLabel: navBack ? navBack.label : book.title,
        arrows: pageArrows(ends),
        reading: true,
        // by book.id, as the verses' keys below
        chapterBookmark: (book && chapter) ? { hlKey: 'study:' + book.id + '-' + chapter.num, label: chapterRef(chapter.num) + ' (Study)' } : null,
        onSettings, onHistory, onSearch, theme, onThemeChange,
      })}
    >
      {backHint
        ? <BackHintPill backHint={backHint} onClick={onTapThroughBack}>{miniTitle}</BackHintPill>
        : <div className="mini-title-anchor">{miniTitle}</div>}
      {/* Plain black, no amber banner (Corbin 2026-11-01), like every reading page. */}
      <header className="hero" ref={heroRef}>
        <div className="hero-content">
          {/* The title is the chapter's own, and the line above names the study edition, so it never reads as the plain Matthew. */}
          {/* The place, the title, the chapter's summary under it (a tap hides it), then Listen and the study notes' switch. */}
          <HeroPlace>{heroPlace}</HeroPlace>
          <h1 className="hero-title">{pick.title}</h1>
          <HeroHeadings text={showChapterTitle && chapter.title} line={book.subtitle} hidden={titleFocusHidden} setHidden={setTitleFocusHidden} what="summary" />
          {/* The player's "Open" can lead here, so it can be started here: the same call as BibleChapterView's. None when Bible audio is off or the
edition lacks the book. */}
          {bibleAudio && AudioPlayer.hasAudio(bibleAudio.volKey, book.id) && (
            <HeroListen {...bibleHero(bibleAudio, book, chapter.num)} />
          )}
          {heroExtra}
        </div>
      </header>

      <div className="page-wrapper">
        {/* data-copy-key: words copied here outside a verse block still name the chapter (utils/passage-copy.js). */}
        <div className="chapter-body" ref={bodyRef} data-copy-key={'study:' + book.id + '-' + chapter.num}>
          {/* One drawing of a verse. Notes "At the end" (mode "pdf"): it ends in a mark that opens them, and all stand after the chapter. "In the
text": they stand under it, and the other verses a note belongs to end in the way up to it. */}
          <div className="verses-block">
            {verses.map((v, vi) => {
              const vHlKey = studyHlKey(book.id + '-' + chapter.num, v.n);
              const here = showStudy ? (atEnd ? notesOnVerse : getNotesForVerse)(chapter, v.n) : { scriptures: [], votNotes: [] };
              const count = here.scriptures.length + here.votNotes.length;
              const notesOpen = count > 0 && (!atEnd || openNotes.includes(v.n));
              const echoes = showStudy && showEchoes && !atEnd && getEchoesForVerse(chapter, v.n);
              return (
                <React.Fragment key={vi}>
                  <span id={`v-${v.n}`} className="verse">
                    {/* The space ends the number's word (rs1), as in BibleChapterView. */}
                    <span className="verse-num">{v.n}{' '}</span>
                    <HighlightableText text={v.text} hlKey={vHlKey} />
                    {atEnd && count > 0 && <VerseNotesMark verse={v.n} count={count} open={notesOpen} onToggle={() => toggleNotes(v.n)} />}
                    <LinkIcon hlKey={vHlKey} onClick={onLinkOpen} />
                    {' '}
                  </span>
                  {notesOpen && <InlineNotes scriptures={here.scriptures} votNotes={here.votNotes} onScriptureClick={openCite} onVotLetterClick={onVotLetterClick} onStudyOpen={onNavigateToLink ? openStudy : null} hlKeyBase={vHlKey} keysOf={keysOf} />}
                  {echoes && <InlineEcho {...echoes} />}
                </React.Fragment>
              );
            })}
          </div>
          {atEnd && showStudy && (
            <StudyPanels
              scriptures={chapter.scriptures || []}
              votNotes={chapter.votNotes || []}
              onScriptureClick={openCite}
              onVotLetterClick={onVotLetterClick}
              onStudyOpen={onNavigateToLink ? openStudy : null}
              hlKeyBase={studyHlKey(book.id + '-' + chapter.num, 'panel')}
              keysOf={keysOf}
            />
          )}

          {/* Reading-end sentinel: end of verses/body, before Further Study links,
              ornament, and nav cards. */}
          <div className="reading-end" />

          {showStudy && hasLinks && (
            <div className="study-panel-group study-further">
              <div className="study-panel-group-title ui-label">Further study</div>
              <div className="study-links ui-group">
                {/* A page the app has opens here, with the way back; any other on the web (utils/study-links.js). A row of the last page names its study. */}
                {chapter.links.map((link, i) => {
                  const at = goToScriptureRef ? link.study ? { screen: 'bible-study-index', studyId: link.study } : studyLinkEndpoint(link.url) : null;
                  return <ListLink key={i} title={link.label} href={link.url} onClick={at ? () => goToScriptureRef(at) : undefined} className="study-link" />;
                })}
              </div>
            </div>
          )}

          <JournalHere {...journal} alone />
          <EndNav />
        </div>
      </div>

      {/* Find in this chapter (idea 160): the ⋯ menu's field and the find pill, over the chapter's own blocks. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={book.id + '-' + chapter.num} mainRef={bodyRef} noun="chapter" keyPrefix={'study:' + book.id + '-' + chapter.num + ':'} />}
      <JournalHereMenu {...journal} />
      {/* Only on the page being read (!inert): two would fight over ::highlight(vot-reading). With its OWN key function: this screen's verses
are 'study:matthew-1:1', and the Bible's keys would paint nothing. Whether timings belong to the recording playing is settled inside,
by the track's key. */}
      {!inert && bibleAudio && (
        <ReadAlongHighlight
          volKey={bibleAudio.volKey}
          letterId={book.id}
          chapter={chapter.num}
          mainRef={bodyRef}
          onListen={AudioPlayer.hasAudio(bibleAudio.volKey, book.id) ? () => AudioPlayer.playBibleBook({ volKey: bibleAudio.volKey, bookId: book.id, label: bibleAudio.label, chapterNum: chapter.num }) : null}
          hlKeyFn={studyKeyFn}
          readAlongOn={readAlongOn}
          readAlongFollow={readAlongFollow}
          seekTo={highlightedVerses.length && highlightedVerses.length < verses.length ? studyHlKey(book.id + '-' + chapter.num, highlightedVerses[0]) : null /* a whole chapter names no place in it */}
        />
      )}
      {/* The card floats on <body>, so a page beside the one being read would put a second one there. */}
      {!inert && <NoteCard id="study-note" item={note} lookup={lookupVerse} onClose={() => setNote(null)} onGoToRef={goToScriptureRef} />}
      {pick.sheet}
    </ScreenLayout>
  );
}
