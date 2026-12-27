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
import { studyBibleOf } from './HistoryEntryCard.jsx';
import { continueEntry, continueLabel, continueWhere, leftWords, progressOf } from '../screens/HomeScreen.jsx';

/** Which History rows belong to a place. The Matthew Study Bible's chapters are of Studies, which lists it; the Bible's page does not
 *  (its Continue went to them, past the chapter left open in the Bible). @type {Record<'bible' | 'volumes' | 'studies', (entry: any) => boolean>} */
const HERE = {
  bible: (e) => e.type === 'chapter' && !studyBibleOf(e),
  volumes: (e) => e.type === 'letter' && typeof COL_BY_INDEX_SC !== 'undefined' && !!(COL_BY_INDEX_SC.get(e.volumeScreen) || {}).cardId,
  studies: (e) => e.type === 'study-chapter' || !!studyBibleOf(e),
};

/** @param {{ place: 'bible' | 'volumes' | 'studies', history?: any[] | null, onOpen?: (entry: any) => void }} props */
export function PlaceContinue({ place, history, onOpen }) {
  const entry = Array.isArray(history) && onOpen ? continueEntry(history, (e) => HERE[place](e) && !!continueLabel(e)) : null;
  if (!entry || !onOpen) return null;
  const lab = /** @type {{ title: string, place: string }} */ (continueLabel(entry));
  return (
    <NextCard step="Continue" title={lab.title} meta={[place !== 'bible' && continueWhere(entry, lab), leftWords(progressOf(entry))].filter(Boolean).join(' · ')}
      onClick={() => onOpen(entry)} />
  );
}
