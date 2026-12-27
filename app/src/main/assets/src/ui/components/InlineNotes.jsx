/* ═══════════════════════════════════════════════════════════════════════
   InlineNotes — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Annotation contract mirrors StudyPanels (2026-08-09): non-interactive
   study prose carries data-hl-key + data-hl-dom + StaticSubtree; tappable
   rows stay navigation chrome. `hlKeyBase` is the verse's own study key
   ('study:matthew-5:12') — suffixes keep these containers distinct from
   the verse text container that owns the bare key.

   Studies pass 3 (hub, 2026-11-18): a verse's notes are one card of rows in
   the parts the chapter's end already wears (StudyPanels): the verse in the
   accent, the reference or the letter's name, the kit chevron. Before, they
   hung off a gold rule in 10 px capitals inside hairline boxes, a look the
   rest of the app had left. The words and what a tap opens are unchanged. */

import { LetterNote, citeRows, markProps, votNoteParts } from './StudyPanels.jsx';

export function InlineNotes({ scriptures, votNotes, onScriptureClick, onVotLetterClick, onStudyOpen = null, hlKeyBase, keysOf = undefined }) {
  if (!scriptures.length && !votNotes.length) return null;
  const ann = markProps(hlKeyBase, keysOf);
  return (
    <div className="inline-notes ui-group" data-mark-entry={hlKeyBase && hlKeyBase + '-s'} data-mark-blocks={scriptures.length}>
      {citeRows(scriptures, ['inline-note-scripture', 'inline-note-tag', 'inline-note-cite', 'inline-note-chevron', 'inline-note-plain'], onScriptureClick, onStudyOpen, ann, hlKeyBase)}
      {votNotes.map((n, i) => {
        const canTap = onVotLetterClick && !!resolveVotLetter(n.vol, n.letter);
        return <LetterNote key={hlKeyBase + '-v' + i} name="inline-vot-note" onOpen={canTap && (() => onVotLetterClick(n.vol, n.letter, n.excerpt))} mark={ann('v' + i, n)}>{votNoteParts(n, 'inline-vot', canTap)}</LetterNote>;
      })}
    </div>
  );

}
