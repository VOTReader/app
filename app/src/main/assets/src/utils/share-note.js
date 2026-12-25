/* ═══════════════════════════════════════════════════════════════════════
   share-note — one note, sent one way from wherever it is shared
   ═══════════════════════════════════════════════════════════════════════
   The note's own sheet and the ⋯ of its row in Notes. A whole list or a notebook goes out as a document
   (utils/notes-export.js); one note is a passage and what the reader wrote about it. */

import { normalizeExcerptDisplay } from './excerpt-display.js';
import { shareText, shareLinkSetting, LINK_NAME, offerOtherLink } from './copy-share.js';
import { markedWords, mendedWords, passageSourceFor } from './passage-copy.js';
import { sharedText, canSwapLink } from './share-ending.js';

/** The words a note stands on, as they read on the page.
    @param {{ groupId?: string, fullText?: string }} note @param {{ ann: { text?: string } }[]} segs */
export function noteAnchor(note, segs) {
  return mendedWords(note.groupId || '', normalizeExcerptDisplay(note.fullText || segs.map((s) => s.ann.text || '').join(' … ')));
}

/**
 * The passage in quotes, "My note: ...", then what Settings > Sharing > When I share adds (SHARE1), named by the
 * note's first and last blocks ("John 3:16-18"). The link names the passage, never the note, and a note in the
 * reader's own journal sends the words alone (n6-08).
 * A15: the outcome is reported, never swallowed; a refusal points the reader at the note's text, and a share he
 * closed again offers the other link where there is one (ODDS1), as the selection's Share does.
 * @param {{ groupId?: string, body?: string, fullText?: string, keys?: string[] }} note
 * @param {{ key: string, ann: { text?: string } }[]} segs the note's marks (AnnotationStore.getByGroup)
 */
export function shareNote(note, segs) {
  const anchor = noteAnchor(note, segs);
  const keys = [...new Set(segs.length ? segs.map((s) => s.key) : note.keys || [])];
  const source = passageSourceFor(keys.length > 1 ? [keys[0], keys[keys.length - 1]] : keys, anchor.split(' … ').map((l) => l.split(/\s+/)));
  const textFor = (/** @type {'app' | 'site'} */ w) => sharedText(markedWords(note.groupId || '', anchor), source, { action: 'share', target: w, note: note.body || '' });
  const which = shareLinkSetting();
  const other = canSwapLink(source, 'share') ? /** @type {'app' | 'site'} */ (which === 'site' ? 'app' : 'site') : null;
  const say = (/** @type {string} */ text, more = {}) => { if (typeof showToast === 'function') showToast({ id: 'vot-toast-copy', className: 'vot-toast', text, ...more }); };
  return shareText(textFor(which)).then((outcome) => {
    if (other && outcome !== 'failed') {
      offerOtherLink(which, outcome, () => shareText(textFor(other)).then((again) => {
        if (again === 'copied-instead') say('Copied with the ' + LINK_NAME[other] + ' link. Paste it where you want to share it.');
      }));
    } else if (outcome === 'copied-instead') say('Copied instead. Paste the note where you want to share it.');
    else if (outcome === 'failed') say('Couldn’t share or copy. Select the note’s text to copy it by hand.', { durationMs: 6000, ariaLive: 'assertive' });
  });
}
