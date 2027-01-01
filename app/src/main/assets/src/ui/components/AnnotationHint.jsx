/* The first row of the reader's ⋯ menu for a new reader: the gesture that marks words, in the tour's own words
   (TourController.highlightWords()); on a page of verses a tap is enough, and it says so. Only while he has no
   highlight, note or bookmark and AnnHintDismissedFlagStore isn't set: a tap on the row sets it, and so does his first
   long press (SelectionToolbar). The stores and TourController are read as globals, as a second copy would be a second
   state. */

import { useStoreVersion } from '../../hooks/use-store-version.js';
import { tapOpensVerse } from '../sheets/verse-tap.js';
import { MenuRow } from './MenuRow.jsx';
import { IconFrame } from './UiIcon.jsx';

/** True while the tip still has someone to teach. */
export function useAnnotationHintWanted() {
  const has = typeof AnnotationStore !== 'undefined' && typeof NoteStore !== 'undefined'
    && typeof BookmarkStore !== 'undefined' && typeof TourController !== 'undefined';
  const flag = typeof AnnHintDismissedFlagStore !== 'undefined' ? AnnHintDismissedFlagStore : null;
  useStoreVersion(has ? AnnotationStore : null);
  useStoreVersion(has ? NoteStore : null);
  useStoreVersion(has ? BookmarkStore : null);
  useStoreVersion(flag);
  if (!has || !flag || flag.is()) return false;
  return !(Object.keys(AnnotationStore.all() || {}).length > 0 || NoteStore.count() > 0 || BookmarkStore.count() > 0);
}

const HAND = (
  <IconFrame w="1.6" round>
    <path d="M9 11.5V5.5a1.5 1.5 0 0 1 3 0v5" />
    <path d="M12 10.5v-1a1.5 1.5 0 0 1 3 0v2" />
    <path d="M15 11.5v-.5a1.5 1.5 0 0 1 3 0v3.5c0 3.5-2 6-5.5 6S7.3 18.6 6 16l-1.8-3.5a1.4 1.4 0 0 1 2.4-1.4L8 13V7" />
  </IconFrame>
);

const VERSE_WORDS = 'Tap a verse to highlight it, write a note, copy it or see related verses.';

/**
 * The tip as a More-menu row. `onDone` closes the menu.
 * @param {{ onDone: () => void }} props
 */
export function AnnotationHintItem({ onDone }) {
  const wanted = useAnnotationHintWanted();
  if (!wanted) return null;
  const verses = tapOpensVerse() && [...document.querySelectorAll('.verses-block')].some((el) => !el.closest('[inert]'));
  return (
    <MenuRow className=" more-menu-hint" icon={HAND} label={verses ? VERSE_WORDS : TourController.highlightWords()} sub="Got it"
      onClick={() => { AnnHintDismissedFlagStore.set(); onDone(); }} />
  );
}
