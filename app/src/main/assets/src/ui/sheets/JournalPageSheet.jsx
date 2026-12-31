/* ═══════════════════════════════════════════════════════════════════════
   JournalPageSheet — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   The page an entry is about, over the entry while it is written: a tap on the entry's card of a chapter or a letter
   (JournalEditorScreen) brings its words up in a sheet, at the line he last had on it. Closed, the caret is where it was.
   Words only, to look at: the editor stays as it is underneath, and nothing here writes to the entry.
   ═══════════════════════════════════════════════════════════════════════ */

import { ActionSheet } from '../components/SelectField.jsx';
import { unitOfKey, unitParas } from '../components/PlayerWords.jsx';
import { prophecyCardsOf } from '../components/ProphecyGroup.jsx';
import { quotesKept } from '../components/VerseLines.jsx';
import { letterKeys, useVerses } from '../screens/JournalViewerScreen.jsx';
import { bibleFor, elseWhere, gapSpan, gapsIn, readersBible, translateVerse, translationLang, whoseWords } from '../../data/translations.js';
import { blockId } from '../../utils/hl-keys.js';
import { placeTarget } from '../../utils/scroll-place.js';

/** The place he last had in a page, in whichever tab that was (use-scroll-memory's). @param {string} page */
function lastAt(page) {
  const all = (StateStore.get().tabs || []).flatMap((/** @type {any} */ t) => Object.values({ ...t.placesLeft, ...t.scrollPositions }));
  return all.filter((/** @type {any} */ p) => p && String(p.anchorKey).startsWith(page)).sort((/** @type {any} */ a, /** @type {any} */ b) => (b.at || 0) - (a.at || 0))[0];
}

/** A letter's words, paragraph by paragraph, each with the key its page gives it. @param {any} unit @param {string} page */
function parasOf(unit, page) {
  const list = unit.blocks ? 'blocks' : 'paragraphs';
  const head = (/** @type {string} */ t) => ({ kind: 'title', key: undefined, pieces: [{ t }] });
  /** @returns {any[]} */
  const those = (/** @type {any[]} */ blocks, /** @type {string} */ under) => blocks.flatMap((b, i) => {
    const key = under + blockId(b, i);
    return b.type === 'prophecy-group' ? [head(b.label), ...prophecyCardsOf(b).flatMap((c) => [head(c.tag), ...those(c.blocks, key + ':' + c.type + ':')])]
      : unitParas({ title: unit.title, [list]: [b] }, null).map((p) => ({ ...p, key }));
  });
  return [...unitParas({ ...unit, [list]: [] }, null), ...those(unit[list] || [], page)];
}

/** @param {{ card: any, left: { current: number | null }, onClose: () => void }} props  left: how far down the page stood when he closed it */
export function JournalPageSheet({ card, left, onClose }) {
  const wordsRef = React.useRef(/** @type {HTMLDivElement | null} */ (null));
  const { bookId, chapter, isStudy } = card, own = readersBible(), code = bibleFor(own, bookId), { verses, waits } = useVerses(card, !!bookId);
  const gaps = isStudy || waits ? {} : gapsIn(bookId, chapter, verses.map((v) => v.n), code);
  const unit = bookId ? null : unitOfKey(card.volKey + ':' + card.letterId);
  const page = !bookId ? letterKeys(card.volKey, card.letterId) : (isStudy ? 'study:' + bookId + '-' : 'bible:' + bookId + ':') + chapter + ':';
  React.useLayoutEffect(() => {
    const box = !waits && wordsRef.current && wordsRef.current.parentElement;
    if (!box) return undefined;
    // y: over the first words the page has its header, and the sheet none: that is the top, not so many px down
    box.scrollTop = left.current ?? placeTarget(box, { ...lastAt(page), y: 1 }).y;
    return () => { left.current = box.scrollTop; };
  }, [waits]);   // eslint-disable-line react-hooks/exhaustive-deps -- once, as the words come
  return (
    <ActionSheet open portal onClose={onClose} className="verse-sheet" title={unit ? unit.title : JournalHelpers.resolveChapterCard(bookId, chapter).title}>
      <div className="jrn-viewer-blocks" ref={wordsRef} data-copy-key={page.slice(0, -1)}>
        {unit ? parasOf(unit, page).map((p, i) => <p key={i} className={p.kind === 'title' ? 'jrn-h2' : p.tight ? 'jrn-p is-tight' : 'jrn-p'} data-place={p.key}>{p.pieces.map((x) => x.t).join('')}</p>)
          : waits ? <p className="jrn-p">{waits}</p> : [!isStudy && elseWhere(own, bookId) && <p key="other" className="jrn-p is-gap">{elseWhere(own, bookId)}</p>, ...verses.map((v) => {
            const gap = gaps[v.n];
            if (gap) return gap.from < v.n ? null : <p key={v.n} className="jrn-p is-gap"><sup className="verse-sup">{gapSpan(gap)}</sup>{gap.words}</p>;
            const text = isStudy ? v.text : translateVerse(bookId, chapter, v, code);
            return <p key={v.n} className="jrn-p" data-place={page + v.n} data-copy-key={page + v.n} dir="auto" lang={isStudy ? undefined : translationLang(code, text)}><sup className="verse-sup">{v.n}{!isStudy && code !== 'nkjv' && whoseWords(bookId, chapter, v.n, code) === 'nkjv' ? ' NKJV' : ''}</sup>{quotesKept(text, page + v.n)}</p>;
          })]}
      </div>
    </ActionSheet>
  );
}
