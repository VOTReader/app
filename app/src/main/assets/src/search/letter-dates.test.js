import { describe, it, expect } from 'vitest';
import { readDate, dateNumber, lettersOf } from './letter-dates.js';

const at = (q) => { const d = readDate(q); return d && [d.y, d.m || 0, d.d || 0].join('-'); };

describe('readDate: a search that is a date', () => {
  it('a day, however it is written', () => {
    for (const q of ['8/31/04', '08/31/2004', '8-31-04', '8.31.04', '2004-08-31', 'August 31, 2004', 'aug 31 2004', '31 august 2004', 'august 31st 2004',
      'letter from 8/31/04', 'the letter dated august 31 2004', 'the one from 8/31/04', "aug 31 '04"]) expect(at(q), q).toBe('2004-8-31');
  });
  it('a month or a year', () => {
    for (const q of ['august 2004', 'aug 2004', '8/2004', '2004-08', 'letters from august 2004', 'August of 2004']) expect(at(q), q).toBe('2004-8-0');
    for (const q of ['2010', 'letters from 2010', 'letters written in 2010', '2010 letters', 'letters from the year 2010', '2010?']) expect(at(q), q).toBe('2010-0-0');
    expect(at('sept 2004')).toBe('2004-9-0');
    expect(readDate('august 31 2004').label).toBe('August 31, 2004');
    expect(readDate('august 2004').label).toBe('August 2004');
  });
  it('nothing else is one', () => {
    for (const q of ['3:16', '3/16', 'john 3:16', '144000', '1000', 'december 25', 'march', 'may', 'isaiah 53', '13/45/04', 'letters', 'letters from timothy', '70 times 7', 'august 2004 war', 'job 12 2010', 'sep 31st 4', '31 august 31 2004', 'aug 04', '8/31/2104', ''])
      expect(readDate(q), q).toBeNull();
  });
});

describe('lettersOf', () => {
  const D = { VOLUME_COLLECTIONS: [{ id: 'v1', dataVar: 'A', prefaceVar: 'P' }, { id: 'v2', dataVar: 'B' }, { id: 'holydays', dataVar: 'H' }] };
  const win = { P: { id: 'pre', date: '9/1/04' }, A: [{ id: 'a', date: '8/31/04' }, { id: 'b', date: '10/6/04' }], B: [{ id: 'c', date: '3/28/05' }, { id: 'd', date: '2005' }, { id: 'e' }], H: [{ id: 'h', date: '8/31/04' }] };
  const ids = (q) => { const r = lettersOf(readDate(q), D, win); return [r.exact, ...r.letters.map((l) => l.unit.split('/')[1])]; };
  it('in the order they were given, a reprint left out', () => {
    expect(ids('2004')).toEqual([true, 'a', 'pre', 'b']);
    expect(ids('8/31/04')).toEqual([true, 'a']);
    expect(ids('2005')).toEqual([true, 'd', 'c']);
  });
  it('a day none is from has the nearest; a year none is from has nothing', () => {
    expect(ids('9/3/04')).toEqual([false, 'a', 'pre', 'b']);
    expect(ids('2031')).toEqual([true]);
  });
  it('reads a letter\'s own date', () => { expect([dateNumber('8/31/04'), dateNumber('2010'), dateNumber(''), dateNumber(undefined)]).toEqual([20040831, 20100000, 0, 0]); });
});
