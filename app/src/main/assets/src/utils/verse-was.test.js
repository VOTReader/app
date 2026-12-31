// @ts-nocheck — reads the shipped Bibles as text (node:fs)
/* A mark made before its verse's words were mended stands on its words after it, in every Bible (tools/bible-mends.mjs). */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, cleanup } from '@testing-library/react';
import React from 'react';
import { placeInMended } from './verse-was.js';
import { placeOnPage } from './verse-beside.js';
import { resolveAnchor } from '../renderer/anchor-resolve.js';
import { TAKEN, versesOf, unmend, wordingsOf } from '../../../../../../tools/bible-mends.mjs';
import { inTheApp, translationLines } from '../../../../../../tools/translation-lines.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
const CODES = ['nkjv', 'kjv', 'asv', 'ebr', 'ylt', 'lsv', 'web', 'bsb', 'hnv', 'rvr', 'net', 'gnv', 'orig'].filter((code) => inTheApp(code));
/** code -> [key 'genesis:4:17', the words before, the words now][] */
const mended = {};

beforeAll(() => {
  window.TRANSLATION_OPTIONS = translationLines();
  for (const code of CODES) {
    const name = 'BIBLE_' + code.toUpperCase() + '_WAS';
    const src = readFileSync(DATA + '/' + (code === 'nkjv' ? 'books.js' : 'bible-' + code + '.js'), 'utf8');
    const was = window[name] = new Function(src + ';return ' + name)();
    const verses = versesOf(code);
    mended[code] = Object.keys(was).filter((key) => !key.endsWith('~')).map((key) => { const now = verses.get(key.replace(':', ' ')); return [key, unmend(now, was[key]), now]; });
  }
}, 60_000);
afterAll(() => { delete window.TRANSLATION_OPTIONS; for (const code of CODES) delete window['BIBLE_' + code.toUpperCase() + '_WAS']; });

describe('marks on a verse whose words were mended', () => {
  it.skipIf(!inTheApp('asv'))('stands where its words stand now, the mended word in it', () => {
    const [key, before, now] = mended.asv.find(([k]) => k === 'genesis:12:2');
    expect(before).toContain('make they name great');
    const start = before.indexOf('make they name great');
    const at = placeInMended(now, { start, end: start + 20, text: 'make they name great' }, 'bible:' + key);
    expect(now.slice(at.start, at.end)).toBe('make thy name great');
  });

  it.skipIf(!inTheApp('ebr'))('takes the whole of a mended word, not the half that is spelled as before', () => {
    const [key, before, now] = mended.ebr.find(([k]) => k === 'colossians:4:8');
    const start = before.indexOf('encourage you'), at = placeInMended(now, { start, end: start + 13, text: 'encourage you' }, 'bible:' + key);
    expect(now.slice(at.start, at.end)).toBe('encourage your');
  });

  it('every mark of five words, in each mended verse of every Bible, keeps every word that is still there', () => {
    let marks = 0;
    const lost = [], other = [], anew = [];
    const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
    for (const code of CODES) {
      for (const [key, before, now] of mended[code]) {
        const spots = [...before.matchAll(/[^\s]+/g)].map((m) => [m.index, m.index + m[0].length]);
        for (let i = 0; i < spots.length; i += 3) {
          const start = spots[i][0], end = spots[Math.min(i + 4, spots.length - 1)][1], text = before.slice(start, end);
          if (now.slice(start, end) === text) continue;
          marks++;
          const at = placeInMended(now, { start, end, text }, 'bible:' + key, code);
          const gone = window['BIBLE_' + code.toUpperCase() + '_WAS'][key].flatMap((w) => words(w[1]));
          if (!at) { if (TAKEN.includes(code)) anew.push(!!resolveAnchor(now, { start, end, text })); else lost.push([code + ' ' + key + ' ' + text, words(text).every((w) => gone.includes(w))]); continue; }
          const here = words(now.slice(at.start, at.end));
          if (words(text).some((w) => !here.includes(w) && !gone.includes(w))) other.push(code + ' ' + key + ' ' + text + ' -> ' + now.slice(at.start, at.end));
        }
      }
    }
    expect(marks).toBeGreaterThan(400 * CODES.length);
    expect(other).toEqual([]);
    // Only a mark on nothing but words that left the verse: a letter of Psalm 119 that went to its own, half a sentence
    // that went to the verse before, an "Amen" the print has not, a Greek article
    // of the older manuscripts. Nothing stored is lost by it: its note stays on the verse.
    expect(lost.filter(([, left]) => !left)).toEqual([]);
    expect(lost.length).toBeLessThan(60);
    // The three Bibles taken anew say much in other words: of these many marks there, one in 600 has nothing left to stand on.
    expect(marks).toBeGreaterThan(70_000);
    expect(anew.filter((here) => !here).length).toBeLessThan(120);
  }, 60_000);

  /** A mark on `words` as the verse had them: the words it stands on now. */
  const nowOn = (code, key, words, before = mended[code].find(([k]) => k === key)[1]) => {
    const now = versesOf(code).get(key.replace(':', ' ')), start = before.indexOf(words), at = placeInMended(now, { start, end: start + words.length, text: words }, 'bible:' + key, code);
    expect(start).toBeGreaterThan(-1);
    return at && now.slice(at.start, at.end);
  };

  it('stands on the words the publisher has for them now', () => {
    expect(nowOn('net', 'deuteronomy:6:4', 'Listen, Israel', 'Listen, Israel')).toBe('Hear, O Israel');     // the table keeps the words, not the comma
    expect(nowOn('bsb', 'genesis:2:14', 'Hiddekel')).toBe('the Tigris');
    // no space at its end, where the word after it went out
    expect(nowOn('bsb', '1samuel:1:6', 'her viciously')).toBe('her');
  });

  it('goes with a phrase that stands elsewhere in its verse now, and not on what took its place', () => {
    expect(nowOn('web', 'genesis:25:6', 'Abraham gave')).toBe('Abraham gave');
  });

  it('a whole verse is a whole verse, also with a word before its first', () => {
    const [key, before, now] = mended.bsb.find(([k]) => k === 'luke:14:25');
    expect([before.slice(0, 5), now.slice(0, 3)]).toEqual(['Large', 'Now']);
    expect(nowOn('bsb', key, before)).toBe(now);
    expect(nowOn('bsb', key, before.replace(/[.]$/, ''))).toBe(now);
  });

  it('finds a mark made on the wording before the last one too', () => {
    const [, older] = wordingsOf('web'), key = '1thessalonians:5:20', first = older.get('1thessalonians 5:20');
    expect(first).toContain('prophesies');
    expect(mended.web.find(([k]) => k === key)?.[1] || versesOf('web').get('1thessalonians 5:20')).toContain('prophecies');
    expect(nowOn('web', key, 'prophesies', first)).toBe('prophecies');
    const greek = wordingsOf('orig').map((v) => v.get('mark 5:41'));
    expect([nowOn('orig', 'mark:5:41', 'ταλιθα κοῦμι', greek[0]), nowOn('orig', 'mark:5:41', 'ταλιθα κουμ', greek[1])]).toEqual(['ταλιθὰ κοῦμι', 'ταλιθὰ κοῦμι']);
  });

  it('asks the Bible on the page, not every Bible: a mend that only took words out would fit them all', () => {
    // the Restored Name King James is the King James but for the Name
    const [kjv, was, is] = mended.kjv[0], at = [...was.matchAll(/[^\s]+/g)].map((m) => ({ start: m.index, end: m.index + m[0].length, text: m[0] })).find((m) => is.slice(m.start, m.end) !== m.text);
    expect(placeInMended(is, at, 'bible:' + kjv, 'kjv')).not.toBe(null);
    expect(placeInMended(is, at, 'bible:' + kjv, 'nkjv')).toBe(null);
    if (inTheApp('rkjv')) expect(placeInMended(is, at, 'bible:' + kjv, 'rkjv')).toEqual(placeInMended(is, at, 'bible:' + kjv, 'kjv'));
  });

  it.skipIf(!inTheApp('ylt'))('Young\'s two hyphens are a dash now: a mark over them stands on the dash, and nothing is kept for it', () => {
    const now = versesOf('ylt').get('genesis 1:1'), before = now.replace('—', '--'), start = before.indexOf('the earth');
    expect(window.BIBLE_YLT_WAS['genesis:1:1']).toBeUndefined();
    const at = resolveAnchor(now, { start, end: before.length, text: before.slice(start) });
    expect(now.slice(at.start, at.end)).toMatch(/^the earth\b/);
  });

  it.skipIf(!inTheApp('ebr'))('never stands on a sign alone', () => {
    const [key, before, now] = mended.ebr.find(([k, w]) => k.endsWith(':11:27') && w.includes('breach'));
    const start = before.indexOf('breach'), at = placeInMended(now, { start, end: start + 6, text: 'breach' }, 'bible:' + key, 'ebr');
    expect(at === null || now.slice(at.start, at.end).includes('breach')).toBe(true);
  });

  it('leaves alone a mark made on the words as they are now, a verse never mended, and another Bible', () => {
    const [key, , now] = mended.kjv.find(([, before, now]) => before.slice(0, 30) === now.slice(0, 30));
    const end = now.indexOf(' ', 9);
    expect(placeInMended(now, { start: 0, end, text: now.slice(0, end) }, 'bible:' + key)).toBe(null);
    expect(placeInMended('In the beginning', { start: 3, end: 7, text: 'zzz' }, 'bible:genesis:1:1')).toBe(null);
    expect(placeInMended('Other words entirely', { start: 0, end: 4, text: 'make they' }, 'bible:' + key)).toBe(null);
    expect(placeInMended(now, { start: 0, end: 9 }, 'bible:' + key)).toBe(null);
  });
});

describe('on the page', () => {
  it('the engine paints it there', async () => {
    window.React = React;
    window.placeOnPage = placeOnPage;
    const { HighlightableText } = await import('../renderer/annotation-engine.jsx');
    const [key, before, now] = mended.nkjv.find(([k]) => k === 'genesis:4:17');
    const start = before.indexOf('bore'), text = before.slice(start, before.indexOf('.', start));
    expect(text).toBe('bore Ē´noch');
    const list = [{ id: 'a', groupId: 'g', start, end: start + text.length, text, color: 'gold', kind: 'highlight' }];
    window.AnnotationStore = { get: () => list, subscribe: () => () => {}, getVersionForKey: () => 1 };
    window.NoteStore = { get: () => null, subscribe: () => () => {}, getVersionForKey: () => 1 };
    const { container } = render(React.createElement(HighlightableText, { text: now, hlKey: 'bible:' + key }));
    expect([...container.querySelectorAll('mark')].map((m) => m.textContent).join('')).toBe('bore Enoch');
    expect(container.textContent).toBe(now);
    cleanup();
    delete window.placeOnPage; delete window.AnnotationStore; delete window.NoteStore;
  });
});
