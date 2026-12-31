/* What a reader marked in a study stands on the same words after the studies were set as published (c90). The marks here were made on
   corpus 89, some in every chapter: a key, the places, the words. A key that moved is in `moved`; where a passage was the app's own and
   is gone, `gone` says which took its place; `ours` are passages that stay, whose words were in part the app's own (the name and the
   Volume after "From The Volumes of Truth,"): there the app paints the place. `since` are marks whose own words the website changed later. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { viewOf } from './study-marks-view.mjs';
import { refindRange, viewText } from '../app/src/main/assets/src/renderer/anchor-view.js';
import { blockIndexOf } from '../app/src/main/assets/src/utils/hl-keys.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const { since, moved, gone, ours, marks } = JSON.parse(readFileSync(resolve(HERE, 'fixtures/study-marks-c89.json'), 'utf8'));
const chapters = new Map(new Function(readFileSync(resolve(HERE, '../app/src/main/assets/src/data/bible-studies.js'), 'utf8') + ';return BIBLE_STUDIES')()
  .flatMap((/** @type {any} */ s) => s.chapters).map((/** @type {any} */ c) => [c.id, c]));
/** The block with this key, as a mark counts in it; null: there is none, or it has no words. @param {string} key */
const now = (key) => {
  const [, id, n] = key.split(':'), blocks = chapters.get(id)?.blocks || [], b = blocks[blockIndexOf(blocks, Number(n))];
  return b ? viewOf(b) : null;
};
const bare = (/** @type {string} */ s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

describe('marks made before the studies were set as published', () => {
  it('stand on their words, in every chapter', () => {
    /** @type {string[]} */ const lost = [];
    for (const [key, start, end, text] of marks) {
      if (gone[key] || ours.includes(key) || since[key]) continue;
      const view = now(moved[key] || key), at = view && refindRange(view, start, end, text);
      if (!at || bare(viewText(view, at.start, at.end)) !== bare(text)) lost.push(key + ' “' + text + '” > ' + (at ? viewText(view, at.start, at.end) : view && view.text));
    }
    expect(lost).toEqual([]);
    expect(new Set(marks.map((/** @type {any[]} */ m) => m[0].split(':')[1])).size).toBeGreaterThanOrEqual(38);
  });
  it('whose words were the app’s own have a passage to stand on', () => {
    for (const to of [...Object.values(gone), ...ours]) expect(now(to)?.text, to).toBeTruthy();
  });
});
