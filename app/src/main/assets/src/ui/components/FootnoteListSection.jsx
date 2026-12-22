/* ═══════════════════════════════════════════════════════════════════════
   FootnoteListSection: the footnotes, at the end of the page
   ═══════════════════════════════════════════════════════════════════════
   A row a note: its number, what it is, and the first lines of its words,
   run on as one paragraph. A tap opens the note's card there, with the
   whole of it, what can be done with it, and the way to its place in the
   text and back (NoteCard.jsx). The keyboard's and a screen reader's
   control is the number; the row itself takes the pointer. Printed, every
   note is whole.
   ═══════════════════════════════════════════════════════════════════════ */

import { sheetReference } from '../../utils/passage-copy.js';
import { versePassages } from '../../utils/note-view.js';
import { noteFace, linkedPassage } from '../../utils/note-links.js';
import { VerseWithNumbers } from './VerseWithNumbers.jsx';
import { RefName } from './RefName.jsx';

/** @param {{ fn: any, lookup: (ref: string) => string | null }} props */
function NoteWords({ fn, lookup }) {
  const face = noteFace(fn);
  if (face.ref) {
    const verse = lookup(face.ref);
    const passages = verse ? versePassages(verse, face.ref) : [];
    if (passages.length > 1) return <>{passages.map((p, i) => <React.Fragment key={i}><b><RefName name={p.label} /></b> <VerseWithNumbers text={p.text} refStr={p.label} />{' '}</React.Fragment>)}</>;
    return <><b><RefName name={face.title} /></b>{face.tag && face.tag !== 'NKJV' ? <i>{' ' + face.tag}</i> : null} {verse ? <VerseWithNumbers text={verse} refStr={face.ref} /> : null}</>;
  }
  const quote = linkedPassage(fn, face.link).join(' ');
  return <>{face.title ? <><b>{face.title}</b><i>{' ' + face.tag}</i> </> : null}{face.text ? face.text + ' ' : null}{quote}</>;
}

/**
 * @param {{ footnotes: Record<string, any>, lookup: (ref: string) => string | null, onOpen: (num: string) => void }} props
 */
export function FootnoteListSection({ footnotes, lookup, onOpen }) {
  const entries = Object.entries(footnotes);
  if (!entries.length) return null;
  /** A mouse that has just selected a verse here is copying it, not asking for its card. @param {string} num */
  const open = (num) => { const s = document.getSelection(); if (!s || s.isCollapsed) onOpen(num); };
  return (
    <div className="footnote-list">
      <div className="footnote-list-header" role="heading" aria-level={2}>{entries.length > 1 ? 'Footnotes' : 'Footnote'}</div>
      <div className="footnote-list-card">
        {entries.map(([num, fn]) => (
          <div key={num} data-fn-row={num} className="footnote-list-item" onClick={() => open(num)}>
            <div className="footnote-list-num" role="button" tabIndex={0} aria-haspopup="dialog" aria-label={'Footnote ' + num}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(num); } }}>{num}</div>
            {/* a verse copied from here names itself (utils/passage-copy.js) */}
            <div className="footnote-list-words" data-copy-ref={fn.type === 'scripture' ? sheetReference(fn.ref) : undefined}>
              <NoteWords fn={fn} lookup={lookup} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
