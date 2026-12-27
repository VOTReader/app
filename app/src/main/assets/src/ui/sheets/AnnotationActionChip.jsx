/* ═══════════════════════════════════════════════════════════════════════
   AnnotationActionChip — Cluster D (esbuild bundle-d.js)
   r-mark (the UI pass, mock v2 readers): a tapped mark opens the selection's
   sheet docked at the foot (by the mark itself in a window with room): its words, the style switch, the ten colours, then
   Add note, Copy, Share and Remove. A style or colour tap applies and closes.
   ═══════════════════════════════════════════════════════════════════════ */

import { normalizeExcerptDisplay } from '../../utils/excerpt-display.js';
import { uncoveredLine } from '../../renderer/mark-overlap.js';
import { snapshotGroups, offerUndoRemoved, changeMarks } from '../../utils/annotation-undo.js';
import { copyText as copyToClipboard, shareText } from '../../utils/copy-share.js';
import { markedWords, mendedWords, passageSourceFor } from '../../utils/passage-copy.js';
import { sharedText } from '../../utils/share-ending.js';
import { SheetGrab } from '../components/SheetHandle.jsx';
import { UiIcon } from '../components/UiIcon.jsx';
import { Tiles } from '../components/Tiles.jsx';
import { useNearWords } from '../components/near.js';
import { quotesKept } from '../components/VerseLines.jsx';

/** The box around a mark on the page (all its lines), or the spot that was tapped. @param {any} chip */
function markBox(chip) {
  // of a study note that stands twice on the page, the copy tapped (renderer/mark-keys.js)
  const here = (/** @type {Element} */ m) => { const copy = m.closest('[data-hl-also]'); return !copy || copy.getAttribute('data-hl-key') === chip.hlKey; };
  const marks = [...document.querySelectorAll('mark[data-group-id="' + CSS.escape(chip.groupId) + '"]')].filter(here).map((m) => m.getBoundingClientRect()).filter((r) => r.width);
  if (!marks.length) return { top: chip.y, bottom: chip.y, left: chip.x, right: chip.x };
  return { top: Math.min(...marks.map((r) => r.top)), bottom: Math.max(...marks.map((r) => r.bottom)),
    left: Math.min(...marks.map((r) => r.left)), right: Math.max(...marks.map((r) => r.right)) };
}

const STYLES = [['highlight', 'Highlight', 'Highlighter'], ['underline', 'Underline', 'Underline'], ['squiggle', 'Wavy underline', 'Wavy']];

export function AnnotationActionChip({ chip, onClose, onNoteRequest }) {
  const [confirming, setConfirming] = React.useState(false);
  // Reset whenever a fresh chip opens (different group)
  const lastGroupRef = React.useRef(null);
  React.useEffect(() => {
    if (chip && chip.groupId !== lastGroupRef.current) {
      lastGroupRef.current = chip.groupId;
      setConfirming(false);
    }
  }, [chip]);
  // Same modal treatment its popover siblings got (MultiNotePopover,
  // BookmarkPopover): scrim + Escape already existed; this adds the
  // focus/semantics half. Must run before the early returns (hooks rule).
  const trapRef = useFocusTrap(!!chip);
  useNearWords(trapRef, !!chip, () => markBox(chip));
  if (!chip) return null;
  const { hlKey, groupId } = chip;
  const segs = AnnotationStore.getByGroup ? AnnotationStore.getByGroup(groupId) : [];
  // Tapped on another copy of a study note, it is kept under that note's other key (renderer/mark-keys.js).
  const ann = (AnnotationStore.get(hlKey) || []).find(h => h.groupId === groupId) || (segs[0] && segs[0].ann);
  if (!ann) return null;
  const kind = ann.kind || 'highlight';
  const kindLabel = kind === 'underline' ? 'underline' : kind === 'squiggle' ? 'wavy underline' : 'highlight';
  // Note-ness is a NoteStore entry, not the kind.
  const isNote = typeof NoteStore !== 'undefined' && !!NoteStore.get(groupId);
  // Write-time normalize (see SelectionToolbar): old collapsed ann.text must not seed a fresh note's fullText.
  const words = mendedWords(groupId, normalizeExcerptDisplay((segs.length ? segs.map(s => s.ann.text || '') : [ann.text || '']).join(' … ')));

  const remove = () => {
    const gone = snapshotGroups([groupId]);   // A06.6
    AnnotationStore.removeGroup(groupId);
    NoteStore.remove(groupId);
    onClose();
    offerUndoRemoved(gone, isNote ? 'Note removed' : kindLabel.charAt(0).toUpperCase() + kindLabel.slice(1) + ' removed');
  };

  const markKeys = [...new Set(segs.length ? segs.map((s) => s.key) : [hlKey])];
  const recolor = (color) => {
    changeMarks(markKeys, 'Color changed', () => {
      AnnotationStore.recolorGroup(groupId, color);
      if (isNote) NoteStore.update(groupId, { color });
    });
    onClose();
  };

  const restyle = (newKind) => {
    // Change the VISUAL style of an existing annotation. Note-ness is unchanged.
    changeMarks(markKeys, 'Style changed', () => AnnotationStore.convertGroup(groupId, newKind));
    // Mirror the NoteSheet: restyling a note updates the last-used note default.
    if (isNote && typeof NoteDefaultStore !== 'undefined') NoteDefaultStore.set(newKind, ann.color);
    onClose();
  };

  // FIXC: Copy and Share report through the selection's copy toast. The app's showToast takes an options object and
  // drops a bare string (with a console warning), so "Copied", "Could not copy" and "Could not share" never showed.
  const showToast = (/** @type {string} */ m) => {
    const show = /** @type {any} */ (globalThis).showToast;
    if (typeof show === 'function') show({ id: 'vot-toast-copy', className: 'vot-toast', text: m });
  };
  const toast = (m) => { if (typeof showToast === 'function') showToast(m); };
  // SHARE1 (Corbin 2026-11-12): a mark's Copy and Share add what Settings > Sharing says, as the selection's do.
  /** @param {'copy' | 'share'} action */
  const textFor = (action) => sharedText(markedWords(groupId, words), passageSourceFor(markKeys.length > 1 ? [markKeys[0], markKeys[markKeys.length - 1]] : markKeys,
    words.split(' … ').map((l) => l.split(/\s+/))), { action });
  const copy = () => { onClose(); copyToClipboard(textFor('copy')).then((r) => toast(r === 'copied' ? 'Copied' : 'Couldn’t copy')); };
  const share = () => { onClose(); shareText(textFor('share')).then((r) => { if (r === 'copied-instead') toast('Copied'); else if (r === 'failed') toast('Couldn’t share'); }); };

  const convertToNote = () => {
    // Attach a note to this mark, keeping its style + colour; record it as the next note's default.
    const keys = [...new Set(segs.map(s => s.key))];
    NoteStore.set(groupId, { color: ann.color, fullText: words, keys, body: '' });
    if (typeof NoteDefaultStore !== 'undefined') {
      NoteDefaultStore.set(kind === 'note' ? 'highlight' : kind, ann.color);
    }
    onClose();
    // freshGroup=false — the mark existed BEFORE the note; discarding the
    // never-saved note must remove only the NoteStore record, not the mark.
    if (onNoteRequest) onNoteRequest(groupId, /*startInEditMode=*/true, /*freshGroup=*/false);
  };

  return (
    <>
      <div
        className="rd-sheet-scrim"
        aria-hidden="true"
        onClick={onClose}
        onContextMenu={(e) => { e.preventDefault(); onClose(); }}
      />
      <div
        className="ann-chip rd-sheet"
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label={`${kindLabel} actions`}
        onClick={(e) => e.stopPropagation()}
      >
        <SheetGrab onClose={onClose} />
        {confirming ? (
          <ConfirmStrip
            // RC.11: a mark it covers comes back, so the question says so.
            question={[`Remove this ${kindLabel}?`, uncoveredLine([groupId], AnnotationStore)].filter(Boolean).join(' ')}
            yesLabel="Yes, remove"
            onCancel={() => setConfirming(false)}
            onConfirm={remove}
          />
        ) : (
          <>
            {words && <div className="rd-quote">{quotesKept(words)}</div>}
            <div className="ui-seg rd-seg" role="radiogroup" aria-label="Style">
              {STYLES.map(([id, label, word]) => (
                <button key={id} type="button" className={'ui-seg-item sel-style-btn' + (id === 'highlight' ? '' : ' sel-style-btn-' + id) + (kind === id || (id === 'highlight' && kind === 'note') ? ' active' : '')}
                  onClick={() => restyle(id)} title={label} aria-label={label} role="radio" aria-checked={kind === id || (id === 'highlight' && kind === 'note')}>{word}</button>
              ))}
            </div>
            <div className="rd-colors" role="radiogroup" aria-label="Color">
              {HL_COLORS.map(c => (
                <button key={c} type="button" className={'sel-color-btn' + (ann.color === c ? ' active' : '')} data-color={c}
                  onClick={() => recolor(c)} title={c} aria-label={c} role="radio" aria-checked={ann.color === c} />
              ))}
            </div>
            {/* Destructive action LAST, in red, so a tap aimed at the common actions can't land on it. */}
            <Tiles>
              {!isNote && <button type="button" className="rd-tile ann-chip-btn" onClick={convertToNote} title="Add a note" aria-haspopup="dialog"><UiIcon name="note" /><span>Add note</span></button>}
              <button type="button" className="rd-tile ann-chip-btn" onClick={copy} title="Copy"><UiIcon name="copy" /><span>Copy</span></button>
              <button type="button" className="rd-tile ann-chip-btn" onClick={share} title="Share"><UiIcon name="share" /><span>Share</span></button>
              <button type="button" className="rd-tile ann-chip-btn is-danger" onClick={() => setConfirming(true)} title="Remove"><UiIcon name="trash" /><span>Remove</span></button>
            </Tiles>
          </>
        )}
      </div>
    </>
  );
}
