/* A STUDY'S OPENING CHAPTER BY ANOTHER OF ITS NAMES (search W2, ladder d04-049, 2026-12-02). A study's first chapter
   is titled "Preface"; a reader names it "introduction" (or intro, foreword, prologue), the way ref-parser.js already reads
   "v7 introduction" as Volume Seven's preface. The title table holds the opening part's names as one near-synonym group, so
   "the messiah the lamb of god introduction" names "... The Lamb of God — Preface", not the chapter beside it whose body
   says the study's words as often. Fixture titles only. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildTitles, scoreTitles } from './titles.js';
import { TITLE_WORDS } from './search-tables.fixture.js';

const STOP = new Set('the a an and or of in on to for with by from is was are'.split(' '));
let n = 0;
const study = (chapterId, title) => ({ id: 'd' + (n++), kind: 'bible-study', volumeId: 'bible-studies', letterId: 'lamb', studyChapterId: chapterId, title, text: title + ' is spoken of here.' });
const DOCS = [
  study('lamb-ch0', 'YahuShua The Messiah, The Lamb of God — Preface'),
  study('lamb-ch1', 'YahuShua The Messiah, The Lamb of God — I Am The Passover and The Lamb'),
  study('lamb-ch2', 'YahuShua The Messiah, The Lamb of God — Anointing and Entry into Jerusalem'),
];
let prev;
beforeAll(() => { prev = window.VotSearchData; window.VotSearchData = { STOP_WORDS_TRIMMED: STOP, SYNONYM_MAP: {}, TITLE_WORDS }; });
afterAll(() => { window.VotSearchData = prev; });
const first = (q) => (scoreTitles(q, { index: buildTitles(DOCS, {}) })[0] || {}).uk;

describe('a study opening chapter named by another of its names', () => {
  it.each(['the messiah the lamb of god introduction', 'the messiah the lamb of god intro', 'yahushua the messiah the lamb of god foreword'])('"%s" names the Preface', (q) => {
    expect(first(q)).toBe('bible-studies/lamb-ch0');
  });
  it('the title typed as printed still names it', () => {
    expect(first('the lamb of god preface')).toBe('bible-studies/lamb-ch0');
  });
});
