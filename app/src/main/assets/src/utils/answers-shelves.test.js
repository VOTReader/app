// @ts-nocheck — reads the corpus files the way the app's own gates do
/* answers-shelves — the tablets and the subjects, held to the data. The commandment
   verses are quoted, so they are held to the app's own NKJV word for word. No count
   of the site's topics stands here: a topic the site adds must need no edit (site-sync). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { ANSWERS_COMMANDMENTS, ANSWERS_SUBJECTS, answersTopicEntries } from './answers-shelves.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
function load(file, name) {
  const src = readFileSync(resolve(DATA, file), 'utf8').replace(/^(const|let) /gm, 'var ');
  const ctx = { window: {} };
  runInNewContext(src, ctx);
  return ctx[name] || ctx.window[name];
}
const ALL = load('answers.js', 'ANSWERS');
// The topics; the site's Main Page rides after them (c72).
const ANSWERS = answersTopicEntries(ALL);

describe('ANSWERS_SUBJECTS — search words for the topics they name', () => {
  const subjectIds = ANSWERS_SUBJECTS.flatMap((s) => s.topics);

  it('names only topics that exist in the data', () => {
    const known = new Set(ANSWERS.map((e) => e.id));
    expect(subjectIds.filter((id) => !known.has(id))).toEqual([]);
  });
});

describe('ANSWERS_COMMANDMENTS — the tablets', () => {
  it('quote Exodus 20 exactly as the app\'s NKJV carries it', () => {
    const BOOKS = load('books.js', 'BOOKS');
    const ch = BOOKS.exodus.chapters.find((x) => x.num === 20);
    const verse = new Map(ch.sections.flatMap((s) => s.verses).map((v) => [v.n, v.text]));
    for (const c of ANSWERS_COMMANDMENTS) {
      const m = /^Exodus 20:(\d+)$/.exec(c.ref);
      expect(m, c.ref).toBeTruthy();
      expect(c.verse, c.ref).toBe(verse.get(Number(m[1])));
    }
  });
});

describe('the highlight namespace', () => {
  // A topic renders in WtlbEntryView, whose highlights key on wtlb:<id>:<n> —
  // shared with WTLB One/Two, The Blessed and Holy Days. A shared id would
  // show one reader's marks on another's page.
  it('no Answers id is also a WTLB / Blessed / Holy Days id', () => {
    const others = [
      ['wtlb-one.js', 'WTLB_ONE'], ['wtlb-two.js', 'WTLB_TWO'],
      ['the-blessed.js', 'THE_BLESSED'], ['holy-days.js', 'HOLY_DAYS'],
    ].flatMap(([f, n]) => (load(f, n) || []).map((e) => e.id));
    const taken = new Set(others);
    expect(others.length).toBeGreaterThan(300);
    expect(ANSWERS.filter((e) => taken.has(e.id)).map((e) => e.id)).toEqual([]);
  });
});

