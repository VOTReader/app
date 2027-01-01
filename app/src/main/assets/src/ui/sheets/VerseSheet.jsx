/* ═══════════════════════════════════════════════════════════════════════
   VerseSheet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   What stands around the verse just chosen on the page (SelectionToolbar's
   second row of tiles): the verses related to it, written out in the edition
   he is reading; the letters that quote it, each opening where it does; the
   verse in every other translation on this device; and its Hebrew or Greek,
   word by word. One sheet with four lists, since whoever looks at one often
   wants the next. From a chapter's end and from a footnote it is the letters alone. A verse or letter
   opened from here has "Back to John 3:16" over it, and Back opens this
   sheet again on the same list, as far down as it was.
   ═══════════════════════════════════════════════════════════════════════ */

import { ListRow, Segmented, EmptyState } from '../components/UiParts.jsx';
import { CitedByKind } from '../components/CitedByKind.jsx';
import { OriginalWords } from '../components/OriginalWords.jsx';
import { EditionCompare, VerseWords } from '../components/EditionCompare.jsx';
import { ensureVerseRelated, relatedVerses, partLabel } from '../../utils/verse-about.js';
import { bibleReady, compareText } from '../../utils/edition-compare.js';
import { bibleFor, isTranslationLoaded, numberIn, readersBible, translationLabel } from '../../data/translations.js';
import { endpointFor } from '../../utils/scripture-web/vot-citations.js';
import { useLettersCiting } from '../../hooks/use-letters-citing.js';
import { citedBy } from '../../utils/scripture-web/verse-cites.js';
import { useStoreVersionByName } from '../../hooks/use-store-version.js';
import { countOf } from '../../utils/download-tree.js';
import { tongueAt } from '../../utils/book-category.js';
import { pageOnScreen } from '../../utils/passage-copy.js';
import { leaveNote } from '../../hooks/use-note-place.js';

/** The most verses chosen on the page that are compared at once. */
const MAX_VERSES = 12;
/** A related passage longer than this is written out this far, then "…". */
const VERSES_SHOWN = 4;

/** @typedef {import('../../utils/verse-about.js').VersePart} VersePart */

/** A long passage is compared, and read in Hebrew or Greek, by its first verses, and says which. @param {VersePart[]} parts */
const firstOf = (parts) => parts.map((p) => ({ ...p, verseEnd: Math.min(p.verseEnd, p.verse + MAX_VERSES - 1) }));

/** @param {{ parts: VersePart[], label: string, edition: string, onOpen: (endpoint: any) => void, onWeb: (() => void) | null }} props */
function Related({ parts, label, edition, onOpen, onWeb }) {
  const [data, setData] = React.useState(/** @type {any} */ (window).VERSE_RELATED || null);
  const [failed, setFailed] = React.useState(false);
  const load = () => {
    setFailed(false);
    ensureVerseRelated().then((d) => { if (d) setData(d); else setFailed(true); });
  };
  React.useEffect(() => { if (!data) load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps -- once
  // The words are the Bible's; on a study's page it may still be on its way.
  useStoreVersionByName('__bibleCorpus');
  React.useEffect(() => { if (!bibleReady() && window.__loadBibleCorpus) window.__loadBibleCorpus().catch(() => { /* the references stand without their words */ }); }, []);
  const rows = React.useMemo(() => (data ? relatedVerses(data, parts) : []), [data, parts]);
  if (failed) return <EmptyState title="Couldn’t load the related verses" text="Check your connection, then try again." action={{ label: 'Try again', onClick: load }} />;
  if (!data) return <p className="sc-compare-note">Loading…</p>;
  const mine = readersBible(), reads = bibleFor(mine, parts[0].bookId) === edition ? mine : edition;   // the Septuagint again, from its reader's New Testament
  const code = reads !== 'orig' && isTranslationLoaded(reads) ? reads : 'nkjv';   // beside the Hebrew and Greek, in English
  return (
    <>
      {rows.map((r) => {
        const to = Math.min(r.verseEnd, r.verse + VERSES_SHOWN - 1);
        const its = [bibleFor(code, r.bookId)].find(isTranslationLoaded) || 'nkjv', verses = bibleReady() ? compareText([{ label: r.label, bookId: r.bookId, chapter: r.chapter, from: r.verse, to }], its)[0].verses : [];
        return (
          <ListRow key={r.label} className="verse-sheet-row" title={r.label} meta={verses.length ? <><VerseWords verses={verses} />{to < r.verseEnd ? ' …' : null}{its === code ? null : ' (' + translationLabel(its) + ')'}</> : null} chevron={false}
            onClick={() => onOpen({ type: 'bible', bookId: r.bookId, chapter: r.chapter, verse: r.verse, verseEnd: r.verseEnd })} />
        );
      })}
      {!rows.length ? <p className="sc-compare-note">{'No related verses for ' + label + '.'}</p> : null}
      {onWeb ? <ListRow icon="web" one title="See it in the Scripture Web" onClick={onWeb} /> : null}
      {rows.length ? <p className="sc-compare-note">{translationLabel(code) + ' · Related verses © OpenBible.info (CC BY)'}</p> : null}
    </>
  );
}

/** @param {{ letters: any[] | null, failed: boolean, onRetry: () => void, label: string, onOpen: (endpoint: any) => void, onDrawn: () => void }} props */
function Letters({ letters, failed, onRetry, label, onOpen, onDrawn }) {
  React.useLayoutEffect(() => { if (letters) onDrawn(); }, [!letters]);   // eslint-disable-line react-hooks/exhaustive-deps -- once, as the list comes
  if (failed) return <EmptyState title="Couldn’t load the letters" text="Check your connection, then try again." action={{ label: 'Try again', onClick: onRetry }} />;
  if (!letters) return <p className="sc-compare-note">Loading…</p>;
  if (!letters.length) return <p className="sc-compare-note">{'No letter quotes ' + label + '.'}</p>;
  return <CitedByKind letters={letters} row={(/** @type {any} */ l) => (
    <ListRow key={l.letterKey} className="verse-sheet-row" over={l.collectionName + (l.places > 1 ? ' · ' + countOf(l.places, 'place') : '')}
      title={l.title} meta={l.first.excerpt} chevron={false} onClick={() => onOpen(endpointFor(l.first))} />
  )} />;
}

/**
 * @param {{ tab: string, label: string, parts: VersePart[], edition: string, run?: string, offset?: number, chosen?: any, web?: any, top?: number, but?: string, onTab: (tab: string) => void, onClose: () => void,
 *   onNavigate: (endpoint: any, meta: any) => void, onWeb: (() => void) | null }} props  run, offset: the Hebrew or Greek tapped, and the place in it, chosen: the English (OriginalWords); top: how far down its list stood when he left it;
 *   but: given, it is the letters alone, without the one of this key, which he is reading ('' at a chapter's end)
 */
export function VerseSheet({ tab, label, parts, edition, run, offset, chosen, web, top = 0, but, onTab, onClose, onNavigate, onWeb }) {
  const trapRef = useFocusTrap(true);
  useModalRegistry({ id: 'verse-sheet', dismiss: onClose });
  const listRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const downTo = React.useRef(top);
  const goDown = () => { if (listRef.current) listRef.current.scrollTop = downTo.current; };   // again when the letters come: "Loading…" has no place to go back to
  React.useEffect(() => { goDown(); return () => { downTo.current = 0; }; }, [tab]);
  const open = (/** @type {any} */ endpoint) => {
    const sourceSheet = { tab, label, parts, edition, run, offset, chosen, web, but, top: listRef.current ? listRef.current.scrollTop : 0 };
    onClose();
    const page = but ? pageOnScreen() : null;   // from a footnote he goes back to the letter it stands in
    onNavigate(endpoint, { sourceLetterTitle: (page && page.source && page.source.title) || label, sourceSheet, sourceNote: leaveNote() });
  };
  const compared = firstOf(parts).map(partLabel).join('; ');
  // The Greek of a verse and those related to it go by its words, whatever number his Bible gives them.
  const [own, original] = React.useMemo(() => {
    const ps = parts.map((p) => {
      const n = numberIn(p.bookId, p.chapter, p.verse, edition, 'orig');
      return p.verse < p.verseEnd ? p : { ...p, verse: n, verseEnd: n };
    });
    return [ps, firstOf(ps)];
  }, [parts, edition]);
  const { letters, failed, retry } = useLettersCiting(tab === 'letters' ? parts : null, but);
  const kinds = citedBy(letters || []).kinds;
  return ReactDOM.createPortal(
    <>
      <div className="select-sheet-backdrop open" aria-hidden="true" onClick={onClose} />
      <div className="select-sheet verse-sheet" ref={trapRef} data-focus-self="" role="dialog" aria-modal="true" aria-labelledby="verse-sheet-title">
        <SheetHandle onClose={onClose} />
        <div className="ui-sheet-head"><h2 className="ui-sheet-title" id="verse-sheet-title">{but !== undefined ? (but ? 'Other ' + kinds.toLowerCase() : kinds) + (parts.some((p) => p.bookId.startsWith('matthew')) ? ' for ' : ' that quote ') + label : tab === 'compare' || (tab === 'words' && !run) ? compared : label}</h2></div>
        {but !== undefined ? null : <Segmented label="Show" value={tab} onChange={onTab}
          options={[{ id: 'related', label: 'Related verses' }, { id: 'letters', label: 'Letters' }, { id: 'compare', label: 'Compare' }, { id: 'words', label: tongueAt(parts[0]) }]} />}
        {tab === 'words' ? <OriginalWords parts={run ? parts : original} run={run} offset={offset} chosen={chosen} tongue={tongueAt(parts[0])} /> : (
          <div className="verse-sheet-list" ref={listRef}>
            {tab === 'related' ? <Related parts={own} label={label} edition={edition} onOpen={open} onWeb={onWeb} /> : null}
            {tab === 'letters' ? <Letters letters={letters} failed={failed} onRetry={retry} label={label} onOpen={open} onDrawn={goDown} /> : null}
            {tab === 'compare' ? <EditionCompare cite={compared} nkjv /> : null}
          </div>
        )}
      </div>
    </>,
    document.body
  );
}
