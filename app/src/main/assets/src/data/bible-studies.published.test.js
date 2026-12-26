/* The studies say what their sources say (c90): four are pages of the website, held to it by tools/site-sync/studies.mjs (proveStudy);
   the Lamb of God is a book. What a proof against a page cannot see from here: the numbering, the notes, and no word of our own. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { segmentsReadText } from '../utils/segment-dom-text.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const all = new Function(readFileSync(resolve(HERE, 'bible-studies.js'), 'utf8') + ';return BIBLE_STUDIES')();
const study = (/** @type {string} */ id) => all.find((/** @type {any} */ s) => s.id === id);
const chapter = (/** @type {string} */ id) => all.flatMap((/** @type {any} */ s) => s.chapters).find((/** @type {any} */ c) => c.id === id);
const lines = (/** @type {any} */ b) => (b.lines || (b.segments ? [b.segments] : []));
const text = (/** @type {any} */ c) => c.blocks.map((/** @type {any} */ b) => (b.text ? b.text : lines(b).map(segmentsReadText).join(' '))).join('\n');
const marks = (/** @type {any} */ c) => c.blocks.flatMap((/** @type {any} */ b) => lines(b).flat()).filter((/** @type {any} */ s) => s.t === 'fn').map((/** @type {any} */ s) => Number(s.v));

it('the file is plain JSON between its brackets: the watch over new recordings reads it so, and stopped on a comma too many (12-25)', () => {
  const js = readFileSync(resolve(HERE, 'bible-studies.js'), 'utf8');
  expect(JSON.parse(js.slice(js.indexOf('['), js.lastIndexOf(']') + 1))).toHaveLength(all.length);
});

describe('the studies the website has as pages', () => {
  it('count their notes through the whole page, one after another, and each opens something', () => {
    for (const [id, n] of /** @type {[string, number][]} */ ([['state-of-the-dead', 25], ['grace-and-the-law', 16], ['trinity-exposed', 23], ['purity', 0]])) {
      const seen = study(id).chapters.flatMap(marks);
      expect(seen, id).toEqual(Array.from({ length: n }, (_x, k) => k + 1));
      for (const c of study(id).chapters) expect(Object.keys(c.footnotes).map(Number), c.id).toEqual(marks(c));
    }
  });
  it('The State of the Dead is an Introduction and PART 1 to PART 4, the number and the title alike', () => {
    const cs = study('state-of-the-dead').chapters;
    expect(cs.map((/** @type {any} */ c) => c.num)).toEqual([0, 1, 2, 3, 4]);
    expect(cs.map((/** @type {any} */ c) => c.title.split(/:| -/)[0])).toEqual(['Introduction', 'PART 1', 'PART 2', 'PART 3', 'PART 4']);
  });
  it('underline what the website underlines', () => {
    const u = (/** @type {string} */ id) => study(id).chapters.flatMap((/** @type {any} */ c) => c.blocks.flatMap((/** @type {any} */ b) => lines(b).flat())).filter((/** @type {any} */ s) => s.u).length;
    for (const id of ['state-of-the-dead', 'grace-and-the-law', 'trinity-exposed', 'purity']) expect(u(id), id).toBeGreaterThan(80);
  });
});

describe('no word of our own', () => {
  it('in the preface of The Lamb of God, on its chart, and after the last line of the Odds Chart', () => {
    expect(text(chapter('lamb-of-god-ch0'))).not.toMatch(/This study presents/);
    expect(text(chapter('lamb-of-god-ch15'))).not.toMatch(/fulfilling The Sign/);
    expect(text(chapter('odds-chart-ch1')).trim()).toMatch(/55 prophecies = 1 chance in 36,028,797,018,963,968$/);
  });
  it('Gethsemane and the arrest stand under Tuesday night, as the book has them and as they are read', () => {
    expect(text(chapter('lamb-of-god-ch3'))).toMatch(/YahuShua Is Arrested in the Garden of Gethsemane/);
    expect(chapter('lamb-of-god-ch4').blocks[0].text).toBe('YahuShua Is Accused Before the High Priest');
  });
  it('a passage in the NKJV is the app’s own Bible’s; a study keeps only the words of another edition', () => {
    for (const s of all) for (const c of s.chapters) for (const ref of Object.keys(c.nkjv || {})) expect(ref, c.id).toMatch(/ \((?:CJB|NASB|KJV|GNT|CEB)\)$|-\d+:/);   // or one over two chapters, which no Bible lookup reads
  });
});
