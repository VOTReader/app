// @ts-nocheck — reads the shipped edition files and index.html as text
/* The NET Bible, Rotherham's Emphasized Bible and the Geneva Bible of 1599 as shipped (2026-12-23,
   tools/regen-publishers-text.mjs, tools/regen-ebr-gnv.py). validate-schemas owns the verse set. This file pins what that gate cannot see: the
   registry rows, the verses Geneva and the NET divide elsewhere standing at the KJV's numbers, and the slips the
   sources carry (the NET's Hebrew numbers, "Babel[=" Confusion"]", "his way., or not.", "toAsaph"). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inTheApp } from '../../../../../../tools/translation-lines.js';

const here = dirname(fileURLToPath(import.meta.url));
const load = (code) => {
  const s = readFileSync(resolve(here, 'bible-' + code + '.js'), 'utf8');
  return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
};
const TEXT = Object.fromEntries(['net', 'ebr', 'gnv'].filter((code) => inTheApp(code)).map((code) => [code, load(code)]));
/** A test of one of them, which stands down with its line. */
const of = (code) => it.skipIf(!TEXT[code]);
const verse = (code, book, ch, n) => (TEXT[code][book][String(ch)].find((v) => v.n === n) || {}).text;

describe.skipIf(!Object.keys(TEXT).length)('the registry rows', () => {
  const html = readFileSync(resolve(here, '../../index.html'), 'utf8');
  const row = (id) => (html.match(new RegExp("\\{ id: '" + id + "',[^\\n]*\\}")) || [])[0] || '';
  it.each([['net', 'NET', 'NET Bible — '], ['ebr', 'EBR', 'Rotherham’s Emphasized Bible 1902 — '], ['gnv', 'GNV', 'Geneva Bible 1599 — ']].filter(([id]) => TEXT[id]))(
    '%s is in TRANSLATION_OPTIONS under its own name', (id, label, name) => {
      expect(row(id)).toContain("label: '" + label + "'");
      expect(row(id)).toContain(name);        // translationName = the part before " — "
      expect(row(id)).not.toContain('base:'); // a whole Bible, not an overlay
    });
});

describe('the words', () => {
  of('net')('reads the verses a reader checks first: the NET', () => {
    expect(verse('net', 'john', 3, 16)).toBe('For this is the way God loved the world: He gave his one and only Son, so that everyone who believes in him will not perish but have eternal life.');
    expect(verse('net', 'psalms', 23, 1)).toBe('A psalm of David. The LORD is my shepherd, I lack nothing.');
  });

  of('ebr')('...the Emphasized Bible', () => {
    expect(verse('ebr', 'psalms', 23, 1)).toBe('A Melody of David. Yahweh, is my shepherd—I shall not want:');
    expect(verse('ebr', 'genesis', 1, 3)).toBe('And God said—Light, be. And light was.');
  });

  of('gnv')('...the Geneva', () => {
    expect(verse('gnv', 'genesis', 1, 1)).toBe('In the beginning God created the heauen and the earth.');
    expect(verse('gnv', 'psalms', 23, 1)).toBe('A Psalme of David. The Lord is my shepheard, I shall not want.');
  });

  it.each(Object.keys(TEXT))('%s has no book "matthew": that is the Study Bible', (code) => { expect(TEXT[code].matthew).toBeUndefined(); });

  of('gnv')('stands at the KJV\'s verse numbers where Geneva divides a chapter elsewhere', () => {
    expect(verse('gnv', 'songofsolomon', 1, 1)).toBe('An excellent song which was Salomons.');
    expect(verse('gnv', 'songofsolomon', 1, 2)).toMatch(/^Let him kisse me/);
    expect(verse('gnv', 'numbers', 13, 1)).toBe('And the Lord spake vnto Moses, saying,');
    expect(verse('gnv', '1samuel', 20, 42)).toMatch(/Ionathan went into the citie\.$/);
    expect(verse('gnv', 'job', 39, 1)).toMatch(/^Knowest thou the time when the wilde goates/);
    expect(verse('gnv', 'job', 41, 1)).toMatch(/^Canst thou drawe out Liuiathan/);
    expect(verse('gnv', 'psalms', 72, 20)).toMatch(/^HERE END THE prayers of Dauid/);
    expect(verse('gnv', 'ecclesiastes', 5, 1)).toMatch(/^Take heede to thy foote/);
    expect(verse('gnv', 'daniel', 4, 1)).toMatch(/^Nebuchad-nezzar King vnto all people/);
    expect(verse('gnv', 'hosea', 14, 1)).toMatch(/^O Israel, returne/);
    expect(verse('gnv', 'revelation', 13, 1)).toMatch(/^And I stood on the sea sand\. And I saw a beast/);
  });

  of('net')('...and the NET', () => {
    expect(verse('net', '2corinthians', 13, 13)).toBe('All the saints greet you.');
    expect(verse('net', '2corinthians', 13, 14)).toMatch(/^The grace of the Lord Jesus Christ/);
    expect(verse('net', 'revelation', 12, 18)).toBeUndefined();
    expect(verse('net', 'revelation', 13, 1)).toMatch(/^And the dragon stood on the sand of the seashore\. Then I saw a beast/);
    expect(verse('net', '3john', 1, 14)).toMatch(/Peace be with you\. The friends here greet you\./);
  });

  of('net')('carries none of the slips the sources have: the NET', () => {
    expect(verse('net', 'zechariah', 1, 18)).toMatch(/^Once again I looked/);        // "(2:1 ) Once again"
    expect(verse('net', 'ezra', 2, 68)).toContain('leaders offered');                // two words run together where a note stood, five times
    expect(verse('net', 'luke', 22, 42) + ' ' + verse('net', 'luke', 22, 43)).toContain('be done.” [Then an');   // the bracket of the verse stood before its number
  });

  of('ebr')('...the Emphasized Bible', () => {
    expect(verse('ebr', 'genesis', 11, 9)).toContain('Babel [=“Confusion”]; because');
    expect(verse('ebr', 'revelation', 9, 11)).toContain('Abaddon [=“Destroyer”]');
    expect(verse('ebr', 'genesis', 24, 21)).toContain('had prospered his way, or not.');
  });

  of('gnv')('...the Geneva', () => {
    expect(verse('gnv', 'psalms', 75, 1)).toContain('committed to Asaph.');
  });

  it.each(Object.keys(TEXT))('%s has no markup, lost space or doubled mark anywhere', (code) => {
    const bad = [];
    for (const [book, chapters] of Object.entries(TEXT[code])) {
      for (const [ch, verses] of Object.entries(chapters)) {
        for (const { n, text: t } of verses) {
          if (/[<>{}|\\^~_+@#*`¶–]/.test(t) || /\(\d+:\d+[a-z]?\)/.test(t)
            || /"|'|--/.test(t) || /[.,;:?!]['’”]?[’”]\p{L}|[.,;:?!][“‘]|\d\p{L}/u.test(t)     // a typewriter's signs; "LORD.”That", "said:“By", "12,000Edomites"
            || /[a-z][A-Z]/.test(t) || /[a-z][.,;:!?][A-Za-z]/.test(t)     // "toAsaph", "Yahweh:A calamity"
            || /\s{2}|^\s|\s$/.test(t) || / [,;:.!?)\]]/.test(t)
            || /([,;:])\1/.test(t) || /[,;]\.(?!\.)/.test(t)) bad.push(`${book} ${ch}:${n} ${t.slice(0, 90)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
