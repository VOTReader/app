import { splitFormatBInline } from '../../utils/format-b-inline.js';
import { defaultBookTitle, formatBOffsetMap, formatBRefScan, NOTE_RE } from '../../utils/format-b-dom-text.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { excerptLanding } from '../../utils/excerpt-landing.js';
import { landingRange, scrollLandingIntoView, markLanding, clearLanding } from '../../utils/landing-mark.js';
import { markRange } from '../../utils/passage-copy.js';
import { LetterListenRow, LetterSongsCard, LetterWebLinks } from '../components/LetterSongs.jsx';
import { EndNav, usePageEnds } from '../components/EndNav.jsx';
import { ReadAlongHighlight } from '../components/ReadAlongHighlight.jsx';
import { FindInUnit } from '../components/FindInUnit.jsx';
import { keyIdOf, wtlbHlKey, wtlbHlPrefix, blockId, blockIndexOf } from '../../utils/hl-keys.js';
import { scrollBehavior } from '../../utils/reduced-motion.js';
import { announceLanding } from '../../utils/scroll-place.js';
import { focusPlace } from '../../utils/focus-return.js';
import { whenOpened } from '../../utils/opening.js';
import { AnswersTopic, answersHeadCover } from '../components/AnswersTopic.jsx';
import { keyedBlock, markedWordsDrawn } from '../../renderer/mark-keys.js';
import { useAnswersMetaState, answersLayoutClass } from '../components/AnswersParts.jsx';
import { passageTextBefore } from '../../utils/answers-contents.js';
import { answersAnchorPara, answersMetaFor } from '../../utils/answers-sections.js';
import { highlightExcerptInDom } from '../../utils/highlight.jsx';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand, stickyCover } from '../components/MiniTitleBand.jsx';
import { hearAll, HAND_DOWN } from '../../utils/reader-hand.js';
import { NoteCard } from '../components/NoteCard.jsx';
import { useNoteReopen } from '../../hooks/use-note-place.js';
import { FootnoteListSection } from '../components/FootnoteListSection.jsx';
import { usePageActive } from '../pager/page-context.js';
import { pageArrows } from '../pager/page-ends.js';
import { HeroPlace } from '../components/HeroPlace.jsx';
import { itemNoun, itemNumber } from '../../utils/item-noun.js';
import { ReadingEndRow } from '../components/ReadingEndRow.jsx';
import { ReadingTip } from '../components/ReadingTip.jsx';
import { RelatedGroups } from '../components/RelatedGroups.jsx';
import { JournalHere, JournalHereMenu } from '../components/JournalHere.jsx';

/**
 * The key of paragraph `index`: it names the paragraph's id, not its place.
 * @param {string} keyId the entry's (keyIdOf) @param {any[] | undefined} paragraphs @param {number} index
 */
function paraKey(keyId, paragraphs, index) {
  return wtlbHlKey(keyId, blockId((paragraphs || [])[index], index));
}

export function WtlbEntryView(props) {
  const { entry, volKey, partLabel, onHome, onSearch, onSettings, onHistory, onNavToChapter, theme, onThemeChange, onMarkRead, onUnmark, isRead, readTrackKey, markAsReadEnabled, scripturesDict, footnotesMode, backHint, onBack, navBack = null, onInAppLink, onNavigateToLink, onWriteInJournal, readAlongOn = true, readAlongFollow = true, showSongs = true, surpriseAnchor = null, fontScale = '1', answers = null } = props;
  const keyId = keyIdOf(entry.id, volKey);   // which text this is: three of them are an "introduction"
  // Beside the page being read, or drawn for a tab's picture, it shows everything and does nothing.
  const inert = !usePageActive();
  const ends = usePageEnds();
  // A topic of Answers draws its own page (AnswersTopic.jsx): it waits up to 300 ms for ANSWERS_META, then stands plain
  // and is decorated where it is.
  const isAns = volKey === 'answers';
  const [ansMetaAll, ansMetaFailed] = useAnswersMetaState(isAns);
  const ansMeta = ansMetaAll ? ansMetaAll[entry.id] || null : null;
  const [ansWaited, setAnsWaited] = React.useState(false);
  React.useEffect(() => {
    setAnsWaited(false);
    if (!isAns || ansMetaAll) return undefined;
    const t = setTimeout(() => setAnsWaited(true), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per entry; the sidecar's arrival ends the wait
  }, [entry.id, isAns]);
  // Drawn once, it stays drawn: a page beside doesn't wait again when it becomes the page being read.
  const ansDrawn = React.useRef(false);
  const ansReady = !isAns || inert || !!ansMetaAll || ansWaited || ansDrawn.current;
  ansDrawn.current = ansDrawn.current || (isAns && ansReady);
  const ansDecorated = !!ansMetaAll;
  // the paragraphs come late, and again when decorated: the marks are painted again
  React.useEffect(() => {
    if (!isAns || inert || !ansReady) return;
    markedWordsDrawn();
  }, [isAns, inert, ansReady, ansDecorated, entry.id]);
  /* The one note open on this page: a cited passage, in the edition the site's link opens, or a footnote by its number
     (NoteCard.jsx). */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  const journal = { card: { type: 'letter-card', volKey, letterId: entry.id }, from: { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null }, onNavigateToLink, onWriteInJournal };
  // Opens a passage from its card.
  const goToScriptureRef = onNavigateToLink ? (/** @type {any} */ endpoint) => {
    setNote(null);
    onNavigateToLink(endpoint, { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null, sourceNote: note });
  } : null;
  const wtlbMainRef = React.useRef(null);
  // A LANDING: the paragraph that holds the words of a search hit, in the index's own form (without {{refs}}, white
  // space squashed), is scrolled to and pulsed, and its key goes to ReadAlongHighlight (`seekTo`), so a recording of
  // THIS entry goes there too. Shorter heads are tried, as the words may run past the paragraph.
  const [landedPara, setLandedPara] = React.useState(/** @type {number} */ (-1));
  const [landedOff, setLandedOff] = React.useState(/** @type {number | null} */ (null));   // where in it the words start (corpus domain, ≈ the rows')
  // The Contents of a topic (AnswersContents.jsx) brings a paragraph to the top, clear of the "Back to" pill, by its
  // measure.
  /* The entry's name in a band under the bar once its head has scrolled away (MiniTitleBand). */
  const heroRef = React.useRef(null);
  // A topic names itself in its running head. Head and band use the same words; without a number no " · " is left over.
  const col = typeof COL_BY_KEY !== 'undefined' ? COL_BY_KEY.get(volKey) : null, place = itemNumber(col, entry.num), noun = itemNoun(col, 1);
  const miniTitle = isAns ? null : (
    <MiniTitleBand heroRef={heroRef} pageKey={entry.id} title={entry.title}
      eyebrow={[partLabel, place].filter(Boolean).join(' · ')} />
  );
  const jumpTimerRef = React.useRef(/** @type {any} */ (null));
  React.useEffect(() => () => clearTimeout(jumpTimerRef.current), []);
  // opts.el: the element to bring up (an Answers heading); opts.pulse false: no glow.
  const jumpToPara = React.useCallback((/** @type {number} */ index, /** @type {{ pulse?: boolean, el?: HTMLElement | null }} */ o = {}) => {
    let el = o.el || (wtlbMainRef.current && keyedBlock(wtlbMainRef.current, paraKey(keyId, entry.paragraphs, index)));
    if (!el) return;
    if (isAns) {
      // a heading the site made up ("Section One") sits just before the paragraph it heads
      const prev = /** @type {HTMLElement | null} */ (el.previousElementSibling);
      if (!o.el && prev && prev.matches('h2.ans-sh:not([data-hl-key])')) el = prev;
      // under the running head; a long way is instant, so a jump always lands within 600 ms (U4)
      el.style.scrollMarginTop = (answersHeadCover() + 8) + 'px';
      const sc = el.closest('.screen-scroll');
      const far = !!sc && Math.abs(el.getBoundingClientRect().top - sc.getBoundingClientRect().top) > 2 * sc.clientHeight;
      el.scrollIntoView({ behavior: far ? 'auto' : scrollBehavior(), block: 'start' });
      const at = el;
      if (at.tabIndex === -1) whenOpened(() => { focusPlace(at, true); });
      if (o.pulse === false) return;
    } else {
      // past the "Back to" row and the mini title band under it (search200 UX B10)
      el.style.scrollMarginTop = (stickyCover(el) + 16) + 'px';
      announceLanding(el);
      el.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }
    setLandedPara(index);
    setLandedOff(null);
    clearTimeout(jumpTimerRef.current);
    jumpTimerRef.current = setTimeout(() => setLandedPara(-1), 4000);
  }, [keyId, entry.paragraphs, isAns]);
  // The read-along's rows name a paragraph by its place (data/audio-sync.js); its key names its id.
  const readAlongKey = React.useCallback((/** @type {string} */ id, /** @type {number} */ pi) =>
    (id === entry.id ? paraKey(keyId, entry.paragraphs, pi) : wtlbHlKey(id, pi)), [entry.id, keyId, entry.paragraphs]);
  // A landing belongs to its entry, and this view stays mounted for the next. Declared first: when a change brings a
  // new landing, this runs before it.
  React.useEffect(() => { setLandedPara(-1); setLandedOff(null); }, [keyId]);
  // A SECTION: a link to answersonlygodcangive.com/Topic#Section names a heading by its anchor (answersAnchorPara). No
  // such heading: the top.
  React.useEffect(() => {
    if (!ansReady || !surpriseAnchor || surpriseAnchor.landed || surpriseAnchor.type !== 'section' || surpriseAnchor.letterId !== entry.id) return;
    const at = answersAnchorPara(entry, surpriseAnchor.anchor, answersMetaFor(entry.id));
    if (at < 0) return;
    const timer = setTimeout(() => jumpToPara(at), 150);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entry.paragraphs is corpus data; entry.id identifies the entry (same contract as the excerpt landing below)
  }, [surpriseAnchor, entry.id, ansReady]);
  React.useEffect(() => {
    // (an Answers topic's body paints once its sidecar is in, or 300 ms on: land then)
    if (!ansReady || !surpriseAnchor || surpriseAnchor.landed || surpriseAnchor.type !== 'excerpt') return;
    if (surpriseAnchor.letterId && surpriseAnchor.letterId !== entry.id) return;   // made for another entry: not ours
    // A title was looked for: the landing is the entry's top.
    if (surpriseAnchor.top) {
      const topTimer = setTimeout(() => {
        const sc = wtlbMainRef.current && wtlbMainRef.current.closest('.screen-scroll');
        if (sc && typeof sc.scrollTo === 'function') sc.scrollTo({ top: 0, behavior: scrollBehavior() });
      }, 150);
      return () => clearTimeout(topTimer);
    }
    const squash = (s) => String(s || '').replace(/\{\{[^}]+\}\}/g, ' ').replace(/\s+/g, ' ').trim();
    // Heads, then tails, as the cut can begin with the last words of the paragraph before (excerptLanding).
    const excerpt = squash(surpriseAnchor.text);
    const paras = entry.paragraphs || [];
    // A saved mark names its paragraph: that one, not the first with the same words.
    const para = surpriseAnchor.para;
    const terms = surpriseAnchor.find && surpriseAnchor.find.terms;
    // The words still place the landing within it, so the recording starts there.
    const inPara = Number.isInteger(para) && para >= 0 && para < paras.length
      ? (excerpt ? excerptLanding(excerpt, [squash(paras[para] && paras[para].text)], terms) : { index: -1, off: null }) : null;
    const { index: found, off } = inPara ? { index: para, off: inPara.index === 0 ? inPara.off : null }
      : excerptLanding(excerpt, paras.map((p) => squash(p && p.text)), terms);
    if (found < 0) return;
    setLandedPara(found);
    setLandedOff(off);
    const land = () => {
      const el = wtlbMainRef.current && keyedBlock(wtlbMainRef.current, paraKey(keyId, entry.paragraphs, found));
      if (!el) return;
      // the landed words: a tall paragraph centres on them, and a landing that named its paragraph marks them
      const range = markRange(surpriseAnchor.mark, el) || landingRange(el, excerpt);
      scrollLandingIntoView(el, range, scrollBehavior());
      if (Number.isInteger(para)) markLanding(range);
    };
    let timer = setTimeout(land, 150);
    // A sidecar that comes meanwhile lays the text anew and stops the page on its way: on to the words, unless he has
    // taken it over.
    const again = () => { clearTimeout(timer); timer = setTimeout(land, 150); };
    const his = () => window.removeEventListener('vot-hl-dom', again);
    window.addEventListener('vot-hl-dom', again);
    const noHand = hearAll(window, HAND_DOWN, his);
    const fadeTimer = setTimeout(() => { setLandedPara(-1); setLandedOff(null); clearLanding(); his(); }, 4000);
    return () => {
      clearTimeout(timer); clearTimeout(fadeTimer); clearLanding(); his(); noHand();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entry.paragraphs is corpus data; entry.id identifies the entry (same contract as the refAnalysis memo above)
  }, [surpriseAnchor, entry.id, ansReady]);
  React.useEffect(() => {
    const pending = inert ? null : window.navHandoff.peek('pendingHighlight');
    if (!pending || pending.letterId !== entry.id || !pending.excerpt) return;
    window.navHandoff.clear('pendingHighlight');
    const excerpt = pending.excerpt;
    const t = setTimeout(() => highlightExcerptInDom(wtlbMainRef.current, excerpt), 80);
    return () => clearTimeout(t);
  }, [entry.id, inert]);

  /**
   * In the edition the website's link opens ("Romans 10:4 (CJB)"); the text keeps the cite as it is.
   * @param {string} ref
   */
  const inItsEdition = (ref) => (entry.versions && entry.versions[ref] ? ref + ' (' + entry.versions[ref] + ')' : ref);

  // The references in the paragraphs, shared with the excerpt picker, which must show the same numbers.
  const refAnalysis = React.useMemo(() => formatBRefScan(entry.paragraphs, footnotesMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- identity-based cache key: entry.paragraphs is corpus data (read-only after boot); keyId uniquely identifies the entry, so [keyId, footnotesMode] is sufficient. Using [entry, ...] would force re-memoize on any parent re-render that hands a fresh object literal.
    [keyId, footnotesMode]);
  /* The numbered passages, and the entry's own footnotes: a letter the website links to there, under a star. */
  const footnotes = React.useMemo(() => ({ ...Object.fromEntries(refAnalysis.orderedRefs.map((ref) => [refAnalysis.refNumMap[ref], { type: 'scripture', ref: inItsEdition(ref) }])), ...entry.footnotes }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entry.versions is corpus data, and refAnalysis is made anew for each entry
    [refAnalysis, entry.footnotes]);

  // The timings' offsets to the ones on the screen; made from the same scan as the page.
  const paraOffsetMap = React.useMemo(() => {
    const cache = new Map();
    return (pi) => {
      if (cache.has(pi)) return cache.get(pi);
      const p = (entry.paragraphs || [])[pi];
      const fn = p ? formatBOffsetMap(p.text, {
        refs: refAnalysis.perParagraph[pi] || [],
        footnotesMode,
      }).toDom : null;
      cache.set(pi, fn);
      return fn;
    };
  }, [footnotesMode, refAnalysis, entry.paragraphs]);

  const lookupVerse = (ref) => {
    const perEntry = entry.scriptures || {};
    // WTLB_SCRIPTURES comes with the letters' file: Answers can be drawn before it.
    const dict = scripturesDict || (typeof WTLB_SCRIPTURES !== 'undefined' ? WTLB_SCRIPTURES : {});
    // Else the Bible on this device, when it is loaded.
    return perEntry[ref] || dict[ref] || lookupVersesFromBooks(ref) || null;
  };
  // The edition the website links to, where the dictionary has its words (its name never stands over others), else the
  // NKJV's, with the site's page named under them.
  const openCite = (/** @type {string} */ ref, /** @type {any} */ site = null) => {
    const own = site && site.version ? ref + ' (' + site.version + ')' : '', dict = typeof WTLB_SCRIPTURES !== 'undefined' ? WTLB_SCRIPTURES : {};
    setNote(own && dict[own] ? { ref: own, site: null } : { ref, site });
  };

  // Only the page being read counts as read.
  useMarkAsRead(inert ? false : markAsReadEnabled, onMarkRead, readTrackKey);

  // Warm the stream pipe for this entry's track (see LetterView's prewarm note).
  React.useEffect(() => {
    if (!inert) AudioPlayer.prewarm(volKey, entry.id);
  }, [volKey, entry.id, inert]);
  React.useEffect(() => { setNote(null); }, [entry.id, inert]);   // a page left behind keeps nothing open
  useNoteReopen(entry.id, inert, setNote);

  const _attrCollectionLabel = (volStr) => {
    if (!volStr) return null;
    const s = String(volStr).trim().toLowerCase();
    const NUMS = { '1':'One', '2':'Two', '3':'Three', '4':'Four', '5':'Five', '6':'Six', '7':'Seven' };
    if (NUMS[s]) return 'Volume ' + NUMS[s];
    const WORDS = ['one','two','three','four','five','six','seven'];
    if (WORDS.includes(s)) return 'Volume ' + s.charAt(0).toUpperCase() + s.slice(1);
    const vm = s.match(/^volume\s+(\d|[a-z]+)$/);
    if (vm) return _attrCollectionLabel(vm[1]);
    // Answers also cites the other collections, by their label or registryLabel.
    if (typeof COLLECTIONS !== 'undefined') {
      const col = COLLECTIONS.find((c) => c.registryLabel && (c.registryLabel.toLowerCase() === s || (c.label || '').toLowerCase() === s));
      if (col) return col.registryLabel;
    }
    return null;
  };

  /**
   * A line's segments, each cite with the comma or full stop after it: a cite is drawn as a box, and Chrome would break
   * the line between them. @param {string} line @returns {string[]}
   */
  const segmentsOf = (line) => {
    const parts = splitFormatBInline(line);
    parts.forEach((seg, i) => {
      const stop = i > 0 && parts[i - 1].startsWith('{{ref:') ? /^[,.;:!?…”’"')\]]+/.exec(seg) : null;
      if (stop) { parts[i - 1] += stop[0]; parts[i] = seg.slice(stop[0].length); }
    });
    return parts;
  };

  // Plain text, its \n as <br/>. Here, as an _italic_ or **bold** run can hold a whole stanza.
  const renderText = (str, keyBase) => {
    if (str.indexOf('\n') < 0) return str;
    const out = [];
    str.split('\n').forEach((part, i) => {
      if (i > 0) out.push(<br key={keyBase + 'br' + i} />);
      if (part) out.push(<React.Fragment key={keyBase + 'tx' + i}>{part}</React.Fragment>);
    });
    return out;
  };

  /**
   * What a footnote opens from: its number, or the star of the entry's own. @param {string | number} n @param {any} key
   */
  const footnoteMark = (n, key) => (
    <span
      key={key}
      className="fn-ref"
      data-fn-num={n}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-label={n === '*' ? 'Footnote' : `Footnote ${n}`}
      onClick={() => setNote({ num: n })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setNote({ num: n });
        }
      }}
      title={n === '*' ? 'Footnote' : `Footnote ${n}`}
    >
      {n}<i className="fn-tap" aria-hidden="true" />
    </span>
  );

  // `line` is the WHOLE paragraph, so a mark that closes after a line break still pairs.
  const renderLine = (line, consumeRef) => {
    const parts = segmentsOf(line);
    return parts.map((seg, si) => {
      if (!seg) return null;
      if (seg.startsWith('**') && seg.endsWith('**')) return <strong key={si}>{renderLine(seg.slice(2, -2), consumeRef)}</strong>;
      if (seg.startsWith('_') && seg.endsWith('_')) return <em key={si}>{renderLine(seg.slice(1, -1), consumeRef)}</em>;
      const attrMatch = seg.match(/^\[From ["“”](.+?)["“”]\s*~\s*(.+?)\]$/);
      if (attrMatch && onInAppLink) {
        const title = attrMatch[1];
        const collection = _attrCollectionLabel(attrMatch[2]);
        if (collection) {
          // The tap takes along the passage this source line closes, so the letter opens ON it. The paragraph comes
          // from data-hl-key at the tap.
          const sourceTarget = (/** @type {any} */ ev) => {
            const host = ev && ev.currentTarget && ev.currentTarget.closest ? ev.currentTarget.closest('[data-hl-key]') : null;
            const at = host ? /:(\d+)$/.exec(host.getAttribute('data-hl-key') || '') : null;
            const pi = at ? blockIndexOf(entry.paragraphs, Number(at[1])) : -1;   // the key names the paragraph's id
            const excerpt = pi >= 0 ? passageTextBefore(entry.paragraphs, pi) : '';
            return excerpt ? { collection: collection, letterTitle: title, excerpt } : { collection: collection, letterTitle: title };
          };
          return (
            <span
              key={si}
              className="letter-link-ref"
              role="link"
              tabIndex={0}
              onClick={(ev) => onInAppLink(
                sourceTarget(ev),
                { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null }
              )}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                onInAppLink(
                  sourceTarget(e),
                  { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null }
                );
              }}
              title={'Open "' + title + '" in ' + collection}
            >
              {seg}
            </span>
          );
        }
      }
      const refMatch = seg.match(/^\{\{ref:([^}]+)\}\}(.*)$/);
      if (refMatch) {
        const ref = refMatch[1].trim();
        const info = consumeRef();
        if (info && footnotesMode && !info.trailing && info.num != null) {
          return <React.Fragment key={si}>{footnoteMark(info.num, si)}{refMatch[2]}</React.Fragment>;
        }
        return (
          <span key={si} className={'cite-hold' + (refMatch[2] ? ' has-stop' : '')}>
            <a className="wtlb-cite" href="#" aria-haspopup="dialog" onClick={(e) => { e.preventDefault(); openCite(inItsEdition(ref)); }}>
              ({ref})
            </a>
            {refMatch[2]}
          </span>
        );
      }
      const noteMatch = seg.match(NOTE_RE);
      if (noteMatch) return footnoteMark(noteMatch[1], si);
      const navMatch = seg.match(/^\{\{nav:([^:]+):(\d+)\}\}$/);
      if (navMatch) {
        const bookId = navMatch[1], ch = parseInt(navMatch[2], 10);
        return (
          <a key={si} className="fn-link" href="#" onClick={(e) => { e.preventDefault(); onNavToChapter(bookId, ch, entry.title); }}>
            [{defaultBookTitle(bookId)} {ch}]
          </a>
        );
      }
      return <React.Fragment key={si}>{renderText(seg, 's' + si)}</React.Fragment>;
    });
  };

  /**
   * A centred paragraph, each line a block of its own, so one that wraps is told from the next: Chrome balances nothing
   * in a block with a
   * <br>. A run over several lines is a run on each. The <br> stays: marks, copying and find count on it.
   * @param {string} text @param {() => any} consumeRef @returns {any[][]}
   */
  const linesOf = (text, consumeRef) => {
    /** @type {any[][]} */ const lines = [[]];
    segmentsOf(text).forEach((seg, si) => {
      if (!seg) return;
      const mark = seg.startsWith('**') && seg.endsWith('**') ? 2 : seg.startsWith('_') && seg.endsWith('_') ? 1 : 0;
      const Run = mark === 2 ? 'strong' : mark ? 'em' : React.Fragment;
      const runs = mark ? linesOf(seg.slice(mark, -mark), consumeRef) : seg.startsWith('{{') || seg.indexOf('\n') < 0 ? [renderLine(seg, consumeRef)] : seg.split('\n');
      runs.forEach((run, i) => {
        if (i) lines.push([]);
        if (run.length) lines[lines.length - 1].push(<Run key={si}>{run}</Run>);
      });
    });
    return lines;
  };

  // On a topic there is ONE Back: the ‹ goes where it was opened from, else to Answers.
  const ansBack = !isAns ? null
    : backHint ? { onBack, label: backHint.volumeLabel ? backHint.volumeLabel + ' · ' + backHint.title : backHint.title }
      : navBack;
  const srcMeta = { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null };
  const ansPage = isAns ? (
    <AnswersTopic
      entry={entry} entries={answers ? answers.entries : null} meta={ansMeta} metaAll={ansMetaAll} metaFailed={ansMetaFailed}
      site={typeof ANSWERS_SITE_META !== 'undefined' ? ANSWERS_SITE_META : null}
      ready={ansReady} inert={inert} ts2={answersLayoutClass(fontScale, false).includes('ans-ts2')} landedPara={landedPara}
      mainRef={wtlbMainRef}
      nav={answers || {}} journal={<JournalHere {...journal} alone />}
      act={{
        cite: openCite,
        jump: jumpToPara,
        letter: (target) => { if (onInAppLink) onInAppLink({ ...target, collection: _attrCollectionLabel(target.collection) || target.collection }, srcMeta); },
        // a source chip opens its letter ON the passage it closes, and flashes it (n5-01)
        source: (pi) => {
          const parts = /^~ \[From ["“”](.+?)["“”]\s*~\s*(.+?)\]$/.exec(String((entry.paragraphs[pi] && entry.paragraphs[pi].text) || '').trim());
          const collection = parts ? _attrCollectionLabel(parts[2]) : null;
          if (!parts || !collection || !onInAppLink) return;
          const excerpt = passageTextBefore(entry.paragraphs, pi);
          onInAppLink(excerpt ? { collection, letterTitle: parts[1], excerpt } : { collection, letterTitle: parts[1] }, srcMeta);
        },
      }}
    />
  ) : null;

  return (
    <ScreenLayout
      className={isAns ? answersLayoutClass(fontScale, true) : undefined}
      placeKey={(volKey || '') + ':' + (entry && entry.id)}
      navChildren={LibraryNav({
        // The ‹ leads to what opened this page (screen-routes _navBack), else up to the contents, named by partLabel.
        // onHome, not onBack: that is the pill's.
        onBack: ansBack ? ansBack.onBack : navBack ? navBack.onBack : onHome,
        backLabel: ansBack ? ansBack.label : navBack ? navBack.label : (partLabel || 'Index'),
        arrows: pageArrows(ends),
        reading: true,
        chapterBookmark: entry ? { hlKey: 'wtlb:' + keyId, label: entry.title || (partLabel ? partLabel + ' — Entry ' + entry.num : 'Bookmark') } : null,
        onSettings, onHistory, onSearch, theme, onThemeChange,
      })}
    >
      {isAns ? ansPage : <>
      <BackHintPill backHint={backHint} onClick={onBack}>{miniTitle}</BackHintPill>
      {!backHint && miniTitle ? <div className="mini-title-anchor">{miniTitle}</div> : null}

      {/* Plain black, no banner (Corbin 2026-11-01), like every reading page. */}
      <header className="hero" ref={heroRef}>
        <div className="hero-content">
          <HeroPlace onOpen={partLabel ? onHome : null} opens="Contents" col={partLabel} pos={place} />
          <h1 className="hero-title">{entry.title}</h1>
          {/* as in LetterView */}
          {/* Songs of the Letters (L4): ♪ HEAR IT SUNG beside LISTEN; both pills show a playing state (W3-08). */}
          <LetterListenRow volKey={volKey} letter={entry} collectionLabel={partLabel || null} showSongs={showSongs} />
        </div>
      </header>

      {/* data-copy-key: words copied outside the paragraphs still name this entry (utils/passage-copy.js) */}
      <div className="page-wrapper" data-copy-key={'wtlb:' + keyId}>
        <div className="content-layout">
          {/* data-mark-entry, -blocks: for stores/corpus-mark-remap.js */}
          <div className="letter-body" ref={wtlbMainRef} data-mark-entry={wtlbHlPrefix(keyId)} data-mark-blocks={entry.paragraphs.length}>
            {entry.paragraphs.map((p, pi) => {
              const paraRefs = refAnalysis.perParagraph[pi] || [];
              let refCursor = 0;
              const consumeRef = () => paraRefs[refCursor++];
              return (
                <p
                  key={keyId + ":" + pi}
                  style={p.align === 'justify' ? undefined : { textAlign: p.align }}
                  className={(p.align === 'center' ? 'letter-poetry' : p.align === 'justify' ? 'letter-para is-justify' : 'letter-para') + (p.small ? ' seg-small' : '') + (landedPara === pi ? ' pulse' : '')}
                  data-hl-key={wtlbHlKey(keyId, blockId(p, pi))}
                  data-hl-dom={true}
                >
                  <StaticSubtree>
                    {p.align !== 'center' ? renderLine(p.text, consumeRef) : linesOf(p.text, consumeRef).map((line, li, all) => (
                      <span key={li} className="entry-line">{line}{li < all.length - 1 ? <br /> : null}</span>
                    ))}
                  </StaticSubtree>
                </p>
              );
            })}

            {/* Reading-end sentinel: end of body text, before footnotes/nav. */}
            <div className="reading-end" />

            {/* text-plain D05: no ✦ divider; the gap keeps its space (Corbin 2026-11-26) */}
            <div className="reading-end-gap" aria-hidden="true" />

            {/* Its Next card is right under this, so the row has none. */}
            {markAsReadEnabled && onMarkRead && isRead ? <>
              <ReadingEndRow mark={{ read: !!isRead(entry.id), onMark: () => onMarkRead(), onUndo: onUnmark }} />
              <ReadingTip unitKey={entry.id} finished={!!isRead(entry.id)} inert={inert} />
            </> : null}

            {footnotesMode && <FootnoteListSection key={entry.id} page={entry.id} footnotes={footnotes} lookup={lookupVerse} onRef={openCite} onSeeInText={(num) => setNote({ num, from: 'list' })} onGoToRef={goToScriptureRef} />}

            {/* The website's topics, songs, recordings and films, above Previous and Next. */}
            <div className="related-section">
              <JournalHere {...journal} />
              <RelatedGroups of={entry} id={entry.id} from={journal.from} onInAppLink={onInAppLink} onNavigateToLink={onNavigateToLink} />
              <LetterSongsCard volKey={volKey} letterId={entry.id} letterTitle={entry.title} showSongs={showSongs} unit={noun} />
              <LetterWebLinks letter={entry} />
            </div>

            <EndNav />
          </div>
        </div>
      </div>
      </>}

      {/* The timings count in the CORPUS's text, as the drawn one changes (the footnote setting, line breaks, the Bible landing);
offsetMapFn brings them onto what is on the screen. */}
      {/* Opened from a search: the words marked, and the pill that steps through them. Only on the page being read. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={entry.id} mainRef={wtlbMainRef} noun={partLabel === 'Answers' ? 'topic' : noun} keyPrefix={wtlbHlPrefix(keyId)} />}
      <JournalHereMenu {...journal} />
      {!inert && <ReadAlongHighlight volKey={volKey} letterId={entry.id} mainRef={wtlbMainRef} onListen={AudioPlayer.hasAudio(volKey, entry.id) ? () => AudioPlayer.playLetter({ volKey, letter: entry, collectionLabel: partLabel || null }) : null} hlKeyFn={readAlongKey} readAlongOn={readAlongOn} readAlongFollow={readAlongFollow} offsetMapFn={paraOffsetMap} seekTo={landedPara >= 0 ? paraKey(keyId, entry.paragraphs, landedPara) : null} seekOffset={landedOff} />}

      {/* The card floats on <body>, so a page beside the one being read would put a second one there. */}
      {!inert && <NoteCard id="wtlb-note" item={note} footnotes={footnotes} lookup={lookupVerse} onClose={() => setNote(null)} onGoToRef={goToScriptureRef}
        onInAppLink={onInAppLink ? (/** @type {any} */ link) => { setNote(null); onInAppLink(link, { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null, sourceNote: note }); } : null} />}
    </ScreenLayout>
  );
}
