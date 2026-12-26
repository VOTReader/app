// @ts-nocheck
/* "YAHUSHUA More Than a Man" as the book has it (r10, corpus 90). In May 2026 its pages were read by a small picture model and not by the PDF's own
   text: The Lord's words from the Letters stood garbled, five prophecies had no card, the bold words were gone. The text came anew from the book's text
   layer, held against it passage by passage; this keeps it so. Every excerpt is held to the Letter it names by tools/corpus-links.test.js. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { segmentsReadText } from '../utils/segment-dom-text.js';

const box = {};
runInNewContext(readFileSync(resolve('app/src/main/assets/src/data/bible-studies.js'), 'utf8'), box);
const study = box.BIBLE_STUDIES.find((s) => s.id === 'more-than-a-man');
const ch = (n) => study.chapters.find((c) => c.id === 'more-than-a-man-ch' + n);
const read = (b) => (b.segments ? segmentsReadText(b.segments) : b.lines ? b.lines.map(segmentsReadText).join(' ') : b.text || '');
const inner = (b) => (b.type === 'prophecy-group' ? ['ot', 'nt', 'vot'].flatMap((k) => (b[k] ? b[k].blocks : [])) : [b]);
const passages = study.chapters.flatMap((c) => [...(c.sectionIntro || []), ...c.blocks.flatMap(inner)]);
const all = passages.map(read).join('\n');

describe('More Than a Man says what the book says', () => {
  it('has the words of the Letters, and none of those the picture model made up', () => {
    const lacks = (l) => l.filter((w) => !all.includes(w));   // (a plain list: `all` is 900 KB, too much for a failure's message)
    expect(lacks(['I shall deal to the hard-hearted a glancing blow: One shall be taken, and the other left.', 'and have not found even one tittle of that which is of Me!', 'My enemies shall fear and the multitudes shall tremble!',
      'bearing the full weight of transgression in His own body', 'The penalty of sin abolished as I fell asleep,'])).toEqual([]);
    const made = ['surprising blow', 'YAHUAH', 'perfect gift of transgression', 'abolished through My death', 'The One True God" - Volume Two', 'Immanuel El'];
    expect(lacks(made)).toEqual(made);
  });
  it('says YahuShua where the book does: "Jesus" stands 13 times, only in the Letters', () => {
    expect((all.match(/\bJesus\b/g) || []).length).toBe(13);
    expect(all.includes('YAHUSHUA OF NAZARETH, THE KING OF THE JEWS')).toBe(true);
  });
  it('has nothing of our own: no introduction to Parts Two and Three', () => {
    expect(/Part Two of the YahuShua More Than A Man study presents|Part Three presents the true chronology/.test(all)).toBe(false);
    expect([ch(13).sectionIntro, ch(20).sectionIntro]).toEqual([undefined, undefined]);
  });
  it('has every prophecy of the contents, by its name there', () => {
    const cards = (n) => ch(n).blocks.filter((b) => b.type === 'prophecy-group').map((b) => b.label);
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => cards(n).length)).toEqual([7, 3, 7, 7, 25, 31, 32, 14, 4, 2, 5]);
    expect(cards(6).slice(27, 29)).toEqual(['YahuShua Is Hated and Rejected Without Cause', 'YahuShua Is Hated and Rejected']);
    expect(cards(7).slice(7, 12)).toEqual(['YahuShua Was Oppressed and Afflicted', 'YahuShua Was Spat Upon', 'YahuShua Was Beaten and Scourged', 'YahuShua Was Oppressed, Afflicted, Beaten and Scourged',
      'YahuShua Is Oppressed, Afflicted, Beaten, Scourged And Spat Upon, Even to This Day']);
    expect(ch(6).blocks[27].vot.blocks.length).toBe(1);
    expect(study.chapters.flatMap((c) => c.blocks).filter((b) => b.type === 'prophecy-group').flatMap((b) => ['ot', 'nt', 'vot'].filter((k) => b[k] && !b[k].label))).toEqual([]);
  });
  it('sets in bold what the book sets in bold', () => {
    const bold = (b) => (b.segments || []).filter((s) => s.t === 'bold').map((s) => s.v);
    expect(bold(ch(1).blocks[0].ot.blocks[0])).toEqual(['O God']);
    expect(passages.filter((b) => bold(b).length).length).toBeGreaterThan(1650);
    expect(passages.flatMap((b) => b.segments || []).filter((s) => s.t === 'bold-italic').map((s) => s.v)).toEqual(['AnswersOnlyGodCanGive.com']);
  });
  it('sets in italics what the book sets in italics: Timothy\'s notes, and the words of "The Voice of Truth"', () => {
    const notes = passages.filter((b) => b.segments && /^(Please see "Part Three|For a comprehensive list|This verse|The verse above|"Shiloh" is|Both Mary and Joseph)/.test(read(b)));
    expect(notes.length).toBe(16);
    expect(notes.filter((b) => b.segments.some((s) => s.t !== 'italic')).map(read)).toEqual([]);
    expect(passages.some((b) => (b.segments || []).some((s) => s.t === 'italic' && s.v.startsWith('How does water taste to the man lost in the desert')))).toBe(true);
  });
  it('ends the names of the first pages upright, with "I AM." larger, under the key it always had', () => {
    const b = ch(0).blocks[9];
    expect([b.type, b.upright, b.bid, read(b)]).toEqual(['poetry', true, undefined, 'I am for you, and you for Me. I am The All in All... I AM.']);
    expect(b.lines[0][1]).toEqual({ t: 'text', v: 'I AM.', size: 'large' });
  });
  it('every reference opens, and its card reads the Bible, which numbers the verses', () => {
    const dead = passages.flatMap((b) => [...(b.segments || []), ...(b.lines || []).flat()]).filter((s) => typeof s.v === 'string' && /[A-Z][a-z]+ \d+:\d/.test(s.v.replace(/\{\{ref:[^}]+\}\}/g, ''))).map((s) => s.v.slice(-40));
    expect(dead).toEqual([expect.stringContaining('(1 Corinthians 15:25-20)')]);   // the book's own slip: there are no such verses
    expect(study.chapters.flatMap((c) => Object.keys(c.nkjv || {})).filter((k) => !/ \([A-Z]{3,4}\)$/.test(k))).toEqual(['Matthew 16:28-17:1-3']);   // over two chapters: no Bible lookup reads that
  });
  it('the two notes have their mark, and each letter named twice is named once', () => {
    const marks = (n) => ch(n).blocks.flatMap(inner).flatMap((b) => b.segments || []).filter((s) => s.t === 'fn').map((s) => s.v);
    expect([marks(2), Object.keys(ch(2).footnotes), marks(5), Object.keys(ch(5).footnotes)]).toEqual([['1'], ['1'], ['1'], ['1']]);
    expect(all.match(/["“]([^"“”]{4,})["”]\s*[-–]\s*["“]\1["”]/g)).toBeNull();
  });
  it('Part Three opens with its Letter and ends with the chart and the poem of the last page; the stanzas of the first page stand apart', () => {
    expect(ch(20).blocks[1].text).toBe('I Am The Passover and The Lamb, The New Covenant With Men');
    expect(ch(30).blocks.slice(-2).map((b) => b.src || b.type)).toEqual(['study-chart-chronology.jpg', 'poetry']);
    expect(ch(0).blocks.find((b) => b.type === 'poetry').lines.filter((l) => l[0].t === 'stanza-break').length).toBe(8);
    expect(ch(0).blocks.some((b) => b.text === 'YahuShua HaMashiach Is King')).toBe(true);
  });
});
