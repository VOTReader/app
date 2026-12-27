/* VerseNotes: the Matthew Study Bible's notes at a verse, with "Study notes: At the end" (ChapterView, mode 'pdf').

   The notes of a chapter stand together after its last verse, 6,800 px down in Matthew 5, and nothing at a verse said
   it had any. A verse with notes ends in a small chevron, the sign of everything that opens in place; a tap opens that
   verse's notes under it (InlineNotes, as "In the text" shows them all), another closes them.

   A note on several verses ("5:3-4, 6, 8") is at each of its places: here one verse is asked about at a time, so the
   pills that point up to a note already on the page ("In the text", InlineEcho) would point at nothing.

   Which verses are open is kept for as long as the app is, by chapter: Back from a letter opened here finds the page
   as it was left, at the height the kept scroll place was measured on. */
import { UiIcon } from './UiIcon.jsx';
import { echoVersesForRef, getEchoesForVerse, getNotesForVerse, lastVerseOfFirstRange } from '../../utils/scripture-parse.js';
import { iconButtonProps } from '../../renderer/icon-button.js';

const KEPT = 'vot-study-notes-open';
/** @returns {Record<string, number[]>} */
const readKept = () => { try { return JSON.parse(sessionStorage.getItem(KEPT) || '{}') || {}; } catch (_e) { return {}; } };

/** The verses of a chapter whose notes are open, and the way to open or close one's. @param {string} pageKey "matthew-5"
    @param {number} [found] the verse of a note that search found: its notes are open then
    @returns {[number[], (verse: number) => void]} */
export function useOpenVerseNotes(pageKey, found) {
  const [all, setAll] = React.useState(readKept);
  const open = Array.isArray(all[pageKey]) ? all[pageKey] : [];
  const toggle = (/** @type {number} */ n) => {
    const kept = readKept();   // the chapter beside this one keeps its own
    const was = Array.isArray(kept[pageKey]) ? kept[pageKey] : [];
    const next = { ...kept, [pageKey]: was.includes(n) ? was.filter((v) => v !== n) : [...was, n] };
    try { sessionStorage.setItem(KEPT, JSON.stringify(next)); } catch (_e) { /* open for this page only */ }
    setAll(next);
  };
  React.useEffect(() => { if (found && !open.includes(found)) toggle(found); }, [found]); // eslint-disable-line react-hooks/exhaustive-deps -- once, as the reader comes to it
  return [open, toggle];
}

/** Every note on a verse, the ones it shares with other verses among them. @param {any} chapter @param {number} verse
    @returns {{ scriptures: any[], votNotes: any[], count: number }} */
export function notesOnVerse(chapter, verse) {
  const own = getNotesForVerse(chapter, verse);
  const shared = getEchoesForVerse(chapter, verse);
  const scriptures = [...own.scriptures, ...shared.scriptures];
  const votNotes = [...own.votNotes, ...shared.votNotes];
  return { scriptures, votNotes, count: scriptures.length + votNotes.length };
}

/** The keys a note's words have: one after the chapter ("study:matthew-16:panel-s0"), one at each verse that shows it
    ("study:matthew-16:18-s0"). The reader's marks on it are kept under the key of the place they were made at
    (renderer/mark-keys.js). @param {any} chapter @param {string} base "study:matthew-16:" @param {any} note @returns {string[]} */
export function noteKeys(chapter, base, note) {
  const at = (/** @type {any} */ notes, /** @type {string | number | null} */ place) => [['s', notes.scriptures], ['v', notes.votNotes]]
    .filter(([, list]) => list && list.includes(note)).map(([kind, list]) => base + place + '-' + kind + list.indexOf(note));
  return [...at(chapter, 'panel'), ...[lastVerseOfFirstRange(note.ref), ...echoVersesForRef(note.ref)].flatMap((v) => (v ? at(notesOnVerse(chapter, v), v) : []))];
}

/** What a note's block carries for the marks on it: its key here, and its other ones. @param {string} key
    @param {string[]} [keys] noteKeys */
export const noteMarkProps = (key, keys = []) => ({ 'data-hl-key': key, 'data-hl-dom': true, 'data-hl-also': keys.filter((k) => k !== key).join(' ') || undefined });

/** The chevron after a verse's last word. @param {{ verse: number, count: number, open: boolean, onToggle: () => void }} props */
export function VerseNotesMark({ verse, count, open, onToggle }) {
  return (
    <span className={'verse-notes-mark' + (open ? ' is-open' : '')} aria-expanded={open}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      {...iconButtonProps((count === 1 ? '1 study note' : count + ' study notes') + ' on verse ' + verse, onToggle)}>
      <UiIcon name="chev" /><i className="fn-tap" aria-hidden="true" />
    </span>
  );
}
