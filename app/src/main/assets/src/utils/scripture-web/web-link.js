// @ts-check
/* web-link — a place on the Scripture Web to send to somebody (share, 12-23):
   …/app/scripture-web?p=bible:john:3:16&web=verse

   p is the verse's own key (utils/passage-link.js), so an app from before 12-23, which does not know web=, opens the
   verse itself. web= says what opens over it: that verse's card (verse), a passage's of three verses from there on
   (verses:3), or its chapter's (chapter). The name before the "?" is for the messenger's card. */

import { refOfVerse } from './pick.js';
import { endsOf } from './describe.js';
import { chapterName } from '../chapter-name.js';
import { PUBLIC_APP_URL } from '../passage-link.js';

/** What the open card is about, or null for one with no verse in it. @param {any} g @param {any} d @returns {{ name: string, ref: any, chapter?: boolean, verses?: number } | null} */
export function webPlace(g, d) {
  if (!d) return null;
  if (d.kind === 'verse') { const ref = refOfVerse(g, d.verse); return { name: d.label || ref.label, ref, verses: d.verseEnd - d.verse + 1 }; }
  if (d.kind === 'chapter') { const ref = refOfVerse(g, g.chapters[d.chapterIndex][2]); return { name: chapterName(ref.bookTitle, ref.chapter), ref, chapter: true }; }
  if (d.kind === 'arc') { const [ref, to] = endsOf(d); return ref && to ? { name: ref.label + ' ↔ ' + to.label, ref, verses: ref.end - Math.min(d.from, d.to) + 1 } : null; }
  return null;
}

/** @param {{ ref: any, chapter?: boolean, verses?: number }} at */
export function webLink({ ref, chapter, verses = 1 }) {
  return PUBLIC_APP_URL + 'scripture-web?p=bible:' + ref.bookId + ':' + ref.chapter + ':' + ref.verse + '&web=' + (chapter ? 'chapter' : verses > 1 ? 'verses:' + verses : 'verse');
}
