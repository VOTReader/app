// @ts-nocheck — the corpus and audio globals are stubbed per test
/* ReadWithMusic — which letters "Letters read with music" lists (s21.3, idea sweep 2026-10-22).
   The list kept only collections a literal reading order names, so a reading in a new or renamed collection
   vanished without a word. The order is the registry's own now (READING_CHAIN); only a collection this build
   does not have at all is left out (its letters cannot open). */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { ReadWithMusic, readingLetters } from './ReadWithMusic.jsx';

const GLOBALS = ['AUDIO_ALTERNATES', 'AUDIO_MANIFEST', 'COL_BY_KEY', 'colLetterArr', 'SongCatalog', 'AUDIO_LENGTHS', 'AudioPlayer', 'playerIsActive', 'songClock', 'SongPlayButton'];

afterEach(() => { cleanup(); GLOBALS.forEach((k) => { delete globalThis[k]; }); });

function collections(map) {
  globalThis.COL_BY_KEY = new Map(Object.keys(map).map((volKey) => [volKey, { volKey, label: map[volKey].label, letters: map[volKey].letters }]));
  globalThis.colLetterArr = (col) => col.letters;
}

describe('readingLetters', () => {
  it('lists every registered collection, The Holy Days last; drops an unknown one', () => {
    collections({
      holydays: { label: 'Holy Days', letters: [{ id: 'passover', title: 'Passover' }] },
      wtlb1: { label: 'Words to Live By, Part One', letters: [{ id: 'come', title: 'Come' }, { id: 'go', title: 'Go' }] },
    });
    globalThis.AUDIO_ALTERNATES = {
      'holydays:passover': [['M', 'x']],
      'wtlb1:go': [['M', 'x']],
      'wtlb1:come': [['M', 'x']],
      'ghost:nowhere': [['M', 'x']],
    };
    const rows = readingLetters();
    expect(rows.map((r) => r.key)).toEqual(['wtlb1:come', 'wtlb1:go', 'holydays:passover']);
    expect(rows[2]).toMatchObject({ title: 'Passover', colLabel: 'Holy Days' });
  });

  it('keeps the reading order of the named collections', () => {
    collections({
      wtlb1: { label: 'W1', letters: [{ id: 'a', title: 'A' }] },
      one: { label: 'Volume One', letters: [{ id: 'b', title: 'B' }] },
    });
    globalThis.AUDIO_MANIFEST = { 'wtlb1:a': [[0, 'M']], 'one:b': [[0, 'M']] };
    expect(readingLetters().map((r) => r.key)).toEqual(['one:b', 'wtlb1:a']);
  });
});

// r11 (2026-12-25): two letters read in two parts stated the first part's length only, one stated none, and two that
// leave out a third of their letter were offered as the letter.
describe('a row says how long its reading is, and when it is only a part', () => {
  const url = (/** @type {string} */ a) => 'https://x/' + a + '.mp3';
  const setup = () => {
    collections({ blessed: { label: 'The Blessed', letters: [{ id: 'two', title: 'Two Parts' }, { id: 'intro', title: 'Introduction' }, { id: 'short', title: 'A Part' }] } });
    globalThis.AUDIO_ALTERNATES = { 'blessed:two': [['M', [['a1', 'Part 1'], ['a2', 'Part 2']]]], 'blessed:intro': [['M', [['b']]]], 'blessed:short': [['M', [['c']], 'Part of the letter']] };
    // The songs' catalog knows the first part of the first, and nothing of the second.
    globalThis.SongCatalog = { loaded: true, readings: () => [{ key: 'blessed:two', d: 174 }, { key: 'blessed:short', d: 60 }] };
    globalThis.AudioPlayer = {
      renditionsFor: (/** @type {string} */ v, /** @type {any} */ item) => (globalThis.AUDIO_ALTERNATES[v + ':' + item.id] || []).map((/** @type {any} */ p) => ({ reader: p[0], note: p[2], tracks: p[1].map((/** @type {any} */ r) => ({ url: url(r[0]) })) })),
      playableNow: () => true,
    };
  };

  it('sums every part it plays, and shows no first-part length while the lengths are on their way', () => {
    setup();
    expect(readingLetters().map((r) => r.d)).toEqual([0, 0, 60]);
    globalThis.AUDIO_LENGTHS = { a1: [1, 174], a2: [1, 138], b: [1, 72], c: [1, 61] };
    expect(readingLetters().map((r) => r.d)).toEqual([312, 72, 61]);
  });

  it('the row reads "The Blessed · 5:12", and a part says so', () => {
    setup();
    globalThis.AUDIO_LENGTHS = { a1: [1, 174], a2: [1, 138], b: [1, 72], c: [1, 61] };
    globalThis.playerIsActive = () => false;
    globalThis.SongPlayButton = () => null;
    globalThis.songClock = (/** @type {number} */ s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    globalThis.AudioPlayer.playLetter = vi.fn();
    render(<ReadWithMusic state={{ queue: [], qi: 0 }} />);
    expect([...document.querySelectorAll('.reading-row small')].map((x) => x.textContent))
      .toEqual(['The Blessed · 5:12', 'The Blessed · 1:12', 'The Blessed · 1:01 · Part\u00a0of\u00a0the\u00a0letter']);
  });
});
