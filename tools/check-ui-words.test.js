/* check-ui-words: no new long sentence of ours in the interface (Corbin 12-23, "only tight explanations"; 12-25,
   "sometimes Claude puts too much of its own words in my app"). The first block pins what the scanner reads and what
   it leaves alone; the last runs it on the tree against tools/ui-words.allow.json. In-process, offline, about a second. */
import { describe, it, expect } from 'vitest';
import { longSentences, sentencesOf, isProse, isKeywordList, wordCount, compare, scan, readAllow, MAX_WORDS, MAX_TEXT_WORDS } from './check-ui-words.mjs';

const LONG = 'This line says far more than any reader of the app needs to know before they can use the thing at all.';
const found = (/** @type {string} */ src) => longSentences(src, 'x.jsx').map((x) => x.sentence);

describe('what the scanner reads', () => {
  it('counts the words of a sentence, not its numbers in passing or its marks', () => {
    expect(wordCount('Tap Back up now, then try again.')).toBe(7);
    expect(wordCount('John 3:16 — read it.')).toBe(4);
    expect(wordCount(LONG)).toBeGreaterThan(MAX_WORDS);
  });

  it('splits sentences at a stop before a capital, not inside a reference or a number', () => {
    expect(sentencesOf('Couldn’t load it. Check your connection, then try again.')).toEqual(['Couldn’t load it.', 'Check your connection, then try again.']);
    expect(sentencesOf('Read John 3:16 and 1.5 more.')).toEqual(['Read John 3:16 and 1.5 more.']);
  });

  it('finds a long sentence in JSX text, in an element with parts, in a string and in a template', () => {
    expect(found(`const a = <p>${LONG}</p>;`)).toEqual([LONG]);
    expect(found(`const a = <p>This line says far more than any reader of the {app} needs to know before they can use the thing at all.</p>;`))
      .toEqual(['This line says far more than any reader of the … needs to know before they can use the thing at all.']);
    expect(found(`const a = say('${LONG}');`)).toEqual([LONG]);
    expect(found('const a = `' + LONG.replace('the app', 'the ${name}') + '`;')).toHaveLength(1);
  });

  it('reads an element once: its text is not counted again on its own', () => {
    expect(found(`const a = <p>This line says far more than any reader of the {app} needs to know before they can use the thing at all, ever.</p>;`)).toHaveLength(1);
  });

  it('finds a paragraph of short sentences when the whole runs past the text limit', () => {
    const para = Array.from({ length: 6 }, () => 'This is short and it is fine.').join(' ');
    expect(wordCount(para)).toBeGreaterThan(MAX_TEXT_WORDS);
    expect(found(`const a = <p>${para}</p>;`)).toEqual([para]);
  });

  it('leaves code alone: class names, find words, errors, logs, selectors, comparisons and GLSL', () => {
    const src = [
      `const a = <div className="${LONG}" find="${LONG}" />;`,
      `throw new Error('${LONG}');`,
      `console.warn('${LONG}');`,
      `el.querySelector('${LONG}');`,
      `if (x === '${LONG}') y();`,
      'const g = `#version 300 es\nprecision highp float; // ' + LONG + '`;',
    ].join('\n');
    expect(found(src)).toEqual([]);
  });

  it('a keyword list, a short line and a CSS rule are not prose', () => {
    expect(isKeywordList('storage total app your data space quota used full free room memory read')).toBe(true);
    expect(isKeywordList(LONG)).toBe(false);
    expect(isProse('.a { color: red; }')).toBe(false);
    expect(found(`const TABLE = '${'AJA_K__9 BdSx_P '.repeat(10)}';`)).toEqual([]);   // song-times-table.js
    expect(found(`const a = 'Couldn’t load the Bible. Check your connection, then try again.';`)).toEqual([]);
  });
});

describe('the allow list', () => {
  it('a new long sentence is reported, and an allowed one that is gone is reported too', () => {
    const now = [{ file: 'a.jsx', line: 1, words: 20, sentence: 'new' }, { file: 'a.jsx', line: 2, words: 20, sentence: 'kept' }];
    const { added, gone } = compare(now, { 'a.jsx': ['kept', 'shortened since'] });
    expect(added.map((x) => x.sentence)).toEqual(['new']);
    expect(gone).toEqual([{ file: 'a.jsx', sentence: 'shortened since' }]);
  });
});

describe('the app as it is', () => {
  it(`says nothing of its own over ${MAX_WORDS} words a sentence or ${MAX_TEXT_WORDS} a text, beyond what tools/ui-words.allow.json keeps`, () => {
    const { added, gone } = compare(scan(), readAllow());
    const say = (/** @type {any[]} */ xs) => xs.map((x) => `${x.file}${x.line ? ':' + x.line : ''}  ${x.sentence}`).join('\n');
    expect(say(added), 'new long sentences: say them in fewer words (docs/WORDS.md), or allow them with node tools/check-ui-words.mjs --write and say why').toBe('');
    expect(say(gone), 'shortened or gone: strike them from tools/ui-words.allow.json (node tools/check-ui-words.mjs --write)').toBe('');
  });
});
