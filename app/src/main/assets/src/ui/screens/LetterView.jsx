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
import { studyTitleParts, chapterTitleParts, isFigureRow, headingRepeatsName, prefaceWord, setQuotes } from '../../utils/study-titles.js';
import { ProphecyPlace } from '../components/ProphecyGroup.jsx';
import { prophecyCardsOf } from '../../utils/prophecy-cards.js';
import { StudyFigure, studyFigureKind } from '../components/StudyFigure.jsx';
import { NoteCard } from '../components/NoteCard.jsx';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { FootnoteListSection } from '../components/FootnoteListSection.jsx';
import { AddendumHeadLines } from '../components/AddendumHead.jsx';
import { addendumHeadLines, closingMid } from '../../utils/closing-breaks.js';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { ReadingEndRow } from '../components/ReadingEndRow.jsx';
import { ReadingTip } from '../components/ReadingTip.jsx';
import { RelatedGroups } from '../components/RelatedGroups.jsx';
import { collectionOf, pageIn } from '../../utils/collection-pages.js';

/** Whitespace-squashed — the search index's text domain (index-builder letterText). */
const _squash = (s) => String(s || '').replace(/\s+/g, ' ').trim();
/**
 * A block's plain text as the search index has it, so words cut from the index are found in the block they came from.
 */
const _blockText = blockReadText;
/** With this many prophecies or more, a study chapter has a list of them. */
const PROPHECY_LIST_FROM = 4;

/**
 * The key of every prophecy card of a letter.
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
  // Beside the page being read, or drawn for a tab's picture, it shows everything and does nothing.
  const inert = !usePageActive();
  const ends = usePageEnds();
  // A long study title would push its position off the band's one line.
  const studyParts = studyMode && volumeLabel ? studyTitleParts(volumeLabel) : null;
  const bandLabel = studyParts ? studyParts.head : volumeLabel;
  /* What the way back to this page is called on the pages opened from it. */
  const from = { sourceLetterTitle: letter.title, sourceVolumeLabel: letter.title.startsWith(bandLabel) ? null : bandLabel };
  const journal = { card: { type: 'letter-card', volKey, letterId: letter.id }, from, onNavigateToLink, onWriteInJournal };
  const wrappedInAppLink = onInAppLink ? (link) => onInAppLink(link, from) : null;
  /* the one note open on this page (NoteCard.jsx) */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  const [surpriseBlockKey, setSurpriseBlockKey] = React.useState(null); // hl-key of the landing block while it flashes; ReadAlongHighlight's seekTo
  const [surpriseBlockOff, setSurpriseBlockOff] = React.useState(/** @type {number | null} */ (null)); // where in that block the landing text starts
  const [highlightExcerpt, setHighlightExcerpt] = React.useState(null);
  const [expandSignal, setExpandSignal] = React.useState(0);
  /* Collapse while any card is open, Expand when all are shut; from the saved state, and it follows a card toggled by
     hand. */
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
  // in the page, above the first group: nothing floats over a reader
  const firstProphecyGroup = letter.blocks.findIndex((b) => b.type === "prophecy-group");
  /* The list of this chapter's prophecies, and which one it was opened from (-1: above the first). A pick closes the
     sheet, then brings that one to the top. */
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
  // Expand or collapse all belongs to the letter it was pressed on; this view stays mounted from one to the next.
  React.useEffect(() => { setExpandSignal(0); setAllExpanded(cardsOpenRef.current()); }, [letter.id]);

  const mainRef = React.useRef(null);
  const introRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  /* The page's name in a band under the bar once its head has scrolled away (MiniTitleBand). A page beside draws it
     too. */
  const heroRef = React.useRef(null);
  /* What a study calls its parts (unitWord), as the Studies list does. */
  const unit = studyMode ? (letter.unitWord || 'Chapter') : 'Letter';
  const position = letter.num === 0 ? (studyMode ? prefaceWord(letter.title) : "Preface") : `${unit} ${letter.num}`;
  /* A study's page: the study's short name and the part's label above, the heading the part's own name alone. */
  /* A one-page study is its own only part: its name above, the rest of the title as the heading. */
  const onePage = !!studyParts && letter.title === volumeLabel && !!studyParts.tail;
  // `heading`: the website's heading has a mark its page's name can't hold ("Who Is First?"); lists and links keep the
  // title.
  const named = onePage ? { over: '', name: studyParts.tail }
    : studyMode ? chapterTitleParts(letter.title, studyParts ? studyParts.head : '') : { over: '', name: letter.heading || letter.title };
  const heroCol = studyMode ? bandLabel : volumeLabel;
  const heroPos = onePage ? '' : named.over || position;
  // The first block that is words: a heading there that only repeats the page's name isn't drawn.
  const firstWords = studyMode ? letter.blocks.findIndex((b) => b.type !== 'study-image' && b.type !== 'cover-image') : -1;
  const miniTitle = (
    <MiniTitleBand heroRef={heroRef} eyebrow={[bandLabel, heroPos].filter(Boolean).join(' · ')} title={named.name} pageKey={letter.id} />
  );

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);

  // Opens the line to this letter's recording, so Listen starts at once. Nothing happens while something plays, or
  // offline.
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
    // A title was looked for: the landing is the letter's top.
    if (surpriseAnchor.top) {
      const topTimer = setTimeout(() => {
        const sc = mainRef.current && mainRef.current.closest(".screen-scroll");
        if (sc && typeof sc.scrollTo === "function") sc.scrollTo({ top: 0, behavior: scrollBehavior() });
      }, 150);
      return () => clearTimeout(topTimer);
    }
    // The words come from the search index. Their start must lie in one block but they may run past its end, so shorter
    // heads are tried, then tails, as the cut can begin with the last words of the block before (excerptLanding).
    const excerpt = _squash(surpriseAnchor.text);
    const blocks = letter.blocks || [];
    const terms = surpriseAnchor.find && surpriseAnchor.find.terms;
    // A landing that names its block goes there, and the words only find the place in it.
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
    setSurpriseBlockOff(off);   // the rows count in the block's DOM text, so this is off by a few characters
    const timer = setTimeout(() => {
      // a heading has no key of its own (it takes no marks): a link to a section names it by its place
      const el = mainRef.current && mainRef.current.querySelector(`[data-hl-key="${hlKey}"],[data-at="${found}"]`);
      if (!el) return;
      // the landed words: a tall block centres on them, and a landing that named its block marks them
      const range = landingRange(el, excerpt);
      scrollLandingIntoView(el, range, scrollBehavior());
      if (inPara) markLanding(range);
      if (blocks[found].type === 'heading') { el.style.scrollMarginTop = (stickyCover(el) + 16) + 'px'; el.scrollIntoView({ behavior: 'auto', block: 'start' }); }   // a section begins at the top
    }, 150);
    const fadeTimer = setTimeout(() => { setSurpriseBlockKey(null); setSurpriseBlockOff(null); clearLanding(); }, 4000);
    return () => { clearTimeout(timer); clearTimeout(fadeTimer); clearLanding(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- identity-based cache key: letter.blocks is corpus data (read-only after boot); letter.id uniquely identifies the letter. Re-running when surpriseAnchor changes OR letter.id changes is the intent — letter.blocks changing without letter.id changing is impossible by design.
  }, [surpriseAnchor, letter.id]);
  // The timings name a block by its place, the page by its id.
  const readAlongKey = React.useCallback((/** @type {string} */ id, /** @type {number} */ bi) => {
    const l = id === letter.id ? letter : pageIn(collectionOf(volKey), id);
    return letterHlKey(id, blockId(l && Array.isArray(l.blocks) ? l.blocks[bi] : null, bi));
  }, [letter, volKey]);

  const openRef = (/** @type {string} */ ref) => setNote({ ref });
  const openFn = (/** @type {string} */ num) => setNote({ num });
  /** The letter's own words of a verse, as the site quotes them, else this device's Bible. @param {string} ref */
  const lookupVerse = (ref) => (letter.nkjv && letter.nkjv[ref]) || (typeof lookupVersesFromBooks === 'function' ? lookupVersesFromBooks(ref) : null) || null;
  // Opens a passage from a note; the meta names THIS letter for the way back.
  const goToScriptureRef = onNavigateToLink ? (/** @type {any} */ endpoint) => {
    setNote(null);
    onNavigateToLink(endpoint, { ...from, sourceNote: note });
  } : null;

  // A page a note links to: Back opens that note again.
  const openNoteLink = onInAppLink ? (/** @type {any} */ link) => {
    setNote(null);
    onInAppLink(link, { ...from, sourceNote: note });
  } : null;

  const fnProps = { onFnClick: openFn, onScripClick: openRef, onLetterClick, onInAppLink: wrappedInAppLink, studyMode, footnotes: studyMode ? letter.footnotes : null, highlightText: highlightExcerpt };

  const hasFn = letter.footnotes ? Object.keys(letter.footnotes).length > 0 : false;

  /* What stands before the text: a study part's opening words, or the dream a letter interprets. */
  const intro = letter.sectionIntro && letter.sectionIntro.length > 0 && (
    <div className={"section-intro-quote" + (studyMode ? "" : " is-dream")} ref={introRef}>
      {/* data-read-seg, not data-hl-key: it is read and counted, but takes no marks (use-read-tracker.js candidates()). */}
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

  /* The letter's header; a line may hold a note's number or a link. Fourteen Letters from Timothy had these lines as
     block 0 until c89:
     there the header has that block's key, so the marks on it stay. Not in a study, which never had them. */
  const headKey = studyMode || letter.blocks.some((b, i) => blockId(b, i) === 0) ? null : letterHlKey(letter.id, 0);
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
        // The ‹ leads to what opened this page (screen-routes _navBack), else up to the contents. onHome, not onBack:
        // that is the pill's.
        onBack: navBack ? navBack.onBack : onHome, backLabel: navBack ? navBack.label : (bandLabel || "Read"),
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
          {/* no volumeLabel: left out, never guessed */}
          {/* a long collection name ends in "…", so the position always shows */}
          <HeroPlace onOpen={heroCol ? onHome : null} opens="Contents" className={studyMode ? 'is-study' : ''} col={heroCol} pos={heroPos} />
          <h1 className="hero-title">{named.name}</h1>
          {letter.subtitle && <div className="hero-subtitle">{studyMode ? setQuotes(letter.subtitle) : letter.subtitle}</div>}
          {/* Listen shows only when AUDIO_MANIFEST has a recording under this key; a study's are study:<chapterId>. A page beside keeps it, to
look the same as it will. */}
          {/* collectionLabel becomes the track's second line in every player and on the lock screen: null rather than wrong. */}
          <LetterListenRow volKey={volKey} letter={letter} collectionLabel={volumeLabel || null} showSongs={showSongs && !studyMode} />
        </div>
      </header>

      {/* data-copy-key: words copied outside the blocks still name the letter (utils/passage-copy.js) */}
      <div className="page-wrapper" data-copy-key={'letter:' + letter.id}>
        {studyMode ? null : intro}
        {headKey ? <div key={headKey} className="letter-meta" data-hl-key={headKey} data-hl-dom={true}><StaticSubtree>{header}</StaticSubtree></div>
          : <div className="letter-meta">{header}</div>}

        {studyMode ? intro : null}

        <div className="content-layout">
          {/* data-mark-entry, -blocks: for stores/corpus-mark-remap.js */}
          <div className="letter-body" ref={mainRef} data-mark-entry={'letter:' + letter.id + ':'} data-mark-blocks={letter.blocks.length}>
            {/* The question a letter answers, as published. No block, so no mark moves. */}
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
                /* a heading can hold a reference */
                <h2 key={bi} data-at={bi} className={studyMode ? `study-heading study-heading-l${block.level || 2}` : 'letter-heading'}>{block.text.indexOf('{{') >= 0 ? <Segments segments={[{ t: 'text', v: block.text }]} {...fnProps} /> : block.text}</h2>
              );

              if (block.type === "para") {
                // A dated header under a heading, a closing or a poem: as the letter's own header lines.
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
                  // every card of this letter, not only those already saved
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

              /* a study's cover that is really a title plate */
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
                  {/* a caption takes marks, like a paragraph */}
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

            {/* the space before Mark as read; no ✦ here (the owner's choice) */}
            <div className="reading-end-gap" aria-hidden="true" />

            {!studyMode ? (
              <ReadingEndRow next={ends.next}
                mark={markAsReadEnabled && onMarkRead && isRead ? { read: !!isRead(letter.id), onMark: () => onMarkRead(), onUndo: onUnmark } : null} />
            ) : null}
            {!studyMode && markAsReadEnabled && isRead ? <ReadingTip unitKey={letter.id} finished={!!isRead(letter.id)} inert={inert} /> : null}

            {hasFn && <FootnoteListSection key={letter.id} page={letter.id} footnotes={letter.footnotes} lookup={lookupVerse} onRef={openRef} onSeeInText={(num) => setNote({ num, from: 'list' })} onInAppLink={openNoteLink} onGoToRef={goToScriptureRef} />}

            <div className="related-section">
              <JournalHere {...journal} />
              {letter.addendum ? (
                <ListGroup label="Also Read">
                  {letter.addendumLink && wrappedInAppLink ? <ListLink title={letter.addendum} className="related-link" onClick={() => wrappedInAppLink(letter.addendumLink)} />
                    : letter.addendumInternal ? <ListLink title={letter.addendum} className="related-link" onClick={() => onNavigate(letter.addendumInternal)} />
                    : <ListLink title={letter.addendum} className="related-link" href={letter.addendumUrl} />}
                </ListGroup>
              ) : null}

              <RelatedGroups of={letter} id={letter.id} from={journal.from} onInAppLink={onInAppLink} onNavigateToLink={onNavigateToLink} />

              {/* Songs of the Letters (L4): in-app songs sit above the website's recordings and videos. */}
              {!studyMode ? <LetterSongsCard volKey={volKey} letterId={letter.id} letterTitle={letter.title} showSongs={showSongs} /> : null}

              {/* The outside recordings and videos, one group; not drawn when empty. */}
              <LetterWebLinks letter={letter} />
            </div>

            {/* Next letter ends the page. */}
            <EndNav />
          </div>
        </div>
      </div>

      {/* The read-along. Only on the page being read: there is ONE ::highlight(vot-reading), and only that page may scroll. */}
      {/* Opened from a search: the words marked, and the pill that steps through them. Only on the page being read. */}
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
