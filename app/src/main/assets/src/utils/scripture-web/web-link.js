// @ts-check
/* web-link — a place on the Scripture Web to send to somebody (share, 12-23):
   …/app/scripture-web?p=bible:john:3:16&web=verse

   p is the verse's own key (utils/passage-link.js), so an app from before 12-23, which does not know web=, opens the
   verse itself. web= says what opens over it: that verse's card, or its chapter's. The name before the "?" is for the
   messenger's card. */

import { refOfVerse } from './pick.js';
import { endsOf } from './describe.js';
import { chapterName } from '../chapter-name.js';
import { PUBLIC_APP_URL } from '../passage-link.js';

/** What the open card is about, or null for one with no verse in it. @param {any} g @param {any} d @returns {{ name: string, ref: any, chapter?: boolean } | null} */
export function webPlace(g, d) {
  if (!d) return null;
  if (d.kind === 'verse') { const ref = refOfVerse(g, d.verse); return { name: ref.label, ref }; }
  if (d.kind === 'chapter') { const ref = refOfVerse(g, g.chapters[d.chapterIndex][2]); return { name: chapterName(ref.bookTitle, ref.chapter), ref, chapter: true }; }
  if (d.kind === 'arc') { const [ref, to] = endsOf(d); return ref && to ? { name: ref.label + ' ↔ ' + to.label, ref } : null; }
  return null;
}

/** @param {{ ref: any, chapter?: boolean }} at */
export function webLink({ ref, chapter }) {
  return PUBLIC_APP_URL + 'scripture-web?p=bible:' + ref.bookId + ':' + ref.chapter + ':' + ref.verse + '&web=' + (chapter ? 'chapter' : 'verse');
}
