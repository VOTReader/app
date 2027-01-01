/* ═══════════════════════════════════════════════════════════════════════
   excerpt-display — pure helper (inlined into bundle-b + bundle-d graphs)
   ═══════════════════════════════════════════════════════════════════════
   Display-normalization for STORED user-captured excerpt text (note
   anchors / fullText, annotation segment text, journal note-card
   anchors). Poetry blocks render each line in its own <div>; before the
   TreeWalker capture fix (8469f3b), a selection spanning a line break
   was stored with the lines collapsed together — "gird up your
   loins,And become the man…". Those records persist in user data, so
   every surface that RENDERS stored excerpt text routes through this
   helper: it re-inserts the missing space after sentence punctuation
   that is immediately followed by an uppercase letter (the collapsed-
   line signature). New captures store real whitespace, so this is a
   no-op for them (Words To Live By since 2026-12-23, anchor-view.js). Same
   transform NoteRow shipped inline (now folded here); a `.` counts only
   after a small letter, so dotted abbreviations ("U.S.") are never split.
   ═══════════════════════════════════════════════════════════════════════ */

/**
 * @param {string | null | undefined} text
 * @returns {string}
 */
export function normalizeExcerptDisplay(text) {
  return (text || '').replace(/([,;:!?]|[a-z]\.)([A-Z])/g, '$1 $2');
}

/** Words in quotation marks; a passage that begins with its own has one pair, not two. @param {string} text */
export const inQuotes = (text) => '“' + (text[0] === '“' ? text.slice(1).replace(/”$/, '') : text) + '”';
