// @ts-nocheck — reads the REAL shipped corpus from disk with node APIs
/* The link sheet over every text there is (2026-12-27): each document of the index becomes the place it names, and the words a
   search quotes from a letter are found again on the screen where a link's words are chosen. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import * as resolution from '../data/scripture-resolution.js';
import { buildDocs } from '../search/index-builder.js';
import { bookCategory } from './book-category.js';
import { contentDocToNavItem, navItemToEndpoint, entryOfNavItem } from './nav-index.js';
import { excerptBlocks, formatBFootnotesMode } from './excerpt-pieces.js';
import { termsIn } from './excerpt-landing.js';
import { landingOf, readPlaces, sentenceMeant } from './excerpt-choice.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const FILES = ['books', 'matthew', 'volume-one', 'volume-two', 'volume-three', 'volume-four', 'volume-five', 'volume-six', 'volume-seven', 'letters-timothy',
  'letters-flock', 'lords-rebuke', 'wtlb-one', 'wtlb-two', 'the-blessed', 'holy-days', 'answers', 'bible-studies'];
const g = globalThis, had = {};
/** @type {any[]} */ let docs = [];

beforeAll(async () => {
  const corpus = {};
  for (const f of FILES) runInNewContext(readFileSync(join(DATA, f + '.js'), 'utf8') + ';' + (f === 'books' ? 'this.BOOKS = BOOKS;' : ''), corpus);
  for (const [k, v] of Object.entries({ ...corpus, ...resolution, bookCategory, _OT_BOOKS_INLINE: new Set(['genesis']) })) { had[k] = g[k]; g[k] = v; }
  await import('../search/search-data.js');
  docs = buildDocs({ translation: 'nkjv' });
});
afterAll(() => { for (const k of Object.keys(had)) if (had[k] === undefined) delete g[k]; else g[k] = had[k]; });

describe('a search result as the place a link goes to', () => {
  it('every document of the index has its place, in its own collection', () => {
    expect(docs.length).toBeGreaterThan(30000);
    const wrong = docs.filter((d) => {
      const it = contentDocToNavItem(d), to = it && navItemToEndpoint(it);
      const col = resolution.COL_BY_SEARCH_ID.get(d.volumeId);
      return !to || (col && to.volKey !== col.volKey) || (d.kind === 'verse' && to.verse !== d.verseNum);
    }).map((d) => d.volumeId + ' ' + d.ref);
    expect(wrong).toEqual([]);
  });

  it('five words remembered from any part of a letter are found on the words screen, in the sentence that says them', () => {
    let asked = 0;
    /** @type {string[]} */ const lost = [], off = [];
    for (const d of docs) {
      if (d.kind === 'verse') continue;
      const item = contentDocToNavItem(d), col = resolution.COLLECTIONS.find((c) => c.label === item.collection);
      const reads = excerptBlocks(entryOfNavItem(item), formatBFootnotesMode(col && col.volKey)).map((b) => readPlaces(b.pieces));
      const words = [...d.text.matchAll(/\S+/g)];
      for (let k = 1; k < 8; k++) {
        const five = words.slice(Math.floor(words.length * k / 8)).slice(0, 5);
        if (five.length < 5 || /[.!?…:]/.test(five.map((w) => w[0]).join(' '))) continue;
        const text = d.text.slice(five[0].index, five[0].index + 48), terms = five.map((w) => w[0].toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')).filter(Boolean);
        asked++;
        const p = landingOf(reads, { text, terms });
        if (!p) { lost.push(d.volumeId + ' ' + d.title.slice(0, 40) + ': ' + text); continue; }
        const s = sentenceMeant(reads[p.i].text, p.from, p.to, terms);
        const said = s && reads[p.i].flat.slice(s[0], s[1]);
        if (!said || termsIn(said, terms) < termsIn(text, terms)) off.push(d.volumeId + ' ' + d.title.slice(0, 40) + ': ' + text + ' => ' + said);
      }
    }
    expect(asked).toBeGreaterThan(2000);
    expect(lost).toEqual([]);
    // what is left are runs from a heading or a date line into the words after it
    expect(off.length / asked).toBeLessThan(0.02);
  });

  it('the headings of a study and the names of its prophecies are found there too, each at its own line', () => {
    let asked = 0;
    /** @type {string[]} */ const wrong = [];
    for (const d of docs.filter((x) => x.volumeId === 'bible-studies')) {
      const blocks = excerptBlocks(entryOfNavItem(contentDocToNavItem(d))), reads = blocks.map((b) => readPlaces(b.pieces));
      for (const name of new Set(blocks.filter((b) => b.head).map((b) => b.readText.replace(/\s+/g, ' ')))) {
        const at = d.text.indexOf(name);
        if (at < 0 || !/[a-z]/i.test(name)) continue;
        asked++;
        const p = landingOf(reads, { text: d.text.slice(at, at + 48), terms: (name.toLowerCase().match(/[a-z0-9]+/g) || []) });
        if (!p || blocks[p.i].readText.replace(/\s+/g, ' ') !== name) wrong.push(name);
      }
    }
    expect(asked).toBeGreaterThan(450);
    // the few left are names that begin or repeat another of the chapter ("... Was Born", "... Was Born The Savior")
    expect(wrong.length / asked).toBeLessThan(0.04);
  });
});
