// @ts-check
/* first-letter: where The Volumes of Truth begin, "A Word of Warning", before Letter 1 (Timothy, 2026-12-30). Begin
   reading opens it (n114, A08.1), and so does every "Start here"; what it is called and where it stands is the reading
   order's own. */

import { placeName } from './reading-order.js';

export const FIRST_LETTER = Object.freeze({ volKey: 'one', id: 'a-word-of-warning', screen: 'vot-one-letter' });

/** @returns {{ name: string, facts: string }} "A Word of Warning" and "Volume One · Preface" */
export function firstLetterWords() {
  const { title, sub, collection } = placeName({ kind: 'letter', col: FIRST_LETTER.volKey, id: FIRST_LETTER.id });
  return { name: title, facts: collection + ' · ' + sub };
}
