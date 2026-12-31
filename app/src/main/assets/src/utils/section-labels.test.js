// @ts-nocheck — node built-ins load the real data files (as AnswersExtras.test.jsx does)
/* reader-behaviour-n4 (audit 11-23): Words To Live By: Part Two's compilation chips ran two entries behind the
   files ("Section 2 · 29–56" plays Entries 31-58). The labels now come from the synced rows, on the real data. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { relabelOrNull, neutralSections } from './section-labels.js';

const DATA = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (file, expr) => { const ctx = {}; runInNewContext(readFileSync(resolve(DATA, file), 'utf8') + ';this.X=' + expr + ';', ctx); return ctx.X; };
const SECTIONS = load('audio-manifest.js', 'AUDIO_SECTIONS');
const SYNC = load('audio-sync-sections.js', 'AUDIO_SYNC_SECTIONS');
const ENTRIES = { wtlb1: load('wtlb-one.js', 'WTLB_ONE'), wtlb2: load('wtlb-two.js', 'WTLB_TWO') };
const entriesOf = (vk) => ENTRIES[vk] || null;
const labels = (secs) => secs.map((s) => s[0]);

describe('relabelOrNull — a compilation names the entries its file reads', () => {
  it('Part Two: each section is labelled from its synced rows, contiguous to the last entry', () => {
    const out = relabelOrNull(SECTIONS.wtlb2, SYNC, entriesOf);
    expect(labels(out)).toEqual([
      'Section 1 · Intro–30', 'Section 2 · 31–58', 'Section 3 · 59–86', 'Section 4 · 87–114',
      'Section 5 · 115–142', 'Section 6 · 143–172', 'Section 7 · 173–' + ENTRIES.wtlb2[ENTRIES.wtlb2.length - 1].num,
    ]);
    // The file ids and readers are untouched: only the words change.
    expect(out.map((s) => s.slice(1))).toEqual(SECTIONS.wtlb2.map((s) => s.slice(1)));
  });

  it('Part One already agrees, so it is returned as it is (an unproved entry, 125, does not move a boundary)', () => {
    expect(relabelOrNull(SECTIONS.wtlb1, SYNC, entriesOf)).toBe(SECTIONS.wtlb1);
  });

  it('says nothing until the timings and the entries are there', () => {
    expect(relabelOrNull(SECTIONS.wtlb2, null, entriesOf)).toBeNull();
    expect(relabelOrNull(SECTIONS.wtlb2, SYNC, () => null)).toBeNull();
    expect(relabelOrNull(SECTIONS.wtlb2, {}, entriesOf)).toBeNull();
  });
});

describe('section-labels — junk and edge shapes', () => {
  const entries = [null, { id: 'e1', num: 1 }, { id: 'e2', num: 2 }, { id: 'introduction', num: 3 }, { id: 'e4', num: 4 }, { id: 'e5', num: 5 }, { id: 'e6', num: 6 }];
  const of = () => entries;
  const table = { a: { 'v:e1': {}, 'v:e2': {} }, b: { 'v:introduction': {}, 'v:e4': {} }, c: { 'v:e5': {}, 'v:e6': {} } };

  it('non-array and empty sections pass through; no table is not known yet', () => {
    expect(relabelOrNull(null, table, of)).toBe(null);
    expect(relabelOrNull('junk', table, of)).toBe('junk');
    const empty = [];
    expect(relabelOrNull(empty, table, of)).toBe(empty);
    expect(relabelOrNull([['Section 1', 'a']], null, of)).toBe(null);
    expect(neutralSections(null)).toBe(null);
    expect(neutralSections('junk')).toBe('junk');
  });

  it('neutral chips strip only a real range separator', () => {
    const plain = ['Plain', 'x'];
    const leading = [' \u00b7 1-2', 'y'];
    const blank = ['', 'z'];
    expect(neutralSections([null, ['Section 2 \u00b7 1\u20132', 'a', 'r'], plain, leading, blank]))
      .toEqual([null, ['Section 2', 'a', 'r'], plain, leading, blank]);
  });

  it('a null section, a colon-less vol key, or unusable entries are not known yet', () => {
    expect(relabelOrNull([null], table, of)).toBe(null);
    expect(relabelOrNull([['Section 1', 'a']], { a: { ':e1': {} } }, of)).toBe(null);
    expect(relabelOrNull([['Section 1', 'a']], table, () => [])).toBe(null);
    expect(relabelOrNull([['Section 1', 'a']], table, () => 'junk')).toBe(null);
    expect(relabelOrNull([['Section 1', 'a']], table, () => null)).toBe(null);
  });

  it('missing or unnumbered first/last entries are not known yet', () => {
    const secs = [['Section 1', 'a']];
    expect(relabelOrNull(secs, { a: { 'v:gone': {}, 'v:e2': {} } }, of)).toBe(null);
    expect(relabelOrNull(secs, { a: { 'v:e1': {}, 'v:gone': {} } }, of)).toBe(null);
    expect(relabelOrNull(secs, table, () => [{ id: 'e1', num: 0 }, { id: 'e2', num: 2 }])).toBe(null);
    expect(relabelOrNull(secs, table, () => [{ id: 'e1', num: 1 }, { id: 'e2', num: -1 }])).toBe(null);
    expect(relabelOrNull(secs, table, () => [{ id: 'e1' }, { id: 'e2', num: 2 }])).toBe(null);
  });

  it('plain, leading-separator and blank labels relabel with a hyphen; intro only names the first file', () => {
    const out = relabelOrNull([['Section 1', 'a'], [' \u00b7 9-9', 'b'], ['', 'c']], table, of);
    expect(labels(out)).toEqual(['Section 1 \u00b7 1-2', ' \u00b7 9-9 \u00b7 3-4', ' \u00b7 5-6']);
  });

  it('overlapping spans never run a range backwards', () => {
    const secs = [['Section 1 \u2013 x', 'a'], ['Section 2 \u2013 y', 'b']];
    const t = { a: { 'v:e5': {}, 'v:e6': {} }, b: { 'v:e1': {}, 'v:e2': {} } };
    expect(labels(relabelOrNull(secs, t, of))).toEqual(['Section 1 \u2013 x \u00b7 5\u20135', 'Section 2 \u2013 y \u00b7 1\u20132']);
  });
});
