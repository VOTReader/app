// @ts-nocheck
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { songPeople, personName, personWord, versionWord, songPlace, songFromLine } from './song-people.js';

const song = (o) => ({ id: 'x', t: 'T', f: 'f', st: [], dl: 'sung', dv: 'sung', lang: 'en', cr: null, g: 'rock', src: { k: 'none', id: '', c: 'l' }, ...o });
const letter = (o) => song({ src: { k: 'letter', id: 'wtlb1:come', c: 'h' }, bs: 'letter-words', w: 'only', vs: true, ...o });

beforeEach(() => {
  globalThis.COL_BY_KEY = new Map([['wtlb1', { label: 'Words To Live By: Part One' }], ['one', { label: 'Volume One' }]]);
  globalThis.colLetterArr = (col) => (col.label === 'Volume One' ? [{ id: 'preface', num: 0, title: 'Preface' }, { id: 'wide', num: 19, title: 'The Wide Path' }] : [{ id: 'first', title: 'First' }, { id: 'come', title: 'Come, Love Awaits You' }]);
});
afterEach(() => { delete globalThis.COL_BY_KEY; delete globalThis.colLetterArr; });

describe('who made a song', () => {
  const versions = [song({ id: '1', cr: 'keeljerry69' }), song({ id: '2' }), song({ id: '3', cr: 'hmarie777', g: 'country' }), song({ id: '4', cr: 'keeljerry69' }), song({ id: '5' })];
  it('gives each person their own versions, in the order the versions stand; the nameless ones are together', () => {
    expect(songPeople(versions).map((p) => [personName(p), p.songs.map((s) => s.id).join('')])).toEqual([['keeljerry69', '14'], ['Name not known', '25'], ['hmarie777', '3']]);
    expect(songPeople([])).toEqual([]);
  });
  it('says how many, or what the one is', () => {
    expect(songPeople(versions).map((p) => personWord(p))).toEqual(['2 versions', '2 versions', 'Country']);
    expect(versionWord(song({ lang: 'es' }))).toBe('Spanish');
    expect(versionWord(song({ dv: 'spoken-music' }))).toBe('Spoken');
    expect(versionWord(song({ g: '' }))).toBe('');
  });
});

describe('where its words come from', () => {
  it('names a letter by its number and an entry by its place', () => {
    expect(songPlace(letter())).toEqual({ key: 'wtlb1:come', line: 'Words To Live By: Part One · 2', title: 'Come, Love Awaits You' });
    expect(songPlace(letter({ src: { k: 'letter', id: 'one:wide', c: 'm' } })).line).toBe('Volume One · 19');
    expect(songPlace(song({ src: { k: 'bible', id: 'psalms:146', c: 'h' } }))).toEqual({ key: '', line: 'Psalm 146', title: '' });
    globalThis.colPreface = (col) => (col.label === 'Volume One' ? { id: 'a-word-of-warning', num: 0, title: 'A Word of Warning' } : null);
    expect(songPlace(letter({ src: { k: 'letter', id: 'one:a-word-of-warning', c: 'h' } }))).toEqual({ key: 'one:a-word-of-warning', line: 'Volume One · Preface', title: 'A Word of Warning' });
    delete globalThis.colPreface;
  });
  it('is silent where the link is weak, the letter unknown, or there is none', () => {
    for (const src of [{ k: 'letter', id: 'wtlb1:come', c: 'l' }, { k: 'letter', id: 'wtlb1:gone', c: 'h' }, { k: 'none', id: '', c: 'l' }, { k: 'bible', id: 'nobook:1', c: 'h' }]) expect(songPlace(song({ src }))).toBe(null);
    delete globalThis.COL_BY_KEY;
    expect(songPlace(letter())).toBe(null);
  });
  it('never says a song about a letter has its words', () => {
    expect(songFromLine(letter())).toBe('Words To Live By: Part One · 2');
    expect(songFromLine(letter({ bs: 'letter-inspired', w: null, vs: false }))).toBe('Inspired by Words To Live By: Part One · 2');
    expect(songFromLine(letter({ bs: 'original', bs2: 'letter-words', w: 'part', vs: false }))).toBe('With words from Words To Live By: Part One · 2');
    expect(songFromLine(letter({ bs: 'unsorted', w: null, vs: false }))).toBe('');
    expect(songFromLine(song({}))).toBe('');
  });
});
