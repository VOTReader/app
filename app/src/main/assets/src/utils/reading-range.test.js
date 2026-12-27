// @ts-nocheck
/* reading-range (rs1, 2026-10-22): the reading text a selection covers. A verse number sits in the gutter BESIDE its
   verse's [data-hl-key] block, so a selection's end on it is read as the edge of the verse beside it, a block the
   selection only touches is not covered, and a number alone is its verse. BibleChapterView's markup. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readingRange, readingBlocksIn, clipTo } from './reading-range.js';

let wrap;
const KEY = (n) => 'bible:john:3:' + n;
const block = (n) => wrap.querySelector(`[data-hl-key="${KEY(n)}"]`);
const num = (n) => wrap.querySelector(`#v-${n} .verse-num`).firstChild;
const words = (n) => block(n).firstChild;
const range = (a, ao, b, bo) => { const r = document.createRange(); r.setStart(a, ao); r.setEnd(b, bo); return r; };
const keys = (res) => res.blocks.map((b) => b.getAttribute('data-hl-key'));

beforeEach(() => {
  wrap = document.createElement('div');
  wrap.className = 'verses-block';
  wrap.innerHTML = '<h3 class="section-heading">The New Birth</h3>'
    + [15, 16, 17].map((n) => `<span id="v-${n}" class="verse"><span class="verse-num">${n}</span><span data-hl-key="${KEY(n)}">Words of verse ${n}.</span> </span>`).join('');
  document.body.appendChild(wrap);
});
afterEach(() => { wrap.remove(); });

describe('readingRange', () => {
  it('a range inside one block is that block, unchanged', () => {
    const r = range(words(16), 6, words(16), 14);
    const res = readingRange(r);
    expect(keys(res)).toEqual([KEY(16)]);
    expect(res.range.toString()).toBe('of verse');
  });

  it('an end inside a word goes to the word\'s edge, in one verse and over several', () => {
    expect(readingRange(range(words(16), 2, words(16), 11)).range.toString()).toBe('Words of verse');
    expect(readingRange(range(words(15), 10, words(17), 3)).range.toString()).toBe('verse 15. 16Words of verse 16. 17Words');
    expect(readingRange(range(words(16), 5, words(16), 9)).range.toString()).toBe(' of ');   // at a word's edge already
  });

  it('a part of one single word stays that part', () => {
    expect(readingRange(range(words(16), 1, words(16), 4)).range.toString()).toBe('ord');
  });

  it('a start on a number starts at its verse\'s first word; an end on a number ends after the verse before it', () => {
    const res = readingRange(range(num(16), 0, num(17), 1));
    expect(keys(res)).toEqual([KEY(16)]);
    expect(res.range.toString()).toBe('Words of verse 16.');
  });

  it('a start on a heading or in the space after a verse moves to the next block', () => {
    expect(readingRange(range(wrap.querySelector('h3').firstChild, 4, words(15), 5)).range.toString()).toBe('Words');
    const gap = wrap.querySelector('#v-15').lastChild;   // the ' ' after 15's block
    expect(keys(readingRange(range(gap, 0, words(17), 5)))).toEqual([KEY(16), KEY(17)]);
  });

  it('a block the range only touches is not covered (a triple-click ends at the next block\'s child 0)', () => {
    const res = readingRange(range(words(15), 0, block(16), 0));
    expect(keys(res)).toEqual([KEY(15)]);
    expect(keys(readingRange(range(words(15), words(15).length, words(16), 4)))).toEqual([KEY(16)]);
  });

  it('a number alone is its verse; a number of a page beside, or no reading text, is nothing', () => {
    const res = readingRange(range(num(16), 0, num(16), 2));
    expect(keys(res)).toEqual([KEY(16)]);
    expect(res.range.toString()).toBe('Words of verse 16.');
    expect(readingRange(range(wrap.querySelector('h3').firstChild, 0, wrap.querySelector('h3').firstChild, 3))).toBe(null);
    const beside = document.createElement('div');
    beside.setAttribute('inert', '');
    beside.innerHTML = '<span class="verse"><span class="verse-num">4</span><span data-hl-key="bible:john:4:4">Next chapter.</span></span>';
    document.body.appendChild(beside);
    const n = beside.querySelector('.verse-num').firstChild;
    expect(readingRange(range(n, 0, n, 1))).toBe(null);
    beside.remove();
  });

  it('from verse to verse of the Matthew Study Bible, the notes open between them are left out; a note chosen by itself is not', () => {
    wrap.innerHTML = '<span data-hl-key="study:matthew-5:22">But I say to you.</span><div data-hl-key="study:matthew-5:22-s1">A note.</div>'
      + '<div data-hl-key="study:matthew-5:22-v0">Of a letter.</div><span data-hl-key="study:matthew-5:23">Therefore.</span>';
    const at = (k) => wrap.querySelector(`[data-hl-key="study:matthew-5:${k}"]`).firstChild;
    const got = (a, b) => keys(readingRange(range(at(a), 0, at(b), at(b).length))).map((k) => k.slice('study:matthew-5:'.length));
    expect(got('22', '23')).toEqual(['22', '23']);
    expect(got('22-s1', '22-v0')).toEqual(['22-s1', '22-v0']);
    expect(got('22', '22-v0')).toEqual(['22', '22-s1', '22-v0']);   // an end in a note: it was chosen
    expect(got('22-s1', '23')).toEqual(['22-s1', '22-v0', '23']);
  });

  it('the live selection is never changed: the result is a new range', () => {
    const r = range(num(16), 0, words(16), 5);
    const res = readingRange(r);
    expect(res.range).not.toBe(r);
    expect(r.startContainer).toBe(num(16));
  });
});

describe('readingBlocksIn', () => {
  it('the keyed blocks a range reaches, in order', () => {
    expect(readingBlocksIn(range(num(15), 0, words(17), 3)).map((b) => b.getAttribute('data-hl-key'))).toEqual([KEY(15), KEY(16), KEY(17)]);
  });
});

describe('readingRange (tests-9 item 2: the uncovered edges)', () => {
  it('no range at all is nothing', () => {
    expect(readingRange(null)).toBe(null);
    expect(readingRange(undefined)).toBe(null);
  });

  it('a range on a detached text node is nothing (no root to read from)', () => {
    const t = document.createTextNode('orphan');
    const r = range(t, 0, t, 3);
    expect(readingBlocksIn(r)).toEqual([]);
    expect(readingRange(r)).toBe(null);
  });

  it('a range from a heading to a verse number names that verse (an element common ancestor)', () => {
    const res = readingRange(range(wrap.querySelector('h3').firstChild, 0, num(15), 1));
    expect(keys(res)).toEqual([KEY(15)]);
    expect(res.range.toString()).toBe('Words of verse 15.');
  });

  it('a number followed by a non-keyed sibling still finds its verse', () => {
    const extra = document.createElement('span');
    extra.className = 'verse';
    extra.innerHTML = '<span class="verse-num">18</span><span class="filler">note</span><span data-hl-key="bible:john:3:18">Words of verse 18.</span>';
    wrap.appendChild(extra);
    const n18 = extra.querySelector('.verse-num').firstChild;
    const res = readingRange(range(n18, 0, n18, 2));
    expect(keys(res)).toEqual(['bible:john:3:18']);
    expect(res.range.toString()).toBe('Words of verse 18.');
  });

  it('a number with no keyed sibling after it is no verse', () => {
    const extra = document.createElement('span');
    extra.className = 'verse';
    extra.innerHTML = '<span class="verse-num">19</span><span class="filler">tail</span>';
    wrap.appendChild(extra);
    const n19 = extra.querySelector('.verse-num').firstChild;
    expect(readingRange(range(n19, 0, n19, 2))).toBe(null);
  });

  it('clipTo falls back to the document when the node has no ownerDocument', () => {
    const r = range(words(16), 2, words(16), 9);
    const clipped = clipTo(r, document);
    expect(clipped).not.toBe(null);
    expect(clipped.toString()).toBe('rds of ');
  });

  it('a block inside a page beside is not a reading block', () => {
    const beside = document.createElement('div');
    beside.setAttribute('inert', '');
    beside.innerHTML = '<span class="verse"><span class="verse-num">4</span><span data-hl-key="bible:john:4:4">Next chapter.</span></span>';
    document.body.appendChild(beside);
    const w = beside.querySelector('[data-hl-key]').firstChild;
    expect(readingBlocksIn(range(w, 0, w, 4))).toEqual([]);
    expect(readingRange(range(w, 0, w, 4))).toBe(null);
    beside.remove();
  });
});
