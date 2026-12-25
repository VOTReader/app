/* ═══════════════════════════════════════════════════════════════════════
   ChapterView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { ListLink } from '../components/UiParts.jsx';
import { AudioPlayer } from '../../utils/audio-player.js';
import { HeroListen, bibleHero } from '../components/AudioPlayButton.jsx';
import { ReadAlongHighlight } from '../components/ReadAlongHighlight.jsx';
import { FindInUnit } from '../components/FindInUnit.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { scrollLandingIntoView, markPlace } from '../../utils/landing-mark.js';
import { tapToggle } from '../../utils/tap-guard.js';
import { getEchoesForVerse, getNotesForVerse } from '../../utils/scripture-parse.js';
import { studyHlKey } from '../../utils/hl-keys.js';
import { studyLinkEndpoint } from '../../utils/study-links.js';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand } from '../components/MiniTitleBand.jsx';
import { NoteCard } from '../components/NoteCard.jsx';
import { STUDY_TEXT } from '../../utils/note-view.js';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { VerseNotesMark, notesOnVerse, useOpenVerseNotes } from '../components/VerseNotes.jsx';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { useChapterPicker } from '../components/ChapterPicker.jsx';
import { Headings } from '../components/Headings.jsx';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';

export function ChapterView(props) {
  const { book, chapter, mode, showStudy, showEchoes, showChapterTitle, titleFocusHidden, setTitleFocusHidden, onIndex, onPickChapter = null, onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor, onMarkRead, readTrackKey, markAsReadEnabled, onVotLetterClick, onLinkOpen, backHint, onTapThroughBack, heroExtra = null, navBack = null, onNavigateToLink, onWriteInJournal, bibleAudio = null, readAlongOn = true, readAlongFollow = true } = props;
  // Beside the page being read (or drawn for a tab's picture) it shows everything and does nothing (ui/pager/page-context.js).
  const inert = !usePageActive();
  const ends = usePageEnds();
  const bodyRef = React.useRef(null);
  /* The eyebrow ("Book · Chapter N") is what the narrator says before verse 1:
     the read-along's lead-in (ReadAlongHighlight, 2026-09-22). */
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
  const [openNotes, toggleNotes] = useOpenVerseNotes(book.id + '-' + chapter.num);
  /* C2-C [C2]: this screen said "Matthew" in five places — three of them
     unconditionally (the hero eyebrow and both bottom-nav cards) and two as a
     `book.title || 'Matthew'` fallback. It renders whatever `book` it is
     handed; naming a different book than the one on screen is the
     misattribution class the corpus audits exist to prevent. One derived
     label feeds every site, and when a book carries no title the book half is
     dropped rather than invented. */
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
    const timer = setTimeout(() => {
      const el = verseEls()[0];
      if (el) scrollLandingIntoView(el, null, scrollBehavior());
    }, 150);
    const fadeTimer = setTimeout(() => setHighlightedVerses([]), 4000);
    // v01-02: the cleanup cancels the fade, so it must also clear the landing: the
    // anchor only changes with navigation, and this instance is reused (no key) for
    // the next chapter, where the same verse numbers would light up and the
    // read-along would seek to them. (BibleChapterView carries the same pair.)
    return () => { clearTimeout(timer); clearTimeout(fadeTimer); setHighlightedVerses([]); unmark.current(); };
  }, [surpriseAnchor]);
  // v01-02: a landing belongs to the chapter it landed in, even on a way of moving
  // that leaves the anchor set.
  React.useEffect(() => () => { setHighlightedVerses([]); unmark.current(); }, [book.id, chapter.num]);
  const verses = chapter.verses || [];

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);
  const hasLinks = chapter.links && chapter.links.length > 0;
  // The verse key builder read-along paints through (sweep v025). Memoized for
  // the reason BibleChapterView gives: hlKeyFn sits in the dependency arrays of
  // ReadAlongHighlight's rAF loop, safety-net repaint, tap-to-seek and seek
  // effects, so a fresh arrow per render re-ran all four on every render.
  const studyKeyFn = React.useCallback(
    (bookId, n) => studyHlKey(bookId + '-' + chapter.num, n),
    [chapter.num],
  );

  /* intuit-fix #79: a Bible chapter names itself once its hero has scrolled away (MiniTitleBand, "John 3"); the study
     chapter has the same band, in its hero's own words: the study's name over "Matthew 3". */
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
        // onIndex — NOT onBack. onBack is the in-content back-hint pill.
        // navBack (screen-routes _navBack): back to the results, or to the page that opened this one; else up to the book.
        onBack: navBack ? navBack.onBack : onIndex, backLabel: navBack ? navBack.label : book.title,
        arrows: pageArrows(ends),
        reading: true,
        // Derive from book.id like the verse keys two blocks below — the old
        // literal 'matthew-' would silently mis-key any future non-Matthew use.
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
          {/* A02.12: the heading said "Chapter N" under an eyebrow that already said it. It is the chapter's title,
              as the Bible hero's is (tap it to hide it; the book's subtitle stands in), and the eyebrow names the
              study edition (A02.2), so it never reads as the plain Matthew. */}
          {/* r-study (W2h): place "Matthew Study Bible", title "Matthew 1", the chapter's summary in italics under it
              (tap to hide; the book's subtitle stands in), then Listen and the study-notes switch in words. */}
          <HeroPlace>{heroPlace}</HeroPlace>
          <h1 className="hero-title">{pick.title}</h1>
          {chapter.title && showChapterTitle && !titleFocusHidden ? (
            <button type="button" className="hero-title-action rd-hero-sub"
              onClick={tapToggle(() => setTitleFocusHidden && setTitleFocusHidden(true))} title="Tap to hide summary">
              <Headings text={chapter.title} />
            </button>
          ) : (book.subtitle ? <p className="rd-hero-sub">{book.subtitle}</p> : null)}
          {chapter.title && showChapterTitle && titleFocusHidden && (
            <button
              className="hero-subtitle-restore"
              onClick={tapToggle(() => setTitleFocusHidden && setTitleFocusHidden(false))}
              title="Show summary"
              aria-label="Show chapter summary"
            >+ Show summary</button>
          )}
          {/* Matthew parity (2026-08-10): the study screen is a Bible chapter
              too, and the listening desk's title jump can LAND here — a screen
              you can be sent to by the player had no way to start it. Same
              pill, same call, same book/chapter as BibleChapterView's; absent
              when Settings' Bible Audio is off or the edition lacks the book. */}
          {bibleAudio && AudioPlayer.hasAudio(bibleAudio.volKey, book.id) && (
            <HeroListen {...bibleHero(bibleAudio, book, chapter.num)} />
          )}
          {heroExtra}
        </div>
      </header>

      <div className="page-wrapper">
        {/* data-copy-key: words copied here outside a verse block still name the chapter (utils/passage-copy.js). */}
        <div className="chapter-body" ref={bodyRef} data-copy-key={'study:' + book.id + '-' + chapter.num}>
          {mode === "pdf" ? (
            /* ── "At the end": the verses, each with a mark where it has notes, and all the notes after them ── */
            <>
              <div className="verses-block">
                {verses.map((v, vi) => {
                  const vHlKey = studyHlKey(book.id + '-' + chapter.num, v.n);
                  const here = showStudy ? notesOnVerse(chapter, v.n) : null;
                  const notesOpen = !!here && here.count > 0 && openNotes.includes(v.n);
                  return (
                    <React.Fragment key={vi}>
                    <span id={`v-${v.n}`} className="verse">
                      {/* The space ends the number's word (rs1), as in BibleChapterView. */}
                      <span className="verse-num">{v.n}{' '}</span>
                      <HighlightableText text={v.text} hlKey={vHlKey} />
                      {here && here.count > 0 && <VerseNotesMark verse={v.n} count={here.count} open={notesOpen} onToggle={() => toggleNotes(v.n)} />}
                      <LinkIcon hlKey={vHlKey} onClick={onLinkOpen} />
                      <BookmarkIcon hlKey={vHlKey} />
                      {' '}
                    </span>
                    {notesOpen && <InlineNotes scriptures={here.scriptures} votNotes={here.votNotes} onScriptureClick={openCite} onVotLetterClick={onVotLetterClick} onStudyOpen={onNavigateToLink ? openStudy : null} hlKeyBase={vHlKey} />}
                    </React.Fragment>
                  );
                })}
              </div>
              {showStudy && (
                <StudyPanels
                  scriptures={chapter.scriptures || []}
                  votNotes={chapter.votNotes || []}
                  onScriptureClick={openCite}
                  onVotLetterClick={onVotLetterClick}
                  onStudyOpen={onNavigateToLink ? openStudy : null}
                  hlKeyBase={studyHlKey(book.id + '-' + chapter.num, 'panel')}
                />
              )}
            </>
          ) : (
            /* ── INLINE MODE: notes after each verse ── */
            <div className="verses-inline">
              {verses.map((v, vi) => {
                const { scriptures, votNotes } = getNotesForVerse(chapter, v.n);
                const echoes = showEchoes ? getEchoesForVerse(chapter, v.n) : { scriptures: [], votNotes: [] };
                const hasEchoes = echoes.scriptures.length > 0 || echoes.votNotes.length > 0;
                const vHlKey = studyHlKey(book.id + '-' + chapter.num, v.n);
                return (
                  <div key={vi} id={`v-${v.n}`} className="verse-row">
                    <div className="verse-line">
                      {/* The space ends the number's word (rs1), as in BibleChapterView. */}
                      <span className="verse-num">{v.n}{' '}</span>
                      <HighlightableText text={v.text} hlKey={vHlKey} />
                      <LinkIcon hlKey={vHlKey} onClick={onLinkOpen} />
                      <BookmarkIcon hlKey={vHlKey} />
                    </div>
                    {showStudy && (scriptures.length > 0 || votNotes.length > 0) && (
                      <InlineNotes scriptures={scriptures} votNotes={votNotes} onScriptureClick={openCite} onVotLetterClick={onVotLetterClick} onStudyOpen={onNavigateToLink ? openStudy : null} hlKeyBase={vHlKey} />
                    )}
                    {showStudy && hasEchoes && (
                      <InlineEcho scriptures={echoes.scriptures} votNotes={echoes.votNotes} />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Reading-end sentinel: end of verses/body, before Further Study links,
              ornament, and nav cards. */}
          <div className="reading-end" />

          {showStudy && hasLinks && (
            <div className="study-panel-group study-further">
              <div className="study-panel-group-title ui-label">Further study</div>
              <div className="study-links ui-group">
                {/* A page the app has opens here, with the way back; any other opens on the web (utils/study-links.js). A row
                    of the book's last page names its study (`study`): the site's address for it is no name of ours. */}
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
      {/* Read-along, on the same !inert contract as BibleChapterView and
          LetterView: the swipe peek renders a REAL ChapterView clone, and two
          live mounts would fight over the single global
          ::highlight(vot-reading) registration.

          ITS OWN hlKeyFn, and that is the whole of the wiring risk here. This
          screen keys verses `studyHlKey(book.id + '-' + chapter.num, n)`; a
          mount handed the Bible key fn would look up 'bible:matthew:1:1'
          against a DOM that only ever carries 'study:matthew-1:1', paint
          nothing, and read exactly like the missing timings this mount exists
          to stop looking like. BRM already ships all 28 Matthew chapters.

          Whether the timings belong to the recording playing is resolved
          inside ReadAlongHighlight, from the track's own KEY, proved against the
          manifest row that key names — NOT from the asset name, which is what
          section 12 removed because it cannot see an edition whose assets are
          Drive ids. This screen only says which book and which chapter are on
          the page. */}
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
          seekTo={highlightedVerses.length ? studyHlKey(book.id + '-' + chapter.num, highlightedVerses[0]) : null}
        />
      )}
      {/* The card floats on <body>, so a page beside the one being read would put a second one there. */}
      {!inert && <NoteCard id="study-note" item={note} lookup={lookupVerse} onClose={() => setNote(null)} onGoToRef={goToScriptureRef} />}
      {pick.sheet}
    </ScreenLayout>
  );
}
