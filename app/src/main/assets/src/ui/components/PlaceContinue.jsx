/* ═══════════════════════════════════════════════════════════════════════
   PlaceContinue — "Continue", inside one place. Cluster D (bundle-d.js)
   ═══════════════════════════════════════════════════════════════════════
   Home's Continue is the newest thing read anywhere. The Volumes, the Bible
   and Studies each keep their own under their hero: the newest place read in
   THEM, from the reader's History, so going to the Bible after a letter still
   finds the chapter left open there. No History (switched off, or nothing
   read here): nothing is drawn.
   ═══════════════════════════════════════════════════════════════════════ */

import { NextCard } from './UiParts.jsx';
import { continueEntry, continueLabel, continueWhere, leftWords } from '../screens/HomeScreen.jsx';
import { entryReadRef } from './HistoryEntryCard.jsx';
import { readingChipWpm, readingProgress } from './ReadingMinChip.jsx';

/** Which History rows belong to a place. @type {Record<'bible' | 'volumes' | 'studies', (entry: any) => boolean>} */
const HERE = {
  bible: (e) => e.type === 'chapter',
  volumes: (e) => e.type === 'letter' && typeof COL_BY_INDEX_SC !== 'undefined' && !!(COL_BY_INDEX_SC.get(e.volumeScreen) || {}).cardId,
  studies: (e) => e.type === 'study-chapter',
};

/** @param {{ place: 'bible' | 'volumes' | 'studies', history?: any[] | null, onOpen?: (entry: any) => void }} props */
export function PlaceContinue({ place, history, onOpen }) {
  const entry = Array.isArray(history) && onOpen ? continueEntry(history.filter((e) => e && HERE[place](e) && continueLabel(e))) : null;
  if (!entry || !onOpen) return null;
  const lab = /** @type {{ title: string, place: string }} */ (continueLabel(entry));
  const ref = entryReadRef(entry);
  const at = ref ? readingProgress(ref.key, readingChipWpm()) : null;
  return (
    <NextCard step="Continue" title={lab.title} meta={[place === 'bible' ? lab.place : continueWhere(entry, lab), leftWords(at)].filter(Boolean).join(' · ')}
      onClick={() => onOpen(entry)} />
  );
}
