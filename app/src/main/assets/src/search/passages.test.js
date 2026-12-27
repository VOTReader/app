import { describe, it, expect } from 'vitest';
import MiniSearch from './vendor/minisearch.js';
import { buildMiniSearchOptions } from './search-config.js';
import { passageTable, bestPassage } from './passages.js';

/** A small Bible: Abraham and Isaac live side by side in three sections, the ark in three that follow one another. */
const sec = (heading, ...verses) => ({ heading, verses: verses.map(([n, text]) => ({ n, text })) });
const BOOKS = {
  genesis: { id: 'genesis', title: 'Genesis', chapters: [
    { num: 6, sections: [sec('The Ark Commanded', [9, 'Noah was a just man.'], [14, 'Make yourself an ark of gopherwood, said God.'], [22, 'Thus Noah did.'])] },
    { num: 7, sections: [sec('Into the Ark', [1, 'Then God said to Noah, Come into the ark.'], [7, 'So Noah went into the ark.']), sec('The Flood', [17, 'The flood was on the earth, and the ark rose.'], [23, 'Only Noah remained in the ark.'])] },
    { num: 22, sections: [sec('The Binding of Isaac', [2, 'Take now your son, your only son Isaac.'], [3, 'So Abraham rose early.'], [9, 'And Abraham built an altar there, and bound Isaac.'])] },
    { num: 35, sections: [sec('The Death of Rachel', [19, 'So Rachel died.'], [27, 'Then Jacob came to his father, where Abraham and Isaac had dwelt.'])] },
  ] },
  luke: { id: 'luke', title: 'Luke', chapters: [
    { num: 19, sections: [sec('Zacchaeus', [2, 'Behold, there was a man named Zacchaeus.'], [5, 'Jesus said to him, Zacchaeus, make haste.'])] },
    { num: 12, sections: [sec('Do Not Worry', [22, 'Do not worry about your life.'], [31, 'But seek the kingdom of God.'])] },
  ] },
};
const ms = new MiniSearch(buildMiniSearchOptions());
let id = 0;
const docs = [];
for (const b of Object.values(BOOKS)) for (const c of b.chapters) for (const s of c.sections) for (const v of s.verses) {
  docs.push({ id: 'd' + id++, kind: 'verse', corpus: 'scriptures', bookId: b.id, chapterNum: c.num, verseNum: v.n, text: v.text, title: '', translation: 'nkjv' });
}
docs.push({ id: 'd' + id++, kind: 'letter', corpus: 'volumes', bookId: '', chapterNum: 0, verseNum: 0, text: 'Abraham and Isaac and the ark of Noah, says The Lord.', title: 'A Letter' });
ms.addAll(docs);
const T = passageTable(ms, BOOKS);
const STOP = new Set(['and', 'the', 'of', 'to', 'not', 'your']);
const isStop = (w) => STOP.has(w);
/** The units stage-units.js makes of plain words. */
const units = (q) => q.split(' ').map((term, origin) => ({ term, origin, literal: true }));
const best = (q, o = {}) => bestPassage(ms, T, o.units || units(q), { isStop, ...o });

describe('passageTable', () => {
  it('names every verse\'s section, and nothing outside the Bible', () => {
    expect(T.list.map((s) => s.heading)).toEqual(['The Ark Commanded', 'Into the Ark', 'The Flood', 'The Binding of Isaac', 'The Death of Rachel', 'Zacchaeus', 'Do Not Worry']);
    expect(T.list[3].ids).toHaveLength(3);
    expect([...T.of].filter((s) => s >= 0)).toHaveLength(docs.length - 1);
  });
});

describe('bestPassage: a story found whole', () => {
  it('who is in it: the section, though one verse elsewhere holds both names', () => {
    const p = best('abraham and isaac');
    expect(p.doc.ref).toBe('Genesis 22:2-9');
    expect(p.doc.heading).toBe('The Binding of Isaac');
    expect(p.doc).toMatchObject({ kind: 'passage', bookId: 'genesis', chapterNum: 22, verseNum: 2, chapterEnd: 22, verseEnd: 9 });
    expect(p.doc.text.startsWith('Take now your son')).toBe(true);   // the card quotes where it opens
    expect(p.doc.quotedTo).toBe(9);
  });
  it('says the last verse it quotes, whose words the card names', () => {
    const long = { luke: { id: 'luke', title: 'Luke', chapters: [{ num: 15, sections: [sec('The Lost Son', [11, 'A certain man had two sons.'], [12, 'The younger went away. '.repeat(8)], [13, 'He came home to his father.'])] }] } };
    const own = new MiniSearch(buildMiniSearchOptions());
    own.addAll(long.luke.chapters[0].sections[0].verses.map((v) => ({ id: 'l' + v.n, kind: 'verse', corpus: 'scriptures', bookId: 'luke', chapterNum: 15, verseNum: v.n, text: v.text, title: '', translation: 'nkjv' })));
    const { doc } = bestPassage(own, passageTable(own, long), units('lost son'), { isStop, story: true });
    expect([doc.verseNum, doc.quotedTo, doc.verseEnd]).toEqual([11, 12, 13]);
  });
  it('sections that follow one another are one story', () => {
    const p = best('noah ark');
    expect(p.doc.ref).toBe('Genesis 6:9-7:7');   // The Flood says the ark once: another story
    expect(p.doc.heading).toBe('The Ark Commanded');
  });
  it('comes first when it names someone beside what happened; after three verses when one says the words together', () => {
    expect(best('abraham rose isaac').place).toBe(0);
    expect(best('abraham rose isaac', { together: true }).place).toBe(3);
    expect(best('worry life').place).toBe(1);   // no one named: the verse leads
  });
  it('a name alone is its story when few sections say it, and a common word alone is none', () => {
    expect(best('zacchaeus').doc.ref).toBe('Luke 19:2-5');
    expect(best('zacchaeus').place).toBe(0);
    expect(best('worry')).toBeNull();
    expect(best('god')).toBeNull();
  });
  it('is null when no passage holds most of the words, or none of them', () => {
    expect(best('abraham pharaoh chariots')).toBeNull();
    expect(best('xyzzy')).toBeNull();
    expect(best('the and')).toBeNull();
  });
  it('a synonym lifts a passage but does not count as the word held', () => {
    const u = [{ term: 'anxious', origin: 0, literal: true }, { term: 'worry', origin: 0 }, { term: 'riches', origin: 1, literal: true }];
    expect(best('', { units: u })).toBeNull();
  });
  it('the model\'s verses lift theirs; a book kept to keeps to it', () => {
    const near = docs.find((d) => d.chapterNum === 35 && d.verseNum === 27).id;
    expect(best('abraham isaac', { meant: [{ id: near, score: 0.95 }] }).doc.chapterNum).toBe(35);
    expect(best('noah ark', { bookId: 'luke' })).toBeNull();
  });
});
