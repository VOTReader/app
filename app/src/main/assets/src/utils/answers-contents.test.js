// @ts-nocheck
/* answers-contents — an Answers topic's sections and passages, for the contents navigator. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { answersContents, passageTextBefore, answersSource, passageSource, isQuotedWords } from './answers-contents.js';

const P = (text, align = 'justify') => ({ text, align });

describe('answersContents', () => {
  it('groups passages under the bold centred headings, each starting at its first paragraph', () => {
    const c = answersContents({ paragraphs: [
      P('**I AM COME**', 'center'),                                   // 0
      P('_2/4/11_ **_From The Lord, Our God and Savior_**'),          // 1  passage 1 starts
      P('Thus says The Lord: My sons and daughters…'),                // 2
      P('~ [From “I AM COME” ~ Volume 5]', 'right'),                  // 3
      P('✦', 'center'),                                               // 4  divider: no passage
      P('"Beloved, hear Me…"'),                                       // 5  passage 2 starts
      P('~ [From “The Cups of the Thirsty” ~ Volume 4]', 'right'),    // 6
      P('**I Shall Return**', 'center'),                              // 7
      P('"Behold, I come quickly…"'),                                 // 8
      P('~ [From "The Measuring Line" ~ Volume 5]', 'right'),         // 9  straight quotes too
    ] });
    expect(c.passages).toBe(3);
    expect(c.sections.map((s) => [s.title, s.index, s.passages.length])).toEqual([
      ['I AM COME', 0, 2], ['I Shall Return', 7, 1],
    ]);
    expect(c.sections[0].passages).toEqual([
      { index: 1, title: 'I AM COME', collection: 'Volume 5' },
      { index: 5, title: 'The Cups of the Thirsty', collection: 'Volume 4' },
    ]);
    expect(c.sections[1].passages[0]).toEqual({ index: 8, title: 'The Measuring Line', collection: 'Volume 5' });
  });

  it('passages before the first heading form an untitled lead section; bold that is not centred is not a heading', () => {
    const c = answersContents({ paragraphs: [
      P('**Hear, O people**'),                                        // bold prose, justified: not a heading
      P('~ [From “Hear” ~ The Lord\'s Rebuke]', 'right'),
      P('**Section**', 'center'),
      P('text'),
      P('~ [From “Two” ~ Letters to the Flock]', 'right'),
    ] });
    expect(c.sections.map((s) => s.title)).toEqual(['', 'Section']);
    expect(c.sections[0].passages[0]).toEqual({ index: 0, title: 'Hear', collection: "The Lord's Rebuke" });
  });

  it('a bold-italic line closing a poem is the poem\'s words, not a section (Corbin 2026-10-21: "The Only Truth 0")', () => {
    const c = answersContents({ paragraphs: [
      P('**The Only Truth**', 'center'),                                         // 0 the excerpt's title
      P('_For I AM, and have always been,_\n_The Way and The Life,_', 'center'),  // 1 passage starts
      P('**_YAHUSHUA-YAHUWAH._**', 'center'),                                    // 2 the poem's last line
      P('~ [From “The Only Truth” ~ Words To Live By: Part Two]', 'right'),      // 3
      P('**Wonderful**', 'center'),                                              // 4
      P('"Beloved…"'),                                                           // 5
      P('~ [From “Wonderful” ~ Words To Live By: Part One]', 'right'),           // 6
    ] });
    expect(c.sections.map((s) => [s.title, s.index, s.passages.length])).toEqual([
      ['The Only Truth', 0, 1], ['Wonderful', 4, 1],
    ]);
    expect(c.sections[0].passages[0]).toEqual({ index: 1, title: 'The Only Truth', collection: 'Words To Live By: Part Two' });
  });

  it('an empty or odd entry is an empty contents, never a throw', () => {
    expect(answersContents(null)).toEqual({ sections: [], passages: 0 });
    expect(answersContents({ paragraphs: [P(''), null, P('✦', 'center')] })).toEqual({ sections: [], passages: 0 });
  });

});

describe('on the real corpus', () => {
  const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'answers.js'), 'utf8');
  const ctx = {};
  runInNewContext(src, ctx);
  it('counts every source line of every entry exactly once', () => {
    let total = 0;
    for (const e of ctx.ANSWERS) {
      const c = answersContents(e);
      const lines = e.paragraphs.filter((p) => /^(~ \[From |\*\*(From|Excerpts?|Excerpts? from|Except from):\*\*)/.test(p.text)).length;
      expect(c.passages, e.id).toBe(lines);
      expect(c.sections.flatMap((s) => s.passages).length, e.id).toBe(lines);
      total += c.passages;
    }
    expect(total).toBeGreaterThan(1500);
  });
  it('every passage starts at a real paragraph, in order, and names its source', () => {
    for (const e of ctx.ANSWERS) {
      const idx = answersContents(e).sections.flatMap((s) => s.passages);
      for (let i = 0; i < idx.length; i++) {
        expect(idx[i].index, e.id).toBeGreaterThanOrEqual(0);
        expect(idx[i].index, e.id).toBeLessThan(e.paragraphs.length);
        if (i) expect(idx[i].index, e.id).toBeGreaterThan(idx[i - 1].index);
        expect(idx[i].title.length, e.id).toBeGreaterThan(0);
      }
    }
  });
  it('no section title carries the site\'s emphasis marks, and a poem\'s bold-italic line never heads one', () => {
    for (const e of ctx.ANSWERS) {
      for (const s of answersContents(e).sections) {
        expect(s.title, e.id + ' ' + s.title).not.toMatch(/[_*‗]/);
      }
    }
    const name = answersContents(ctx.ANSWERS.find((e) => e.id === 'the-name-of-the-lord'));
    expect(name.sections.find((s) => s.title === 'The Only Truth').passages.map((p) => p.title)).toEqual(['The Only Truth']);
  });
  it('The Coming of The Lord: 54 passages under its named sections', () => {
    const c = answersContents(ctx.ANSWERS.find((e) => e.id === 'the-coming-of-the-lord'));
    expect(c.passages).toBe(54);
    expect(c.sections[0].title).toBe('I AM COME');
    expect(c.sections[0].passages[0]).toMatchObject({ title: 'I AM COME', collection: 'Volume 5' });
  });
});

describe('passageTextBefore', () => {
  const paras = [
    P('**I AM COME**', 'center'),                                              // 0
    P('_2/4/11_ **_From The Lord, Our God and Savior_**\n_The Word of The Lord_'), // 1 dated header: left out
    P('_Thus says The Lord:_ My sons and daughters{{ref:John 3:16}}, **hear**.'),  // 2
    P('Beloved, let go.'),                                                      // 3
    P('~ [From “I AM COME” ~ Volume 5]', 'right'),                             // 4
    P('✦', 'center'),                                                           // 5
    P('Second passage.'),                                                       // 6
    P('~ [From “B” ~ Volume 4]', 'right'),                                      // 7
  ];
  it('quotes the passage a source line closes, header out and marks stripped', () => {
    expect(passageTextBefore(paras, 4)).toBe('Thus says The Lord: My sons and daughters , hear. Beloved, let go.');
  });
  it('stops at the previous source line / divider', () => {
    expect(passageTextBefore(paras, 7)).toBe('Second passage.');
  });
  it('quotes a poem through its closing bold-italic line (that line is not a heading)', () => {
    expect(passageTextBefore([
      P('**The Only Truth**', 'center'),
      P('_For I AM, and have always been,_', 'center'),
      P('**_YAHUSHUA-YAHUWAH._**', 'center'),
      P('~ [From “The Only Truth” ~ Words To Live By: Part Two]', 'right'),
    ], 3)).toBe('For I AM, and have always been, YAHUSHUA-YAHUWAH.');
  });
  it('is empty when there is nothing to quote', () => {
    expect(passageTextBefore(paras, 0)).toBe('');
    expect(passageTextBefore(null, 3)).toBe('');
  });
});

describe('answersSource', () => {
  it('splits a source line into its title and collection, curly or straight quotes', () => {
    expect(answersSource('~ [From “Pentecost” ~ Volume 6]')).toEqual({ title: 'Pentecost', collection: 'Volume 6' });
    expect(answersSource('~ [From "Pentecost" ~ Volume 6]')).toEqual({ title: 'Pentecost', collection: 'Volume 6' });
  });

  it('is null for anything that is not a source line', () => {
    expect(answersSource('~ [From The Lord]')).toBe(null);
    expect(answersSource('plain words')).toBe(null);
    expect(answersSource(42)).toBe(null);
    expect(answersSource(null)).toBe(null);
  });
});

describe('answersContents — an attribution that is not a source line', () => {
  it('a passage closed by a bare attribution keeps its place with no title or collection', () => {
    const c = answersContents({ paragraphs: [
      P('Some words.'),
      P('~ [From The Lord]', 'right'),
    ] });
    expect(c.passages).toBe(1);
    expect(c.sections[0].passages).toEqual([{ index: 0, title: '', collection: '' }]);
  });

  it('a source line with no passage before it starts at its own paragraph', () => {
    const c = answersContents({ paragraphs: [P('~ [From “Solo” ~ Volume 1]', 'right')] });
    expect(c.passages).toBe(1);
    expect(c.sections[0].passages).toEqual([{ index: 0, title: 'Solo', collection: 'Volume 1' }]);
  });
});

describe('passageSource', () => {
  const paras = [
    P('words'),                                              // 0
    P('more words'),                                         // 1
    P('~ [From “T” ~ C]', 'right'),                          // 2
  ];

  it('is null with no paragraphs, or when they run past the source line', () => {
    expect(passageSource(null, 0, 2)).toBe(null);
    expect(passageSource('nope', 0, 2)).toBe(null);
    expect(passageSource([P('words'), P('more words')], 0, 5)).toBe(null);
  });

  it('names the source closing the passage, the first at or after from', () => {
    expect(passageSource(paras, 0, 2)).toEqual({ title: 'T', collection: 'C' });
    expect(passageSource(paras, 2, 2)).toEqual({ title: 'T', collection: 'C' });
  });

  it('is null when the source line comes before to (the quote spans passages)', () => {
    expect(passageSource(paras, 0, 3)).toBe(null);
  });

  it('skips empty, missing and untexted paragraphs on the way', () => {
    expect(passageSource([
      null,
      {},
      P(''),
      P('words'),
      P('~ [From “T” ~ C]', 'right'),
    ], 0, 4)).toEqual({ title: 'T', collection: 'C' });
  });

  it('is null when a ✦ comes first: words of the site\'s own, or a verse it quotes, between two letters', () => {
    const between = [P('~ [From “One” ~ C]', 'right'), P('"YahuShua" means…'), P('a note'), P('✦', 'center'), P('words'), P('~ [From “Two” ~ C]', 'right')];
    expect([1, 2].map((i) => passageSource(between, i, i))).toEqual([null, null]);
    expect(passageSource(between, 1, 2)).toBe(null);
    expect(passageSource(between, 3, 4)).toEqual({ title: 'Two', collection: 'C' });   // chosen from the ✦ on: the letter's words
  });

  it('is null when a section heading comes first', () => {
    expect(passageSource([
      P('words'),
      P('**Head**', 'center'),
      P('~ [From “T” ~ C]', 'right'),
    ], 0, 2)).toBe(null);
  });
});

describe('isQuotedWords', () => {
  it('is the letter\'s own words, not the topic\'s frame', () => {
    expect(isQuotedWords(P('Real words.'))).toBe(true);
    expect(isQuotedWords(null)).toBe(false);
    expect(isQuotedWords({})).toBe(false);
    expect(isQuotedWords(P(''))).toBe(false);
    expect(isQuotedWords(P('~ [From “T” ~ C]', 'right'))).toBe(false);
    expect(isQuotedWords(P('✦', 'center'))).toBe(false);
    expect(isQuotedWords(P('**Head**', 'center'))).toBe(false);
  });
});
