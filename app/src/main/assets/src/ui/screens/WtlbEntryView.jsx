/** @jsx h */
/** @jsxFrag Fragment */
/* ═══════════════════════════════════════════════════════════════════════
   WtlbEntryView — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { h, Fragment } from '../jsx-h.js';
import { splitFormatBInline } from '../../utils/format-b-inline.js';
import { formatBOffsetMap, formatBRefScan, NOTE_RE } from '../../utils/format-b-dom-text.js';
import { AudioPlayer } from '../../utils/audio-player.js';
import { excerptLanding } from '../../utils/excerpt-landing.js';
import { landingRange, scrollLandingIntoView, markLanding, clearLanding } from '../../utils/landing-mark.js';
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
import { markedWordsDrawn } from '../../renderer/mark-keys.js';
import { useAnswersMetaState, answersLayoutClass } from '../components/AnswersParts.jsx';
import { passageTextBefore } from '../../utils/answers-contents.js';
import { answersAnchorPara, answersMetaFor } from '../../utils/answers-sections.js';
import { highlightExcerptInDom } from '../../utils/highlight.jsx';
import { BackHintPill } from '../components/BackHintPill.jsx';
import { MiniTitleBand, stickyCover, HAND } from '../components/MiniTitleBand.jsx';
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

/** The key of the paragraph at position `index` (address stage: a key names the paragraph's id, not its place).
 * @param {string} keyId the entry's (keyIdOf) @param {any[] | undefined} paragraphs @param {number} index */
function paraKey(keyId, paragraphs, index) {
  return wtlbHlKey(keyId, blockId((paragraphs || [])[index], index));
}

/** Readable fallback for a {{nav:bookId:ch}} target before the lazy Bible
    corpus loads — "esther" → "Esther". BOOKS[id].title is preferred when
    available; this only keeps the inline link from showing a raw lowercase id. */
function _prettyBookId(id) {
  return String(id).split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** The Range over one of his marks as a paragraph has it painted, all its pieces there; null where it is not.
 *  @param {Element} el @param {string | undefined} gid @returns {Range | null} */
function markedRange(el, gid) {
  const on = gid ? [...el.querySelectorAll('mark[data-group-id]')].filter((m) => m.getAttribute('data-group-id') === gid) : [];
  if (!on.length) return null;
  const r = document.createRange();
  r.setStartBefore(on[0]);
  r.setEndAfter(on[on.length - 1]);
  return r;
}

export function WtlbEntryView(props) {
  const { entry, volKey, partLabel, onHome, onSearch, onSettings, onHistory, onNavToChapter, theme, onThemeChange, onMarkRead, onUnmark, isRead, readTrackKey, markAsReadEnabled, scripturesDict, footnotesMode, backHint, onBack, navBack = null, onInAppLink, onNavigateToLink, onWriteInJournal, readAlongOn = true, readAlongFollow = true, showSongs = true, surpriseAnchor = null, fontScale = '1', answers = null } = props;
  const keyId = keyIdOf(entry.id, volKey);   // which text this is: three of them are an "introduction"
  // Beside the page being read (or drawn for a tab's picture) it shows everything and does nothing (ui/pager/page-context.js).
  const inert = !usePageActive();
  const ends = usePageEnds();
  // An Answers topic (AOGCG f07-f11) draws its own page (AnswersTopic.jsx) from its sidecar, plain
  // until ANSWERS_META lands: the body waits up to 300 ms for it, then paints plain and is decorated
  // in place when it arrives.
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
  // Drawn once, it stays drawn: a page beside is whole at once, and does not wait again when it becomes the page being read.
  const ansDrawn = React.useRef(false);
  const ansReady = !isAns || inert || !!ansMetaAll || ansWaited || ansDrawn.current;
  ansDrawn.current = ansDrawn.current || (isAns && ansReady);
  const ansDecorated = !!ansMetaAll;
  // the body's keyed paragraphs mount late (and again decorated): the annotation pass re-runs over them
  React.useEffect(() => {
    if (!isAns || inert || !ansReady) return;
    markedWordsDrawn();
  }, [isAns, inert, ansReady, ansDecorated, entry.id]);
  /* The one note open on this page: a cited passage, with the edition the site's own link opens (Answers' refMeta, O2),
     or a footnote by its number (NoteCard.jsx). */
  const [note, setNote] = React.useState(/** @type {import('../components/NoteCard.jsx').NoteItem | null} */ (null));
  const journal = { card: { type: 'letter-card', volKey, letterId: entry.id }, from: { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null }, onNavigateToLink, onWriteInJournal };
  // A passage opened from its card: navigateToLink owns the verse's flash, the "Back to …" pill and Android Back.
  const goToScriptureRef = onNavigateToLink ? (/** @type {any} */ endpoint) => {
    setNote(null);
    onNavigateToLink(endpoint, { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null, sourceNote: note });
  } : null;
  const wtlbMainRef = React.useRef(null);
  /* The entry's title: the voice's place before its first timed row (the
     read-along lead-in, 2026-09-22). */
  // A LANDING (a search hit's matched words — use-search.js excerptAnchor):
  // find the paragraph whose text holds the excerpt's head in the search
  // index's own domain ({{refs}} removed, whitespace squashed — index-builder
  // pushEntryCollection), scroll it, pulse it, and hand its hl-key to
  // ReadAlongHighlight as `seekTo` so a playing recording of THIS entry goes
  // there too. Shorter heads are tried: the excerpt may run past the paragraph.
  const [landedPara, setLandedPara] = React.useState(/** @type {number} */ (-1));
  const [landedOff, setLandedOff] = React.useState(/** @type {number | null} */ (null));   // where in it the words start (corpus domain, ≈ the rows')
  // An Answers topic's Contents sheet (AnswersContents.jsx) jumps to a section or passage:
  // the paragraph comes to the top of the scroller, clear of a sticky "Back to" pill when one
  // is showing (measured, not guessed), and glows like a search landing. One-shot and
  // reader-initiated, the same class of write as that landing.
  /* search200 UX B10 (1): an entry landed on mid-way names itself in a band pinned under
     the top bar once this hero has scrolled away (MiniTitleBand), in the hero's words. */
  const heroRef = React.useRef(null);
  // (An Answers topic names itself in its running head instead.)
  // s23.7: the hero and the band name the entry in the same words (an entry with no number keeps no dangling " · ")
  const col = typeof COL_BY_KEY !== 'undefined' ? COL_BY_KEY.get(volKey) : null, place = itemNumber(col, entry.num), noun = itemNoun(col, 1);
  const miniTitle = isAns ? null : (
    <MiniTitleBand heroRef={heroRef} pageKey={entry.id} title={entry.title}
      eyebrow={[partLabel, place].filter(Boolean).join(' · ')} />
  );
  const jumpTimerRef = React.useRef(/** @type {any} */ (null));
  React.useEffect(() => () => clearTimeout(jumpTimerRef.current), []);
  // opts.el: the element to bring up (an Answers heading); opts.pulse false: no glow (a section jump).
  const jumpToPara = React.useCallback((/** @type {number} */ index, /** @type {{ pulse?: boolean, el?: HTMLElement | null }} */ o = {}) => {
    let el = o.el || (wtlbMainRef.current && /** @type {HTMLElement|null} */ (wtlbMainRef.current.querySelector(`[data-hl-key="${paraKey(keyId, entry.paragraphs, index)}"]`)));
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
  // v01-03: a landing belongs to its entry. The instance is reused (no key) for the
  // next entry, and the landing effect below returns early for an anchor made for
  // another entry - before anything reset these - so the next entry's paragraph at
  // the same index pulsed and a playing recording sought there. LetterView resets
  // its own on every letter change the same way. Declared first: on a change that
  // brings a new landing, the reset runs and then the landing sets the new place.
  React.useEffect(() => { setLandedPara(-1); setLandedOff(null); }, [keyId]);
  // A SECTION landing (aogcg 1b): a link to answersonlygodcangive.com/Topic#Section names a heading
  // by its MediaWiki anchor (answers-sections.js answersAnchorPara: the sections sidecar once loaded,
  // the topic's own headings until then). The heading comes to the top the way the Contents sheet's
  // jump brings it (jumpToPara: the same one-shot, reader-initiated write). No heading: the top.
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
    // A title named (search200 B5, the S22 look): the landing is the entry's top, where its title is. No
    // paragraph is landed on, pulsed or sought, though the excerpt (the text's first words) would find one.
    if (surpriseAnchor.top) {
      const topTimer = setTimeout(() => {
        const sc = wtlbMainRef.current && wtlbMainRef.current.closest('.screen-scroll');
        if (sc && typeof sc.scrollTo === 'function') sc.scrollTo({ top: 0, behavior: scrollBehavior() });
      }, 150);
      return () => clearTimeout(topTimer);
    }
    const squash = (s) => String(s || '').replace(/\{\{[^}]+\}\}/g, ' ').replace(/\s+/g, ' ').trim();
    // (excerptLanding: head then TAIL at every length — the engine's cut can
    // open with the previous paragraph's last words, read-along find 2026-09-22.)
    const excerpt = squash(surpriseAnchor.text);
    const paras = entry.paragraphs || [];
    // A saved mark names its paragraph (Saved answers, O5): that one, not the first with the same words.
    const para = surpriseAnchor.para;
    const terms = surpriseAnchor.find && surpriseAnchor.find.terms;
    // The paragraph named, the excerpt still placing the words within it (reading2-4: as LetterView does), so the
    // read-along's seek starts at the landed words and not at the paragraph's head.
    const inPara = Number.isInteger(para) && para >= 0 && para < paras.length
      ? (excerpt ? excerptLanding(excerpt, [squash(paras[para] && paras[para].text)], terms) : { index: -1, off: null }) : null;
    const { index: found, off } = inPara ? { index: para, off: inPara.index === 0 ? inPara.off : null }
      : excerptLanding(excerpt, paras.map((p) => squash(p && p.text)), terms);
    if (found < 0) return;
    setLandedPara(found);
    setLandedOff(off);
    const land = () => {
      const el = wtlbMainRef.current && wtlbMainRef.current.querySelector(`[data-hl-key="${paraKey(keyId, entry.paragraphs, found)}"]`);
      if (!el) return;
      // the landed words: a tall paragraph centres on them, and a landing that named its paragraph marks them (F1)
      const range = markedRange(el, surpriseAnchor.mark) || landingRange(el, excerpt);
      scrollLandingIntoView(el, range, scrollBehavior());
      if (Number.isInteger(para)) markLanding(range);
    };
    let timer = setTimeout(land, 150);
    // A topic's sidecar that comes meanwhile (a slow line) lays the text anew and stops the page on its way: on to the words, unless he has taken it over.
    const again = () => { clearTimeout(timer); timer = setTimeout(land, 150); };
    const his = () => window.removeEventListener('vot-hl-dom', again);
    window.addEventListener('vot-hl-dom', again);
    HAND.forEach((t) => window.addEventListener(t, his, { capture: true, passive: true }));
    const fadeTimer = setTimeout(() => { setLandedPara(-1); setLandedOff(null); clearLanding(); his(); }, 4000);
    return () => {
      clearTimeout(timer); clearTimeout(fadeTimer); clearLanding(); his();
      HAND.forEach((t) => window.removeEventListener(t, his, true));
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

  /** A cite's passage in the edition the website's own link opens ("Romans 10:4 (CJB)"); the text keeps the cite as it is.
   *  @param {string} ref */
  const inItsEdition = (ref) => (entry.versions && entry.versions[ref] ? ref + ' (' + entry.versions[ref] + ')' : ref);

  // Pre-scan paragraphs for scripture refs (shared with the link excerpt
  // picker, which has to render the same footnote numbers).
  const refAnalysis = React.useMemo(() => formatBRefScan(entry.paragraphs, footnotesMode),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- identity-based cache key: entry.paragraphs is corpus data (read-only after boot); keyId uniquely identifies the entry, so [keyId, footnotesMode] is sufficient. Using [entry, ...] would force re-memoize on any parent re-render that hands a fresh object literal.
    [keyId, footnotesMode]);
  /* The numbered passages as a letter keeps its footnotes, and the entry's own: a letter the website links to there, under a star. */
  const footnotes = React.useMemo(() => ({ ...Object.fromEntries(refAnalysis.orderedRefs.map((ref) => [refAnalysis.refNumMap[ref], { type: 'scripture', ref: inItsEdition(ref) }])), ...entry.footnotes }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entry.versions is corpus data, and refAnalysis is made anew for each entry
    [refAnalysis, entry.footnotes]);

  // One projection per paragraph, rebuilt only when something the render
  // branches on actually changes. refAnalysis is the same pre-scan the renderer
  // consumes, so the numbers here are the numbers on screen.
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
    // WTLB_SCRIPTURES rides the VOT corpus. A WTLB-family entry from another
    // corpus (Answers) can render before it lands, so read it guarded.
    const dict = scripturesDict || (typeof WTLB_SCRIPTURES !== 'undefined' ? WTLB_SCRIPTURES : {});
    // SC6: fall back to the global BOOKS corpus when neither the per-entry nor
    // the WTLB scripture dict carries the ref, so a dict-miss resolves instead
    // of rendering "not available" (the SC1 fix pre-loads BOOKS on the WTLB
    // index; lookupVersesFromBooks returns null if it isn't loaded yet).
    return perEntry[ref] || dict[ref] || lookupVersesFromBooks(ref) || null;
  };
  // The website links some of the Answers' passages to another edition: that edition's words where the dictionary has them
  // (its name never stands over other words), else the NKJV's, with the site's own page named under them.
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
    // Answers attributions also cite Rebuke / Flock / Timothy / WTLB / Holy Days
    // excerpts, by the collection's label or registryLabel.
    if (typeof COLLECTIONS !== 'undefined') {
      const col = COLLECTIONS.find((c) => c.registryLabel && (c.registryLabel.toLowerCase() === s || (c.label || '').toLowerCase() === s));
      if (col) return col.registryLabel;
    }
    return null;
  };

  /** A line's segments, a cite with the comma or full stop that follows it: a cite is drawn as one box, and Chrome would
   *  break a line between the two. @param {string} line @returns {string[]} */
  const segmentsOf = (line) => {
    const parts = splitFormatBInline(line);
    parts.forEach((seg, i) => {
      const stop = i > 0 && parts[i - 1].startsWith('{{ref:') ? /^[,.;:!?…”’"')\]]+/.exec(seg) : null;
      if (stop) { parts[i - 1] += stop[0]; parts[i] = seg.slice(stop[0].length); }
    });
    return parts;
  };

  // Render a plain-text run, converting soft line breaks (\n) to <br/>. Because
  // a _italic_/**bold** span can wrap a whole stanza, its breaks live INSIDE the
  // <em>/<strong>; this fragmenting happens here in the leaf text segments so the
  // breaks land wherever the run sits in the recursion.
  const renderText = (str, keyBase) => {
    if (str.indexOf('\n') < 0) return str;
    const out = [];
    str.split('\n').forEach((part, i) => {
      if (i > 0) out.push(<br key={keyBase + 'br' + i} />);
      if (part) out.push(<React.Fragment key={keyBase + 'tx' + i}>{part}</React.Fragment>);
    });
    return out;
  };

  /** The mark a footnote opens from: its number, or the star of a note of the entry's own. @param {string | number} n @param {any} key */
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

  // `line` is now the WHOLE paragraph text (with \n soft breaks), not one line —
  // so _italic_/**bold** markers that close after a line break still pair (the
  // splitter matches across \n). renderText turns the breaks back into <br/>.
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
          // The tap carries the passage this source line closes, so the letter opens ON it and
          // flashes it (pendingHighlight) instead of at its top (improvement sweep n5-01). The
          // paragraph index comes from the host's data-hl-key at tap time: no render plumbing.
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
        // BOOKS is the LAZY Bible corpus (var in bundle-a-bible.js), undeclared
        // until __loadBibleCorpus resolves. A bare BOOKS[bookId] throws a
        // ReferenceError here on a cold-boot WTLB read (VolumesHome pre-fires
        // only the VOT corpus) — the `?.` does NOT guard the base identifier.
        // Guard with typeof; fall back to a readable book name until it loads.
        const bookTitle = (typeof BOOKS !== 'undefined' && BOOKS[bookId]?.title) || _prettyBookId(bookId);
        return (
          <a key={si} className="fn-link" href="#" onClick={(e) => { e.preventDefault(); onNavToChapter(bookId, ch, entry.title); }}>
            [{bookTitle} {ch}]
          </a>
        );
      }
      return <React.Fragment key={si}>{renderText(seg, 's' + si)}</React.Fragment>;
    });
  };

  /** A centred paragraph's lines, each to be a block of its own as a line of a Letter's poem is (app.css .entry-line), so that
   *  one that wraps is told from the next: Chrome balances nothing in a block with a <br>. An _italic_ or **bold** run over
   *  several lines is a run on each. The <br> stays, last in its line: marks, copying and find read the same words and breaks.
   *  @param {string} text @param {() => any} consumeRef @returns {any[][]} */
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

  // ONE Back on an Answers topic (U5): the nav ‹ goes where the old "Back to …" pill went (the
  // letter or list it was opened from, or the results), else to Answers.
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
      findOn={!!(surpriseAnchor && surpriseAnchor.find && surpriseAnchor.letterId === entry.id)}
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
        // onHome — NOT onBack. onBack is the in-content back-hint pill.
        // C2-C [C3]: the label names the REAL destination like every sibling
        // reading screen does (LetterView says its volume, ChapterView says
        // its book). 'Index' described a generic noun, not a place — the
        // index this returns to is Words To Live By: Part One / The Blessed /
        // Regarding The Holy Days, which partLabel already carries.
        // navBack (screen-routes _navBack): back to the results, or to the page that opened this one; else up to the contents.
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
          {/* Streaming audio entry — see LetterView's hero pill note (manifest
              rides the same lazy corpus bundle; inert peeks keep the pill for
              pixel parity, it can never fire there). */}
          {/* Songs of the Letters (L4): ♪ HEAR IT SUNG beside LISTEN; both pills show a playing state (W3-08). */}
          <LetterListenRow volKey={volKey} letter={entry} collectionLabel={partLabel || null} showSongs={showSongs} />
        </div>
      </header>

      {/* data-copy-key: words copied from this entry outside its paragraphs still name it (utils/passage-copy.js). */}
      <div className="page-wrapper" data-copy-key={'wtlb:' + keyId}>
        <div className="content-layout">
          {/* data-mark-entry/-blocks: marks a corpus edit moved go back to their words (stores/corpus-mark-remap.js, n4-02) */}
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

            {/* An entry ends as a letter does. Its Next card is right under this, so the row has no Next of its own. */}
            {markAsReadEnabled && onMarkRead && isRead ? <>
              <ReadingEndRow mark={{ read: !!isRead(entry.id), onMark: () => onMarkRead(), onUndo: onUnmark }} />
              <ReadingTip unitKey={entry.id} finished={!!isRead(entry.id)} inert={inert} />
            </> : null}

            {footnotesMode && <FootnoteListSection key={entry.id} page={entry.id} footnotes={footnotes} lookup={lookupVerse} onRef={openCite} onSeeInText={(num) => setNote({ num, from: 'list' })} onGoToRef={goToScriptureRef} />}

            {/* End matter, a letter's own: the website's topics, the songs made from this entry (L4), its recordings and films.
                vot-ui letter-end: above Prev/Next, so an entry ends on Next entry as a letter does (U01.3). */}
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

      {/* Read-along. Format B timings are stored in the CORPUS offset domain,
          because the rendered one is not stable — it moves with the footnote
          route, with every soft line break, and with whether the lazy Bible
          corpus has landed (a nav link reads "Songofsolomon" until it does).
          offsetMapFn projects onto whatever is on screen right now, which is
          what lets these entries paint a line at a time instead of washing a
          whole paragraph. Both halves are separately gated in Settings.  */}
      {/* Opened from search: every place the words appear, marked, and the pill
          that steps between them. Live pane only, like the read-along. */}
      {!inert && <FindInUnit anchor={surpriseAnchor} unitId={entry.id} mainRef={wtlbMainRef} noun={partLabel === 'Answers' ? 'topic' : noun} keyPrefix={wtlbHlPrefix(keyId)} />}
      <JournalHereMenu {...journal} />
      {!inert && <ReadAlongHighlight volKey={volKey} letterId={entry.id} mainRef={wtlbMainRef} onListen={AudioPlayer.hasAudio(volKey, entry.id) ? () => AudioPlayer.playLetter({ volKey, letter: entry, collectionLabel: partLabel || null }) : null} hlKeyFn={readAlongKey} readAlongOn={readAlongOn} readAlongFollow={readAlongFollow} offsetMapFn={paraOffsetMap} seekTo={landedPara >= 0 ? paraKey(keyId, entry.paragraphs, landedPara) : null} seekOffset={landedOff} />}

      {/* The card floats on <body>, so a page beside the one being read would put a second one there. */}
      {!inert && <NoteCard id="wtlb-note" item={note} footnotes={footnotes} lookup={lookupVerse} onClose={() => setNote(null)} onGoToRef={goToScriptureRef}
        onInAppLink={onInAppLink ? (/** @type {any} */ link) => { setNote(null); onInAppLink(link, { sourceLetterTitle: entry.title, sourceVolumeLabel: partLabel || null, sourceNote: note }); } : null} />}
    </ScreenLayout>
  );
}
