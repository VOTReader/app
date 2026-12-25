/* ═══════════════════════════════════════════════════════════════════════
   LetterView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { answersEndpointForUrl, answersLinkForUrl, openAnswersLink } from '../../utils/answers-links.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { excerptLanding } from '../../utils/excerpt-landing.js';
import { blockReadText } from '../../utils/segment-dom-text.js';
import { LetterListenRow, LetterSongsCard, LetterWebLinks } from '../components/LetterSongs.jsx';
import { ListGroup, ListLink } from '../components/UiParts.jsx';
import { ReadAlongHighlight } from '../components/ReadAlongHighlight.jsx';
import { landingRange, scrollLandingIntoView, markLanding, clearLanding } from '../../utils/landing-mark.js';
import { FindInUnit } from '../components/FindInUnit.jsx';
import { letterHlKey, letterHlPrefix, blockId } from '../../utils/hl-keys.js';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { highlightExcerptInDom } from '../../utils/highlight.jsx';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand, stickyCover } from '../components/MiniTitleBand.jsx';
import { AnswersContentsSheet } from '../components/AnswersContents.jsx';
import { countOf } from '../../utils/download-tree.js';
import { studyTitleParts, chapterTitleParts, isFigureRow, headingRepeatsName, prefaceWord } from '../../utils/study-titles.js';
import { prophecyCardsOf, ProphecyPlace } from '../components/ProphecyGroup.jsx';
import { StudyFigure, studyFigureKind } from '../components/StudyFigure.jsx';
import { NoteCard } from '../components/NoteCard.jsx';
import { footnoteInAppLink } from '../../utils/note-links.js';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { FootnoteListSection } from '../components/FootnoteListSection.jsx';
import { useListView } from '../components/LibraryList.jsx';
import { AddendumHeadLines } from '../components/AddendumHead.jsx';
import { addendumHeadLines, closingMid } from '../../utils/closing-breaks.js';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { ReadingEndRow } from '../components/ReadingEndRow.jsx';
import { ReadingTip } from '../components/ReadingTip.jsx';

/** A letter of a collection by its id, preface included, or null. @param {string} volKey @param {string} id */
const letterOf = (volKey, id) => {
  const col = COL_BY_KEY.get(volKey);
  return col ? colLetterArr(col).find((l) => l.id === id) || (colPreface(col) || {}).id === id && colPreface(col) || null : null;
};
/** Whitespace-squashed — the search index's text domain (index-builder letterText). */
const _squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/** A block's plain text in the search index's own domain: blockReadText is the
    very function index-builder flattens a letter with (prose segments or poetry
    lines, no footnote numbers), so an excerpt cut from the index lands on the
    words it came from. Headings carry no hl-key (nothing to land on). */
const _blockText = blockReadText;
/** Related Topics rows a long list shows before 'Show all N topics'. */
const RELATED_SHOWN = 6;
/** A list caps only past this many rows: hiding one to four rows behind a tap costs more than drawing them. */
const RELATED_CAP_OVER = 10;
/** A study chapter with this many prophecies has a list of them to go by (Section Six has 30, two and a half hours of cards). */
const PROPHECY_LIST_FROM = 4;

/**
 * W44: the saved-state key of every prophecy card a letter renders: ProphecyGroup's
 * own list of cards (prophecyCardsOf, s15.6).
 * @param {{ id: string, blocks: any[] }} letter
 * @returns {string[]}
 */
export function prophecyCardKeysOf(letter) {
  /** @type {string[]} */
  const keys = [];
  letter.blocks.forEach((b, bi) => {
    if (!b || b.type !== "prophecy-group") return;
    const g = letter.id + ":" + blockId(b, bi);
    prophecyCardsOf(b).forEach((c) => keys.push(g + ":" + c.type));
  });
  return keys;
}

export function LetterView(props) {
  const { letter, volKey, onHome, onNavigate, onSearch, onSettings, onHistory, theme, onThemeChange, surpriseAnchor, onMarkRead, readTrackKey, onUnmark, isRead, markAsReadEnabled, volumeLabel, studyMode, onLetterClick, onInAppLink, onNavigateToLink, onWriteInJournal, backHint, onBack, navBack = null, prophecyCardStatesRef, saveProphecyCardStates, readAlongOn = true, readAlongFollow = true, showSongs = true } = props;
  // Beside the page being read (or drawn for a tab's picture) it shows everything and does nothing (ui/pager/page-context.js).
  const inert = !usePageActive();
  const ends = usePageEnds();
  // Hidden Manna is on no list (it is reached through the Matthew study alone), so it makes no card.
  const journal = { card: volKey === 'hm' ? null : { type: 'letter-card', volKey, letterId: letter.id }, from: { sourceLetterTitle: letter.title, sourceVolumeLabel: volumeLabel || null }, onNavigateToLink, onWriteInJournal };
  const wrappedInAppLink = onInAppLink ? (link) => onInAppLink(link, { sourceLetterTitle: letter.title, sourceVolumeLabel: volumeLabel }) : null;
  /* The one note open on this page: a footnote by its number, or a Bible reference (NoteCard.jsx). */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  const [surpriseBlockKey, setSurpriseBlockKey] = React.useState(null); // hl-key of the landing block while it flashes; ReadAlongHighlight's seekTo
  const [surpriseBlockOff, setSurpriseBlockOff] = React.useState(/** @type {number | null} */ (null)); // where in that block the landing text starts
  const [highlightExcerpt, setHighlightExcerpt] = React.useState(null);
  const [expandSignal, setExpandSignal] = React.useState(0);
  /* 11-18 (app map): the word follows what the cards are. They open from their saved state (ProphecyCard), so the word
     starts from this chapter's saved cards (Collapse while any is open, Expand when all are shut) and follows a card
     toggled by hand; before, it said Collapse all on every chapter and a return visit's first tap did nothing. */
  const cardsOpen = () => {
    const keys = prophecyCardKeysOf(letter);
    return !prophecyCardStatesRef || !keys.length || keys.some((k) => prophecyCardStatesRef.current[k] !== false);
  };
  const [allExpanded, setAllExpanded] = React.useState(cardsOpen);
  const cardsOpenRef = React.useRef(cardsOpen);
  cardsOpenRef.current = cardsOpen;
  // a card saves from inside its own state update: read the cards a tick later, outside that render
  const saveCardStates = React.useCallback(() => {
    if (saveProphecyCardStates) saveProphecyCardStates();
    Promise.resolve().then(() => setAllExpanded(cardsOpenRef.current()));
  }, [saveProphecyCardStates]);
  // Related Topics past RELATED_CAP wait behind 'Show all N topics' (3 letters of the corpus: 11, 12 and 23 rows); the
  // opened state belongs to one letter, so the next letter starts capped again.
  const [{ all: topicsAllFor }, setTopics] = useListView('topics', { all: '' });
  // POL1 (rule: nothing floats over a reader): Expand / Collapse all sits in the page, just above the first group.
  const firstProphecyGroup = letter.blocks.findIndex((b) => b.type === "prophecy-group");
  /* The chapter's prophecies, a list of them (the sheet an Answers topic has), and which one it was opened from (-1: from
     above the first). A pick closes the sheet, then brings that prophecy to the top, under what covers it. */
  const prophecies = letter.blocks.filter((b) => b.type === "prophecy-group");
  const listed = prophecies.length >= PROPHECY_LIST_FROM;
  const [listFrom, setListFrom] = React.useState(/** @type {number | null} */ (null));
  const goToProphecy = (/** @type {number} */ k) => {
    setListFrom(null);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = mainRef.current && /** @type {HTMLElement | undefined} */ (mainRef.current.querySelectorAll('.prophecy-group')[k]);
      if (!el) return;
      el.style.scrollMarginTop = (stickyCover(el) + 16) + 'px';
      el.scrollIntoView({ behavior: 'auto', block: 'start' });
    }));
  };
  // W44: an expand/collapse-all belongs to the letter it was pressed on. This view
  // stays mounted from one letter (or study chapter) to the next.
  React.useEffect(() => { setExpandSignal(0); setAllExpanded(cardsOpenRef.current()); }, [letter.id]);

  const mainRef = React.useRef(null);
  const introRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /* search200 UX B10 (1): a landing mid-letter names the letter in a band pinned under
     the top bar once this hero has scrolled away (MiniTitleBand). Its eyebrow is the
     hero's own; an inert peek draws it too (TABS2), so a peek landed mid-page shows it as the page it becomes. */
  const heroRef = React.useRef(null);
  /* A02.10: a study names its units as the Studies list does ("6 Parts · Bible Study"; a study grouped in parts
     calls its units chapters): the shim's unitWord. The footers, the hero and the band all say it. */
  const unit = studyMode ? (letter.unitWord || 'Chapter') : 'Letter';
  const position = letter.num === 0 ? (studyMode ? prefaceWord(letter.title) : "Preface") : `${unit} ${letter.num}`;
  // The band's one line cut a long study title before its position: a study names itself short there.
  const bandLabel = volumeLabel && studyMode && typeof studyShortTitle === 'function' ? studyShortTitle(volumeLabel) : volumeLabel;
  /* Studies pass 3 (hub, 2026-11-18): a study's page names itself in the three levels its contents page uses. The study
     by its short name and the chapter's own label ("Section One", "Part One") sit above; the heading is the chapter's
     name alone. Before, the eyebrow was the study's 108-character title cut with an ellipsis, and the heading said
     "Section One: ..." under an eyebrow that already said "Chapter 1". No word of the title is dropped. */
  const studyParts = studyMode && volumeLabel ? studyTitleParts(volumeLabel) : null;
  /* A one-page study (the Odds Chart) is its own only chapter, titled as the study is: the name goes above and the
     rest of the title is the heading, with no "Part 1" of one. */
  const onePage = !!studyParts && letter.title === volumeLabel && !!studyParts.tail;
  // `heading`: the website's heading has a mark its page's name cannot hold ("Who Is First?"); lists and links keep the title.
  const named = onePage ? { over: '', name: studyParts.tail }
    : studyMode ? chapterTitleParts(letter.title, studyParts ? studyParts.head : '') : { over: '', name: letter.heading || letter.title };
  const heroCol = studyMode ? bandLabel : volumeLabel;
  const heroPos = onePage ? '' : named.over || position;
  // The first block that is words (a title plate or a cover may stand before it): a heading there that only repeats
  // the hero's name is not drawn (studies pass 3).
  const firstWords = studyMode ? letter.blocks.findIndex((b) => b.type !== 'study-image' && b.type !== 'cover-image') : -1;
  const miniTitle = (
    <MiniTitleBand heroRef={heroRef} eyebrow={[bandLabel, heroPos].filter(Boolean).join(' · ')} title={named.name} pageKey={letter.id} />
  );
  /* The title is what the reader says before the body's first timed row
     (ReadAlongHighlight's lead-in, 2026-09-22). */

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);

  // Warm the stream pipe for this letter's track the moment it opens, so the
  // Listen tap is Bandcamp-instant (no-op while anything is playing, offline,
  // or in an inert peek). Store-side guards make repeats free.
  React.useEffect(() => {
    if (!inert) AudioPlayer.prewarm(volKey, letter.id);
  }, [volKey, letter.id, inert]);
  // A page left behind keeps nothing open.
  React.useEffect(() => { setNote(null); setListFrom(null); setSurpriseBlockKey(null); }, [letter.id, inert]);
  React.useEffect(() => {
    if (inert) return;   // what was handed to the next page opened is for the page being read
    const pending = window.navHandoff.peek('pendingHighlight');
    if (pending && pending.letterId === letter.id && pending.excerpt) {
      setHighlightExcerpt(pending.excerpt);
      window.navHandoff.clear('pendingHighlight');
    } else {
      setHighlightExcerpt(null);
    }
  }, [letter.id, inert]);
  useNoteReopen(letter.id, inert, setNote);

  React.useEffect(() => {
    if (!highlightExcerpt) return;
    const timer = setTimeout(() => {
      const mark = mainRef.current && mainRef.current.querySelector("mark.letter-highlight");
      if (mark) { mark.scrollIntoView({ block: "center" }); return; }
      highlightExcerptInDom(mainRef.current, highlightExcerpt);
    }, 80);
    return () => clearTimeout(timer);
  }, [highlightExcerpt]);

  React.useEffect(() => {
    if (!surpriseAnchor || surpriseAnchor.landed || surpriseAnchor.type !== "excerpt") return;
    // Made for another unit (the follower or the arrows moved on; the anchor did not): not ours.
    if (surpriseAnchor.letterId && surpriseAnchor.letterId !== letter.id) return;
    // A title named (search200 B5, the S22 look): the landing is the letter's top, where its title is. No
    // block is landed on, pulsed or sought, though the excerpt (the text's first words) would find one.
    if (surpriseAnchor.top) {
      const topTimer = setTimeout(() => {
        const sc = mainRef.current && mainRef.current.closest(".screen-scroll");
        if (sc && typeof sc.scrollTo === "function") sc.scrollTo({ top: 0, behavior: scrollBehavior() });
      }, 150);
      return () => clearTimeout(topTimer);
    }
    // The excerpt comes from the search index's flattened text (a search hit's
    // matched words, matchExcerpt). Its HEAD is what must sit inside one block:
    // it starts at the matched word and may run past the block's end, so
    // shorter heads are tried before giving up, in the index's whitespace
    // domain. (Until 2026-09-20 this looked up `#letter-block-<i>`, an id
    // nothing renders — the anchor never scrolled; blocks carry data-hl-key.)
    // (excerptLanding: head then TAIL at every length — the engine's cut can
    // open with the previous block's last words, read-along find 2026-09-22.)
    const excerpt = _squash(surpriseAnchor.text);
    const blocks = letter.blocks || [];
    const terms = surpriseAnchor.find && surpriseAnchor.find.terms;
    // A landing that names its block (Scripture Web's Open letter: the citation's own block, F1)
    // lands there, the excerpt only placing the words within it; else the excerpt finds the block.
    const para = surpriseAnchor.para;
    const inPara = Number.isInteger(para) && para >= 0 && para < blocks.length
      ? (excerpt ? excerptLanding(excerpt, [_squash(_blockText(blocks[para]))], terms) : { index: -1, off: null }) : null;
    const { index: found, off } = inPara ? { index: para, off: inPara.index === 0 ? inPara.off : null }
      : excerptLanding(excerpt, blocks.map((b) => _squash(_blockText(b))).concat((letter.sectionIntro || []).map((/** @type {any} */ b) => _squash(b.type === 'heading' ? b.text : _blockText(b)))), terms);
    if (found < 0) return;
    if (found >= blocks.length) {   // in what stands before the letter (the dream before "Recompense")
      const introTimer = setTimeout(() => {
        const el = introRef.current && /** @type {HTMLElement | undefined} */ (introRef.current.children[found - blocks.length]);
        if (el) scrollLandingIntoView(el, landingRange(el, excerpt), scrollBehavior());
      }, 150);
      return () => clearTimeout(introTimer);
    }
    const hlKey = letterHlKey(letter.id, blockId(blocks[found], found));
    setSurpriseBlockKey(hlKey);
    setSurpriseBlockOff(off);   // the rows' domain is the block's DOM text; the squash and any footnote numbers before the landing drift it by a few characters
    const timer = setTimeout(() => {
      // a heading has no key of its own (it takes no marks): a link to a section names it by its place
      const el = mainRef.current && mainRef.current.querySelector(`[data-hl-key="${hlKey}"],[data-at="${found}"]`);
      if (!el) return;
      // the landed words: a tall block centres on them (F1), and a landing that named its block marks them
      const range = landingRange(el, excerpt);
      scrollLandingIntoView(el, range, scrollBehavior());
      if (inPara) markLanding(range);
      if (blocks[found].type === 'heading') { el.style.scrollMarginTop = (stickyCover(el) + 16) + 'px'; el.scrollIntoView({ behavior: 'auto', block: 'start' }); }   // a section begins at the top
    }, 150);
    const fadeTimer = setTimeout(() => { setSurpriseBlockKey(null); setSurpriseBlockOff(null); clearLanding(); }, 4000);
    return () => { clearTimeout(timer); clearTimeout(fadeTimer); clearLanding(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- identity-based cache key: letter.blocks is corpus data (read-only after boot); letter.id uniquely identifies the letter. Re-running when surpriseAnchor changes OR letter.id changes is the intent — letter.blocks changing without letter.id changing is impossible by design.
  }, [surpriseAnchor, letter.id]);
  // The read-along's rows name a block by its place in the letter (data/audio-sync.js, made with
  // the corpus); the block's key names its id (address stage). The swipe neighbour's rows are its own.
  const readAlongKey = React.useCallback((/** @type {string} */ id, /** @type {number} */ bi) => {
    const l = id === letter.id ? letter : letterOf(volKey, id);
    return letterHlKey(id, blockId(l && Array.isArray(l.blocks) ? l.blocks[bi] : null, bi));
  }, [letter, volKey]);

  const openRef = (/** @type {string} */ ref) => setNote({ ref });
  const openFn = (/** @type {string} */ num) => setNote({ num });
  /** A verse's words: the letter's own, as the site quotes them, else the Bible on this device. @param {string} ref */
  const lookupVerse = (ref) => (letter.nkjv && letter.nkjv[ref]) || (typeof lookupVersesFromBooks === 'function' ? lookupVersesFromBooks(ref) : null) || null;
  // A passage opened from a note: navigateToLink owns the verse's flash, the "Back to …" pill and Android Back
  // (from-letter stack); the meta names THIS letter for the pill.
  const goToScriptureRef = onNavigateToLink ? (/** @type {any} */ endpoint) => {
    setNote(null);
    onNavigateToLink(endpoint, { sourceLetterTitle: letter.title, sourceVolumeLabel: volumeLabel || null, sourceNote: note });
  } : null;

  // A page a note links to. share-fn: the push names the note the card shows, so Back opens it again.
  const openNoteLink = onInAppLink ? (/** @type {any} */ link) => {
    setNote(null);
    onInAppLink(link, { sourceLetterTitle: letter.title, sourceVolumeLabel: volumeLabel, sourceNote: note });
  } : null;

  const fnProps = { onFnClick: openFn, onScripClick: openRef, onLetterClick, onInAppLink: wrappedInAppLink, studyMode, footnotes: studyMode ? letter.footnotes : null, highlightText: highlightExcerpt };

  const hasFn = letter.footnotes ? Object.keys(letter.footnotes).length > 0 : false;

  /* What stands before the text: a study chapter's opening words, or the dream a letter interprets (Recompense), which its page
     has above the letter's own header, its first line set as a header line is and its words as the letter's. */
  const intro = letter.sectionIntro && letter.sectionIntro.length > 0 && (
    <div className={"section-intro-quote" + (studyMode ? "" : " is-dream")} ref={introRef}>
      {/* data-read-seg (NOT data-hl-key): this prose renders in the
          reading flow and countItemWords counts it, so the read
          detector has to see it — but it is not annotatable, and
          giving it an annotation key would silently widen that
          surface. See use-read-tracker.js's candidates(). */}
      {letter.sectionIntro.map((block, si) => {
        if (block.type === "heading") return <h3 key={si} className="section-intro-heading" data-read-seg={"intro-h:" + si}>{block.text}</h3>;
        if (!block.segments) return null;
        return (
          <p key={si} className={studyMode ? "section-intro-text" : "letter-para"} data-read-seg={"intro-p:" + si}>
            <Segments segments={block.segments} {...fnProps} />
          </p>
        );
      })}
    </div>
  );

  /* The letter's header. A line may be segments, for a note's number or a link in it. Fourteen Letters from Timothy had these lines once
     more as their first paragraph until c89 (block 0): there the header has that paragraph's key, so the marks made on it, and a place
     kept in it, are on the same words. */
  const headKey = letter.blocks.some((b, i) => blockId(b, i) === 0) ? null : letterHlKey(letter.id, 0);
  const headLine = (line) => (Array.isArray(line) ? <Segments segments={line} {...fnProps} /> : line);
  const header = (
    <>
      <div className="meta-date">{letter.date}</div>
      <div className="meta-from">{headLine(letter.from)}</div>
      <div className="meta-spoken">{headLine(letter.spoken)}</div>
      <div className="meta-for">{headLine(letter.forLine)}</div>
      {letter.noteLine && <div className="meta-note">{headLine(letter.noteLine)}</div>}
      {letter.metaAddendum && (
        <div className="meta-addendum">Addendum to{' '}
          {letter.metaAddendumLink && wrappedInAppLink ? (
            <a href="#" onClick={(e) => { e.preventDefault(); wrappedInAppLink(letter.metaAddendumLink); }}>{letter.metaAddendum}</a>
          ) : letter.metaAddendumInternal ? (
            <a href="#" onClick={(e) => { e.preventDefault(); onNavigate(letter.metaAddendumInternal); }}>{letter.metaAddendum}</a>
          ) : (
            <a href={letter.metaAddendumUrl} target="_blank" rel="noopener noreferrer">{letter.metaAddendum}</a>
          )}
        </div>
      )}
    </>
  );

  return (
    <ScreenLayout
      placeKey={(volKey || '') + ':' + (letter && letter.id)}
      navChildren={LibraryNav({
        // The back button was the app's ONLY `nav-volume` — and app.css's
        // .nav-volume rule sits AFTER .nav-back-icon at equal specificity, so
        // it shrank this arrow to 11.52px on 13 screens. LibraryNav renders
        // `nav-home nav-back-icon` like every other screen. `nav-volume` is gone.
        // onHome — NOT onBack. onBack is the in-content back-hint pill.
        // C2-C [C2]: the fallback was "Volume Two" — a CONFIDENT wrong answer
        // (the misattribution class) for any caller that forgets the prop.
        // Every route now passes volumeLabel explicitly, so this only fires
        // for a future caller, and it says the one thing that is always true.
        // navBack (screen-routes _navBack): back to the results, or to the page that opened this one, named so; else up
        // to the contents, where the line over the title always leads.
        onBack: navBack ? navBack.onBack : onHome, backLabel: navBack ? navBack.label : (volumeLabel || "Read"),
        arrows: pageArrows(ends),   // they say the page's unit (chapter, part, letter), as its end cards do
        reading: true,
        chapterBookmark: letter ? { hlKey: 'letter:' + letter.id, label: letter.title || 'Letter bookmark' } : null,
        onSettings, onHistory, onSearch, theme, onThemeChange,
      })}
    >
      <BackHintPill backHint={backHint} onClick={onBack}>{miniTitle}</BackHintPill>
      {!backHint && miniTitle ? <div className="mini-title-anchor">{miniTitle}</div> : null}

      {/* Plain black, no banner (Corbin 2026-11-01: blue on letters, amber on studies). */}
      <header className="hero" ref={heroRef}>
        <div className="hero-content">
          {/* C2-C [C2]: no volumeLabel → the collection half of the eyebrow is
              OMITTED (and its separator with it) rather than asserting
              "Volume Two". The position label alone is honest. */}
          {/* A long collection name (a study's 108-character title) holds one line with an
              ellipsis; the position after it always shows (studies pass, 2026-11-12). */}
          <HeroPlace onOpen={heroCol && volKey !== 'hm' ? onHome : null} opens="Contents" className={studyMode ? 'is-study' : ''} col={heroCol} pos={heroPos} />
          <h1 className="hero-title">{named.name}</h1>
          {letter.subtitle && <div className="hero-subtitle">{letter.subtitle}</div>}
          {/* Streaming audio letter (2026-08-05). Presence + reader come from
              the AUDIO_MANIFEST lazy-corpus global (same bundle as the letter
              corpus, so it's loaded whenever a letter renders). A study chapter
              is the same: BibleStudyChapterView mounts this view with volKey
              'study' and the manifest keys its recordings study:<chapterId>
              (ruling (4), 2026-09-11); a chapter without one misses the
              manifest and the pill self-hides — the manifest is the gate,
              never studyMode. An inert peek KEEPS the pill — the swipe
              preview must stay pixel-identical to the committed page (it
              can't fire: the peek is pointer-events:none + HTML inert). */}
          {/* Songs of the Letters (L4): ♪ HEAR IT SUNG sits beside LISTEN, and both pills show a playing state
              (W3-08). C2-C [C2] still holds: collectionLabel becomes the track's `sub` — the second line of the
              mini-player, the desk, the shelves and the native media card; a wrong volume there OUTLIVES the
              screen. `sub` is nullable through the whole Track shape and every reader guards it. */}
          <LetterListenRow volKey={volKey} letter={letter} collectionLabel={volumeLabel || null} showSongs={showSongs && !studyMode} />
        </div>
      </header>

      {/* data-copy-key: words copied from this page outside its blocks (the
          intro quote, a heading) still name the letter (utils/passage-copy.js). */}
      <div className="page-wrapper" data-copy-key={'letter:' + letter.id}>
        {studyMode ? null : intro}
        {headKey ? <div key={headKey} className="letter-meta" data-hl-key={headKey} data-hl-dom={true}><StaticSubtree>{header}</StaticSubtree></div>
          : <div className="letter-meta">{header}</div>}

        {studyMode ? intro : null}

        <div className="content-layout">
          {/* data-mark-entry/-blocks: marks a corpus edit moved go back to their words (stores/corpus-mark-remap.js, n4-02) */}
          <div className="letter-body" ref={mainRef} data-mark-entry={'letter:' + letter.id + ':'} data-mark-blocks={letter.blocks.length}>
            {/* The question a letter answers (four of Volume Two's): its first paragraph, as published. No block, so no mark moves. */}
            {letter.preamble && !studyMode && <p className="letter-para is-question">{letter.preamble}</p>}
            {letter.blocks.map((block, bi) => {
              if (block.type === "intro") return (
                <p key={letter.id + ":" + bi} className="letter-intro" data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                  <StaticSubtree>
                    <Segments segments={block.segments} {...fnProps} />
                  </StaticSubtree>
                </p>
              );

              if (block.type === "heading") return bi === firstWords && headingRepeatsName(block.text, named.name) ? null : (
                /* A heading that cites a verse ("The Sign of Jonah ({{ref:Matthew 12:39-40}})") draws the reference as
                   the paragraphs do; it showed the raw marker before (studies pass 3). */
                <h2 key={bi} data-at={bi} className={studyMode ? `study-heading study-heading-l${block.level || 2}` : 'letter-heading'}>{block.text.indexOf('{{') >= 0 ? <Segments segments={[{ t: 'text', v: block.text }]} {...fnProps} /> : block.text}</h2>
              );

              if (block.type === "para") {
                // A dated addendum header under its heading, a closing or a poem (V1 Christmas and God Is The Fosterer,
                // V4 Obey God): the letter header's lines, same characters (mw-close). A study's headings are its own.
                const over = bi > 0 ? letter.blocks[bi - 1].type : '';
                const headLines = (over === 'heading' ? !studyMode : /^(closing|closing-fn|poetry)$/.test(over)) ? addendumHeadLines(block.segments) : null;
                if (headLines) return (
                  <p key={letter.id + ":" + bi} className="letter-para letter-addendum-head" data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                    <StaticSubtree>
                      <AddendumHeadLines lines={headLines} onScripClick={fnProps.onScripClick} highlightText={fnProps.highlightText} />
                    </StaticSubtree>
                  </p>
                );
              }
              /* `tight`: the last paragraph's next line, as published; a paragraph of its own here, so its marks stay. */
              if (block.type === "para") return (
                <p key={letter.id + ":" + bi} className={"letter-para" + (studyMode && isFigureRow(block) ? " is-figure-row" : "") + (block.tight ? " is-tight" : "")} data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                  <StaticSubtree>
                    <Segments segments={block.segments} {...fnProps} />
                  </StaticSubtree>
                </p>
              );

              if (block.type === "poetry") {
                const cls = "letter-poetry" + (block.upright ? " is-upright" : "");   // upright: the page has these lines in roman
                if (block.lines) return (
                  <div key={letter.id + ":" + bi} className={cls} data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                    <StaticSubtree>
                      {block.lines.map((line, li) => (
                        <div key={li} className="poetry-line">
                          <Segments segments={line} {...fnProps} />
                        </div>
                      ))}
                    </StaticSubtree>
                  </div>
                );
                return (
                  <div key={letter.id + ":" + bi} className={cls} data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                    <StaticSubtree>
                      {(block.segments || []).map((seg, li) => {
                        const lineSeg = { ...seg, v: (seg.v || '').replace(/^\n/, '') };
                        return (
                          <div key={li} className="poetry-line">
                            <Segments segments={[lineSeg]} {...fnProps} />
                          </div>
                        );
                      })}
                    </StaticSubtree>
                  </div>
                );
              }
              if (block.type === "closing") return (
                <div key={letter.id + ":" + bi} className={"letter-closing" + (closingMid(letter.blocks, bi) ? " letter-closing-mid" : "")} data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                  <StaticSubtree>{block.text}</StaticSubtree>
                </div>
              );

              if (block.type === "closing-fn") return (
                <div key={letter.id + ":" + bi} className={"letter-closing-fn" + (closingMid(letter.blocks, bi) ? " letter-closing-mid" : "")} data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                  <StaticSubtree>
                    <Segments segments={block.segments} {...fnProps} />
                  </StaticSubtree>
                </div>
              );

              if (block.type === "prophecy-group") return (
                <React.Fragment key={letter.id + ":" + bi}>
                {bi === firstProphecyGroup ? (
                  <ProphecyExpandToggle lead={listed ? <ProphecyPlace words={countOf(prophecies.length, 'prophecy')} onOpen={() => setListFrom(-1)} /> : null} allExpanded={allExpanded} onToggle={(expand) => {
                setAllExpanded(expand);
                setExpandSignal(expand ? expandSignal >= 0 ? expandSignal + 1 : 1 : expandSignal <= 0 ? expandSignal - 1 : -1);
                if (prophecyCardStatesRef) {
                  // W44: every card of this letter, not only the keys already saved (the
                  // cards someone toggled by hand): untouched ones came back expanded.
                  prophecyCardKeysOf(letter).forEach((k) => { prophecyCardStatesRef.current[k] = expand; });
                  saveProphecyCardStates && saveProphecyCardStates();
                }
              }} />
                ) : null}
                <ProphecyGroup
                  block={block}
                  place={listed ? <ProphecyPlace words={(prophecies.indexOf(block) + 1) + ' of ' + prophecies.length} onOpen={() => setListFrom(prophecies.indexOf(block))} /> : null}
                  fnProps={fnProps}
                  expandSignal={expandSignal}
                  groupKey={letter.id + ":" + blockId(block, bi)}
                  statesRef={prophecyCardStatesRef}
                  onSaveStates={saveCardStates}
                />
                </React.Fragment>
              );

              /* A study's cover block that is really a title plate (The Lamb of God's) is drawn as the plate it is. */
              if (block.type === "cover-image") return studyFigureKind(block.src) === 'plate' ? (
                <StudyFigure key={letter.id + ":" + bi} src={block.src} alt={block.alt} />
              ) : (
                <div key={letter.id + ":" + bi} className="study-cover-inline">
                  <img src={block.src} alt="Study cover" />
                </div>
              );

              if (block.type === "study-image") return (
                <div key={letter.id + ":" + bi}>
                  <StudyFigure src={block.src} alt={block.alt} />
                  {/* Captions are readable prose — annotatable like the
                      paragraph beside them (2026-08-09 study-surface sweep). */}
                  {block.caption && (
                    <p className="study-image-caption" data-hl-key={letterHlKey(letter.id, blockId(block, bi))} data-hl-dom={true}>
                      <StaticSubtree>{block.caption}</StaticSubtree>
                    </p>
                  )}
                </div>
              );

              return null;
            })}

            {/* Reading-end sentinel: positioned at the actual end of body text. */}
            <div className="reading-end" />

            {/* text-plain D05 (Corbin 2026-11-26: "Go and do the star"): the ✦ divider that sat here (the 08-05 finishing
                rule) is gone; this empty gap keeps its 2.5rem / 1.5rem of space before Mark as read and the footnotes. */}
            <div className="reading-end-gap" aria-hidden="true" />

            {!studyMode ? (
              <ReadingEndRow next={ends.next}
                mark={markAsReadEnabled && onMarkRead && isRead ? { read: !!isRead(letter.id), onMark: () => onMarkRead(), onUndo: onUnmark } : null} />
            ) : null}
            {!studyMode && markAsReadEnabled && isRead ? <ReadingTip unitKey={letter.id} finished={!!isRead(letter.id)} inert={inert} /> : null}

            {hasFn && <FootnoteListSection key={letter.id} page={letter.id} footnotes={letter.footnotes} lookup={lookupVerse} onRef={openRef} onSeeInText={(num) => setNote({ num, from: 'list' })} onInAppLink={openNoteLink} onGoToRef={goToScriptureRef} />}

            {/* vot-ui 11-15: the related groups are kit list groups. A row that stays in the app ends on a chevron; one that
                opens the website ends on the out arrow; which one follows the row's real target (the branches below). */}
            <div className="related-section">
              <JournalHere {...journal} />
              {letter.addendum ? (
                <ListGroup label="Also Read">
                  {letter.addendumLink && wrappedInAppLink ? <ListLink title={letter.addendum} className="related-link" onClick={() => wrappedInAppLink(letter.addendumLink)} />
                    : letter.addendumInternal ? <ListLink title={letter.addendum} className="related-link" onClick={() => onNavigate(letter.addendumInternal)} />
                    : <ListLink title={letter.addendum} className="related-link" href={letter.addendumUrl} />}
                </ListGroup>
              ) : null}

              {letter.relatedTopics?.length > 0 ? (
                <ListGroup label="Related Topics">
                  {(letter.relatedTopics.length > RELATED_CAP_OVER && topicsAllFor !== letter.id
                    ? letter.relatedTopics.slice(0, RELATED_SHOWN) : letter.relatedTopics).map((t, i) => {
                    // An answersonlygodcangive.com row opens the vendored topic
                    // in-app at once — the answers-entry route shows Loading…
                    // while the corpus arrives — at the section its #fragment
                    // names (aogcg 1b); a row the index cannot place keeps its
                    // external link.
                    const answersAt = !t.link ? answersEndpointForUrl(t.url) : null;
                    const openAnswers = answersAt && onNavigateToLink
                      ? () => onNavigateToLink(answersAt, { sourceLetterTitle: letter.title, sourceVolumeLabel: volumeLabel || null })
                      : answersAt && wrappedInAppLink ? () => openAnswersLink(answersLinkForUrl(t.url), wrappedInAppLink) : null;
                    const go = t.link && wrappedInAppLink ? () => wrappedInAppLink(t.link)
                      : openAnswers || null;
                    return go ? <ListLink key={i} title={t.label} className="related-link" onClick={go} />
                      : <ListLink key={i} title={t.label} className="related-link" href={t.url} />;
                  })}
                  {letter.relatedTopics.length > RELATED_CAP_OVER && topicsAllFor !== letter.id ? (
                    <button type="button" className="ui-link related-more" onClick={() => setTopics({ all: letter.id })}>
                      {'Show all ' + letter.relatedTopics.length + ' topics'}
                    </button>
                  ) : null}
                </ListGroup>
              ) : null}

              {letter.bibleStudies?.length > 0 ? (
                <ListGroup label="Bible Study">
                  {letter.bibleStudies.map((s, i) => {
                    const go = s.link && wrappedInAppLink ? () => wrappedInAppLink(footnoteInAppLink(s)) : null;   // with the part its address names
                    return go ? <ListLink key={i} title={s.label} className="related-link" onClick={go} />
                      : <ListLink key={i} title={s.label} className="related-link" href={s.url} />;
                  })}
                </ListGroup>
              ) : null}

              {/* Songs of the Letters (L4): in-app songs sit above the website's recordings and videos. */}
              {!studyMode ? <LetterSongsCard volKey={volKey} letterId={letter.id} letterTitle={letter.title} showSongs={showSongs} /> : null}

              {/* W2d r-end: the outside recordings and videos are one group, "On the website"; it is not drawn when empty.
                  C2-C [C5]: the videos half shows only for a letter with a video (videos[], the voice-over or the
                  set-to-music URL); the channel's front page alone is not a video of this letter. */}
              <LetterWebLinks letter={letter} />
            </div>

            {/* U01.3: the page ends on Next letter too. Related, songs, audio and videos sit above it, and the install
                offer is one line under it. */}
            <EndNav />
          </div>
        </div>
      </div>

      {/* Read-along: gold wash on the sentence being read + follow-scroll.
          Live pane only — a peek must not fight over the ONE global
          ::highlight(vot-reading) registration, and must never write the
          live container's scrollTop. Both halves are separately gated in
          Settings → Reading. */}
      {/* Opened from search: every place the words appear, marked, and the pill
          that steps between them. Live pane only, like the read-along. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={letter.id} mainRef={mainRef} beforeRef={introRef} noun={unit.toLowerCase()} keyPrefix={letterHlPrefix(letter.id)} />}
      <JournalHereMenu {...journal} />
      {!inert && <ReadAlongHighlight volKey={volKey} letterId={letter.id} mainRef={mainRef} onListen={AudioPlayer.hasAudio(volKey, letter.id) ? () => AudioPlayer.playLetter({ volKey, letter, collectionLabel: volumeLabel || null }) : null} hlKeyFn={readAlongKey} readAlongOn={readAlongOn} readAlongFollow={readAlongFollow} seekTo={surpriseBlockKey} seekOffset={surpriseBlockOff} nearIds={[ends.prev, ends.next].map((e) => (e ? e.place.id || e.place.chapterId : null))} />}

      {!inert && listed && listFrom != null ? (
        <AnswersContentsSheet title={letter.title} meta={countOf(prophecies.length, 'prophecy')} cur={listFrom} foldable={false} foldOn={false} onFold={() => {}}
          rows={prophecies.map((b, k) => ({ at: k, anchor: 'prophecy-' + (k + 1), level: 1, num: k + 1, title: b.label, sub: '', ex: [] }))}
          onSection={goToProphecy} onExcerpt={() => {}} onClose={() => setListFrom(null)} />
      ) : null}

      {/* The card floats on <body>, so a page beside the one being read would put a second one there. */}
      {!inert && (
        <NoteCard id="letter-note" item={note} footnotes={letter.footnotes} lookup={lookupVerse} onClose={() => setNote(null)}
          onInAppLink={openNoteLink} onGoToRef={goToScriptureRef} />
      )}
    </ScreenLayout>
  );
}
