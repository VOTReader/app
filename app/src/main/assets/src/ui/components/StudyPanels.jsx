/* ═══════════════════════════════════════════════════════════════════════
   StudyPanels — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Annotation (2026-08-09, owner directive — all study prose markable):
   NON-interactive rows (commentary cites, un-tappable letter notes) carry
   the imperative-path trio (data-hl-key + data-hl-dom + StaticSubtree), so
   their prose highlights like any letter block. A letter's note folds as a
   footnote does (FootnoteListSection: the whole of it, then "Read letter",
   12-25; until then it was cut at two lines and a tap left for the letter);
   its words are annotatable at the letter it opens, and a copy of them names
   that letter, never the chapter of Matthew they stand under (pageOf). `hlKeyBase` comes from the owning
   chapter; absent (legacy callers) the panels render exactly as before.

   The parts of a letter's note (its head, its letter, its words) are drawn
   here for both views, the chapter's end and the text (InlineNotes). */

import { renderCommentaryCite } from './ModeToggle.jsx';
import { FoldList, FoldRow } from './FootnoteListSection.jsx';
import { NoteAct, openWord } from './NoteParts.jsx';
import { UiIcon } from './UiIcon.jsx';
import { noteMarkProps } from './VerseNotes.jsx';
import { keyIdOf } from '../../utils/hl-keys.js';

/** One note from the letters: where it belongs, the book's own word for the place ("wedding garment:"), the volume, the
 *  letter's name, and its words, with Timothy's remark on them under them: [head, words]. `p` is the class of the view that draws it.
 *  @param {any} n @param {string} p @param {any} canTap */
export function votNoteParts(n, p, canTap) {
  const vol = votNoteVolLabel(n);
  return [
    <React.Fragment key="head">
      <div className={p + '-header'}>
        <span className={p + '-ref'}>{n.ref}</span>
        {n.word && <> <span>{n.word}</span> </>}
        {vol && <span className={p + '-vol'}>{vol}</span>}
        {canTap && <UiIcon name="chev" size="sm" className={p + '-chevron'} />}
      </div>
      <div className={p + '-letter'}>{n.letter}</div>
    </React.Fragment>,
    [n.excerpt, n.remark].map((t, i) => t && <div key={i} className={p + '-excerpt'}>{t}</div>),
  ];
}

/** What the block of a chapter's or a verse's note carries for the marks on it, by its place there ("s0").
 *  @param {string} base the chapter's or the verse's own key @param {((note: any) => string[]) | undefined} keysOf */
export const markProps = (base, keysOf) => (/** @type {string} */ place, /** @type {any} */ note) => (base ? noteMarkProps(base + '-' + place, keysOf && keysOf(note)) : {});

/** The rows of scriptures, a verse to open or the book's own remark; a mark hangs on a remark, whose verses are a block of
 *  their own: they are no part of its first word (blockBoundaryOffsets).
 *  @param {any[]} scriptures @param {string[]} names the view's classes: of a row, its verses, its words, its chevron, a remark
 *  @param {any} onOpen @param {any} onStudyOpen @param {ReturnType<typeof markProps>} mark
 *  @param {any} base the key the marks hang on: a remark's words are drawn once (StaticSubtree), so another chapter's is another row */
export const citeRows = (scriptures, [row, tag, words, chevron, remark], onOpen, onStudyOpen, mark, base) => scriptures.map((s, i) => {
  const hasVerse = !!MATTHEW_NKJV[s.cite];
  return hasVerse ? (
    <button key={i} className={row} onClick={() => onOpen && onOpen(s)}>
      <span className={tag}>{s.ref}</span>
      <span className={words}>{s.word ? s.word + ' ' + s.cite.replace(/ /g, '\u00a0') : s.cite}</span>
      <UiIcon name="chev" size="sm" className={chevron} />
    </button>
  ) : (
    <div key={base + '-s' + i} className={row + ' ' + remark} {...mark('s' + i, s)}>
      <StaticSubtree>
        <div className={tag}>{s.ref}</div>
        <span className={words}>{renderCommentaryCite(s.cite, onOpen ? (cite) => onOpen({ ref: s.ref, cite }) : null, onStudyOpen)}</span>
      </StaticSubtree>
    </div>
  );
});

/** A letter's note that does not fold: a tap opens its letter, or, where that is not here, words with the marks on them.
 *  It can be longer than the screen: a reader's place in it is kept by it (data-place, utils/scroll-place.js). @param {any} props */
export const LetterNote = ({ name, onOpen, mark, children }) => (onOpen
  ? <button className={name + ' ' + name + '-tappable'} data-place={mark['data-hl-key']} onClick={onOpen}>{children}</button>
  : <div className={name} {...mark}><StaticSubtree>{children}</StaticSubtree></div>);

/** The page a letter's note is of, as a copy names it: "letter:the-wide-path". None where Timothy's remark stands with
 *  the letter's words: a copy then names the study's notes. @param {any} n */
function pageOf(n) {
  const at = n.remark ? null : resolveVotLetter(n.vol, n.letter);
  return at ? (/-entry$/.test(at.screen) ? 'wtlb:' : 'letter:') + keyIdOf(at.id, at.volKey) : undefined;
}

export function StudyPanels({ scriptures, votNotes, onScriptureClick, onVotLetterClick, onStudyOpen = null, hlKeyBase, keysOf = undefined }) {
  const hasScriptures = scriptures && scriptures.length > 0;
  const hasVot = votNotes && votNotes.length > 0;
  if (!hasScriptures && !hasVot) return null;
  const opens = (/** @type {any} */ n) => !!onVotLetterClick && !!resolveVotLetter(n.vol, n.letter);
  const ann = markProps(hlKeyBase, keysOf);
  return (
    <div className="study-panels">
      {hasScriptures && (
        <div className="study-panel-group">
          <div className="study-panel-group-title ui-label">Scripture references</div>
          <div className="scripture-refs ui-group" data-mark-entry={hlKeyBase && hlKeyBase + '-s'} data-mark-blocks={scriptures.length}>
            {citeRows(scriptures, ['scripture-ref', 'scripture-ref-tag', 'scripture-ref-text', 'scripture-ref-chevron', 'scripture-ref-note'], onScriptureClick, onStudyOpen, ann, hlKeyBase)}
          </div>
        </div>
      )}

      {hasVot && (
        <div className="study-panel-group" data-copy-key={hlKeyBase}>
          {/* the letters may land after the page: the notes fold from then on, a new list, which measures them */}
          <FoldList key={+votNotes.some(opens)} page={hlKeyBase || ''} nums={votNotes.map((/** @type {any} */ _n, /** @type {number} */ i) => 'v' + i)} title="From the Volumes of Truth" noun="notes" row={(num, open, onToggle) => {
            const n = votNotes[num.slice(1)], canTap = opens(n), key = hlKeyBase + '-' + num;
            const go = () => onVotLetterClick(n.vol, n.letter, n.excerpt), fold = canTap && n.excerpt;
            const parts = votNoteParts(n, 'vot-note', canTap && !fold);
            if (fold) return <FoldRow key={key} num={num} mark="" className=" is-letter" name={parts[0]} label={[n.ref, n.word, votNoteVolLabel(n), n.letter].filter(Boolean).join(', ')} from={pageOf(n)} words={parts[1]} open={open} onToggle={onToggle}
              more={<div className="note-acts"><NoteAct icon="note" label={openWord({ collection: n.vol, letterTitle: n.letter })} onClick={go} /></div>} />;
            return <div key={key} className="ui-group"><LetterNote name="vot-note" onOpen={canTap && go} mark={ann(num, n)}>{parts}</LetterNote></div>;
          }} />
        </div>
      )}
    </div>
  );
}
