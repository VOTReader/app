/* ═══════════════════════════════════════════════════════════════════════
   SrchCard — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { editionBookId, translationLabel, wordsOf, translateVerse, loadTranslation, holdTranslation, isTranslationLoaded } from '../../data/translations.js';
import { kjvVisitEdition } from '../../utils/kjv-visit.js';
import { chapterName, psalmName } from '../../utils/chapter-name.js';
import { chapterHeading } from '../../utils/chapter-heading.js';
import { placeName } from '../../utils/reading-order.js';
import { recall, remember, docKey } from './srch-memory.js';
import { formsToMark } from '../../utils/marked-forms.js';
import { snippetText, markSpans } from './SrchSnippet.jsx';
import { UiIcon } from './UiIcon.jsx';
import { ListGroup, ListRow } from './UiParts.jsx';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { endpointFor } from '../../utils/scripture-web/vot-citations.js';
import { citedBy } from '../../utils/scripture-web/verse-cites.js';
import { CitedByKind } from './CitedByKind.jsx';
import { countOf } from '../../utils/download-tree.js';

/* What one unit of a kind is called in "3 more passages in this letter": the kinds
   whose one doc is a whole letter, entry, topic or study chapter, so its text can
   say the words in more than one place. A verse is one place by definition. */
export const PLACE_UNIT = {
  letter: 'letter',
  wtlb: 'entry',
  blessed: 'entry',
  'holy-day': 'letter',
  answers: 'topic',
  'bible-study': 'chapter',
};

/* A heading badge longer than `max` is cut at the last space at or before it, not mid-word (search200 audit 252);
   one word longer than `max` is cut in it. Pure. */
export function cutAtWord(/** @type {string} */ s, /** @type {number} */ max) {
  if (s.length <= max) return s;
  const sp = s.lastIndexOf(' ', max);
  return s.slice(0, sp > 0 ? sp : max).replace(/[\s,;:·-]+$/u, '') + '…';
}

/* The collection a reprint is filed in ("Answers Only God Can Give"), from the screen's grouping globals; the kind's
   badge label when they are absent. */
function collectionOf(/** @type {any} */ doc) {
  const key = typeof srchGroupKey === 'function' ? srchGroupKey(doc) : '';
  const meta = key && typeof SRCH_GROUP_META === 'object' && SRCH_GROUP_META ? SRCH_GROUP_META[key] : null;
  if (meta && meta.label) return meta.label;
  const kind = typeof SRCH_KIND_LABEL === 'object' && SRCH_KIND_LABEL ? SRCH_KIND_LABEL[doc.kind] : null;
  return (kind && kind.label) || 'another collection';
}

/* "Also in N places" did not say what a place is (search200 audit 144): the row names the collections the passage
   is also in, in the reprints' order. One collection held twice says so; past three, the first two and a count. */
export function alsoInLabel(/** @type {any[]} */ reprints) {
  const names = [];
  for (const r of reprints) { const c = collectionOf(r.doc); if (!names.includes(c)) names.push(c); }
  if (names.length === 1) return reprints.length === 1 ? 'Also in ' + names[0] : 'Also ' + reprints.length + ' times in ' + names[0];
  const shown = names.length > 3 ? names.slice(0, 2).concat([(names.length - 2) + ' more']) : names;
  return 'Also in ' + shown.slice(0, -1).join(', ') + ' and ' + shown[shown.length - 1];
}

/**
 * The words a card marks. Merge the engine's per-result matched terms (MiniSearch only — the
 * doc-side words a fuzzy/prefix search actually hit, e.g. typed "sheperd" matched "shepherd")
 * into the query-level term list, so a typo-corrected match still gets its <mark> in the
 * snippet. Classic results carry no entry.terms and pass through unchanged. A typed small
 * word's own forms stay out (formsToMark).
 * @param {any} entry @param {string[]} terms @param {string[] | undefined} stopTyped
 */
export function cardTerms(entry, terms, stopTyped) {
  return (entry && entry.terms && entry.terms.length)
    ? (terms || []).concat(formsToMark(entry.terms.filter((/** @type {string} */ t) => (terms || []).indexOf(t) < 0), terms, stopTyped || []))
    : terms;
}

/** Where a hit's quote opens: a text only the meaning search found (engine.js meaningFirst)
 *  names the passage the model matched (sweep W33). @param {any} entry @param {any} doc */
function cardPlaceStart(entry, doc) {
  return doc && typeof entry.placeStart === 'number' && entry.placeStart >= 0 &&
    entry.placeStart < String(doc.text || '').length ? entry.placeStart : undefined;
}

/** Where a card found by its words quotes its text, which is where its tap opens it (snippet.js landingSpot, 2026-12-23):
 *  a unit's own words, never a place the engine named (cardPlaceStart). @param {any} sm @param {any} entry @param {any} doc @param {string[]} terms */
function cardSpot(sm, entry, doc, terms) {
  return doc && PLACE_UNIT[doc.kind] && doc.text && sm && typeof sm.landingSpot === 'function' ? sm.landingSpot(doc.text, terms || [], entry.terms) : null;
}

/** @type {Record<string, 1>} */
const TITLED = { heading: 1, 'chapter-title': 1, 'letter-title': 1, 'wtlb-title': 1, 'blessed-title': 1, 'holy-day-title': 1, 'answers-title': 1 };

/** What a card quotes from: a title hit its title, a heading its heading, else its text. @param {any} doc */
function cardBody(doc) {
  const titled = Object.prototype.hasOwnProperty.call(TITLED, doc.kind);
  const body = doc.kind === 'heading' ? chapterHeading(doc.bookId, doc.chapterNum, doc.heading || doc.text)
    : (doc.kind === 'chapter-title' && chapterHeading(doc.bookId, doc.chapterNum)) || (titled ? (doc.title || doc.text) : doc.text);
  return { titled, body };
}

/**
 * What a card leads with and where it is filed. Named items (letters / WTLB / Blessed /
 * Holy-Days / studies) lead with their NAME so a result is identifiable at a glance;
 * verses/headings lead with their reference. The location (ref) becomes a muted sub-line
 * when it isn't the name. @param {any} doc
 */
export function cardHeads(doc) {
  const refLine = psalmName(doc.ref || (doc.title || '') + (doc.chapterNum ? ' ' + doc.chapterNum : ''));
  const named = doc.kind !== 'verse' && doc.kind !== 'heading' && doc.kind !== 'chapter-title' && !!doc.title;
  let headline = named ? doc.title : refLine;
  let locLine = (named && refLine && refLine !== doc.title) ? refLine : '';
  // A study's page is called what the study calls it: its own title, then the study and "Part 3" (the index folds
  // the study's name into both).
  const page = doc.kind === 'bible-study' ? placeName(/** @type {any} */ ({ kind: 'study', studyId: doc.letterId, chapterId: doc.studyChapterId })) : null;
  if (page && page.title) {
    headline = page.title;
    locLine = [page.collection, page.sub].filter(Boolean).join(' \u00b7 ');
  }
  // A study note leads with its verse and names the letter it quotes under it (notes-index.js keeps that in `heading`).
  if (doc.kind === 'study-note' && doc.heading) locLine = doc.heading;
  // intuit-fix #82: an entry's ref is its collection and a bare number (index-builder.js "Words To Live By: Part One 71");
  // the card says "· Entry 71" the way a letter's says "· Letter 7". The index keeps its ref (cached indexes hold it).
  const unit = doc.kind === 'letter' ? '' : PLACE_UNIT[doc.kind];
  const bare = unit === 'entry' || unit === 'letter' ? /^(.*\S) (\d+)$/.exec(locLine) : null;
  if (bare) locLine = bare[1] + (unit === 'entry' ? ' \u00b7 Entry ' : ' \u00b7 Letter ') + bare[2];
  return { named, headline, locLine };
}

/**
 * The passage a card shows, as plain words: what Best Matches compares to fold a reprint
 * under its original (srch-reprints.js, search200 UX B10 2). '' with no snippet engine.
 * @param {any} entry @param {string[]} terms @param {string[]} [stopTyped]
 */
export function cardPassage(entry, terms, stopTyped) {
  const doc = entry && entry.doc;
  const sm = /** @type {any} */ (window).VotSearchMini;
  if (!doc || !sm || typeof sm.snippet !== 'function') return '';
  const { titled, body } = cardBody(doc);
  if (!body) return '';
  const at = titled ? undefined : cardPlaceStart(entry, doc);
  return snippetText(sm, body, cardTerms(entry, terms, stopTyped), at, 180, titled || at !== undefined ? null : cardSpot(sm, entry, doc, terms)) || '';
}

/**
 * WHY THIS MATCHED (search200 ideas E, PICKS.md E): the card's one quiet line under its snippet, from the reason
 * snippet.js whyMatched reads off the card's own text when it renders. His name as the text writes it, then the
 * typed one ("YahuShua = Jesus"); the typed word, then the word that matched ("shepherd → pastor"); "KJV wording";
 * "by meaning". '' for no reason (an exact card). Pure.
 * @param {any} why  whyMatched's reason
 * @returns {string}
 */
export function whyLine(why) {
  if (!why || typeof why !== 'object') return '';
  if (why.kind === 'kjv') return 'KJV wording';
  if (why.kind === 'meaning') return 'by meaning';
  const bare = (/** @type {any} */ s) => String(s || '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');   // ("want." is want)
  const from = bare(why.from);
  const to = bare(why.to);
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return '';
  if (why.kind === 'swap') return from.toLowerCase() + ' → ' + to.toLowerCase();
  if (why.kind === 'name') return to + ' = ' + from.charAt(0).toUpperCase() + from.slice(1).toLowerCase();
  return '';
}

/** What a card's why line reads: its title, its heading and its own text (never a KJV wording it quotes instead). @param {any} doc */
function whyText(doc) {
  /** @type {string[]} */
  const parts = [];
  for (const t of [doc.title, doc.heading, doc.text]) if (t && parts.indexOf(String(t)) < 0) parts.push(String(t));
  return parts.join('\n');
}

/**
 * A verse its KJV wording found (the engine's kjvWording, search200 idea A) quotes the KJV words it matched: the
 * edition is fetched and held while the card shows (data/translations.js), and the card reads its own words until
 * the text is in memory. Null for any other card.
 * @param {any} entry
 * @returns {{ edition: string, text: string } | null}
 */
function useKjvWording(entry) {
  const doc = entry && entry.doc;
  const edition = doc && doc.kind === 'verse' && entry.kjvWording && doc.bookId !== 'matthew' ? kjvVisitEdition(doc.translation) : null;
  const [, setTick] = React.useState(0);
  React.useEffect(() => {
    if (!edition) return undefined;
    let live = true;
    const letGo = holdTranslation(edition);
    if (!isTranslationLoaded(edition)) loadTranslation(edition).then(() => { if (live) setTick((t) => t + 1); });
    return () => { live = false; letGo(); };
  }, [edition]);
  if (!edition || !isTranslationLoaded(edition)) return null;
  const text = translateVerse(doc.bookId, doc.chapterNum, { n: doc.verseNum, text: doc.text }, edition);
  return text && text !== doc.text ? { edition, text } : null;
}

/** What they are called: under a verse of Matthew many are the Study Bible's own choice for it (as in ChapterLetters). @param {any} r @param {string} label @param {string} [kinds] */
export const lettersFor = (r, label, kinds = 'Letters') => kinds + (/^matthew/.test((r && r.bookId) || '') ? ' for ' : ' that cite ') + label;

/** The letters that cite a reference, each opening at the citation. @param {{ letters: any[], onOpenCite: any }} props */
export function CitingLetters({ letters, onOpenCite }) {
  return <CitedByKind letters={letters} row={(l) => (
    <button key={l.letterKey} type="button" className="srch-card srch-cite"
      onClick={() => { const to = endpointFor(l.first); if (to && onOpenCite) onOpenCite(to, l.first.excerpt); }}>
      <div className="srch-card-top"><span className="srch-card-ref">{l.title}</span></div>
      <div className="srch-card-loc">{l.collectionName + (l.places > 1 ? ' · ' + countOf(l.places, 'place') : '')}</div>
      <div className="srch-card-snippet">{l.first.excerpt || 'Paragraph ' + (l.first.paragraph + 1)}</div>
    </button>
  )} />;
}

/** What useLettersCiting is asked for a reference; null for one across chapters. @param {any} r */
export const citedPlace = (r) => (r && r.kind === 'ref-bible' && r.bookId && r.chapter && !r.chapterEnd
  ? [{ bookId: String(r.bookId), chapter: Number(r.chapter), verse: r.verseStart || null, verseEnd: r.verseEnd || null }] : null);

/* `also`: the reprints Best Matches folded under this card (search200 UX B10 2), offered in an
   "Also in N places" row after the snippet, each its own tap. `why`: '' for a row whose own line says how all of it
   matched ("Nearest by meaning"), so no card repeats it; left out, a card the typed words did not find as typed says so
   (search200 ideas E/G).
   `place`: what the reader's place in the list is kept by (utils/scroll-place.js PLACES).
   `pick`: a place typed by its name is taken with one tap, its whole card the button (the link sheet).
   `lite`: a card of the page's first few, with no list of the other places its text says the words in. `entry.known`:
   what the reader knows of it ("opened yesterday", SearchScreen). */
export function SrchCard({ entry, terms, onSelect, isDirect, memo = '', where = '', place = undefined, stopTyped = undefined, also = undefined, why = undefined, listenRef = null, onOpenCite = null, lite = false, pick = false }) {
  const doc = (!isDirect && entry && entry.doc) || null;
  // FEAT1 (s-ref): the letters citing this reference (a verse, a range in one chapter, or a whole chapter)
  const citing = useLettersCiting(citedPlace(isDirect && entry ? entry.ref : null));
  const citesKey = citing.key ? 'cites|' + citing.key : '';
  /* The direct card is one component across edits of the box ("John 3:16" to "John 3:17"), so the open state is
     held with the reference it was chosen for: another reference reads its own remembered choice (closed, new). */
  const [citesFor, setCitesFor] = React.useState(() => ({ key: citesKey, open: !!(citesKey && recall(memo, citesKey)) }));
  const citesOpen = citesFor.key === citesKey ? citesFor.open : !!(citesKey && recall(memo, citesKey));
  const toggleCites = () => {
    remember(memo, citesKey, !citesOpen);
    setCitesFor({ key: citesKey, open: !citesOpen });
  };
  const hlTerms = cardTerms(entry, terms, stopTyped);
  const kjv = useKjvWording(doc ? entry : null);
  // Every OTHER place this unit says the words (Brianna, 2026-09-26): a letter's
  // snippet shows one passage, and the passage she was looking for sat three
  // hits further down the same letter with nothing to say it was there.
  const unit = doc ? PLACE_UNIT[doc.kind] : undefined;
  const placeText = unit ? doc.text || '' : '';
  const termsKey = (hlTerms || []).join('\u0001');
  // Why a card the typed words did not find as typed is there (search200 ideas E): read here, for the cards on
  // screen, never in the search.
  const typedKey = (terms || []).join('\n');
  const kjvFound = !!(doc && entry.kjvWording);
  const byMeaning = !!(doc && entry.byMeaning);
  const reason = React.useMemo(() => {
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (why !== undefined || !doc || !sm || typeof sm.whyMatched !== 'function') return '';
    return whyLine(sm.whyMatched(whyText(doc), hlTerms || [], terms || [], { kjv: kjvFound, meaning: byMeaning })) || (entry.byTopic ? 'on this topic' : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- termsKey and typedKey are the term lists by value.
  }, [why, doc, termsKey, typedKey, kjvFound, byMeaning]);
  // A text only the meaning search found (engine.js meaningFirst) names the passage the model
  // matched: the snippet quotes the window that opens there, where the reader will land, and
  // not the typed words' densest window further on (sweep W33), which the places list offers.
  const placeStart = cardPlaceStart(entry, doc);
  const spot = React.useMemo(() => (placeStart === undefined ? cardSpot(/** @type {any} */ (window).VotSearchMini, entry, doc, terms) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- termsKey and typedKey are the term lists by value.
    [doc, termsKey, typedKey, placeStart]);
  const places = React.useMemo(() => {
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (lite || !placeText || !sm || typeof sm.morePlaces !== 'function') return [];
    return sm.morePlaces(placeText, hlTerms || [], undefined, typeof sm.snippetAt === 'function' ? placeStart : undefined, spot);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- termsKey is hlTerms by value; the array is rebuilt every render.
  }, [lite, placeText, termsKey, placeStart, spot]);
  // `memo` names the search: a "more places" list the reader opened is open again on Back.
  // `where` is the row the card sits in: a letter in Best Matches and in its group is two
  // cards, and opening one opened both on Back.
  const placesKey = doc ? 'places|' + where + '|' + docKey(doc) : '';
  const [placesOpen, setPlacesOpen] = React.useState(() => !!(placesKey && recall(memo, placesKey)));
  const togglePlaces = () => {
    remember(memo, placesKey, !placesOpen);
    setPlacesOpen(!placesOpen);
  };
  const alsoKey = doc ? 'also|' + where + '|' + docKey(doc) : '';
  const [alsoOpen, setAlsoOpen] = React.useState(() => !!(alsoKey && recall(memo, alsoKey)));
  const toggleAlso = () => {
    remember(memo, alsoKey, !alsoOpen);
    setAlsoOpen(!alsoOpen);
  };

  if (isDirect) {
    /* WA3 (s-ref): a passage card - its label, the reference, the words, the edition, and one worded way in:
       "Open John 3" (it lands at the verse). A book or a letter card says "Open" and its name. */
    const r = entry.ref || null;
    const atVerse = !!(r && r.verseStart && r.bookTitle && !r.chapterEnd);
    const kindLabel = r && r.kind === 'ref-book' ? 'Book' : r && r.kind === 'ref-letter' ? 'Letter' : 'Passage';
    const openLabel = 'Open ' + (atVerse ? chapterName(r.bookTitle, r.chapter) : entry.__label || '');
    /* WA4 (s-ref): Listen plays the passage's chapter, shown only where a recording of it exists
       (listenRef.can, screen-routes planPortion); "Also" offers the Scripture Web at the passage, shown
       only where the web has a door for it (__openScriptureWeb check). */
    const chap = r && r.kind === 'ref-bible' && r.bookId && r.chapter ? { bid: editionBookId(r.bookId), cid: r.chapter } : null;
    const canListen = !!(chap && listenRef && listenRef.can(chap));
    const openWeb = typeof window !== 'undefined' ? /** @type {any} */ (window).__openScriptureWeb : null;
    const webStart = typeof openWeb !== 'function' || !r || !r.bookId ? null
      : r.kind === 'ref-book' ? { book: r.bookId }
      : r.kind !== 'ref-bible' || !r.chapter ? null
      : r.verseStart ? { verse: { bookId: r.bookId, chapter: r.chapter, verse: r.verseStart } } : { book: r.bookId, chapter: r.chapter };
    const hasWeb = !pick && !!(webStart && openWeb(webStart, { check: true }));
    const cites = citedBy(citing.letters || []), nCites = cites.n;
    // "corinthians 13": the other of the two books (ref-edge.js numberless)
    const twin = r && r.twin ? { ...entry, __label: String(entry.__label).replace(r.bookTitle, r.twin.bookTitle), ref: { ...r, ...r.twin, twin: null } } : null;
    const study = r && r.bookId === 'matthew' ? { ...entry, ref: { ...r, edition: undefined, study: true } } : null;
    const face = (
      <>
        <div className="srch-direct-k">{kindLabel}</div>
        <div className="srch-card-top">
          <span className="srch-card-ref">{entry.__label}</span>
        </div>
        {entry.__sub ? <div className={'srch-card-snippet' + (entry.__quote ? ' is-quote' : '')}>{entry.__sub}</div> : null}
        {entry.__trans ? <div className="srch-card-loc">{entry.__trans}</div> : null}
      </>
    );
    const open = pick ? undefined : 'Open';
    return (
      <>
        {pick ? <button type="button" className="srch-card card-direct" onClick={() => onSelect(entry)}>{face}</button> : <div className="srch-card card-direct">
          {face}
          <div className="srch-direct-acts">
            <button type="button" className="ui-btn is-primary is-small srch-direct-open" onClick={() => onSelect(entry)}>{openLabel}</button>
            {canListen ? (
              <button type="button" className="ui-btn is-small srch-direct-listen"
                onClick={() => listenRef.play(chap, chapterName(r.bookTitle || '', r.chapter))}>
                <UiIcon name="head" size="sm" />Listen
              </button>
            ) : null}
          </div>
        </div>}
        {twin || study || hasWeb || nCites ? (
          <ListGroup label="Also" className="srch-direct-also">
            {twin ? <ListRow noLead one title={twin.__label} value={open} onClick={() => onSelect(twin)} /> : null}
            {study ? <ListRow noLead one title="Matthew Study Bible" value={open} onClick={() => onSelect(study)} /> : null}
            {/* FEAT1 (s-ref): "Letters that cite John 3:16 · 9"; the list opens under the group, in the results' card
                style, each card opening its letter at the citation (its first one, when it cites the passage twice). */}
            {nCites ? (
              <ListRow noLead one title={lettersFor(r, entry.__label || '', cites.kinds)} value={String(nCites)}
                expanded={citesOpen} onClick={toggleCites} />
            ) : null}
            {hasWeb ? <ListRow noLead one title="See it in the Scripture Web" onClick={() => openWeb(webStart)} /> : null}
          </ListGroup>
        ) : null}
        {nCites && citesOpen ? <CitingLetters letters={citing.letters} onOpenCite={onOpenCite} /> : null}
      </>
    );

  }
  const meta = SRCH_KIND_LABEL[doc.kind] || { label: doc.kind, cls: '' };
  const { named, headline, locLine } = cardHeads(doc);
  const story = doc.kind === 'passage';   // a Bible story found whole (search/passages.js): it quotes its opening, where it opens
  const isVerse = doc.kind === 'verse' || story;
  const edition = kjv ? translationLabel(kjv.edition) : doc.translation && doc.translation !== 'nkjv' ? wordsOf(translationLabel(doc.translation), doc.bookId, doc.chapterNum, doc.verseNum, doc.verseNum, doc.translation) : '';
  const metaLine = [edition, isVerse && doc.heading ? cutAtWord(chapterHeading(doc.bookId, doc.chapterNum, doc.heading), 40) : '', locLine, entry.dated || '', entry.known || ''].filter(Boolean).join(' · ');
  const own = cardBody(doc);
  const titled = own.titled;
  const body = kjv ? kjv.text : own.body;
  // A title marks the typed words it holds (search200 B6): a letter found by its title, whose
  // body never says them, showed no mark anywhere. A reference ("Psalms 23:1") is a place, unmarked.
  const smHead = /** @type {any} */ (window).VotSearchMini;
  const headSpans = named && hlTerms && hlTerms.length && smHead && typeof smHead.highlightSpans === 'function'
    ? smHead.highlightSpans(headline, hlTerms, terms) : null;
  const card = (
    <button className="srch-card" data-place={place} onClick={() => onSelect(entry)}>
      {/* WA3 (s-results, s-scriptures): no tags. The kind is said to a screen reader; the edition, a verse's heading
          and the place are one meta line (beside a verse's reference, under a title). W0: the engine's raw
          translation id ('rnkjv') reads through the TRANSLATION_OPTIONS registry ('NKJV-R'), never uppercased. */}
      <div className="srch-card-top">
        <span className="srch-card-ref">{headSpans ? markSpans(headSpans) : headline}</span>
        <span className="sr-only">{' ' + meta.label}</span>
        {isVerse && metaLine ? <span className="srch-card-loc is-inline">{metaLine}</span> : null}
      </div>
      {!isVerse && metaLine ? <div className="srch-card-loc">{metaLine}</div> : null}
      <div className="srch-card-snippet">
        <SrchSnippet text={body || ''} terms={hlTerms} typed={terms} start={story ? 0 : titled ? undefined : placeStart} around={titled || kjv ? null : spot} />
      </div>
      {why || reason ? <div className="srch-card-why">{why || reason}</div> : null}
    </button>
  );
  const reprints = (also || []).filter((r) => r && r.doc);
  const n = places.length;
  if (!n && !reprints.length) return card;
  const sm = /** @type {any} */ (window).VotSearchMini;
  // A place is its own tap: `placeStart` rides the entry to the dispatcher, which
  // lands the reader on THAT passage instead of the snippet's (use-search.js).
  // The reprints row comes first: it is about the passage the snippet shows.
  return (
    <div className="srch-card-wrap">
      {card}
      {reprints.length ? (
        <button type="button" className="srch-also-toggle" aria-expanded={alsoOpen} onClick={toggleAlso}>
          <span>{alsoInLabel(reprints)}</span>
          <span className={"srch-places-chevron" + (alsoOpen ? " open" : "")} aria-hidden="true"><UiIcon name="down" size="sm" /></span>
        </button>
      ) : null}
      {reprints.length && alsoOpen ? (
        <ul className="srch-also">
          {reprints.map((r) => {
            const h = cardHeads(r.doc);
            const kind = SRCH_KIND_LABEL[r.doc.kind];
            return (
              <li key={docKey(r.doc)}>
                <button type="button" className="srch-also-item" onClick={() => onSelect(r)}>
                  <span className="srch-also-title">{h.headline}</span>
                  <span className="srch-also-where">{h.locLine || (kind && kind.label) || ''}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {n ? <button
        type="button"
        className="srch-places-toggle"
        aria-expanded={placesOpen}
        onClick={togglePlaces}
      >
        <span>{n} more {n === 1 ? 'passage' : 'passages'} in this {unit}</span>
        <span className={"srch-places-chevron" + (placesOpen ? " open" : "")} aria-hidden="true"><UiIcon name="down" size="sm" /></span>
      </button> : null}
      {n && placesOpen ? (
        <ul className="srch-places">
          {places.map((p) => (
            <li key={p.start}>
              <button type="button" className="srch-place" onClick={() => onSelect({ ...entry, placeStart: p.start })}>
                <span className="srch-place-text">{markSpans(sm.highlightSpans(p.clip, hlTerms || [], terms))}</span>
                <span className="srch-place-go" aria-hidden="true"><UiIcon name="chev" size="sm" /></span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );

}
