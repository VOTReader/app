/* ═══════════════════════════════════════════════════════════════════════
   SrchCard — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════ */

import { translationLabel, translateVerse, loadTranslation, holdTranslation, isTranslationLoaded, loadBibleStudies } from '../../data/translations.js';
import { kjvVisitEdition } from '../../utils/kjv-visit.js';
import { recall, remember, docKey } from './srch-memory.js';
import { formsToMark } from '../../utils/marked-forms.js';
import { snippetText, markSpans } from './SrchSnippet.jsx';
import { UiIcon } from './UiIcon.jsx';
import { ListGroup, ListRow } from './UiParts.jsx';
import { ensureVerseCites, lettersCiting } from '../../utils/scripture-web/verse-cites.js';
import { windowCorpus, endpointFor } from '../../utils/scripture-web/vot-citations.js';
import { countOf } from '../../utils/download-tree.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';

/* FEAT1 (s-ref): the letters citing a Bible reference ("John 3:16", a range in one chapter, or a whole chapter),
   one per letter, from src/data/verse-cites.js: injected the first time such a card shows, never at boot, and
   never the Scripture Web's graph. null while it loads (no row yet); [] when no letter cites it (no row). */
function useLettersCiting(/** @type {any} */ r) {
  const ref = r && r.kind === 'ref-bible' && r.bookId && r.chapter && !r.chapterEnd
    ? { bookId: String(r.bookId), chapter: Number(r.chapter), verse: r.verseStart || null, verseEnd: r.verseEnd || null } : null;
  const key = ref ? [ref.bookId, ref.chapter, ref.verse, ref.verseEnd].join('|') : '';
  const w = /** @type {any} */ (typeof window !== 'undefined' ? window : {});
  const [data, setData] = React.useState(() => w.VERSE_CITES || null);
  React.useEffect(() => {
    if (!key || data) return undefined;
    let live = true;
    ensureVerseCites().then((d) => { if (live && d) setData(d); });
    return () => { live = false; };
  }, [key, data]);
  /* The citing sentences come from the letters, which load lazily: a list worked out before they landed (a cold
     start straight into Search) read "Paragraph N" on every card until the query changed. It is worked out again
     when the Volumes land (the loader's version) and when the studies do. */
  const votV = useStoreVersionByName('__votCorpus');
  const [studiesV, setStudiesV] = React.useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- key is ref by value.
  const letters = React.useMemo(() => (ref && data ? lettersCiting(data, ref, windowCorpus()) : null), [key, data, votV, studiesV]);
  const needStudies = !!letters && typeof w.BIBLE_STUDIES === 'undefined' &&
    letters.some((l) => String(l.letterKey).indexOf('study:') === 0 && !l.first.excerpt);
  React.useEffect(() => {
    if (!needStudies) return undefined;
    let live = true;
    loadBibleStudies().then((ok) => { if (live && ok) setStudiesV((n) => n + 1); });
    return () => { live = false; };
  }, [needStudies]);
  return { key, letters };
}

/* What one unit of a kind is called in "3 more passages in this letter": the kinds
   whose one doc is a whole letter, entry, topic or study chapter, so its text can
   say the words in more than one place. A verse is one place by definition. */
const PLACE_UNIT = {
  letter: 'letter',
  wtlb: 'entry',
  blessed: 'entry',
  'holy-day': 'entry',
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

/** @type {Record<string, 1>} */
const TITLED = { heading: 1, 'chapter-title': 1, 'letter-title': 1, 'wtlb-title': 1, 'blessed-title': 1, 'holy-day-title': 1, 'answers-title': 1 };

/** What a card quotes from: a title hit its title, a heading its heading, else its text. @param {any} doc */
function cardBody(doc) {
  const titled = Object.prototype.hasOwnProperty.call(TITLED, doc.kind);
  const body = doc.kind === 'heading' ? (doc.heading || doc.text) : titled ? (doc.title || doc.text) : doc.text;
  return { titled, body };
}

/**
 * What a card leads with and where it is filed. Named items (letters / WTLB / Blessed /
 * Holy-Days / studies) lead with their NAME so a result is identifiable at a glance;
 * verses/headings lead with their reference. The location (ref) becomes a muted sub-line
 * when it isn't the name. @param {any} doc
 */
export function cardHeads(doc) {
  const refLine = doc.ref || (doc.title || '') + (doc.chapterNum ? ' ' + doc.chapterNum : '');
  const named = doc.kind !== 'verse' && doc.kind !== 'heading' && doc.kind !== 'chapter-title' && !!doc.title;
  let headline = named ? doc.title : refLine;
  let locLine = (named && refLine && refLine !== doc.title) ? refLine : '';
  // A study chapter leads with its own title. The index folds the study's name into
  // both its title and its location, so the card said the long name twice.
  const cut = doc.kind === 'bible-study' && doc.title ? doc.title.indexOf(' \u2014 ') : -1;
  if (cut > 0) {
    const study = doc.title.slice(0, cut);
    const num = String(doc.ref || '').indexOf(study) === 0 ? String(doc.ref).slice(study.length).trim() : '';
    headline = doc.title.slice(cut + 3);
    locLine = study + (num ? ' \u00b7 Chapter ' + num : '');
  }
  // A study note leads with its verse and names the letter it quotes under it (notes-index.js keeps that in `heading`).
  if (doc.kind === 'study-note' && doc.heading) locLine = doc.heading;
  // intuit-fix #82: an entry's ref is its collection and a bare number (index-builder.js "Words To Live By: Part One 71");
  // the card says "· Entry 71" the way a letter's says "· Letter 7". The index keeps its ref (cached indexes hold it).
  const bare = PLACE_UNIT[doc.kind] === 'entry' ? /^(.*\S) (\d+)$/.exec(locLine) : null;
  if (bare) locLine = bare[1] + ' \u00b7 Entry ' + bare[2];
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
  return snippetText(sm, body, cardTerms(entry, terms, stopTyped), titled ? undefined : cardPlaceStart(entry, doc), 180) || '';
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
  const from = String(why.from || '');
  const to = String(why.to || '');
  if (!from || !to) return '';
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

/* `also`: the reprints Best Matches folded under this card (search200 UX B10 2), offered in an
   "Also in N places" row after the snippet, each its own tap. `why`: one quiet line under the
   snippet saying how a card that holds no typed word matched ("by meaning", search200 ideas E/G).
   `place`: what the reader's place in the list is kept by (utils/scroll-place.js PLACES). */
export function SrchCard({ entry, terms, onSelect, isDirect, memo = '', where = '', place = undefined, stopTyped = undefined, also = undefined, why = '', listenRef = null, onOpenCite = null }) {
  const doc = (!isDirect && entry && entry.doc) || null;
  const citing = useLettersCiting(isDirect && entry ? entry.ref : null);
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
  // screen, never in the search. A row that says it of every card (the near-meaning row) passes `why` itself.
  const typedKey = (terms || []).join('\n');
  const kjvFound = !!(doc && entry.kjvWording);
  const byMeaning = !!(doc && entry.byMeaning);
  const reason = React.useMemo(() => {
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (why || !doc || !sm || typeof sm.whyMatched !== 'function') return '';
    return whyLine(sm.whyMatched(whyText(doc), hlTerms || [], terms || [], { kjv: kjvFound, meaning: byMeaning }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- termsKey and typedKey are the term lists by value.
  }, [why, doc, termsKey, typedKey, kjvFound, byMeaning]);
  // A text only the meaning search found (engine.js meaningFirst) names the passage the model
  // matched: the snippet quotes the window that opens there, where the reader will land, and
  // not the typed words' densest window further on (sweep W33), which the places list offers.
  const placeStart = cardPlaceStart(entry, doc);
  const places = React.useMemo(() => {
    const sm = /** @type {any} */ (window).VotSearchMini;
    if (!placeText || !sm || typeof sm.morePlaces !== 'function') return [];
    return sm.morePlaces(placeText, hlTerms || [], undefined, typeof sm.snippetAt === 'function' ? placeStart : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- termsKey is hlTerms by value; the array is rebuilt every render.
  }, [placeText, termsKey, placeStart]);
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
    // A verse card quotes the verse, so its head says it is the way in (search200 audit 6):
    // "Open at John 3:16". A chapter keeps its bare reference over "Open chapter".
    /* WA3 (s-ref): a passage card - its label, the reference, the words, the edition, and one worded way in:
       "Open John 3" (it lands at the verse). A book or a letter card says "Open" and its name. */
    const r = entry.ref || null;
    const atVerse = !!(r && r.verseStart && r.bookTitle && !r.chapterEnd);
    const kindLabel = r && r.kind === 'ref-book' ? 'Book' : r && r.kind === 'ref-letter' ? 'Letter' : 'Passage';
    const openLabel = atVerse ? 'Open ' + r.bookTitle + ' ' + r.chapter : 'Open ' + (entry.__label || '');
    /* WA4 (s-ref): Listen plays the passage's chapter, shown only where a recording of it exists
       (listenRef.can, screen-routes planPortion); "Also" offers the Scripture Web at the passage, shown
       only where the web has a door for it (__openScriptureWeb check). */
    const chap = r && r.kind === 'ref-bible' && r.bookId && r.chapter ? { bid: r.bookId, cid: r.chapter } : null;
    const canListen = !!(chap && listenRef && listenRef.can(chap));
    const openWeb = typeof window !== 'undefined' ? /** @type {any} */ (window).__openScriptureWeb : null;
    const webStart = typeof openWeb !== 'function' || !r || !r.bookId ? null
      : r.kind === 'ref-book' ? { book: r.bookId }
      : r.kind !== 'ref-bible' || !r.chapter ? null
      : r.verseStart ? { verse: { bookId: r.bookId, chapter: r.chapter, verse: r.verseStart } } : { book: r.bookId, chapter: r.chapter };
    const hasWeb = !!(webStart && openWeb(webStart, { check: true }));
    const nCites = citing.letters ? citing.letters.length : 0;
    return (
      <>
        <div className="srch-card card-direct">
          <div className="srch-direct-k">{kindLabel}</div>
          <div className="srch-card-top">
            <span className="srch-card-ref">{entry.__label}</span>
          </div>
          {entry.__sub ? <div className={'srch-card-snippet' + (entry.__quote ? ' is-quote' : '')}>{entry.__sub}</div> : null}
          {entry.__trans ? <div className="srch-card-loc">{entry.__trans}</div> : null}
          <div className="srch-direct-acts">
            <button type="button" className="ui-btn is-primary is-small srch-direct-open" onClick={() => onSelect(entry)}>{openLabel}</button>
            {canListen ? (
              <button type="button" className="ui-btn is-small srch-direct-listen"
                onClick={() => listenRef.play(chap, (r.bookTitle || '') + ' ' + r.chapter)}>
                <UiIcon name="head" size="sm" />Listen
              </button>
            ) : null}
          </div>
        </div>
        {hasWeb || nCites ? (
          <ListGroup label="Also" className="srch-direct-also">
            {/* FEAT1 (s-ref): "Letters that cite John 3:16 · 9"; the list opens under the group, in the results' card
                style, each card opening its letter at the citation (its first one, when it cites the passage twice). */}
            {nCites ? (
              <ListRow noLead one title={'Letters that cite ' + (entry.__label || '')} value={String(nCites)}
                expanded={citesOpen} onClick={toggleCites} />
            ) : null}
            {hasWeb ? <ListRow noLead one title="See it in the Scripture Web" onClick={() => openWeb(webStart)} /> : null}
          </ListGroup>
        ) : null}
        {nCites && citesOpen ? (
          <>
            {citing.letters.map((l) => (
              <button key={l.letterKey} type="button" className="srch-card srch-cite"
                onClick={() => { const to = endpointFor(l.first); if (to && onOpenCite) onOpenCite(to); }}>
                <div className="srch-card-top"><span className="srch-card-ref">{l.title}</span></div>
                <div className="srch-card-loc">{l.collectionName + (l.places > 1 ? ' · ' + countOf(l.places, 'place') : '')}</div>
                <div className="srch-card-snippet">{l.first.excerpt || 'Paragraph ' + (l.first.paragraph + 1)}</div>
              </button>
            ))}
          </>
        ) : null}
      </>
    );

  }
  const meta = SRCH_KIND_LABEL[doc.kind] || { label: doc.kind, cls: '' };
  const { named, headline, locLine } = cardHeads(doc);
  const isVerse = doc.kind === 'verse';
  const edition = kjv ? translationLabel(kjv.edition) : doc.translation && doc.translation !== 'nkjv' ? translationLabel(doc.translation) : '';
  const metaLine = [edition, isVerse && doc.heading ? cutAtWord(doc.heading, 40) : '', locLine].filter(Boolean).join(' · ');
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
        <SrchSnippet text={body || ''} terms={hlTerms} typed={terms} start={titled ? undefined : placeStart} />
      </div>
      {why || reason ? <div className="srch-card-why">{why || reason}</div> : null}
    </button>
  );
  const reprints = (also || []).filter((r) => r && r.doc);
  if (!places.length && !reprints.length) return card;
  const n = places.length;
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
