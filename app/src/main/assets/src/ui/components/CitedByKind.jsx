/* CitedByKind: the letters that cite a passage and, under them, the studies, each kind under its own count ("1 letter",
   "2 studies"), so the number that opened the list is found again in it: a study counts once, however many of its pages
   stand there. With no study among them the list says nothing more, nor with studies alone under a heading that
   counts them (`headed`). The verse's sheet and Search. */
import { citedBy, ofStudy } from '../../utils/scripture-web/verse-cites.js';
import { SectionLabel } from './UiParts.jsx';

/** @param {{ letters: any[], row: (l: any) => any, headed?: boolean }} props */
export function CitedByKind({ letters, row, headed = false }) {
  const studies = letters.filter(ofStudy), own = letters.filter((l) => !ofStudy(l));
  const part = (/** @type {any[]} */ list) => (list.length ? <><SectionLabel>{citedBy(list).said}</SectionLabel>{list.map(row)}</> : null);
  return studies.length && !(headed && !own.length) ? <>{part(own)}{part(studies)}</> : <>{letters.map(row)}</>;
}
