/* ═══════════════════════════════════════════════════════════════════════
   StudyPanels — Cluster D (esbuild bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Annotation (2026-08-09, owner directive — all study prose markable):
   NON-interactive rows (commentary cites, un-tappable letter notes) carry
   the imperative-path trio (data-hl-key + data-hl-dom + StaticSubtree), so
   their prose highlights like any letter block. Tappable rows stay
   navigation chrome — their tap target IS the row, and their excerpt text
   is annotatable at the letter it opens. `hlKeyBase` comes from the owning
   chapter; absent (legacy callers) the panels render exactly as before. */

import { renderCommentaryCite } from './ModeToggle.jsx';
import { UiIcon } from './UiIcon.jsx';

export function StudyPanels({ scriptures, votNotes, onScriptureClick, onVotLetterClick, onStudyOpen = null, hlKeyBase }) {
  const hasScriptures = scriptures && scriptures.length > 0;
  const hasVot = votNotes && votNotes.length > 0;
  if (!hasScriptures && !hasVot) return null;
  const ann = (suffix) => hlKeyBase ? { 'data-hl-key': hlKeyBase + '-' + suffix, 'data-hl-dom': true } : {};
  return (
    <div className="study-panels">
      {hasScriptures && (
        <div className="study-panel-group">
          <div className="study-panel-group-title ui-label">Scripture references</div>
          <div className="scripture-refs ui-group" data-mark-entry={hlKeyBase && hlKeyBase + '-s'} data-mark-blocks={scriptures.length}>
            {scriptures.map((s, i) => {
              const hasVerse = !!MATTHEW_NKJV[s.cite];
              return hasVerse ? (
                <button key={i} className="scripture-ref" onClick={() => onScriptureClick && onScriptureClick(s)}>
                  <span className="scripture-ref-tag">{s.ref}</span>
                  <span className="scripture-ref-text">{s.cite}</span>
                  <UiIcon name="chev" size="sm" className="scripture-ref-chevron" />
                </button>
              ) : (
                <div key={hlKeyBase ? hlKeyBase + '-s' + i : i} className="scripture-ref scripture-ref-note" {...ann('s' + i)}>
                  <StaticSubtree>
                    <span className="scripture-ref-tag">{s.ref}</span>
                    <span className="scripture-ref-text">{renderCommentaryCite(s.cite, onScriptureClick ? (cite) => onScriptureClick({ ref: s.ref, cite }) : null, onStudyOpen)}</span>
                  </StaticSubtree>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {hasVot && (
        <div className="study-panel-group">
          <div className="study-panel-group-title ui-label">From the Volumes of Truth</div>
          <div className="vot-notes ui-group">
            {votNotes.map((n, i) => {
              const canTap = onVotLetterClick && !!resolveVotLetter(n.vol, n.letter);
              const volLabel = votNoteVolLabel(n);
              const hm = isHiddenManna(n);
              const badge = hm ? (
                <span className="vot-note-hm" title={"Hidden Manna — The Word of The Lord Spoken to Timothy"}>Hidden Manna</span>
              ) : canTap ? (
                <UiIcon name="chev" size="sm" className="vot-note-chevron" />
              ) : null;
              const inner = (
                <>
                  <div className="vot-note-header">
                    <span className="vot-note-ref">{n.ref}</span>
                    {volLabel && <span className="vot-note-vol">{volLabel}</span>}
                    {badge}
                  </div>
                  <div className="vot-note-letter">{n.letter}</div>
                  {n.excerpt && <div className="vot-note-excerpt">{n.excerpt}</div>}
                </>
              );

              return canTap ? (
                <button key={i} className="vot-note vot-note-tappable" onClick={() => onVotLetterClick(n.vol, n.letter, n.excerpt)}>{inner}</button>
              ) : (
                <div key={hlKeyBase ? hlKeyBase + '-v' + i : i} className="vot-note" {...ann('v' + i)}>
                  <StaticSubtree>{inner}</StaticSubtree>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
