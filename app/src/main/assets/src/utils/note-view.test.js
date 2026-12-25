/* note-view.test.js: what a footnote is called, and the passage it points at. */
import { describe, it, expect } from 'vitest';
import { refHeading, versePassages, passagesOf, loneReference, isPointer, textFragment, passageOf } from './note-view.js';

describe('refHeading', () => {
  it('takes the edition off the reference; one with no tag is the NKJV the corpora hold', () => {
    expect(refHeading('John 7:37-39 (GNT)')).toEqual({ name: 'John 7:37-39', edition: 'GNT' });
    expect(refHeading('Isaiah 9:6 (HNV & CEB)')).toEqual({ name: 'Isaiah 9:6', edition: 'HNV & CEB' });
    expect(refHeading('John 14:15-17')).toEqual({ name: 'John 14:15-17', edition: 'NKJV' });
  });
  it('the NKJV with a word put right is named so', () => {
    expect(refHeading('John 16:13-15 (corrected version)')).toEqual({ name: 'John 16:13-15', edition: 'NKJV (corrected version)' });
  });
  it('a passage of Matthew in the study\'s own words says so (notes-15)', () => {
    expect(refHeading('Matthew 6:12 (The Scriptures of Truth)')).toEqual({ name: 'Matthew 6:12', edition: 'The Scriptures of Truth' });
  });
  it('some other bracket is part of the reference, and claims no edition', () => {
    expect(refHeading('Matthew 1:23 ("God with us")')).toEqual({ name: 'Matthew 1:23 ("God with us")', edition: '' });
  });
});

describe('passagesOf', () => {
  const bible = { 'Mark 14:12-16': '12. Now. 13. And.', 'Mark 14:22-26': '22. And as. 23. Then.', 'Ezekiel 18:4': 'The soul.', 'Ezekiel 18:20': 'The son.' };
  const lookup = (/** @type {string} */ r) => bible[r] || null;
  it('the Bible’s one run of words for several passages comes apart, each under its own name', () => {
    const parts = [{ ref: 'Mark 14:12-16' }, { ref: 'Mark 14:22-26' }];
    expect(passagesOf('12. Now. 13. And. 22. And as. 23. Then.', 'Mark 14:12-16; 22-26', parts, lookup))
      .toEqual([{ label: 'Mark 14:12-16', text: '12. Now. 13. And.' }, { label: 'Mark 14:22-26', text: '22. And as. 23. Then.' }]);
  });
  it('words a letter keeps itself stand as they are kept', () => {
    const parts = [{ ref: 'Ezekiel 18:4' }, { ref: 'Ezekiel 18:20' }];
    expect(passagesOf('Its own words.', 'Ezekiel 18:4, Ezekiel 18:20', parts, lookup)).toEqual([{ label: 'Ezekiel 18:4, Ezekiel 18:20', text: 'Its own words.' }]);
    expect(passagesOf('Ezekiel 18:4 — a | Ezekiel 18:20 — b', 'Ezekiel 18:4, Ezekiel 18:20', parts, lookup).map((p) => p.text)).toEqual(['a', 'b']);
    expect(passagesOf('The soul.', 'Ezekiel 18:4', [{ ref: 'Ezekiel 18:4' }], lookup)).toHaveLength(1);
  });
});

describe('versePassages', () => {
  it('one passage is the cite itself', () => {
    expect(versePassages('My people — all of them.', 'Hosea 4:6')).toEqual([{ label: 'Hosea 4:6', text: 'My people — all of them.' }]);
  });
  it('several come apart, each under its own name; a dash in the words stays', () => {
    expect(versePassages('Joel 2:28 — And it — shall. | Acts 2:17 — In the last days.', 'Joel 2:28, Acts 2:17'))
      .toEqual([{ label: 'Joel 2:28', text: 'And it — shall.' }, { label: 'Acts 2:17', text: 'In the last days.' }]);
  });
  it('a name stored without its book takes the cite\'s, numbered books too', () => {
    expect(versePassages('31:17 — a | 115:17 — b', 'Psalm 31:17, Psalm 115:17').map((p) => p.label)).toEqual(['Psalm 31:17', 'Psalm 115:17']);
    expect(versePassages('2:3-4 — a | 3:22 — b', '1 John 2:3-4, 1 John 3:22').map((p) => p.label)).toEqual(['1 John 2:3-4', '1 John 3:22']);
    expect(versePassages('2:11 — a | 2:17 — b', 'Isaiah 2:11,17').map((p) => p.label)).toEqual(['Isaiah 2:11', 'Isaiah 2:17']);
  });
  it('a verse range takes the plain hyphen', () => {
    expect(versePassages('Isaiah 2:19 — a | Revelation 6:15–16 — b', 'Isaiah 2:19, Revelation 6:15-16')[1].label).toBe('Revelation 6:15-16');
  });
});

describe('a note that is only a reference, and one that only points', () => {
  it('reads the reference out of "Also See: John 9:6-7"', () => {
    expect(loneReference('Also See: John 9:6-7')).toBe('John 9:6-7');
    expect(loneReference('The words of John 9:6-7 are for you.')).toBe('');
    expect(loneReference('')).toBe('');
  });
  it('knows a pointer', () => {
    expect(isPointer('See: "Death and Deliverance" (last paragraph)')).toBe(true);
    expect(isPointer('Seek Me.')).toBe(false);
  });
});

describe('passageOf', () => {
  const para = (v) => ({ type: 'para', segments: [{ t: 'text', v }] });
  const blocks = [
    para('An opening. Thus says The Lord: Hear Me. Follow Me and live. Another word.'),
    { type: 'poetry', lines: [[{ t: 'text', v: 'How long, O people?' }], [{ t: 'text', v: 'How long shall it be?' }]] },
    para('The end of it.'),
  ];
  it('takes whole sentences round the words, exactly as they stand', () => {
    expect(passageOf(blocks, { start: 'says The Lord', end: 'Follow Me' })).toEqual(['Thus says The Lord: Hear Me. Follow Me and live.']);
  });
  it('a paragraph keeps its lines, and is found over them', () => {
    expect(passageOf([para('An opening. Hear Me now,\nand live: follow Me.\nAnother word.')], { start: 'Me now, and live', end: '' })).toEqual(['Hear Me now,\nand live: follow Me.']);
  });
  it('a paragraph that is the last one\'s next line is its next line here too', () => {
    const cut = [para('An opening. Hear Me now,'), { ...para('and live: follow Me.'), tight: true }, para('Another word. And more.')];
    expect(passageOf(cut, { start: 'Hear Me', end: 'follow Me' })).toEqual(['Hear Me now,\nand live: follow Me.']);
    expect(passageOf(cut, { start: 'and live', end: 'Another word' })).toEqual(['and live: follow Me.', 'Another word.']);
  });
  it('finds nothing rather than guess', () => {
    expect(passageOf(blocks, { start: 'words that are not here', end: '' })).toEqual([]);
    expect(passageOf(null, { start: 'x', end: '' })).toEqual([]);
  });
  it('reads the fragment of a web link', () => {
    expect(textFragment('https://x.org/p#:~:text=Hear%20Me,and%20live')).toEqual({ start: 'Hear Me', end: 'and live' });
    expect(textFragment('https://x.org/p')).toBeNull();
  });
});
